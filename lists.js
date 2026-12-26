(()=>{
'use strict';
const LEVEL_NAMES=['大項目','中項目','小項目','第4階層','第5階層'];
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v:'';
function normalizeStyle(value){
 const style={};if(!value||typeof value!=='object')return style;
 if(Number.isFinite(value.size))style.size=Math.max(8,Math.min(72,value.size));
 for(const key of ['color','highlight'])if(/^#[0-9a-f]{6}$/i.test(value[key]||''))style[key]=value[key];else if(key==='highlight'&&value[key]==='')style[key]='';
 for(const key of ['bold','italic','underline'])if(typeof value[key]==='boolean')style[key]=value[key];return style;
}
function applyStyle(text,item){
 const style=normalizeStyle(item.style);
 for(const [key,value] of Object.entries({...(style.size?{'font-size':style.size+'px'}:{}),...(style.color?{color:style.color}:{}),...(style.bold!==undefined?{'font-weight':style.bold?'700':'400'}:{}),...(style.italic!==undefined?{'font-style':style.italic?'italic':'normal'}:{}),...(style.highlight!==undefined?{'background-color':style.highlight||'transparent'}:{}),'text-decoration':[item.done?'line-through':'',style.underline?'underline':''].filter(Boolean).join(' ')||'none'}))text.style.setProperty(key,value,'important');
}
function listKind(note){return ['todo','shopping'].includes(note?.listView)?note.listView:note?.lists?.shopping?.length?'shopping':'todo';}
function normalizeOptions(value){const valid=v=>/^#[0-9a-f]{6}$/i.test(v||'');const configured=value?.colorsConfigured??(Array.isArray(value?.colors)&&value.colors.some(valid));return {date:date(value?.date),dateUpdated:!!value?.dateUpdated,hidePriority:!!value?.hidePriority,colorsConfigured:configured,colors:[0,1,2,3,4].map(i=>configured?(valid(value?.colors?.[i])?value.colors[i]:''):(i===0?'#e6f4fc':''))};}
function normalize(value){
 const result={shopping:[],todo:[]};
 for(const kind of Object.keys(result)){
  const ids=new Set();
  for(const raw of (Array.isArray(value?.[kind])?value[kind]:[]).slice(0,1000)){
   if(!raw||typeof raw.id!=='string'||ids.has(raw.id))continue;
   ids.add(raw.id);result[kind].push({id:raw.id.slice(0,90),text:String(raw.text||'').slice(0,2000),done:!!raw.done,...(raw.style?{style:normalizeStyle(raw.style)}:{}),noCheck:kind==='shopping'&&!!raw.noCheck,parentId:kind==='todo'?String(raw.parentId||'').slice(0,90):'',date:date(raw.date),due:date(raw.due),priority:!!raw.priority,pageId:typeof raw.pageId==='string'?raw.pageId:'',sheetY:Number.isFinite(raw.sheetY)?Math.max(kind==='shopping'?0:80,raw.sheetY):null,handwriting:!!raw.handwriting,ink:Array.isArray(raw.ink)?raw.ink.slice(0,2000).filter(s=>Array.isArray(s)).map(s=>s.slice(0,5000).filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])).map(p=>[p[0],p[1]])):[]});
  }
  const map=new Map(result[kind].map(x=>[x.id,x]));
  for(const item of result[kind]){let p=item,visited=new Set([item.id]),level=0;while(p.parentId){const parent=map.get(p.parentId);if(!parent||visited.has(parent.id)||++level>4){item.parentId='';break;}visited.add(parent.id);p=parent;}}
  const ordered=[],walk=parentId=>{for(const item of result[kind])if((item.parentId||'')===parentId){ordered.push(item);walk(item.id);}};walk('');result[kind]=ordered;

 }
 return result;
}
function depth(items,item){let d=0,p=item;while(p?.parentId&&d<5){p=items.find(x=>x.id===p.parentId);if(p)d++;else break;}return d;}
function subtree(items,id){const ids=new Set([id]);for(const item of items)if(ids.has(item.parentId))ids.add(item.id);return ids;}
function insert(items,item,parentId='',afterId=''){item.parentId=parentId;if(afterId){const index=items.findIndex(x=>x.id===afterId);if(index>=0){items.splice(index+1,0,item);return;}}if(!parentId){items.push(item);return;}const index=items.findIndex(x=>x.id===parentId);items.splice(index+1,0,item);}
// Resolve a parent from the visible paper order, without creating missing ancestors.
function parentForLevel(items,item,target,pages){
 if(target===0)return '';
 const excluded=subtree(items,item.id),pageOrder=new Map(pages.map((p,i)=>[p.id,i]));
 const before=items.filter(x=>!excluded.has(x.id)&&((pageOrder.get(x.pageId)<pageOrder.get(item.pageId))||(x.pageId===item.pageId&&x.sheetY<item.sheetY))).sort((a,b)=>(pageOrder.get(a.pageId)-pageOrder.get(b.pageId))||a.sheetY-b.sheetY);
 for(let i=before.length-1;i>=0;i--)if(depth(items,before[i])===target-1)return before[i].id;
 return null;
}
function changeLevel(items,item,target,pages){
 if(!Number.isInteger(target)||target<0||target>4)return false;
 const parentId=parentForLevel(items,item,target,pages);
 if(parentId===null)return false;
 const branch=subtree(items,item.id),oldLevel=depth(items,item);
 // Retain the entire branch; refuse a change that would exceed five levels.
 if(items.some(x=>branch.has(x.id)&&depth(items,x)-oldLevel+target>4))return false;
 item.parentId=parentId;return true;
}
function bulkItems(items,pages,ids,options){
 const selected=new Set(ids),copy=JSON.parse(JSON.stringify(items)),ordered=[...copy].sort((a,b)=>pages.findIndex(p=>p.id===a.pageId)-pages.findIndex(p=>p.id===b.pageId)||a.sheetY-b.sheetY);
 if(!selected.size||![...selected].every(id=>copy.some(x=>x.id===id)))return null;
 for(const item of ordered)if(selected.has(item.id)){
  if(options.level!==undefined&&depth(copy,item)!==options.level&&!changeLevel(copy,item,options.level,pages))return null;
  if(options.due!==undefined)item.due=date(options.due);
  if(options.priority!==undefined)item.priority=!!options.priority;
 }
 return normalize({todo:copy}).todo;
}
function copyRow(items,pages,item,uid,minimum=80){
 const page=pages.find(p=>p.id===item.pageId);if(!page)return null;
 const grid=paperRow(item.sheetY,page.canvas?.pitch,minimum),inRow=y=>y>=grid.top&&y<grid.top+grid.height;
 const clone=x=>JSON.parse(JSON.stringify(x));
 const strokes=(page.strokes||[]).filter(s=>s.points?.length&&inRow(s.points.reduce((sum,p)=>sum+p[1],0)/s.points.length)).map(clone);
 const extras={};for(const field of ['texts','objects'])extras[field]=(page[field]||[]).filter(x=>!['tt-notes-body','tt-todo-extent'].includes(x.id)&&inRow(x.y)).map(clone);
 const spot=placeChild(items,pages,item.id,minimum),dy=spot.y-grid.top;
 const copied={...clone(item),id:uid(),sheetY:spot.y};insert(items,copied,item.parentId||'',item.id);
 page.strokes||=[];for(const stroke of strokes)page.strokes.push({...stroke,id:uid(),points:stroke.points.map(p=>[p[0],p[1]+dy,...p.slice(2)])});
 for(const field of ['texts','objects']){page[field]||=[];for(const obj of extras[field])page[field].push({...obj,id:uid(),y:obj.y+dy});}
 return copied;
}
// Clipboard snapshots include descendants and the row's pen/image/text content.
function captureItems(note,id,kind='todo'){
 const items=normalize(note.lists)[kind],minimum=kind==='shopping'?0:80,root=items.find(x=>x.id===id);if(!root)return null;
 const ids=subtree(items,id),clone=x=>JSON.parse(JSON.stringify(x));
 return {kind,rows:items.filter(x=>ids.has(x.id)).map(item=>{const page=note.pages.find(p=>p.id===item.pageId),grid=paperRow(item.sheetY,page?.canvas?.pitch,minimum),inside=y=>y>=grid.top&&y<grid.top+grid.height;const drawings={strokes:[],texts:[],objects:[]};
 for(const stroke of page?.strokes||[]){if(stroke.points?.length&&inside(stroke.points.reduce((a,p)=>a+p[1],0)/stroke.points.length))drawings.strokes.push({...clone(stroke),points:stroke.points.map(p=>[p[0],p[1]-grid.top,...p.slice(2)])});}
 for(const field of ['texts','objects'])drawings[field]=(page?.[field]||[]).filter(x=>!['tt-notes-body','tt-todo-extent'].includes(x.id)&&inside(x.y)).map(x=>({...clone(x),y:x.y-grid.top}));
 return {item:clone(item),relativeLevel:depth(items,item)-depth(items,root),drawings};})};
}
function pasteItems(note,afterId,payload,uid,kind='todo'){
 if((payload?.kind||'todo')!==kind)return 0;
 const minimum=kind==='shopping'?0:80;
 const items=note.lists[kind],target=items.find(x=>x.id===afterId);if(!target||!payload?.rows?.length||items.length+payload.rows.length>1000||depth(items,target)+Math.max(...payload.rows.map(x=>x.relativeLevel))>4)return 0;
 const clone=x=>JSON.parse(JSON.stringify(x)),ids=new Map(payload.rows.map(x=>[x.item.id,uid()]));let anchor=target.id;
 for(const entry of payload.rows){const spot=placeChild(items,note.pages,anchor,minimum);const page=spot.page;const copied={...clone(entry.item),id:ids.get(entry.item.id),parentId:ids.get(entry.item.parentId)||target.parentId||'',pageId:page.id,sheetY:spot.y};insert(items,copied,copied.parentId,anchor);anchor=copied.id;
 page.strokes||=[];for(const stroke of entry.drawings.strokes)page.strokes.push({...clone(stroke),id:uid(),points:stroke.points.map(p=>[p[0],p[1]+spot.y,...p.slice(2)])});
 for(const field of ['texts','objects']){page[field]||=[];for(const obj of entry.drawings[field])page[field].push({...clone(obj),id:uid(),y:obj.y+spot.y});}
 }
 return payload.rows.length;
}
function replaceItems(note,targetId,payload,uid,kind='shopping'){
 const target=note.lists?.[kind]?.find(item=>item.id===targetId);if(!target)return 0;
 const count=pasteItems(note,targetId,payload,uid,kind);if(!count)return 0;
 note.lists[kind]=removeRows(note.lists[kind],note.pages,targetId,kind==='shopping'?0:80);return count;
}
function insertBefore(note,targetId,uid,kind='shopping',noCheck=true){
 const target=note.lists?.[kind]?.find(item=>item.id===targetId),page=note.pages.find(p=>p.id===target?.pageId);if(!target||!page||note.lists[kind].length>=1000)return null;
 const y=paperRow(target.sheetY,page.canvas?.pitch,kind==='shopping'?0:80).top;
 editBand(note,page,y,1,true,kind==='shopping'?0:80);
 const item={id:uid(),text:'',done:false,noCheck:kind==='shopping'&&noCheck,parentId:target.parentId||'',pageId:page.id,sheetY:y,handwriting:false,...(target.style?{style:{...target.style}}:{})};
 note.lists[kind].splice(note.lists[kind].findIndex(x=>x.id===targetId),0,item);return item;
}
function formatDue(value){if(!date(value))return '期限';const d=new Date(value+'T12:00:00');return value.slice(5).replace('-','/')+'('+['日','月','火','水','木','金','土'][d.getDay()]+')';}
function propagateDue(items,id){const parent=items.find(x=>x.id===id);if(!parent)return 0;return setDue(items,parent.due,id);}
function headerDate(note){
 const options=normalizeOptions(note.todoOptions);if(options.date)return formatDue(options.date)+(options.dateUpdated?'(更新)':'');
 const match=String(note.title||'').match(/^(\d{4}-\d{2}-\d{2})/);
 if(match)return formatDue(match[1]);
 const d=new Date(note.createdAt);if(!Number.isFinite(d.getTime()))return '';
 return formatDue(d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'));
}
function setDue(items,value,parentId=''){
 const ids=parentId?subtree(items,parentId):null;let count=0;
 for(const item of items)if(ids?ids.has(item.id):!item.parentId){item.due=date(value);count++;}
 return count;
}
function paperRow(y,pitchMm=8.4,minimum=80){const pitch=(Number(pitchMm)||8.4)/210*1000;return {top:Math.max(0,Math.ceil((Math.max(minimum,Number.isFinite(Number(y))?Number(y):minimum)-.001)/pitch)*pitch),height:pitch};}
function placeChild(items,pages,parentId,minimum=80){
 const parent=items.find(x=>x.id===parentId);if(!parent)return null;
 const last=parent,page=pages.find(p=>p.id===parent.pageId);if(!page)return null;
 const row=paperRow(last.sheetY,page.canvas?.pitch,minimum),nextIndex=Math.round(row.top/row.height)+1,y=nextIndex*row.height;
 const following=items.filter(x=>x.pageId===page.id&&Math.round(paperRow(x.sheetY,page.canvas?.pitch,minimum).top/row.height)>=nextIndex);
 if(following.length){
  for(const item of following)item.sheetY=(Math.round(paperRow(item.sheetY,page.canvas?.pitch,minimum).top/row.height)+1)*row.height;
  page.strokes=(page.strokes||[]).map(stroke=>{
   if(!stroke.points?.length)return stroke;
   const middle=stroke.points.reduce((sum,p)=>sum+p[1],0)/stroke.points.length;
   return middle>=y-.001?{...stroke,points:stroke.points.map(p=>[p[0],p[1]+row.height,...p.slice(2)])}:stroke;
  });
  for(const t of page.texts||[])if(t.id!=='tt-notes-body'&&t.y>=y-.001)t.y+=row.height;
  for(const o of page.objects||[])if(o.y>=y-.001)o.y+=row.height;
 }
 const bottom=Math.max(y+row.height,...items.filter(x=>x.pageId===page.id).map(x=>paperRow(x.sheetY,page.canvas?.pitch,minimum).top+row.height));
 page.texts||=[];let extent=page.texts.find(t=>t.id==='tt-todo-extent');
 if(!extent){extent={id:'tt-todo-extent',text:'',x:0,y:bottom,width:1,size:1};page.texts.push(extent);}else extent.y=bottom;
 return {page,y};
}
function removeRows(items,pages,id,minimum=80){
 const ids=subtree(items,id);
 for(const page of pages){
  const bands=[...new Set(items.filter(x=>ids.has(x.id)&&x.pageId===page.id).map(x=>paperRow(x.sheetY,page.canvas?.pitch,minimum).top))].sort((a,b)=>a-b),height=paperRow(80,page.canvas?.pitch).height;
  if(!bands.length)continue;
  const removed=y=>bands.some(top=>y>=top-.001&&y<top+height-.001),shift=y=>bands.filter(top=>top+height<=y+.001).length*height;
  for(const item of items)if(!ids.has(item.id)&&item.pageId===page.id)item.sheetY-=shift(paperRow(item.sheetY,page.canvas?.pitch,minimum).top);
  page.strokes=(page.strokes||[]).flatMap(stroke=>{const points=stroke.points||[];if(!points.length)return [stroke];const y=points.reduce((v,p)=>v+p[1],0)/points.length;if(removed(y))return [];const dy=shift(y);return [{...stroke,points:points.map(p=>[p[0],p[1]-dy,...p.slice(2)])}];});
  for(const field of ['texts','objects'])page[field]=(page[field]||[]).flatMap(obj=>{if(obj.id==='tt-notes-body')return [obj];if(obj.id==='tt-todo-extent')return [{...obj,y:Math.max(80,obj.y-bands.length*height)}];if(removed(obj.y))return [];return [{...obj,y:obj.y-shift(obj.y)}];});
 }
 return items.filter(x=>!ids.has(x.id));
}
function carryOver(source,target,rootIds,uid,options={}){
 const original=normalize(source.lists).todo,keep=new Set(rootIds);if(options.includeChildren!==false)for(const id of rootIds)for(const child of subtree(original,id))keep.add(child);
 const chosen=original.filter(x=>keep.has(x.id)&&(options.excludeDone===false||!x.done));if(!chosen.length)return 0;
 target.lists=normalize(target.lists);if(target.lists.todo.length+chosen.length>1000)return 0;
 const clone=x=>JSON.parse(JSON.stringify(x)),ids=new Map(chosen.map(x=>[x.id,uid()])),canvas=clone(target.pages.at(-1)?.canvas||source.pages[0]?.canvas||{}),pitch=paperRow(80,canvas.pitch),height=window.SumiCanvas.geometry(canvas).h,perPage=window.SumiCanvas.settings(canvas).mode==='infinite'?chosen.length:Math.max(1,Math.floor((height-pitch.top+.02)/pitch.height));
 if(target.pages.length+Math.ceil(chosen.length/perPage)>200)return 0;let page,y;
 for(const [i,item] of chosen.entries()){
  if(i%perPage===0){page={id:uid(),canvas:clone(canvas),strokes:[],texts:[],objects:[]};target.pages.push(page);y=pitch.top;}
  const old=source.pages.find(p=>p.id===(item.pageId||source.pages[0]?.id)),row=paperRow(item.sheetY,old?.canvas?.pitch),inRow=v=>v>=row.top-.001&&v<row.top+row.height-.001,dy=y-row.top;
  for(const stroke of old?.strokes||[])if(stroke.points?.length&&inRow(stroke.points.reduce((n,p)=>n+p[1],0)/stroke.points.length))page.strokes.push({...clone(stroke),id:uid(),points:stroke.points.map(p=>[p[0],p[1]+dy,...p.slice(2)])});
  for(const field of ['texts','objects'])for(const obj of old?.[field]||[])if(!['tt-notes-body','tt-todo-extent'].includes(obj.id)&&inRow(obj.y))page[field].push({...clone(obj),id:uid(),y:obj.y+dy});
  let parent=item.parentId;while(parent&&!ids.has(parent))parent=original.find(x=>x.id===parent)?.parentId||'';
  target.lists.todo.push({...clone(item),id:ids.get(item.id),parentId:ids.get(parent)||'',pageId:page.id,sheetY:y});y+=pitch.height;
 }
 const used=new Set(target.pages.flatMap(p=>(p.objects||[]).flatMap(o=>[o.asset?.id,o.sourceAsset?.id])).filter(Boolean));if(source.attachments?.length){target.attachments||=[];for(const asset of source.attachments)if(used.has(asset.id)&&!target.attachments.some(x=>x.id===asset.id))target.attachments.push(clone(asset));}
 target.listView='todo';target.listsVersion=3;return chosen.length;
}
function importAt(source,target,rootIds,uid,options={}){
 const clone=x=>JSON.parse(JSON.stringify(x)),draft=clone(target),original=normalize(source.lists).todo,keep=new Set(rootIds),capacityError=()=>draft.pages.some(p=>(p.objects?.length||0)>60||(p.strokes?.length||0)>20000||(p.texts?.length||0)>1000)?{error:'1ページの図・手書き・文字枠の上限を超えます。新しいページなど別の取り込み先を選んでください'}:null;if(options.includeChildren!==false)for(const id of rootIds)for(const child of subtree(original,id))keep.add(child);
 const chosen=original.filter(x=>keep.has(x.id)&&(options.excludeDone===false||!x.done));if(!chosen.length)return {error:'取り込む項目がありません'};
 if(options.relation==='newpage'){const first=draft.pages.length;if(!carryOver(source,draft,rootIds,uid,options))return {error:'ページ数・項目数の上限を超えています'};const error=capacityError();if(error)return error;draft.pageIndex=first;return {note:draft,count:chosen.length};}
 draft.lists=normalize(draft.lists);const items=draft.lists.todo,anchor=items.find(x=>x.id===options.targetId),child=options.relation==='child';if(options.relation!=='end'&&!anchor)return {error:'取り込み先の項目を選んでください'};
 if(items.length+chosen.length>1000)return {error:'ToDoは1つのメモに1000項目までです'};
 const parentId=anchor?(child?anchor.id:anchor.parentId||''):'',baseLevel=parentId?depth(items,items.find(x=>x.id===parentId))+1:0,ids=new Map(chosen.map(x=>[x.id,uid()])),parents=new Map();
 for(const item of chosen){let parent=item.parentId;while(parent&&!ids.has(parent))parent=original.find(x=>x.id===parent)?.parentId||'';parents.set(item.id,parent);}
 const relativeLevel=item=>{let level=0,parent=parents.get(item.id),seen=new Set();while(parent&&!seen.has(parent)){seen.add(parent);level++;parent=parents.get(parent);}return level;};if(chosen.some(item=>baseLevel+relativeLevel(item)>4))return {error:'取り込み後の階層が5階層を超えます。別の取り込み先を選んでください'};
 const order=new Map(draft.pages.map((p,i)=>[p.id,i])),ordered=[...items].sort((a,b)=>(order.get(a.pageId)-order.get(b.pageId))||a.sheetY-b.sheetY),branch=anchor?subtree(items,anchor.id):new Set(),after=anchor?ordered.filter(item=>branch.has(item.id)).at(-1):ordered.at(-1),page=draft.pages.find(p=>p.id===after?.pageId)||draft.pages[draft.pageIndex||0]||draft.pages[0],grid=paperRow(after?.sheetY??80,page.canvas?.pitch,80),y=after?grid.top+grid.height:paperRow(80,page.canvas?.pitch,80).top;
 editBand(draft,page,y,chosen.length,true,80);page.strokes||=[];page.texts||=[];page.objects||=[];
 for(const [i,item] of chosen.entries()){
  const top=y+i*grid.height,old=source.pages.find(p=>p.id===(item.pageId||source.pages[0]?.id)),from=paperRow(item.sheetY,old?.canvas?.pitch,80),inside=value=>value>=from.top-.001&&value<from.top+from.height-.001,dy=top-from.top;
  items.push({...clone(item),id:ids.get(item.id),parentId:ids.get(parents.get(item.id))||parentId,pageId:page.id,sheetY:top});
  for(const stroke of old?.strokes||[])if(stroke.points?.length&&inside(stroke.points.reduce((sum,p)=>sum+p[1],0)/stroke.points.length))page.strokes.push({...clone(stroke),id:uid(),points:stroke.points.map(p=>[p[0],p[1]+dy,...p.slice(2)])});
  for(const field of ['texts','objects'])for(const object of old?.[field]||[])if(!['tt-notes-body','tt-todo-extent'].includes(object.id)&&inside(object.y))page[field].push({...clone(object),id:uid(),y:object.y+dy});
 }
 items.sort((a,b)=>(order.get(a.pageId)-order.get(b.pageId))||a.sheetY-b.sheetY);draft.lists.todo=normalize({todo:items}).todo;
 const used=new Set(draft.pages.flatMap(p=>(p.objects||[]).flatMap(o=>[o.asset?.id,o.sourceAsset?.id])).filter(Boolean));draft.attachments||=[];for(const asset of source.attachments||[])if(used.has(asset.id)&&!draft.attachments.some(x=>x.id===asset.id))draft.attachments.push(clone(asset));
 const moved=migrateOverflow(draft,()=>uid());if(moved.error)return moved;const error=capacityError();if(error)return error;draft.pageIndex=Math.max(0,draft.pages.findIndex(p=>p.id===page.id));draft.listView='todo';draft.listsVersion=3;return {note:draft,count:chosen.length};
}

function shiftLine(items,page,at,delta){
 for(const item of items)if(item.pageId===page.id&&item.sheetY>=at-.001)item.sheetY+=delta;
 for(const stroke of page.strokes||[])if(stroke.points?.length&&stroke.points.reduce((n,p)=>n+p[1],0)/stroke.points.length>=at-.001)stroke.points=stroke.points.map(p=>[p[0],p[1]+delta,...p.slice(2)]);
 for(const field of ['texts','objects'])for(const obj of page[field]||[])if(obj.id!=='tt-notes-body'&&obj.y>=at-.001)obj.y+=delta;
}

// A physical row edit also works on an empty row. All following paper content
// shifts by exactly the same ruled distance, in a single history transaction.
function editBand(note,page,at,count=1,insert=false,minimum=80){
 const height=paperRow(at,page.canvas?.pitch,minimum).height,top=paperRow(at,page.canvas?.pitch,minimum).top,bottom=top+height*count,delta=(insert?1:-1)*height*count;
 const inside=y=>!insert&&y>=top-.001&&y<bottom-.001,shift=y=>y>=(insert?top:bottom)-.001?delta:0;
 for(const kind of ['todo','shopping']){
  const items=note.lists?.[kind]||[],removed=new Map(items.filter(x=>x.pageId===page.id&&inside(x.sheetY)).map(x=>[x.id,x]));
  for(const item of items){while(removed.has(item.parentId))item.parentId=removed.get(item.parentId).parentId||'';if(item.pageId===page.id&&!removed.has(item.id))item.sheetY+=shift(item.sheetY);}
  if(note.lists)note.lists[kind]=items.filter(x=>!removed.has(x.id));
 }
 page.strokes=(page.strokes||[]).flatMap(stroke=>{if(!stroke.points?.length)return [stroke];const y=stroke.points.reduce((sum,p)=>sum+p[1],0)/stroke.points.length;if(inside(y))return [];const dy=shift(y);return dy?[{...stroke,points:stroke.points.map(p=>[p[0],p[1]+dy,...p.slice(2)])}]:[stroke];});
 for(const key of ['texts','objects'])page[key]=(page[key]||[]).flatMap(obj=>{if(obj.id==='tt-notes-body')return [obj];if(obj.id==='tt-todo-extent')return [{...obj,y:Math.max(minimum,obj.y+delta)}];if(inside(obj.y))return [];return [{...obj,y:obj.y+shift(obj.y)}];});
 return top;
}

// Work in integer ruled-line indices. Floating-point millimetres must never
// decide whether the next row belongs to an insertion or to the next page.
function migrateOverflow(note,makeId){
 const C=window.SumiCanvas,plans=[],used=new Set(note.pages.map(p=>p.id));let changed=false,total=note.pages.length;
 const extent=page=>page.texts?.some(t=>t.id==='tt-todo-extent');
 const protectedPage=page=>!!page.background||page.texts?.some(t=>t.id==='tt-notes-body'&&t.text);
 const compatible=(a,b)=>{const x=C.geometry(a.canvas),y=C.geometry(b.canvas);return C.settings(b.canvas).mode==='page'&&x.w===y.w&&x.h===y.h&&C.settings(a.canvas).pitch===C.settings(b.canvas).pitch;};
 for(let index=0;index<note.pages.length;index++){
  const first=note.pages[index],kind=note.listView==='shopping'||note.lists?.shopping?.some(x=>x.pageId===first.id)?'shopping':'todo',items=note.lists?.[kind]||[];
  if(!items.some(x=>x.pageId===first.id)&&!extent(first)||C.settings(first.canvas).mode!=='page')continue;
  const minimum=kind==='shopping'?0:80,grid=paperRow(minimum,first.canvas?.pitch,minimum),capacity=Math.max(1,Math.floor((C.geometry(first.canvas).h-grid.top+.02)/grid.height)),pages=[first];
  // Old automatic continuations have an extent marker. Explicit new pages and
  // pages containing a separate document/body remain independent.
  while(index+1<note.pages.length){const next=note.pages[index+1],last=pages.at(-1);
   if(next.listPageBreakBefore==='hard'||protectedPage(next)||!compatible(first,next)||Object.entries(note.lists||{}).some(([k,rows])=>k!==kind&&rows.some(x=>x.pageId===next.id)))break;
   if(!(next.listPageBreakBefore==='soft'||extent(last)&&extent(next)))break;
   pages.push(next);index++;
  }
  let base=0,last=-1;const moves=[];
  for(const page of pages){const rows=items.filter(x=>x.pageId===page.id).sort((a,b)=>a.sheetY-b.sheetY);
   for(const item of rows){const oldTop=paperRow(item.sheetY,page.canvas?.pitch,minimum).top,at=Math.max(base+(page===first?0:Number(page.listGapBefore)||0)+Math.round((oldTop-grid.top)/grid.height),last+1);last=at;
    moves.push({item,from:page,oldTop,at,to:Math.floor(at/capacity),top:grid.top+(at%capacity)*grid.height});
   }base=last+1;
  }
  const count=Math.max(1,Math.ceil((last+1)/capacity));total+=Math.max(0,count-pages.length);
  if(total>300)return {error:'300ページを超えるため、用紙外のToDoを分割できません。元データは保持しています'};
  if(count===pages.length&&moves.every(m=>pages[m.to]===m.from&&Math.abs(m.top-m.oldTop)<.001))continue;
  plans.push({pages,moves,count,grid,kind});
 }
 // Repacking must not exceed the limits enforced by note normalization.
 // Validate every plan before mutating any row or attached drawing.
 for(const {pages,moves,count,grid} of plans){const totals=Array.from({length:count},()=>({strokes:0,texts:1,objects:0}));
  for(const [index,page] of pages.entries()){const rows=moves.filter(m=>m.from===page);for(const field of ['strokes','texts','objects'])for(const obj of page[field]||[]){if(obj.id==='tt-todo-extent')continue;
   const y=field==='strokes'&&obj.points?.length?obj.points.reduce((sum,p)=>sum+p[1],0)/obj.points.length:obj.y,row=obj.id==='tt-notes-body'?null:rows.find(m=>y>=m.oldTop-.001&&y<m.oldTop+grid.height-.001),to=row?row.to:index;
   if(to<count)totals[to][field]++;
  }}
  if(totals.some(t=>t.strokes>20000||t.objects>60||t.texts>1000))return {error:'1ページの図・手書き・文字枠の上限を超えるため、自動配置を保留しました。元の内容は保持しています'};
 }
 for(const plan of plans){const {pages,moves,count,grid,kind}=plan,first=pages[0],targets=pages.slice(0,count);let serial=0;
  while(targets.length<count){let id;do{id=makeId(first.id,++serial);}while(used.has(id));used.add(id);targets.push({id,canvas:JSON.parse(JSON.stringify(first.canvas)),listPageBreakBefore:'soft',strokes:[],texts:[],objects:[]});}
  // Snapshot locations before moving anything: every drawing travels exactly
  // once with its physical row, including rows crossing a page boundary.
  const drawings=[];
  for(const page of pages){const onPage=moves.filter(m=>m.from===page);for(const field of ['strokes','texts','objects']){
    const keep=[];for(const obj of page[field]||[]){if(obj.id==='tt-todo-extent')continue;
     const y=field==='strokes'&&obj.points?.length?obj.points.reduce((sum,p)=>sum+p[1],0)/obj.points.length:obj.y;
     const row=obj.id==='tt-notes-body'?null:onPage.find(m=>y>=m.oldTop-.001&&y<m.oldTop+grid.height-.001);
     if(!row){keep.push(obj);continue;}const dy=row.top-row.oldTop,target=targets[row.to];
     drawings.push({target,field,value:!dy?obj:field==='strokes'?{...obj,points:obj.points.map(p=>[p[0],p[1]+dy,...p.slice(2)])}:{...obj,y:obj.y+dy}});
    }page[field]=keep;
   }
  }
  for(const {target,field,value} of drawings)(target[field]||=[]).push(value);
  for(const move of moves){move.item.pageId=targets[move.to].id;move.item.sheetY=move.top;}
  let previousAt=-1;
  for(const [i,page] of targets.entries()){
   if(i)page.listPageBreakBefore='soft';
   const assigned=moves.filter(m=>m.to===i);
   if(i&&assigned.length){const missing=Math.max(0,assigned[0].at-previousAt-1-Math.round((assigned[0].top-grid.top)/grid.height));if(missing)page.listGapBefore=missing;else delete page.listGapBefore;}else delete page.listGapBefore;
   if(assigned.length)previousAt=assigned.at(-1).at;
   const rows=note.lists[kind].filter(x=>x.pageId===page.id);page.texts||=[];page.texts.push({id:'tt-todo-extent',text:'',x:0,y:Math.max(grid.top,...rows.map(x=>x.sheetY+grid.height)),width:1,size:1});
  }
  // Keep any page with independent ink or objects; only empty automatic
  // continuations disappear. Manual boundaries are never part of this plan.
  const keep=pages.slice(count).filter(p=>protectedPage(p)||p.strokes?.length||p.objects?.length||p.texts?.some(t=>t.id!=='tt-todo-extent'&&t.text)||Object.values(note.lists||{}).some(rows=>rows.some(x=>x.pageId===p.id)));
  for(const page of keep)page.listPageBreakBefore='hard';
  const at=note.pages.indexOf(first);note.pages.splice(at,pages.length,...targets,...keep);changed=true;
 }
 note.pageIndex=Math.max(0,Math.min(note.pageIndex||0,note.pages.length-1));return {changed};
}

function preview(note,page){
 const shopping=listKind(note)==='shopping',items=note.lists?.[shopping?'shopping':'todo']||[],rows=items.filter(item=>item.pageId===page.id);if(!rows.length)return null;
 const C=window.SumiCanvas,g=C.geometry(page.canvas),options=normalizeOptions(note.todoOptions),layer=document.createElement('div');layer.className='flow-list-view';layer.setAttribute('aria-hidden','true');
 if(!shopping&&!note.todoHeaderHidden){const head=document.createElement('div');head.className='flow-list-head';head.textContent=headerDate(note)+' ToDo';Object.assign(head.style,{left:'20px',top:'0px',height:paperRow(80,page.canvas?.pitch,80).height+'px'});layer.append(head);}
 for(const item of rows){const level=depth(items,item),grid=paperRow(item.sheetY,page.canvas?.pitch,shopping?0:80),row=document.createElement('div');row.className='flow-list-row';Object.assign(row.style,{left:(20+level*12)+'px',top:grid.top+'px',width:(g.w-40-level*12)+'px',height:grid.height+'px',background:item.priority?'#fff69a':!shopping&&options.colors[level]||'transparent'});
  const check=document.createElement('span');check.className='flow-list-check';check.textContent=item.noCheck?'':item.done?'☑':'☐';const text=document.createElement('span');text.className='flow-list-text';text.textContent=(shopping?'':['■','◯','・','▫','-'][level]+' ')+(item.text||'');applyStyle(text,item);if(item.noCheck)row.classList.add('list-text-row');row.append(check,text);
  if(!shopping&&item.due){const due=document.createElement('span');due.className='flow-list-due';due.textContent=formatDue(item.due);row.append(due);}layer.append(row);
 }return layer;
}

function init(h){
 const canEdit=()=>!!h.todoMode();
 const $=id=>document.getElementById(id),panel=document.createElement('section');panel.id='list-input-panel';panel.className='todo-on-paper';panel.hidden=true;$('paper').append(panel);
 for(const type of ['pointerdown','pointerup','mousedown','mouseup','click','touchstart'])panel.addEventListener(type,e=>{if(canEdit()&&e.target.closest('button,input,label,summary')){h.pause?.();e.stopPropagation();}});
 const dismissOtherMenus=e=>{for(const menu of panel.querySelectorAll('.todo-head-more[open],.todo-row-actions[open]'))if(!menu.contains(e.target))menu.open=false;};
 for(const type of ['pointerdown','focusin','click'])document.addEventListener(type,dismissOtherMenus,true);
 const modeMenu=document.createElement('details');modeMenu.id='list-mode-menu';modeMenu.className='workspace-menu list-mode-menu';
 const modeButton=document.createElement('summary');modeButton.id='list-mode-other';modeButton.setAttribute('aria-label','その他の入力モード');modeButton.innerHTML='<span class="list-mode-heading">その他</span><span aria-hidden="true">▼</span>';
 const modeOptions=document.createElement('div');modeOptions.className='workspace-menu-panel';
 for(const [kind,label,short] of [['todo','Todo入力','ToDo'],['shopping','ﾁｪｯｸﾘｽﾄ','ﾁｪｯｸ']]){const b=document.createElement('button');b.type='button';b.id='list-mode-'+kind;b.setAttribute('aria-label',kind==='todo'?'Todo入力':'チェックリスト');const span=document.createElement('span');span.className='list-mode-label';const longLabel=document.createElement('span');longLabel.className='list-label-full';longLabel.textContent=label;const shortLabel=document.createElement('span');shortLabel.className='list-label-short';shortLabel.textContent=short;span.append(longLabel,shortLabel);const icon=document.createElement('span');icon.className='list-mode-icon';icon.setAttribute('aria-hidden','true');icon.innerHTML='<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7 12 3 3 7-7"/></svg>';b.append(icon,span);b.onclick=()=>{modeMenu.open=false;h.open(kind);};modeOptions.append(b);}
 modeMenu.append(modeButton,modeOptions);const modes=document.querySelector('.input-mode-switch');modes.insertBefore(modeMenu,modes.querySelector('#content-object-tools'));
 const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text)x.textContent=text;if(cls)x.className=cls;return x;};
 const button=(label,action)=>{const b=el('button',label);b.type='button';b.onclick=action;return b;};
 const dots=target=>{target.classList.add('todo-dots-button');target.innerHTML='<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="3" cy="9" r="0.75"/><circle cx="9" cy="9" r="0.75"/><circle cx="15" cy="9" r="0.75"/></svg>';};
 let lastPage='',lastNote='';let formatBar=null,formatTarget=null;let itemClipboard=null;let batchState=null;let activeItemId=null;let activeSheetY=80;let lineClipboard=null;
 function normalPage(){const n=h.current();if(!n)return;n.todoHeaderHidden=true;n.listView='';h.changed(n);h.open('ink');}
 function updateToolbar(){
  const lines=document.querySelector('.line-edit-menu');if(!lines)return;
  if(!formatBar){
   formatBar=el('div',null,'body-format-row list-format-row');formatBar.id='list-format-controls';formatBar.setAttribute('aria-label','ToDo・チェックリストの文字書式');
   const target=el('select');target.id='list-format-target';target.setAttribute('aria-label','書式を変更する行');for(const [value,label] of [['row','選択行'],['all','全行']]){const o=el('option',label);o.value=value;target.append(o);}target.value='row';target.onchange=refreshFormat;formatBar.append(target);
   const size=el('select');size.id='list-text-size';size.setAttribute('aria-label','行の文字サイズ');for(const value of [0,12,16,18,20,23,26,28,32,40,48,60,72]){const o=el('option',value?value+'px':'標準');o.value=String(value);size.append(o);}size.onchange=()=>format('size',Number(size.value)||23);formatBar.append(size);
   for(const [key,label] of [['color','文字色'],['highlight','背景色']]){const group=el('label',label),field=el('input');field.type='color';field.id='list-text-'+key;field.setAttribute('aria-label',label);field.onchange=()=>format(key,field.value);group.append(field);formatBar.append(group);if(key==='highlight')formatBar.append(button('背景解除',()=>format('highlight','')));}
   for(const [key,label,name] of [['bold','B','太字'],['italic','I','斜体'],['underline','U','下線']]){const b=button(label,()=>format(key,b.getAttribute('aria-pressed')!=='true'));b.id='list-text-'+key;b.className='text-format '+key;b.setAttribute('aria-label',name);formatBar.append(b);}
   const normal=button('通常ページ',normalPage);normal.id='list-normal-page';normal.title='通常ページに戻す';const sync=button('移動・連携',async()=>{
     try{const tasks=await import('./task-link.js?v=rc53');tasks.open(h)}
     catch(e){h.notify('ToDo連携を開けません。'+e.message)}
   });
   sync.id='task-link-button';formatBar.prepend(sync);formatBar.append(normal);$('input-dock')?.append(formatBar);
  }
  formatBar.hidden=!canEdit();if(!canEdit())return;
  const parent=globalThis.TTWideToolbar?.active()?$('wide-mode-tools'):$('input-dock');if(parent&&formatBar.parentElement!==parent)parent.append(formatBar);
  const normal=$('list-normal-page');normal.before(lines);
  if(window.TTStorage?.getItem('googleAuto:'+h.current()?.id))import('./task-link.js?v=rc53').then(m=>m.displayAuto(h)).catch(()=>{});
  else $('task-link-button').textContent='移動・連携';
  $('task-link-button').hidden=listKind(h.current())!=='todo';refreshFormat();
 }
 function refreshFormat(){
  if(!formatBar||formatBar.hidden)return;const n=h.current(),items=n?.lists?.[listKind(n)]||[],item=items.find(x=>x.id===activeItemId),style=normalizeStyle(item?.style);
  formatTarget=item?.id||null;
  $('list-text-size').value=String(style.size||0);$('list-text-color').value=style.color||'#213a55';$('list-text-highlight').value=style.highlight||'#ffffff';
  for(const key of ['bold','italic','underline'])$('list-text-'+key).setAttribute('aria-pressed',String(style[key]??(key==='bold'&&listKind(n)==='todo'&&item&&!depth(items,item))));
  // Never offer a size that would be clipped by the current ruled line.
  const pages=$('list-format-target').value==='all'?n.pages:[n.pages[n.pageIndex]],max=Math.min(...pages.map(p=>paperRow(0,p.canvas?.pitch,0).height*.8));
  for(const o of $('list-text-size').children)o.disabled=Number(o.value)>max;
 }
 function format(key,value){
  const n=h.current();if(!n||!canEdit())return false;const items=n.lists[listKind(n)],rows=$('list-format-target').value==='all'?items:items.filter(x=>x.id===formatTarget);
  if(!rows.length){h.notify?.('書式を変更する行をタップするか、「全行」を選んでください');return false;}
  const before=h.beforeListDelete?.();for(const item of rows){item.style=normalizeStyle({...item.style,[key]:value});const row=panel.querySelector('[data-item="'+item.id+'"] .todo-paper-text');if(row)applyStyle(row,item);}h.afterListDelete?.(before);h.changed(n);refreshFormat();return true;
 }
 const selectPaperRow=e=>{if(!batchState)return;const row=e.target.closest('.todo-paper-row');if(!row)return;e.preventDefault();e.stopImmediatePropagation();if(e.type==='click'){const id=row.dataset.item;batchState.chosen.has(id)?batchState.chosen.delete(id):batchState.chosen.add(id);batchState.refresh();}};
 panel.addEventListener('pointerdown',selectPaperRow,true);panel.addEventListener('click',selectPaperRow,true);
 let blankTap=null;
 $('paper').addEventListener('pointerdown',event=>{if(!canEdit()||event.target.closest('input,button,label,summary'))return;blankTap={id:event.pointerId,x:event.clientX,y:event.clientY};},true);
 $('paper').addEventListener('pointerup',event=>{const tap=blankTap;blankTap=null;if(!tap||tap.id!==event.pointerId||Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>6)return;const g=h.geometry(),rect=$('ink-canvas').getBoundingClientRect(),page=h.current().pages[h.current().pageIndex],minimum=h.current().listView==='shopping'?0:80,y=g.y+(event.clientY-rect.top)*g.w/rect.width/g.zoom;activeSheetY=paperRow(Math.floor(y/paperRow(0,page.canvas?.pitch,0).height)*paperRow(0,page.canvas?.pitch,0).height,page.canvas?.pitch,minimum).top;activeItemId=null;showLineGuide();},true);
 $('paper').addEventListener('pointercancel',()=>blankTap=null,true);
 function showLineGuide(){panel.querySelector('.todo-line-guide')?.remove();const guide=document.createElement('div');guide.className='todo-line-guide';guide.style.top=activeSheetY+'px';guide.style.height=paperRow(activeSheetY,h.current()?.pages[h.current().pageIndex]?.canvas?.pitch,0).height+'px';panel.append(guide);}
 function layout(){if(panel.hidden)return;const g=h.geometry(),rect=$('ink-canvas').getBoundingClientRect(),scale=rect.width/g.w*g.zoom;panel.style.width=g.w+'px';panel.style.transform='translate('+(-g.x*scale)+'px,'+(-g.y*scale)+'px) scale('+scale+')';
 const page=h.current().pages[h.current().pageIndex],pitch=page.canvas?.pitch||8.4;const header=panel.querySelector('.todo-paper-head');if(header){header.style.left='20px';header.style.width=(g.w-40)+'px';header.style.top='0px';header.style.height=paperRow(80,pitch).height+'px';header.style.setProperty('--todo-header-height',paperRow(80,pitch).height+'px');}
 for(const row of panel.querySelectorAll('.todo-paper-row')){const level=Number(row.dataset.level)||0;row.style.left=(20+level*12)+'px';row.style.width=Math.max(100,g.w-40-level*12)+'px';const grid=paperRow(Number(row.dataset.sheetY),pitch,panel.classList.contains('shopping-checklist')?0:80);row.style.top=grid.top+'px';row.style.height=grid.height+'px';row.style.setProperty('--todo-row-height',grid.height+'px');}
}
 function render(mode){
  if(batchState&&(batchState.noteId!==h.current()?.id||!h.todoMode()))batchState.close(false);
  // A delayed ToDo action must not open its editor over another memo.
  const n=h.current(),enabled=!!n&&['todo','shopping','ink'].includes(mode)&&(h.todoMode()||n.lists?.todo?.length||n.lists?.shopping?.length);
  panel.hidden=!enabled;modeButton.setAttribute('aria-pressed',String(!!enabled&&h.todoMode()));panel.classList.toggle('todo-controls-active',canEdit());if(!enabled){lastPage='';lastNote=n?.id||'';return;}
  n.todoOptions=normalizeOptions(n.todoOptions);n.lists=normalize(n.lists);const shopping=listKind(n)==='shopping',kind=shopping?'shopping':'todo';let items=n.lists[kind];panel.classList.toggle('shopping-checklist',shopping);panel.classList.toggle('todo-hide-priority',!shopping&&n.todoOptions.hidePriority);let p=n.pages[n.pageIndex];if(lastNote!==n.id){activeItemId=null;activeSheetY=shopping?0:80;}lastPage=p.id;lastNote=n.id;
  let migrated=false,nextY=shopping?0:80;

  const gridRow=(y,pitch)=>paperRow(y,pitch,shopping?0:80);
  for(const item of items){if(!item.pageId){item.pageId=n.pages[0].id;migrated=true;}if(item.sheetY===null){item.sheetY=nextY;migrated=true;}if(item.pageId===n.pages[0].id)nextY=Math.max(nextY,item.sheetY+72);
   if(item.ink?.length){const page=n.pages.find(p=>p.id===item.pageId);if(page){for(const [i,points] of item.ink.entries()){const id='todo-ink-'+item.id+'-'+i;if(!page.strokes.some(s=>s.id===id))page.strokes.push({id,tool:'pen',color:'#213a55',size:3,points:points.map(q=>[130+q[0]*.43,item.sheetY+12+q[1]*.44,.5])});}item.ink=[];migrated=true;}}
  }
  const reflow=migrateOverflow(n,()=>h.uid());migrated||=!!reflow.changed;p=n.pages[n.pageIndex];lastPage=p.id;if(migrated)h.changed(n);
  panel.replaceChildren();const head=el('div',null,'todo-paper-head'),summary=el('span',items.filter(x=>!x.noCheck&&x.done).length+' / '+items.filter(x=>!x.noCheck).length+' 完了');const heading=el('strong',headerDate(n)+(shopping?' 買い物':' ToDo'));heading.hidden=summary.hidden=!!n.todoHeaderHidden;head.append(heading,summary);if(!shopping){const dateLabel=el('label',null,'todo-header-date'),dateField=el('input');dateLabel.title='ToDoの日付を変更';dateField.type='date';dateField.setAttribute('aria-label','ToDoの日付');const created=new Date(n.createdAt);dateField.value=n.todoOptions.date||String(n.title||'').match(/^\d{4}-\d{2}-\d{2}/)?.[0]||created.getFullYear()+'-'+String(created.getMonth()+1).padStart(2,'0')+'-'+String(created.getDate()).padStart(2,'0');const previousDate=dateField.value;dateField.disabled=!canEdit();dateLabel.append(el('span',headerDate(n)),dateField);dateLabel.onclick=()=>{if(!canEdit())return;try{dateField.showPicker?.();}catch{dateField.focus();}};dateField.onchange=()=>{if(!dateField.value||!dateField.checkValidity()||dateField.value===previousDate)return;n.todoOptions.date=dateField.value;n.todoOptions.dateUpdated=true;save();render('todo');h.refresh();};heading.replaceChildren(dateLabel,document.createTextNode(' ToDo'));}head.hidden=shopping||!!n.todoHeaderHidden&&!canEdit();const more=el('details',null,'todo-head-more'),moreLabel=el('summary','⋯');moreLabel.setAttribute('aria-label','ToDoの操作');dots(moreLabel);more.append(moreLabel);const menu=el('div',null,'todo-head-menu');more.append(menu);menu.append(button('通常ページに戻す',normalPage));panel.append(head);
  const save=()=>{h.changed(n);if(!shopping)window.dispatchEvent(new CustomEvent('tt-todo-save',{detail:n.id}));summary.textContent=items.filter(x=>!x.noCheck&&x.done).length+' / '+items.filter(x=>!x.noCheck).length+' 完了';};
  const editSelected=()=>{
   if(batchState)return;const dialog=el('aside',null,'todo-batch-dock'),chosen=new Set(),count=el('span','0件選択'),settings=el('div',null,'todo-batch-settings');dialog.setAttribute('aria-label','選択した行の一括設定');
   const select=values=>{const x=el('select');for(const [value,label] of values){const o=el('option',label);o.value=value;x.append(o);}return x;};
   const dueMode=select([['keep','変更しない'],['set','期限を設定'],['clear','期限を解除']]),dueDate=el('input'),priority=select([['keep','変更しない'],['on','優先にする'],['off','優先を解除']]),level=select([['keep','変更しない'],...LEVEL_NAMES.map((name,i)=>[String(i),name])]);dueDate.type='date';dueDate.required=true;dueDate.hidden=true;dueDate.setAttribute('aria-label','一括設定する期限');dueMode.onchange=()=>{dueDate.hidden=dueMode.value!=='set';};
   for(const [name,control] of [['期限',dueMode],['優先',priority],['階層',level]]){const label=el('label',name);label.append(control);settings.append(label);}settings.append(dueDate);
   const refreshCount=()=>{count.textContent=chosen.size+'件選択';apply.disabled=!chosen.size;for(const row of panel.querySelectorAll('.todo-paper-row')){const selected=chosen.has(row.dataset.item);row.classList.toggle('todo-batch-selected',selected);const check=row.querySelector('input[type=checkbox]');if(check){check.checked=selected;check.setAttribute('aria-label','一括設定の対象に選択');}}};
   const setAll=value=>{chosen.clear();if(value)for(const item of n.lists.todo)chosen.add(item.id);refreshCount();};
   const bar=el('div',null,'todo-batch-bar');bar.append(button('全選択',()=>setAll(true)),button('選択解除',()=>setAll(false)),count);
   const close=(redraw=true)=>{dialog.remove();batchState=null;panel.classList.remove('todo-batch-selecting');document.body.classList.remove('todo-batch-active');if(redraw)render('todo');},error=el('p',null,'todo-batch-error'),apply=button('選択項目に適用',()=>{
    if(h.current()!==n){error.textContent='メモが更新されました。一度閉じて選び直してください。';return;}const options={};if(dueMode.value==='set'){if(!dueDate.value||!dueDate.checkValidity()){dueDate.reportValidity();return;}options.due=dueDate.value;}if(dueMode.value==='clear')options.due='';if(priority.value!=='keep')options.priority=priority.value==='on';if(level.value!=='keep')options.level=Number(level.value);
    if(!Object.keys(options).length){error.textContent='変更する設定を選んでください。';return;}
    const result=bulkItems(n.lists.todo,n.pages,[...chosen],options);if(!result){error.textContent='階層を変更できない項目があります。親項目の位置と、子項目を含め5階層以内か確認してください。変更は適用していません。';return;}
    const before=h.beforeListDelete?.();n.lists.todo=result;items=result;h.afterListDelete?.(before);save();close();render('todo');h.refresh();
   });apply.disabled=true;
   dialog.append(el('strong','メモの行をタップして選択'),bar,settings,error,button('キャンセル',()=>close()),apply);document.body.append(dialog);batchState={noteId:n.id,chosen,refresh:refreshCount,close};panel.classList.add('todo-batch-selecting');document.body.classList.add('todo-batch-active');refreshCount();

  };
  const editColors=()=>{
   const dialog=el('dialog',null,'todo-due-dialog'),colors=[...n.todoOptions.colors];dialog.append(el('h3','階層ごとの背景色'),el('p','このメモの全ページへ適用します。☆の黄色ハイライトを優先します。'));
   for(const [i,name] of LEVEL_NAMES.entries()){const line=el('label',null,'todo-color-setting'),field=el('input');field.type='color';field.value=colors[i]||'#ffffff';field.setAttribute('aria-label',name+'の背景色');field.oninput=()=>{colors[i]=field.value;};line.append(el('strong',name),field,button('色なし',()=>{colors[i]='';field.value='#ffffff';}));dialog.append(line);}
   const close=()=>{dialog.close();dialog.remove();};dialog.append(button('キャンセル',close),button('適用',()=>{n.todoOptions.colors=colors;n.todoOptions.colorsConfigured=true;save();close();render('todo');h.refresh();}));dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
  };
  const importTodo=()=>{
   const dialog=el('dialog',null,'todo-due-dialog'),select=el('select'),choices=el('div'),destination=el('select'),relation=el('select');
   const sources=h.allNotes().filter(x=>x.id!==n.id&&x.lists?.todo?.length).sort((a,b)=>b.createdAt-a.createdAt);select.setAttribute('aria-label','取り込み元のToDo');
   for(const source of sources){const o=el('option',source.title||'無題');o.value=source.id;select.append(o);}
   destination.setAttribute('aria-label','取り込み先のToDo項目');for(const item of items){const o=el('option','　'.repeat(depth(items,item))+(item.text||'手書きの項目'));o.value=item.id;destination.append(o);}destination.value=items.some(x=>x.id===activeItemId)?activeItemId:items[0]?.id||'';
   relation.setAttribute('aria-label','取り込み位置');for(const [value,label] of [['sibling','同じ階層（選択項目の後）'],['child','下の階層（選択項目の子）'],['end','メモの末尾に大項目として'],['newpage','新しいページへ']]){const o=el('option',label);o.value=value;relation.append(o);}relation.value=items.length?'sibling':'end';relation.onchange=()=>{destination.disabled=['end','newpage'].includes(relation.value);};relation.onchange();
   const include=el('input'),exclude=el('input');include.type=exclude.type='checkbox';include.checked=exclude.checked=true;
   const includeLabel=el('label','選択項目以下の階層も含む'),excludeLabel=el('label','完了項目は除く');includeLabel.prepend(include);excludeLabel.prepend(exclude);
   const draw=()=>{choices.replaceChildren();const source=sources.find(x=>x.id===select.value);if(!source)return;const sourceItems=normalize(source.lists).todo;for(const item of sourceItems){const label=el('label'),check=el('input');check.type='checkbox';check.value=item.id;label.style.paddingLeft=depth(sourceItems,item)*16+'px';label.append(check,document.createTextNode((item.done?'✓ ':'')+(item.text||'手書きの項目')));choices.append(label);}};select.onchange=draw;draw();
   const error=el('p'),close=()=>{dialog.close();dialog.remove();},actions=el('div'),apply=button('取り込む',async()=>{
    const source=sources.find(x=>x.id===select.value),selected=[...choices.querySelectorAll('input:checked')].map(x=>x.value);if(!source||!selected.length){error.textContent='取り込む項目を選択してください';return;}
    const result=importAt(source,n,selected,h.uid,{includeChildren:include.checked,excludeDone:exclude.checked,targetId:destination.value,relation:relation.value});if(result.error){error.textContent=result.error;return;}apply.disabled=true;
    try{if(h.commitDraft)await h.commitDraft(n,result.note);else{Object.assign(n,result.note);h.changed(n);}close();render('todo');h.refresh();}catch(e){error.textContent=e.message;apply.disabled=false;}
   });actions.append(button('キャンセル',close),apply);const destinationLabel=el('label','取り込み先の項目'),relationLabel=el('label','取り込み位置');destinationLabel.append(destination);relationLabel.append(relation);
   dialog.append(el('h3','過去のToDoから取り込む'),el('p','取り込み元の項目と、追加する位置・階層を選んでください。'),select,includeLabel,excludeLabel,choices,destinationLabel,relationLabel,error,actions);choices.className='todo-import-choices';if(!sources.length)dialog.append(el('p','取り込めるToDoがありません。'));dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
  };

  const bulkDue=(parentId='')=>{
   const parent=items.find(x=>x.id===parentId),scope=parent?(depth(items,parent)===0?'この大項目以下':'この中項目以下'):'すべての大項目';
   const dialog=el('dialog',null,'todo-due-dialog'),heading=el('h3',scope+'の期限'),description=el('p',parent?'選んだ項目と、その下の全項目に同じ期限を設定します。':'全ページの大項目に同じ期限を設定します。中項目・小項目の期限は変更しません。'),field=el('input');
   field.type='date';field.value=parent?.due||'';field.setAttribute('aria-label','まとめて設定する期限');
   const close=()=>{dialog.close();dialog.remove();};
   const apply=value=>{setDue(items,value,parentId);save();close();render('todo');};
   const actions=el('div');actions.append(button('キャンセル',close),button('期限を解除',()=>apply('')),button('設定',()=>{if(!field.value){field.reportValidity();return;}apply(field.value);}));field.required=true;
   dialog.append(heading,description,field,actions);dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();field.focus();
  };
  const add=(parentId='',afterId='',noCheck=false)=>{
   if(h.current()!==n||items.length>=1000)return;const before=h.beforeListDelete?.();
   let page=h.current().pages[h.current().pageIndex];const pitch=page.canvas?.pitch||8.4;let y=gridRow(Math.max(shopping?0:80,...items.filter(x=>x.pageId===page.id).map(x=>{const row=gridRow(x.sheetY,pitch);return row.top+row.height;})),pitch).top;
   const branch=afterId?subtree(items,afterId):null,anchor=branch?items.filter(x=>branch.has(x.id)).at(-1)?.id:parentId;const child=anchor?placeChild(items,n.pages,anchor,shopping?0:80):null;if(child){page=child.page;y=child.y;n.pageIndex=n.pages.indexOf(page);}

   const inherited=items.find(x=>x.id===afterId)?.style;const item={id:h.uid(),text:'',done:false,...(inherited?{style:{...inherited}}:{}),noCheck:shopping&&noCheck,parentId,date:'',due:'',priority:false,handwriting:true,ink:[],pageId:page.id,sheetY:y};insert(items,item,parentId,anchor||afterId);migrateOverflow(n,()=>h.uid());n.pageIndex=Math.max(0,n.pages.findIndex(p=>p.id===item.pageId));h.afterListDelete?.(before);save();render('todo');h.refresh();if(afterId){const field=panel.querySelector('[data-item="'+item.id+'"] .todo-paper-text');field?.focus({preventScroll:true});}
  };
  const newRow=button('＋ 項目',()=>add());newRow.className='todo-new-item';newRow.title='末尾に項目を追加';head.append(newRow,more);if(!shopping){menu.append(button('複数項目を一括設定',editSelected),button('期限をまとめて設定',()=>bulkDue()),button('階層の色を設定',editColors),button(n.todoOptions.hidePriority?'☆マークを表示':'☆マークを非表示',()=>{n.todoOptions.hidePriority=!n.todoOptions.hidePriority;save();render('todo');}),button('別のToDoから取り込む',importTodo));}menu.addEventListener('click',()=>{more.open=false;});
  for(const item of items.filter(x=>x.pageId===p.id)){
   const level=depth(items,item),row=el('article',null,'todo-paper-row'+(item.done?' completed':''));row.classList.toggle('todo-priority-active',!!item.priority);if(!shopping&&n.todoOptions.colors[level])row.style.setProperty('--todo-level-bg',n.todoOptions.colors[level]);row.classList.toggle('list-text-row',!!item.noCheck);row.dataset.level=String(level);row.dataset.sheetY=String(item.sheetY);row.style.top=item.sheetY+'px';row.style.left=(20+level*12)+'px';row.style.width=(h.geometry().w-40-level*12)+'px';
   const check=el('input');check.type='checkbox';check.checked=item.done;check.disabled=!canEdit();if(item.noCheck){check.style.visibility='hidden';check.disabled=true;check.tabIndex=-1;check.setAttribute('aria-hidden','true');}check.setAttribute('aria-label','完了');check.onchange=()=>{item.done=check.checked;row.classList.toggle('completed',item.done);applyStyle(text,item);save();};
   const text=el('input',null,'todo-paper-text');text.value=item.text;applyStyle(text,item);text.maxLength=2000;const hint=shopping?(item.noCheck?'メモ・見出し':'チェック項目'):LEVEL_NAMES[level];text.placeholder=text.value?'':hint;text.readOnly=!canEdit();text.classList.toggle('pen-through',!canEdit());text.oninput=()=>{item.text=text.value;text.placeholder=text.value?'':hint;save();};text.onkeydown=e=>{if(!shopping&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.isComposing&&e.keyCode!==229&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();const before=h.beforeListDelete?.();if(changeLevel(items,item,level+(e.key==='ArrowRight'?1:-1),n.pages)){h.afterListDelete?.(before);save();render('todo');h.refresh();panel.querySelector('[data-item=\"'+item.id+'\"] .todo-paper-text')?.focus();}return;}if(e.key==='Enter'&&!e.repeat&&!e.isComposing&&e.keyCode!==229){e.preventDefault();add(item.parentId,item.id,item.noCheck);}};
   const toggle=button(item.handwriting?'Ａ':'✎',()=>{item.handwriting=!item.handwriting;save();render('todo');if(!item.handwriting)panel.querySelector('[data-item="'+item.id+'"] input[type=text]')?.focus();});toggle.title='文字入力／ペン記入';
   text.type='text';row.dataset.item=item.id;text.addEventListener('focus',()=>{activeItemId=item.id;activeSheetY=item.sheetY;refreshFormat();panel.querySelector('.todo-line-guide')?.remove();for(const menu of panel.querySelectorAll('details[open]'))menu.open=false;});
   const due=el('label',null,'todo-due'),label=el('span',formatDue(item.due)),input=el('input');input.type='date';input.value=item.due;input.setAttribute('aria-label','実施期限');due.onclick=()=>{if(canEdit()){input.focus();try{input.showPicker?.();}catch{}}};input.onchange=()=>{item.due=input.value;label.textContent=formatDue(item.due);save();render('todo');};due.append(label,input);
   const priority=button(item.priority?'★':'☆',()=>{item.priority=!item.priority;row.classList.toggle('todo-priority-active',item.priority);priority.textContent=item.priority?'★':'☆';priority.setAttribute('aria-pressed',String(item.priority));save();});priority.setAttribute('aria-label','優先着手');priority.title='優先着手';priority.className='todo-priority';priority.setAttribute('aria-pressed',String(item.priority));
   const marker=el('span',['■','◯','・','▫','-'][level],'todo-level-marker');marker.setAttribute('aria-hidden','true');text.setAttribute('aria-label',LEVEL_NAMES[level]);
   const levels=el('div',null,'todo-level-controls');if(!shopping){for(const target of [level-1,level+1]){const b=button(target<level?'◀':'▶',()=>{if(!changeLevel(items,item,target,n.pages)){h.notify?.('親項目がないか、子項目を含めて5階層を超えるため変更できません。');return;}save();render('todo');h.refresh();});b.disabled=target<0||target>4;b.title=target<level?'階層を上げる':'階層を下げる';b.setAttribute('aria-label',b.title);levels.append(b);}row.append(priority);}
   if(shopping)row.append(check,text);else row.append(check,marker,text);if(item.due&&!shopping){const badge=el('span',formatDue(item.due),'todo-due-badge');badge.title='期限';row.append(badge);}else if(!shopping)row.append(el('span',null,'todo-due-badge'));if(shopping){marker.hidden=true;due.hidden=true;}const actions=el('details',null,'todo-row-actions'),arrow=el('summary',shopping?'▼':'･･･'),actionMenu=el('div',null,'todo-row-menu');arrow.setAttribute('aria-label','項目の操作');dots(arrow);actions.append(arrow,actionMenu);priority.textContent=item.priority?'★':'☆';actions.addEventListener('toggle',()=>{row.style.zIndex=row.querySelector('.todo-row-actions[open]')?'5':'';if(actions.open)for(const other of panel.querySelectorAll('.todo-row-actions'))if(other!==actions)other.open=false;});actionMenu.addEventListener('click',e=>{if(e.target.closest('button'))actions.open=false;});
   const plus=button('＋',()=>add(item.parentId,item.id,item.noCheck));plus.className='todo-add-row';plus.title='同じ階層の行を下に追加';plus.setAttribute('aria-label',plus.title);row.append(plus);if(!shopping)row.append(levels);row.append(actions);
   if(!shopping){
    label.textContent=item.due?formatDue(item.due):'期限';due.title=item.due?'期限を変更':'期限を設定';row.querySelector('.todo-due-badge').replaceWith(due);due.addEventListener('click',()=>{for(const menu of panel.querySelectorAll('.todo-row-actions'))menu.open=false;});
   }
   const capture=cut=>{const payload=captureItems(n,item.id,kind);if(!payload)return;itemClipboard={payload,cut,sourceId:n.id,rootId:item.id};h.notify?.(cut?'切り取り待ちです。貼り付け完了時に元の行を削除します。':'行をコピーしました。');render('todo');};
   const paste=replace=>{
    if(h.current()!==n||!itemClipboard)return;const clip=itemClipboard,source=h.allNotes().find(x=>x.id===clip.sourceId);
    if(clip.cut&&(!source||JSON.stringify(captureItems(source,clip.rootId,clip.payload.kind||'todo'))!==JSON.stringify(clip.payload))){h.notify?.('切り取り元が変更されています。もう一度切り取りを選んでください。');return;}
    if(clip.cut&&source.id===n.id&&clip.payload.rows.some(x=>x.item.id===item.id)){h.notify?.('切り取り対象の中には貼り付けできません。');return;}
    const before=h.beforeListDelete?.(),count=(replace?replaceItems:pasteItems)(n,item.id,clip.payload,h.uid,kind);if(!count){h.notify?.('同じ種類の行をコピーしてください。階層・項目数の上限もご確認ください。');return;}
    if(clip.cut){const sourceKind=clip.payload.kind||'todo';source.lists[sourceKind]=removeRows(source.lists[sourceKind],source.pages,clip.rootId,sourceKind==='shopping'?0:80);h.changed(source);itemClipboard=null;}
    migrateOverflow(n,()=>h.uid());items=n.lists[kind];h.afterListDelete?.(before);save();render('todo');h.refresh();
   };
   actionMenu.append(button(shopping?'削除':'項目削除',()=>{if(h.current()!==n)return;const before=h.beforeListDelete?.();n.lists[kind]=removeRows(items,n.pages,item.id,shopping?0:80);migrateOverflow(n,()=>h.uid());h.afterListDelete?.(before);h.changed(n);render('todo');h.refresh();}),button(shopping?'切り取り':'項目切り取り',()=>capture(true)),button(shopping?'コピー':'項目コピー',()=>capture(false)));
   for(const [replace,label] of (shopping?[[true,'貼り付け'],[false,'貼り付け挿入']]:[[false,'項目貼り付け']])){const b=button(label,()=>paste(replace));b.title=replace?'選択した行を置き換える':'選択した行の下に挿入する';b.disabled=!itemClipboard||(itemClipboard.payload.kind||'todo')!==kind;actionMenu.append(b);}
   if(shopping){
    actionMenu.append(button('チェック行を下に挿入',()=>add('',item.id,false)),button('文字行を下に挿入',()=>add('',item.id,true)));
    if(item===items[0]||item===items.find(x=>!x.noCheck))actionMenu.append(button('上に文字行を挿入',()=>{if(h.current()!==n)return;const before=h.beforeListDelete?.(),added=insertBefore(n,item.id,h.uid,kind,true);if(!added)return;items=n.lists[kind];migrateOverflow(n,()=>h.uid());h.afterListDelete?.(before);save();render('todo');h.refresh();panel.querySelector('[data-item="'+added.id+'"] .todo-paper-text')?.focus({preventScroll:true});}));
   }else actionMenu.append(button('項目コピー行挿入',()=>{const before=h.beforeListDelete?.();copyRow(items,n.pages,item,h.uid,80);migrateOverflow(n,()=>h.uid());h.afterListDelete?.(before);save();render('todo');h.refresh();}));

   if(!shopping&&level<4)actionMenu.append(button('期限を子項目へ反映',()=>{propagateDue(items,item.id);save();render('todo');}));
   panel.append(row);
  }
  if(shopping&&canEdit()){const foot=el('div',null,'shopping-add-row');foot.style.height=gridRow(0,p.canvas?.pitch).height+'px';foot.style.position='absolute';foot.style.left='20px';foot.style.top=(Math.max(shopping?0:80,...items.filter(x=>x.pageId===p.id).map(x=>gridRow(x.sheetY,p.canvas?.pitch).top+gridRow(x.sheetY,p.canvas?.pitch).height)))+'px';foot.append(button('＋チェック行',()=>add()),button('＋文字行',()=>add('','',true)));panel.append(foot);}
  layout();refreshFormat();if(batchState)batchState.refresh();
 }
 function selectPoint(point){const n=h.current(),page=n?.pages[n.pageIndex];if(!page)return;const minimum=listKind(n)==='shopping'?0:80,height=paperRow(0,page.canvas?.pitch,0).height;activeSheetY=paperRow(Math.floor(point[1]/height)*height,page.canvas?.pitch,minimum).top;activeItemId=null;}
 function lineInfo(force=false){const n=h.current(),page=n?.pages[n.pageIndex];if(!page||!canEdit()&&!force)return null;const minimum=listKind(n)==='shopping'?0:80,grid=paperRow(minimum,page.canvas?.pitch,minimum),index=Math.max(1,Math.floor((activeSheetY-grid.top)/grid.height)+1);return {count:Math.max(index,Math.floor((h.geometry().h-grid.top)/grid.height)),start:index,end:index};}
 function deleteRows(first,last,force=false){
  const n=h.current(),page=n?.pages[n.pageIndex],info=lineInfo(force);if(!info||first<1||last<first||last>info.count)return false;
  const minimum=listKind(n)==='shopping'?0:80,grid=paperRow(minimum,page.canvas?.pitch,minimum),top=grid.top+(first-1)*grid.height,before=h.beforeListDelete?.();
  editBand(n,page,top,last-first+1,false,minimum);migrateOverflow(n,()=>h.uid());activeItemId=null;activeSheetY=top;h.afterListDelete?.(before);h.changed(n);render('todo');showLineGuide();h.refresh();return true;
 }
 function lineAction(action,force=false){
  const n=h.current(),kind=listKind(n),items=n?.lists?.[kind],minimum=kind==='shopping'?0:80,page=n?.pages[n.pageIndex],item=items?.find(x=>x.id===activeItemId&&x.pageId===page?.id);if(!canEdit()&&!force||!page)return false;
  const grid=paperRow(item?.sheetY??activeSheetY,page.canvas?.pitch,minimum);
  if(action==='copy'||action==='cut'){if(!item)return false;lineClipboard=captureItems({...n,lists:{[kind]:items.map(x=>({...x,parentId:''}))}},item.id,kind);if(action==='copy')return true;}
  if(action==='paste'&&(!lineClipboard||!item)){h.notify?.('先に項目の行をコピーし、貼付先の行を選択してください');return true;}const before=h.beforeListDelete?.();
  if(action==='insert'){editBand(n,page,grid.top,1,true,minimum);activeSheetY=grid.top;if(item){const next={...item,id:h.uid(),text:'',done:false,sheetY:grid.top};n.lists[kind].splice(n.lists[kind].findIndex(x=>x.id===item.id),0,next);activeItemId=next.id;}}
  else if(action==='delete'||action==='cut'){editBand(n,page,grid.top,1,false,minimum);activeItemId=null;activeSheetY=grid.top;}
  else if(action==='paste')pasteItems(n,item.id,lineClipboard,h.uid,kind);else return false;
  migrateOverflow(n,()=>h.uid());h.afterListDelete?.(before);h.changed(n);render('todo');if(!activeItemId)showLineGuide();h.refresh();return true;
 }
 return {render,layout,updateToolbar,normalPage,format,lineAction,lineInfo,deleteRows,selectPoint,refreshPage:mode=>{if(h.current()?.id!==lastNote||h.current()?.pages[h.current().pageIndex]?.id!==lastPage)render(mode);else layout();}};
}
window.TTLists={normalizeStyle,applyStyle,listKind,replaceItems,insertBefore,importAt,preview,migrateOverflow,editBand,bulkItems,captureItems,pasteItems,normalizeOptions,parentForLevel,changeLevel,copyRow,normalize,depth,subtree,insert,formatDue,headerDate,setDue,propagateDue,paperRow,placeChild,carryOver,removeRows,init};
})();
