const googleScope='https://www.googleapis.com/auth/tasks';
const graph='https://graph.microsoft.com/v1.0/me/todo/lists';
const tasks='https://tasks.googleapis.com/tasks/v1';
const auth='https://login.microsoftonline.com/common/oauth2/v2.0/';
const redirect=new URL('./task-callback.html',import.meta.url).href;
const encode=encodeURIComponent;
const offline=()=>window.SumiOffline?.localOnly||!navigator.onLine;
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
function googleLogin(client_id){
 if(!client_id||!window.google?.accounts?.oauth2)throw Error('Drive設定のOAuthクライアントIDとGoogle認証の読み込みを確認してください。');
 return new Promise((resolve,reject)=>{
  const fail=()=>reject(Error('Google Tasksの認証を完了できませんでした。権限とポップアップ設定を確認してください。'));
  google.accounts.oauth2.initTokenClient({client_id,scope:googleScope,include_granted_scopes:false,
   callback:r=>r.access_token&&r.scope?.split(' ').includes(googleScope)?resolve(r.access_token):fail(),error_callback:fail
  }).requestAccessToken({prompt:'select_account'});
 });
}
async function msLogin(client_id){
 if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(client_id))throw Error('Microsoft のアプリケーション（クライアント）IDを入力してください。');
 const popup=window.open('about:blank','_blank','width=540,height=700');
 if(!popup)throw Error('認証用ポップアップを許可してください。');
 const state=crypto.randomUUID(),verifier=b64(crypto.getRandomValues(new Uint8Array(48)));
 const challenge=b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
 const shared={client_id,redirect_uri:redirect,scope:'https://graph.microsoft.com/Tasks.ReadWrite'};
 const code=await new Promise((resolve,reject)=>{
  function stop(){clearInterval(timer);window.removeEventListener('message',recv);popup.close()}
  function recv(e){
   if(e.origin!==location.origin||e.source!==popup||e.data?.type!=='tt-ms-auth'||e.data.state!==state)return;
   stop();if(e.data.code)resolve(e.data.code);else reject(Error('Microsoftの許可が得られませんでした。組織の設定を確認してください。'));
  }
  const until=Date.now()+180000;
  const timer=setInterval(()=>{if(Date.now()>until||popup.closed){stop();reject(Error('認証画面が閉じました。ブラウザで再接続してください。'))}},1000);
  window.addEventListener('message',recv);
  popup.location.href=auth+'authorize?'+new URLSearchParams({...shared,state,response_type:'code',response_mode:'query',prompt:'select_account',code_challenge:challenge,code_challenge_method:'S256'});
 });
 const r=await fetch(auth+'token',{method:'POST',body:new URLSearchParams({...shared,grant_type:'authorization_code',code,code_verifier:verifier})});
 const data=await r.json();if(!r.ok||!data.access_token)throw Error('MicrosoftのSPAリダイレクトURIとアクセス許可を確認してください。');
 return data.access_token;
}
export function adapter(ms,token){
 const base=ms?graph:tasks;
 async function request(url,method='GET',body,etag){
  if(offline())throw Error('通信を有効にしてください。');
  if(!url.startsWith(base+'/')&&!url.startsWith(base+'?')&&url!==base)throw Error('取得先が不正です。');
  const r=await fetch(url,{method,redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{}),...(etag?{'If-Match':etag}:{})},body:body?JSON.stringify(body):undefined});
  if(!r.ok)throw Error(({401:'再接続してください',403:'APIの有効化と権限を確認してください',412:'相手側が更新されました。再比較してください',429:'時間をおいて再比較してください'})[r.status]||'通信エラー HTTP '+r.status);
  return r.status===204?null:r.json();
 }
 async function all(first){
  let url=first,out=[];const seen=new Set();
  while(url){
   if(seen.has(url))throw Error('一覧の取得に失敗しました。');
   seen.add(url);const page=await request(url);out.push(...(ms?page.value:page.items||[]));
   url=ms?page['@odata.nextLink']:page.nextPageToken?first+'&pageToken='+encode(page.nextPageToken):null;
  }return out;
 }
 const endpoint=id=>(ms?graph:tasks+'/lists')+'/'+encode(id)+'/tasks';
 const unpack=t=>({id:t.id,text:(t.title||'').trim(),done:t.status==='completed',due:(ms?t.dueDateTime?.dateTime:t.due)?.slice(0,10)||'',etag:t.etag||t['@odata.etag']});
 return {
  lists:async()=> (await all(ms?graph:tasks+'/users/@me/lists?maxResults=100')).map(x=>({id:x.id,name:ms?x.displayName:x.title})),
  read:async id=>(await all(endpoint(id)+(ms?'?$top=100':'?maxResults=100&showCompleted=true&showHidden=true&showDeleted=false'))).filter(x=>!x.deleted).map(unpack),
  async send(id,t,prev){
   const path=endpoint(id)+(prev?'/'+encode(prev.id):'');
   if(t.text.length>(ms?255:1024))throw Error('項目名が長すぎます。短くして再比較してください。');
   if(prev&&!same(unpack(await request(path)),prev))throw Error('外部の項目が変更されました。再比較してください。');
   const body={};
   if(t.text!==prev?.text)body.title=t.text;
   if(t.done!==prev?.done){body.status=t.done?'completed':ms?'notStarted':'needsAction';if(prev&&!ms&&!t.done)body.completed=null}
   if(t.due!==(prev?.due||'')){
    if(ms)body.dueDateTime=t.due?{dateTime:t.due+'T00:00:00',timeZone:'Tokyo Standard Time'}:null;
    else body.due=t.due?t.due+'T00:00:00.000Z':null;
   }
   const data=await request(path,prev?'PATCH':'POST',body,prev?.etag);
   const result=unpack(data||await request(path));if(!result.id||!same(t,result))throw Error('反映内容を再比較してください。');
   return result.id;
  }
 };
}
const value=t=>({text:t.text.trim(),done:!!t.done,due:t.due||''});
const same=(a,b)=>JSON.stringify(value(a))===JSON.stringify(value(b));
export function compare(local,remote,links){
 const rows=[],used=new Set(),bound=new Set(Object.values(links).map(x=>x.id));
 const byId=new Map(remote.map(x=>[x.id,x]));
 const count=(a,t)=>a.filter(x=>x.text.trim()===t.text.trim()).length;
 for(const l of local){
  const last=Object.hasOwn(links,l.id)?links[l.id]:null;
  const candidates=remote.filter(x=>!bound.has(x.id)&&x.text===l.text.trim());
  const r=last?byId.get(last.id):candidates.length===1&&count(local,l)===1?candidates[0]:null;
  if(r)used.add(r.id);
  if(!l.text.trim()||l.handwriting)continue;
  if(!r){rows.push({l,action:last?'lost':candidates.length?'ambiguous':'push'});continue}
  if(same(l,r)){if(!last||!same(l,last))rows.push({l,r,action:'pair'});continue}
  rows.push({l,r,action:!last?'conflict':same(l,last)?'pull':same(r,last)?'push':'conflict'});
 }
 for(const r of remote)if(!used.has(r.id)&&r.text){
  rows.push({r,action:bound.has(r.id)?'lost':local.some(x=>x.text.trim()===r.text)?'ambiguous':'pull'});
 }
 return rows;
}
export function draftFor(note,rows,uid,lists){
 let draft=structuredClone(note);
 const added=rows.filter(x=>x.choice==='pull'&&!x.l);
 const ids=new Set(draft.lists.todo.map(x=>x.id));
 if(added.length){
  const todo=added.map(({r},i)=>({id:'remote-'+i,...value(r)}));
  const result=lists.importAt({lists:{todo},pages:[]},draft,todo.map(x=>x.id),uid,{relation:'end',excludeDone:false});
  if(result.error)throw Error(result.error);
  draft=result.note;
  const fresh=draft.lists.todo.filter(x=>!ids.has(x.id));
  if(fresh.length!==added.length)throw Error('追加行を確認できません。');
  added.forEach((x,i)=>{if(!same(fresh[i],x.r))throw Error('取り込み内容を確認してください。');x.newId=fresh[i].id});
 }
 for(const x of rows)if(x.choice==='pull'&&x.l){
  const dest=draft.lists.todo.find(t=>t.id===x.l.id);
  Object.assign(dest,value(x.r));
 }
 return draft;
}
const label=t=>(t.done?'☑ ':'☐ ')+t.text+(t.due?' ｜ '+t.due:'');
function add(parent,tag,text,props={}){
 const el=document.createElement(tag);if(text!=null)el.textContent=text;
 Object.assign(el,props);parent.append(el);return el;
}
export function open(h){
 const noteId=h.current()?.id;
 if(!noteId||window.TTLists.listKind(h.current())!=='todo')throw Error('ToDoを開いてください。');
 const dialog=add(document.body,'dialog',null,{id:'task-link-dialog'});
 add(dialog,'style',`
 #task-link-dialog{box-sizing:border-box;width:min(660px,96vw);max-height:88dvh;overflow:auto;padding:18px;color:#213a55;border:1px solid #bdcddd;border-radius:14px;background:white;line-height:1.55;font-size:14px}
 #task-link-dialog::backdrop{background:#10273966}
 #task-link-dialog :is(button,select,input){min-height:36px;max-width:100%;box-sizing:border-box;border:1px solid #c5d5e2;padding:6px 9px;border-radius:6px;background:white;color:inherit;font:inherit}
 #task-link-dialog button.go{background:#213a55;color:white}
 #task-link-dialog button:disabled{opacity:.55}
 #task-link-dialog .flex{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0}
 #task-link-dialog p{overflow-wrap:anywhere;margin:8px 0}
 #task-link-dialog .item{border-top:1px solid #dae4ed;padding:8px 0;overflow-wrap:anywhere}
 #task-link-dialog .bottom{position:sticky;bottom:-18px;background:#f2f7fb;padding:10px}
 #task-link-dialog [hidden]{display:none!important}
 `);
 const header=add(dialog,'div',null,{className:'flex'});
 add(header,'strong','ToDo連携 ｜ '+h.current().title).style.flex='1';
 const close=add(header,'button','閉じる',{onclick:()=>dialog.close()});
 add(dialog,'p','このメモと選択したリストの項目名・完了状態・期限（日付）を手動で同期します。階層は転送しません。メモ本文・手書き・添付・削除は対象外です。');
 const line=add(dialog,'div',null,{className:'flex'});
 const service=add(line,'select',null,{'ariaLabel':'サービス'});
 add(service,'option','Google Tasks',{value:'g'});add(service,'option','Microsoft To Do',{value:'m'});
 const connect=add(line,'button','接続して一覧を取得',{className:'go'});
 const msid=add(dialog,'input',null,{placeholder:'Microsoft アプリケーション（クライアント）ID',value:TTStorage.getItem('ms_tasks_client')||'',hidden:true});
 msid.style.width='100%';
 const info=add(dialog,'details');add(info,'summary','初回の接続設定');
 add(info,'p','Google はDrive設定と同じプロジェクトでGoogle Tasks APIを有効にし、タスクの編集を許可します。');
 add(info,'p','Microsoft Entra でSPAを登録し、Microsoft Graphの委任されたアクセス許可 Tasks.ReadWrite を設定してください。リダイレクトURIは次の通りです。');
 add(info,'p',redirect).style.userSelect='all';
 add(info,'p','対応関係はこのブラウザに保存します。共有リストへの送信は他の参加者にも見えます。');
 const pick=add(dialog,'div',null,{className:'flex',hidden:true});
 const list=add(pick,'select',null,{ariaLabel:'連携先リスト'});list.style.flex='1';list.style.minWidth='0';
 const check=add(pick,'button','変更を比較');
 const results=add(dialog,'div');
 const footer=add(dialog,'div',null,{className:'bottom'});
 const status=add(footer,'p','サービスを選んで接続してください。',{role:'status'});
 const apply=add(footer,'button','選んだ変更を反映',{className:'go',hidden:true});
 let api,rows=[],snapshot,links,key,busy=false,client;
 function clear(){results.replaceChildren();apply.hidden=true;rows=[]}
 service.onchange=()=>{api=null;clear();pick.hidden=true;msid.hidden=service.value!=='m';status.textContent='接続してください。'};
 list.onchange=()=>{clear();status.textContent='「変更を比較」を押してください。'};
 msid.oninput=()=>{api=null;clear();pick.hidden=true};
 dialog.oncancel=e=>{if(busy)e.preventDefault()};
 dialog.onclose=()=>{api=null;dialog.remove()};
 function action(fn){return async()=>{
  if(busy)return;
  const fields=[...dialog.querySelectorAll('input,button,select')].filter(x=>!x.disabled);
  try{
   if(offline())throw Error('インターネット接続と通信設定を確認してください。');
   if(h.current()?.id!==noteId)throw Error('対象のメモを開き直してください。');
   busy=true;fields.forEach(x=>x.disabled=true);
   await fn();
  }catch(e){clear();status.textContent=e.message+' 途中で停止した場合は再比較してください。'}
  finally{busy=false;fields.forEach(x=>x.disabled=false)}
 }}
 connect.onclick=action(async()=>{
  clear();pick.hidden=true;status.textContent='認証中…';
  const ms=service.value==='m';
  client=ms?msid.value.trim():TTDrive.state().clientId;
  api=adapter(ms,await (ms?msLogin(client):googleLogin(client)));
  if(ms)TTStorage.setItem('ms_tasks_client',client);
  const choices=await api.lists();list.replaceChildren();
  for(const x of choices)add(list,'option',x.name,{value:x.id});
  pick.hidden=!choices.length;status.textContent=choices.length?'対象リストを確認して比較してください。':'連携先にリストを作成してください。';
 });
 function validate(){
  if(h.current()!==snapshot.note||snapshot.note.updatedAt!==snapshot.stamp||JSON.stringify(snapshot.note.lists.todo)!==snapshot.json)throw Error('メモが変更されました。');
  if(TTStorage.getItem(key)!==snapshot.saved)throw Error('別の画面で連携が更新されました。');
 }
 check.onclick=action(async()=>{
  clear();status.textContent='比較中…';
  key='tasklinks:'+JSON.stringify([noteId,service.value,client,list.value]);
  const note=h.current();snapshot={note,stamp:note.updatedAt,json:JSON.stringify(note.lists.todo),saved:TTStorage.getItem(key)};
  links=Object.assign(Object.create(null),JSON.parse(snapshot.saved||'{}'));
  const remote=await api.read(list.value);validate();
  rows=compare(note.lists.todo,remote,links);
  const names={push:'外部へ送信',pull:'メモに取込',pair:'同内容を関連付け',conflict:'両側に差異',lost:'片側にないため保留',ambiguous:'同名のため保留'};
  const actions=add(results,'div',null,{className:'flex'});
  const refresh=()=>{const count=rows.filter(x=>x.choice).length;apply.hidden=!count;status.textContent=rows.length?'比較結果 '+rows.length+'件 ／ 反映対象 '+count+'件':'反映する変更はありません。'};
  for(const [kind,title] of [['pull','取込を選択'],['push','送信を選択'],['pair','関連付けを選択'],['','全解除']]){
   add(actions,'button',title,{onclick:()=>{for(const x of rows)if(x.select&&(!kind||x.action===kind)){x.select.value=kind;x.choice=kind}refresh()}});
  }
  for(const x of rows){
   const box=add(results,'div',null,{className:'item'});
   add(box,'strong',names[x.action]);
   if(x.l)add(box,'p','メモ　'+label(x.l));
   if(x.r)add(box,'p','外部　'+label(x.r));
   if(['lost','ambiguous'].includes(x.action))continue;
   const sel=x.select=add(box,'select',null,{ariaLabel:'反映方向'});
   add(sel,'option','今回は見送る',{value:''});
   for(const v of x.action==='conflict'?['pull','push']:[x.action])add(sel,'option',names[v],{value:v});
   sel.onchange=()=>{x.choice=sel.value;refresh()};
  }
  refresh();
 });
 apply.onclick=action(async()=>{
  const chosen=rows.filter(x=>x.choice),push=chosen.filter(x=>x.choice==='push'),pull=chosen.filter(x=>x.choice==='pull');
  if(!chosen.length||!confirm(service.selectedOptions[0].text+'「'+list.selectedOptions[0].text+'」\n外部へ送信 '+push.length+'件、メモに取込 '+pull.length+'件、関連付け '+(chosen.length-push.length-pull.length)+'件を反映しますか？'))return;
  async function sync(){
   validate();status.textContent='変更を再確認しています…';
   const current=await api.read(list.value);validate();
   for(const x of chosen){
    const now=x.r&&current.find(t=>t.id===x.r.id);
    if(x.r?(!now||!same(now,x.r)):current.some(t=>t.text===x.l.text.trim()))throw Error('外部リストが変わりました。');
   }
   const draft=pull.length?draftFor(snapshot.note,pull,h.uid,window.TTLists):null;
   function save(){const data=JSON.stringify(links);TTStorage.setItem(key,data);snapshot.saved=data}
   for(const [i,x] of push.entries()){
    validate();status.textContent='送信中 '+(i+1)+' / '+push.length;
    const id=await api.send(list.value,value(x.l),x.r);
    validate();links[x.l.id]={id,...value(x.l)};save();
   }
   validate();
   if(draft)await h.commitDraft(snapshot.note,draft);
   for(const x of chosen)if(x.choice!=='push')links[x.newId||x.l.id]={id:x.r.id,...value(x.r)};
   save();clear();status.textContent=chosen.length+'件を反映しました。';
  }
  if(navigator.locks?.request)await navigator.locks.request('ttnotes2-task-link',sync);else await sync();
 });
 dialog.showModal();
}
