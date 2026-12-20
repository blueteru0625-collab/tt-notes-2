import {draw,range} from './calendar.mjs?v=rc21'
import {paint,period,inspectEvent} from './outlook.mjs?v=rc21'
const iso=d=>d.toISOString().slice(0,10),today=()=>iso(new Date(Date.now()+32400000))
let t='W8',raw=today()
export function openPlanner(api,write,initial,saved,action,bind){
 if(initial){t=initial.t;raw=iso(new Date(initial.first+32400000))}
 const d=document.createElement('dialog')
 d.id='tt-planner'
 d.innerHTML=`<style>
 #tt-planner{box-sizing:border-box;width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;margin:0;border:1px solid #bdd0dd;border-radius:0;padding:14px;color:#213a55;background:#f5f8fb;overflow:auto}
 #tt-planner header{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px}
 #tt-planner button,#tt-planner input[type=date]{background:white;border:1px solid #c9d8e3;border-radius:7px;padding:7px 11px;color:inherit;font:inherit;cursor:pointer}
 #tt-planner button.active{background:#213a55;color:white}
 #tt-planner section{display:grid;grid-template-columns:minmax(0,1fr) 285px;gap:12px;margin-top:10px}
 #tt-planner canvas{display:block;width:100%;height:auto;max-height:68dvh;object-fit:contain}
 #tt-planner aside{max-height:68dvh;overflow:auto;overflow-wrap:anywhere}
 #tt-planner aside button{text-align:left;width:100%;margin:2px 0;font-size:14px}
 @media(max-width:750px){#tt-planner section{display:block}#tt-planner{font-size:13px;padding:9px}}
 #tt-planner .scroll{overflow:auto;max-height:74dvh}
 #tt-planner .spread{position:relative;margin:auto;width:100%;max-width:104dvh}
 #tt-planner canvas{max-height:none}
 #tt-planner .spread.portrait{max-width:52dvh}
 #tt-planner .spread.large{width:150%;max-width:none;min-width:1050px}
 #tt-planner section.solo{display:block}
 #tt-planner section.solo aside{display:none}
 #tt-planner textarea{box-sizing:border-box;resize:none;background:transparent;color:#213a55;border:0;padding:0;font-family:sans-serif}
 #tt-planner textarea:focus{outline:1px solid #6796b2;background:#fffbed99}
 #tt-planner textarea:invalid{outline:2px solid #bc4432}
 @media print{#tt-planner{display:none!important}}</style>
 <header><strong style="margin-right:auto">手帳　<span id="period"></span></strong><button id="zoom">拡大</button><button id="list">予定一覧</button><button id="write" class="active">書き込む</button><button id="close">戻る</button></header>
 <header><button id="prev">前へ</button><button id="today">今日</button><button id="next">次へ</button><input type="date" min="1001-01-01" max="9998-12-31"><button data-t="M1">月</button><button data-t="W8">週</button><button data-t="W1">週間時間割</button><button data-t="T1">3日</button><button data-t="D1">1日</button></header>
 <header><button id="pick">ICSを選択</button><input type="file" accept=".ics" hidden><button id="again">前回のファイルを更新</button><button id="clear">予定を消去</button><label><input type="checkbox"> 件名（非公開を含む）</label><output role="status"></output></header>
 <small>許可されたICSをドロップ可（128MBまで）。ICSの詳細はこのブラウザに保存。再取込で入替。日別メモは週間用紙と同期します。</small>
 <section><div class="scroll"><div class="spread"><canvas></canvas><div id="ruled"></div></div></div><aside></aside></section>`
 document.body.append(d)
 const q=s=>d.querySelector(s),c=q('canvas'),agenda=q('aside'),date=q('[type=date]'),status=q('output'),file=q('[type=file]'),titles=q('[type=checkbox]')
 let pair,name,busy=false,hits=[]
 titles.checked=api.titles
 const spread=q('.spread'),ruled=q('#ruled')
 function scale(){
  const u=spread.clientWidth/1600
  for(const a of ruled.children){a.style.fontSize=20*u+'px';a.style.lineHeight=32*u+'px'}
 }
 const observer=new ResizeObserver(scale);observer.observe(spread)
 q('#zoom').onclick=()=>{q('#zoom').textContent=spread.classList.toggle('large')?'全体表示':'拡大'}
 q('#list').textContent='一覧を隠す';q('#list').onclick=()=>{q('#list').textContent=q('section').classList.toggle('solo')?'一覧を表示':'一覧を隠す'}
 function valid(){if(d.querySelector('[data-pending]'))return false;const bad=d.querySelector('textarea:invalid');if(bad){bad.focus();bad.reportValidity();return false}return true}
 d.addEventListener('click',e=>{if(!e.target.closest('textarea')&&!valid()){e.preventDefault();e.stopImmediatePropagation()}},true)
 const report=s=>status.textContent=s
 function show(){
  date.value=raw
  for(const b of d.querySelectorAll('[data-t]'))b.classList.toggle('active',b.dataset.t===t)
  pair=range(t,raw,1)[0];name=(t==='W8'?'W9':t)+'-'+iso(pair[0])+'.png'
  const old=name.replace(/^W9-/,'W8-')
  if(!saved.has(name)&&old!==name&&saved.has(old))q('#write').textContent='旧用紙を開く'
  else q('#write').textContent=saved.has(name)?'手書き用紙を開く':'手書き用紙を作成'
  c.style.cursor=['M1','W8'].includes(t)?'pointer':'default'
  q('#period').textContent=iso(pair[0])+' 〜 '+iso(pair[1])
  ruled.replaceChildren();spread.classList.toggle('portrait',!/^W[4568]$/.test(t))
  if(t==='W8')for(let j=0;j<7;j++){
   const a=document.createElement('textarea'),top=j<5?140+j*152:900+(j-5)*90
   a.setAttribute('aria-label',iso(new Date(+pair[0]+j*86400000))+' 日別メモ')
   a.style.cssText='position:absolute;left:56.875%;width:40.625%;top:'+top/11.2+'%;height:'+(j<5?128:64)/11.2+'%'
   a.spellcheck=false;ruled.append(a);bind(a,iso(pair[0]),j)
  }
  scale()
  hits=[];draw(c,t,pair,false);agenda.replaceChildren()
  q('#again').hidden=!api.handle;q('#clear').hidden=!api.info
  if(!busy)report(api.info||'ICS未読込')
  try{
   const v=period({asset:{name}}),items=api.events(v)
   paint(c.getContext('2d'),v,items,hits)
   if(t!=='W8'){
    const day=new Date(raw+'T00:00:00Z'),j=(day.getUTCDay()+6)%7
    const a=document.createElement('textarea'),h=document.createElement('strong')
    a.rows=j<5?4:2;a.placeholder='ここに直接入力';a.style.cssText='width:100%;font:15px/28px sans-serif;background:repeating-linear-gradient(white 0 27px,#c4d2de 27px 28px);margin:8px 0'
    h.textContent=raw+'　日別メモ';agenda.append(h,a);bind(a,iso(new Date(+day-j*86400000)),j)
   }
   if(!items.length)agenda.append('この期間に表示する予定はありません')
   const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(Math.floor(m%60)).padStart(2,'0')
   let last=-1
   for(const e of items){
    const day=iso(new Date(+pair[0]+e.j*86400000))
    if(last!==e.j){const h=document.createElement('h4');h.textContent=day;agenda.append(h);last=e.j}
    const b=document.createElement('button');b.textContent=(e.all?'終日':hm(e.a)+'–'+hm(e.b))+' '+e.title
    b.onclick=()=>inspectEvent(v,e);agenda.append(b)
   }
  }catch(err){agenda.textContent=err.message}
 }
 async function load(h,f){
  if(busy||!valid())return
  busy=true
  try{if(await api.loadFile(h?await h.getFile():f,h,report)){busy=false;if(valid())show()}}
  catch{report('ファイルを再選択してください')}
  finally{busy=false}
 }
 q('#pick').onclick=async()=>{
  if(!window.showOpenFilePicker)return file.click()
  try{const [h]=await window.showOpenFilePicker({id:'ttcalendar',types:[{description:'予定表',accept:{'text/calendar':['.ics']}}]});await load(h)}
  catch(e){if(e.name!=='AbortError')file.click()}
 }
 file.onchange=()=>{if(file.files.length)load(null,file.files[0]);file.value=''}
 q('#again').onclick=()=>load(api.handle)
 q('#clear').onclick=async()=>{if(!busy){await api.forget();titles.checked=api.titles;show()}}
 d.ondragover=e=>{e.preventDefault();e.stopPropagation()}
 d.ondrop=e=>{e.preventDefault();e.stopPropagation();if(e.dataTransfer.files.length)load(null,e.dataTransfer.files[0])}
 c.onclick=e=>{
  const box=c.getBoundingClientRect(),scale=Math.min(box.width/c.width,box.height/c.height)
  const x=(e.clientX-box.left-box.width/2)/scale/2+c.width/4,y=(e.clientY-box.top-box.height/2)/scale/2+560
  const hit=hits.find(r=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h)
  if(hit)return inspectEvent(period({asset:{name}}),hit.event)
  let j
  if(t==='M1'&&x>=32&&x<767&&y>=166&&y<1076){
   const offset=(pair[0].getUTCDay()+6)%7,rows=Math.ceil((offset+pair[1].getUTCDate())/7)
   j=Math.floor((y-166)*rows/910)*7+Math.floor((x-32)/105)-offset
  }else if(t==='W8'&&y>=140&&y<1080&&x>=0&&x<1600)j=y<900?Math.floor((y-140)/152):5+Math.floor((y-900)/90)
  else return
  t='D1';go(iso(new Date(+pair[0]+j*86400000)))
 }
 titles.onchange=()=>{api.titles=titles.checked;show()}
 for(const b of d.querySelectorAll('[data-t]'))b.onclick=()=>{t=b.dataset.t;show()}
 function go(s){if(s>='1001-01-01'&&s<='9998-12-31')raw=s;show()}
 date.onchange=()=>{if(valid())go(date.value);else date.value=raw}
 q('#today').onclick=()=>go(today())
 for(const n of [-1,1])q(n<0?'#prev':'#next').onclick=()=>{
  const x=new Date(pair[0]);if(t[0]==='M')x.setUTCMonth(x.getUTCMonth()+n);else x.setUTCDate(x.getUTCDate()+n*({W:7,T:3,D:1}[t[0]]));go(iso(x))
 }
 q('#write').onclick=()=>{if(!busy){d.close();api.reveal();write(t,raw,q('#write').textContent==='旧用紙を開く'?name.replace(/^W9-/,'W8-'):name)}}
 d.oncancel=e=>{if(busy||!valid())e.preventDefault()}
 q('#close').onclick=()=>{if(!busy)d.close()}
 d.onclose=()=>{observer.disconnect();d.remove()}
 if(!initial){raw=today();t='W8'}
 d.showModal();show()
 if(['prev','today','next'].includes(action))q('#'+action).click()
 if(['M1','W1','W8','T1','D1'].includes(action)){t=action;show()}
}
