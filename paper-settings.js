/* Paper changes are prepared on a copy, then committed with one undo entry. */
window.TTPaper=(()=>{
 const C=window.SumiCanvas,F=window.TTBodyFlow,clone=x=>JSON.parse(JSON.stringify(x));
 const bodyHeight=(ctx,t)=>{if(!t)return 0;const last=C.richLayout(ctx,t).at(-1);return last?last.y+last.height:0;};
 function preset(value,old,fields={}){
  const s={...C.settings(old),...fields},infinite=['vertical','horizontal','infinite'].includes(value);if(value==='custom')return C.settings(s);
  s.mode=infinite?'infinite':'page';s.infiniteAxis=infinite&&value!=='infinite'?value:null;s.continuous=value==='vertical';s.orientation=(value.startsWith('a')&&value.endsWith('l'))||value==='horizontal'?'landscape':'portrait';
  const dims=value.startsWith('a6')?[105,148.5]:value.startsWith('a5')?[148,210]:value.startsWith('a3')?[297,420]:[210,297];if(s.orientation==='landscape')dims.reverse();s.paperWidthMm=dims[0];s.paperHeightMm=dims[1];s.aspect=dims[0]/dims[1];s.x=s.y=0;s.zoom=1;return C.settings(s);
 }
 function distribute(root,pages,starts,ctx,uid,lists){
  const height=C.geometry(root.canvas).h,ink={strokes:root.strokes||[],texts:(root.texts||[]).filter(t=>t.id!==C.bodyId&&t.id!=='tt-todo-extent'),objects:root.objects||[]},extent=C.bounds({...root,background:null,texts:ink.texts}).bottom;
  while(extent>starts.at(-1)+height+.02){if(pages.length>=300)return {error:'300ページを超えるため、元のメモを保持しています'};starts.push(starts.at(-1)+height);pages.push({id:uid(),canvas:clone(root.canvas),strokes:[],texts:[],objects:[]});}
  const band=y=>{let j=0;while(j+1<starts.length&&y>=starts[j+1])j++;return j;},end=j=>j+1<starts.length?starts[j+1]:starts[j]+height;
  for(const stroke of ink.strokes){
   if(!stroke.points?.length)continue;
   if(stroke.shapeStyle){const min=Math.min(...stroke.points.map(p=>p[1])),max=Math.max(...stroke.points.map(p=>p[1]));for(let j=band(min);j<=band(max);j++)pages[j].strokes.push({...clone(stroke),id:j===band(min)?stroke.id:uid(),points:stroke.points.map(p=>[p[0],p[1]-starts[j],...p.slice(2)])});continue;}
   let segment=[],current=-1;const flush=()=>{if(segment.length)pages[current].strokes.push({...clone(stroke),id:segment[0]===stroke.points[0]?stroke.id:uid(),points:segment.map(p=>[p[0],p[1]-starts[current],...p.slice(2)])});segment=[];};
   if(stroke.points.length===1){current=band(stroke.points[0][1]);segment=[stroke.points[0]];flush();continue;}
   for(let i=1;i<stroke.points.length;i++){
    const a=stroke.points[i-1],b=stroke.points[i],cuts=[0,1];if(a[1]!==b[1])for(const y of starts.slice(1)){const ratio=(y-a[1])/(b[1]-a[1]);if(ratio>0&&ratio<1)cuts.push(ratio);}cuts.sort((a,b)=>a-b);
    for(let k=1;k<cuts.length;k++){const at=t=>a.map((v,d)=>v+(b[d]-v)*t),left=cuts[k-1]===0?a:at(cuts[k-1]),right=cuts[k]===1?b:at(cuts[k]),j=band((left[1]+right[1])/2);if(j!==current){flush();current=j;segment=[left];}else if(!segment.length)segment.push(left);segment.push(right);}
   }flush();
  }
  for(const field of ['texts','objects'])for(const item of ink[field]){const top=item.y,bottom=top+(field==='objects'?item.h:C.textHeight(item));for(let j=band(top);j<pages.length&&starts[j]<bottom+.02;j++){if(end(j)<top)continue;pages[j][field].push({...clone(item),id:j===band(top)?item.id:uid(),y:item.y-starts[j]});}}
  for(const kind of ['todo','shopping'])for(const item of lists?.[kind]||[])if(item.pageId===root.id){const j=band(item.sheetY);item.pageId=pages[j].id;item.sheetY-=starts[j];}
  if(root.background)pages[0].background=root.background;return {pages};
 }
 // Join converted pages by their occupied height, not by the blank writing reserve.
 function joinVertical(note,ctx){
  const pages=note.pages,root=pages[0],pitch=root.canvas.pitch/210*1000;
  const recognized=pages.filter(p=>p.ocr?.text||p.handwriting?.text||Object.values(p.handwritingResults||{}).some(r=>r?.text));
  if(pages.some(p=>p.background)||recognized.length>1)
   return {error:'背景資料または文字認識結果があるため、一枚に結合できません。元のメモを保持しています。'};
  if(recognized.length===1){
   const source=recognized[0];
   for(const field of ['ocr','handwriting','handwritingResults'])if(source[field])root[field]=source[field];
  }
  const offsets=new Map(),parts=[];let y=0,rows=0;
  const items=Object.values(note.lists||{}).flat();
  for(const p of pages){
   const t=C.bodyText(p),free=p.texts.filter(x=>x.id!==C.bodyId);
   const extent=C.bounds({...p,texts:free});
   const start=y;
   offsets.set(p.id,start);
   if(t?.text){
    const pad=Math.max(0,Math.round(start/pitch)-rows);
    if(pad>500000)return {error:'結合後の行数が多すぎます。元のメモを保持しています。'};
    if(pad)parts.push({...t,text:'\n'.repeat(pad),runs:[]});
    parts.push(t);
    rows=Math.round(start/pitch)+Math.max(0,C.richLayout(ctx,t).length-1);
   }
   if(p!==root){
    for(const stroke of p.strokes){for(const pt of stroke.points)pt[1]+=start;root.strokes.push(stroke)}
    for(const obj of p.objects){obj.y+=start;root.objects.push(obj)}
    for(const text of free){text.y+=start;root.texts.push(text)}
   }
   let bottom=Math.max(extent.bottom,bodyHeight(ctx,t));
   for(const item of items)if(item.pageId===p.id)bottom=Math.max(bottom,(Number(item.sheetY)||0)+pitch);
   if(bottom>0)y+=pitch*(Math.ceil(bottom/pitch)+1);
  }
  if(parts.length){
   const body=F.concat(parts);body.flowTail=false;body.pageBreakBefore='hard';
   if(body.text.length>500000||body.runs.length>10000)return {error:'結合後の本文が上限を超えるため、元のメモを保持しています。'};
   root.texts=[body,...root.texts.filter(t=>t.id!==C.bodyId)];C.layoutBody(root);
  }
  for(const item of items)if(offsets.has(item.pageId)){item.sheetY=(Number(item.sheetY)||0)+offsets.get(item.pageId);item.pageId=root.id}
  note.pages=[root];note.pageIndex=0;
 }
 function convert(note,index,settings,ctx,uid,{scope='all'}={}){
  const next=clone(note),target=C.settings(settings),output=[],original=note.pages,activeId=original[index]?.id;let activeRoot='';
  for(let i=0;i<original.length;){
   if(scope!=='all'&&i!==index){output.push(clone(original[i++]));continue;}
   let last=i;if(scope==='all'&&!target.continuous)while(last+1<original.length&&F.linked(original[last],original[last+1]))last++;
   // Imported document pages retain their individual backgrounds and recognition.
   const group=original.slice(i,last+1),count=field=>group.reduce((n,p)=>n+(p[field]?.length||0),0),overCapacity=count('objects')>60||count('strokes')>20000||count('texts')>1000||group.reduce((n,p)=>n+(C.bodyText(p)?.text.length||0),0)>500000||group.reduce((n,p)=>n+(C.bodyText(p)?.runs?.length||0),0)>10000,separate=overCapacity||group.some(p=>p.background||p.ocr?.text||p.handwriting?.text||Object.values(p.handwritingResults||{}).some(result=>result?.text));
   const sections=separate?group.map(p=>[p]):[group];
   for(const source of sections){
    const root=clone(source[0]),texts=source.map(C.bodyText).filter(Boolean),merged=texts.length?F.concat(texts):null;root.canvas=clone(target);root.strokes=[];root.objects=[];root.texts=[];
    if(merged){root.texts.push({...merged,flowId:scope==='all'?(merged.flowId||root.id):uid(),pageBreakBefore:'hard',flowTail:false});C.layoutBody(root);}
    let prefix=[];for(const page of source){
     const t=C.bodyText(page),old=C.settings(page.canvas),a=C.geometry(old),b=C.geometry(root.canvas),ratio=old.mode==='page'&&target.mode==='page'?Math.min(b.w/a.w,b.h/a.h):b.w/a.w;
     const normalized=C.bodyText(root),prior=prefix.length?{...F.concat(prefix),width:normalized.width,size:normalized.size,lineHeight:normalized.lineHeight}:null;if(prior)prior.flowTail=prior.text.endsWith('\n');const tasks=Object.values(note.lists||{}).some(items=>items.some(item=>item.pageId===page.id)),minimum=note.listView==='shopping'?0:80,oldGrid=window.TTLists?.paperRow(minimum,old.pitch,minimum),newGrid=window.TTLists?.paperRow(minimum,root.canvas.pitch,minimum),lineScale=target.continuous&&old.pitch===target.pitch&&ratio===1?1:tasks&&newGrid&&oldGrid?newGrid.height/oldGrid.height:normalized&&t?C.lineHeight(normalized)/C.lineHeight(t):ratio,dy=bodyHeight(ctx,prior)+(tasks&&newGrid&&oldGrid?newGrid.top-oldGrid.top*lineScale:0);
     const transformY=y=>(Number(y)||0)*lineScale+dy;
     for(const stroke of page.strokes||[])root.strokes.push({...clone(stroke),size:(stroke.size||3)*Math.min(ratio,lineScale),points:stroke.points.map(p=>[p[0]*ratio,transformY(p[1]),...p.slice(2)])});
     for(const text of page.texts||[])if(text.id!==C.bodyId)root.texts.push({...clone(text),x:text.x*ratio,y:transformY(text.y),width:text.width*ratio});
     for(const object of page.objects||[])root.objects.push({...clone(object),x:object.x*ratio,y:transformY(object.y),w:object.w*ratio,h:object.h*lineScale});
     if(page===source[0]&&page.background)root.background={...clone(page.background),x:(page.background.x||0)*ratio,y:(page.background.y||0)*ratio,w:page.background.w*ratio,h:page.background.h*ratio};
     for(const kind of ['todo','shopping'])for(const item of next.lists?.[kind]||[])if(item.pageId===page.id){item.pageId=root.id;item.sheetY=transformY(item.sheetY);}
     if(page.id===activeId)activeRoot=root.id;if(t)prefix.push(t);
    }
    const hasTasks=Object.values(next.lists||{}).some(items=>items.some(item=>item.pageId===root.id));
    if(target.mode==='page'&&!hasTasks){
     let pages,starts=[0];
     if(C.bodyText(root)){
      const clean={...root,background:null,strokes:[],objects:[],texts:root.texts.filter(t=>t.id===C.bodyId)},plan=F.plan({pages:[clean],pageIndex:0,lists:{}},0,ctx,uid,{kind:'paper'});if(plan?.error)return plan;pages=plan?.pages||[clean];for(const page of pages.slice(0,-1))starts.push(starts.at(-1)+bodyHeight(ctx,C.bodyText(page)));
     }else pages=[{...root,strokes:[],texts:[],objects:[]}];
     const result=distribute(root,pages,starts,ctx,uid,next.lists);if(result.error)return result;output.push(...result.pages);
    }else output.push(root);
   }i=last+1;
  }
  next.pages=output;if(next.pages.length>300)return {error:'300ページを超えるため用紙を変更できません。元のメモを保持しています'};
  if(scope==='all'&&target.continuous&&output.length>1){
   const issue=joinVertical(next,ctx);if(issue)return issue;
  }
  if(target.mode==='page'){const moved=window.TTLists?.migrateOverflow(next,()=>uid());if(moved?.error)return moved;}
  if(next.pages.some(p=>(p.objects?.length||0)>60||(p.strokes?.length||0)>20000||(p.texts?.length||0)>1000))return {error:'1ページの図・手書き・文字枠の上限を超えるため用紙を変更できません。元のメモを保持しています'};
  next.pageIndex=Math.max(0,next.pages.findIndex(p=>p.id===(activeRoot||activeId)));return {note:next};
 }
 function prependMeeting(note,text,ctx,uid){
  const root=clone(note.pages[0]),lists=note.lists&&clone(note.lists);
  root.texts||=[];
  let t=C.bodyText(root);
  if(!t){t={id:C.bodyId,text:'',color:'#263a51'};root.texts.unshift(t)}
  const prefix=text+(t.text?'\n':'');
  if(prefix.length+t.text.length>500000||root.texts.length>1000)return {error:'本文または文字枠の上限を超えます'};
  t.runs=C.richRuns(t.runs,t.text.length).map(r=>({...r,start:r.start+prefix.length,end:r.end+prefix.length}));
  t.text=prefix+t.text;C.layoutBody(root);
  const dy=bodyHeight(ctx,{...t,text,runs:[],flowTail:false});
  for(const s of root.strokes||[])for(const point of s.points)point[1]+=dy;
  for(const item of [...root.texts,...root.objects||[]])if(item!==t)item.y=(item.y||0)+dy;
  for(const rows of Object.values(lists||{}))for(const row of rows)if(row.pageId===root.id&&Number.isFinite(row.sheetY))row.sheetY+=dy;
  if(C.settings(root.canvas).mode!=='page')return {pages:[root],lists};
  const clean={...root,strokes:[],objects:[],texts:[t]};
  const plan=F.plan({pages:[clean],pageIndex:0,lists:{}},0,ctx,uid,{kind:'paper'});
  if(plan?.error)return plan;
  const pages=plan?.pages||[clean],starts=[0];
  for(const p of pages.slice(0,-1))starts.push(starts.at(-1)+bodyHeight(ctx,C.bodyText(p)));
  const result=distribute(root,pages,starts,ctx,uid,lists);
  if(result.error)return result;
  if(pages.length+note.pages.length-1>300)return {error:'ページ数の上限を超えます'};
  return {pages,lists};
 }
 return {preset,convert,prependMeeting};
})();
