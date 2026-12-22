import {axisLayout} from './planner-layout.mjs?v=rc32.1'
import {weeklyLayout} from './calendar.mjs?v=rc32.1'
import {calendarPayload,calendarRecord,activeCalendarDelta,combinedCalendar,retainedDeltas,explicitCoverage} from './calendar-sync.mjs?v=rc32.1'
const redirect=new URL('./outlook-callback.html',import.meta.url).href;
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
async function msLogin(client_id,tenant){
 if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(tenant))throw Error('ディレクトリ（テナント）IDを確認してください')
 const auth='https://login.microsoftonline.com/'+tenant+'/oauth2/v2.0/'
 if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(client_id))throw Error('Microsoft のアプリケーション（クライアント）IDを入力してください。');
 const popup=window.open('about:blank','_blank','width=540,height=700');
 if(!popup)throw Error('認証用ポップアップを許可してください。');
 const state=crypto.randomUUID(),verifier=b64(crypto.getRandomValues(new Uint8Array(48)));
 const challenge=b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
 const shared={client_id,redirect_uri:redirect,scope:'https://graph.microsoft.com/Calendars.ReadBasic'};
 const code=await new Promise((resolve,reject)=>{
  function stop(){clearInterval(timer);window.removeEventListener('message',recv);popup.close()}
  function recv(e){
   if(e.origin!==location.origin||e.source!==popup||e.data?.type!=='tt-outlook-auth'||e.data.state!==state)return;
   stop();if(e.data.code)resolve(e.data.code);else reject(Error('Microsoftの許可が得られませんでした。組織の設定を確認してください。'));
  }
  const until=Date.now()+180000;
  const timer=setInterval(()=>{if(Date.now()>until||popup.closed){stop();reject(Error('認証画面が閉じました。ブラウザで再接続してください。'))}},1000);
  window.addEventListener('message',recv);
  popup.location.href=auth+'authorize?'+new URLSearchParams({...shared,state,response_type:'code',response_mode:'fragment',prompt:'select_account',code_challenge:challenge,code_challenge_method:'S256'});
 });
 const r=await fetch(auth+'token',{method:'POST',cache:'no-store',redirect:'error',body:new URLSearchParams({...shared,grant_type:'authorization_code',code,code_verifier:verifier})});
 const data=await r.json();if(!r.ok||!data.access_token)throw Error('MicrosoftのSPAリダイレクトURIとアクセス許可を確認してください。');
 if(!data.scope?.split(' ').some(x=>x.toLowerCase().split('/').pop()==='calendars.readbasic'))throw Error('Calendars.ReadBasic の許可がありません')
 return {token:data.access_token,until:Date.now()+Math.max(0,(Number(data.expires_in)||0)-60)*1000};
}
const day=86400000,jst=9*3600000,iso=n=>new Date(n).toISOString().slice(0,10)
export function period(bg){
 const m=/^(W[1-9]|M[123]|T[12]|D[12])-(\d{4}-\d\d-\d\d)(?:-((?:work|nomemo|spread|axis)(?:-[a-z0-9-]+)?))?\.png$/.exec(bg?.asset?.name)
 if(!m)return null
 const t=['W7','W9'].includes(m[1])?'W8':m[1],d=new Date(m[2]+'T00:00:00Z')
 if(!Number.isFinite(+d)||iso(d)!==m[2])return null
 const days=t[0]==='M'?new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate():t[0]==='W'?7:t[0]==='T'?3:1
 const variant=m[3]||'',fullMonth=variant.split('-').includes('fullmonth'),two=variant.split('-').includes('two'),memoPercent=Number(variant.match(/(?:^|-)memo(\d+)(?:-|$)/)?.[1]||40),work=variant.split('-').includes('work'),spread=variant.split('-').includes('spread'),axis=variant.match(/(?:^|-)axis-([hv])(?:-|$)/)?.[1]||null,noMemo=variant.split('-').includes('nomemo')||!axis&&t==='D1'&&spread;const offset=(d.getUTCDay()+6)%7,first=+d-jst-(fullMonth?offset*day:0),displayDays=fullMonth?Math.ceil((offset+days)/7)*7:two?14:work?5:days;return {t,fullMonth,two,memoPercent,monthFirst:+d-jst,legacy:m[1]==='W8',modern:m[1]==='W7',days:displayDays,work,spread,noMemo,axis,variant,selected:variant.match(/spread-(\d{4}-\d\d-\d\d)$/)?.[1],first,offset:fullMonth?0:offset}
}
export async function read(view,token,titles,signal){
 const base='https://graph.microsoft.com/v1.0/me/calendar/calendarView'
 let url=base+'?'+new URLSearchParams({startDateTime:new Date(view.first).toISOString(),endDateTime:new Date(view.first+view.days*day).toISOString(),$select:'start,end,isAllDay,isCancelled,showAs'+(titles?',sensitivity,subject':''),$top:'250'})
 const items=[]
 for(let i=0;url;i++){
  if(i>=20||new URL(url).origin!=='https://graph.microsoft.com')throw Error('予定表の続きが取得できません')
  const r=await fetch(url,{cache:'no-store',credentials:'omit',redirect:'error',signal,headers:{Authorization:'Bearer '+token,Prefer:'outlook.timezone="UTC"'}})
  if(!r.ok)throw Error(r.status===401?'認証期限切れ。再接続してください':r.status===403?'アクセス拒否。会社の利用許可と権限を確認してください':'Outlook取得エラー '+r.status)
  const data=await r.json()
  for(const e of data.value){
   if(e.isCancelled||e.showAs==='free')continue
   const time=x=>Date.parse(x.dateTime.replace(/(\.\d{3})\d+/,'$1').replace(/Z?$/,'Z'))
   const a=(time(e.start)-view.first)/60000,b=(time(e.end)-view.first)/60000
   if(!Number.isFinite(a+b)||b<=a)continue
   for(let j=Math.max(0,Math.floor(a/1440));j<view.days&&j*1440<b;j++)
    items.push({j,a:Math.max(0,a-j*1440),b:Math.min(1440,b-j*1440),all:e.isAllDay,title:titles&&e.sensitivity==='normal'&&e.subject?String(e.subject).slice(0,160):'予定あり'})
  }
  url=data['@odata.nextLink']
 }
 return items.sort((a,b)=>a.j-b.j||a.a-b.a)
}
const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(Math.floor(n%60)).padStart(2,'0')
export function inspectEvent(v,e){
 const box=document.createElement('dialog')
 box.setAttribute('aria-label','予定の詳細')
 box.style.cssText='width:min(480px,92vw);max-height:80dvh;overflow:auto;border:1px solid #bccfdb;border-radius:14px;padding:0;color:#213a55;white-space:pre-wrap;overflow-wrap:anywhere'
 const head=document.createElement('header');head.style.cssText='position:sticky;top:0;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;background:#fff;border-bottom:1px solid #dbe4eb;padding:14px 18px'
 const content=document.createElement('div');content.style.cssText='padding:0 18px 18px;line-height:1.6'
 const add=(tag,s,host=content)=>{const a=document.createElement(tag);a.textContent=s;host.append(a);return a}
 const fmt=ms=>new Date(ms+jst).toISOString().slice(0,16).replace('T',' ')
 const info=e.detail
 add('strong',e.start!=null?fmt(e.start)+' ～ '+fmt(e.end)+(e.all?'（終日・終了日を含まず）':''):iso(v.first+jst+e.j*day)+' '+(e.all?'終日':clock(e.a)+'–'+clock(e.b)),head)
 const close=add('button','閉じる',head);close.type='button';close.className='secondary-small';close.style.cssText='flex:none;white-space:nowrap';close.autofocus=true;close.onclick=()=>box.close()
 const top=()=>{close.focus({preventScroll:true});box.scrollTop=0}
 function show(){
  add('h3',info?.subject||e.title)
  if(info?.place)add('p','場所　'+info.place)
  if(info?.body)add('p',info.body+(info.body.length>=2020?'…（冒頭のみ）':''))
  if(!info?.body&&!info?.place)add('p','場所・説明の情報はありません。')
 }
 if(info&&e.title==='予定あり'){
  const b=add('button',info.private?'非公開の内容を今回だけ表示':'この予定の詳細を表示')
  b.style.display='block';b.style.margin='16px 0';b.onclick=()=>{b.remove();show();top()}
 }else show()
 box.append(head,content);box.onclose=()=>box.remove();document.body.append(box);box.showModal();top()
}

