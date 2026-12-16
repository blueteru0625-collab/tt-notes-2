/* Character ranges across papers. Text editing stays local to one IME host. */
window.TTTextSelection=(()=>{
 const C=window.SumiCanvas,F=window.TTBodyFlow,B=window.TTBody,copy=x=>JSON.parse(JSON.stringify(x));let session=null,clipboard=null;
 function ordered(note,a,b){const index=id=>note.pages.findIndex(p=>p.id===id);let first=index(a.pageId),last=index(b.pageId);if(first<0||last<0)throw Error('選択したページが見つかりません');if(first>last||first===last&&a.offset>b.offset){[a,b]=[b,a];[first,last]=[last,first];}return note.pages.slice(first,last+1).map((page,i)=>{const t=C.bodyText(page)||{id:C.bodyId,text:'',size:26,color:'#263a51',runs:[]},start=i?0:Math.max(0,Math.min(t.text.length,a.offset)),end=i===last-first?Math.max(0,Math.min(t.text.length,b.offset)):t.text.length;return {pageId:page.id,index:first+i,t,start,end};});}
 function extract(note,a,b){const range=ordered(note,a,b);let text='',runs=[];for(const [i,r] of range.entries()){const piece=F.slice(r.t,r.start,r.end);if(i&&!F.linked(note.pages[r.index-1],note.pages[r.index])&&text&&!text.endsWith('\n')&&!piece.text.startsWith('\n'))text+='\n';const offset=text.length;text+=piece.text;for(const run of C.formatRange(piece,0,0,{}))runs.push({...run,start:run.start+offset,end:run.end+offset});}return {text,runs};}
 function change(note,a,b,operation,ctx,uid){
  const ranges=ordered(note,a,b),draft=copy(note),sections=new Map();for(const r of ranges){const group=F.segment(note.pages,r.index);sections.set(group.first,{id:note.pages[group.first].id,index:group.first});}
  for(const [i,r] of ranges.entries()){
   const page=draft.pages[r.index],t=C.bodyText(page)||r.t;let next;
   if(operation.patch)next={...t,runs:C.formatRange(t,r.start,r.end,operation.patch)};
   else next={...t,...B.spliceRich(t,r.start,r.end,i?{text:'',runs:[]}:operation.insert||{text:'',runs:[]})};
   page.texts=[...(page.texts||[]).filter(t=>t.id!==C.bodyId),next];C.layoutBody(page);
  }
  for(const section of [...sections.values()].sort((a,b)=>b.index-a.index)){const index=draft.pages.findIndex(p=>p.id===section.id),plan=F.plan(draft,index,ctx,uid,{offset:0});if(plan?.error)throw Error(plan.error);if(plan)draft.pages=plan.pages;}
  draft.pageIndex=Math.max(0,draft.pages.findIndex(p=>p.id===ranges[0].pageId));return draft;
 }
 function offsetAt(t,rows,x,y){const row=rows.find(r=>y<r.y+r.height)||rows.at(-1);if(!row)return 0;for(const item of row.items)if(x<item.x+item.width/2)return item.start;return row.end;}
 function step(note,point,key,ctx){
  const index=note.pages.findIndex(p=>p.id===point.pageId),t=C.bodyText(note.pages[index]);if(!t)return null;const at=Math.max(0,Math.min(t.text.length,point.offset)),chars=Array.from(t.text),previous=Array.from(t.text.slice(0,at)).at(-1)?.length||0,next=Array.from(t.text.slice(at))[0]?.length||0;
  if(key==='ArrowLeft'&&at)return {...point,offset:at-previous};if(key==='ArrowRight'&&at<t.text.length)return {...point,offset:at+next};
  const rows=C.richLayout(ctx,t),rowIndex=Math.max(0,rows.findIndex((r,i)=>at<r.end||i===rows.length-1||t.text[r.end]==='\n'&&at===r.end)),row=rows[rowIndex],x=row?.items.find(c=>c.start===at)?.x??((row?.items.at(-1)?.x||0)+(row?.items.at(-1)?.width||0));
  if(key==='Home')return {...point,offset:row?.items[0]?.start??row?.end??0};if(key==='End')return {...point,offset:row?.end??t.text.length};
  if(key==='ArrowUp'&&rowIndex>0)return {...point,offset:offsetAt(t,rows,x,rows[rowIndex-1].y)};if(key==='ArrowDown'&&rowIndex<rows.length-1)return {...point,offset:offsetAt(t,rows,x,rows[rowIndex+1].y)};
  const direction=['ArrowLeft','ArrowUp'].includes(key)?-1:['ArrowRight','ArrowDown'].includes(key)?1:0;if(!direction)return null;
  for(let i=index+direction;i>=0&&i<note.pages.length;i+=direction){const target=C.bodyText(note.pages[i]);if(!target)continue;let offset=direction<0?target.text.length:0;
   if(key==='ArrowLeft')offset-=Array.from(target.text).at(-1)?.length||0;else if(key==='ArrowRight')offset=Array.from(target.text)[0]?.length||0;else{const layout=C.richLayout(ctx,target);offset=offsetAt(target,layout,x,direction<0?layout.at(-1)?.y||0:0);}return {pageId:note.pages[i].id,offset};}return null;
 }
 function boundaryDelete(note,point,key){
  const index=note.pages.findIndex(p=>p.id===point.pageId),t=C.bodyText(note.pages[index]);if(!t)return null;const back=key==='Backspace';if(back?point.offset!==0:point.offset!==t.text.length)return null;
  const group=F.segment(note.pages,index);for(let i=index+(back?-1:1);i>=group.first&&i<=group.last;i+=back?-1:1){const text=C.bodyText(note.pages[i]).text;if(!text)continue;const count=Array.from(back?text:text.slice(0))[back?Array.from(text).length-1:0].length;
   return back?{start:{pageId:note.pages[i].id,offset:text.length-count},end:point}:{start:point,end:{pageId:note.pages[i].id,offset:count}};}return null;
 }
 function afterInsert(original,draft,point,length){const index=original.pages.findIndex(p=>p.id===point.pageId),group=F.segment(original.pages,index),rootId=original.pages[group.first].id;let at=point.offset+length;for(let i=group.first;i<index;i++)at+=C.bodyText(original.pages[i])?.text.length||0;let i=draft.pages.findIndex(p=>p.id===rootId);if(i<0)i=0;const end=F.segment(draft.pages,i).last;for(;i<=end;i++){const text=C.bodyText(draft.pages[i])?.text||'';if(at<text.length||i===end)return {pageId:draft.pages[i].id,offset:Math.min(at,text.length)};at-=text.length;}}
 function breakMark(host,page,index,remove){
  let mark=host.querySelector?.('.body-page-break');const t=C.bodyText(page);if(!index||t?.pageBreakBefore!=='hard'){mark?.remove();return;}
  if(!mark){mark=document.createElement('span');mark.className='body-page-break';mark.tabIndex=0;mark.setAttribute('role','button');mark.textContent='↳';host.append(mark);}
  const g=C.pageGeometry(page);mark.title='改ページ — クリックして解除';mark.setAttribute('aria-label','この行の前の改ページを解除');Object.assign(mark.style,{left:'max(2px, calc('+((t.x-g.x)*g.zoom/g.w*100)+'% - 22px))',top:((t.y-g.y)*g.zoom/g.h*100)+'%'});mark.onclick=e=>{e.preventDefault();e.stopPropagation();remove(index);};mark.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();remove(index);}};
 }
 function close(){session?.close();}
 function open(h){
  close();const note=h.note,revision=note.updatedAt,view=h.beginPages(),layers=[],editor=h.editor,ctx=h.context,dock=document.createElement('aside');dock.className='paper-text-edit-dock';dock.setAttribute('aria-label','ページをまたぐ文字選択');
  const status=document.createElement('strong'),help=document.createElement('span');help.textContent='文字をドラッグして選択。ページ端で自動スクロールします。';const commands=document.createElement('div');commands.className='paper-text-actions';dock.append(status,help,commands);let start=h.selection?.start||{pageId:note.pages[note.pageIndex||0].id,offset:0},end=h.selection?.end||start,drag=null,frame=0,busy=false,closed=false;
  const valid=()=>h.current()===note&&note.updatedAt===revision;
  const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.className='secondary-small';b.textContent=label;b.onclick=fn;commands.append(b);return b;};
  const controls=[];const selected=()=>extract(note,start,end);
  const input=document.createElement('textarea');input.className='paper-range-input';input.rows=1;input.placeholder='選択した文字を入力で置き換える';input.setAttribute('aria-label','選択範囲への文字入力');let composing=false,inputTimer=0,pendingClose=false;dock.append(input);
  function replaceInput(){clearTimeout(inputTimer);if(composing||!input.value||!valid()){if(pendingClose&&!composing)finish();return;}const text=input.value,ranges=ordered(note,start,end),first={pageId:ranges[0].pageId,offset:ranges[0].start},style=C.richStyle(ranges[0].t.runs?.find(r=>r.start<=first.offset&&r.end>first.offset)||ranges[0].t),draft=change(note,start,end,{insert:{text,runs:[{...style,start:0,end:text.length}]}},ctx,h.uid),point=afterInsert(note,draft,first,text.length);try{h.inlineCommit(note,draft);finish();h.resume?.(point);}catch(e){h.notify(e.message);}}
  input.addEventListener('compositionstart',()=>{composing=true;clearTimeout(inputTimer);});input.addEventListener('compositionend',()=>{composing=false;inputTimer=setTimeout(replaceInput,20);});input.addEventListener('input',()=>{clearTimeout(inputTimer);if(!composing)inputTimer=setTimeout(replaceInput,20);});
  function finish(){if(closed)return;closed=true;clearTimeout(inputTimer);cancelAnimationFrame(frame);for(const {layer} of layers)layer.remove();dock.remove();document.removeEventListener('keydown',keys,true);document.removeEventListener('pointerdown',outside,true);if(session?.close===finish)session=null;view.close?.();h.closed?.();}
  async function apply(operation){if(!valid())throw Error('メモが変わりました。文字を選び直してください');if(busy)return;busy=true;try{const draft=change(note,start,end,operation,ctx,h.uid);await h.commit(note,draft);finish();}finally{busy=false;}}
  async function action(kind){if(busy)return;try{if(!valid()){finish();return;}const data=selected();if(kind==='copy'||kind==='cut'){if(!data.text)return;clipboard=copy(data);try{await navigator.clipboard?.writeText(data.text);}catch{}if(kind==='copy'){status.textContent=data.text.length+'文字をコピーしました';return;}}
   if(kind==='paste'){let text;try{text=await navigator.clipboard?.readText();}catch{}const data=text!==undefined&&text!==clipboard?.text?{text,runs:[]}:clipboard;if(!data){h.notify('先に文字をコピーしてください');return;}await apply({insert:data});}else await apply({insert:{text:'',runs:[]}});
  }catch(e){h.notify(e.message);}}
  for(const [key,label] of [['cut','切り取り'],['copy','コピー'],['paste','貼り付け'],['delete','削除']])controls.push({key,button:button(label,()=>action(key))});
  const format=window.TTBody.idleToolbar({t:C.bodyText(note.pages[note.pageIndex||0])||{size:26,color:'#263a51'},activate:(key,value)=>{apply({patch:{[key]:value}}).catch(e=>h.notify(e.message));}});format.id='cross-page-text-format';dock.append(format);
  button('リンク',()=>{const data=selected();window.TTLinks.dialog({text:data.text,href:data.runs.find(r=>r.href)?.href||'',linked:data.runs.some(r=>r.href),apply:(href,label)=>label===data.text?apply({patch:{href,linkOff:false,autoLink:false}}):apply({insert:{text:label,runs:[{...C.richStyle(data.runs[0]),start:0,end:label.length,href,linkOff:false,autoLink:false}]}}),remove:()=>apply({patch:{href:'',linkOff:true,autoLink:false}})});});button('選択終了',()=>{if(input.value){pendingClose=true;input.blur();replaceInput();}else finish();});
  for(const surface of view.surfaces){const page=note.pages.find(p=>p.id===surface.pageId),t=C.bodyText(page)||{text:'',x:40,y:0,width:C.geometry(page.canvas).w-80,size:26,lineHeight:40,color:'#263a51'},layout=C.richLayout(ctx,t),layer=document.createElement('div');layer.className='paper-character-selection';layer.tabIndex=0;layer.setAttribute('role','group');layer.setAttribute('aria-label',(surface.pageIndex+1)+'ページの文字選択');surface.paper.append(layer);layers.push({surface,t,layout,layer,marks:[]});
   layer.addEventListener('pointerdown',event=>{if(event.button>0||busy)return;if(!valid()){finish();return;}event.preventDefault();event.stopPropagation();const point=hit(event.clientX,event.clientY);if(!point)return;h.pause?.();const before={start:copy(start),end:copy(end)};if(!event.shiftKey)start=point;end=point;drag={id:event.pointerId,x:event.clientX,y:event.clientY,before};layer.setPointerCapture(event.pointerId);layer.focus({preventScroll:true});draw();frame=requestAnimationFrame(scroll);});
   layer.addEventListener('pointermove',event=>{if(drag?.id!==event.pointerId)return;event.preventDefault();drag.x=event.clientX;drag.y=event.clientY;end=hit(drag.x,drag.y)||end;draw();});
   for(const type of ['pointerup','pointercancel','lostpointercapture'])layer.addEventListener(type,event=>{if(drag?.id!==event.pointerId)return;if(type==='pointercancel'){start=drag.before.start;end=drag.before.end;}drag=null;cancelAnimationFrame(frame);draw();input.focus({preventScroll:true});});
   layer.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();});
  }
  function hit(x,y){let nearest,minimum=Infinity;for(const item of layers){const r=item.layer.getBoundingClientRect(),dx=Math.max(r.left-x,0,x-r.right),dy=Math.max(r.top-y,0,y-r.bottom),d=dx*dx+dy*dy;if(d<minimum){nearest={...item,r};minimum=d;}}if(!nearest)return null;const {surface,t,layout,r}=nearest,g=surface.geometry();return {pageId:surface.pageId,offset:offsetAt(t,layout,g.x+(x-r.left)*g.w/r.width/g.zoom-t.x,g.y+(y-r.top)*g.h/r.height/g.zoom-t.y)};}
  function draw(){if(closed)return;const ranges=ordered(note,start,end),map=new Map(ranges.map(r=>[r.pageId,r]));for(const item of layers){for(const m of item.marks)m.remove();item.marks=[];const range=map.get(item.surface.pageId);if(!range||range.start===range.end)continue;const g=item.surface.geometry(),t=item.t;for(const row of item.layout){const items=row.items.filter(c=>c.end>range.start&&c.start<range.end),newline=range.start<=row.end&&range.end>row.end&&t.text[row.end]==='\n';if(!items.length&&!newline)continue;const left=items[0]?.x??((row.items.at(-1)?.x||0)+(row.items.at(-1)?.width||0)),right=(items.at(-1)?items.at(-1).x+items.at(-1).width:left)+(newline?10:0),mark=document.createElement('div');mark.className='paper-character-mark';Object.assign(mark.style,{left:((t.x+left-g.x)*g.zoom/g.w*100)+'%',top:((t.y+row.y-g.y)*g.zoom/g.h*100)+'%',width:(Math.max(4,right-left)*g.zoom/g.w*100)+'%',height:(row.height*g.zoom/g.h*100)+'%'});item.layer.append(mark);item.marks.push(mark);}}
   const data=selected();status.textContent=data.text.length+'文字を選択'+(ranges.length>1?'（'+ranges.length+'ページ）':'');for(const c of controls)c.button.disabled=busy||c.key!=='paste'&&!data.text;for(const control of format.querySelectorAll('button,select'))control.disabled=busy||!data.text;
  }
  function scroll(){frame=0;if(!drag)return;const r=editor.getBoundingClientRect(),host=h.scrollHost?.()||editor,xr=host.getBoundingClientRect(),delta=(v,a,b)=>v<a+40?-Math.min(20,(a+40-v)/2):v>b-40?Math.min(20,(v-b+40)/2):0;const dx=delta(drag.x,xr.left,xr.right),dy=delta(drag.y,r.top,r.bottom);if(dx)host.scrollLeft+=dx;if(dy)editor.scrollTop+=dy;if(dx||dy){end=hit(drag.x,drag.y)||end;draw();}frame=requestAnimationFrame(scroll);}
  function keys(event){
   if(event.defaultPrevented||composing||event.isComposing||event.keyCode===229)return;
   // An empty replacement box proxies paper shortcuts. Once it holds text,
   // native editing must finish before the delayed replacement is committed.
   if(event.target===input){if(input.value)return;}
   else if(event.target.isContentEditable||event.target.closest?.('input,textarea,select,dialog,[role="textbox"]'))return;
   if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)){const next=step(note,end,event.key,ctx);if(!next)return;event.preventDefault();event.stopImmediatePropagation();if(event.shiftKey){end=next;draw();}else{finish();h.resume?.(next);}return;}
   if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();finish();return;}
   if(event.ctrlKey||event.metaKey){const key=event.key.toLowerCase();if(['c','x','v','a'].includes(key)){event.preventDefault();event.stopImmediatePropagation();if(key==='a'){start={pageId:note.pages[0].id,offset:0};end={pageId:note.pages.at(-1).id,offset:C.bodyText(note.pages.at(-1))?.text.length||0};draw();}else action({c:'copy',x:'cut',v:'paste'}[key]);}}
   else if(['Delete','Backspace'].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();action('delete');}
  }
  function outside(event){if(dock.contains(event.target)||event.target.closest?.('.text-link-dialog')||layers.some(({surface})=>surface.paper.contains(event.target)))return;if(input.value){pendingClose=true;if(!composing)replaceInput();}else finish();}
  document.addEventListener('keydown',keys,true);document.addEventListener('pointerdown',outside,true);h.dock.append(dock);session={close:finish};h.opened?.();draw();if(h.drag){drag={id:h.drag.pointerId,x:h.drag.clientX,y:h.drag.clientY,before:{start:copy(start),end:copy(end)}};end=hit(drag.x,drag.y)||end;layers.find(l=>l.surface.pageId===start.pageId)?.layer.setPointerCapture(drag.id);frame=requestAnimationFrame(scroll);draw();}else input.focus({preventScroll:true});return session;
 }
 return {step,boundaryDelete,afterInsert,breakMark,ordered,extract,change,offsetAt,open,close,active:()=>!!session,clipboard:()=>clipboard};
})();
