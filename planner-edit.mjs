import {plannerTextFactors,withPlannerText} from './planner-layout.mjs?v=rc44';
// The planner overlays editable note content on the live calendar; coordinates stay in note space.
const copy=v=>v==null?null:structuredClone(v);
const penModes=['pen','pencil','marker'],eraseModes=['erase','range','lasso'],shapeModes=['rect','ellipse','line','arrow'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function applyPlannerChanges(p,changes,forward){
 // Do not overwrite modifications made by another editor/device.
 for(const {field,before,after} of changes){
  const expected=forward?before:after,id=(before||after).id,current=p[field]?.find(v=>v.id===id)||null;
  if(!same(current,expected))throw Error('別の編集と競合しました。同期後に確認してください');
 }
 for(const field of new Set(changes.map(c=>c.field))){
  const steps=changes.filter(c=>c.field===field),ids=new Set(steps.map(c=>(c.before||c.after).id));
  const list=p[field].filter(v=>!ids.has(v.id));
  for(const c of steps.sort((a,b)=>a.index-b.index)){const value=forward?c.after:c.before;if(value)list.splice(Math.min(c.index,list.length),0,copy(value))}
  p[field]=list;
 }
}
export function eraseHit(pt,points,mode){
 if(mode==='range'){const a=points[0],b=points.at(-1);return pt[0]>=Math.min(a[0],b[0])&&pt[0]<=Math.max(a[0],b[0])&&pt[1]>=Math.min(a[1],b[1])&&pt[1]<=Math.max(a[1],b[1])}
 if(mode==='lasso'){let inside=false;for(let i=0,j=points.length-1;i<points.length;j=i++){const a=points[i],b=points[j];if((a[1]>pt[1])!==(b[1]>pt[1])&&pt[0]<(b[0]-a[0])*(pt[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside}return inside}
 return points.some((q,i)=>{const r=points[Math.max(0,i-1)],dx=q[0]-r[0],dy=q[1]-r[1],t=Math.max(0,Math.min(1,((pt[0]-r[0])*dx+(pt[1]-r[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(pt[0]-r[0]-dx*t,pt[1]-r[1]-dy*t)<18});
}
export function attachPlannerEditor(d,spread,base,ruled,bridge){
 const C=globalThis.SumiCanvas;
 const ink=document.createElement('canvas');ink.className='planner-ink';ink.setAttribute('aria-label','手帳の編集面');spread.insertBefore(ink,ruled);
 const tools=d.querySelector('#edit-tools'),status=d.querySelector('#edit-status'),file=d.querySelector('#planner-image');
 const W=globalThis.TTWritingTools,size=tools.querySelector('#planner-pen-size'),palette=tools.querySelector('.planner-color-group');
 const textControls=tools.querySelector('#planner-text-controls'),penControls=tools.querySelector('#planner-pen-controls');
 const pens=tools.querySelector('#planner-pens'),erasers=tools.querySelector('#planner-erasers'),shapes=tools.querySelector('#planner-shapes');
 let mode='browse',penKind='pen',textFormat=W.readFormat(),activeDaily=null,freeText=null,spec=null,draft=null,pointer=null,busy=false,textbox=null,undo=[],redo=[],images=new Map(),loading=new Set(),frame=0;
 const undoButton=W.historyButton(tools.querySelector('#planner-undo')),redoButton=W.historyButton(tools.querySelector('#planner-redo'),true);
 const undoState=()=>{undoButton.disabled=busy||!undo.length;redoButton.disabled=busy||!redo.length};
 const say=t=>status.textContent=t;
 const active=()=>busy||!!pointer||!!textbox;
 const modes=tools.querySelector('#planner-input-modes');
 for(const kind of ['browse','pen','text']){const button=W.modeButton(kind,()=>{if(!active())setMode(kind==='pen'?penKind:kind)});button.dataset.inputKind=kind;modes.append(button)}
 for(const [menu,kind,label] of [[pens,'pen',null],[erasers,'erase',null],[shapes,'rect','図形']])W.quickTool(menu,kind,next=>{if(!active())setMode(next)},{label,canUse:()=>!active()});
 W.fillWidths(size,W.sizes[penKind]);
 const repaintPalette=()=>W.renderPalette(palette,penKind,()=>{},()=>say('色の設定を端末に保存できません'));
 const onPalette=e=>{if(e.detail?.kind===penKind&&d.isConnected)repaintPalette()};
 const onWidth=e=>{if(e.detail?.kind===penKind&&d.isConnected)size.value=String(W.sizes[penKind])};
 window.addEventListener('tt-writing-palette',onPalette);window.addEventListener('tt-writing-width',onWidth);
 d.addEventListener('close',()=>{window.removeEventListener('tt-writing-palette',onPalette);window.removeEventListener('tt-writing-width',onWidth)},{once:true});
 size.onchange=()=>{W.sizes[penKind]=Number(size.value);window.dispatchEvent(new CustomEvent('tt-writing-width',{detail:{kind:penKind}}))};
 function displayDaily(a){if(!a)return;const fmt=a.ttPlannerFormat||textFormat;W.applyTextStyle(a,fmt);a.style.setProperty('--memo-font',Math.max(7,fmt.size*Math.min(spread.clientWidth/(base.width/2||1600),spread.clientHeight/(base.height/2||1120)))+'px');a.style.fontSize=a.style.getPropertyValue('--memo-font');a.style.lineHeight=Math.max(fmt.size*1.18*Math.min(spread.clientWidth/(base.width/2||1600),spread.clientHeight/(base.height/2||1120)),27*spread.clientHeight/(base.height/2||1120))+'px'}
 function textBar(){
  if(mode!=='text')return;
  const current=freeText?.format||activeDaily?.ttPlannerFormat||textFormat;
  const bar=W.textToolbar({t:current,activate:(key,value)=>{
   const fmt={...current,[key]:value};
   if(freeText){freeText.format=fmt;freeText.changed=true;freeText.paint();freeText.area.focus({preventScroll:true})}
   else if(activeDaily?.isConnected){activeDaily.ttPlannerFormat=fmt;activeDaily.ttApplyPlannerFormat?.(fmt);displayDaily(activeDaily);activeDaily.focus({preventScroll:true})}
   else textFormat=fmt;
   textBar();
  }});
  textControls.replaceChildren(...bar.children);textControls.classList.add('tt-text-format');
 }
 ruled.addEventListener('focusin',e=>{if(e.target.tagName!=='TEXTAREA')return;activeDaily=e.target;activeDaily.ttPlannerFormat??=W.readFormat({},1,20);if(mode!=='text')setMode('text');displayDaily(activeDaily);textBar()});
 // Keep the day's text editor associated with the formatting controls when they receive focus.
 textControls.addEventListener('pointerdown',e=>{if(e.target.closest('button.text-format'))e.preventDefault()});
 function setMode(next){
  mode=next;spread.dataset.inputMode=next;if(penModes.includes(next))penKind=next;
  if(mode!=='text'){activeDaily=null;freeText=null}penControls.hidden=mode==='browse'||mode==='text';textControls.hidden=mode!=='text';if(mode==='text')textBar();
  size.value=String(W.sizes[penKind]);repaintPalette();
  for(const b of tools.querySelectorAll('[data-mode]')){b.classList.toggle('active',b.dataset.mode===mode);b.setAttribute('aria-pressed',String(b.dataset.mode===mode))}
  for(const b of modes.children)b.setAttribute('aria-pressed',String(b.dataset.inputKind===(mode==='browse'||mode==='text'?mode:'pen')));
  for(const [menu,choices] of [[pens,penModes],[erasers,eraseModes],[shapes,shapeModes]]){
   const selected=choices.includes(mode);menu.classList.toggle('active',selected);if(selected){const summary=menu.querySelector('summary');summary.dataset.toolChoice=mode;if(menu!==shapes)summary.querySelector('.tool-label').textContent=W.labels[mode]}
  }
  ink.style.pointerEvents=mode==='browse'?'none':'auto';
  ink.style.touchAction='none';
  ink.style.cursor=mode==='text'?'text':eraseModes.includes(mode)?'cell':'crosshair';
  spread.classList.toggle('planner-marking',!['browse','text'].includes(mode));
 }
 function page(){return spec&&bridge.find(spec.name)?.[1]}
 function geom(p){return p?.background||{x:0,y:0,w:spec?.width>spec?.height?1400:1000,h:(spec?.width>spec?.height?1400:1000)*(spec?.height||1120)/(spec?.width||800)}}
 function map(pt,g){return [g.x+pt[0]*g.w,g.y+pt[1]*g.h,pt[2]]}
 function getPoint(e){const r=ink.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height)),Math.max(.1,e.pressure||.5)]}
 function stroke(p,gesture){
  const g=geom(p),points=gesture.points.map(pt=>map(pt,g));
  const amount=Number(gesture.size)||4;
  let path=points;
  if(['rect','ellipse','line','arrow'].includes(gesture.mode)){path=C.shapePoints(gesture.mode,points[0],points.at(-1),amount)||points}
  return {id:gesture.id,tool:['marker','pencil'].includes(gesture.mode)?gesture.mode:'pen',color:gesture.color,size:amount,points:path,...(['rect','ellipse','line','arrow'].includes(gesture.mode)?{shape:gesture.mode}:{})};
 }
 function render(){
  if(!spec||!ink.width)return;
  const p=page(),ctx=ink.getContext('2d'),g=geom(p);
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,ink.width,ink.height);
  ctx.setTransform(ink.width/g.w,0,0,ink.height/g.h,-g.x*ink.width/g.w,-g.y*ink.height/g.h);
  if(p){
   for(const o of p.objects||[])if(o.asset&&!images.has(o.asset.id)&&!loading.has(o.asset.id)){
    loading.add(o.asset.id);bridge.image(o.asset).then(im=>{images.set(o.asset.id,im);if(images.size>20)images.delete(images.keys().next().value);render()}).catch(()=>say('一部の画像は未取得です。同期を確認してください。')).finally(()=>loading.delete(o.asset.id))
   }
   const entries=C.layerEntries(p).filter(x=>x.kind!=='texts'||!x.item.id.startsWith('tt-day-'));
   withPlannerText(ctx,plannerTextFactors(spread.clientWidth,spread.clientHeight,ink.width,ink.height),()=>{
    C.drawLayerEntries(ctx,entries,bridge.drawStroke,images);
    const body=C.bodyText(p);if(body)C.drawTexts(ctx,{texts:[body]});
   });
  }
  if(draft&&!eraseModes.includes(draft.mode))bridge.drawStroke(ctx,stroke(p,draft));
  else if(draft&&draft.mode!=='erase'){
   const pts=draft.points.map(pt=>map(pt,g)),a=pts[0],b=pts.at(-1);ctx.save();ctx.beginPath();
   if(draft.mode==='range')ctx.rect(a[0],a[1],b[0]-a[0],b[1]-a[1]);else{ctx.moveTo(a[0],a[1]);for(const pt of pts)ctx.lineTo(pt[0],pt[1]);ctx.closePath()}
   ctx.fillStyle='#3875bd22';ctx.fill();ctx.strokeStyle='#3875bd';ctx.lineWidth=2;ctx.setLineDash([6,4]);ctx.stroke();ctx.restore()
  }
 }
 function update(next){
  const changed=spec?.name!==next.name;spec=next;draft=null;pointer=null;activeDaily=null;if(changed){undo=[];redo=[];images.clear();loading.clear()}undoState();d.dataset.plannerNote=bridge.find(spec.name)?.[0]?.id||'';
  ink.width=base.width;ink.height=base.height;render();say('');setMode(mode);
 }
 function change(field,before,after,index){return {field,before:copy(before),after:copy(after),index}}
 function pushUndo(p,changes){if(!changes?.length)return;undo.push({name:spec.name,pageId:p.id,changes});if(undo.length>40)undo.shift();redo=[];undoState()}
 async function edit(fn,record=true){
  if(busy||!spec)return false;
  busy=true;undoState();d.dataset.editPending='1';say('端末に保存中…');
  try{
   const pair=await bridge.ensure(spec),[n,p]=pair;d.dataset.plannerNote=n.id||'';
   const changes=await fn(n,p);
   await bridge.persist(n,p);if(record)pushUndo(p,changes);
   say('端末保存済');render();return true;
  }catch(e){say('保存できません：'+(e.message||'再試行してください'));return false}
  finally{busy=false;undoState();delete d.dataset.editPending}
 }
 function newStroke(e){
  if(!spec||busy||textbox||e.button>0||(e.pointerType==='touch'&&mode!=='text'))return;
  const chosen=mode==='browse'?(e.pointerType==='pen'?penKind:null):mode;
  if(!chosen||chosen==='text')return;
  e.preventDefault();e.stopPropagation();
  if(chosen==='image'){file.click();return}
  pointer=e.pointerId;d.dataset.editActive='1';try{ink.setPointerCapture?.(pointer)}catch{}
  draft={id:crypto.randomUUID(),mode:chosen,color:W.activeColor(penKind),size:W.sizes[penKind],points:[getPoint(e)]};
  render()
 }
 // Apple Pencil writes immediately even in browse mode. Finger remains usable for calendar navigation.
 base.addEventListener('pointerdown',e=>{if(mode==='browse'&&e.pointerType==='pen'&&!active()){ink.style.pointerEvents='auto';newStroke(e)}});
 ink.addEventListener('pointerdown',newStroke);
 ink.addEventListener('click',e=>{if(mode==='text'&&spec&&!active()){e.preventDefault();e.stopPropagation();startText(getPoint(e))}});
 const move=e=>{
  if(e.pointerId!==pointer||!draft)return;
  e.preventDefault();
  const pts=e.getCoalescedEvents?.()||[e];for(const event of (pts.length?pts:[e]))if(draft.points.length<25000)draft.points.push(getPoint(event));
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;render()});
 };
 ink.addEventListener('pointermove',move);base.addEventListener('pointermove',move);
 async function end(e){
  if(e.pointerId!==pointer||!draft)return;
  const gesture=draft;pointer=null;
  if(mode==='browse')ink.style.pointerEvents='none';
  if(e.type==='pointercancel'){draft=null;delete d.dataset.editActive;render();return}
  if(gesture.points.length<25000)gesture.points.push(getPoint(e));
  if(eraseModes.includes(gesture.mode)&&!page()){draft=null;delete d.dataset.editActive;render();return}
  const ok=await edit(async(n,p)=>{
   if(eraseModes.includes(gesture.mode)){
    const g=geom(p),stride=Math.max(1,Math.floor(gesture.points.length/256)),pts=gesture.points.filter((_,i)=>i%stride===0||i===gesture.points.length-1).map(pt=>map(pt,g));
    const removed=(p.strokes||[]).flatMap((st,i)=>st.points.some(pt=>eraseHit(pt,pts,gesture.mode))?[change('strokes',st,null,i)]:[]);
    applyPlannerChanges(p,removed,true);return removed
   }else{
    if(p.strokes.length>=20000)throw Error('手書きの上限です');
    const st=stroke(p,gesture);if(!st.points.length)return;const c=change('strokes',null,st,p.strokes.length);p.strokes.push(st);return [c]
   }
  });
  draft=null;delete d.dataset.editActive;render();
  if(!ok)say(status.textContent+'（端末保存状況を確認してください）')
 }
 ink.addEventListener('pointerup',end);ink.addEventListener('pointercancel',end);base.addEventListener('pointerup',end);base.addEventListener('pointercancel',end);
 function startText(pt){
  activeDaily=null;const p=page(),g=geom(p),position=map(pt,g);
  const ctx=ink.getContext('2d');let old=withPlannerText(ctx,plannerTextFactors(spread.clientWidth,spread.clientHeight,ink.width,ink.height),()=> (p?.texts||[]).find(t=>!t.id.startsWith('tt-day-')&&t.id!==C.bodyId&&C.textBoxHit(t,position,ctx)));
  if(old)pt=[(old.x-g.x)/g.w,(old.y-g.y)/g.h,.5];
  const box=document.createElement('div');box.className='planner-text-box';textbox=box;d.dataset.editActive='1';
  const a=document.createElement('textarea');a.lang='ja';a.inputMode='text';a.maxLength=10000;a.setAttribute('aria-label','手帳に入力する文字');a.placeholder='ここに文字を入力';
  a.dataset.noteId=d.dataset.plannerNote||'';
  freeText={area:a,format:old?W.readFormat(old):{...textFormat},changed:false,paint(){W.applyTextStyle(a,this.format);a.style.fontSize=Math.max(16,this.format.size*.82)+'px';a.style.setProperty('--planner-text-highlight',this.format.highlight||'#fffefa')}};
  freeText.paint();textBar();
  const width=Math.min(270,Math.max(180,spread.clientWidth*.25)),left=Math.max(0,Math.min(pt[0]*spread.clientWidth,spread.clientWidth-width-10)),top=Math.max(0,Math.min(pt[1]*spread.clientHeight,spread.clientHeight-125));
  Object.assign(box.style,{left:left+'px',top:top+'px',width:width+'px'});
  const actions=document.createElement('div');actions.className='text-actions';
  for(const [key,label] of [['cancel','取消'],['save','保存']]){const b=document.createElement('button');b.type='button';b.dataset.textAction=key;b.textContent=label;b.onpointerdown=e=>e.preventDefault();b.onclick=()=>{if(key==='cancel')close();else finish()};actions.append(b)}
  a.value=old?.text||'';box.append(a,actions);spread.append(box);a.focus({preventScroll:true});
  let composing=false;a.oncompositionstart=()=>composing=true;a.oncompositionend=()=>composing=false;
  function close(){textbox=null;freeText=null;delete d.dataset.editActive;box.remove();render();textBar()}

  let done=false;
  async function finish(){
   if(done||composing)return;done=true;
   const value=a.value,fmt=freeText.format,formatted=freeText.changed;
   if(value!==(old?.text||'')||formatted&&value){
    const ok=await edit(async(n,p)=>{
     const g=geom(p),[x,y]=map([Math.min(pt[0],.75),Math.min(pt[1],.87),.5],g);
     if(old){const current=p.texts.find(t=>t.id===old.id);if(!current||!same(current,old))throw Error('文字が別の端末で変更されました');const next=value?{...current,text:value,...(formatted?{...W.formatFields(fmt,value),lineHeight:Math.max(30,fmt.size*1.32)}:{})}:null;const c=change('texts',current,next,p.texts.indexOf(current));applyPlannerChanges(p,[c],true);return [c]}
     else if(value){if(p.texts.length>=1000)throw Error('文字の上限です');const id=crypto.randomUUID();const item={id,text:value,x,y,width:g.w*.25,...W.formatFields(fmt,value),lineHeight:Math.max(30,fmt.size*1.32)},c=change('texts',null,item,p.texts.length);p.texts.push(item);return [c]}
    });
    if(!ok){done=false;a.focus();return}
   }
   close()
  }
  a.onkeydown=e=>{e.stopPropagation();if(e.isComposing||composing)return;if(e.key==='Escape'){e.preventDefault();close()}if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();finish()}};
 }
 for(const b of tools.querySelectorAll('[data-mode]'))b.onclick=()=>{if(!active()){b.closest('details').open=false;setMode(b.dataset.mode)}};
 tools.querySelector('#planner-insert-image').onclick=()=>{if(!active()){shapes.open=false;file.click()}};
 tools.addEventListener('pointerdown',e=>{for(const m of [pens,erasers,shapes])if(!m.contains(e.target))m.open=false});
 d.addEventListener('pointerdown',e=>{if(!tools.contains(e.target))for(const m of [pens,erasers,shapes])m.open=false});
 file.onchange=async()=>{
  const f=file.files[0];file.value='';if(!f||active())return;
  await edit(async(n,p)=>{if(p.objects.length>=60)throw Error('画像・表の上限です');const g=geom(p),result=await bridge.addImage(n,p,f,g);return [change('objects',null,result,p.objects.indexOf(result))]});
 };
 async function history(forward){
  const from=forward?redo:undo,to=forward?undo:redo;
  if(active()||!from.length)return;
  const u=from.at(-1),p=page();if(!p||p.id!==u.pageId||u.name!==spec.name)return;
  const ok=await edit(async(n,p)=>{applyPlannerChanges(p,u.changes,forward)},false);
  if(ok){from.pop();to.push(u)}undoState()
 }
 undoButton.onclick=()=>history(false);redoButton.onclick=()=>history(true);
 d.addEventListener('keydown',e=>{if(e.isComposing||e.target.closest('textarea,input,[contenteditable=true]')||!(e.ctrlKey||e.metaKey)||!['z','y'].includes(e.key.toLowerCase()))return;e.preventDefault();e.stopPropagation();history(e.shiftKey||e.key.toLowerCase()==='y')});
 setMode('browse');undoState();
 return {update,active,render};
}
