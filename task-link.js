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
  async manageList(mode,title,id,expected){
   if(ms||!['create','rename','delete'].includes(mode))throw Error('対象外の操作です。');
   const url=tasks+'/users/@me/lists';
   if(mode!=='delete'&&(!title.trim()||title.length>1024))throw Error('リスト名は1〜1024文字で入力してください。');
   if(mode==='create')return request(url,'POST',{title:title.trim()});
   if(!id)throw Error('リストを選択してください。');
   const path=url+'/'+encode(id),latest=await request(path);
   if(!latest.etag||latest.title!==expected)throw Error('リストが変更されています。更新してください。');
   return mode==='delete'?request(path,'DELETE',null,latest.etag):request(path,'PATCH',{title:title.trim()},latest.etag);
  },
  lists:async()=> (await all(ms?graph:tasks+'/users/@me/lists?maxResults=100')).map(x=>({id:x.id,name:ms?x.displayName:x.title})),
  read:async id=>(await all(endpoint(id)+(ms?'?$top=100':'?maxResults=100&showCompleted=true&showHidden=true&showDeleted=false'))).filter(x=>!x.deleted).map(unpack),
  async board(id){
   const items=await all(endpoint(id)+'?maxResults=100&showCompleted=true&showHidden=false&showDeleted=false&showAssigned=true');
   return items.filter(x=>!x.deleted&&!x.hidden).map(x=>({...unpack(x),notes:x.notes||'',parent:x.parent||''}));
  },
  async writeBoard(id,patch,t){
   const path=endpoint(id)+(t?'/'+encode(t.id):''),body={};
   if(t&&!t.etag)throw Error('更新情報を取得できません。再読み込みしてください。');
   if(patch.text!==undefined&&patch.text!==t?.text)body.title=patch.text;
   if(patch.notes!==undefined&&patch.notes!==(t?.notes||''))body.notes=patch.notes;
   if(patch.due!==undefined&&patch.due!==(t?.due||''))body.due=patch.due?patch.due+'T00:00:00.000Z':null;
   if(patch.done!==undefined){body.status=patch.done?'completed':'needsAction';if(!patch.done)body.completed=null}
   if(!Object.keys(body).length)return;
   if(t&&(await request(path)).etag!==t.etag)throw Error('Google側で変更されています。最新の内容を確認してください。');
   await request(path,t?'PATCH':'POST',body,t?.etag);
  },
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
export function googleGroups(rows){
 return [rows.filter(x=>x.r&&!x.r.done),rows.filter(x=>x.r?.done),rows.filter(x=>!x.r)];
}
function googleView(root,rows,names,refresh){
 const [active,done,local]=googleGroups(rows);
 root.classList.add('googleTasks');
 const changed=done.filter(x=>x.l&&!x.l.done).length;
 if(changed)add(root,'p','Googleで完了・メモで未完了の項目が'+changed+'件あります。「完了済み」を開いて確認できます。');
 function group(items,title,fold){
  if(!items.length&&fold)return;
  const section=add(root,fold?'details':'section');
  const heading=add(section,fold?'summary':'h3',title+'（'+items.length+'）');
  if(!items.length){add(section,'p','未完了の差分はありません。');return}
  const bar=add(section,'div',null,{className:'flex'});
  function choose(kind){
   for(const x of items)if(x.select&&(!kind||x.action===kind)){x.choice=kind;x.select.value=kind}
   refresh();
  }
  for(const kind of ['pull','push','pair']){
   if(items.some(x=>x.action===kind))add(bar,'button',kind==='pull'?title+'の取込候補を全選択':kind==='push'?'送信候補を選択':'関連付けを選択',{onclick:()=>choose(kind)});
  }
  if(bar.childElementCount)add(bar,'button','選択を解除',{onclick:()=>choose('')});
  for(const x of items){
   const t=x.r||x.l;
   const box=add(section,'div',null,{className:'gRow'});
   add(box,'span',t.done?'✓':'',{className:t.done?'gCheck':'gCircle',ariaLabel:t.done?'完了':'未完了'});
   const body=add(box,'div');
   add(body,t.done?'s':'span',t.text);
   if(t.due)add(body,'small',t.due,{className:'gDue'});
   if(x.l&&x.r&&x.action!=='pair')add(body,'small','メモ　'+label(x.l));
   if(x.action!=='pull')add(body,'small',names[x.action]);
   if(['lost','ambiguous'].includes(x.action))continue;
   const sel=x.select=add(box,'select',null,{ariaLabel:t.text+'の反映方向'});
   add(sel,'option','見送る',{value:''});
   for(const v of x.action==='conflict'?['pull','push']:[x.action])add(sel,'option',names[v],{value:v});
   sel.onchange=()=>{x.choice=sel.value;refresh()};
  }
  if(fold)section.ontoggle=()=>{heading.textContent=title+'（'+items.length+'）'+(items.some(x=>x.choice)?' 選択中 '+items.filter(x=>x.choice).length+'件':'')};
 }
 group(active,'未完了',false);
 group(done,'完了済み',true);
 group(local,'メモのみ',true);
}
const sessions=new Map();
const autoKey=id=>'googleAuto:'+id;
const eligible=x=>!x.noCheck&&!x.handwriting&&x.text?.trim();
export function pending(items,links,ignored){
 return items.filter(x=>eligible(x)&&(links[x.id]?!same(x,links[x.id]):!ignored.has(x.id)));
}
export async function syncGoogle(s,h){
 const remote=await s.api.read(s.listId);
 const n=s.note();
 if(!s.live()||!n||s.composing||s.dirty)return 0;
 const links=Object.assign(Object.create(null),JSON.parse(TTStorage.getItem(s.key)||'{}'));
 const rows=compare(n.lists.todo.filter(eligible),remote,links);
 const pulls=rows.filter(x=>x.action==='pull'&&(x.l||!x.r.done)).map(x=>({...x,choice:'pull'}));
 const pairs=rows.filter(x=>x.action==='pair');
 const issues=rows.filter(x=>['lost','ambiguous','conflict'].includes(x.action));
 if(pulls.length){
  if(h.busy?.(n)){await flushGoogle(s,remote);return -1;}
  const draft=draftFor(n,pulls,h.uid,window.TTLists);
  await h.commitDraft(n,draft);
 }
 for(const x of [...pairs,...pulls])links[x.newId||x.l.id]={id:x.r.id,...value(x.r)};
 if(pairs.length||pulls.length)TTStorage.setItem(s.key,JSON.stringify(links));
 if(!s.live()||s.dirty||s.composing)return issues.length;
 const held=await flushGoogle(s,remote);
 return Math.max(held,issues.length);
}
export async function flushGoogle(s,snapshot){
 const {api,key,listId,ignored}=s;
 const get=()=>s.note()?.lists?.todo||[];
 const read=()=>Object.assign(Object.create(null),JSON.parse(TTStorage.getItem(key)||'{}'));
 const links=read(),todo=pending(get(),links,ignored).map(x=>({id:x.id,...value(x)}));
 if(!todo.length)return 0;
 const remote=snapshot||await api.read(listId);
 const reserved=new Set(remote.map(x=>x.text));
 let held=0;
 for(const t of todo){
  if(!s.live()||s.composing||s.dirty)break;
  const current=get(),now=current.find(x=>x.id===t.id);
  if(!now||!eligible(now)||!same(now,t))continue;
  const last=links[t.id],prev=last&&remote.find(x=>x.id===last.id);
  if(last&&prev&&same(prev,t)){
   links[t.id]={id:prev.id,...value(t)};
  }else{
   if(last?(!prev||!same(prev,last)||!prev.etag):(reserved.has(t.text)||current.filter(x=>eligible(x)&&x.text.trim()===t.text).length!==1)){
    held++;continue;
   }
   if(t.text.length>1024){held++;continue}
   const id=await api.send(listId,value(t),prev);
   reserved.add(t.text);
   links[t.id]={id,...value(t)};
  }
  TTStorage.setItem(key,JSON.stringify(links));
 }
 return held;
}
export function displayAuto(h){
 const id=h.current()?.id,b=document.getElementById('task-link-button');
 if(!b||!id)return;
 const s=sessions.get(id);
 const msg=s?.msg||(TTStorage.getItem(autoKey(id))?'要再接続':'');
 b.textContent=msg?'Google · '+msg:'移動・連携';
 b.title=s?s.name+' '+msg:'Google Tasks / Microsoft To Do';
}
function stopAuto(id){
 const s=sessions.get(id);
 if(s){clearTimeout(s.timer);sessions.delete(id)}
}
function runAuto(h,cfg,api){
 const {noteId,client,listId,name}=cfg;
 stopAuto(noteId);
 const s={api,listId,name,key:'tasklinks:'+JSON.stringify([noteId,'g',client,listId]),ignored:new Set(cfg.skip),
  note:()=>h.allNotes().find(x=>x.id===noteId&&!x.deleted),
  live:()=>sessions.get(noteId)===s&&!document.getElementById('task-link-dialog')&&!offline()&&TTStorage.getItem(autoKey(noteId))===JSON.stringify(cfg)};
 sessions.set(noteId,s);
 function show(msg){s.msg=msg;displayAuto(h)}
 function later(ms){clearTimeout(s.timer);if(sessions.get(noteId)===s)s.timer=setTimeout(tick,ms)}
 async function tick(){
  if(s.running)return;
  if(!s.live()||s.composing){
   if(offline())show('通信待ち');
   if(!TTStorage.getItem(autoKey(noteId))||TTStorage.getItem(autoKey(noteId))!==JSON.stringify(cfg)){stopAuto(noteId);displayAuto(h);return}
   later(5000);return;
  }
  s.running=true;s.dirty=false;
  try{
   const go=()=>s.live()?syncGoogle(s,h):0;
   const held=navigator.locks?.request?await navigator.locks.request('ttnotes2-task-link',go):await go();
   s.error='';show(held<0?'編集後に同期':held?'要確認 '+held:'双方向ON');later(held<0?10000:60000);
  }catch(e){
   if(e.message.includes('再接続')){stopAuto(noteId);displayAuto(h);h.notify('Google Tasksに再接続してください。');return}
   show('同期待ち');s.error=e.message;later(60000);
  }finally{s.running=false;if(s.dirty)later(5000)}
 }
 s.schedule=()=>{s.dirty=true;show('同期待ち');later(5000)};
 show('双方向ON');later(500);
}
if(typeof globalThis.addEventListener==='function'){
 window.addEventListener('online',()=>sessions.forEach(s=>s.schedule()));
 window.addEventListener('tt-todo-save',e=>sessions.get(e.detail)?.schedule());
 for(const type of ['compositionstart','compositionend'])window.addEventListener(type,e=>{
  if(e.target.matches?.('.todo-paper-text'))for(const s of sessions.values()){
   s.composing=type==='compositionstart';if(!s.composing)s.schedule();
  }
 },true);
}
export function movePlan(items,remote,links){
 const local=items.filter(eligible);
 if(!local.length)throw Error('移動できる文字項目がありません。手書きは文字に入力し直してください。');
 const names=new Set();
 for(const l of local){
  const title=l.text.trim();
  if(title.length>1024)throw Error('1024文字を超える項目があります。短くしてください。');
  if(names.has(title))throw Error('同名の項目があります。区別できる名前にしてください。');
  names.add(title);
 }
 const rows=compare(local,remote,links).filter(x=>x.l);
 const blocked=rows.find(x=>x.action!=='pair'&&(x.action!=='push'||x.r||remote.some(r=>r.text===x.l.text.trim())));
 if(blocked)throw Error('「'+blocked.l.text+'」の連携先が不明か内容が異なります。「変更を比較」で確認してください。');
 return {local,push:rows.filter(x=>x.action==='push'),pairs:rows.filter(x=>x.action==='pair')};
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
 #task-link-dialog .googleTasks{color:#202124;font:15px/1.5 Roboto,Arial,sans-serif}
 #task-link-dialog .googleTasks :is(summary,h3){cursor:pointer;padding:12px 0;margin:0;font-size:16px;font-weight:500;border-top:1px solid #e0e3e7}
 #task-link-dialog .googleTasks button{color:#0b57d0;border-radius:24px;font-size:13px}
 #task-link-dialog .gRow{display:grid;grid-template-columns:20px minmax(0,1fr) auto;gap:12px;padding:12px 4px;overflow-wrap:anywhere;align-items:start}
 #task-link-dialog .gRow:hover{background:#f6f9fe}
 #task-link-dialog .gRow :is(s,small){color:#5f6368}
 #task-link-dialog .gRow small{display:block;margin-top:4px}
 #task-link-dialog .gRow .gDue{color:#0b57d0;border:1px solid #dadce0;border-radius:16px;padding:2px 9px;width:fit-content}
 #task-link-dialog .gCircle{border:2px solid #747775;border-radius:50%;width:15px;height:15px;margin-top:2px}
 #task-link-dialog .gCheck{color:#0b57d0;font-size:20px;line-height:1}
 #task-link-dialog .gRow select{border-radius:20px;font-size:13px;color:#0b57d0}
 @media(max-width:500px){#task-link-dialog .gRow select{grid-column:2/4;justify-self:start}#task-link-dialog .gRow div{grid-column:2/4}}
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
 const auto=add(dialog,'div');
 function autoUI(){
  auto.replaceChildren();
  if(service.value!=='g')return;
  const cfg=JSON.parse(TTStorage.getItem(autoKey(noteId))||'null');
  const active=sessions.get(noteId);
  if(cfg){
   add(auto,'p','Google同期先　'+cfg.name+' ／ '+(active?.msg||'再接続後に再開してください。')+(active?.error?' '+active.error:''));
   add(auto,'button','自動同期をオフ', {onclick:()=>{
    stopAuto(noteId);TTStorage.removeItem(autoKey(noteId));displayAuto(h);autoUI();
   }});
  }
  if(pick.hidden||!list.value)return;
  const name=list.selectedOptions[0].text;
  if(!cfg){
   add(auto,'button','Google Task 連携 ToDoへ移動',{className:'go',onclick:action(async()=>{
    const move=async()=>{
     const note=h.current(),listId=list.value;
     key='tasklinks:'+JSON.stringify([noteId,'g',client,listId]);
     snapshot={note,stamp:note.updatedAt,json:JSON.stringify(note.lists.todo),saved:TTStorage.getItem(key)};
     clear();
     const verify=()=>{validate();if(TTStorage.getItem(autoKey(noteId)))throw Error('連携設定が変更されました。')};
     const map=Object.assign(Object.create(null),JSON.parse(snapshot.saved||'{}'));
     status.textContent='Googleの登録内容を確認中…';
     const remote=await api.board(listId);verify();
     const {local,push,pairs}=movePlan(note.lists.todo,remote,map);
     if(!confirm(['「'+note.title+'」 → Google「'+name+'」','新規 '+push.length+'件 ／ 同じ内容を連携 '+(local.length-push.length)+'件','完了済みを含む件名・期限・完了状態を移します。階層は平坦になります。手書き・添付・本文は元の用紙に残ります。','この端末で用紙を連携側に移し、今後の新規項目も双方向同期します。共有リストでは他の参加者にも表示されます。'].join('\n'))){status.textContent='移動を取り消しました。';return}
     function remember(l,id){
      verify();map[l.id]={id,...value(l)};
      const data=JSON.stringify(map);TTStorage.setItem(key,data);snapshot.saved=data;verify();
     }
     for(const x of pairs)remember(x.l,x.r.id);
     for(const [i,x] of push.entries()){
      verify();status.textContent='移動中 '+(i+1)+' / '+push.length;
      remember(x.l,await api.send(listId,value(x.l)));
     }
     verify();
     const cfg={noteId,listId,name,client,skip:[]};
     TTStorage.setItem('googleBoardList',listId);
     TTStorage.setItem(autoKey(noteId),JSON.stringify(cfg));
     if(TTStorage.getItem(autoKey(noteId))!==JSON.stringify(cfg))throw Error('連携設定を保存できませんでした。');
     runAuto(h,cfg,api);dialog.close();
     window.dispatchEvent(new Event('tt-google-moved'));
     h.notify(local.length+'件をGoogle「'+name+'」に連携しました。');
    };
    if(navigator.locks?.request)await navigator.locks.request('ttnotes2-task-link',move);else await move();
   })});
   add(auto,'p','用紙ごと移動します。登録済みの同一項目は再作成しません。途中で停止した場合、送信済みの項目はGoogleに残ります。');
  }
  const resume=cfg&&cfg.client===client&&cfg.listId===list.value;
  add(auto,'p','アプリを開いている間、約1分ごとに未完了の新着を取り込み、連携済みの件名・期限・完了を双方向に同期します。削除と競合は保留します。再起動・認証切れ後は再接続してください。');
  add(auto,'button',resume?'双方向同期を再開':'取り込んで双方向同期',{onclick:()=>{
   const note=h.current();
   if(note?.id!==noteId||!api||!confirm('「'+note.title+'」とGoogle「'+name+'」を同期しますか？新規ToDoもGoogleに送信します。既存の未連携項目の送信は「変更を比較」から選択してください。'))return;
   const settings=resume?cfg:{noteId,listId:list.value,name,client,skip:note.lists.todo.filter(eligible).map(x=>x.id)};
   TTStorage.setItem(autoKey(noteId),JSON.stringify(settings));runAuto(h,settings,api);dialog.close();
  }});
 }
 autoUI();
 const results=add(dialog,'div');
 const footer=add(dialog,'div',null,{className:'bottom'});
 const status=add(footer,'p','サービスを選んで接続してください。',{role:'status'});
 const apply=add(footer,'button','選んだ変更を反映',{className:'go',hidden:true});
 let api,rows=[],snapshot,links,key,busy=false,client;
 function clear(){results.replaceChildren();apply.hidden=true;rows=[]}
 service.onchange=()=>{api=null;clear();pick.hidden=true;msid.hidden=service.value!=='m';autoUI();status.textContent='接続してください。'};
 list.onchange=()=>{clear();autoUI();status.textContent='「変更を比較」を押してください。'};
 msid.oninput=()=>{api=null;clear();pick.hidden=true};
 dialog.oncancel=e=>{if(busy)e.preventDefault()};
 dialog.onclose=()=>{api=null;dialog.remove();sessions.get(noteId)?.schedule()};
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
  clear();pick.hidden=true;autoUI();status.textContent='認証中…';
  const ms=service.value==='m';
  client=ms?msid.value.trim():TTDrive.state().clientId;
  api=adapter(ms,await (ms?msLogin(client):googleLogin(client)));
  if(ms)TTStorage.setItem('ms_tasks_client',client);
  const choices=await api.lists();list.replaceChildren();
  for(const x of choices)add(list,'option',x.name,{value:x.id});
  pick.hidden=!choices.length;
  const saved=JSON.parse(TTStorage.getItem(autoKey(noteId))||'null');
  if(!ms&&saved&&choices.some(x=>x.id===saved.listId))list.value=saved.listId;
  autoUI();status.textContent=choices.length?'対象リストを確認して比較してください。':'連携先にリストを作成してください。';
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
 
  const refresh=()=>{const count=rows.filter(x=>x.choice).length;apply.hidden=!count;status.textContent=rows.length?'比較結果 '+rows.length+'件 ／ 反映対象 '+count+'件':'反映する変更はありません。'};
  if(service.value==='g'){
   googleView(add(results,'div'),rows,names,refresh);
   refresh();return;
  }
  const actions=add(results,'div',null,{className:'flex'});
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
  if(!chosen.length||!confirm(service.selectedOptions[0].text+'「'+list.selectedOptions[0].text+'」\n外部へ送信 '+push.length+'件、メモに取込 '+pull.length+'件、関連付け '+(chosen.length-push.length-pull.length)+'件'+(service.value==='g'?'\nうちGoogleで完了済み '+chosen.filter(x=>x.r?.done).length+'件':'')+'を反映しますか？'))return;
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

// Keep the live Google view separate from the editable local paper copies.
export function googleSections(rows,query=''){
 const q=query.trim().normalize('NFKC').toLowerCase();
 const match=t=>!q||[t.text,t.notes,t.due].join(' ').normalize('NFKC').toLowerCase().includes(q);
 const active=rows.filter(t=>!t.done),ids=new Set(active.map(t=>t.id)),children=new Map();
 for(const t of active)if(t.parent&&ids.has(t.parent)){
  if(!children.has(t.parent))children.set(t.parent,[]);
  children.get(t.parent).push(t);
 }
 const ordered=[],seen=new Set();
 function visit(t,depth){
  if(seen.has(t.id))return;
  seen.add(t.id);
  if(match(t))ordered.push({...t,depth});
  for(const sub of children.get(t.id)||[])visit(sub,depth+1);
 }
 for(const t of active)if(!ids.has(t.parent))visit(t,0);
 for(const t of active)visit(t,0);
 return [ordered,rows.filter(t=>t.done&&match(t))];
}
export function googleBoard(root,visible){
 const bar=add(root,'div',null,{className:'gt-actions'});
 const btn=(p,label,fn)=>add(p,'button',label,{type:'button',onclick:fn});
 const connect=btn(bar,'Google Tasks に接続',login);
 const pick=add(bar,'select',null,{ariaLabel:'Googleのリスト',hidden:true});
 const reload=btn(bar,'更新',()=>load(true));
 const change=btn(bar,'表示を終了',()=>{api=null;filter.value='';completed=false;pick.replaceChildren();rows=[];draw();state('Google表示を終了しました。連携メモの自動同期は各メモで設定できます。');controls()});

 const msg=add(root,'p','Googleのリストを直接表示します。単独ToDoは送信されません。',{role:'status',className:'gt-message'});
 const actions=add(root,'div',null,{className:'gt-actions'});
 const create=btn(actions,'詳細を指定して追加',()=>edit());
 const tools=add(root,'details',null,{className:'gt-tools'});
 add(tools,'summary','リストの管理');
 const ops=add(tools,'div',null,{className:'gt-actions'});
 const newList=btn(ops,'＋ 新規リスト',()=>manage('create'));
 const rename=btn(ops,'名前を変更',()=>manage('rename'));
 const remove=btn(ops,'リストを削除',()=>manage('delete'));remove.style.color='#ac2531';
 bar.after(tools);
 const fast=add(root,'div',null,{className:'gt-actions gt-fast'});
 const entry=add(fast,'input',null,{placeholder:'タスクを入力 → Enter で連続追加',ariaLabel:'タスク名',maxLength:1024,enterKeyHint:'enter'});
 const submit=btn(fast,'＋ 追加',enqueue);
 const pendingLine=add(root,'small','',{role:'status'});
 const recovery=add(root,'textarea',null,{hidden:true,readOnly:true,ariaLabel:'登録未確認のタスク'});
 const dismiss=btn(root,'未確認の控えを閉じる',()=>{recovery.hidden=dismiss.hidden=true;recovery.value=''});dismiss.hidden=true;
 let sending=false;
 const queue=[];
 entry.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(!e.repeat)enqueue()}};
 entry.oninput=controls;
 function enqueue(){
  const title=entry.value.trim();
  if(!title||!api||!pick.value||editing||stale||(busy&&!sending))return;
  queue.push(title);entry.value='';entry.focus();
  pendingLine.textContent='送信待ち '+queue.length+'件';
  if(sending)return;
  const id=pick.value,name=pick.selectedOptions[0].text;
  sending=true;
  guard(async()=>{
   try{
    do{
     while(queue.length){
      await api.writeBoard(id,{text:queue[0]});
      queue.shift();pendingLine.textContent=queue.length?'送信待ち '+queue.length+'件':'';
     }
     await read(false);
    }while(queue.length);
   }catch(e){
    if(queue.length){
     recovery.value+=[name+' ／ 登録未確認（再入力前にGoogleで確認）',...queue.splice(0),''].join('\n');
     recovery.hidden=dismiss.hidden=false;pendingLine.textContent='';
    }
    throw e;
   }finally{sending=false}
  });
 }
 function manage(mode){
  if(busy||editing||entry.value.trim())return;
  const id=pick.value,name=pick.selectedOptions[0]?.text;
  let title='';
  if(mode==='delete'){
   if(!name||prompt('Googleの「'+name+'」と中の全タスク（完了済みを含む）を削除します。連携用紙は残り、同期が停止します。削除するにはリスト名を入力してください。')!==name)return;
  }else{
   title=prompt(mode==='create'?'新しいGoogleリスト名':'リスト名を変更',mode==='create'?'':name)?.trim();
   if(!title||mode==='rename'&&title===name)return;
  }
  guard(async()=>{
   const result=await api.manageList(mode,title,id,name);
   stale=true;tools.open=false;
   if(mode!=='rename'){
    pick.replaceChildren();rows=[];filter.value='';completed=false;draw();
    TTStorage.setItem('googleBoardList',result?.id||'');
   }
   await read(true);
  });
 }
 const filter=add(actions,'input',null,{type:'search',placeholder:'タスク・詳細を検索',ariaLabel:'タスクを検索'});
 filter.oninput=draw;
 const body=add(root,'div',null,{className:'gt-body'});
 let api=null,rows=[],busy=false,editing=false,completed=false,stale=false;
 function state(text){msg.textContent=text}
 function controls(){
  connect.hidden=!!api;pick.hidden=reload.hidden=change.hidden=!api;
  fast.hidden=actions.hidden=!api||!pick.value;
  tools.hidden=!api;
  submit.disabled=editing||stale||(busy&&!sending);
  entry.readOnly=submit.disabled;
  newList.disabled=busy||editing||!!entry.value.trim();
  rename.disabled=remove.disabled=newList.disabled||!pick.value||stale;
  for(const b of [connect,pick,reload,change,create])b.disabled=busy||editing;
  if(entry.value.trim())pick.disabled=change.disabled=reload.disabled=true;
  create.disabled=busy||editing||stale;
  body.inert=busy||editing||stale;
 }
 async function guard(work){
  if(busy)return;
  busy=true;controls();
  try{await work()}catch(e){
   if(e.message.includes('再接続')){if(entry.value.trim()){recovery.value+=entry.value+'（未送信）';recovery.hidden=dismiss.hidden=false;entry.value=''}api=null;filter.value='';pick.replaceChildren();rows=[];draw()}
   if(api)stale=true;
   state(e.message+(stale&&api?' 「更新」で最新の状態を確認してください。':''));
  }finally{busy=false;controls()}
 }
 function login(){
  guard(async()=>{
   if(offline())throw Error('オンラインで接続してください。');
   state('Google アカウントを確認中…');
   const next=adapter(false,await googleLogin(window.TTDrive?.state()?.clientId));
   api=next;await read(true);
  });
 }
 async function read(lists){
  state('Google Tasks を更新中…');
  if(lists){
   const choices=await api.lists(),previous=pick.value||TTStorage.getItem('googleBoardList');
   pick.replaceChildren();
   for(const l of choices)add(pick,'option',l.name,{value:l.id});
   if(choices.some(l=>l.id===previous))pick.value=previous;
   if(previous!==pick.value){rows=[];draw()}
  }
  if(!pick.value){state('Googleにリストがありません。');return}
  rows=await api.board(pick.value);stale=false;draw();
  state('未完了 '+rows.filter(t=>!t.done).length+' 件　·　'+new Date().toLocaleTimeString('ja-JP')+' 更新');
 }
 function load(lists=false){
  if(api&&!editing&&visible())return guard(()=>read(lists));
 }
 pick.onchange=()=>{
  TTStorage.setItem('googleBoardList',pick.value);
  rows=[];stale=true;filter.value='';completed=false;draw();load();
 };
 function draw(){
  body.replaceChildren();
  const [active,done]=googleSections(rows,filter.value);
  function item(parent,t){
   const row=add(parent,'div',null,{className:'gt-row'+(t.done?' gt-done':'')});
   row.style.marginInlineStart=Math.min(t.depth||0,3)*16+'px';
   const check=btn(row,t.done?'✓':'',()=>save(t,{done:!t.done}));
   check.className='gt-check';check.setAttribute('aria-label',(t.done?'未完了に戻す ':'完了にする ')+t.text);
   const title=btn(row,'',()=>edit(t));title.className='gt-task';
   add(title,'span',t.text||'（無題）');
   if(t.notes)add(title,'small',t.notes);
   if(t.due)add(title,'time',t.due.replaceAll('-','/'));
  }
  if(!active.length&&api&&pick.value&&!stale)add(body,'p',filter.value?'該当する未完了タスクはありません':'未完了タスクはありません');
  for(const t of active)item(body,t);
  if(done.length){
   const fold=add(body,'details',null,{open:completed||!!filter.value});
   add(fold,'summary','完了済み（'+done.length+'）');
   let rendered=false;
   const expand=()=>{if(fold.open&&!rendered){rendered=true;for(const t of done)item(fold,t)}};
   fold.ontoggle=()=>{if(fold.isConnected){completed=fold.open;expand()}};expand();
  }
 }
 function edit(t){
  if(busy||editing||stale)return;
  editing=true;controls();
  const box=add(document.body,'dialog',null,{className:'gt-edit'});
  add(box,'h3',t?'タスクを編集':'タスクを追加');
  add(box,'p','Google Tasks ／ '+pick.selectedOptions[0].text);
  const form=add(box,'form');
  const input=add(form,'input',null,{placeholder:'タスク名',ariaLabel:'タスク名',required:true,maxLength:1024,value:t?.text||''});
  const notes=add(form,'textarea',null,{placeholder:'詳細',ariaLabel:'詳細',maxLength:8192,rows:4,value:t?.notes||''});
  const label=add(form,'label','期限 ');
  const due=add(label,'input',null,{type:'date',value:t?.due||''});
  const line=add(form,'div',null,{className:'gt-actions'});
  btn(line,'キャンセル',()=>box.close());
  add(line,'button','Googleに保存',{type:'submit'});
  box.onclose=()=>{editing=false;box.remove();controls()};
  form.onsubmit=e=>{
   e.preventDefault();if(!input.value.trim()){input.focus();return}
   const patch={text:input.value.trim(),notes:notes.value,due:due.value};
   save(t,patch,box);
  };
  box.showModal();input.focus();
 }
 function save(t,patch,box){
  return guard(async()=>{
   if(box){box.querySelector('form').inert=true;box.oncancel=e=>e.preventDefault()}
   state('Google に保存中…');
   try{
    const id=pick.value;
    const go=()=>api.writeBoard(id,patch,t);
    if(navigator.locks?.request)await navigator.locks.request('ttnotes2-task-link',go);else await go();
    box?.close();stale=true;await read(false);
   }catch(e){
    if(box?.open){
     box.querySelector('form').inert=false;box.oncancel=null;
     box.querySelector('p').textContent=e.message+' 保存状況を確認してください。';
     box.querySelector('[type=submit]').disabled=true;
    }
    throw e;
   }
  });
 }
 window.addEventListener('tt-google-moved',()=>{if(!entry.value.trim()&&!busy&&!editing){pick.replaceChildren();rows=[];filter.value='';completed=false;draw();controls()}});
 const tick=()=>{if(!entry.value.trim()&&!document.hidden&&navigator.onLine&&visible()&&api&&!busy&&!editing&&!body.contains(document.activeElement))load(true)};
 window.addEventListener('online',tick);document.addEventListener('visibilitychange',tick);
 setInterval(tick,60000);controls();return tick;
}
