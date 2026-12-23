/* Reading positions sync independently of note content and its edit revision. */
window.TTViewState=(()=>{
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number(v)||0));
 function normalize(value){
  if(!value||typeof value.pageId!=='string')return null;
  const v={pageId:value.pageId.slice(0,90),updatedAt:Math.max(0,Number(value.updatedAt)||0),pages:(Array.isArray(value.pages)?value.pages:[]).slice(0,300).filter(p=>p&&typeof p.id==='string').map(p=>({id:p.id.slice(0,90),x:clamp(p.x,-1e7,1e7),y:clamp(p.y,-1e7,1e7),zoom:clamp(p.zoom||1,.25,4)}))};
  const a=value.anchor;if(a&&typeof a.pageId==='string')v.anchor={pageId:a.pageId.slice(0,90),x:clamp(a.x,0,1),y:clamp(a.y,0,1),viewportX:clamp(a.viewportX,0,1),viewportY:clamp(a.viewportY,0,1)};
  return v;
 }
 function capture(note,surfaces,viewport){
  const v=normalize({pageId:note.pages[note.pageIndex||0]?.id,pages:note.pages.map(p=>({id:p.id,...p.canvas}))});if(!v)return null;
  const width=viewport.width||viewport.right-viewport.left,height=viewport.height||viewport.bottom-viewport.top;if(!width||!height)return v;
  const x=viewport.left+width*.5,y=viewport.top+height*.4;
  const candidates=surfaces.map(s=>({s,r:s.paper.getBoundingClientRect()})).filter(({r})=>r.width&&r.height&&r.right>viewport.left&&r.left<viewport.left+width&&r.bottom>viewport.top&&r.top<viewport.top+height);
  candidates.sort((a,b)=>distance(a.r,x,y)-distance(b.r,x,y));const best=candidates[0];if(!best)return v;
  const px=clamp(x,Math.max(best.r.left,viewport.left),Math.min(best.r.right,viewport.left+width)),py=clamp(y,Math.max(best.r.top,viewport.top),Math.min(best.r.bottom,viewport.top+height));
  v.anchor={pageId:best.s.pageId,x:(px-best.r.left)/best.r.width,y:(py-best.r.top)/best.r.height,viewportX:(px-viewport.left)/width,viewportY:(py-viewport.top)/height};return v;
 }
 function distance(r,x,y){return Math.hypot(Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom));}
 function displacement(anchor,paper,viewport){return {x:paper.left+anchor.x*paper.width-viewport.left-anchor.viewportX*viewport.width,y:paper.top+anchor.y*paper.height-viewport.top-anchor.viewportY*viewport.height};}
 function init(h){
  let active='',restoring=false,generation=0,scrollTimer=0,pushTimer=0,flushing=null;const pending=new Set();
  const read=id=>{try{return normalize(JSON.parse(window.TTStorage.getItem('tt_view_'+id)||'null'));}catch{return null;}};
  try{for(const id of JSON.parse(window.TTStorage.getItem('tt_pending_views')||'[]'))if(typeof id==='string')pending.add(id);}catch{}
  const notify=()=>{try{window.TTStorage.setItem('tt_pending_views',JSON.stringify([...pending]));}catch{}h.changed?.();};
  const write=(id,v)=>{try{window.TTStorage.setItem('tt_view_'+id,JSON.stringify(v));return true;}catch{return false;}};
  const enabled=()=>h.enabled?.()!==false;
  function schedule(ms=1200){clearTimeout(pushTimer);if(enabled()&&pending.size)pushTimer=setTimeout(()=>flush(),ms);}
  function save(note=h.current()){
   if(!note||note.id!==active||restoring||h.hidden?.())return false;
   const next=capture(note,h.surfaces(),h.editor.getBoundingClientRect()),old=read(note.id);if(!next)return false;if(!next.anchor&&old?.anchor)next.anchor=old.anchor;
   if(old&&JSON.stringify({...old,updatedAt:0})===JSON.stringify({...next,updatedAt:0}))return false;
   next.updatedAt=Math.max(Date.now(),(old?.updatedAt||0)+1);if(!write(note.id,next))return false;
   if(h.syncNote?.(note)!==false)pending.add(note.id);notify();schedule();return true;
  }
  async function request(url,options={}){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.keepalive?10000:15000);try{return await (window.TTDrive?.localRequest||fetch)(url,{credentials:'same-origin',cache:'no-store',...options,signal:controller.signal});}finally{clearTimeout(timer);}}
  function flush(keepalive=false){
   if(flushing)return flushing;if(!enabled()||!pending.size)return Promise.resolve();clearTimeout(pushTimer);
   flushing=(async()=>{try{for(const id of [...pending]){if(h.deleted?.(id)){pending.delete(id);continue;}const view=read(id);if(!view){pending.delete(id);continue;}
     const response=await request('/api/note-views',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,view}),keepalive});
     if(response.status===404)continue;if(!response.ok)break;const remote=normalize((await response.json()).view),live=read(id);
     if(live?.updatedAt===view.updatedAt){pending.delete(id);if(remote&&remote.updatedAt>live.updatedAt&&active!==id)write(id,remote);}
    }}catch{}finally{flushing=null;notify();if(pending.size)schedule(15000);}})();return flushing;
  }
  async function prepare(note){
   if(!enabled())return read(note.id);
   try{const response=await request('/api/note-views?id='+encodeURIComponent(note.id));if(response.ok){const remote=normalize((await response.json()).view),local=read(note.id);
     if(remote&&remote.updatedAt>(local?.updatedAt||0)){write(note.id,remote);pending.delete(note.id);notify();}
   }}catch{}schedule();return read(note.id);
  }
  function restore(note){
   clearTimeout(scrollTimer);const token=++generation,id=note.id;active=id;restoring=true;const view=read(id);
   const apply=()=>{if(token!==generation||h.current()?.id!==id)return;
    const anchor=view?.anchor,surface=anchor&&h.surfaces().find(s=>s.pageId===anchor.pageId);
    if(surface){const delta=displacement(anchor,surface.paper.getBoundingClientRect(),h.editor.getBoundingClientRect());h.editor.scrollTop+=delta.y;(h.scrollHost?.()||h.editor).scrollLeft+=delta.x;}
    else if(view)h.reveal?.();else{h.editor.scrollTop=0;h.editor.scrollLeft=0;const host=h.scrollHost?.();if(host)host.scrollLeft=0;}
   };
   apply();requestAnimationFrame(()=>{apply();requestAnimationFrame(()=>{if(token!==generation)return;apply();restoring=false;});});
  }
  const interaction=()=>{if(restoring){generation++;restoring=false;}};
  const scrolled=()=>{if(restoring||h.hidden?.())return;const id=h.current()?.id;clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{if(h.current()?.id===id)save();},250);};
  h.editor.addEventListener('scroll',scrolled,true);for(const event of ['wheel','pointerdown','keydown'])h.editor.addEventListener(event,interaction,{capture:true,passive:true});
  const leave=()=>{save();flush(true);};window.addEventListener('pagehide',leave);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')leave();else schedule(10);});window.addEventListener('online',()=>schedule(10));window.addEventListener('suminote-network',()=>schedule(10));
  schedule();return {save,read,prepare,restore,flush,pending:()=>pending.size,pendingIds:()=>[...pending],pause:()=>{save();active='';generation++;restoring=false;clearTimeout(scrollTimer);}};
 }
 // A readable Windows default is measured in CSS pixels, independently of the
 // zoom/reading position received from a tablet. Explicit choices stay local.
 function paperDisplay(platform,canvas,storage){
  const enabled=/Windows|Win32|Win64/i.test([platform?.userAgentData?.platform,platform?.platform,platform?.userAgent].join(' '));
  const preferences=new Map(),key=id=>'tt_windows_paper_'+id;
  function read(id){
   if(preferences.has(id))return preferences.get(id);
   let value;try{value=JSON.parse(storage.getItem(key(id))||'null');}catch{}
   const valid=['standard','width','height','manual'].includes(value?.mode)&&(value.mode!=='manual'||Number.isFinite(value.scale)&&value.scale>0);
   const pref=valid?value:{mode:'standard'};preferences.set(id,pref);return pref;
  }
  function zoom(mode,page,viewport,scale){
   const g=mode==='height'||!canvas.geometry?canvas.pageGeometry(page):canvas.geometry(page.canvas),width=Math.max(40,viewport.width);
   const target=mode==='height'?viewport.height*g.w/g.h:mode==='width'?width:mode==='manual'?scale*g.w:Math.min(width,780*g.w/1000);
   return clamp(target/width,.25,4);
  }
  function apply(note,viewport){
   if(!enabled||!note||!viewport.width)return;
   const pref=read(note.id);
   for(const page of note.pages){
    const s=canvas.settings(page.canvas);if(s.mode!=='page')continue;
    const value=zoom(pref.mode,page,viewport,pref.scale);
    if(s.zoom!==value)page.canvas={...s,zoom:value};
   }
  }
  function remember(note,viewport,value,mode='manual'){
   if(!enabled||!note)return;
   const page=note.pages[note.pageIndex||0];if(!page||canvas.settings(page.canvas).mode!=='page')return;
   const pref={mode,...(mode==='manual'?{scale:value*viewport.width/(canvas.geometry?canvas.geometry(page.canvas):canvas.pageGeometry(page)).w}:{})};
   preferences.set(note.id,pref);try{storage.setItem(key(note.id),JSON.stringify(pref));}catch{}
  }
  return {enabled,zoom,apply,remember};
 }
 return {normalize,capture,displacement,init,paperDisplay};
})();
