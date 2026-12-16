/* Selection and clipboard model shared by body text and paper ToDo rows. */
window.TTRowEdit=(()=>{
 const C=window.SumiCanvas,L=window.TTLists,copy=x=>JSON.parse(JSON.stringify(x));let clipboard=null;
 function bodyRows(t){
  const source=t||{text:'',runs:[],size:26,color:'#263a51'},runs=C.formatRange(source,0,0,{});let offset=0;
  return source.text.split('\n').map((text,index)=>{const start=offset,end=start+text.length;offset=end+1;return {index,text,newlineStyle:copy(runs.find(r=>r.start<=end&&r.end>end)||C.richStyle(source)),runs:runs.filter(r=>r.end>start&&r.start<end).map(r=>({...r,start:Math.max(start,r.start)-start,end:Math.min(end,r.end)-start}))};});
 }
 function joinRows(t,rows){let text='',runs=[];for(const [i,row] of rows.entries()){if(i){const start=text.length;text+='\n';runs.push({...(rows[i-1].newlineStyle||C.richStyle(t)),start,end:start+1});}const start=text.length;text+=row.text;for(const run of row.runs||[])runs.push({...run,start:start+run.start,end:start+run.end});}return {...t,text,runs:C.richRuns(runs,text.length)};}
 function captureBody(t,selected){const chosen=new Set(selected);return {kind:'body',rows:bodyRows(t).filter(row=>chosen.has(row.index)).map(row=>copy(row))};}
 function deleteBody(t,selected){const chosen=new Set(selected);return joinRows(t,bodyRows(t).filter(row=>!chosen.has(row.index)));}
 function pasteBody(t,at,payload){if(payload?.kind!=='body'||!payload.rows?.length)throw Error('文字の行をコピーしてください');const rows=bodyRows(t);at=Math.max(0,Math.min(rows.length,at));rows.splice(at,0,...copy(payload.rows));return joinRows(t,rows);}
 function taskGrid(note,page){const kind=note.listView==='shopping'||note.lists?.shopping?.some(item=>item.pageId===page.id)?'shopping':'todo',minimum=kind==='shopping'?0:80,grid=L.paperRow(minimum,page.canvas?.pitch,minimum);return {kind,minimum,...grid,count:Math.max(1,Math.floor((C.writingArea(page).bottom-grid.top+.02)/grid.height))};}
 function taskRows(note,page){const g=taskGrid(note,page),items=note.lists?.[g.kind]||[];return Array.from({length:g.count},(_,index)=>{const y=g.top+index*g.height,rows=items.filter(item=>item.pageId===page.id&&item.sheetY>=y-.001&&item.sheetY<y+g.height-.001);return {index,text:rows.map(item=>(item.noCheck?'':item.done?'☑ ':'☐ ')+(item.text||'手書きの項目')).join(' ／ '),y};});}
 function captureTasks(note,page,selected){
  const g=taskGrid(note,page),chosen=[...new Set(selected)].sort((a,b)=>a-b),rows=[];
  for(const index of chosen){const top=g.top+index*g.height,inside=y=>y>=top-.001&&y<top+g.height-.001,row={top,height:g.height,items:copy((note.lists?.[g.kind]||[]).filter(item=>item.pageId===page.id&&inside(item.sheetY))),strokes:[],texts:[],objects:[]};
   row.strokes=copy((page.strokes||[]).filter(stroke=>stroke.points?.length&&inside(stroke.points.reduce((sum,p)=>sum+p[1],0)/stroke.points.length)));
   for(const key of ['texts','objects'])row[key]=copy((page[key]||[]).filter(item=>!['tt-notes-body','tt-todo-extent'].includes(item.id)&&inside(item.y)));
   rows.push(row);
  }
  const assets=new Set(rows.flatMap(row=>row.objects.flatMap(item=>[item.asset?.id,item.sourceAsset?.id])).filter(Boolean));
  return {kind:g.kind,sourceNoteId:note.id,rows,assets:copy((note.attachments||[]).filter(asset=>assets.has(asset.id)))};
 }
 function deleteTasks(note,page,selected){const g=taskGrid(note,page);for(const index of [...new Set(selected)].sort((a,b)=>b-a))L.editBand(note,page,g.top+index*g.height,1,false,g.minimum);}
 function pasteTasks(note,page,at,payload,uid){
  const g=taskGrid(note,page);if(payload?.kind!==g.kind||!payload.rows?.length)throw Error('同じ入力モードの行をコピーしてください');
  at=Math.max(0,Math.min(g.count,at));const y=g.top+at*g.height,anchor=(note.lists?.[g.kind]||[]).find(item=>item.pageId===page.id&&item.sheetY>=y),mapping=new Map(payload.rows.flatMap(row=>row.items).map(item=>[item.id,uid()]));
  if((note.lists?.[g.kind]?.length||0)+mapping.size>1000)throw Error('項目数の上限を超えています');
  L.editBand(note,page,y,payload.rows.length,true,g.minimum);note.lists||={todo:[],shopping:[]};note.lists[g.kind]||=[];
  for(const [i,row] of payload.rows.entries()){
   const top=y+i*g.height,dy=top-row.top;
   for(const source of row.items){const item=copy(source),sameParent=payload.sourceNoteId===note.id&&note.lists[g.kind].some(existing=>existing.id===item.parentId);item.id=mapping.get(source.id);item.parentId=mapping.get(source.parentId)||(sameParent?source.parentId:anchor?.parentId||'');item.pageId=page.id;item.sheetY=top;note.lists[g.kind].push(item);}
   for(const source of row.strokes){const stroke=copy(source);stroke.id=uid();stroke.points=stroke.points.map(p=>[p[0],p[1]+dy,...p.slice(2)]);page.strokes||=[];page.strokes.push(stroke);}
   for(const key of ['texts','objects'])for(const source of row[key]){const item=copy(source);item.id=uid();item.y+=dy;page[key]||=[];page[key].push(item);}
  }
  if((page.strokes?.length||0)>20000||(page.texts?.length||0)>1000||(page.objects?.length||0)>60)throw Error('このページの手書き・図の上限を超えています');
  const order=new Map(note.pages.map((p,i)=>[p.id,i]));note.lists[g.kind].sort((a,b)=>(order.get(a.pageId)-order.get(b.pageId))||a.sheetY-b.sheetY);
  note.attachments||=[];for(const asset of payload.assets||[])if(!note.attachments.some(existing=>existing.id===asset.id))note.attachments.push(copy(asset));
 }
 function plain(payload){return payload?.kind==='body'?payload.rows.map(row=>row.text).join('\n'):payload?.rows?.map(row=>row.items.map(item=>(item.noCheck?'':item.done?'☑ ':'☐ ')+item.text).join(' ／ ')).join('\n')||'';}

 // Visual rows use the same measured layout as the memo, including wrapped text.
 function bodySheetRows(t,page,ctx){
  const bottom=C.writingArea(page).bottom,layout=C.richLayout(ctx,t),rows=[];let start=0;
  for(const line of layout){const end=line.end+(t.text[line.end]==='\n'?1:0);if(t.y+line.y+line.height<=bottom+.02)rows.push({index:rows.length,start,end,text:t.text.slice(start,line.end),top:t.y+line.y,height:line.height,padding:0});start=end;}
  const last=layout.at(-1),height=C.lineHeight(t);let top=t.y+(last?last.y+last.height:0),padding=t.flowTail&&t.text.endsWith('\n')?0:1;
  while(top+height<=bottom+.02&&rows.length<1000){rows.push({index:rows.length,start:t.text.length,end:t.text.length,text:'',top,height,padding:padding++,virtual:true});top+=height;}
  return rows;
 }
 function part(t,start,end){const text=t.text.slice(start,end),runs=C.formatRange(t,0,0,{}).filter(r=>r.end>start&&r.start<end).map(r=>({...r,start:Math.max(start,r.start)-start,end:Math.min(end,r.end)-start}));return {...t,text,runs};}
 function combine(t,pieces){let text='',runs=[];for(const piece of pieces){const offset=text.length;text+=piece.text;for(const run of C.formatRange(piece,0,0,{}))runs.push({...run,start:run.start+offset,end:run.end+offset});}return {...t,text,runs:C.richRuns(runs,text.length)};}
 function captureBodyOnSheet(t,rows,selected){const chosen=new Set(selected);return {kind:'body',rows:rows.filter(row=>chosen.has(row.index)).map(row=>{const text=row.text,piece=part(t,row.start,row.start+text.length);return {text,runs:piece.runs,newlineStyle:C.richStyle(piece.runs.at(-1)||t)};})};}
 function deleteBodyOnSheet(t,rows,selected){
  const intervals=rows.filter(row=>selected.includes(row.index)&&!row.virtual).map(row=>[row.start,row.end]).sort((a,b)=>a[0]-b[0]),merged=[];
  for(const band of intervals){const previous=merged.at(-1);if(previous&&previous[1]>=band[0])previous[1]=Math.max(previous[1],band[1]);else merged.push([...band]);}
  const tail=merged.at(-1);if(tail?.[1]===t.text.length&&tail[0]>0&&t.text[tail[0]-1]==='\n')tail[0]--;
  const pieces=[];let offset=0;for(const [a,b] of merged){if(a>offset)pieces.push(part(t,offset,a));offset=Math.max(offset,b);}if(offset<t.text.length)pieces.push(part(t,offset,t.text.length));return combine(t,pieces);
 }
 function pasteBodyOnSheet(t,rows,at,payload){
  if(payload?.kind!=='body'||!payload.rows?.length)throw Error('文字の行をコピーしてください');
  at=Math.max(0,Math.min(rows.length,at));const row=rows[at],last=rows.at(-1),pos=row?.start??t.text.length,padding=row?.padding??((last?.padding||0)+1),pieces=[part(t,0,pos)];
  if(padding)pieces.push({...t,text:'\n'.repeat(padding),runs:[]});else if(pos&&t.text[pos-1]!=='\n')pieces.push({...t,text:'\n',runs:[]});
  pieces.push(joinRows(t,payload.rows),{...t,text:'\n',runs:[]},part(t,pos,t.text.length));return combine(t,pieces);
 }
 function rowAt(rows,y,clamp=false){if(!rows.length)return -1;if(y<rows[0].top)return clamp?rows[0].index:-1;for(const row of rows)if(y<row.top+row.height)return row.index;return clamp?rows.at(-1).index:-1;}
 function sheetModel(note,kind,ctx){
  let index=0;const pages=note.pages.map((page,pageIndex)=>{
   const t=C.bodyText(page)||{id:C.bodyId,text:'',x:40,y:0,width:C.geometry(page.canvas).w-80,size:26,lineHeight:C.settings(page.canvas).pitch/210*1000,color:'#263a51',...(page.canvas?.textDefaults||{})};
   const rows=(kind==='body'?bodySheetRows(t,page,ctx):taskRows(note,page).map(row=>({...row,top:row.y,height:taskGrid(note,page).height}))).map(row=>({...row,localIndex:row.index,index:index++,pageId:page.id,pageIndex}));
   return {pageId:page.id,pageIndex,t,rows};
  });return {kind,pages,rows:pages.flatMap(p=>p.rows)};
 }
 function captureSheet(note,model,selected){
  const chosen=new Set(selected),parts=model.pages.map(frame=>{const rows=frame.rows.filter(r=>chosen.has(r.index));if(!rows.length)return null;const page=note.pages.find(p=>p.id===frame.pageId);return model.kind==='body'?captureBodyOnSheet(frame.t,frame.rows,rows.map(r=>r.index)):captureTasks(note,page,rows.map(r=>r.localIndex));}).filter(Boolean);
  return {kind:model.kind,sourceNoteId:note.id,rows:parts.flatMap(p=>p.rows),assets:[...new Map(parts.flatMap(p=>p.assets||[]).map(a=>[a.id,a])).values()]};
 }
 function editSheet(note,model,action,selected,at,payload,ctx,uid,placement){
  const draft=copy(note),chosen=new Set(selected),F=window.TTBodyFlow;
  if(action==='paste'){
   const anchor=placement==='after'?model.rows[Math.max(...selected)]:null,row=anchor||model.rows[Math.min(at,model.rows.length-1)],frame=model.pages.find(p=>p.pageId===row.pageId),page=draft.pages[frame.pageIndex],localAt=anchor?anchor.localIndex+1:at>=model.rows.length?frame.rows.length:row.localIndex;
   if(model.kind==='body'){
    const changed=pasteBodyOnSheet(C.bodyText(page)||frame.t,frame.rows.map(r=>({...r,index:r.localIndex})),localAt,payload);
    page.texts=[...(page.texts||[]).filter(t=>t.id!==C.bodyId),changed];C.layoutBody(page);
    const plan=F.plan(draft,frame.pageIndex,ctx,uid,{offset:row.start||0});if(plan?.error)throw Error(plan.error);if(plan)Object.assign(draft,{pages:plan.pages,pageIndex:plan.pageIndex});
   }else pasteTasks(draft,page,localAt,payload,uid);
  }else if(model.kind==='body'){
   // Operate on each soft-linked section as one text so a page-edge newline
   // is not mistaken for the end of the document. Hard breaks stay fixed.
   const sections=new Map();for(const row of model.rows)if(chosen.has(row.index)){const segment=F.segment(note.pages,row.pageIndex);sections.set(segment.first,segment);}
   for(const {first,last} of [...sections.values()].sort((a,b)=>b.first-a.first)){
    const frames=model.pages.slice(first,last+1),merged=F.concat(frames.map(p=>p.t));let offset=0;const rows=[];
    for(const frame of frames){rows.push(...frame.rows.map(row=>({...row,start:row.start+offset,end:row.end+offset})));offset+=frame.t.text.length;}
    const changed=deleteBodyOnSheet(merged,rows,[...chosen]);
    if(changed.text===merged.text)continue;
    for(let i=first;i<=last;i++){const p=draft.pages[i],t=i===first?changed:{...model.pages[i].t,text:'',runs:[]};p.texts=[...(p.texts||[]).filter(t=>t.id!==C.bodyId),t];C.layoutBody(p);}
    const plan=F.plan(draft,first,ctx,uid,{offset:0});if(plan?.error)throw Error(plan.error);if(plan)draft.pages=plan.pages;
   }
  }else for(const frame of model.pages){const indices=frame.rows.filter(r=>chosen.has(r.index)).map(r=>r.localIndex);if(indices.length)deleteTasks(draft,draft.pages.find(p=>p.id===frame.pageId),indices);}
  const migration=F.migrate(draft,ctx);if(migration?.error)throw Error(migration.error);if(migration)Object.assign(draft,migration);
  const first=model.rows[Math.min(...selected)]?.pageId;draft.pageIndex=Math.max(0,draft.pages.findIndex(p=>p.id===first));return draft;
 }
 const el=(tag,text='',cls='')=>{const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node;};let session=null;
 function close(){session?.close();}
 function perform(kind){if(!session)return false;session.action(kind);return true;}
 function open(h){
  close();const rows=h.rows,selected=new Set(),editor=h.editor,surfaces=h.surfaces||[{paper:h.paper,geometry:h.geometry,rows}],layers=[],bands=[],dock=el('aside','','paper-row-edit-dock'),status=el('span','','paper-row-status'),actions=el('div','','paper-row-actions'),buttons={},selectionControls=[];
  dock.id='paper-row-edit-dock';dock.setAttribute('role','region');dock.setAttribute('aria-label','選択した行の操作');status.setAttribute('role','status');
  let anchor=null,drag=null,frame=0,busy=false,closed=false,cursor=0,focusLayer=null,rangeMode=false,rangeTap=null,rangeButton;
  const rowIndex=new Map(rows.map(row=>[row.index,row])),bandIndex=new Map();let painted=new Set();
  const button=(text,action)=>{const b=el('button',text,'secondary-small');b.type='button';b.onclick=action;return b;};
  const placement=el('select');placement.setAttribute('aria-label','行の貼り付け位置');for(const [value,text] of [['before','選択行の上へ'],['after','選択行の下へ']]){const option=el('option',text);option.value=value;placement.append(option);}
  function refresh(message){
   for(const index of new Set([...painted,...selected]))if(painted.has(index)!==selected.has(index)){const band=bandIndex.get(index);band?.classList.toggle('selected',selected.has(index));band?.setAttribute('aria-checked',String(selected.has(index)));}painted=new Set(selected);
   const pages=new Set([...selected].map(i=>rowIndex.get(i)?.pageId));status.textContent=message||(rangeMode?'スクロールして終点の行をタップ（別ページも選べます）':selected.size?selected.size+'行を選択'+(pages.size>1?'（'+pages.size+'ページ）':''):'メモ上をドラッグ／なぞって選択（ページをまたいで選択できます）');
   for(const key of ['cut','copy','delete'])buttons[key].disabled=busy||!selected.size;buttons.paste.disabled=busy||!selected.size||clipboard?.kind!==h.kind;placement.disabled=busy;for(const control of selectionControls)control.disabled=busy;
   if(rangeButton){rangeButton.disabled=busy||!selected.size;rangeButton.setAttribute('aria-pressed',String(rangeMode));}
   for(const {layer} of layers)layer.classList.toggle('range-endpoint',rangeMode);
  }
  const valid=()=>{if(h.valid?.()===false){end();return false;}return true;};
  async function action(kind){
   if(busy||!valid())return;if(!selected.size){refresh('先にメモ上の行を選択してください');return;}busy=true;refresh();let message='';
   try{
    if(kind==='copy'||kind==='cut'){const next=h.capture([...selected]);if(next?.kind!==h.kind)throw Error('同じ入力モードの行を選択してください');clipboard=next;try{navigator.clipboard?.writeText(plain(clipboard)).catch(()=>{});}catch{}if(kind==='copy'){message=selected.size+'行をコピーしました。貼り付け先の行を選べます。';return;}}
    const at=placement.value==='after'?Math.max(...selected)+1:Math.min(...selected);await h.apply(kind,[...selected],at,clipboard,placement.value);end();
   }catch(error){message=error.message;}finally{busy=false;if(!closed)refresh(message);}
  }
  function end(){if(closed)return;closed=true;cancelAnimationFrame(frame);document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',keys,true);for(const {layer,surface} of layers){layer.remove();surface.paper.classList.remove('row-selecting');}dock.remove();if(session?.close===end)session=null;h.onClose?.();}
  const title=el('div','','paper-row-selection-head');rangeButton=button('終点を指定',()=>{if(anchor===null)anchor=Math.min(...selected);rangeMode=!rangeMode;refresh();});rangeButton.title='開始行を選び、スクロールして別ページの終点まで選択';selectionControls.push(rangeButton,button('全行選択',()=>{rangeMode=false;rows.forEach(row=>selected.add(row.index));refresh();}),button('選択解除',()=>{rangeMode=false;anchor=null;selected.clear();refresh();}),button('選択終了',end));title.append(el('strong','行を選択して編集'),status,...selectionControls);dock.append(title,actions);
  for(const [key,caption] of [['cut','行切り取り'],['copy','行コピー'],['paste','行貼り付け'],['delete','行削除']]){buttons[key]=button(caption,()=>action(key));actions.append(buttons[key]);}actions.append(placement);
  function indexAt(x,y,clamp=false){
   let hit=null,distance=Infinity;
   for(const item of layers){const r=item.layer.getBoundingClientRect(),dx=Math.max(r.left-x,0,x-r.right),dy=Math.max(r.top-y,0,y-r.bottom),d=dx*dx+dy*dy;if(d<distance){hit={...item,r};distance=d;}}
   if(!hit||!clamp&&distance>0)return -1;const g=hit.surface.geometry(),r=hit.r;return rowAt(hit.surface.rows,g.y+(y-r.top)/r.height*g.h/g.zoom,clamp);
  }
  function extend(index){if(!drag||index<0||drag.last===index)return;drag.last=index;cursor=index;selected.clear();for(const i of drag.base)selected.add(i);for(let i=Math.min(drag.start,index);i<=Math.max(drag.start,index);i++)drag.remove?selected.delete(i):selected.add(i);refresh();}
  function scrollDrag(){frame=0;if(!drag||closed)return;const rect=h.viewport?.()||editor.getBoundingClientRect(),horizontal=h.horizontal?.(),xr=horizontal?.getBoundingClientRect()||rect,edge=42,delta=(value,low,high)=>value<low+edge?-Math.min(20,(low+edge-value)/2):value>high-edge?Math.min(20,(value-high+edge)/2):0;const dy=delta(drag.y,rect.top,rect.bottom),dx=delta(drag.x,Math.max(rect.left,xr.left),Math.min(rect.right,xr.right));if(dy)editor.scrollTop+=dy;if(dx)(horizontal||editor).scrollLeft+=dx;if(dy||dx)extend(indexAt(drag.x,drag.y,true));frame=requestAnimationFrame(scrollDrag);}
  for(const surface of surfaces){
   const layer=el('div','','paper-row-selection');if(!layers.length)layer.id='paper-row-selection';layer.tabIndex=0;layer.setAttribute('role','group');layer.setAttribute('aria-label','メモ上の行選択');layers.push({surface,layer});const g=surface.geometry();
   for(const row of surface.rows){const band=el('div','','paper-row-band'),number=el('span',String((row.localIndex??row.index)+1),'paper-row-number');band.dataset.index=String(row.index);band.setAttribute('role','checkbox');band.setAttribute('aria-checked','false');band.setAttribute('aria-label',(row.pageIndex===undefined?'':row.pageIndex+1+'ページ ')+((row.localIndex??row.index)+1)+'行目 '+(row.text||'空行'));Object.assign(band.style,{top:((row.top-g.y)*g.zoom/g.h*100)+'%',height:(row.height*g.zoom/g.h*100)+'%'});band.append(number);bands.push({band,index:row.index});bandIndex.set(row.index,band);layer.append(band);}
   layer.addEventListener('pointerdown',event=>{if(event.button>0||busy||!valid())return;const index=indexAt(event.clientX,event.clientY);if(index<0)return;h.pause?.();if(rangeMode&&anchor!==null){rangeTap={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};event.stopPropagation();return;}event.preventDefault();event.stopPropagation();const before=new Set(selected),add=event.ctrlKey||event.metaKey,start=event.shiftKey&&anchor!==null?anchor:index;drag={id:event.pointerId,start,x:event.clientX,y:event.clientY,base:add||event.shiftKey?before:new Set(),before,remove:add&&selected.has(index)};focusLayer=layer;if(!event.shiftKey)anchor=index;extend(index);layer.setPointerCapture(event.pointerId);frame=requestAnimationFrame(scrollDrag);});
   layer.addEventListener('pointermove',event=>{if(rangeTap?.id===event.pointerId){if(Math.hypot(event.clientX-rangeTap.x,event.clientY-rangeTap.y)>8)rangeTap.moved=true;event.stopPropagation();return;}if(drag?.id!==event.pointerId)return;event.preventDefault();event.stopPropagation();drag.x=event.clientX;drag.y=event.clientY;extend(indexAt(drag.x,drag.y,true));});
   const release=event=>{if(rangeTap?.id===event.pointerId){const tap=rangeTap;rangeTap=null;if(event.type==='pointerup'&&!tap.moved&&valid()){const index=indexAt(event.clientX,event.clientY);if(index>=0){selected.clear();for(let i=Math.min(anchor,index);i<=Math.max(anchor,index);i++)selected.add(i);cursor=index;rangeMode=false;refresh();layer.focus({preventScroll:true});}}event.stopPropagation();return;}if(drag?.id!==event.pointerId)return;if(event.type==='pointerup')extend(indexAt(event.clientX,event.clientY,true));event.preventDefault();event.stopPropagation();if(event.type==='pointercancel'){selected.clear();drag.before.forEach(i=>selected.add(i));refresh();}drag=null;cancelAnimationFrame(frame);frame=0;layer.focus({preventScroll:true});};for(const type of ['pointerup','pointercancel','lostpointercapture'])layer.addEventListener(type,release);
   layer.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();});surface.paper.classList.add('row-selecting');surface.paper.append(layer);
  }
  function outside(event){if(busy&&!dock.contains(event.target)){event.preventDefault();event.stopImmediatePropagation();return;}if(event.target!==editor&&event.target!==h.horizontal?.()&&event.target.id!=='page-flow'&&!surfaces.some(s=>s.paper.contains(event.target))&&!dock.contains(event.target)&&!event.target.closest?.('.line-edit-menu'))end();}
  function keys(event){if(!layers.some(({layer})=>layer.contains(event.target))&&!dock.contains(event.target))return;if(busy){event.preventDefault();event.stopImmediatePropagation();return;}if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();end();return;}if(!layers.some(({layer})=>layer===event.target))return;const key=event.key.toLowerCase(),mod=event.ctrlKey||event.metaKey;
   if(mod&&['c','x','v'].includes(key)||['Delete','Backspace'].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();action(event.key==='Delete'||event.key==='Backspace'?'delete':{c:'copy',x:'cut',v:'paste'}[key]);return;}
   if(mod&&key==='a'){event.preventDefault();event.stopImmediatePropagation();rows.forEach(row=>selected.add(row.index));refresh();return;}
   if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();cursor=event.key==='Home'?0:event.key==='End'?rows.length-1:Math.max(0,Math.min(rows.length-1,cursor+(event.key==='ArrowDown'?1:-1)));if(!event.shiftKey)anchor=cursor;const from=event.shiftKey&&anchor!==null?anchor:cursor;selected.clear();for(let i=Math.min(from,cursor);i<=Math.max(from,cursor);i++)selected.add(i);refresh();bands.find(b=>b.index===cursor)?.band.scrollIntoView?.({block:'nearest',inline:'nearest'});}
  }
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',keys,true);h.dock.append(dock);focusLayer=layers.find(x=>x.surface.active)?.layer||layers[0]?.layer;session={layer:focusLayer,close:end,action};refresh();focusLayer?.focus({preventScroll:true});return session;
 }
 return {sheetModel,captureSheet,editSheet,bodyRows,joinRows,captureBody,deleteBody,pasteBody,taskGrid,taskRows,captureTasks,deleteTasks,pasteTasks,plain,bodySheetRows,captureBodyOnSheet,deleteBodyOnSheet,pasteBodyOnSheet,rowAt,open,close,perform,active:()=>!!session};
})();
