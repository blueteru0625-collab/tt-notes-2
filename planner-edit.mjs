// The planner overlays editable note content on the live calendar; coordinates stay in note space.
export function attachPlannerEditor(d,spread,base,ruled,bridge){
 const C=globalThis.SumiCanvas;
 const ink=document.createElement('canvas');ink.className='planner-ink';ink.setAttribute('aria-label','手帳の編集面');spread.insertBefore(ink,ruled);
 const tools=d.querySelector('#edit-tools'),status=d.querySelector('#edit-status'),file=d.querySelector('#planner-image');
 const color=tools.querySelector('[type=color]'),size=tools.querySelector('#pen-size'),obj=tools.querySelector('#object-kind');
 const penPrefs={pen:{size:'4',color:'#213a55'},pencil:{size:'3',color:'#46505a'},marker:{size:'6',color:'#f6d34b'}};
 let mode='browse',spec=null,draft=null,pointer=null,busy=false,textbox=null,undo=[],images=new Map(),loading=new Set(),frame=0;
 const undoButton=tools.querySelector('#planner-undo');
 const undoState=()=>{undoButton.disabled=busy||!undo.length};
 const say=t=>status.textContent=t;
 const active=()=>busy||!!pointer||!!textbox;
 function setMode(next){
  if(mode!==next&&penPrefs[mode])penPrefs[mode]={size:size.value,color:color.value};
  if(mode!==next&&penPrefs[next]){size.value=penPrefs[next].size;color.value=penPrefs[next].color}
  mode=next;
  for(const b of tools.querySelectorAll('[data-mode]')){b.classList.toggle('active',b.dataset.mode===mode);b.setAttribute('aria-pressed',String(b.dataset.mode===mode))}
  ink.style.pointerEvents=mode==='browse'?'none':'auto';
  ink.style.touchAction=['browse','text'].includes(mode)?'auto':'none';
  ink.style.cursor=mode==='text'?'text':mode==='erase'?'cell':'crosshair';
  spread.classList.toggle('planner-marking',!['browse','text'].includes(mode));
  obj.value=['rect','ellipse','line','arrow'].includes(mode)?mode:'';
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
   C.drawLayerEntries(ctx,entries,bridge.drawStroke,images);
   const body=C.bodyText(p);if(body)C.drawTexts(ctx,{texts:[body]});
  }
  if(draft&&draft.mode!=='erase')bridge.drawStroke(ctx,stroke(p,draft));
 }
 function update(next){
  const changed=spec?.name!==next.name;spec=next;draft=null;pointer=null;if(changed){undo=[];images.clear();loading.clear()}undoState();d.dataset.plannerNote=bridge.find(spec.name)?.[0]?.id||'';
  ink.width=base.width;ink.height=base.height;render();say('');setMode(mode);
 }
 function pushUndo(p,kind,id,value){undo.push({name:spec.name,pageId:p.id,kind,id,value});if(undo.length>40)undo.shift();undoState()}
 async function edit(fn){
  if(busy||!spec)return false;
  busy=true;undoState();d.dataset.editPending='1';say('端末に保存中…');
  try{
   const pair=await bridge.ensure(spec),[n,p]=pair;d.dataset.plannerNote=n.id||'';
   await fn(n,p);
   await bridge.persist(n,p);
   say('端末保存済');render();return true;
  }catch(e){say('保存できません：'+(e.message||'再試行してください'));return false}
  finally{busy=false;undoState();delete d.dataset.editPending}
 }
 function newStroke(e){
  if(!spec||busy||textbox||e.button>0||(e.pointerType==='touch'&&mode!=='text'))return;
  const chosen=mode==='browse'?(e.pointerType==='pen'?'pen':null):mode;
  if(!chosen||chosen==='text')return;
  e.preventDefault();e.stopPropagation();
  if(chosen==='image'){file.click();return}
  pointer=e.pointerId;d.dataset.editActive='1';try{ink.setPointerCapture?.(pointer)}catch{}
  draft={id:crypto.randomUUID(),mode:chosen,color:color.value,size:size.value,points:[getPoint(e)]};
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
  if(gesture.mode==='erase'&&!page()){draft=null;delete d.dataset.editActive;render();return}
  const ok=await edit(async(n,p)=>{
   if(gesture.mode==='erase'){
    const g=geom(p),stride=Math.max(1,Math.floor(gesture.points.length/256)),pts=gesture.points.filter((_,i)=>i%stride===0).map(pt=>map(pt,g)),radius=18;
    const removed=(p.strokes||[]).filter(s=>s.points.some(pt=>pts.some(q=>Math.hypot(pt[0]-q[0],pt[1]-q[1])<radius)));
    if(removed.length){p.strokes=p.strokes.filter(s=>!removed.includes(s));pushUndo(p,'restore','',removed)}
   }else{
    if(p.strokes.length>=20000)throw Error('手書きの上限です');
    const s=stroke(p,gesture);if(!s.points.length)return;p.strokes.push(s);pushUndo(p,'strokes',s.id);
   }
  });
  draft=null;delete d.dataset.editActive;render();
  if(!ok)say(status.textContent+'（端末保存状況を確認してください）')
 }
 ink.addEventListener('pointerup',end);ink.addEventListener('pointercancel',end);base.addEventListener('pointerup',end);base.addEventListener('pointercancel',end);
 function startText(pt){
  const p=page(),g=geom(p),position=map(pt,g);
  let old=(p?.texts||[]).find(t=>!t.id.startsWith('tt-day-')&&t.id!==C.bodyId&&C.textBoxHit(t,position,ink.getContext('2d')));
  if(old)pt=[(old.x-g.x)/g.w,(old.y-g.y)/g.h,.5];
  const box=document.createElement('div');box.className='planner-text-box';textbox=box;d.dataset.editActive='1';
  const a=document.createElement('textarea');a.lang='ja';a.inputMode='text';a.maxLength=10000;a.setAttribute('aria-label','手帳に入力する文字');a.placeholder='ここに文字を入力';
  a.style.color=color.value;a.dataset.noteId=d.dataset.plannerNote||'';
  const width=Math.min(270,Math.max(180,spread.clientWidth*.25)),left=Math.max(0,Math.min(pt[0]*spread.clientWidth,spread.clientWidth-width-10)),top=Math.max(0,Math.min(pt[1]*spread.clientHeight,spread.clientHeight-125));
  Object.assign(box.style,{left:left+'px',top:top+'px',width:width+'px'});
  const actions=document.createElement('div');actions.className='text-actions';
  for(const [key,label] of [['cancel','取消'],['save','保存']]){const b=document.createElement('button');b.type='button';b.dataset.textAction=key;b.textContent=label;b.onpointerdown=e=>e.preventDefault();b.onclick=()=>{if(key==='cancel')close();else finish()};actions.append(b)}
  a.value=old?.text||'';box.append(a,actions);spread.append(box);a.focus({preventScroll:true});
  let composing=false;a.oncompositionstart=()=>composing=true;a.oncompositionend=()=>composing=false;
  function close(){textbox=null;delete d.dataset.editActive;box.remove();render()}

  let done=false;
  async function finish(){
   if(done||composing)return;done=true;
   const value=a.value;
   if(value!==(old?.text||'')){
    const ok=await edit(async(n,p)=>{
     const g=geom(p),[x,y]=map([Math.min(pt[0],.75),Math.min(pt[1],.87),.5],g);
     if(old){const current=p.texts.find(t=>t.id===old.id);if(!current||current.text!==old.text)throw Error('文字が別の端末で変更されました');pushUndo(p,'text-update',old.id,{...current});if(value)current.text=value;else p.texts=p.texts.filter(t=>t.id!==old.id)}
     else if(value){if(p.texts.length>=1000)throw Error('文字の上限です');const id=crypto.randomUUID();p.texts.push({id,text:value,x,y,width:g.w*.25,size:22,lineHeight:30,color:color.value});pushUndo(p,'texts',id)}
    });
    if(!ok){done=false;a.focus();return}
   }
   close()
  }
  a.onkeydown=e=>{e.stopPropagation();if(e.isComposing||composing)return;if(e.key==='Escape'){e.preventDefault();close()}if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();finish()}};
 }
 for(const b of tools.querySelectorAll('[data-mode]'))b.onclick=()=>{if(!active())setMode(b.dataset.mode)};
 obj.onchange=()=>{const value=obj.value;if(active()){obj.value='';return}if(value==='image'){file.click();obj.value=''}else if(value)setMode(value)};
 file.onchange=async()=>{
  const f=file.files[0];file.value='';if(!f||active())return;
  await edit(async(n,p)=>{if(p.objects.length>=60)throw Error('画像・表の上限です');const g=geom(p),result=await bridge.addImage(n,p,f,g);pushUndo(p,'objects',result.id)});
 };
 undoButton.onclick=async()=>{
  if(active()||!undo.length)return;const u=undo.at(-1),p=page();if(!p||p.id!==u.pageId||u.name!==spec.name)return;
  const ok=await edit(async(n,p)=>{if(u.kind==='restore')p.strokes.push(...u.value);else if(u.kind==='text-update'){p.texts=p.texts.filter(t=>t.id!==u.id);p.texts.push(u.value)}else p[u.kind]=p[u.kind].filter(item=>item.id!==u.id)});
  if(ok)undo.pop();undoState()
 };
 setMode('browse');undoState();
 return {update,active,render};
}
