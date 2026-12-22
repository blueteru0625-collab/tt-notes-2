/* Shared controls and preferences for ordinary notes and the live planner. */
globalThis.TTWritingTools=(()=>{
 const widths=[1,2,3,4,6,8,9,12],widthNames=['1 極細','2','3','4 標準','6','8','9','12 極太'];
 const labels={pen:'ペン',pencil:'鉛筆',marker:'蛍光ペン',eraser:'消しゴム',erase:'消しゴム',range:'範囲消し（四角）',lasso:'範囲消し（自由）',rect:'四角',ellipse:'円・楕円',line:'直線',arrow:'矢印'};
 const defaults={pen:['#171717','#3875bd','#d65b55'],pencil:['#454545','#925b45','#547890'],marker:['#fff000','#ff9f1c','#82f52a']};
 const sizes={pen:4,pencil:3,marker:6};let state;
 const modePaths={browse:'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',pen:'M4 20l1-5L16 4l4 4L9 19l-5 1ZM13 7l4 4M5 15l4 4',text:'M5 19l7-14 7 14M8 14h8'};
 function palette(){
  if(state)return state;
  let saved={};try{saved=JSON.parse(globalThis.TTStorage?.getItem('tt_notes_palettes')||'{}')}catch{}
  const colors={},slots={};for(const kind of Object.keys(defaults)){colors[kind]=defaults[kind].map((v,i)=>/^#[0-9a-f]{6}$/i.test(saved.colors?.[kind]?.[i])?saved.colors[kind][i]:v);slots[kind]=[0,1,2].includes(saved.slots?.[kind])?saved.slots[kind]:0}
  return state={colors,slots};
 }
 function activeColor(kind){const p=palette();return p.colors[kind][p.slots[kind]]}
 function savePalette(){try{globalThis.TTStorage?.setItem('tt_notes_palettes',JSON.stringify(palette()));return true}catch{return false}}
 function renderPalette(group,kind,onChange=()=>{},onError=()=>{}){
  const p=palette();group.replaceChildren();group.setAttribute('aria-label','道具別の3色パレット');
  const changed=()=>{if(!savePalette())onError();onChange(activeColor(kind));globalThis.dispatchEvent?.(new CustomEvent('tt-writing-palette',{detail:{kind}}));renderPalette(group,kind,onChange,onError)};
  for(const [i,v] of p.colors[kind].entries()){
   const b=document.createElement('button');b.type='button';b.className='color-chip'+(i===p.slots[kind]?' active':'');b.dataset.color=v;b.style.setProperty('--swatch',v);b.setAttribute('aria-label','色 '+(i+1));b.title='色 '+(i+1);b.setAttribute('aria-pressed',String(i===p.slots[kind]));b.onclick=()=>{p.slots[kind]=i;changed()};group.append(b)
  }
  const picker=globalThis.TTColors.create({value:activeColor(kind),label:'変更',marker:kind==='marker',onChange:value=>{p.colors[kind][p.slots[kind]]=value;changed()}});
  picker.setAttribute('aria-label','ペンの色を変更');picker.title='ペンの色を変更';group.append(picker)
 }
 function fillWidths(select,value=4){select.replaceChildren(...widths.map((v,i)=>{const o=document.createElement('option');o.value=v;o.textContent=widthNames[i];return o}));select.value=String(value)}
 function modeButton(mode,onClick){const b=document.createElement('button'),label={browse:'閲覧',pen:'ペン入力',text:'文字入力'}[mode];b.type='button';b.setAttribute('aria-label',label);b.setAttribute('aria-pressed','false');b.innerHTML='<svg class="toolbar-icon input-mode-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+modePaths[mode]+'"/></svg>';const span=document.createElement('span');span.className='input-mode-label';span.textContent=label;span.dataset.compactLabel=mode==='pen'?'ペン':mode==='text'?'文字':'閲覧';b.append(span);b.onclick=onClick;return b}
 function historyButton(b,forward=false){const label=forward?'やり直す':'元に戻す';b.type='button';b.classList.add('history-control');b.setAttribute('aria-label',label);b.title=label+(forward?'（Ctrl/⌘+Shift+Z）':'（Ctrl/⌘+Z）');b.innerHTML='<span class="history-arrow"><svg viewBox="0 0 24 24" aria-hidden="true"><g'+(forward?' transform="translate(24 0) scale(-1 1)"':'')+'><path d="M6 9h9a6 6 0 0 1 0 12H7" fill="none" stroke="currentColor" stroke-width="3.1" stroke-linecap="round"/><path d="M9 2.5 1.5 9 9 15.5Z" fill="currentColor" stroke="none"/></g></svg></span><small aria-hidden="true">'+(forward?'FWD':'BACK')+'</small>';return b}
 function quickTool(menu,initial,onSelect,{label,canUse=()=>true}={}){
  const summary=menu.querySelector('summary'),panel=summary.nextElementSibling;summary.dataset.toolChoice=initial;summary.classList.add('tt-split');
  summary.innerHTML='<span class="tool-label">'+(label||labels[initial]||'図形')+'</span><span class="tool-dropdown" role="button" tabindex="0" aria-label="種類を選択"><i class="tt-chevron" aria-hidden="true"></i></span>';
  const arrow=summary.querySelector('.tool-dropdown'),open=()=>{if(canUse())menu.open=true};
  arrow.addEventListener('pointerdown',e=>e.stopPropagation());arrow.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(canUse())menu.open=!menu.open});
  arrow.addEventListener('keydown',e=>{if(['Enter',' ','ArrowDown'].includes(e.key)){e.preventDefault();e.stopPropagation();open();if(menu.open)panel?.querySelector('button')?.focus()}});
  summary.title='名前をタップで使用・▼で種類を選択';summary.setAttribute('aria-description','名前をタップで使用、右側の▼または長押しで種類を選択');
  let timer,start,held=false,cancelled=false;const clear=()=>{clearTimeout(timer);timer=null};
  summary.addEventListener('pointerdown',e=>{if(e.button!==0||!canUse())return;held=false;cancelled=false;start=[e.clientX,e.clientY];clear();timer=setTimeout(()=>{held=true;open()},450)});
  summary.addEventListener('pointermove',e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>10){clear();cancelled=true}});
  summary.addEventListener('pointerup',()=>{clear();start=null});summary.addEventListener('pointercancel',()=>{clear();start=null;cancelled=true});summary.addEventListener('pointerleave',clear);
  summary.addEventListener('click',e=>{e.preventDefault();clear();if(held||cancelled){held=false;cancelled=false;return}if(!canUse())return;menu.open=false;onSelect(summary.dataset.toolChoice)});
  summary.addEventListener('contextmenu',e=>{e.preventDefault();clear();held=true;open()});summary.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();open();if(menu.open)panel?.querySelector('button')?.focus()}if(e.key==='Escape')menu.open=false});
  return summary;
 }
 // A native select remains the source of truth; a compact, immediate inline menu is the visible control.
 function dropdownSelect(select,{canUse=()=>true}={}){
  const root=document.createElement('div');root.className='tt-select-menu';root.dataset.selectId=select.id;
  const trigger=document.createElement('button');trigger.type='button';trigger.className='tt-select-trigger';trigger.setAttribute('aria-label',select.getAttribute('aria-label')||'選択');trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
  const label=document.createElement('span'),arrow=document.createElement('i');arrow.className='tt-chevron';arrow.setAttribute('aria-hidden','true');trigger.append(label,arrow);
  const panel=document.createElement('div');panel.className='tt-select-options';panel.setAttribute('role','listbox');panel.hidden=true;
  select.classList.add('tt-select-native');select.after(root);root.append(trigger,panel);
  const close=()=>{panel.hidden=true;trigger.setAttribute('aria-expanded','false')};
  function refresh(){root.hidden=select.hidden;trigger.disabled=select.disabled;label.textContent=select.selectedOptions[0]?.textContent||'選択';panel.replaceChildren();for(const o of select.options){if(o.hidden)continue;const b=document.createElement('button');b.type='button';b.textContent=o.textContent;b.disabled=o.disabled;b.setAttribute('role','option');b.setAttribute('aria-selected',String(o.selected));b.onclick=()=>{if(!canUse())return;select.value=o.value;close();select.dispatchEvent(new Event('change',{bubbles:true}));refresh();trigger.focus({preventScroll:true})};panel.append(b)}}
  const open=()=>{if(!canUse())return;refresh();panel.hidden=false;trigger.setAttribute('aria-expanded','true');const r=panel.getBoundingClientRect(),vp=window.innerWidth;if(r.right>vp-5){panel.style.left='auto';panel.style.right='0'}else{panel.style.left='0';panel.style.right='auto'}};
  trigger.onclick=()=>panel.hidden?open():close();
  trigger.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();open();panel.querySelector('[aria-selected=true]:not(:disabled),button:not(:disabled)')?.focus()}};
  root.onkeydown=e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();close();trigger.focus()}else if(!panel.hidden&&e.target!==trigger&&['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const buttons=[...panel.querySelectorAll('button:not(:disabled)')],i=buttons.indexOf(document.activeElement),n=e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;buttons[n]?.focus()}};
  select.addEventListener('change',refresh);refresh();return {root,refresh,close};
 }
 const textSizes=[18,22,26,32,36,48,60,72];
 function readFormat(t={},unit=1,defaultSize=22){const run=t.runs?.[0];return {size:Math.max(8,Math.min(72,Math.round((Number(t.size)||defaultSize*unit)/unit))),color:t.color||'#213a55',bold:!!t.bold,italic:!!t.italic,underline:!!t.underline,highlight:run?.highlight||t.highlight||''}}
 function formatFields(fmt,text,unit=1){const size=fmt.size*unit;const fields={size,color:fmt.color,bold:!!fmt.bold,italic:!!fmt.italic,underline:!!fmt.underline};return {...fields,runs:fmt.highlight&&text?[{start:0,end:text.length,...fields,highlight:fmt.highlight}]:[]}}
 function applyTextStyle(a,fmt){a.style.color=fmt.color;a.style.fontWeight=fmt.bold?'700':'400';a.style.fontStyle=fmt.italic?'italic':'normal';a.style.textDecoration=fmt.underline?'underline':'none';a.style.backgroundColor=fmt.highlight||'transparent'}
 function textToolbar({t,activate}){
  const bar=document.createElement('div');bar.className='body-format-row tt-text-format';bar.setAttribute('aria-label','文字の書式');
  const size=document.createElement('select');size.className='body-text-size text-format-size';size.setAttribute('aria-label','選択文字のサイズ');
  for(const n of [0,...textSizes]){const option=document.createElement('option');option.value=n;option.textContent=n?n+'px':'標準';size.append(option)}size.value=textSizes.includes(t.size)?String(t.size):'0';size.onchange=()=>activate('size',Number(size.value)||t.size);bar.append(size);
  bar.append(globalThis.TTColors.create({value:t.color,label:'文字',showArrow:false,onChange:v=>activate('color',v)}));
  for(const [key,letter,name] of [['bold','B','太字'],['italic','I','斜体'],['underline','U','下線']]){const b=document.createElement('button');b.type='button';b.className='text-format '+key;b.textContent=letter;b.setAttribute('aria-label',name);b.setAttribute('aria-pressed',String(!!t[key]));b.onclick=()=>activate(key,!t[key]);bar.append(b)}
  bar.append(globalThis.TTColors.create({value:t.highlight||'',label:'背景',clear:true,marker:true,showArrow:false,onChange:v=>activate('highlight',v)}));
  return bar;
 }
 function version(){return document.querySelector('meta[name="suminote-build"]')?.content.match(/rc\d+(?:\.\d+)?$/i)?.[0].toUpperCase()||''}
 return {dropdownSelect,readFormat,formatFields,applyTextStyle,textToolbar,version,widths,widthNames,labels,sizes,palette,activeColor,renderPalette,fillWidths,modeButton,historyButton,quickTool};
})();
