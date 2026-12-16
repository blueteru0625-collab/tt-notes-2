/* Pure body pagination. Soft continuations reflow; explicit breaks bound a section. */
window.TTBodyFlow=(()=>{
 const C=window.SumiCanvas,copy=value=>JSON.parse(JSON.stringify(value));
 const body=page=>C.bodyText(page);
 function linked(a,b){const left=body(a),right=body(b);return !!left?.flowId&&left.flowId===right?.flowId&&right.pageBreakBefore==='soft'&&C.settings(b.canvas).mode==='page';}
 function segment(pages,index){let first=index,last=index;while(first>0&&linked(pages[first-1],pages[first]))first--;while(last+1<pages.length&&linked(pages[last],pages[last+1]))last++;return {first,last};}
 function slice(t,start,end=t.text.length){const runs=C.richRuns(t.runs,t.text.length);return {...t,text:t.text.slice(start,end),runs:runs.filter(r=>r.end>start&&r.start<end).map(r=>({...r,start:Math.max(start,r.start)-start,end:Math.min(end,r.end)-start}))};}
 function concat(texts,separatorAt=-1){
  let text='',runs=[];const base=texts[0];
  for(const [i,t] of texts.entries()){
   if(i===separatorAt&&text&&!text.endsWith('\n')&&t.text&&!t.text.startsWith('\n')){runs.push({...C.richStyle(base),start:text.length,end:text.length+1});text+='\n';}
   const start=text.length;for(const r of C.formatRange(t,0,0,{}))runs.push({...r,start:r.start+start,end:r.end+start});text+=t.text;
  }
  return {...base,flowTail:false,text,runs:C.richRuns(runs,text.length)};
 }
 function containsOtherContent(note,page){return !!page.background||!!page.strokes?.length||!!page.objects?.length||page.texts?.some(t=>t.id!==C.bodyId)||Object.values(note.lists||{}).some(items=>items.some(item=>item.pageId===page.id));}
 function plan(note,index,ctx,uid,options={}){
  const current=note.pages[index],currentBody=body(current);if(!currentBody||C.settings(current.canvas).mode!=='page')return null;
  const own=segment(note.pages,index);let {first,last}=own,joinAt=-1;
  if(options.kind==='join'){
   if(!index||own.first!==index)return null;
   // A break is removed at the start of the current section, never in the
   // middle of an already flowing section.
   const boundary=own.first;if(!boundary||!body(note.pages[boundary-1]))return null;
   first=segment(note.pages,boundary-1).first;joinAt=boundary-first;
  }
  const existing=note.pages.slice(first,last+1),texts=existing.map(body),merged=concat(texts,joinAt);
  const prior=texts.slice(0,index-first).reduce((n,t)=>n+t.text.length,0),joinLength=merged.text.length-texts.reduce((n,t)=>n+t.text.length,0);
  let offset=prior+(options.offset??currentBody.text.length)+(joinAt>=0&&index-first>=joinAt?joinLength:0);
  const root=existing[0],canvas=C.settings(root.canvas),sample={canvas,texts:[{...merged}]};C.layoutBody(sample);
  const template=body(sample),content={...merged,x:template.x,y:template.y,width:template.width,size:template.size,lineHeight:template.lineHeight},flowId=body(root).flowId||root.id,rootBreak=body(root).pageBreakBefore||'hard';
  let chunks,caretChunk=0,caretOffset=0;
  if(options.kind==='hard'){
   const boundary=prior+(options.breakOffset??options.offset??currentBody.text.length),left=C.paginateBody(ctx,slice(content,0,boundary),canvas),right=C.paginateBody(ctx,slice(content,boundary),canvas);
   // The explicit next page supplies the empty tail at a full-page boundary.
   if(left.length>1&&left.at(-1).text==='')left.pop();
   chunks=[...left.map((t,i)=>({...t,flowId,pageBreakBefore:i?'soft':rootBreak})),...right.map((t,i)=>({...t,flowId,pageBreakBefore:i?'soft':'hard'}))];const side=offset>=boundary?right:left,base=offset>=boundary?left.length:0;let at=offset>=boundary?boundary:0;for(let i=0;i<side.length;i++){if(offset<at+side[i].text.length||i===side.length-1){caretChunk=base+i;caretOffset=Math.max(0,Math.min(side[i].text.length,offset-at));break;}at+=side[i].text.length;}
  }else{
   chunks=C.paginateBody(ctx,content,canvas).map((t,i)=>({...t,flowId,pageBreakBefore:i?'soft':rootBreak}));
   for(let i=0,at=0;i<chunks.length;i++){if(offset<at+chunks[i].text.length||i===chunks.length-1){caretChunk=i;caretOffset=Math.max(0,Math.min(chunks[i].text.length,offset-at));break;}at+=chunks[i].text.length;}
  }
  // Typing within a page is already saved by the body editor. Reflow only
  // records a transaction when text actually crosses a page or a break changes.
  if(!options.kind&&chunks.length===texts.length&&chunks.every((t,i)=>t.text===texts[i].text))return null;
  const output=chunks.map((text,i)=>{
   const page=i<existing.length?copy(existing[i]):{id:uid(),canvas:copy(canvas),strokes:[],objects:[],texts:[]};
   page.texts=[...(page.texts||[]).filter(t=>t.id!==C.bodyId),text];C.layoutBody(page);return page;
  });
  for(const page of existing.slice(chunks.length))if(containsOtherContent(note,page)){
   const kept=copy(page);kept.texts=(kept.texts||[]).filter(t=>t.id!==C.bodyId);output.push(kept);
  }
  const pages=[...note.pages.slice(0,first),...output,...note.pages.slice(last+1)];
  if(pages.length>300)return {error:'300ページを超えるため、自動改ページできません。文章は元のページに保持しています'};
  return {pages,pageIndex:first+caretChunk,offset:caretOffset,first,last};
 }
 function migrationId(noteId,pageId,index){let a=2166136261,b=2246822519;for(const c of noteId+':'+pageId){a=Math.imul(a^c.charCodeAt(0),16777619);b=Math.imul(b^c.charCodeAt(0),3266489917);}return 'tt-overflow-'+(a>>>0).toString(16)+'-'+(b>>>0).toString(16)+'-'+index;}
 function linkLegacyPages(note){
  const eligible=page=>{
   const t=body(page);
   return t?.text&&!t.flowId&&!t.pageBreakBefore&&C.settings(page.canvas).mode==='page'&&!page.background&&!page.ocr?.text&&!page.handwriting?.text&&!Object.values(page.handwritingResults||{}).some(r=>r?.text)&&!Object.values(note.lists||{}).some(items=>items.some(item=>item.pageId===page.id));
  };
  const samePaper=(a,b)=>{const x=C.geometry(a.canvas),y=C.geometry(b.canvas),p=C.settings(a.canvas),q=C.settings(b.canvas);return x.w===y.w&&x.h===y.h&&p.pitch===q.pitch&&p.writing===q.writing;};
  let changed=false;
  for(let first=0;first<note.pages.length;first++){
   if(!eligible(note.pages[first]))continue;
   let last=first;while(last+1<note.pages.length&&eligible(note.pages[last+1])&&samePaper(note.pages[first],note.pages[last+1]))last++;
   if(last===first)continue;
   for(let i=first;i<=last;i++){
    const t=body(note.pages[i]);
    // Old page-by-page imports omitted the boundary newline and flow metadata.
    // Keep those paragraphs separate when the pages become one flowing body.
    if(i<last&&!t.text.endsWith('\n')&&!body(note.pages[i+1]).text.startsWith('\n')){
     const end=t.text.length,runs=C.formatRange(t,0,0,{});t.text+='\n';t.runs=C.richRuns([...runs,{...C.richStyle(runs.at(-1)||t),start:end,end:end+1}],t.text.length);
    }
    Object.assign(t,{flowId:note.pages[first].id,pageBreakBefore:i===first?'hard':'soft',flowTail:i<last&&t.text.endsWith('\n')});
   }
   changed=true;first=last;
  }
  return changed;
 }
 function migrate(note,ctx){
  if(note.deleted||note.kind==='folder')return null;
  let next=copy(note),changed=linkLegacyPages(next),activeId=note.pages[note.pageIndex||0]?.id;
  for(let index=0;index<next.pages.length;index++){
   const page=next.pages[index],t=body(page);if(!t?.text||C.settings(page.canvas).mode!=='page')continue;
   const sample={canvas:copy(page.canvas),texts:[copy(t)]};C.layoutBody(sample);
   const parts=C.paginateBody(ctx,body(sample),sample.canvas);if(parts.length<2)continue;
   let serial=0;const used=new Set(next.pages.map(p=>p.id)),nextId=()=>{let id;do{id=migrationId(note.id,page.id,++serial);}while(used.has(id));used.add(id);return id;};const result=plan(next,index,ctx,nextId,{offset:0});
   if(result?.error)return result;if(!result)continue;next.pages=result.pages;changed=true;index+=parts.length-1;
  }
  const tasks=window.TTLists?.migrateOverflow(next,(pageId,index)=>migrationId(note.id,pageId,'todo-'+index));
  if(tasks?.error)return tasks;changed||=!!tasks?.changed;
  if(!changed)return null;next.pageIndex=Math.max(0,next.pages.findIndex(page=>page.id===activeId));return {pages:next.pages,lists:next.lists,pageIndex:next.pageIndex};
 }
 return {linked,segment,slice,concat,plan,migrate,migrationId};
})();