let sizeFactor
export function eventScale(){
 if(!sizeFactor){
  try{sizeFactor=Number(globalThis.TTStorage?.getItem('tt_calendar_font'))}catch{}
  if(![.8,.9,1,1.15,1.3,1.5].includes(sizeFactor))sizeFactor=1
 }
 return sizeFactor
}
export function setEventScale(factor){
 sizeFactor=factor
 try{globalThis.TTStorage?.setItem('tt_calendar_font',String(factor))}catch{}
}
export function paint(ctx,v,items,hits=[]){
 const factor=eventScale()
 const {t,days,offset}=v,axis=v.axis?axisLayout(v):null
 function chip(x,y,w,h,label,event){
  hits.push({x,y,w,h,event})
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.fillStyle='#d6ebffeb';ctx.fillRect(x,y,w,h);ctx.fillStyle='#20679e';ctx.fillRect(x,y,2,h)
  ctx.fillStyle='#fff';ctx.fillRect(x+2,y,w-2,Math.min(1.35,h*.1))
  ctx.fillStyle='#7499b6';ctx.fillRect(x,y+h-Math.min(1.35,h*.12),w,Math.min(1.35,h*.12))
  const count=Math.min(3,Math.max(1,Math.floor((h-1)/(factor>1?15*factor+1:14.6*factor))))
  const pitch=Math.min(17*factor,(h-1)/count),font=Math.max(1,Math.min(15*factor,pitch-1))
  ctx.font=font+'px sans-serif';ctx.fillStyle='#173c60';ctx.textBaseline='middle'
  const text=Array.from(label.replace(/\s+/g,' ').trim()),lines=[],available=Math.max(1,w-9)
  let i=0
  while(i<text.length&&lines.length<count){
   const line=[]
   while(i<text.length){
    if(line.length&&ctx.measureText(line.join('')+text[i]).width>available)break
    line.push(text[i++])
   }
   if(i<text.length&&lines.length===count-1){
    while(line.length&&ctx.measureText(line.join('')+'…').width>available)line.pop()
    line.push('…')
   }
   lines.push(line.join(''))
  }
  lines.forEach((line,k)=>ctx.fillText(line,x+5,y+h/2+(k-(lines.length-1)/2)*pitch))
  ctx.restore()

 }
 for(let j=0;j<days;j++){
  const list=items.filter(e=>e.j===j),wideY=v.work?140+j*188:140+Math.min(5,j)*152+Math.max(0,j-5)*90,h=v.work?188:j<5?152:90
  function stack(x,y,w,n,rows=list,height=20){
   if(rows.length&&n>1)height=Math.min(54*factor,n*height/Math.min(n,rows.length))
   rows.slice(0,n).forEach((e,i)=>chip(x,y+i*height,w,height-1,i===n-1&&rows.length>n?'ほか '+(rows.length-n+1)+' 件':(e.all?'終日':clock(e.a))+' '+e.title,e))
  }
  function timeline(x,y,w,b,start,stop){
   const a=list.filter(e=>!e.all&&e.b>start&&e.a<stop)
   let group=[],ends=[],until=-1
   function flush(){
    const l=w/ends.length
    for(const [e,col] of group){
    const top=(Math.max(e.a,start)-start)*b/(stop-start),bottom=(Math.min(e.b,stop)-start)*b/(stop-start)
    chip(x+l*col,y+top,Math.max(.1,l-.8),Math.max(.5,bottom-top-.4),e.title,e)
    }
    ends=[];group=[]
   }
   for(const e of a){
    if(group.length&&e.a>=until)flush()
    let col=ends.findIndex(end=>end<=e.a)
    if(col<0)col=ends.length
    ends[col]=e.b;until=Math.max(until,e.b);group.push([e,col])
   }
   if(group.length)flush()
  }
  if(axis){
   const b=axis.boxes.find(b=>b.j===j);if(!b)continue;
   const listBox=(r,rows=list)=>{
    const n=Math.max(1,Math.floor(r.h/18));stack(r.x,r.y,r.w,n,rows,Math.max(8,r.h/n))
   };
   if(b.kind==='timeline'){
    const z=b.schedule;timeline(z.x,z.y,z.w,z.h,b.timeStart,b.timeStop);
    const a=b.all;listBox({x:a.x,y:a.y+15,w:a.w,h:a.h-15},list.filter(e=>e.all||e.b<=b.timeStart||e.a>=b.timeStop))
   }else if(b.kind==='bands'){
    for(const z of b.columns)timeline(z.x,z.y+6,z.w,Math.max(1,z.h-6),z.start,z.stop);
    if(b.all.h>10)listBox(b.all,list.filter(e=>e.all||e.b<=b.columns[0].start||e.a>=b.columns.at(-1).stop))
   }else if(b.kind==='rowlist'){
    const r=b.schedule,gap=3,shown=Math.min(4,list.length),w=(r.w-gap*Math.max(0,shown-1))/Math.max(1,shown);
    list.slice(0,shown).forEach((e,i)=>chip(r.x+i*(w+gap),r.y,w,r.h,i===shown-1&&list.length>shown?'ほか '+(list.length-i)+' 件':(e.all?'終日':clock(e.a))+' '+e.title,e));
   }else listBox(b.schedule);
  }else if(t==='W8'&&v.modern){
   const l=weeklyLayout(v.work,v.noMemo),b=l.box(j);
   if(j>=5){
    // A single chronological list, including all-day and off-hours events.
    const rows=list, cap=Math.max(1,Math.floor((b.h-29)/18));
    stack(b.x+7,b.y+28,b.w-14,cap,rows,Math.max(17,(b.h-29)/cap));
   }else{
    for(const [k,z] of l.columns.entries())timeline(z.x+29,b.y,z.w-31,b.h*(k===2?.6:1),480+k*300,k===2?1260:780+k*300);
    const z=l.columns[2],all=list.filter(e=>e.all),limit=3,step=(b.h*.4-16)/Math.max(1,Math.min(limit,all.length));
    all.slice(0,limit).forEach((e,i)=>chip(z.x+3,b.y+b.h*.6+15+i*step,z.w-5,Math.max(1,step-1),i===limit-1&&all.length>limit?'ほか '+(all.length-i)+' 件':e.title,e));
    stack(25,b.y+72,60,2,list.filter(e=>!e.all&&(e.b<=480||e.a>=1260)),25);
   }
  }else if(t==='W8'&&!v.legacy){
   const stepX=v.noMemo?496:228
   timeline(116,wideY,stepX-30,h,480,780)
   timeline(116+stepX,wideY,stepX-30,h,780,1080)
   timeline(116+2*stepX,wideY,stepX-30,h*.6,1080,1260)
   const all=list.filter(e=>e.all),limit=j<5?3:2,step=(h*.4-2)/Math.max(1,Math.min(limit,all.length))
   all.slice(0,limit).forEach((e,i)=>chip(122+2*stepX,wideY+h*.6+1+i*step,stepX-37,step-1,i===limit-1&&all.length>limit?'ほか '+(all.length-i)+' 件':e.title,e))
   stack(v.noMemo?25:829,wideY+(v.noMemo?69:43),v.noMemo?60:75,1,list.filter(e=>!e.all&&(e.b<=480||e.a>=1260)))
  }else if(t==='W8'){
   for(let k=0;k<3;k++)timeline(116+228*k,wideY,198,h,420+300*k,720+300*k)
   stack(829,wideY+43,75,1,list.filter(e=>e.all||e.b<=420||e.a>=1320))
  }else if(t==='W1'||t==='T1'||t==='D1'){
   const w=t==='D1'&&!v.noMemo?320:686/days,x=78+j*w
   timeline(x,175,w,880,360,1320);stack(x+1,121,w-2,1,list.filter(e=>e.all||e.b<=360||e.a>=1320),17)
  }else if(t==='M3')stack(113,161+j*30,320,1,list,25)
  else if(t[0]==='M'){
   const b=(t==='M1'?910:650)/Math.ceil((offset+days)/7),k=j+offset
   stack(35+k%7*105,194+Math.floor(k/7)*b,99,Math.floor((b-30)/19),list,19)
  }else if(t==='W2'||t==='W3')stack(113,144+133*j,t==='W2'?247:603,6)
  else if(t==='T2')for(let k=0;k<3;k++)stack(34+j*247,211+k*180,229,7,list.filter(e=>(e.a<720?0:e.a<1080?1:2)===k))
  else if(t==='D2')stack(32,165,730,5)
  else if(t==='W6')for(let k=0;k<2;k++)timeline(154,wideY+k*h/2+15,608,h/2-15,360+480*k,840+480*k)
  else for(let k=0;k<2;k++)stack(150,wideY+k*h/2+2,t==='W5'?300:600,j<5?3:2,list.filter(e=>Number(e.a>=720)===k))
 }
}
function calendarDB(value,recordKey='ics'){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('ttnotes2-calendar-v1',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('local')
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>{
   const db=req.result;
   try{
    const tx=db.transaction('local',value===undefined?'readonly':'readwrite'),store=tx.objectStore('local');
    const op=value===undefined?store.get(recordKey):value===null?store.delete(recordKey):store.put(value,recordKey);
    tx.oncomplete=()=>{db.close();resolve(op.result)};
    tx.onabort=()=>{db.close();reject(tx.error)};
   }catch(e){db.close();reject(e)}
  }
 })
}
export function setup(getPage,getGeometry,button){
 const dlg=document.createElement('dialog')
 dlg.style.cssText='width:min(500px,94vw);max-height:90dvh;overflow:auto;padding:18px;border:1px solid #bed2df;border-radius:12px;color:#203a54'
 dlg.innerHTML=`<div style="display:grid;gap:10px"><div class="dialog-head"><h2>Outlook 予定表</h2><button type="button" aria-label="閉じる">×</button></div>
 <small>社内で利用が許可された予定表のみ使用してください。選択中のカレンダー用紙に日本時間で表示します。ICSの予定は端末と同じGoogleアカウントの非公開Driveアプリ領域に同期します。Microsoft 365直接接続の情報は同期しません。手書きや入力した内容は通常どおり同期されます。</small>
 <label>ディレクトリ（テナント）ID<input style="width:100%" autocomplete="off"></label>
 <label>アプリケーション（クライアント）ID<input style="width:100%" autocomplete="off"></label>
 <label><input type="checkbox"> 件名を表示する（ICSの非公開予定を含む）</label>
 <button class="primary-small">Microsoft 365 に接続</button>
 <div><button>非表示</button> <button>更新</button> <button>切断</button></div>
 <output role="status"></output><div style="max-height:24vh;overflow:auto;font-size:14px"></div></div>`
 document.body.append(dlg)
 const printStyle=document.createElement('style');printStyle.textContent='@media print{#tt-outlook-overlay,#tt-outlook-panel{display:none!important}}';document.head.append(printStyle);dlg.id='tt-outlook-panel'
 const [tenant,client,titles]=dlg.querySelectorAll('input'),[close,login,toggle,refresh,disconnect]=dlg.querySelectorAll('button'),status=dlg.querySelector('output'),rows=status.nextElementSibling
 const picker=document.createElement('div')
 picker.innerHTML=`<label style="display:block;padding:12px;border:1px dashed #5585a6;border-radius:8px">ICSファイルを選択・ここにドロップ<input style="display:block;max-width:100%" type="file" accept=".ics,text/calendar"></label><label style="display:block;margin:8px 0"><input type="checkbox" data-cancelled> キャンセル済み予定も取り込む</label><small>件名・場所・説明を含む最新版を端末とDriveの非公開アプリ領域に保存し、接続済み端末へ同期します。こちらはベースの全件置換。差分は手帳のICSメニューから更新できます。</small>`
 const input=picker.querySelector('input')
 const direct=document.createElement('details')
 direct.innerHTML='<summary>Microsoft 365 直接接続（要承認）</summary>'
 tenant.parentElement.before(picker,direct)
 direct.append(tenant.parentElement,client.parentElement,login)
 const feedback=document.createElement('small');picker.append(feedback)
 let version=0,handle=null,loadedAt=""
 let record=null,deltaRecord=null,deltaHandle=null,restoreJob=null,cloudJob=null,writeQueue=Promise.resolve(),syncAgain=false,cloudStatus='予定表未確認',lastChecked=0;
 const publishStatus=msg=>{cloudStatus=msg;window.dispatchEvent(new CustomEvent('tt-calendar-status'))};
 const change=()=>window.dispatchEvent(new CustomEvent('tt-calendar-change'));
 const account=()=>globalThis.TTStorage?.getItem('drive_account')||globalThis.TTDrive?.state()?.account||'';
 const currentRecord=slot=>slot==='delta'?deltaRecord:record;
 const storageKey=slot=>slot==='delta'?'ics-delta':'ics';
 const pending=()=>record?.pending||deltaRecord?.pending&&activeCalendarDelta(record,deltaRecord);
 function saveRecord(next,expected=undefined,slot='current'){
  const operation=async()=>{
   if(expected!==undefined&&currentRecord(slot)!==expected)return false
   await calendarDB(next,storageKey(slot));if(slot==='delta')deltaRecord=next;else record=next;return true
  };
  const result=writeQueue.then(operation,operation);writeQueue=result.catch(()=>{});return result;
 }
 async function showRecord(next,resetHandle=true,updateTitles=true){
  if(session&&!session.local)return
  const {restoreCalendar}=await import('./ics.mjs?v=rc32.1')
  if(record!==next)return
  if(next?.deleted||!next?.data){session=null;enabled=false;loadedAt='';clear();update('予定はありません')}
  else{
   const base=restoreCalendar(next.data),delta=activeCalendarDelta(next,deltaRecord)?restoreCalendar(deltaRecord.data):null;
   session={local:combinedCalendar(base,delta,deltaRecord?.coverage,delta?(deltaRecord.history||[]).map(x=>({coverage:x.coverage,source:restoreCalendar(x.data)})):[]),until:Infinity};enabled=true;loadedAt=next.stamp;if(updateTitles)titles.checked=!!next.titles;key='';render(true)
  }
  if(resetHandle){handle=null;deltaHandle=null;}
  change()
 }
 function makeRecord(data,deleted=false,slot='current',meta={}){
  const prev=currentRecord(slot),updatedAt=Math.max(Date.now(),(prev?.updatedAt||0)+1);
  return {data,deleted,updatedAt,stamp:new Date(updatedAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}),titles:titles.checked,revision:prev?.revision||'',mutationId:crypto.randomUUID(),account:account(),pending:true,...meta};
 }
 async function syncCalendar(force=false,manual=false){
  await restore()
  if(window.SumiOffline?.localOnly||!navigator.onLine){publishStatus(pending()?'端末保存済・送信待ち':'オフライン・端末の予定を表示');return}
  if(!manual&&globalThis.TTStorage?.getItem('tt_auto_sync')==='false'){publishStatus('自動同期OFF');return}
  if(!globalThis.TTDrive?.connected()){publishStatus(pending()?'端末保存済・Drive接続待ち':'Driveへの接続が必要');return}
  if(cloudJob){if(force)syncAgain=true;return cloudJob}
  if(!force&&Date.now()-lastChecked<8000)return
  cloudJob=(async()=>{
   const who=account();
   if(!who)throw Error('Googleアカウントを確認できません');
   publishStatus(pending()?'ICSを送信中…':'予定の最新版を確認中…');
   let any=false,stale=false;
   for(const slot of ['current','delta']){
    const current=currentRecord(slot);
    if(current?.account&&current.account!==who)throw Error('別のGoogleアカウントの予定は同期しません');
    let result;
    if(current?.pending&&(slot==='current'||activeCalendarDelta(record,current))){
     result=await TTDrive.calendarPublish(calendarPayload(current),{baseRevision:current.revision||'',slot});
    }else{
     result=await TTDrive.calendarLatest(current?.revision||'',slot==='current',slot);
     if(slot==='current'&&!result&&current?.data&&!current.revision){
      const seeded={...current,mutationId:current.mutationId||crypto.randomUUID(),updatedAt:current.updatedAt||Date.parse(current.stamp)||Date.now(),account:who};
      result=await TTDrive.calendarPublish(calendarPayload(seeded),{seedOnly:true,slot});
     }
    }
    if(currentRecord(slot)!==current){syncAgain=true;return}
    if(account()!==who||!TTDrive.connected())return;
    if(result&&!result.unchanged){
     const next=calendarRecord(result.value,result.revision,who);
     if(result.stale&&current?.pending)await calendarDB(current,storageKey(slot)+'-rejected');
     if(!await saveRecord(next,current,slot)){syncAgain=true;return}
     stale ||= !!result.stale;
     if(current?.mutationId!==next.mutationId||current?.deleted!==next.deleted){
      if(slot==='delta')deltaHandle=null;
      await showRecord(record,slot==='current',slot==='current');
     }
    }
    any ||= !!result;
   }
   publishStatus(stale?'新しいクラウド予定を採用（旧端末版は端末に保管）':any?'ICS同期済 '+new Date().toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit',second:'2-digit'}):'クラウドに予定表なし');
   lastChecked=Date.now()
  })().catch(e=>publishStatus((pending()?'端末保存済・同期保留：':'予定同期エラー：')+(e.message||'再試行します'))).finally(()=>{
   cloudJob=null;if(syncAgain){syncAgain=false;setTimeout(()=>syncCalendar(true,manual),100)}
  });
  return cloudJob
 }
 async function connectCalendar(){
  const drive=globalThis.TTDrive;
  if(!drive?.connected()){
   const id=drive?.state()?.clientId;
   if(!id){publishStatus('メモ一覧のDrive設定でGoogle接続を設定してください');return false}
   try{publishStatus('Google認証中…');await drive.connect(id)}catch(e){publishStatus(e.message);return false}
  }
  await syncCalendar(true,true);return true
 }
 async function selectDeltaCoverage(data,existing=null){
  const {differentialSuggestion}=await import('./ics.mjs?v=rc32.1');
  const suggested=differentialSuggestion(data),initial=suggested.coverage||existing;
  return new Promise(resolve=>{
   const box=document.createElement('dialog');box.setAttribute('aria-label','差分更新の対象期間');box.style.cssText='width:min(430px,92vw);max-height:85dvh;overflow:auto;border:1px solid #bdcfda;border-radius:12px;padding:20px;color:#213a55';
   box.innerHTML='<h3 style="margin:0 0 12px">差分更新の対象期間</h3><p style="font-size:14px;line-height:1.6;margin:0 0 12px" data-help></p><label style="display:block;margin:8px 0">開始日 <input type="date" data-from required></label><label style="display:block;margin:8px 0">終了日 <input type="date" data-to required></label><p style="font-size:13px;line-height:1.6">この期間だけ予定を差し替えます。空白日も置換対象です。範囲外の予定は保持します。ICSを出力した実際の期間と一致するか確認してください。</p><p data-error role="alert" style="color:#a84230;font-size:13px"></p><div style="display:flex;gap:8px;justify-content:flex-end"><button data-cancel>取消</button><button data-apply style="background:#213a55;color:white;border:0;border-radius:6px;padding:8px 12px">この期間を適用</button></div>';
   const q=s=>box.querySelector(s),start=q('[data-from]'),end=q('[data-to]');
   q('[data-help]').textContent=(existing?'現在の差分を再設定します。':'ICSの個別予定から開始・終了日を提案します。')+(suggested.series?' 繰り返し予定 '+suggested.series+' 件の元の開始日・終了日は推定から除外しました。':'')+(!suggested.coverage?' 個別の日付を推定できないため、出力した期間を指定してください。':'');
   if(initial){start.value=iso(initial.from+jst);end.value=iso(initial.to+jst-day)}
   let result=null;box.onclose=()=>{box.remove();resolve(result)};q('[data-cancel]').onclick=()=>box.close();
   q('[data-apply]').onclick=()=>{try{result=explicitCoverage(start.value,end.value);box.close()}catch(e){q('[data-error]').textContent=e.message}};
   document.body.append(box);box.showModal();
  })
 }
 async function correctDelta(report=()=>{}){
  if(!activeCalendarDelta(record,deltaRecord))return false;
  const base=record,previous=deltaRecord;
  try{
   const coverage=await selectDeltaCoverage(previous.data,previous.coverage);
   if(!coverage)return false;
   if(record!==base||deltaRecord!==previous)throw Error('同期により予定が変わりました。再度操作してください');
   const history=(previous.history||[]).flatMap(x=>retainedDeltas({...x,history:[]},coverage));
   const next=makeRecord(previous.data,false,'delta',{coverage,baseMutationId:base.mutationId,history,fileName:previous.fileName,includeCancelled:previous.includeCancelled});
   if(globalThis.indexedDB){await calendarDB(previous,'ics-delta-before-range-fix');if(!await saveRecord(next,previous,'delta'))throw Error('別の更新がありました。再度操作してください');try{await calendarDB(deltaHandle?{ref:deltaHandle,mutationId:next.mutationId}:null,'ics-delta-source')}catch{}}
   else deltaRecord=next;
   await showRecord(record,false,false);report('差分の適用期間を変更しました');void syncCalendar(true);return true;
  }catch(e){report(e.message);return false}
 }
 async function loadFile(file,h=null,report=()=>{},kind='base',options={}){
  if(!file||busy||session&&!session.local){report('直接接続を切断してから選択してください');return}
  await restore();
  const slot=kind==='delta'?'delta':'current',baseAtStart=record;
  if(slot==='delta'&&(!record?.data||record.deleted||!record.mutationId)){report('先にベースICSを読み込んでください');return}
  const id=++version
  feedback.textContent='確認中…'
  try{
   const {loadSnapshot}=await import('./ics.mjs?v=rc32.1')
   const local=await loadSnapshot(file,n=>{
    if(id!==version)throw Error('中断')
    feedback.textContent='読み込み中 '+n+'%';report(feedback.textContent)
   },{allowEmpty:true,includeCancelled:!!options.includeCancelled})
   if(id!==version||busy||session&&!session.local)return
   const v=period(getPage()?.background)
   if(v)local.view(v,false)
   if(slot==='delta'&&record?.mutationId!==baseAtStart.mutationId)throw Error('ベースが更新されました。差分を再選択してください');
   if(slot==='delta'&&local.skipped)throw Error('未対応または形式不明の予定が '+local.skipped+' 件あります。予定の欠落を防ぐため差分を適用しません');
   const meta={fileName:String(file.name||'').slice(0,255),includeCancelled:!!options.includeCancelled};
   if(slot==='delta'){
    const coverage=await selectDeltaCoverage(local.data);
    if(!coverage){report('差分更新を取り消しました');return}
    if(id!==version||record?.mutationId!==baseAtStart.mutationId)throw Error('ベースが更新されました。差分を再選択してください');
    meta.coverage=coverage;meta.baseMutationId=record.mutationId;
    meta.history=activeCalendarDelta(record,deltaRecord)?retainedDeltas(deltaRecord,coverage):[];
   }else if(!confirm('ベース更新：'+file.name+' の予定で全予定を差し替え、差分更新履歴をリセットします。'+(!local.total?' 予定は0件です。':'')+' よろしいですか？')){report('ベース更新を取り消しました');return}
   const next=makeRecord(local.data,false,slot,meta)
   if(globalThis.indexedDB){if(slot==='delta'&&deltaRecord)await calendarDB(deltaRecord,'ics-delta-before-update');await saveRecord(next,undefined,slot);}else if(slot==='delta')deltaRecord=next;else record=next;
   if(id!==version)return
   if(slot==='delta')deltaHandle=h;else{handle=h;deltaHandle=null}
   // Previous-file references belong only to the local device, never the synchronized payload.
   if(globalThis.indexedDB)try{await calendarDB(h?{ref:h,mutationId:next.mutationId}:null,storageKey(slot)+'-source');if(slot==='current')await calendarDB(null,storageKey('delta')+'-source')}catch{}
   await showRecord(record,false,slot==='current');feedback.textContent='';direct.open=false;change()
   if(globalThis.indexedDB)void syncCalendar(true)
   return true
  }catch(e){if(id===version){feedback.textContent='読み込み失敗。'+e.message+(session?.local?' 前の予定を保持しています。':'');report(feedback.textContent)}}
 }
 input.onchange=()=>{const f=input.files[0];input.value='';loadFile(f,null,()=>{},'base',{includeCancelled:picker.querySelector('[data-cancelled]').checked})}
 picker.ondragover=e=>{e.preventDefault();e.stopPropagation()}
 picker.ondrop=e=>{e.preventDefault();e.stopPropagation();loadFile(e.dataTransfer.files[0],null,()=>{},'base',{includeCancelled:picker.querySelector('[data-cancelled]').checked})}
 const hits=[];const layer=document.createElement('canvas')
 layer.id='tt-outlook-overlay'
 layer.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0'
 layer.setAttribute('aria-hidden','true');document.getElementById('background-canvas').after(layer)
 let session,enabled=false,items=[],key='',job,timer,expiry,busy=false
 function update(msg){
  input.disabled=busy||!!session&&!session.local
  refresh.textContent=session?.local?'ファイルを再選択':'更新'
  disconnect.textContent=session?.local?'予定を消去':'切断'
  status.textContent=msg;button.textContent='Outlook 予定表'+(enabled?' ●':'')
  toggle.textContent=enabled?'非表示':'表示';toggle.disabled=!session;refresh.disabled=!enabled
  disconnect.disabled=!session;login.disabled=busy||!!session;tenant.disabled=client.disabled=busy||!!session
  rows.replaceChildren()
  const v=period(getPage()?.background)
  if(v&&enabled&&dlg.open)for(const e of items){
   const row=document.createElement('button');row.onclick=()=>inspectEvent(v,e);row.style.padding='5px 0';row.textContent=iso(v.first+jst+e.j*day).slice(5)+'　'+(e.all?'終日':clock(e.a)+'–'+clock(e.b))+'　'+e.title;rows.append(row)
  }
 }
 function clear(){hits.length=0;job?.abort();job=null;clearTimeout(timer);items=[];layer.width=1;layer.height=1;rows.replaceChildren()}
 function stop(msg='切断しました'){version++;handle=null;deltaHandle=null;loadedAt="";feedback.textContent='';clearTimeout(expiry);session=null;enabled=false;titles.checked=false;key='';clear();update(msg)}
 function show(){
  const p=getPage(),bg=p?.background,v=period(bg)
  if(!enabled||!v||!items.length||document.hidden)return
  const g=getGeometry();layer.dataset.geo=JSON.stringify([bg,g]);const w=v.axis||/W[4568]/.test(v.t)||v.spread?1600:800
  layer.width=Math.min(3200,document.getElementById('ink-canvas').width);layer.height=Math.min(3200,document.getElementById('ink-canvas').height)
  const ctx=layer.getContext('2d'),x=layer.width*g.zoom/g.w,y=layer.height*g.zoom/g.h
  ctx.setTransform(x*bg.w/w,0,0,y*bg.h/1120,x*(bg.x-g.x),y*(bg.y-g.y));hits.length=0;paint(ctx,v,items,hits)
 }
 function render(force=false){
  if(!enabled)return
  if(Date.now()>=session.until)return stop('期限切れです。再接続してください')
  const p=getPage(),v=period(p?.background),id=p?.id+'|'+p?.background?.asset?.id
  if(!force&&id===key){if(items.length&&layer.dataset.geo!==JSON.stringify([p.background,getGeometry()]))show();return}
  key=id;clear()
  if(!v)return update('新規手帳または末尾に追加したカレンダー用紙を開いてください。移動できる図は対象外です。')
  if(session.local){
   if(document.hidden)return update('一時非表示')
   try{items=session.local.view(v,titles.checked,true);show();update('ICS・この期間 '+items.length+' 件（日別）'+(session.local.skipped?' ／ 未対応・形式不明 '+session.local.skipped+' 件あり。元の予定表も確認してください。':''))}
   catch(e){update(e.message)}
   return
  }
  if(document.hidden||!navigator.onLine||window.SumiOffline?.localOnly)return update('オンラインで再表示してください')
  update('取得中…')
  const request=job=new AbortController()
  timer=setTimeout(async()=>{
   try{
    const result=await read(v,session.token,titles.checked,request.signal)
    if(request!==job)return
    items=result;show();update('表示中・'+items.length+' 件（日別）　日本時間')
   }catch(e){if(request!==job)return;if(e.message.startsWith('認証'))return stop(e.message);update(e.message.startsWith('アクセス')?e.message:'取得できません。接続状態・アクセス許可を確認してください。')}
  },200)
 }
 login.onclick=async()=>{
  if(busy||session)return
  if(!navigator.onLine||window.SumiOffline?.localOnly)return update('オンラインにしてください')
  busy=true;update('Microsoft の認証を待っています')
  try{
   session=await msLogin(client.value.trim(),tenant.value.trim())
   expiry=setTimeout(()=>stop('認証期限切れです。再接続してください'),Math.max(0,session.until-Date.now()))
   enabled=true;render(true)
  }catch(e){stop(e.message)}finally{busy=false;update(status.textContent)}
 }
 toggle.onclick=()=>{enabled=!enabled;if(enabled)render(true);else{clear();update('非表示')}} 
 titles.onchange=()=>{if(enabled)render(true)}
 refresh.onclick=()=>session?.local?input.click():render(true);disconnect.onclick=()=>session?.local?forget():stop()
 close.onclick=()=>dlg.close();dlg.onclose=()=>rows.replaceChildren()
 const open=()=>{dlg.showModal();update(status.textContent)}
 document.addEventListener('visibilitychange',()=>{render(true);if(!document.hidden)void syncCalendar(true)})
 window.addEventListener('online',()=>{render(true);void syncCalendar(true)});window.addEventListener('offline',()=>{render(true);publishStatus('オフライン・端末の予定を表示')})
 window.addEventListener('pageshow',()=>void syncCalendar(true))
 window.addEventListener('focus',()=>void syncCalendar(false))
 window.addEventListener('suminote-network',()=>void syncCalendar(true))
 window.addEventListener('tt-manual-sync',()=>void syncCalendar(true,true))
 window.addEventListener('pagehide',()=>{if(!session?.local)stop()})
 setInterval(()=>{if(enabled&&!session?.local&&!document.hidden)render(true)},300000)
 setInterval(()=>{if(!document.hidden&&(!session||session.local))void syncCalendar(false)},10000)
 update('ICSはMicrosoftへの接続不要です。')
 async function forget(){
  if(!globalThis.indexedDB){stop();return}
  if(!confirm('同期する全端末の現在の予定表を消去しますか？ 手書き・文字メモとDriveの更新履歴は残ります。'))return
  try{
   const next=makeRecord(null,true);await saveRecord(next);try{await Promise.all([calendarDB(null,storageKey('current')+'-source'),calendarDB(null,storageKey('delta')+'-source')])}catch{}stop('予定を消去しました');change();void syncCalendar(true)
  }catch{alert('消去できませんでした')}
 }
 async function restore(){
  if(restoreJob)return restoreJob;
  restoreJob=(async()=>{
   if(!globalThis.indexedDB)return
   try{
    const local=await calendarDB();deltaRecord=await calendarDB(undefined,'ics-delta')||null;
    if(!local||record)return
    // RC23 and older stored a structured-clone snapshot only on this browser.
    record={...local,pending:local.pending===true,updatedAt:local.updatedAt||Date.parse(local.stamp)||0,deleted:!!local.deleted};
    try{
     const [baseRef,deltaRef]=await Promise.all([calendarDB(undefined,storageKey('current')+'-source'),calendarDB(undefined,storageKey('delta')+'-source')]);
     if(!record.deleted&&baseRef?.mutationId===record.mutationId)handle=baseRef.ref;
     if(activeCalendarDelta(record,deltaRecord)&&deltaRef?.mutationId===deltaRecord.mutationId)deltaHandle=deltaRef.ref;
    }catch{}
    if(!session&&!busy)await showRecord(record,false)
   }catch{publishStatus('端末の予定を復元できません。ICSを再選択してください')}
  })();
  return restoreJob
 }
 void restore().then(()=>syncCalendar(true))
 return {restore,syncCalendar,connectCalendar,get cloudStatus(){return cloudStatus},hit(x,y){
  const v=period(getPage()?.background)
  const h=enabled&&v&&hits.find(r=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h)
  return h?()=>inspectEvent(v,h.event):null
 },open,render,loadFile,correctDelta,forget,get handle(){return handle},get deltaHandle(){return deltaHandle},get baseRecord(){return record?.data&&!record.deleted?{fileName:record.fileName,stamp:record.stamp,includeCancelled:record.includeCancelled}:null},get deltaRecord(){return activeCalendarDelta(record,deltaRecord)?{fileName:deltaRecord.fileName,stamp:deltaRecord.stamp,coverage:deltaRecord.coverage,includeCancelled:deltaRecord.includeCancelled,historyCount:(deltaRecord.history||[]).length}:null},get info(){return session?.local?('ベース '+(record?.data?.total||0)+'件'+(activeCalendarDelta(record,deltaRecord)?' ／ 差分 '+deltaRecord.data.total+'件':'')+(session.local.skipped?' ／ 未対応 '+session.local.skipped+'件':'')):''},get connected(){return !!session&&!session.local},get titles(){return titles.checked},set titles(b){titles.checked=b;if(session?.local&&enabled)render(true)},events:v=>session?.local?.view(v,titles.checked,true)||[],reveal(){if(session?.local){enabled=true;render(true)}}}
}
