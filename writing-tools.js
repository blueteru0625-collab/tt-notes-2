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
  const summary=menu.querySelector('summary'),panel=summary.nextElementSibling;summary.dataset.toolChoice=initial;
  summary.innerHTML='<span class="tool-label">'+(label||labels[initial]||'図形')+'</span><span class="tool-dropdown" role="button" tabindex="0" aria-label="種類を選択">▼</span>';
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
 function version(){return document.querySelector('meta[name="suminote-build"]')?.content.match(/rc\d+$/i)?.[0].toUpperCase()||''}
 return {version,widths,widthNames,labels,sizes,palette,activeColor,renderPalette,fillWidths,modeButton,historyButton,quickTool};
})();
