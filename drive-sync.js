/* Google Drive transport for the existing TT_Notes editor. No client secret. */
(()=>{
 'use strict';
 const rawFetch=window.fetch.bind(window),nativeStorage=window.localStorage;
 const C=window.TTDriveCore,API='https://www.googleapis.com/drive/v3/',UPLOAD='https://www.googleapis.com/upload/drive/v3/';
 const scope='https://www.googleapis.com/auth/drive.appdata',fields='id,appProperties,description,createdTime,trashed,size';
 const sharedKeys=new Set(['suminote_writing_defaults','suminote_ocr_provider','suminote_auto_ocr','tt_audio_provider','tt_notes_palettes','tt_notes_recent_colors']);
 function namespaced(storage){return {get length(){return Object.keys(storage).filter(k=>k.startsWith('ttn2:')).length;},key(i){return Object.keys(storage).filter(k=>k.startsWith('ttn2:'))[i]?.slice(5)??null;},getItem:k=>storage.getItem('ttn2:'+k),setItem(k,v){storage.setItem('ttn2:'+k,String(v));if(sharedKeys.has(k))queueSetting(k,String(v));},removeItem(k){storage.removeItem('ttn2:'+k);if(sharedKeys.has(k))queueSetting(k,null);}};}
 window.TTStorage=namespaced(nativeStorage);window.TTSession=namespaced(window.sessionStorage);
 const S=window.TTStorage;
 let token='',expires=0,account='',error='',refreshing=null,lastRefresh=0,meta=new Map(),readyPromise=null;
 let knownCursor;let dbPromise,settingsTimer,settingsBusy=false;
 function db(){return dbPromise??=new Promise((resolve,reject)=>{const r=indexedDB.open('TTNotes2Sync',1);r.onupgradeneeded=()=>{for(const name of ['kv','meta'])r.result.createObjectStore(name,{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 async function read(store,id){const d=await db();return new Promise((resolve,reject)=>{const r=d.transaction(store).objectStore(store).get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 async function all(store){const d=await db();return new Promise((resolve,reject)=>{const r=d.transaction(store).objectStore(store).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 async function write(store,value){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction(store,'readwrite');t.objectStore(store).put(value);t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}
 async function saveMeta(rows,cursor,replace=false){const d=await db();await new Promise((resolve,reject)=>{const t=d.transaction(['meta','kv'],'readwrite'),s=t.objectStore('meta');if(replace)s.clear();for(const r of rows)r.removed?s.delete(r.id):s.put(r);t.objectStore('kv').put({id:'cursor',value:cursor});t.objectStore('kv').put({id:'storageFolder',value:destination});t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});knownCursor=cursor;if(replace)meta.clear();for(const r of rows)r.removed?meta.delete(r.id):meta.set(r.id,r);}
 function connected(){return !!token&&expires>Date.now()+15000;}
 function notify(){window.dispatchEvent(new CustomEvent('tt-drive-state'));}
 function needsConnection(){token='';expires=0;error='Google Driveに再接続してください。編集内容は端末に保存されています。';notify();}
 function fail(message,status=500){const e=Error(message);e.status=status;return e;}
 async function api(url,options={},allow=[]){
  if(!connected())throw fail('Google Drive未接続です。Drive設定から接続してください',401);
  for(let attempt=0;;attempt++){
   if(options.signal?.aborted)throw new DOMException('中止','AbortError');
   if(window.SumiOffline?.localOnly||!connected())throw fail('通信を停止しました',503);let r;try{r=await rawFetch(url,{...options,headers:{Authorization:'Bearer '+token,...options.headers},cache:'no-store'});
   }catch(e){
    if(e.name==='AbortError'||options.signal?.aborted||!navigator.onLine||attempt>=2||(options.method||'GET')!=='GET')throw e;
    await new Promise(resolve=>setTimeout(resolve,1000*2**attempt));continue;
   }
   if(r.ok||allow.includes(r.status)){if(error){error='';notify();}return r;}
   if(r.status===401){needsConnection();throw fail(error,401);}
   const detail=await r.json().catch(()=>({})),reason=detail.error?.errors?.[0]?.reason;
   const retry=r.status===429||r.status>=500||(r.status===403&&/rateLimit/i.test(reason||''));
   if(retry&&attempt<3){await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,Math.min(8000,800*2**attempt)+Math.random()*400);options.signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(new DOMException('中止','AbortError'));},{once:true});});continue;}
   throw fail(r.status===403?'Google Driveの権限・容量・APIの有効化を確認してください':'Google Drive通信エラー（HTTP '+r.status+'）',r.status);
  }
 }
 async function json(url,options){return (await api(url,options)).json();}
 function query(path,params){return API+path+'?'+new URLSearchParams(params);}
 async function sha(text){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
 async function ready(){return readyPromise??=all('meta').then(rows=>{meta=new Map(rows.map(r=>[r.id,r]));});}
 let lastPrune=0;
 async function prunePayloads(){
   const drop=new Set();
   for(const [id,rows] of noteGroups()){
     const heads=C.heads(rows,'note',id);
     if(heads.length!==1)continue;
     const keep=new Set([heads[0].id,...C.parents(heads[0])]);
     for(const r of rows)if(!keep.has(r.id))drop.add('payload:'+r.id);
   }
   if(!drop.size)return;
   const database=await db(),store=database.transaction('kv','readwrite').objectStore('kv');
   const cursor=store.openKeyCursor(IDBKeyRange.bound('payload:','payload:~'));
   cursor.onsuccess=()=>{const c=cursor.result;if(c){if(drop.has(c.key))store.delete(c.key);c.continue();}};
 }
 async function refresh(force=false,signal){
  await ready();if(refreshing)return refreshing;
  if(!force&&Date.now()-lastRefresh<12000)return;
  refreshing=(async()=>{
   if(!destination&&await readDestination())throw Error('保存先が移行済みです。Googleに再接続してください');
   if(destination)await verifyFolder(destination);
   let cursor=(await read('kv','cursor'))?.value;
   if((await read('kv','storageFolder'))?.value!==destination)cursor=null;
   if(cursor&&cursor!==knownCursor){meta=new Map((await all('meta')).map(r=>[r.id,r]));knownCursor=cursor;}
   if(!cursor){
    const start=await json(query('changes/startPageToken',{}),{signal});const rows=[];let page='';
    if(destination)rows.push(...(await inventory(destination)).map(alias));else do{const result=await json(query('files',{spaces:'appDataFolder',q:"trashed = false and appProperties has { key='app' and value='ttn2' }",pageSize:'1000',fields:'nextPageToken,files('+fields+')',...(page?{pageToken:page}:{})}),{signal});rows.push(...(result.files||[]));page=result.nextPageToken||'';}while(page);
    cursor=start.startPageToken;await saveMeta(rows,cursor,true);
   }
   for(let pass=0;pass<1000;pass++){
    let result;
    try{result=await json(query('changes',{spaces:destination?'drive':'appDataFolder',pageToken:cursor,pageSize:'1000',fields:'nextPageToken,newStartPageToken,changes(fileId,removed,file('+fields+',parents))'}),{signal});}
    catch(e){if(e.status===410){await write('kv',{id:'cursor',value:null});lastRefresh=0;}throw e;}
    const rows=(result.changes||[]).flatMap(c=>c.removed?[{id:c.fileId,removed:true}]:c.file?.appProperties?.app==='ttn2'&&(!destination||c.file.parents?.includes(destination))?[alias(c.file)]:[]);
    cursor=result.nextPageToken||result.newStartPageToken; if(!cursor)throw fail('Driveの更新履歴を確認できません');
    await saveMeta(rows,cursor);if(!result.nextPageToken)break;
   }
   lastRefresh=Date.now();notify();
   if(lastRefresh-lastPrune>86400000){lastPrune=lastRefresh;setTimeout(()=>prunePayloads().catch(()=>{}),5000);}
  })().finally(()=>{refreshing=null;});return refreshing;
 }
 async function load(row,signal){let cached=await read('kv','payload:'+row.id);if(!cached){const text=await (await api(API+'files/'+encodeURIComponent(row.driveId||row.id)+'?alt=media',{signal})).text();if(await sha(text)!==row.appProperties.hash)throw fail('データが破損しています');const value=JSON.parse(text);C.validateEnvelope(value,row);cached={id:'payload:'+row.id,value};await write('kv',cached);}return C.validateEnvelope(cached.value,row);}
 async function append(value,signal){
  if(migrating)throw fail('移行中です。完了後に同期してください',409);
  const body=JSON.stringify(value),digest=await sha(body),outboxKey='outbox:'+(destination?destination+':':'')+digest;
  let job=await read('kv',outboxKey);
  if(!job){const id=(await json(query('files/generateIds',{count:'1',space:destination?'drive':'appDataFolder'}),{signal})).ids[0];job={id:outboxKey,fileId:id};await write('kv',job);}
  const n=value.value,props={app:'ttn2',type:value.type,key:value.key,hash:digest};
  if(value.type==='note')Object.assign(props,{updatedAt:String(n.updatedAt),deleted:String(!!n.deleted),kind:n.kind||'note'});
  if(value.type==='calendar')props.updatedAt=String(n.updatedAt);
  const metadata={id:job.fileId,name:value.type+'-'+value.key+'.json',parents:[destination||'appDataFolder'],mimeType:'application/json',appProperties:props,description:JSON.stringify({parents:value.parents})};
  const boundary='ttn2_'+crypto.randomUUID(),blob=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(metadata),'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n',body,'\r\n--'+boundary+'--'],{type:'multipart/related; boundary='+boundary});
  let r;
  if(blob.size>5*1024*1024){
   const start=await api(UPLOAD+'files?uploadType=resumable&fields='+encodeURIComponent(fields),{method:'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':'application/json'},body:JSON.stringify(metadata),signal},[409]);
   if(start.status===409)r=start;
   else{
    const session=start.headers.get('Location');
    if(!session||new URL(session).origin!=='https://www.googleapis.com')throw fail('Drive送信先を確認できません');
    r=await api(session,{method:'PUT',headers:{'Content-Type':'application/json'},body:new Blob([body]),signal},[409]);
   }
  }else r=await api(UPLOAD+'files?uploadType=multipart&fields='+encodeURIComponent(fields),{method:'POST',headers:{'Content-Type':blob.type},body:blob,signal},[409]);
  const row=r.status===409?await json(query('files/'+job.fileId,{fields}),{signal}):await r.json();
  if(row.appProperties?.hash!==digest)throw fail('再送時の整合性を確認できません');
  await write('meta',row);meta.set(row.id,row);await write('kv',{id:'payload:'+row.id,value});lastRefresh=0;notify();return row;
 }
 const provider={rows:()=>[...meta.values()],refresh,load,append};
 function noteGroups(){
  const groups=new Map();
  for(const row of meta.values()){
   const props=row.appProperties;
   if(row.trashed||props?.type!=='note')continue;
   if(!groups.has(props.key))groups.set(props.key,[]);
   groups.get(props.key).push(row);
  }
  return groups;
 }
 const engine=C.createEngine(provider);
 // Never
 // include agenda content in public code, filenames, or searchable metadata.
 function calendarHeads(slot='current'){return C.heads([...meta.values()],'calendar',slot)}
 async function calendarLatest(known='',force=true,slot='current'){
  await refresh(force);const heads=calendarHeads(slot).sort((a,b)=>(Number(a.appProperties.updatedAt)||0)-(Number(b.appProperties.updatedAt)||0)||(a.createdTime||'').localeCompare(b.createdTime||'')||a.id.localeCompare(b.id)),latest=heads.at(-1);
  if(!latest)return null;
  if(latest.id===known)return {revision:latest.id,unchanged:true};
  return {revision:latest.id,value:(await load(latest)).value};
 }
 let calendarWrite=Promise.resolve();
 function calendarPublish(value,options={}){
  const run=async()=>{
   const slot=options.slot==='delta'?'delta':'current',remote=await calendarLatest('',true,slot);
   const {calendarPublishDecision}=await import('./calendar-sync.mjs?v=rc55');
   const decision=calendarPublishDecision(value,remote,options);
   if(decision!=='publish')return {...remote,stale:decision==='stale'};
   const row=await append(C.envelope('calendar',slot,value,calendarHeads(slot)));
   return {revision:row.id,value};
  };
  const result=calendarWrite.then(run,run);calendarWrite=result.catch(()=>{});return result;
 }
 async function plannerNote(id){
  await refresh(true);const result=await engine.read('note',id);
  return result?{value:result.value,revision:result.revision}:null;
 }

 let connecting=null;
 function connect(clientId){if(connecting)return connecting;const job=connectOnce(clientId);connecting=job;job.finally(()=>{if(connecting===job)connecting=null}).catch(()=>{});return job;}
 async function connectOnce(clientId){
  if(!/^[0-9]+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId))throw Error('Google OAuthのウェブアプリ用クライアントIDを入力してください');
  if(!window.google?.accounts?.oauth2)throw Error('Google認証を読み込み中です。通信を確認してもう一度接続してください');
  const pinned=S.getItem('drive_bound_client');if(pinned&&pinned!==clientId)throw Error('この保存領域は別のOAuthプロジェクトに接続済みです。既存のクライアントIDを使用してください');
  if(window.SumiOffline?.localOnly)throw Error('設定で通信停止を解除してください');const response=await new Promise((resolve,reject)=>{const client=google.accounts.oauth2.initTokenClient({client_id:clientId,scope:scope+' '+fileScope,...(S.getItem('drive_hint')?{login_hint:S.getItem('drive_hint')}:{}),callback:r=>r.error?reject(Error('Google認証が完了しませんでした')):resolve(r),error_callback:()=>reject(Error('Google認証画面が閉じられました'))});client.requestAccessToken({prompt:''});});
  const bearer=response.access_token;
  try{
   const profile=await (await rawFetch(query('about',{fields:'user(permissionId,emailAddress)'}),{headers:{Authorization:'Bearer '+bearer}})).json();account=profile.user?.permissionId;
   if(!account)throw Error('アカウントを識別できません');const old=S.getItem('drive_account');if(old&&old!==account)throw Error('別のGoogleアカウントです。メモの混在を防ぐため、元のアカウントで接続してください');
   if(profile.user.emailAddress)S.setItem('drive_hint',profile.user.emailAddress);
   S.removeItem('drive_signed_out');token=bearer;expires=Date.now()+Number(response.expires_in)*1000;S.setItem('drive_account',account);S.setItem('drive_bound_client',clientId);S.setItem('drive_client',clientId);error='';
   fileGranted=google.accounts.oauth2.hasGrantedAllScopes(response,fileScope);
   destination=await readDestination();
   if(destination){
    if(!fileGranted)throw Error('移行先へのアクセス許可が必要です');
    await verifyFolder(destination);
   }
   await refresh(true);notify();window.dispatchEvent(new Event('suminote-network'));void settingsSync();return profile.user.emailAddress;
  }catch(e){token='';expires=0;error=e.message;notify();throw e;}
 }
 function disconnect(){S.setItem('drive_signed_out','1');S.removeItem('drive_hint');token='';expires=0;error='';notify();}
 async function assetRow(id){await refresh();return [...meta.values()].filter(r=>!r.trashed&&r.appProperties?.type==='asset'&&r.appProperties.key===id).sort((a,b)=>a.id.localeCompare(b.id))[0];}
 async function asset(id,signal){const row=await assetRow(id);if(!row)throw fail('添付がDriveにありません。元の端末の同期を完了してください',404);return (await api(API+'files/'+(row.driveId||row.id)+'?alt=media',{signal})).blob();}
 async function uploadAsset(url,options){
  const id=url.searchParams.get('id'),method=options.method||'GET',part=Number(url.searchParams.get('part')),key='upload:'+(destination?destination+':':'')+id;
  const input=typeof options.body==='string'?JSON.parse(options.body):null;
  if(method==='GET')return new Response(await asset(id,options.signal));
  if(migrating)throw fail('移行中です。完了後に同期してください',409);
  if(input?.action==='start'){
   const existing=await assetRow(id);let state=await read('kv',key);
   if(existing&&Number(existing.size)===input.size)state={id:key,done:true,fileId:existing.id,size:input.size};
   if(!state||state.size!==input.size||(!state.done&&Date.now()-state.created>5*86400000)){
    const metadata={name:'asset-'+id,parents:[destination||'appDataFolder'],appProperties:{app:'ttn2',type:'asset',key:id},mimeType:input.type||'application/octet-stream'};
    const response=await api(UPLOAD+'files?uploadType=resumable&fields='+encodeURIComponent(fields),{method:'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':metadata.mimeType,'X-Upload-Content-Length':String(input.size)},body:JSON.stringify(metadata),signal:options.signal});
    const session=response.headers.get('Location');if(!session||new URL(session).origin!=='https://www.googleapis.com')throw fail('Driveアップロード先を確認できません');
    state={id:key,session,size:input.size,type:metadata.mimeType,created:Date.now(),offset:0,done:false};
   }
   await write('kv',state);return Response.json({uploadId:id,chunkSize:6*1024*1024});
  }
  let state=await read('kv',key);if(!state)throw fail('送信をもう一度開始してください',409);
  if(method==='DELETE')return Response.json({retained:true}); // Keep resumable upload on interruption.
  if(method==='PUT'){
   const start=(part-1)*6*1024*1024,end=start+options.body.byteLength;
   if(!state.done&&end>state.offset){
    // Query server progress first: the previous response may have been lost.
    const probe=await api(state.session,{method:'PUT',headers:{'Content-Range':'bytes */'+state.size},body:new Blob([]),signal:options.signal},[308,404,410]);
    if([404,410].includes(probe.status)){state.created=0;await write('kv',state);throw fail('送信期限が切れました。次の同期で先頭から再送します',409);}
    if(probe.ok){const row=await probe.json();state.done=true;state.fileId=row.id;await write('meta',row);meta.set(row.id,row);}
    else{const match=/bytes=0-(\d+)/.exec(probe.headers.get('Range')||'');state.offset=match?Number(match[1])+1:0;}
    if(!state.done&&end>state.offset){
     if(start>state.offset)throw fail('添付の送信順序を確認できません',409);
     const skip=Math.max(0,state.offset-start),data=options.body.slice(skip);
     const r=await api(state.session,{method:'PUT',headers:{'Content-Type':state.type,'Content-Range':'bytes '+(start+skip)+'-'+(end-1)+'/'+state.size},body:data,signal:options.signal},[308]);
     if(r.ok){const row=await r.json();state.done=true;state.fileId=row.id;await write('meta',row);meta.set(row.id,row);}
     state.offset=end;
    }
    await write('kv',state);
   }
   return Response.json({partNumber:part,etag:String(part)});
  }
  if(input?.action==='complete'){if(!state.done)throw fail('添付の送信完了を確認できません',409);return Response.json({saved:true});}
  throw fail('添付の操作を確認できません',400);
 }
 function queueSetting(key,value){if(!sharedKeys.has(key))return;const pending=JSON.parse(S.getItem('drive_pending_settings')||'{}');pending[key]={value,serial:crypto.randomUUID()};S.setItem('drive_pending_settings',JSON.stringify(pending));clearTimeout(settingsTimer);settingsTimer=setTimeout(()=>void settingsSync(),4000);}
 async function settingsSync(){
  if(settingsBusy||!connected()||window.SumiOffline?.localOnly)return;settingsBusy=true;
  try{
   await refresh();let changed=false;
   for(const key of sharedKeys){
    const pending=JSON.parse(S.getItem('drive_pending_settings')||'{}'),item=pending[key];
    const h=C.heads([...meta.values()],'setting',key);
    if(item){await append(C.envelope('setting',key,item.value,h));const live=JSON.parse(S.getItem('drive_pending_settings')||'{}');if(live[key]?.serial===item.serial){delete live[key];S.setItem('drive_pending_settings',JSON.stringify(live));}}
    else if(h.length){const value=(await load(h.at(-1))).value;if(S.getItem(key)!==value){value===null?nativeStorage.removeItem('ttn2:'+key):nativeStorage.setItem('ttn2:'+key,value);changed=true;}}
   }
   if(changed){S.setItem('drive_settings_received','1');notify();}
  }catch(e){error=e.message;notify();}finally{settingsBusy=false;}
 }
 async function templates(body){
  await refresh(true);for(const op of body?.changes||[]){if(!C.heads([...meta.values()],'template-op',op.id).length)await append(C.envelope('template-op',op.id,op,[]));}
  const rows=[...meta.values()].filter(r=>r.appProperties?.type==='template-op'&&!r.trashed),unique=new Map();
  for(const row of rows){const op=(await load(row)).value;unique.set(op.id,op);}
  const ops=[...unique.values()].sort((a,b)=>a.queuedAt-b.queuedAt||a.id.localeCompare(b.id));
  return {revision:ops.length,templates:window.TTMeetingCatalog.applyChanges(null,ops),applied:ops.map(x=>x.id)};
 }
 async function route(url,options={}){
  const endpoint=url.pathname.replace(/^.*\/api\//,''),method=options.method||'GET';
  const input=typeof options.body==='string'?JSON.parse(options.body):null;
  if(['ocr','transcribe','summarize','live-transcribe'].includes(endpoint)){const m=await import('./ai-adapter.mjs');return m.route(endpoint,options,rawFetch);}
  if(!connected())return Response.json({error:'Google Driveに接続してください'},{status:401});
  if(window.SumiOffline?.localOnly)throw fail('通信停止中です',503);
  if(endpoint==='files')return uploadAsset(url,options);
  if(endpoint==='meeting-templates')return Response.json(await templates(input));
  if(endpoint==='note-views'){
   const id=input?.id||url.searchParams.get('id');const result=await engine.read('view',id);
   if(method==='POST'&&input?.view&&(!result||input.view.updatedAt>result.value.updatedAt)){await append(C.envelope('view',id,input.view,result?.heads||[]),options.signal);return Response.json({view:input.view});}
   return Response.json({view:result?.value||null});
  }
  if(endpoint!=='notes')throw fail('未対応の操作です',404);
  if(input?.action==='cleanup-welcome-conflicts')return Response.json({changed:0});
  if(method==='POST'){
   const result=await engine.writeNote(input.note,input.revision||0);
   if(result.blocked)throw fail('同じメモの同時編集を保存しました。「Drive設定」の競合を確認してください',409);
   if(result.missing)throw fail('Drive側のメモが見つかりません。履歴・バックアップを確認してください',409);
   return Response.json(result);
  }
  await refresh(false,options.signal);
  if(url.searchParams.has('ids')){
   const ids=url.searchParams.get('ids').split(','),items=[];
   for(let i=0;i<ids.length;i+=3){
    const batch=await Promise.all(ids.slice(i,i+3).map(async id=>{
      const r=await engine.read('note',id);
      return r&&{id,revision:r.revision,payload:JSON.stringify(r.value)};
    }));
    items.push(...batch.filter(Boolean));
   }
   return Response.json({items});
  }
  const groups=noteGroups(),keys=groups.keys();
  const items=[...keys].sort().map(id=>{const h=C.heads(groups.get(id),'note',id),r=h.at(-1);return r?{id,revision:C.revision(h),updatedAt:Number(r.appProperties.updatedAt),deleted:r.appProperties.deleted==='true',kind:r.appProperties.kind}:null;}).filter(Boolean);
  const stamp=await sha(JSON.stringify(items)),same=url.searchParams.get('stamp')===stamp;
  void settingsSync();return Response.json({items:same?[]:items,count:items.filter(r=>!r.deleted&&r.kind!=='folder').length,total:items.length,next:'',stamp,unchanged:same});
 }
 const localRequest=async(input,options={})=>{
  const url=new URL(typeof input==='string'||input instanceof URL?input:input.url,location.href);
  if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))return rawFetch(input,options);
  try{return await route(url,options);}catch(e){if(e.name==='AbortError')throw e;error=e.message;notify();return Response.json({error:e.message},{status:e.status||500});}
 };
 const fileScope='https://www.googleapis.com/auth/drive.file';
 let destination='',fileGranted=false,migrating=false;
 const folderType='application/vnd.google-apps.folder';
 const checkFields=fields+',name,mimeType,md5Checksum,sha256Checksum,parents';
 function sameFile(a,b){
  const key=a.sha256Checksum?'sha256Checksum':'md5Checksum';
  return !!a[key]&&a[key]===b[key]&&a.size===b.size&&a.description===b.description&&
   Object.entries(a.appProperties).every(([k,v])=>b.appProperties?.[k]===v);
 }
 async function inventory(parent,marker=false){
  const hidden=parent==='appDataFolder',rows=[];
  let pageToken;
  do{
   const q="trashed = false and "+(hidden?'':"'"+parent+"' in parents and ")+
    "appProperties has { key='app' and value='"+(marker?'ttn2-location':'ttn2')+"' }";
   const r=await json(query('files',{spaces:hidden?'appDataFolder':'drive',q,pageSize:'1000',fields:'nextPageToken,incompleteSearch,files('+checkFields+')',...(pageToken?{pageToken}:{})}));
   if(r.incompleteSearch)throw Error('Driveの一覧を取得しきれませんでした');
   rows.push(...(r.files||[]));pageToken=r.nextPageToken;
  }while(pageToken);
  return rows;
 }
 async function readDestination(){
  const locations=new Set((await inventory('appDataFolder',true)).map(r=>r.appProperties.folder));
  if(locations.size>1)throw Error('保存先が複数登録されています。同期を停止しました');
  return [...locations][0]||'';
 }
 async function verifyFolder(id){
  if(!/^[\w-]+$/.test(id))throw Error('保存先IDが不正です');
  const f=await json(query('files/'+id,{fields:'name,mimeType,trashed,ownedByMe,shared,capabilities(canAddChildren)'}));
  if(f.name!=='TT_Notes_2'||f.mimeType!==folderType||f.trashed||!f.ownedByMe||f.shared||!f.capabilities?.canAddChildren)
   throw Error('自分が所有する非共有の TT_Notes_2 フォルダを指定してください');
 }
 function alias(row){
  const original=row.appProperties?.sourceId;
  return original?{...row,id:original,driveId:row.id,createdTime:row.appProperties.sourceTime||row.createdTime}:row;
 }
 function pickerWait(stage,ms,signal,start){
  return new Promise((resolve,reject)=>{
   let done=false;
   function finish(err,value){
    if(done)return;
    done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);
    if(err)reject(err);else resolve(value);
   }
   const cancel=()=>finish(Error('フォルダ選択を中止しました'));
   const timer=setTimeout(()=>finish(Error(stage+'がタイムアウトしました。通信環境とGoogle Picker APIの設定を確認してください')),ms);
   if(signal?.aborted)return cancel();
   signal?.addEventListener('abort',cancel,{once:true});
   try{start(value=>finish(null,value),()=>finish(Error(stage+'に失敗しました。Google Picker APIとキーの制限を確認してください')))}
   catch{finish(Error(stage+'を開始できません。再読み込みしてやり直してください'))}
  });
 }
 async function pickFolder(key,report=()=>{},signal,beforeShow=()=>{}){
  if(!connected()||!fileGranted)throw Error('「Googleで接続」から再接続し、ファイルへのアクセスを許可してください');
  if(!window.gapi?.load){
   report('1/3　Googleの読み込み中…');
   await pickerWait('Googleの読み込み',15000,signal,(ok,no)=>{
    const s=document.createElement('script');s.src='https://apis.google.com/js/api.js';s.onload=ok;s.onerror=no;document.head.append(s);
   });
  }
  report('2/3　フォルダ選択画面を準備中…');
  await pickerWait('Google Pickerの読み込み',15000,signal,(ok,no)=>window.gapi.load('picker',{callback:ok,onerror:no,timeout:14000,ontimeout:no}));
  if(signal?.aborted)throw Error('選択を中止しました');
  report('3/3　Googleで TT_Notes_2 を選択してください');
  const p=google.picker;
  let picker;
  try{
   return await pickerWait('フォルダ選択',120000,signal,(ok,no)=>{
    const view=new p.DocsView(p.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes(folderType);
    picker=new p.PickerBuilder().setAppId(S.getItem('drive_client').split('-')[0]).setDeveloperKey(key)
     .setOAuthToken(token).addView(view).setTitle('TT_Application 内の TT_Notes_2 を選択')
     .setCallback(r=>{
      if(r.action===p.Action.PICKED){if(r.docs?.[0]?.id)ok(r.docs[0].id);else no()}
      else if(r.action===p.Action.CANCEL)ok('');
      else if(r.action==='error'||r.error)no();
     }).build();
    beforeShow();picker.setVisible(true);
   });
  }finally{try{picker?.setVisible(false);picker?.dispose?.()}catch{}}
 }
 async function copyRevision(src,parent){
  const mime=src.mimeType||'application/octet-stream';
  const metadata={name:src.name,mimeType:mime,description:src.description,parents:[parent],
   appProperties:{...src.appProperties,sourceId:src.id,sourceTime:src.createdTime}};
  const start=await api(UPLOAD+'files?uploadType=resumable&fields='+encodeURIComponent(checkFields),{
   method:'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':mime,'X-Upload-Content-Length':src.size},body:JSON.stringify(metadata)});
  const session=start.headers.get('Location');
  if(!session||new URL(session).origin!=='https://www.googleapis.com')throw Error('アップロード先が不正です');
  const size=Number(src.size),chunk=8388608;
  for(let i=0;i<size||!i;i+=chunk){
   const end=Math.min(i+chunk,size);
   const body=await (await api(API+'files/'+src.id+'?alt=media',{headers:size>chunk?{Range:'bytes='+i+'-'+(end-1)}:{}})).blob();
   if(body.size!==end-i)throw Error('読込サイズが一致しません');
   const r=await api(session,{method:'PUT',headers:{'Content-Type':mime,...(size?{'Content-Range':'bytes '+i+'-'+(end-1)+'/'+size}:{})},body},[308]);
   if(end===size){
    if(!r.ok||!sameFile(src,await r.json()))throw Error('コピーの照合に失敗しました');
    return;
   }
   if(r.status!==308||r.headers.get('Range')!=='bytes=0-'+(end-1))throw Error('分割転送を再試行してください');
  }
 }
 async function migrate(id,report){
  if(!connected()||!fileGranted||migrating)throw Error('接続と移行状態を確認してください');
  migrating=true;
  try{
   await verifyFolder(id);
   const current=await readDestination();
   if(current&&current!==id)throw Error('既に別の保存先があります');
   const sources=await inventory('appDataFolder');
   const index=async()=>new Map((await inventory(id)).map(r=>[r.appProperties.sourceId,r]));
   const copies=await index();
   let count=0;
   for(const src of sources){
    report('コピー・照合 '+count+' / '+sources.length);
    if(!copies.has(src.id))await copyRevision(src,id);
    else if(!sameFile(src,copies.get(src.id)))throw Error('既存コピーと元データが一致しません');
    count++;
   }
   const verified=await index(),finalRows=await inventory('appDataFolder');
   if(finalRows.length!==sources.length||!finalRows.every(src=>sameFile(src,verified.get(src.id)||{})))
    throw Error('移行中に変更がありました。再実行してください');
   await verifyFolder(id);
   if(!current){
    if(await readDestination())throw Error('他の端末で保存先が変更されました。再接続してください');
    await json(query('files',{fields:'id'}),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
     name:'ttn2-location.json',parents:['appDataFolder'],appProperties:{app:'ttn2-location',folder:id}})});
   }
   destination=id;
   if(refreshing)await refreshing;
   await write('kv',{id:'cursor',value:null});await refresh(true);
   report(count+'件の照合完了。保存先を切り替えました。元データは保持しています。');
  }finally{migrating=false}
 }
 window.TTDrive={localRequest,migrate,pickFolder,storageFolder:()=>destination,
  async base(id,revision){
   if(!revision||String(revision).includes('|'))return;
   await ready();
   const row=meta.get(revision);
   if(row?.appProperties?.key!==id||row.appProperties.type!=='note')return;
   return (await load(row)).value;
  },invalidate(){lastRefresh=0;},connect,disconnect,connected,refresh,asset,rawFetch,sharedKeys,settingsSync,calendarLatest,calendarPublish,plannerNote,
  expiry:()=>expires, state:()=>({connected:connected(),assetCount:new Set([...meta.values()].filter(r=>!r.trashed&&r.appProperties?.type==="asset").map(r=>r.appProperties.key)).size,account,clientId:S.getItem('drive_client')||'',error,settingsReceived:S.getItem('drive_settings_received')==='1',conflicts:[...noteGroups()].filter(([id,rows])=>C.heads(rows,'note',id).length>1).map(([id])=>id)}),
  async conflicts(){await refresh(true);const items=[];for(const id of this.state().conflicts){const h=C.heads([...meta.values()],'note',id);items.push({id,versions:await Promise.all(h.map(async row=>({id:row.id,date:row.createdTime,note:(await load(row)).value})))});}return items;},
  async keepBoth(id){await engine.keepBoth(id);await refresh(true);window.dispatchEvent(new Event('suminote-network'));},
  queueSettings(){for(const key of sharedKeys)if(S.getItem(key)!==null)queueSetting(key,S.getItem(key));},
  exportSettings(){return Object.fromEntries(Array.from({length:S.length},(_,i)=>S.key(i)).filter(k=>/^(tt_|suminote_)/.test(k)&&!/(key|token|credential|recognition_settings|groq_settings|synced|versions|cloud_|index_stamp|pending_|sync_base|cleanup)/i.test(k)).map(k=>[k,S.getItem(k)]));}
 };
 window.addEventListener('online',()=>{lastRefresh=0;window.dispatchEvent(new Event('suminote-network'));});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&connected()){lastRefresh=0;window.dispatchEvent(new Event('suminote-network'));}});

})();
