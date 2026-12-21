import {drawAxis} from './planner-layout.mjs?v=rc26'
import {draw,range,weeklyLayout} from './calendar.mjs?v=rc26'
import {eventScale,setEventScale,paint,period,inspectEvent} from './outlook.mjs?v=rc26'
import {attachPlannerEditor} from './planner-edit.mjs?v=rc26'
import {chooseDriveICS} from './planner-drive.mjs?v=rc26'
const iso=d=>d.toISOString().slice(0,10),today=()=>iso(new Date(Date.now()+32400000))
let t='W8',raw=today()
export function openPlanner(api,write,initial,saved,action,bind,bridge){
 if(initial){t=initial.t;raw=iso(new Date(initial.first+32400000))}
 let noMemo=false,weekdays=false,axis='v',displayMode='auto',legacyOther=!!initial&&!initial.axis&&initial.t!=='W8',oldWeek=initial?.t==='W8'&&!initial.modern,oldOriginal=oldWeek&&initial?.legacy
 try{noMemo=globalThis.TTStorage?.getItem('tt_view_memo')==='off';weekdays=globalThis.TTStorage?.getItem('tt_view_days')==='5';axis=globalThis.TTStorage?.getItem('tt_view_axis')==='h'?'h':'v';displayMode=globalThis.TTStorage?.getItem('tt_view_size')||'auto'}catch{}
 if(initial){axis=initial.axis||'v';if(initial.variant){noMemo=initial.variant.includes('nomemo')||!initial.spread&&!['W8'].includes(initial.t);weekdays=!!initial.work;if(initial.selected)raw=initial.selected}}
 const d=document.createElement('dialog')
 d.id='tt-planner'
 d.innerHTML=`<style>
 #tt-planner{box-sizing:border-box;width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;margin:0;border:0;border-radius:0;padding:0;color:#213a55;background:#edf2f6;overflow:hidden;font-size:14px}
 #tt-planner[open]{display:flex;flex-direction:column}
 #tt-planner header,#tt-planner footer,#tt-planner .pack{display:flex;align-items:center;gap:5px}
 #tt-planner header,#tt-planner footer{position:relative;flex:none;padding:6px 10px;background:#fff;border-bottom:1px solid #cbd9e2;flex-wrap:wrap;gap:6px 12px}
 #tt-planner footer{border-top:1px solid #cbd9e2;border-bottom:none;justify-content:flex-end;padding:3px 10px max(3px,env(safe-area-inset-bottom))}
 #tt-planner button,#tt-planner input[type=date],#tt-planner select{background:white;border:1px solid #c9d8e3;border-radius:6px;padding:5px 9px;color:inherit;font:inherit;cursor:pointer;min-height:32px;white-space:nowrap}
 #tt-planner button:hover{background:#e6eff6}
 #tt-planner button.active{background:#213a55;color:white;border-color:#213a55}
 #tt-planner section{display:grid;grid-template-rows:minmax(0,1fr);grid-template-columns:minmax(0,1fr) clamp(245px,19vw,345px);gap:8px;padding:6px;min-height:0;flex:1;position:relative}
 #tt-planner .scroll{height:100%;overflow:auto;min-height:0;min-width:0;scrollbar-gutter:stable both-edges}
 #tt-planner .spread{position:relative;margin:auto;box-shadow:0 1px 5px #213a5529}
 #tt-planner canvas{display:block;width:100%;height:auto}
 #tt-planner aside{min-height:0;overflow:auto;overflow-wrap:anywhere;background:#f8fbfd;border:1px solid #dae4ed;border-radius:8px;padding:8px;font-size:var(--agenda-size,14px)}
 #tt-planner aside h4{margin:10px 2px 6px}
 #tt-planner aside button{text-align:left;width:100%;margin:2px 0;white-space:normal;line-height:1.5}
 #tt-planner section.solo{grid-template-columns:minmax(0,1fr)}
 #tt-planner section.solo aside{display:none}
 #tt-planner #options{position:absolute;right:10px;top:100%;z-index:10;width:min(360px,94vw);max-height:60dvh;overflow:auto;padding:14px;border:1px solid #bfd1df;border-radius:10px;background:white;box-shadow:0 8px 26px #233e5330;line-height:1.6}
 #tt-planner #options:not([hidden]){display:grid;gap:9px}
 #tt-planner .ics-source{display:grid;gap:2px;background:#f1f6fa;border-radius:7px;padding:7px 9px;overflow-wrap:anywhere;font-size:12px}
 #tt-planner .ics-source strong{font-size:13px;color:#213a55}
 #tt-planner .ics-import{display:grid;gap:6px;border-top:1px solid #dbe6ed;padding-top:8px}
 #tt-planner #import-kind{width:100%;font-weight:600}
 #tt-planner #delta-start{padding:5px;border:1px solid #c9d8e3;border-radius:5px}
 #tt-planner #options output{overflow-wrap:anywhere;font-size:12px}

 #tt-planner #period{margin-right:auto;color:#47647c;font-size:13px}
 #tt-planner .group{display:flex;border-radius:7px;background:#edf3f8;padding:2px}
 #tt-planner .group button{border:0;background:transparent}
 #tt-planner .group button.active{background:#213a55}
 #tt-planner #minus,#tt-planner #plus{font-size:18px;line-height:1;padding:3px 10px}
 #tt-planner #zoom{min-width:70px}
 @media(max-width:900px){
 #tt-planner{font-size:13px}#tt-planner header,#tt-planner footer{gap:4px;padding:4px}
 #tt-planner button,#tt-planner select,#tt-planner input[type=date]{padding:4px 6px}
 #tt-planner section{grid-template-columns:minmax(0,1fr);padding:3px}
 #tt-planner aside{position:absolute;right:0;top:0;bottom:0;width:min(330px,90vw);box-shadow:-5px 0 15px #213a5520}
 #tt-planner #period{display:none}#tt-planner .scroll{scrollbar-gutter:auto}
 #tt-planner .pack{gap:3px}#tt-planner footer{justify-content:space-between}}
 @media(max-width:520px){#tt-planner header strong{display:none}#tt-planner .group{order:3}#tt-planner #write{max-width:112px;overflow:hidden;text-overflow:ellipsis}}
 #tt-planner .planner-ink{position:absolute;inset:0;width:100%;height:100%;z-index:2}
 #tt-planner #ruled{position:absolute;inset:0;pointer-events:none;z-index:3}
 #tt-planner #ruled textarea{pointer-events:auto}
 #tt-planner .planner-marking #ruled textarea{pointer-events:none}
 #tt-planner #ruled textarea{font-size:16px;touch-action:manipulation;overflow:auto;overscroll-behavior:contain}
 #tt-planner #ruled textarea:focus{font-size:max(16px,var(--memo-font,16px))!important}
 #tt-planner .planner-text-box{position:absolute;z-index:7;min-width:180px;max-width:95%;background:#fffefa;border:1px solid #6796b2;border-radius:7px;box-shadow:0 3px 14px #213a5533;padding:5px}
 #tt-planner .planner-text-box textarea{display:block;width:100%;min-height:64px;max-height:180px;font-size:16px;border:0;padding:3px;outline:none;background:#fffefa!important}
 #tt-planner .planner-text-box .text-actions{display:flex;gap:5px;justify-content:flex-end;padding-top:4px}
 #tt-planner .planner-text-box [data-text-action=save]{background:#213a55;color:white}
 #tt-planner .scroll{touch-action:pan-x pan-y}
 @media(max-width:700px){
  #tt-planner header{gap:3px;padding:4px 5px}
  #tt-planner header .pack,#tt-planner .group{max-width:100%;gap:3px}
  #tt-planner header .pack:first-of-type{flex:1 1 auto}
  #tt-planner header button,#tt-planner header select{font-size:12px;padding:4px 6px;min-height:30px}
  #tt-planner #edit-tools{flex-wrap:nowrap!important;overflow-x:auto;padding:4px!important;scrollbar-width:thin}
  #tt-planner #edit-tools>*{flex:none}#tt-planner #edit-status{min-width:86px;max-width:150px;white-space:normal}
  #tt-planner footer{font-size:12px}
  #tt-planner .planner-text-box{width:min(270px,85vw)!important}
 }

 #tt-planner #edit-tools{display:flex;gap:4px;align-items:center;flex-wrap:wrap;padding:4px 10px;background:white;border-bottom:1px solid #cbd9e2}
 #tt-planner #edit-tools input[type=color]{width:32px;height:30px;padding:2px;border:1px solid #c9d8e3;border-radius:5px;background:white}
 #tt-planner #edit-status{font-size:12px;min-width:0;flex:1;overflow-wrap:anywhere;color:#49677d}
 #tt-planner #edit-tools button,#tt-planner #edit-tools select{min-height:30px;padding:3px 7px}
 #tt-planner textarea{box-sizing:border-box;resize:none;background:transparent;color:#213a55;border:0;padding:0;font-family:sans-serif}
 #tt-planner textarea:focus{outline:1px solid #6796b2;background:#fffbed99}
 #tt-planner textarea:invalid{outline:2px solid #bc4432}
 @media print{#tt-planner{display:none!important}}</style>
 <header><strong>手帳</strong><div class="pack"><button id="prev" aria-label="前へ">‹</button><button id="today">今日</button><button id="next" aria-label="次へ">›</button><input type="date" min="1001-01-01" max="9998-12-31"></div>
 <div class="group"><button data-t="M1">月</button><button data-t="W8">週</button><button id="legacy-week" hidden title="以前の手帳をそのまま開く">旧週</button><button data-t="W1">週間時間割</button><button data-t="T1">3日</button><button data-t="D1">1日</button></div>
 <div class="pack"><select id="memoMode" aria-label="メモ表示"><option value="on">見開き</option><option value="off">メモなし</option></select><select id="axisMode" aria-label="日付の並び"><option value="v">縦表示（日付↓）</option><option value="h">横表示（日付→）</option></select><select id="weekMode" aria-label="週間の表示日"><option value="7">月〜日</option><option value="5">稼働日（月〜金）</option></select></div>
 <div class="pack" style="margin-left:auto"><button id="list">予定一覧</button><button id="ics">ICS ▾</button><button id="write" title="保存した用紙を通常のメモ編集画面で開く">用紙を開く</button><button id="close">戻る</button></div>
 <div id="options" hidden>
 <div class="ics-source"><strong>ベース</strong><span id="base-info">未読込</span></div>
 <div class="ics-source"><strong>差分（直近の更新）</strong><span id="delta-info">未読込</span></div>
 <div class="ics-import"><label>更新方式<select id="import-kind"><option value="base">ベース更新・全件置換</option><option value="delta">差分更新・日付範囲を自動判定</option></select></label>
 <label><input type="checkbox" id="include-cancelled"> キャンセル済み予定も取り込む</label>
 <button id="pick">端末からICSを選択</button><button id="drive-ics">Google Driveから選択</button><input id="ics-file" type="file" accept=".ics,text/calendar" hidden><button id="again">前回のファイルを再読込</button></div>
 <button id="clear">予定を消去</button><label><input type="checkbox"> 件名（非公開を含む）</label><output role="status"></output>
 <small>ベースは選択したICSで全予定を置換します。差分は予定の最初の日から最後の日まで自動判定し、途中に予定がない日も含めて置換します。期間外の予定と過去の差分は保持します。新しいベースを読込むと差分履歴はリセットされます。非公開Driveに別々に同期します。</small></div></header>
 <div id="edit-tools" aria-label="手帳の入力ツール">
 <button data-mode="browse" title="予定の詳細・スクロール">閲覧</button><button data-mode="pen">ペン</button><button data-mode="pencil">鉛筆</button><button data-mode="marker">マーカー</button><button data-mode="erase">消しゴム</button><button data-mode="text" title="メモ欄または用紙をタップして文字入力">文字入力</button>
 <label class="pack">色 <input type="color" value="#213a55" aria-label="入力色"></label><label class="pack">太さ <select id="pen-size" aria-label="線の太さ"><option value="1">極細</option><option value="2">細</option><option value="3">3</option><option value="4" selected>標準</option><option value="6">6</option><option value="8">太</option><option value="12">極太</option></select></label>
 <select id="object-kind" aria-label="オブジェクト挿入"><option value="">オブジェクト ▾</option><option value="rect">四角</option><option value="ellipse">楕円</option><option value="line">直線</option><option value="arrow">矢印</option><option value="image">画像</option></select><input id="planner-image" type="file" accept="image/*" hidden>
 <button id="planner-undo" aria-label="元に戻す">↶</button><span id="edit-status" role="status"></span></div>
 <section><div class="scroll"><div class="spread"><canvas></canvas><div id="ruled"></div></div></div><aside></aside></section>
 <footer><span id="period"></span><select id="display-mode" aria-label="表示幅"><option value="auto">表示幅・自動</option><option value="whole">全体表示</option><option value="readable">読みやすく</option></select><button id="cloud-sync" title="予定表とメモを同期">同期</button><label>予定文字 <select id="size"><option value="0.8">80%</option><option value="0.9">90%</option><option value="1">100%</option><option value="1.15">115%</option><option value="1.3">130%</option><option value="1.5">150%</option></select></label>
 <div class="pack"><button id="minus" aria-label="縮小">−</button><button id="zoom" title="標準に戻す">標準</button><select id="fit" aria-label="表示合わせ" style="width:32px;padding:0"><option value=""> </option><option value="page">標準</option><option value="width">横合わせ</option><option value="height">縦合わせ</option></select><button id="plus" aria-label="拡大">＋</button></div></footer>`
 document.body.append(d)
 const q=s=>d.querySelector(s),c=q('canvas'),agenda=q('aside'),date=q('[type=date]'),status=q('output'),file=q('#ics-file'),titles=q('label input[type=checkbox]:not(#include-cancelled)')
 let pair,name,busy=false,hits=[],spec,activeLayout=null
 const importKind=q('#import-kind'),cancelled=q('#include-cancelled')
 function importState(){q('#again').hidden=!(importKind.value==='delta'?api.deltaHandle:api.handle)}
 importKind.onchange=importState
 titles.checked=api.titles
 const spread=q('.spread'),ruled=q('#ruled')
 const editor=attachPlannerEditor(d,spread,c,ruled,bridge)
 const cloudButton=q('#cloud-sync');
 function cloudStatus(){
  const message=api.cloudStatus||'予定同期を確認';cloudButton.title=message;
  cloudButton.textContent=message.startsWith('ICS同期済')?'ICS同期済':message.includes('送信中')||message.includes('確認中')?'ICS同期中':message.includes('接続')||message.includes('認証')?'Drive接続':message.includes('オフライン')?'オフライン':'ICS同期';
  sourceInfo();if(!busy&&opts&&!opts.hidden)report([api.info,message].filter(Boolean).join(' ／ '));
 }
 cloudButton.onclick=async()=>{if(!editor.active()&&valid()){await api.connectCalendar?.();bridge.syncNow?.();cloudStatus()}};
 let refreshTimer;
 function refreshFromCloud(){
  clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>{
   if(!d.open)return
   if(busy||editor.active()||d.querySelector('[data-pending],textarea:invalid')||d.contains(document.activeElement)&&document.activeElement?.tagName==='TEXTAREA'){refreshFromCloud();return}
   titles.checked=api.titles;show();cloudStatus()
  },180);
 }
 window.addEventListener('tt-calendar-status',cloudStatus);
 window.addEventListener('tt-calendar-change',refreshFromCloud);
 window.addEventListener('tt-planner-notes',refreshFromCloud);
 function scale(){
  const u=spread.clientWidth/(c.width/2||1600)
  for(const a of ruled.children){const f=Math.max(11,20*u);a.style.fontSize=f+'px';a.style.lineHeight=Math.max(f*1.25,27*u)+'px';a.style.setProperty('--memo-font',f+'px')}
 }
 const scroll=q('.scroll'),section=q('section'),opts=q('#options'),small=matchMedia('(max-width:900px)').matches
 let zoom=1,fit='page'
 const viewWidth=q('#display-mode');if(!['auto','whole','readable'].includes(displayMode))displayMode='auto';viewWidth.value=displayMode;
 function baseWidth(){
  const ratio=c.width/c.height,base=Math.min(scroll.clientWidth,scroll.clientHeight*ratio);
  const narrow=matchMedia('(max-width:700px)').matches;
  if(displayMode==='whole'||displayMode==='auto'&&!narrow)return base;
  return Math.max(base,axis==='h'&&['M1','W8','W1'].includes(t)?1120:axis==='h'&&t==='T1'?850:750);
 }
 viewWidth.onchange=()=>{displayMode=viewWidth.value;try{globalThis.TTStorage?.setItem('tt_view_size',displayMode)}catch{}fit='page';zoom=1;resize()};
 function resize(){
  if(!c.width||!scroll.clientWidth||!scroll.clientHeight)return
  const ratio=c.width/c.height,base=baseWidth()
  const width=fit==='width'?scroll.clientWidth:fit==='height'?scroll.clientHeight*ratio:base*zoom
  spread.style.width=Math.floor(width)+'px'
  q('#zoom').textContent=fit==='page'?(displayMode==='readable'||displayMode==='auto'&&matchMedia('(max-width:700px)').matches?'読みやすく':'標準'):fit==='width'?'横合わせ':fit==='height'?'縦合わせ':Math.round(zoom*100)+'%'
  scale()
 }
 const observer=new ResizeObserver(resize);observer.observe(scroll)
 function change(mode,factor){
  const old=spread.getBoundingClientRect().width||1,base=baseWidth()||1
  const x=(scroll.scrollLeft+Math.min(old,scroll.clientWidth)/2)/old
  const y=(scroll.scrollTop+Math.min(spread.clientHeight,scroll.clientHeight)/2)/(spread.clientHeight||1)
  zoom=mode==='custom'?Math.min(6,Math.max(.5,old/base*factor)):1
  fit=mode;resize()
  scroll.scrollLeft=x*spread.clientWidth-scroll.clientWidth/2
  scroll.scrollTop=y*spread.clientHeight-scroll.clientHeight/2
 }
 q('#minus').onclick=()=>change('custom',.8)
 q('#plus').onclick=()=>change('custom',1.25)
 q('#zoom').onclick=()=>change('page')
 q('#fit').onchange=e=>{if(e.target.value)change(e.target.value);e.target.value=''}
 function listState(hide){
  section.classList.toggle('solo',hide)
  q('#list').classList.toggle('active',!hide)
  q('#list').setAttribute('aria-pressed',String(!hide))
  resize()
 }
 listState(small)
 q('#list').onclick=()=>listState(!section.classList.contains('solo'))
 q('#ics').onclick=()=>{opts.hidden=!opts.hidden;if(!opts.hidden){sourceInfo();importState()}}
 d.addEventListener('pointerdown',e=>{if(!opts.contains(e.target)&&e.target!==q('#ics'))opts.hidden=true})
 const font=q('#size')
 font.value=String(eventScale())
 function agendaSize(){d.style.setProperty('--agenda-size',14*Number(font.value)+'px')}
 agendaSize()
 font.onchange=()=>{
  if(!valid()||editor.active()){font.value=String(eventScale());return}
  setEventScale(Number(font.value));agendaSize();show();api.render(true)
 }
 function valid(){if(d.dataset.editPending||d.querySelector('[data-pending]'))return false;const bad=d.querySelector('textarea:invalid');if(bad){bad.focus();bad.reportValidity();return false}return true}
 d.addEventListener('click',e=>{if(!e.target.closest('textarea,[data-text-action]')&&(!valid()||editor.active()||busy)){e.preventDefault();e.stopImmediatePropagation()}},true)
 const report=s=>status.textContent=s
 function sourceInfo(){
  const base=api.baseRecord,delta=api.deltaRecord;
  const detail=r=>(r.fileName||'旧版より引継ぎ（ファイル名不明）')+' ／ 更新 '+r.stamp+' ／ 取消 '+(r.includeCancelled?'含む':'除外');
  q('#base-info').textContent=base?detail(base):'未読込';
  q('#delta-info').textContent=delta?detail(delta)+' ／ '+iso(new Date(delta.coverage.from+32400000))+' ～ '+iso(new Date(delta.coverage.to+32400000-86400000))+(delta.historyCount?' ／ 以前の差分も保持':''):'適用中の差分なし';
  q('#ics').title=[base?'ベース: '+detail(base):'ベース未読込',delta?'差分: '+detail(delta):'差分なし'].join('\n');
 }

 const memoMode=q('#memoMode'),weekMode=q('#weekMode'),axisMode=q('#axisMode');axisMode.value=axis
 memoMode.value=noMemo?'off':'on';weekMode.value=weekdays?'5':'7'
 memoMode.onchange=weekMode.onchange=axisMode.onchange=()=>{
  if(valid()&&!editor.active()){
   noMemo=memoMode.value==='off';weekdays=weekMode.value==='5';if(axis!==axisMode.value){axis=axisMode.value;oldWeek=false;legacyOther=false}
   try{globalThis.TTStorage?.setItem('tt_view_memo',memoMode.value);globalThis.TTStorage?.setItem('tt_view_days',weekMode.value);globalThis.TTStorage?.setItem('tt_view_axis',axis)}catch{}
   show()
  }else{memoMode.value=noMemo?'off':'on';weekMode.value=weekdays?'5':'7';axisMode.value=axis}
 }
 function show(){
  const work=weekdays&&['W8','W1'].includes(t)
  weekMode.hidden=!['W8','W1'].includes(t)
  date.value=raw
  for(const b of d.querySelectorAll('[data-t]'))b.classList.toggle('active',b.dataset.t===t&&!(t==='W8'&&oldWeek))
  pair=range(t,raw,1)[0];
  const monday=iso(pair[0]),legacy=q('#legacy-week'),hasLegacy=saved.has('W9-'+monday+'.png')||saved.has('W8-'+monday+'.png')||!!bridge.find('W9-'+monday+'.png')||!!bridge.find('W8-'+monday+'.png');
  legacy.hidden=t!=='W8'||!hasLegacy||axis==='h';
  legacy.classList.toggle('active',oldWeek);
  if(oldWeek&&t==='W8'&&!hasLegacy)oldWeek=false;
  oldOriginal=oldWeek&&!saved.has('W9-'+monday+'.png')&&!bridge.find('W9-'+monday+'.png')&&(saved.has('W8-'+monday+'.png')||!!bridge.find('W8-'+monday+'.png'));
  name=(t==='W8'?(oldWeek?(oldOriginal?'W8':'W9'):'W7'):t)+'-'+monday+'.png'
  if(work){pair[1]=new Date(+pair[0]+4*86400000);if(raw>iso(pair[1]))date.value=raw=iso(pair[0])}
  const useAxis=axis==='h'||t!=='W8'&&!legacyOther,extra=!useAxis&&!noMemo&&['W1','T1','D1','M1'].includes(t)
  const suffix=(useAxis?[work?'work':'',noMemo?'nomemo':'spread','axis-'+axis]:[work?'work':'',noMemo&&['W8','D1'].includes(t)?'nomemo':'',extra?'spread':'',extra&&t==='M1'?raw:'']).filter(Boolean).join('-')
  if(suffix)name=name.replace(/\.png$/,'-'+suffix+'.png')
  q('#write').textContent='用紙を開く'
  c.style.cursor=['M1','W8'].includes(t)?'pointer':'default'
  q('#period').textContent=iso(pair[0])+' 〜 '+iso(pair[1])
  ruled.replaceChildren();spread.classList.toggle('portrait',!useAxis&&!/^W[4568]$/.test(t));activeLayout=null;
  function memoField(day,m,layout){
   const a=document.createElement('textarea'),j=(day.getUTCDay()+6)%7;
   a.setAttribute('aria-label',iso(day)+' 日別メモ');a.lang='ja';a.inputMode='text';a.autocapitalize='off';a.spellcheck=false;
   a.style.cssText='position:absolute;left:'+m.x/16+'%;width:'+m.w/16+'%;top:'+m.y/11.2+'%;height:'+m.h/11.2+'%';
   a.addEventListener('keydown',e=>e.stopPropagation());ruled.append(a);bind(a,iso(new Date(+day-j*86400000)),j,layout);
  }
  if(useAxis){
   const v=period({asset:{name}});v.axis=axis;v.noMemo=noMemo;v.work=work;if(work)v.days=5;
   activeLayout=drawAxis(c,v);
   if(!noMemo)for(const b of activeLayout.boxes)if(b.memo)memoField(new Date(+pair[0]+b.j*86400000),b.memo,'modern');
  }
  if(!useAxis&&t==='W8'&&!noMemo)for(let j=0;j<(work?5:7);j++){
   const a=document.createElement('textarea'),m=oldWeek?{x:910,w:650,y:work?140+j*188:j<5?140+j*152:900+(j-5)*90,h:j<5?128:64}:weeklyLayout(work,false).memo(j)
   a.setAttribute('aria-label',iso(new Date(+pair[0]+j*86400000))+' 日別メモ')
   a.style.cssText='position:absolute;left:'+m.x/16+'%;width:'+m.w/16+'%;top:'+m.y/11.2+'%;height:'+m.h/11.2+'%'
   a.lang='ja';a.inputMode='text';a.autocapitalize='off';a.spellcheck=false;a.addEventListener('keydown',e=>e.stopPropagation());ruled.append(a);bind(a,iso(pair[0]),j,oldWeek?'legacy':'modern')
  }
  scale()
  hits=[];if(!useAxis)draw(c,t,pair,false,{work,noMemo:noMemo||t==='D1',legacy:oldWeek})
  if(extra){
   const copy=document.createElement('canvas');copy.width=c.width;copy.height=c.height;copy.getContext('2d').drawImage(c,0,0)
   c.width=3200
   const ctx=c.getContext('2d');ctx.drawImage(copy,0,0);ctx.scale(2,2)
   ctx.fillStyle='#fffefa';ctx.fillRect(800,0,800,1120);ctx.fillStyle='#e6ecef';ctx.fillRect(795,0,10,1120)
   ctx.fillStyle='#203a54';ctx.font='700 30px sans-serif';ctx.fillText('日別メモ',840,87)
   const n=t==='W1'?(work?5:7):t==='T1'?3:1
   const first=t==='M1'?new Date(raw+'T00:00:00Z'):pair[0]
   for(let i=0;i<n;i++){
    const day=new Date(+first+i*86400000),j=(day.getUTCDay()+6)%7,top=n===7?(i<5?140+i*152:900+(i-5)*90):140+i*940/n
    ctx.fillStyle='#a2b7c4';ctx.fillRect(828,top,747,1)
    ctx.fillStyle='#213a55';ctx.font='18px sans-serif';ctx.fillText((day.getUTCMonth()+1)+'/'+day.getUTCDate()+' '+ '月火水木金土日'[j],830,top+25)
    const lines=j<5?4:2
    ctx.fillStyle='#d3dee5'
    for(let l=1;l<=lines;l++)ctx.fillRect(910,top+32*l,650,1)
    const a=document.createElement('textarea')
    a.setAttribute('aria-label',iso(day)+' 日別メモ')
    a.style.cssText='position:absolute;left:56.875%;width:40.625%;top:'+top/11.2+'%;height:'+lines*32/11.2+'%'
    ruled.append(a);bind(a,iso(new Date(+day-j*86400000)),j)
   }
  }
  const template=document.createElement('canvas');template.width=c.width;template.height=c.height;template.getContext('2d').drawImage(c,0,0)
  spec={name,width:c.width,height:c.height,title:'手帳 '+iso(pair[0])+' '+({'W8':'週','W1':'週間時間割','M1':'月','T1':'3日','D1':'1日'}[t]||t)+(suffix?' '+suffix:''),blob:()=>new Promise((resolve,reject)=>template.toBlob(b=>b?resolve(b):reject(Error('用紙画像を作成できません')),'image/png'))}
  editor.update(spec)
  resize();agenda.replaceChildren()
  importState();sourceInfo();q('#clear').hidden=!api.info
  if(!busy)report([api.info||'ICS未読込',api.cloudStatus].filter(Boolean).join(' ／ '))
  try{
   const v=period({asset:{name}});v.noMemo=noMemo||!useAxis&&t==='D1';v.work=work;if(work)v.days=5
   const items=api.events(v)
   paint(c.getContext('2d'),v,items,hits)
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
  opts.hidden=false;busy=true
  try{
   const kind=importKind.value;
   if(kind==='delta'&&!api.baseRecord){report('先にベースを読み込んでください');return}
   if(await api.loadFile(h?await h.getFile():f,h,report,kind,{includeCancelled:cancelled.checked})){busy=false;if(valid())show()}
  }
  catch{report('ファイルを再選択してください')}
  finally{busy=false}
 }
 q('#pick').onclick=async()=>{
  if(!window.showOpenFilePicker)return file.click()
  try{const [h]=await window.showOpenFilePicker({id:'ttcalendar',types:[{description:'予定表',accept:{'text/calendar':['.ics']}}]});await load(h)}
  catch(e){if(e.name!=='AbortError')file.click()}
 }
 file.onchange=()=>{if(file.files.length)load(null,file.files[0]);file.value=''}
 q('#drive-ics').onclick=async()=>{
  if(busy||!valid())return;busy=true;opts.hidden=false;report('Googleの読み取り認証を待っています…')
  try{const f=await chooseDriveICS();busy=false;if(f)await load(null,f);else report(api.info||'ICS未読込')}
  catch(e){report(e.message);busy=false}
 }
 q('#again').onclick=()=>load(importKind.value==='delta'?api.deltaHandle:api.handle)
 q('#clear').onclick=async()=>{if(!busy){await api.forget();titles.checked=api.titles;show()}}
 d.ondragover=e=>{e.preventDefault();e.stopPropagation()}
 d.ondrop=e=>{e.preventDefault();e.stopPropagation();if(e.dataTransfer.files.length)load(null,e.dataTransfer.files[0])}
 c.onclick=e=>{
  if(e.pointerType==='pen'||editor.active())return
  const box=c.getBoundingClientRect(),scale=Math.min(box.width/c.width,box.height/c.height)
  const x=(e.clientX-box.left-box.width/2)/scale/2+c.width/4,y=(e.clientY-box.top-box.height/2)/scale/2+560
  const hit=hits.find(r=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h)
  if(hit)return inspectEvent(period({asset:{name}}),hit.event)
  let j
  if(activeLayout){j=activeLayout.hit(x,y);if(j===undefined)return}
  else if(t==='W1'&&x>=78&&x<764&&y>=120&&y<1055)j=Math.floor((x-78)*(weekdays?5:7)/686)
  else if(t==='M1'&&x>=32&&x<767&&y>=166&&y<1076){
   const offset=(pair[0].getUTCDay()+6)%7,rows=Math.ceil((offset+pair[1].getUTCDate())/7)
   j=Math.floor((y-166)*rows/910)*7+Math.floor((x-32)/105)-offset
  }else if(t==='W8'&&y>=140&&y<1080&&x>=0&&x<1600){
   if(oldWeek)j=weekdays?Math.floor((y-140)/188):y<900?Math.floor((y-140)/152):5+Math.floor((y-900)/90);
   else{
    const l=weeklyLayout(weekdays,noMemo);
    if(y<l.weekendY)j=Math.floor((y-140)/(weekdays?188:164));
    else j=x<(x<l.split||noMemo?24+(l.edge-24)/2:1280)?5:6;
   }
  }
  else return
  const day=iso(new Date(+pair[0]+j*86400000))
  if(activeLayout||t!=='M1'||noMemo||day===raw){t='D1';legacyOther=false}
  go(day)
 }
 titles.onchange=()=>{api.titles=titles.checked;show()}
 for(const b of d.querySelectorAll('[data-t]'))b.onclick=()=>{t=b.dataset.t;oldWeek=false;legacyOther=false;show()}
 q('#legacy-week').onclick=()=>{oldWeek=!oldWeek;axis='v';axisMode.value=axis;show()}
 function go(s){if(s>='1001-01-01'&&s<='9998-12-31')raw=s;show()}
 date.onchange=()=>{if(valid()&&!editor.active())go(date.value);else date.value=raw}
 q('#today').onclick=()=>go(today())
 for(const n of [-1,1])q(n<0?'#prev':'#next').onclick=()=>{
  const x=new Date(pair[0]);if(t[0]==='M')x.setUTCMonth(x.getUTCMonth()+n);else x.setUTCDate(x.getUTCDate()+n*({W:7,T:3,D:1}[t[0]]));go(iso(x))
 }
 q('#write').onclick=async()=>{if(!busy){busy=true;try{await bridge.ensure(spec);d.close();api.reveal();await write(t,raw,name)}catch(e){report(e.message);opts.hidden=false}finally{busy=false}}}
 d.oncancel=e=>{if(!opts.hidden){opts.hidden=true;e.preventDefault()}else if(busy||!valid()||editor.active())e.preventDefault()}
 q('#close').onclick=()=>{if(!busy)d.close()}
 d.onclose=()=>{observer.disconnect();clearTimeout(refreshTimer);window.removeEventListener('tt-calendar-status',cloudStatus);window.removeEventListener('tt-calendar-change',refreshFromCloud);window.removeEventListener('tt-planner-notes',refreshFromCloud);d.remove()}
 if(!initial){raw=today();t='W8'}
 d.showModal();show();cloudStatus();void api.syncCalendar?.(true)
 if(['prev','today','next'].includes(action))q('#'+action).click()
 if(['M1','W1','W8','T1','D1'].includes(action)){t=action;legacyOther=false;oldWeek=false;show()}
}
