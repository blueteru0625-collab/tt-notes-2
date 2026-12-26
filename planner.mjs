import {drawAxis,plannerDisplaySize,plannerAnchor,plannerZoom,plannerTextFactors,withPlannerText,plannerShiftPeriod,plannerSnapStep,drawMiniCalendar} from './planner-layout.mjs?v=rc53'
import {draw,range,weeklyLayout} from './calendar.mjs?v=rc53'
import {eventScale,setEventScale,paint,period,inspectEvent} from './outlook.mjs?v=rc53'
import {attachPlannerEditor} from './planner-edit.mjs?v=rc53'
import {chooseDriveICS,readDriveICS} from './planner-drive.mjs?v=rc53'
const iso=d=>d.toISOString().slice(0,10),today=()=>iso(new Date(Date.now()+32400000))
let t='W8',raw=today()
export function openPlanner(api,write,initial,saved,action,bind,bridge){
 if(initial){t=initial.t;raw=iso(new Date((initial.fullMonth?initial.monthFirst:initial.first)+32400000))}
 else{t=['M1','T1','D1'].includes(action)?action:'W8';raw=today()}
 let originView=null;
 let noMemo=false,weekdays=false,axis='v',memoPercent=40,two=false,displayMode='auto',legacyOther=!!initial&&initial.t!=='W8'&&!initial.axis,previousMonth=!!initial&&initial.t==='M1'&&!initial.fullMonth,oldWeek=initial?.t==='W8'&&!initial.modern,oldOriginal=oldWeek&&initial?.legacy;
 function loadViewSettings(kind){({noMemo,axis,memoPercent,two}=viewSettings(kind))}
 function saveViewSettings(){try{globalThis.TTStorage?.setItem('tt_view_mode_'+t,JSON.stringify({noMemo,axis,memoPercent,two}))}catch{}}
 try{weekdays=globalThis.TTStorage?.getItem('tt_view_days')==='5';displayMode=globalThis.TTStorage?.getItem('tt_view_size')||'auto'}catch{}
 loadViewSettings(t);
 if(initial){axis=initial.axis||'v';noMemo=initial.noMemo||initial.t!=='W8'&&!initial.spread;weekdays=!!initial.work;memoPercent=initial.memoPercent||40;two=!!initial.two;if(initial.selected)raw=initial.selected}
 const d=document.createElement('dialog')
 d.id='tt-planner'
 d.innerHTML=`<style>
 #tt-planner{box-sizing:border-box;width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;margin:0;border:0;border-radius:0;padding:0;color:#213a55;background:#edf2f6;overflow:hidden;font-size:14px}
 #tt-planner[open]{display:flex;flex-direction:column}
 #tt-planner header,#tt-planner footer,#tt-planner .pack{display:flex;align-items:center;gap:5px}
 #tt-planner header,#tt-planner footer{position:relative;flex:none;padding:6px 10px;background:#fff;border-bottom:1px solid #cbd9e2;flex-wrap:wrap;gap:6px 12px}
 #tt-planner header{flex-wrap:nowrap;gap:8px;min-height:44px;z-index:15}
 #tt-planner header>.pack{flex:none;gap:4px}
 #tt-planner #planner-title{flex:none;white-space:nowrap}
 #tt-planner .date-nav input{width:124px;box-sizing:border-box}
 #tt-planner .date-nav #prev,#tt-planner .date-nav #next{width:30px;padding-inline:0;font-size:19px}
 #tt-planner #view-mode{width:82px;font-weight:600;background:#edf3f8;border-color:#b6cbd8}
 #tt-planner #return-period{white-space:nowrap;background:#e3eef6;border-color:#b5ccdf;color:#24465f;padding-inline:7px}
 #tt-planner #return-period[hidden],#tt-planner #twoWeek[hidden],#tt-planner #memo-size-label[hidden]{display:none!important}
 #tt-planner #memoMode{min-width:66px;padding-inline:6px}#tt-planner #twoWeek{min-width:65px;padding-inline:6px}#tt-planner #axisMode{width:83px}#tt-planner #weekMode{width:87px}
 #tt-planner .header-actions{margin-left:auto}
 #tt-planner .view-controls{padding-inline-start:7px;border-left:1px solid #dbe4eb}
 @media(max-width:1150px) and (min-width:740px){
  #tt-planner header{gap:5px;padding:5px 6px}
  #tt-planner header>.pack{gap:3px}
  #tt-planner header button,#tt-planner header select,#tt-planner header input[type=date]{font-size:12px;padding:4px 6px;min-height:32px}
  #tt-planner .date-nav input{width:109px}
  #tt-planner .date-nav #prev,#tt-planner .date-nav #next{width:25px;font-size:18px}
  #tt-planner #view-mode{width:75px}
  #tt-planner #memoMode{width:74px}#tt-planner #axisMode{width:70px}#tt-planner #weekMode{width:70px}
  #tt-planner .view-controls{padding-inline-start:4px}
 }
 @media(max-width:850px) and (min-width:740px){
  #tt-planner #planner-title{display:none}
  #tt-planner header>.pack{gap:2px}#tt-planner header{gap:3px;flex-wrap:wrap}
  #tt-planner .date-nav input{width:103px}
  #tt-planner #view-mode{width:70px}
  #tt-planner #memoMode{width:70px}#tt-planner #axisMode{width:65px}#tt-planner #weekMode{width:62px}
  #tt-planner header button{padding-inline:4px}
 }
 @media(max-width:739px){
  #tt-planner header{flex-wrap:wrap;gap:4px;padding:4px 5px}
  #tt-planner #planner-title{display:none}
  #tt-planner .date-nav input{width:110px}
  #tt-planner #view-mode{width:78px}
  #tt-planner .view-controls{padding:0;border:0;gap:3px}
  #tt-planner #memoMode{width:73px}#tt-planner #axisMode{width:70px}#tt-planner #weekMode{width:69px}
  #tt-planner .header-actions{margin-left:auto;gap:3px}
 }
 #tt-planner footer{z-index:9;border-top:1px solid #cbd9e2;border-bottom:none;justify-content:flex-end;padding:3px 10px max(3px,env(safe-area-inset-bottom))}
 #tt-planner button,#tt-planner input[type=date],#tt-planner select{background:white;border:1px solid #c9d8e3;border-radius:6px;padding:5px 9px;color:inherit;font:inherit;cursor:pointer;min-height:32px;white-space:nowrap}
 #tt-planner button:hover{background:#e6eff6}
 #tt-planner button.active{background:#213a55;color:white;border-color:#213a55}
 #tt-planner section{display:grid;grid-template-rows:minmax(0,1fr);grid-template-columns:minmax(0,1fr) clamp(245px,19vw,345px);gap:8px;padding:6px;min-height:0;flex:1;position:relative}
 #tt-planner .scroll{height:100%;overflow:auto;min-height:0;min-width:0;overscroll-behavior:contain;overflow-anchor:none}
 #tt-planner .spread{position:relative;margin:auto;box-shadow:0 1px 5px #213a5529;flex:none}
 #tt-planner .page-track{min-width:100%;min-height:100%}
 #tt-planner .page-slot.neighbor-slot{display:none}
 #tt-planner .scroll.continuous{scrollbar-width:none;overflow:hidden;overscroll-behavior:none}
 #tt-planner .scroll.continuous::-webkit-scrollbar{display:none}
 #tt-planner .continuous .page-track{display:flex;flex-direction:column;width:max-content;height:max-content}
 #tt-planner .continuous.horizontal .page-track{flex-direction:row}
 #tt-planner .continuous .page-slot{display:flex;align-items:center;justify-content:center;flex:none;width:var(--page-slot-w);height:var(--page-slot-h);position:relative;overflow:hidden}
 #tt-planner .continuous .page-slot.neighbor-slot{display:flex}
 #tt-planner .neighbor-paper{position:relative;flex:none;background:#fffefa;box-shadow:0 1px 5px #213a5529;overflow:hidden;pointer-events:none}
 #tt-planner .neighbor-memos{position:absolute;inset:0;pointer-events:none}
 #tt-planner .preview-diary{overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;font-family:sans-serif}
 #tt-planner .neighbor-slot .page-boundary{font-size:14px;color:#688096}
 #tt-planner #page-flow{max-width:115px}
 @media(max-width:600px){#tt-planner #page-flow{max-width:91px}}

 #tt-planner canvas{display:block;width:100%;height:100%}
 #tt-planner aside{min-height:0;overflow:auto;overflow-wrap:anywhere;background:#f8fbfd;border:1px solid #dae4ed;border-radius:8px;padding:8px;font-size:var(--agenda-size,14px)}
 #tt-planner aside h4{margin:10px 2px 6px}
 #tt-planner aside button{text-align:left;width:100%;margin:2px 0;white-space:normal;line-height:1.5}
 #tt-planner section.solo{grid-template-columns:minmax(0,1fr);padding-inline:3px}
 #tt-planner section.solo .scroll{scrollbar-gutter:auto}
 #tt-planner section.solo aside{display:none}
 #tt-planner #options{position:absolute;right:10px;top:100%;z-index:10;width:min(360px,94vw);max-height:60dvh;overflow:auto;padding:14px;border:1px solid #bfd1df;border-radius:10px;background:white;box-shadow:0 8px 26px #233e5330;line-height:1.6}
 #tt-planner #options:not([hidden]){display:grid;gap:9px}
 #tt-planner .ics-source{display:grid;gap:2px;background:#f1f6fa;border-radius:7px;padding:7px 9px;overflow-wrap:anywhere;font-size:12px}
 #tt-planner .ics-source strong{font-size:13px;color:#213a55}
 #tt-planner .ics-import{display:grid;gap:6px;border-top:1px solid #dbe6ed;padding-top:8px}
 #tt-planner #import-choices{display:grid;grid-template-columns:1fr 1fr;gap:7px}
 #tt-planner #import-choices button{padding:10px 8px;white-space:normal;display:grid;gap:3px;text-align:left;min-height:60px;font-weight:700}
 #tt-planner #import-choices small{font-size:11px;font-weight:400;line-height:1.35}
 #tt-planner #import-choices [data-import=base]{border-color:#b99460;background:#fff8ed;color:#725020}
 #tt-planner #import-choices [data-import=delta]{border-color:#7caccb;background:#eef7fd;color:#20577a}
 #tt-planner #import-choices [data-import].active{color:white;background:#213a55;border-color:#213a55}
 #tt-planner #import-choices [data-import=base].active{background:#85612e;border-color:#85612e}
 #tt-planner #import-actions:not([hidden]){display:grid;gap:6px;background:#f6f9fb;border:1px solid #d3e0e8;padding:9px;border-radius:8px}
 #tt-planner #import-actions[hidden]{display:none}
 #tt-planner #import-actions button{text-align:left;white-space:normal;padding:8px}
 #tt-planner #import-actions button:disabled{opacity:.52;cursor:default}
 #tt-planner .import-heading{display:flex;align-items:center;justify-content:space-between;gap:6px}
 #tt-planner #import-warning{font-size:12px;color:#5c7081}
 #tt-planner .planner-history .history-control{min-width:35px;width:38px;padding:2px 4px;min-height:38px}
 #tt-planner .planner-history .history-control .history-arrow svg{width:22px;height:22px}
 #tt-planner #options output{overflow-wrap:anywhere;font-size:12px}

 #tt-planner #period{margin-right:auto;color:#47647c;font-size:13px}
 #tt-planner #minus,#tt-planner #plus{font-size:18px;line-height:1;padding:3px 10px}
 #tt-planner #zoom{min-width:70px}
 @media(max-width:900px){
 #tt-planner{font-size:13px}#tt-planner header,#tt-planner footer{gap:4px;padding:4px}
 #tt-planner button,#tt-planner select,#tt-planner input[type=date]{padding:4px 6px}
 #tt-planner section{grid-template-columns:minmax(0,1fr);padding:3px}
 #tt-planner aside{position:absolute;right:0;top:0;bottom:0;width:min(330px,90vw);box-shadow:-5px 0 15px #213a5520}
 #tt-planner #period{display:none}#tt-planner .scroll{scrollbar-gutter:auto}
 #tt-planner .pack{gap:3px}#tt-planner footer{justify-content:space-between}}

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
 #tt-planner .scroll{touch-action:none}
 @media(max-width:700px){
  #tt-planner header{gap:3px;padding:4px 5px}
  #tt-planner header .pack{max-width:100%;gap:3px}
  #tt-planner header button,#tt-planner header select{font-size:12px;padding:4px 6px;min-height:30px}
  #tt-planner #edit-tools{flex-wrap:wrap;padding:4px!important}
  #tt-planner #edit-tools>*{flex:none}#tt-planner #edit-status{min-width:86px;max-width:150px;white-space:normal}
  #tt-planner footer{font-size:12px}
  #tt-planner .planner-text-box{width:min(270px,85vw)!important}
 }

 #tt-planner .tt-select-native{display:none!important}
 #tt-planner .tt-select-menu{position:relative;display:inline-flex;flex:none}
 #tt-planner .tt-select-menu[hidden]{display:none!important}
 #tt-planner .tt-select-trigger{display:flex;align-items:center;justify-content:space-between;gap:9px;min-height:32px;font-weight:600}
 #tt-planner .tt-select-trigger .tt-chevron{margin-left:auto}
 #tt-planner .tt-select-options{position:absolute;top:calc(100% + 4px);left:0;background:white;border:1px solid #bdceda;border-radius:7px;min-width:100%;width:max-content;max-width:90vw;display:grid;gap:2px;padding:4px;box-shadow:0 6px 18px #213a552e;z-index:25}
 #tt-planner .tt-select-options[hidden]{display:none!important}
 #tt-planner .tt-select-options button{border:0;text-align:left;padding:7px 10px}
 #tt-planner .tt-select-options button[aria-selected=true]{background:#e5eef5;color:#213a55;font-weight:700}
 #tt-planner .tt-select-options button:disabled{opacity:.5}
 #tt-planner .tt-select-menu[data-select-id="view-mode"]{min-width:82px}
 #tt-planner .tt-select-menu[data-select-id="view-mode"] .tt-select-trigger{width:100%}
 #tt-planner .tt-select-menu[data-select-id="view-mode"] .tt-select-trigger{background:#edf3f8}
 @media(max-width:1150px){#tt-planner .tt-select-trigger{font-size:12px;gap:4px;padding:4px 6px}#tt-planner .tt-select-menu[data-select-id="view-mode"]{min-width:70px}}
 #tt-planner #edit-tools{display:flex;gap:4px;align-items:center;flex-wrap:wrap;padding:4px 10px;background:white;border-bottom:1px solid #cbd9e2}
 #tt-planner #edit-tools{position:relative;z-index:8;gap:5px 8px}
 #tt-planner .planner-tool-group,#tt-planner .planner-history{display:flex;align-items:center;gap:4px;flex:none}
 #tt-planner #edit-tools .input-mode-switch{padding:2px;gap:2px;flex:none}
 #tt-planner #edit-tools .input-mode-switch button{border:0;background:transparent;color:#34495e;font-weight:700;display:flex;gap:4px;align-items:center;padding:4px 7px}
 #tt-planner #edit-tools .input-mode-switch button[aria-pressed=true]{background:#213a55;color:white}
 #tt-planner #edit-tools .input-mode-icon{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
 #tt-planner .planner-tool-menu{position:relative;flex:none}
 #tt-planner .planner-tool-menu summary{display:flex;align-items:center;gap:4px;cursor:pointer;border:1px solid #c9d8e3;border-radius:6px;padding:2px 5px;background:white;min-height:30px;white-space:nowrap;font-size:13px;list-style:none;box-sizing:border-box}
 #tt-planner .planner-tool-menu.active summary{background:#e3edf5;border-color:#7d9eb7;color:#213a55;font-weight:700}
 #tt-planner .planner-tool-menu summary::-webkit-details-marker{display:none}
 #tt-planner .planner-tool-menu .tool-dropdown{min-height:25px;min-width:22px;display:grid;place-items:center;border-left:1px solid #d2dde5;font-size:11px;padding-inline:3px}
 #tt-planner .planner-tool-options{position:absolute;top:calc(100% + 4px);left:0;min-width:125px;display:grid;gap:3px;padding:6px;background:white;border:1px solid #c9d8e3;border-radius:7px;box-shadow:0 6px 15px #213a552a;z-index:12}
 #tt-planner .planner-tool-menu:not([open]) .planner-tool-options{display:none}
 #tt-planner .planner-tool-options button{text-align:left}
 #tt-planner #edit-tools .planner-color-group{display:flex;align-items:center;gap:3px;flex:none}
 #tt-planner #edit-tools .color-chip{width:26px;height:26px;min-width:26px;min-height:26px;padding:0;border:2px solid transparent;border-radius:50%;background:var(--swatch);box-shadow:inset 0 0 0 1px #213a5533}
 #tt-planner #edit-tools .color-chip.active{border-color:#294960;box-shadow:inset 0 0 0 2px white}
 #tt-planner .size-label{display:flex;gap:3px;align-items:center;white-space:nowrap;font-size:12px}
 #tt-planner #edit-tools .planner-history{gap:4px;margin-left:auto}
 @media(max-width:700px){#tt-planner #edit-tools{gap:4px 5px}#tt-planner #edit-tools .planner-history{margin-left:0}#tt-planner #edit-tools .input-mode-switch button{padding:4px 6px}#tt-planner .planner-tool-menu summary{font-size:12px}#tt-planner #edit-tools .planner-color-group{gap:2px}#tt-planner #edit-tools .color-chip{width:24px;height:24px;min-width:24px;min-height:24px}}
 #tt-planner #edit-status{font-size:12px;min-width:0;flex:1;overflow-wrap:anywhere;color:#49677d}
 #tt-planner #edit-tools button,#tt-planner #edit-tools select{min-height:30px;padding:3px 7px}
 #tt-planner #edit-tools [hidden]{display:none!important}
 #tt-planner #planner-text-controls{gap:4px;flex-wrap:wrap;max-width:100%}
 #tt-planner #planner-text-controls .text-format{min-width:30px}
 #tt-planner #planner-text-controls .text-format.bold{font-weight:700}
 #tt-planner #planner-text-controls .text-format.italic{font-style:italic}
 #tt-planner #planner-text-controls .text-format.underline{text-decoration:underline}
 #tt-planner #planner-text-controls button[aria-pressed=true]{background:#213a55;color:white}
 #tt-planner #planner-text-controls .text-format-size{max-width:83px}
 #tt-planner .planner-tool-group{flex-wrap:wrap;max-width:100%}
 #tt-planner #planner-pen-controls{flex-shrink:1}
 #tt-planner #edit-status:empty{display:none}
 #tt-planner #edit-tools .planner-history .history-control{min-height:32px;height:32px}
 #tt-planner .planner-history .history-control .history-arrow svg{width:19px;height:19px}
 #tt-planner #edit-tools .planner-history .history-control small{font-size:7px;line-height:8px}
 #tt-planner textarea{box-sizing:border-box;resize:none;background:transparent;color:#213a55;border:0;padding:0;font-family:sans-serif}
 #tt-planner textarea:focus{outline:1px solid #6796b2;background:#fffbed99}
 #tt-planner textarea:invalid{outline:2px solid #bc4432}
 #tt-planner .phone-controls,#tt-planner #display-panel{display:contents}
 #tt-planner #display-toggle,#tt-planner .display-caption{display:none}
 @media(max-width:739px){
  #tt-planner header{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;gap:4px 3px;padding:4px}
  #tt-planner .header-actions{display:contents}
  #tt-planner .date-nav{min-width:0}
  #tt-planner header .date-nav input{flex:1;min-width:0;width:0;max-width:150px;font-size:12px;padding-inline:1px}
  #tt-planner header .date-nav :is(#prev,#next){width:27px;padding:0}
  #tt-planner header button,#tt-planner header .tt-select-trigger{font-size:clamp(11px,3.1vw,13px);min-height:32px;padding:3px 5px;gap:3px}
  #tt-planner header .tt-select-menu[data-select-id="view-mode"]{min-width:0}
  #tt-planner header .tt-select-trigger{width:100%}
  #tt-planner #list{grid-area:1/3}
  #tt-planner #ics{grid-area:1/4}
  #tt-planner .phone-controls{grid-area:2/1/3/3;display:flex;align-items:center;gap:3px}
  #tt-planner .view-controls{flex:1;min-width:0}
  #tt-planner .view-controls>:is(button,.tt-select-menu){flex:1 1 auto;min-width:0;width:auto}
  #tt-planner header :is(#memoMode,#twoWeek,#return-period){min-width:0;width:auto;padding-inline:3px}
  #tt-planner #write{grid-area:2/3}
  #tt-planner #close{grid-area:2/4}
  #tt-planner footer{flex-wrap:nowrap;gap:3px;font-size:12px;padding:4px 4px max(4px,env(safe-area-inset-bottom))}
  #tt-planner footer #display-toggle{display:block}
  #tt-planner footer #display-panel{display:none}
  #tt-planner footer #display-toggle[aria-expanded=true]+#display-panel{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:9px;position:absolute;bottom:100%;left:4px;background:white;border:1px solid #c9d8e3;border-radius:10px;padding:12px;box-shadow:0 6px 24px #213a5530;font-size:14px}
  #tt-planner .display-caption{display:block}
  #tt-planner #display-panel label:not([hidden]){grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;gap:12px}
  #tt-planner #display-panel select{max-width:none;width:130px}
  #tt-planner footer button{padding:3px 5px;min-height:33px}
  #tt-planner footer .pack{min-width:0;gap:2px}
  #tt-planner footer :is(#minus,#plus){width:31px;flex:none;padding:0}
  #tt-planner footer #zoom{min-width:0;overflow:hidden;text-overflow:ellipsis}
  #tt-planner footer #fit{width:24px!important;flex:none}
  #tt-planner #planner-version{font-size:10px;margin:0;white-space:nowrap}
  #tt-planner #edit-tools .planner-history{margin-left:auto}
  #tt-planner #edit-tools #edit-status:empty{display:none}
 }
 @media(max-width:359px){
  #tt-planner header button,#tt-planner header .tt-select-trigger{padding-inline:2px;gap:1px}
  #tt-planner header .date-nav :is(#prev,#next){width:22px}
  #tt-planner header .pack{gap:1px}
 }
 @media print{#tt-planner{display:none!important}}</style>
 <header><strong id="planner-title">手帳</strong><div class="pack date-nav"><button id="prev" aria-label="前へ">‹</button><button id="today">今日</button><button id="next" aria-label="次へ">›</button><input type="date" min="1001-01-01" max="9998-12-31" aria-label="表示日"></div>
 <select id="view-mode" aria-label="手帳の種類" title="週間・月間・3日・1日を切り替え"><option value="W8">週間</option><option value="M1">月間</option><option value="T1">3日</option><option value="D1">1日</option><option id="legacy-week" value="legacy" hidden disabled>旧週用紙</option></select>
 <div class="phone-controls"><button id="return-period" hidden title="日別表示に移る前の手帳へ戻る"></button><div class="pack view-controls"><button id="memoMode" aria-label="メモ表示" aria-pressed="true">メモ ON</button><button id="twoWeek" aria-label="2週表示" aria-pressed="false" hidden>2週 OFF</button><select id="axisMode" aria-label="日付の並び"><option value="v">縦表示</option><option value="h">横表示</option></select><select id="weekMode" aria-label="週間の表示日"><option value="7">月〜日</option><option value="5">平日</option></select></div></div>
 <div class="pack header-actions"><button id="list">予定一覧</button><button id="ics" aria-expanded="false" aria-controls="options">ICS ▾</button><button id="write" title="通常のメモ編集画面で用紙を開く（詳細な編集・ページ追加など）">詳細編集</button><button id="close" title="手帳を閉じて一覧・メモに戻る">戻る</button></div>
 <div id="options" hidden>
 <div class="ics-source"><strong>ベース</strong><span id="base-info">未読込</span></div>
 <div class="ics-source"><strong>差分（直近の更新）</strong><span id="delta-info">未読込</span><button id="correct-delta" hidden>適用期間を修正</button></div>
 <div class="ics-import"><div id="import-choices" aria-label="ICS更新方式"><button type="button" data-import="base" aria-pressed="false">ベース更新<small>全予定を差し替え</small></button><button type="button" data-import="delta" aria-pressed="false">差分更新<small>対象日だけ差し替え</small></button></div>
 <div id="import-actions" hidden><div class="import-heading"><strong id="import-title"></strong><button id="import-reset" type="button" aria-label="更新方式を選び直す">取消</button></div><span id="import-warning"></span>
 <label><input type="checkbox" id="include-cancelled"> キャンセル済み予定も取り込む</label>
 <button id="pick">端末からICSを選択</button><button id="drive-ics">Google Driveから選択</button><button id="again">前回のファイルを再読込</button><small id="again-hint"></small></div><input id="ics-file" type="file" accept=".ics,text/calendar" hidden></div>
 <label><input type="checkbox" id="ics-titles"> 件名（非公開を含む）</label><button id="clear">予定を消去</button><output role="status"></output></div></header>
 <div id="edit-tools" aria-label="手帳の入力ツール">
 <div id="planner-input-modes" class="input-mode-switch" role="group" aria-label="入力モード"></div>
 <div class="planner-tool-group" id="planner-pen-controls">
 <details id="planner-pens" class="planner-tool-menu"><summary></summary><div class="planner-tool-options"><button data-mode="pen">ペン</button><button data-mode="pencil">鉛筆</button><button data-mode="marker">蛍光ペン</button></div></details>
 <details id="planner-erasers" class="planner-tool-menu"><summary></summary><div class="planner-tool-options"><button data-mode="erase">消しゴム</button><button data-mode="range">範囲消し（四角）</button><button data-mode="lasso">範囲消し（自由）</button></div></details>
 <div class="color-group planner-color-group"></div><label class="size-label">太さ <select id="planner-pen-size" aria-label="線の太さ"></select></label></div>
 <div id="planner-text-controls" class="planner-tool-group body-format-row" data-text-format hidden></div>
 <div class="planner-tool-group"><details id="planner-shapes" class="planner-tool-menu"><summary></summary><div class="planner-tool-options"><button data-mode="rect">四角</button><button data-mode="ellipse">円・楕円</button><button data-mode="line">直線</button><button data-mode="arrow">矢印</button><button id="planner-insert-image">画像</button></div></details><input id="planner-image" type="file" accept="image/*" hidden></div>
 <span id="edit-status" role="status"></span><div class="history-actions planner-history"><button id="planner-undo"></button><button id="planner-redo"></button></div></div>
 <section><div class="scroll" tabindex="0" aria-label="手帳ページ"><div class="page-track"><div class="page-slot neighbor-slot" data-neighbor="-1" aria-hidden="true"><div class="neighbor-paper"><canvas></canvas><div class="neighbor-memos"></div></div><span class="page-boundary" hidden>表示範囲の先頭です</span></div><div class="page-slot current-slot"><div class="spread"><canvas></canvas><div id="ruled"></div></div></div><div class="page-slot neighbor-slot" data-neighbor="1" aria-hidden="true"><div class="neighbor-paper"><canvas></canvas><div class="neighbor-memos"></div></div><span class="page-boundary" hidden>表示範囲の末尾です</span></div></div></div><aside></aside></section>
 <footer><span id="period"></span><span id="planner-version" class="app-version" title="アプリのバージョン"></span><button id="display-toggle" aria-expanded="false" aria-controls="display-panel">表示 ▴</button><div id="display-panel"><label id="memo-size-label">メモ <select id="memo-size" aria-label="メモの割合"><option value="20">20%</option><option value="30">30%</option><option value="40">40%</option><option value="50">50%</option><option value="60">60%</option><option value="70">70%</option></select></label><span class="display-caption">ページ</span><select id="page-flow" aria-label="ページの連続表示" title="縦スクロール・横スクロール・1ページ表示"><option value="vertical">連続・縦 ↓</option><option value="horizontal">連続・横 →</option><option value="single">1ページ</option></select><span class="display-caption">表示サイズ</span><select id="display-mode" aria-label="表示サイズ"><option value="auto">画面いっぱい</option><option value="whole">用紙比率</option><option value="readable">読みやすく</option></select><label>予定文字 <select id="size"><option value="0.8">80%</option><option value="0.9">90%</option><option value="1">100%</option><option value="1.15">115%</option><option value="1.3">130%</option><option value="1.5">150%</option></select></label>
 </div><button id="cloud-sync" title="予定表とメモを同期">同期</button><div class="pack"><button id="minus" aria-label="縮小">−</button><button id="zoom" title="標準に戻す">標準</button><select id="fit" aria-label="表示合わせ" style="width:32px;padding:0"><option value=""> </option><option value="page">標準</option><option value="width">横合わせ</option><option value="height">縦合わせ</option></select><button id="plus" aria-label="拡大">＋</button></div></footer>`
 document.body.append(d)
 const q=s=>d.querySelector(s),c=q('.spread canvas'),agenda=q('aside'),date=q('[type=date]'),status=q('output'),file=q('#ics-file'),titles=q('#ics-titles')
 let pair,name,busy=false,hits=[],spec,activeLayout=null,redrawPaper=null,drawKey=''
 let importKind=null,pickerContext=null;
 const cancelled=q('#include-cancelled'),importActions=q('#import-actions'),importChoices=[...d.querySelectorAll('[data-import]')];
 const previousSource=kind=>kind==='delta'?api.deltaHandle:kind==='base'?api.handle:null;
 function importState(){
  importActions.hidden=!importKind;
  for(const b of importChoices){const selected=b.dataset.import===importKind;b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected))}
  if(!importKind)return;
  const base=importKind==='base',source=previousSource(importKind);
  q('#import-title').textContent=base?'ベース更新：ファイル選択':'差分更新：ファイル選択';
  q('#import-warning').textContent=base?'全予定を置換し、差分履歴をリセットします。':'ICSから対象期間を提案します。実際の出力期間を確認・修正してから置換します（空白日も含む）。';
  q('#again').disabled=!source;
  q('#again-hint').textContent=source?'': '再読込できる参照がこの端末にありません。ファイルを選択してください。';
 }
 function chooseImport(kind){importKind=kind;cancelled.checked=false;importState();if(kind==='delta'&&!api.baseRecord)report('先にベースICSを読み込んでください');else report('')}
 for(const b of importChoices)b.onclick=()=>chooseImport(b.dataset.import);
 q('#import-reset').onclick=()=>chooseImport(null);
 function setOptions(open){opts.hidden=!open;q('#ics').setAttribute('aria-expanded',String(open));if(open){chooseImport(null);sourceInfo()}else{importKind=null;importState()}}
 function importContext(){return importKind?{kind:importKind,includeCancelled:cancelled.checked}:null}
 titles.checked=api.titles
 const spread=q('.spread'),ruled=q('#ruled')
 q('#planner-version').textContent=globalThis.TTWritingTools.version();
 const editor=attachPlannerEditor(d,spread,c,ruled,bridge)
 const toggle=q('#display-toggle'),panel=q('#display-panel');
 const displayOpen=()=>toggle.getAttribute('aria-expanded')==='true';
 const setDisplayOpen=show=>toggle.setAttribute('aria-expanded',String(show));
 toggle.onclick=()=>setDisplayOpen(!displayOpen());
 d.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!toggle.contains(e.target))setDisplayOpen(false)});
 d.addEventListener('keydown',e=>{if(e.key==='Escape'&&displayOpen()){e.preventDefault();setDisplayOpen(false);toggle.focus()}});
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
   if(busy||editor.active()||pageMoving()||d.querySelector('[data-pending],textarea:invalid')||d.contains(document.activeElement)&&document.activeElement?.tagName==='TEXTAREA'){refreshFromCloud();return}
   titles.checked=api.titles;show();cloudStatus()
  },180);
 }
 window.addEventListener('tt-calendar-status',cloudStatus);
 window.addEventListener('tt-calendar-change',refreshFromCloud);
 window.addEventListener('tt-planner-notes',refreshFromCloud);
 function scale(){
  const u=Math.min(spread.clientWidth/(c.width/2||1600),spread.clientHeight/(c.height/2||1120)),v=spread.clientHeight/(c.height/2||1120)
  for(const a of ruled.children){const fmt=a.ttPlannerFormat||{},f=Math.max(7,(fmt.size||20)*u);a.style.fontSize=f+'px';a.style.lineHeight=Math.max(f*1.18,27*v)+'px';a.style.setProperty('--memo-font',f+'px')}
 }
 const scroll=q('.scroll'),section=q('section'),opts=q('#options'),small=matchMedia('(max-width:900px)').matches,track=q('.page-track');
 const previewSlots=[...track.querySelectorAll('.neighbor-slot')];
 let zoom=1,fit='page',pageFlow='vertical',continuous=false,layoutKey='',previewKey='',viewSize=null,pageTimer=0,pageFrame=0,gesture=null,lastTouch=null,suppressClick=0;
 try{const stored=globalThis.TTStorage?.getItem('tt_view_page_flow');if(['vertical','horizontal','single'].includes(stored))pageFlow=stored}catch{}
 const flow=q('#page-flow');flow.value=pageFlow;
 const pageMoving=()=>!!(pageTimer||pageFrame||lastTouch?.moved||gesture);
 const horizontal=()=>pageFlow==='horizontal';
 const stride=()=>horizontal()?scroll.clientWidth:scroll.clientHeight;
 const pageOffset=()=>horizontal()?scroll.scrollLeft:scroll.scrollTop;
 function setPageOffset(value){if(horizontal()){scroll.scrollLeft=value;scroll.scrollTop=0}else{scroll.scrollTop=value;scroll.scrollLeft=0}}
 function cancelPageMove(){clearTimeout(pageTimer);cancelAnimationFrame(pageFrame);pageTimer=pageFrame=0}
 function centerPage(){if(continuous)setPageOffset(stride())}
 function canPageMove(){return !!(continuous&&d.open&&pair&&!busy&&!editor.active()&&valid()&&!d.querySelector('[data-pending]')&&!document.activeElement?.closest?.('#ruled textarea,.planner-text-box'))}
 function shifted(direction){return pair&&plannerShiftPeriod(t,iso(pair[0]),direction,two)}
 function settlePage(forced=0){
  cancelPageMove();if(!continuous)return;
  if(!canPageMove()){centerPage();return}
  const span=stride(),from=pageOffset();if(!span)return;
  let step=forced||plannerSnapStep(from,span),next=step?shifted(step):null;
  if(!next)step=0;
  const to=(1+step)*span;
  const finish=()=>{pageFrame=0;if(step&&canPageMove())go(next);else centerPage()};
  if(Math.abs(from-to)<1){finish();return}
  const start=performance.now(),duration=170;
  function tick(now){
   if(!d.open||!continuous){pageFrame=0;return}
   const p=Math.min(1,(now-start)/duration);setPageOffset(from+(to-from)*(1-Math.pow(1-p,3)));
   if(p<1)pageFrame=requestAnimationFrame(tick);else finish();
  }
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){setPageOffset(to);finish()}else pageFrame=requestAnimationFrame(tick);
 }
 function movePage(delta,wheel=false){
  if(!canPageMove())return false;
  cancelPageMove();const span=stride(),step=Math.sign(delta);
  // A physical mouse wheel notch should be sufficient to reach the next page;
  // trackpad and touch motion retain their proportional movement.
  if(wheel&&Math.abs(delta)>=45)delta=step*Math.max(Math.abs(delta),span*.25);
  setPageOffset(Math.max(0,Math.min(2*span,pageOffset()+delta)));
  return true
 }
 const previewImages=new Map(),pendingImages=new Set(),previewScratch=document.createElement('canvas');
 let previewFrame=0;
 function clearPreviews(){
  cancelAnimationFrame(previewFrame);previewFrame=0;previewKey='';
  for(const slot of previewSlots){const cv=slot.querySelector('canvas');cv.width=cv.height=1;slot.querySelector('.neighbor-memos').replaceChildren()}
  previewScratch.width=previewScratch.height=1;
 }
 function previewImage(asset){
  if(!asset?.id||!bridge.image||previewImages.has(asset.id)||pendingImages.has(asset.id)||pendingImages.size>=8)return;
  pendingImages.add(asset.id);Promise.resolve().then(()=>bridge.image(asset)).then(img=>{
   previewImages.set(asset.id,img);if(previewImages.size>20)previewImages.delete(previewImages.keys().next().value);
   if(d.open&&continuous&&!previewFrame)previewFrame=requestAnimationFrame(()=>{previewFrame=0;if(continuous&&viewSize)renderPreviews(viewSize)});
  }).catch(()=>{}).finally(()=>pendingImages.delete(asset.id));
 }
 function renderPreviews(size){
  const W=globalThis.TTWritingTools,C=globalThis.SumiCanvas;
  for(const slot of previewSlots){
   const day=shifted(Number(slot.dataset.neighbor)),paper=slot.querySelector('.neighbor-paper'),boundary=slot.querySelector('.page-boundary'),cv=paper.querySelector('canvas'),fields=paper.querySelector('.neighbor-memos');
   paper.hidden=!day;boundary.hidden=!!day;fields.replaceChildren();if(!day){cv.width=cv.height=1;continue}
   paper.style.width=size.width+'px';paper.style.height=size.height+'px';
   try{
    const desc=describe(day),ctx=previewScratch.getContext('2d'),factors=plannerTextFactors(size.width,size.height,c.width,c.height);
    withPlannerText(ctx,factors,()=>{
     drawScene(previewScratch,desc,(day,m,layout)=>{
      const {monday,j}=dayBinding(day),data=bridge.diary?.(monday,j,layout);if(!data?.text)return;
      const a=document.createElement('div');a.className='preview-diary';a.textContent=data.text;positionMemo(a,m);
      const f=data.format||{},u=Math.min(size.width/(c.width/2),size.height/(c.height/2)),sz=Math.max(7,(f.size||20)*u);
      W.applyTextStyle(a,f);a.style.fontSize=sz+'px';a.style.lineHeight=Math.max(sz*1.18,27*size.height/(c.height/2))+'px';fields.append(a);
     });
     try{paint(ctx,desc.v,api.events(desc.v))}catch{}
     const p=bridge.find(desc.name)?.[1],g=p?.background;
     if(p&&g?.w>0&&g?.h>0&&C){
      ctx.save();ctx.setTransform(previewScratch.width/g.w,0,0,previewScratch.height/g.h,-g.x*previewScratch.width/g.w,-g.y*previewScratch.height/g.h);
      const entries=C.layerEntries(p).filter(x=>x.kind!=='texts'||!x.item.id.startsWith('tt-day-'));
      C.drawLayerEntries(ctx,entries,bridge.drawStroke,previewImages);const body=C.bodyText(p);if(body)C.drawTexts(ctx,{texts:[body]});ctx.restore();
      // Bounded image prefetch; full-resolution objects load when the page becomes active.
      for(const o of (p.objects||[]).slice(0,8))previewImage(o.asset);
     }
    });
    const ratio=Math.min(1,Math.max(.5,size.width/previewScratch.width,size.height/previewScratch.height));
    cv.width=Math.max(1,Math.round(previewScratch.width*ratio));cv.height=Math.max(1,Math.round(previewScratch.height*ratio));cv.getContext('2d').drawImage(previewScratch,0,0,cv.width,cv.height);
   }catch(e){console.warn('手帳の前後ページを準備できません',e.message);cv.width=cv.height=1;fields.textContent='ページを移動して表示'}
  }
  previewScratch.width=previewScratch.height=1;
 }
 const viewWidth=q('#display-mode');if(!['auto','whole','readable'].includes(displayMode))displayMode='auto';viewWidth.value=displayMode;
 function dimensions(){
  return plannerDisplaySize({width:scroll.offsetWidth,height:scroll.offsetHeight,ratio:c.width/c.height,displayMode,fit,zoom,readableWidth:axis==='h'&&['M1','W8','W1'].includes(t)?1120:axis==='h'&&t==='T1'?850:750});
 }
 viewWidth.onchange=()=>{displayMode=viewWidth.value;try{globalThis.TTStorage?.setItem('tt_view_size',displayMode)}catch{}change('page')};
 flow.onchange=()=>{
  if(busy||editor.active()||!valid()){flow.value=pageFlow;return}
  cancelPageMove();pageFlow=flow.value;try{globalThis.TTStorage?.setItem('tt_view_page_flow',pageFlow)}catch{}
  resize(true)
 };
 function resize(recenter=false){
  if(!c.width||!scroll.offsetWidth||!scroll.offsetHeight)return;
  const size=dimensions();viewSize=size;
  spread.style.width=size.width+'px';spread.style.height=size.height+'px';
  const enabled=!!(pair&&redrawPaper&&pageFlow!=='single'&&fit==='page'&&Math.abs(zoom-1)<1e-5&&size.width<=scroll.offsetWidth&&size.height<=scroll.offsetHeight);
  const nextLayout=enabled?pageFlow+':'+scroll.offsetWidth+':'+scroll.offsetHeight:'single',changed=layoutKey!==nextLayout;
  continuous=enabled;layoutKey=nextLayout;scroll.classList.toggle('continuous',enabled);scroll.classList.toggle('horizontal',enabled&&horizontal());
  track.style.setProperty('--page-slot-w',scroll.offsetWidth+'px');track.style.setProperty('--page-slot-h',scroll.offsetHeight+'px');
  scroll.style.overflow=enabled||displayMode==='auto'&&fit==='page'&&zoom<=1?'hidden':'auto';
  flow.title=enabled?'スクロールすると前後の期間に吸い付きます':pageFlow==='single'?'1ページ表示':'標準表示に戻すと連続スクロールを再開します';
  q('#zoom').textContent=zoom!==1?Math.round(zoom*100)+'%':fit==='width'?'横合わせ':fit==='height'?'縦合わせ':displayMode==='readable'?'読みやすく':displayMode==='auto'?'画面いっぱい':'用紙比率';
  scale();
  const factors=plannerTextFactors(size.width,size.height,c.width,c.height),key=factors.x.toFixed(5)+':'+factors.y.toFixed(5);
  if(redrawPaper&&drawKey!==key){drawKey=key;redrawPaper(factors);editor.render()}
  if(enabled){
   const pk=name+'|'+size.width+'|'+size.height+'|'+pageFlow;
   if(previewKey!==pk){previewKey=pk;renderPreviews(size)}
   if(changed||recenter){cancelPageMove();centerPage()}
  }else if(changed){cancelPageMove();clearPreviews();scroll.scrollLeft=scroll.scrollTop=0}
 }
 const observer=new ResizeObserver(()=>resize());observer.observe(scroll);
 function keepAnchor(anchor,x,y){
  if(continuous){centerPage();return}
  const box=spread.getBoundingClientRect();
  scroll.scrollLeft+=box.left+anchor.x*box.width-x;
  scroll.scrollTop+=box.top+anchor.y*box.height-y;
 }
 function change(mode,factor=1,x,y,anchor=null){
  if(editor.active()||busy)return;
  if(continuous){cancelPageMove();centerPage()}
  const r=scroll.getBoundingClientRect();x??=r.left+r.width/2;y??=r.top+r.height/2;
  anchor??=plannerAnchor(spread.getBoundingClientRect(),x,y);
  if(mode==='custom')zoom=plannerZoom(zoom,factor);else{fit=mode;zoom=1}
  resize();keepAnchor(anchor,x,y)
 }
 q('#minus').onclick=()=>change('custom',.8)
 q('#plus').onclick=()=>change('custom',1.25)
 q('#zoom').onclick=()=>change('page')
 q('#fit').onchange=e=>{if(e.target.value)change(e.target.value);e.target.value=''}
 scroll.addEventListener('wheel',e=>{
  if(e.ctrlKey||e.metaKey){e.preventDefault();e.stopPropagation();change('custom',Math.exp(-Math.max(-160,Math.min(160,e.deltaY))*(e.deltaMode===1?.035:.006)),e.clientX,e.clientY);return}
  if(!continuous||e.target.closest('textarea')&&document.activeElement===e.target)return;
  const delta=(horizontal()&&Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY||e.deltaX)*(e.deltaMode===1?24:e.deltaMode===2?stride():1);
  if(!delta)return;
  e.preventDefault();if(movePage(delta,true))pageTimer=setTimeout(()=>{pageTimer=0;settlePage()},110)
 },{passive:false});
 scroll.addEventListener('keydown',e=>{
  if(!continuous||e.target.closest('textarea,input,button,select,[contenteditable]'))return;
  const dir=['PageDown','ArrowDown','ArrowRight'].includes(e.key)?1:['PageUp','ArrowUp','ArrowLeft'].includes(e.key)?-1:0;
  if(dir&&canPageMove()){e.preventDefault();settlePage(dir)}
 });
 // Touch gestures are handled on the viewport rather than browser-page zoom.
 const touchPair=ts=>({x:(ts[0].clientX+ts[1].clientX)/2,y:(ts[0].clientY+ts[1].clientY)/2,distance:Math.max(1,Math.hypot(ts[0].clientX-ts[1].clientX,ts[0].clientY-ts[1].clientY))});
 function startPinch(e){if(editor.active()||busy)return;if(continuous){cancelPageMove();centerPage()}const p=touchPair(e.touches);gesture={...p,anchor:plannerAnchor(spread.getBoundingClientRect(),p.x,p.y),startZoom:zoom};lastTouch=null;suppressClick=Date.now()+500;if(e.cancelable)e.preventDefault()}
 scroll.addEventListener('touchstart',e=>{
  if(e.touches.length>=2){startPinch(e);return}
  if(e.touches.length===1&&(!e.target.closest('textarea,input,[contenteditable]')||spread.dataset.inputMode==='browse'&&e.target.closest('#ruled textarea')&&document.activeElement!==e.target)){
   if(continuous)cancelPageMove();lastTouch={x:e.touches[0].clientX,y:e.touches[0].clientY,moved:false}
  }
 },{passive:false});
 scroll.addEventListener('touchmove',e=>{
  if(e.touches.length>=2){if(!gesture)startPinch(e);if(!gesture)return;if(e.cancelable)e.preventDefault();const p=touchPair(e.touches);zoom=plannerZoom(gesture.startZoom,p.distance/gesture.distance);resize();keepAnchor(gesture.anchor,p.x,p.y);suppressClick=Date.now()+500;return}
  if(gesture){if(e.cancelable)e.preventDefault();return}
  if(lastTouch&&e.touches.length===1&&!editor.active()){
   const p=e.touches[0],dx=lastTouch.x-p.clientX,dy=lastTouch.y-p.clientY;
   if(lastTouch.moved||Math.hypot(dx,dy)>6){if(e.cancelable)e.preventDefault();if(continuous)movePage(horizontal()?dx:dy);else{scroll.scrollLeft+=dx;scroll.scrollTop+=dy}lastTouch={x:p.clientX,y:p.clientY,moved:true};suppressClick=Date.now()+500}
  }
 },{passive:false});
 const finishTouch=e=>{
  const moved=lastTouch?.moved,wasPinch=!!gesture;if(wasPinch||moved){suppressClick=Date.now()+400;if(e.cancelable)e.preventDefault()}
  if(e.touches.length<2)gesture=null;lastTouch=null;
  if(continuous&&!wasPinch){if(moved)settlePage();else if(Math.abs(pageOffset()-stride())>1)settlePage()}
 };
 scroll.addEventListener('touchend',finishTouch,{passive:false});scroll.addEventListener('touchcancel',finishTouch,{passive:false});
 scroll.addEventListener('click',e=>{if(Date.now()<suppressClick&&e.pointerType!=='mouse'){e.preventDefault();e.stopImmediatePropagation()}},true);
 function listState(hide){
  section.classList.toggle('solo',hide)
  q('#list').classList.toggle('active',!hide)
  q('#list').setAttribute('aria-pressed',String(!hide))
  resize()
 }
 listState(small)
 q('#list').onclick=()=>listState(!section.classList.contains('solo'))
 q('#ics').onclick=()=>setOptions(opts.hidden);
 d.addEventListener('pointerdown',e=>{if(!busy&&!opts.hidden&&!opts.contains(e.target)&&!e.target.closest('#ics'))setOptions(false)})
 const font=q('#size')
 font.value=String(eventScale())
 function agendaSize(){d.style.setProperty('--agenda-size',14*Number(font.value)+'px')}
 agendaSize()
 font.onchange=()=>{
  if(!valid()||editor.active()){font.value=String(eventScale());return}
  setEventScale(Number(font.value));agendaSize();show();api.render(true)
 }
 function valid(){if(d.dataset.editPending||d.querySelector('[data-pending]'))return false;const bad=d.querySelector('textarea:invalid');if(bad){bad.focus();bad.reportValidity();return false}return true}
 d.addEventListener('click',e=>{if(!e.target.closest('textarea,[data-text-action],[data-text-format]')&&(!valid()||editor.active()||busy)){e.preventDefault();e.stopImmediatePropagation()}},true)
 const report=s=>status.textContent=s
 function sourceInfo(){
  const base=api.baseRecord,delta=api.deltaRecord;
  const detail=r=>(r.fileName||'旧版より引継ぎ（ファイル名不明）')+' ／ 更新 '+r.stamp+' ／ 取消 '+(r.includeCancelled?'含む':'除外');
  q('#base-info').textContent=base?detail(base):'未読込';
  q('#correct-delta').hidden=!delta;
  q('#delta-info').textContent=delta?detail(delta)+' ／ '+iso(new Date(delta.coverage.from+32400000))+' ～ '+iso(new Date(delta.coverage.to+32400000-86400000))+(delta.historyCount?' ／ 以前の差分も保持':''):'適用中の差分なし';
  q('#ics').title=[base?'ベース: '+detail(base):'ベース未読込',delta?'差分: '+detail(delta):'差分なし'].join('\n');
 }

 const viewMode=q('#view-mode'),memoMode=q('#memoMode'),weekMode=q('#weekMode'),axisMode=q('#axisMode'),twoWeek=q('#twoWeek'),memoSize=q('#memo-size');
 const viewMenus=[viewMode,weekMode,axisMode].map(select=>globalThis.TTWritingTools.dropdownSelect(select,{canUse:()=>valid()&&!editor.active()&&!busy}));
 d.addEventListener('pointerdown',e=>{for(const menu of viewMenus)if(!menu.root.contains(e.target))menu.close()});
 function reflectSettings(){
  const back=q('#return-period');back.hidden=!originView||t!=='D1';
  if(originView){const label=originView.t[0]==='M'?'月間':originView.t[0]==='W'?'週間':'3日';back.textContent='↩ '+label;back.setAttribute('aria-label',label+'表示へ戻る')}
  memoMode.textContent=noMemo?'メモ OFF':'メモ ON';memoMode.classList.toggle('active',!noMemo);memoMode.setAttribute('aria-pressed',String(!noMemo));
  twoWeek.hidden=t!=='W8'||!noMemo;twoWeek.textContent=two?'2週 ON':'2週 OFF';twoWeek.classList.toggle('active',two);twoWeek.setAttribute('aria-pressed',String(two));
  q('#memo-size-label').hidden=noMemo;memoSize.value=String(memoPercent);memoSize.title=axis==='v'?'メモの幅の割合':'メモの高さの割合';q('#memo-size-label').firstChild.textContent=axis==='v'?'メモ幅 ':'メモ高 ';
  weekMode.hidden=!['W8','W1'].includes(t);axisMode.value=axis;weekMode.value=weekdays?'5':'7';
 }
 function applySettings(fn){
  if(valid()&&!editor.active()&&!busy){fn();previousMonth=false;saveViewSettings();show()}else{reflectSettings();viewMenus.forEach(menu=>menu.refresh())}
 }
 memoMode.onclick=()=>applySettings(()=>{noMemo=!noMemo;if(!noMemo)two=false;oldWeek=false;legacyOther=false});
 twoWeek.onclick=()=>applySettings(()=>{two=!two;oldWeek=false;legacyOther=false});
 memoSize.onchange=()=>applySettings(()=>{memoPercent=Number(memoSize.value);oldWeek=false;legacyOther=false});
 weekMode.onchange=()=>applySettings(()=>{weekdays=weekMode.value==='5';try{globalThis.TTStorage?.setItem('tt_view_days',weekMode.value)}catch{}});
 axisMode.onchange=()=>applySettings(()=>{axis=axisMode.value;oldWeek=false;legacyOther=false});
 q('#correct-delta').onclick=async()=>{if(busy)return;busy=true;try{if(await api.correctDelta(report)){busy=false;show();report('差分の適用期間を変更しました')}}finally{busy=false}};
 function describe(pageRaw,preferLegacy=oldWeek){
  return describePage(pageRaw,{t,weekdays,two,noMemo,axis,memoPercent,legacyOther,previousMonth,preferLegacy,saved,bridge});
 }
 // Shared drawing for the full editable page and lightweight read-only neighboring previews.
 function drawScene(target,p,field){
  const {t,pair,work,legacy,useAxis,extra,noMemo,v}=p;let layout=null;
  if(useAxis){
   layout=drawAxis(target,v);
   if(field&&!noMemo)for(const b of layout.boxes)if(b.memo)field(new Date(v.first+32400000+b.j*86400000),b.memo,'modern');
  }else draw(target,t,pair,false,{work,noMemo:noMemo||t==='D1',legacy});
  if(extra){
   const copy=document.createElement('canvas');copy.width=target.width;copy.height=target.height;copy.getContext('2d').drawImage(target,0,0);
   target.width=3200;const ctx=target.getContext('2d');ctx.drawImage(copy,0,0);copy.width=1;copy.height=1;ctx.scale(2,2);
   ctx.fillStyle='#fffefa';ctx.fillRect(800,0,800,1120);ctx.fillStyle='#e6ecef';ctx.fillRect(795,0,10,1120);
   ctx.fillStyle='#203a54';ctx.font='700 30px sans-serif';ctx.fillText('日別メモ',840,87);
   const n=t==='W1'?(work?5:7):t==='T1'?3:1,first=t==='M1'?new Date(p.raw+'T00:00:00Z'):pair[0];
   for(let i=0;i<n;i++){
    const day=new Date(+first+i*86400000),j=(day.getUTCDay()+6)%7,top=n===7?(i<5?140+i*152:900+(i-5)*90):140+i*940/n;
    ctx.fillStyle='#a2b7c4';ctx.fillRect(828,top,747,1);
    ctx.fillStyle='#213a55';ctx.font='18px sans-serif';ctx.fillText((day.getUTCMonth()+1)+'/'+day.getUTCDate()+' '+ '月火水木金土日'[j],830,top+25);
    const lines=j<5?4:2;ctx.fillStyle='#d3dee5';for(let l=1;l<=lines;l++)ctx.fillRect(910,top+32*l,650,1);
    field?.(day,{x:910,w:650,y:top,h:lines*32});
   }
  }
  if(field&&!useAxis&&t==='W8'&&!noMemo)for(let j=0;j<(work?5:7);j++){
   const m=legacy?{x:910,w:650,y:work?140+j*188:j<5?140+j*152:900+(j-5)*90,h:j<5?128:64}:weeklyLayout(work,false).memo(j);
   field(new Date(+pair[0]+j*86400000),m,legacy?'legacy':'modern');
  }
  const ctx=target.getContext('2d');ctx.save();ctx.setTransform(2,0,0,2,0,0);drawMiniCalendar(ctx,v,target.width/2);ctx.restore();
  return layout;
 }
 function dayBinding(day){const j=(day.getUTCDay()+6)%7;return {monday:iso(new Date(+day-j*86400000)),j}}
 function positionMemo(a,m){a.style.cssText='position:absolute;left:'+m.x/16+'%;width:'+m.w/16+'%;top:'+m.y/11.2+'%;height:'+m.h/11.2+'%'}
 function show(){
  cancelPageMove();
  const page=describe(raw),{work,useAxis,extra,suffix}=page;
  reflectSettings();date.value=raw=page.raw;pair=page.pair;name=page.name;oldWeek=page.legacy;oldOriginal=page.oldOriginal;
  const weekMonday=iso(range('W8',raw,1)[0][0]),hasOld=saved.has('W9-'+weekMonday+'.png')||saved.has('W8-'+weekMonday+'.png')||!!bridge.find('W9-'+weekMonday+'.png')||!!bridge.find('W8-'+weekMonday+'.png')
  const legacy=q('#legacy-week');legacy.hidden=t!=='W8'||!hasOld;legacy.disabled=legacy.hidden;
  if(![...viewMode.options].some(o=>o.value===t)&&!oldWeek){const extra=document.createElement('option');extra.value=t;extra.textContent='保存済み用紙';extra.dataset.oldFormat='true';viewMode.append(extra)}
  for(const extra of viewMode.querySelectorAll('[data-old-format]'))if(extra.value!==t)extra.remove();
  viewMode.value=t==='W8'&&oldWeek?'legacy':t;viewMenus.forEach(menu=>menu.refresh());
  c.style.cursor=['M1','W8'].includes(t)?'pointer':'default';
  q('#period').textContent=page.v.fullMonth?iso(new Date(page.v.monthFirst+32400000)).slice(0,7):iso(pair[0])+' 〜 '+iso(pair[1]);
  redrawPaper=null;drawKey='';previewKey='';ruled.replaceChildren();spread.classList.toggle('portrait',!useAxis&&!/^W[4568]$/.test(t));activeLayout=null;
  function memoField(day,m,layout){
   const a=document.createElement('textarea'),{monday,j}=dayBinding(day);
   a.setAttribute('aria-label',iso(day)+' 日別メモ');a.lang='ja';a.inputMode='text';a.autocapitalize='off';a.spellcheck=false;
   positionMemo(a,m);a.addEventListener('keydown',e=>e.stopPropagation());ruled.append(a);bind(a,monday,j,layout);
  }
  activeLayout=drawScene(c,page,memoField);
  const template=document.createElement('canvas');template.width=c.width;template.height=c.height;template.getContext('2d').drawImage(c,0,0)
  spec={name,width:c.width,height:c.height,title:'手帳 '+iso(pair[0])+' '+({'W8':'週','W1':'週間時間割','M1':'月','T1':'3日','D1':'1日'}[t]||t)+(suffix?' '+suffix:''),blob:()=>new Promise((resolve,reject)=>template.toBlob(b=>b?resolve(b):reject(Error('用紙画像を作成できません')),'image/png'))}
  editor.update(spec)
  agenda.replaceChildren()
  importState();sourceInfo();q('#clear').hidden=!api.info
  if(!busy)report([api.info||'ICS未読込',api.cloudStatus].filter(Boolean).join(' ／ '))
  try{
   const v=page.v,items=api.events(v).filter(e=>!v.work||e.j%7<5)
   redrawPaper=factors=>withPlannerText(c.getContext('2d'),factors,()=>{activeLayout=drawScene(c,page);hits=[];paint(c.getContext('2d'),v,items,hits)});
   if(!items.length)agenda.append('この期間に表示する予定はありません')
   const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(Math.floor(m%60)).padStart(2,'0')
   let last=-1
   for(const e of items){
    const day=iso(new Date(v.first+32400000+e.j*86400000))
    if(last!==e.j){const h=document.createElement('h4');h.textContent=day;agenda.append(h);last=e.j}
    const b=document.createElement('button');b.textContent=(e.all?'終日':hm(e.a)+'–'+hm(e.b))+' '+e.title
    b.onclick=()=>inspectEvent(v,e);agenda.append(b)
   }
  }catch(err){agenda.textContent=err.message;redrawPaper=factors=>withPlannerText(c.getContext('2d'),factors,()=>{activeLayout=drawScene(c,page);hits=[]})}
  resize(true)
 }
 async function sourceFile(ref){
  if(ref?.kind==='drive')return readDriveICS(ref.id);
  if(!ref?.getFile)throw Error('前回のファイルにアクセスできません。再選択してください');
  if(ref.queryPermission&&ref.requestPermission&&await ref.queryPermission({mode:'read'})!=='granted'){
   if(await ref.requestPermission({mode:'read'})!=='granted')throw Error('ファイルの読取許可が必要です');
  }
  return ref.getFile()
 }
 async function load(h,f,context=importContext()){
  if(busy||!valid()||!context){if(!context){setOptions(true);report('先に「ベース更新」または「差分更新」を選択してください')}return}
  opts.hidden=false;q('#ics').setAttribute('aria-expanded','true');busy=true;
  try{
   const {kind,includeCancelled}=context;
   if(kind==='delta'&&!api.baseRecord){report('先にベースICSを読み込んでください');return}
   const input=f||await sourceFile(h);
   if(!input)return;
   const ref=h|| (input.ttDriveId?{kind:'drive',id:input.ttDriveId}:null);
   if(await api.loadFile(input,ref,report,kind,{includeCancelled})){busy=false;if(valid())show();chooseImport(null);report('更新しました ／ '+api.info)}
  }catch(e){report(e.message||'ファイルを再選択してください')}
  finally{busy=false;importState()}
 }
 q('#pick').onclick=async()=>{
  const context=importContext();if(!context)return;
  if(!window.showOpenFilePicker){pickerContext=context;file.click();return}
  try{const [h]=await window.showOpenFilePicker({id:context.kind==='delta'?'ttcalendar-delta':'ttcalendar-base',types:[{description:'予定表',accept:{'text/calendar':['.ics']}}]});await load(h,null,context)}
  catch(e){if(e.name!=='AbortError'){pickerContext=context;file.click()}}
 }
 file.onchange=()=>{const f=file.files[0],context=pickerContext;pickerContext=null;file.value='';if(f&&context)load(null,f,context)}
 q('#drive-ics').onclick=async()=>{
  const context=importContext();if(busy||!valid()||!context)return;busy=true;opts.hidden=false;report('Googleの読み取り認証を待っています…')
  try{const f=await chooseDriveICS();busy=false;if(f)await load(null,f,context);else report(api.info||'ICS未読込')}
  catch(e){report(e.message);busy=false}
 }
 q('#again').onclick=()=>{const context=importContext(),ref=previousSource(context?.kind);if(context&&ref)load(ref,null,context)};
 q('#clear').onclick=async()=>{if(!busy){await api.forget();titles.checked=api.titles;chooseImport(null);show()}}
 d.ondragover=e=>{e.preventDefault();e.stopPropagation()}
 d.ondrop=e=>{e.preventDefault();e.stopPropagation();if(e.dataTransfer.files.length){if(!importContext()){setOptions(true);report('更新方式を選び、もう一度ファイルをドロップしてください')}else load(null,e.dataTransfer.files[0])}}
 c.onclick=e=>{
  if(e.pointerType==='pen'||editor.active())return
  const box=c.getBoundingClientRect();
  const x=(e.clientX-box.left)/box.width*c.width/2,y=(e.clientY-box.top)/box.height*c.height/2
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
  if(!Number.isInteger(j)||j<0)return;
  const v=period({asset:{name}}),day=iso(new Date(v.first+32400000+j*86400000));
  if(t==='D1')return;
  {
   originView={t,raw,noMemo,weekdays,axis,memoPercent,two,legacyOther,previousMonth,oldWeek,oldOriginal};
   t='D1';legacyOther=false;previousMonth=false;oldWeek=false;loadViewSettings(t)
  }
  go(day)
 }
 titles.onchange=()=>{api.titles=titles.checked;show()}
 viewMode.onchange=()=>{
  if(!valid()||editor.active()||busy){viewMode.value=t==='W8'&&oldWeek?'legacy':t;return}
  originView=null;const next=viewMode.value;oldWeek=next==='legacy';
  t=oldWeek?'W8':next;legacyOther=false;previousMonth=false;loadViewSettings(t);
  if(oldWeek){axis='v';weekdays=false;noMemo=false;two=false;memoPercent=40}
  show()
 }
 q('#return-period').onclick=()=>{
  if(!originView||!valid()||editor.active()||busy)return;
  ({t,raw,noMemo,weekdays,axis,memoPercent,two,legacyOther,previousMonth,oldWeek,oldOriginal}=originView);originView=null;show()
 }
 function go(s){if(s>='1001-01-01'&&s<='9998-12-31')raw=s;show()}
 date.onchange=()=>{if(valid()&&!editor.active()&&!busy)go(date.value);else date.value=raw}
 q('#today').onclick=()=>go(today())
 for(const n of [-1,1])q(n<0?'#prev':'#next').onclick=()=>{
  const next=shifted(n);if(next)go(next)
 }
 q('#write').onclick=async()=>{if(!busy){busy=true;try{await bridge.ensure(spec);d.close();api.reveal();await write(t,raw,name)}catch(e){setOptions(true);report(e.message)}finally{busy=false}}}
 d.oncancel=e=>{if(!opts.hidden&&!busy){setOptions(false);e.preventDefault()}else if(busy||!valid()||editor.active())e.preventDefault()}
 q('#close').onclick=()=>{if(!busy)d.close()}
 d.onclose=()=>{cancelPageMove();clearPreviews();previewImages.clear();observer.disconnect();clearTimeout(refreshTimer);window.removeEventListener('tt-calendar-status',cloudStatus);window.removeEventListener('tt-calendar-change',refreshFromCloud);window.removeEventListener('tt-planner-notes',refreshFromCloud);d.remove()}
 d.showModal();show();cloudStatus();void api.syncCalendar?.(true)
 if(['prev','today','next'].includes(action))q('#'+action).click()
 // The requested view was selected before the first render.
}

 function viewSettings(kind){
  let noMemo,axis,memoPercent,two;
  const def=kind==='M1'?{noMemo:true,axis:'h',memoPercent:40,two:false}:{noMemo:false,axis:'v',memoPercent:40,two:false};
  let stored={};try{stored=JSON.parse(globalThis.TTStorage?.getItem('tt_view_mode_'+kind)||'{}')||{}}catch{}
  noMemo=typeof stored.noMemo==='boolean'?stored.noMemo:def.noMemo;axis=stored.axis==='h'||stored.axis==='v'?stored.axis:def.axis;
  memoPercent=[20,30,40,50,60,70].includes(stored.memoPercent)?stored.memoPercent:def.memoPercent;two=!!stored.two&&noMemo&&kind==='W8';
  return {noMemo,axis,memoPercent,two};
 }
 function describePage(pageRaw,{t,weekdays,two,noMemo,axis,memoPercent,legacyOther,previousMonth,preferLegacy,saved,bridge}){
  const work=weekdays&&['W8','W1'].includes(t),periodPair=range(t,pageRaw,1)[0],first=iso(periodPair[0]);
  const existing=key=>saved.has(key)||!!bridge.find(key);
  const oldSaved=preferLegacy&&(existing('W9-'+first+'.png')||existing('W8-'+first+'.png')),legacy=!!preferLegacy&&t==='W8'&&oldSaved;
  const oldOriginal=legacy&&!existing('W9-'+first+'.png')&&existing('W8-'+first+'.png');
  if(work){periodPair[1]=new Date(+periodPair[0]+(two?11:4)*86400000);if(pageRaw>iso(periodPair[1]))pageRaw=first}else if(two&&t==='W8')periodPair[1]=new Date(+periodPair[0]+13*86400000);
  const fullMonth=t==='M1'&&!legacyOther&&!previousMonth,customMemo=!noMemo&&memoPercent!==40&&!legacy, useAxis=!legacy&&(axis==='h'||t!=='W8'&&!legacyOther||two||customMemo),extra=!useAxis&&!noMemo&&['W1','T1','D1','M1'].includes(t);
  const suffix=(useAxis?[work?'work':'',noMemo?'nomemo':'spread','axis-'+axis,fullMonth?'fullmonth':'',two?'two':'',customMemo?'memo'+memoPercent:'']:[work?'work':'',noMemo&&['W8','D1'].includes(t)?'nomemo':'',extra?'spread':'',extra&&t==='M1'?pageRaw:'']).filter(Boolean).join('-');
  const base=(t==='W8'?(legacy?(oldOriginal?'W8':'W9'):'W7'):t)+'-'+first;
  const pageName=base+(suffix?'-'+suffix:'')+'.png';
  const v=period({asset:{name:pageName}});if(useAxis)v.axis=axis;v.noMemo=noMemo||!useAxis&&t==='D1';v.work=work;if(work&&!two)v.days=5;
  return {t,pair:periodPair,raw:pageRaw,name:pageName,work,legacy,oldOriginal,useAxis,extra,suffix,noMemo,v};
 }

// Render from the already loaded local calendar. Never persist preview pixels.
export function previewPlanner(t,canvas,api){
 let weekdays=false;try{weekdays=globalThis.TTStorage?.getItem('tt_view_days')==='5'}catch{}
 const page=describePage(today(),{t,weekdays,...viewSettings(t)}),{v,work,useAxis,pair,noMemo}=page;
 const tmp=document.createElement('canvas');
 try{
  if(useAxis)drawAxis(tmp,v);else draw(tmp,t,pair,false,{work,noMemo});
  const events=(api?.events(v)||[]).filter(e=>!work||e.j%7<5);
  paint(tmp.getContext('2d'),v,events,[]);
  canvas.width=720;canvas.height=480;
  const ctx=canvas.getContext('2d'),scale=Math.min(720/tmp.width,480/tmp.height);
  ctx.fillStyle='#fffefa';ctx.fillRect(0,0,720,480);
  ctx.drawImage(tmp,(720-tmp.width*scale)/2,(480-tmp.height*scale)/2,tmp.width*scale,tmp.height*scale);
  return api?.info?events.length:-1;
 }finally{tmp.width=tmp.height=1}
}
