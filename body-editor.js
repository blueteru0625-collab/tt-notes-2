/* Native editable text: selection stays in the document while toolbar controls operate. */
window.TTBodyRelease='tt-notes-2-rc15';
window.TTBody=(()=>{
 const C=window.SumiCanvas;let state=null;
 const windows=typeof navigator!=='undefined'&&/Windows/i.test(navigator.userAgent);
 const imeActive=e=>!!state?.composing||!!e.isComposing||e.keyCode===229||e.key==='Process';
 const hex=value=>{if(/^#[0-9a-f]{6}$/i.test(value))return value;const a=String(value).match(/[\d.]+/g);return a&&a.length>=3?'#'+a.slice(0,3).map(n=>Math.round(Number(n)).toString(16).padStart(2,'0')).join(''):'#263a51';};
 function styleOf(el){const cs=getComputedStyle(el);let highlight='',underline=false;for(let p=el;p&&p!==state.area.parentElement;p=p.parentElement){const s=getComputedStyle(p);if(!highlight&&s.backgroundColor!=='transparent'&&s.backgroundColor!=='rgba(0, 0, 0, 0)')highlight=hex(s.backgroundColor);if(s.textDecorationLine.includes('underline'))underline=true;}return C.richStyle({size:parseFloat(cs.fontSize),fontFamily:cs.fontFamily,color:el.closest?.('[data-href]')?.dataset.linkColor||hex(cs.color),bold:Number(cs.fontWeight)>=600||cs.fontWeight==='bold',italic:cs.fontStyle==='italic',underline:el.closest?.('[data-href]')?el.closest('[data-href]').dataset.linkUnderline==='true':underline,highlight,...(el.closest?.('[data-href]')?.dataset.href?{href:el.closest('[data-href]').dataset.href}:{}),...(el.closest?.('[data-link-off]')?{linkOff:true}:{}),...(el.closest?.('[data-auto-link]')?{autoLink:true}:{})});}
 // Paragraph boundaries are logical newlines, not editable newline text nodes.
 // Use the same traversal for saving and caret offsets, including empty blocks.
 // Range.cloneContents()/textContent alone cannot count those boundaries.
 function scanText(root,styles=false,index=false){
  let text='',runs=[];const points=new Map(),texts=[],block=n=>['DIV','P','LI'].includes(n.nodeName);
  const append=(value,el)=>{if(!value)return;const start=text.length;text+=value;if(styles)runs.push({start,end:text.length,...styleOf(el)});};
  const walk=node=>{
   if(node.nodeType===3){const start=text.length;append(node.nodeValue,node.parentElement);if(index){points.set(node,start);texts.push({node,start,end:text.length});}return;}
   if(node.nodeType!==1&&node.nodeType!==11)return;
   if(node.nodeName==='BR'){
    if(index)points.set(node,[text.length]);
    // A terminal BR is the browser's caret placeholder. Two consecutive BRs
    // represent one real line break followed by that placeholder.
    const p=node.parentElement,placeholder=node.dataset?.end||p?.childNodes[p.childNodes.length-1]===node&&(block(p)||p===root);
    if(!placeholder)append('\n',p);return;
   }
   const slots=[];let previous=null;
   for(const child of node.childNodes){
    if(previous&&(block(child)||block(previous))&&(block(previous)||!text.endsWith('\n')))append('\n',block(child)?child:node);
    slots.push(text.length);walk(child);previous=child;
   }
   if(node===root&&root.dataset?.flowTail==='true')append('\n',root);
   slots.push(text.length);if(index)points.set(node,slots);
  };
  walk(root);return {text,runs:styles?C.richRuns(runs,text.length):[],points,texts};
 }
 function read(root,styles=true){const {text,runs}=scanText(root,styles);return {text,runs};}
 function pointOffset(scan,node,offset){const point=scan.points.get(node);return typeof point==='number'?point+Math.max(0,Math.min(node.nodeValue.length,offset)):point?.[Math.max(0,Math.min((point?.length||1)-1,offset))]??scan.text.length;}
 function domOffset(node,offset){return pointOffset(scanText(state.area,false,true),node,offset);}
 function applyStyle(el,s){if(s.href){el.dataset.href=s.href;el.dataset.linkColor=s.color;el.dataset.linkUnderline=String(!!s.underline);}if(s.linkOff)el.dataset.linkOff='true';if(s.autoLink)el.dataset.autoLink='true';Object.assign(el.style,{fontSize:s.size+'px',fontFamily:s.fontFamily||'sans-serif',color:s.color,fontWeight:s.bold?'700':'400',fontStyle:s.italic?'italic':'normal',textDecoration:s.underline?'underline':'none',backgroundColor:s.highlight||'transparent',lineHeight:'inherit'});}
 function paintText(area,t,ctx,query=''){
   area.replaceChildren();
   area.dataset.flowTail=String(!!t.flowTail&&t.text.endsWith('\n'));
   const runs=C.richRuns(t.runs,t.text.length),line=C.lineHeight(t),matches=[];
   if(query){
     const lower=t.text.toLocaleLowerCase(),q=query.toLocaleLowerCase();
     let i=0;
     while((i=lower.indexOf(q,i))>=0){matches.push({start:i,end:i+q.length});i+=q.length;}
   }
   let start=0;
   const paragraphs=t.text.split('\n');if(t.flowTail&&paragraphs.at(-1)==='')paragraphs.pop();
   for(const text of paragraphs){
     const div=document.createElement('div');
     div.dataset.visual='true';div.dataset.paragraph='true';
     const prefix=/^[☐☑・■□▢◯○●◇◆→✓➤✧＋+][ \t]*/.exec(text)?.[0]||'';
     let indent=0;
     for(let i=0;i<prefix.length;i++){
       ctx.font=C.textFont(runs.find(r=>r.start<=start+i&&r.end>start+i)||t);
       indent+=ctx.measureText(prefix[i]).width;
     }
     Object.assign(div.style,{minHeight:line+'px',lineHeight:line+'px',whiteSpace:'pre-wrap',paddingLeft:indent+'px',textIndent:(-indent)+'px',boxSizing:'border-box'});
     const end=start+text.length;
     let pos=start;
     while(pos<end){
       const run=runs.find(r=>r.start<=pos&&r.end>pos),match=matches.find(r=>r.start<=pos&&r.end>pos);
       const limit=match?match.end:matches.find(r=>r.start>pos)?.start??end;
       const next=Math.min(limit,run?Math.min(end,run.end):Math.min(end,runs.find(r=>r.start>pos)?.start??end));
       const style=run||C.richStyle(t),span=document.createElement(style.href?'a':'span');if(style.href){span.href=style.href;span.target='_blank';span.rel='noopener noreferrer';span.title=style.href+'（編集中は Ctrl / ⌘＋クリックで開く）';span.addEventListener('click',e=>{if(area.contentEditable==='true'&&!e.ctrlKey&&!e.metaKey)e.preventDefault();e.stopPropagation();});}
       applyStyle(span,match?{...style,highlight:'#fff09a'}:style);
       const offset=C.bodyTextOffset?.(ctx,style,line)||0;
       if(offset)Object.assign(span.style,{position:'relative',top:offset+'px'});
       span.textContent=t.text.slice(pos,next);
       div.append(span);
       pos=next;
     }
     if(!text||prefix.length===text.length){const br=document.createElement('br');br.dataset.end='true';div.append(br);}
     area.append(div);
     start=end+1;
   }
 }
 function updateIndent(){
  if(!state||state.composing)return;const {area,t}=state,ctx=document.getElementById('ink-canvas').getContext('2d');let start=0;
  for(const paragraph of area.querySelectorAll('[data-paragraph]')){const text=read(paragraph,false).text,prefix=/^[☐☑・■□▢◯○●◇◆→✓➤✧＋+][ \t]*/.exec(text)?.[0]||'';let indent=0;for(let i=0;i<prefix.length;i++){ctx.font=C.textFont(t.runs?.find(r=>r.start<=start+i&&r.end>start+i)||t);indent+=ctx.measureText(prefix[i]).width;}paragraph.style.paddingLeft=indent+'px';paragraph.style.textIndent=(-indent)+'px';start+=text.length+1;}
 }
 function beginComposition(confirmed=false){
  if(!state)return;if(state.compositionEnding)finishComposition();
  if(!state.composing){
   const source={...state.t,...read(state.area)},range=offsets();
   state.compositionView=captureView();state.compositionStart=range;state.compositionLength=source.text.length;
   state.compositionSnapshot={source,range,typing:state.typing};state.compositionData=undefined;state.compositionResult=undefined;
   state.beforeView=null;cancelViewRestore();state.composing=true;state.compositionPrimed=true;
  }
  if(confirmed)state.compositionPrimed=false;
 }
 function releaseCompositionPrime(){
  if(!state?.compositionPrimed)return;state.compositionPrimed=false;state.composing=false;state.compositionView=null;state.compositionSnapshot=null;
  for(const resolve of state.readyWaiters||[])resolve();state.readyWaiters=[];
 }
 function finishComposition(editing=state){
  if(!editing||state!==editing||!editing.compositionEnding)return;
  clearTimeout(editing.compositionTimer);editing.compositionEnding=false;editing.composing=false;
  const view=editing.compositionView||captureView();editing.compositionView=null;
  // Final composition input can arrive after compositionend. Never repaint its
  // text nodes or restore a saved Range while the browser is committing them.
  const tap=editing.pendingTap;editing.pendingTap=null;
  const snapshot=editing.compositionSnapshot;editing.compositionSnapshot=null;
  if(snapshot){
   const {source,range}=snapshot,actual=read(editing.area,false).text,before=source.text.slice(0,range.start),after=source.text.slice(range.end);
   // A composition may replace its selection, but it must never rewrite the
   // paragraphs around it. Recover from native DOM damage using the committed
   // IME string and the original model, not the mutated HTML.
   if(actual.length<before.length+after.length||!actual.startsWith(before)||!actual.endsWith(after)){
    const result=editing.compositionResult??editing.compositionData;
    const cancelled=result===''||typeof result!=='string',style=snapshot.typing||C.formatRange(source,0,0,{}).find(r=>r.start<=range.start&&r.end>range.start)||C.richStyle(source);
    const data=cancelled?source:spliceRich(source,range.start,range.end,{text:result,runs:[{...C.richStyle(style),start:0,end:result.length}]});
    const changed=writeText({text:data.text,runs:data.runs},'composition',!cancelled);paint();select(cancelled?range.start:range.start+result.length);
    if(changed){editing.hooks.layout();editing.hooks.save();}
    if(cancelled)editing.hooks.notice?.('変換中の行ずれを検出し、元の文章を保持しました。もう一度入力してください。');
   }
  }
  if(editing.typing){
   const data=read(editing.area),selection=offsets(),start=editing.compositionStart?.start??selection.start,end=start+data.text.length-(editing.compositionLength||0)+(editing.compositionStart?.end-start||0);
   if(end>start){data.runs=C.formatRange({...editing.t,...data},start,end,editing.typing);writeText(data,'composition',true);paint();select(selection.start,selection.end);editing.hooks.layout();editing.hooks.save();}
  }
  save(false,'composition',false,tap?.view||view,!tap);
  if(tap)place(tap.point,tap.view,tap.hit);for(const resolve of editing.readyWaiters||[])resolve();editing.readyWaiters=[];
 }
 function settleComposition(){const editing=state;if(!editing?.compositionEnding)return;clearTimeout(editing.compositionTimer);editing.compositionTimer=setTimeout(()=>finishComposition(editing),20);}
 function paint(){paintText(state.area,state.t,document.getElementById('ink-canvas').getContext('2d'));}
 function preview(page,ctx,query=''){
   const t=C.bodyText(page);if(!t?.text)return null;
   const box=document.createElement('div');box.className='flow-body-view';box.setAttribute('aria-hidden','true');
   const area=document.createElement('div');area.className='body-rich';area.lang='ja';area.contentEditable='false';
   Object.assign(area.style,{fontSize:t.size+'px',fontFamily:t.fontFamily||'sans-serif',color:t.color,lineHeight:C.lineHeight(t)+'px'});
   Object.assign(box.style,{left:t.x+'px',top:t.y+'px',width:t.width+'px',height:Math.max(C.lineHeight(t),C.writingArea(page).bottom-t.y)+'px',overflow:'clip'});
   paintText(area,t,ctx,query);box.append(area);return box;
 }
 let view=null,viewKey=null;
 function renderView(page,g,query=''){
  const paper=document.getElementById('paper'),ink=document.getElementById('ink-canvas');if(!paper||!ink)return;
  if(!view||!view.isConnected){view=document.createElement('div');view.id='sheet-body-view';view.className='body-text-view';view.setAttribute('aria-hidden','true');const area=document.createElement('div');area.className='body-rich';area.lang='ja';area.contentEditable='false';view.append(area);paper.append(view);viewKey=null;}
  const t=page?C.bodyText(page):null;view.hidden=!t?.text||document.getElementById('sheet-text-editor')?.dataset.textId===C.bodyId;if(view.hidden)return;
  const scale=ink.getBoundingClientRect().width/g.w*g.zoom,area=view.firstElementChild,line=C.lineHeight(t);Object.assign(view.style,{left:(t.x-g.x)*scale+'px',top:(t.y-g.y)*scale+'px',width:t.width+'px',height:Math.max(line,C.writingArea(page).bottom-t.y)+'px',overflow:'clip',transform:'scale('+scale+')'});Object.assign(area.style,{color:t.color,fontFamily:t.fontFamily||'sans-serif',fontSize:t.size+'px',lineHeight:line+'px',minHeight:line+'px'});
  const key=JSON.stringify([t,query]);if(key!==viewKey){paintText(area,t,ink.getContext('2d'),query);viewKey=key;}
 }

 function offsets(){const sel=getSelection();if(!sel.rangeCount||!state.area.contains(sel.anchorNode)||!state.area.contains(sel.focusNode))return state.offsets||{start:state.t.text.length,end:state.t.text.length};const r=sel.getRangeAt(0),scan=scanText(state.area,false,true);return {start:pointOffset(scan,r.startContainer,r.startOffset),end:pointOffset(scan,r.endContainer,r.endOffset)};}
 function select(start,end=start){
  if(!state||state.composing)return;const area=state.area,scan=scanText(area,false,true),length=scan.text.length;start=Math.max(0,Math.min(length,start));end=Math.max(start,Math.min(length,end));const collapsed=start===end,r=document.createRange();
  const point=(offset,forward)=>{
   // An empty paragraph's caret belongs before its BR, never in the previous
   // paragraph and never inside the BR (which is a void element).
   for(const row of area.childNodes)if(row.dataset?.paragraph&&!row.textContent&&pointOffset(scan,row,0)===offset)return [row,0];
   let item=scan.texts.find(n=>n.start<=offset&&(forward?offset<n.end:offset<=n.end));
   if(!item)item=scan.texts.findLast(n=>n.end===offset);
   if(item)return [item.node,offset-item.start];
   return [area,offset===0?0:area.childNodes.length];
  };
  r.setStart(...point(start,true));
  // Resolve collapsed ranges only once to preserve forward affinity.
  if(collapsed)r.collapse(true);else r.setEnd(...point(end,false));
  const sel=getSelection();sel.removeAllRanges();sel.addRange(r);state.range=r.cloneRange();state.offsets={start,end};
 }

 function selectionEdges(){const range=offsets(),sel=getSelection(),scan=scanText(state.area,false,true),at=(node,offset)=>state.area.contains(node)?pointOffset(scan,node,offset):range.end;return {...range,anchor:at(sel.anchorNode,sel.anchorOffset??sel.getRangeAt(0).startOffset),focus:at(sel.focusNode,sel.focusOffset??sel.getRangeAt(0).endOffset)};}
 function protectCaret(){}
 function selectionChanged(){remember();}
 function moveToBlankRow(event){
   const up=event.key==='ArrowUp';
   if((!up&&event.key!=='ArrowDown')||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey)return;
   const sel=getSelection();
   if(!sel.rangeCount||!sel.isCollapsed)return;
   const anchor=sel.anchorNode;
   const row=(anchor?.nodeType===3?anchor.parentElement:anchor)?.closest?.('[data-paragraph]');
   if(!row||row.parentElement!==state.area)return;
   const target=up?row.previousElementSibling:row.nextElementSibling;
   if(!target?.dataset.paragraph||target.textContent.trim())return;

   // Let the browser navigate wrapped lines inside the current paragraph.
   const pitch=C.lineHeight(state.t)*state.hooks.geometry().scale;
   const rowRect=row.getBoundingClientRect();
   if(rowRect.height>pitch*1.5){
     const rect=sel.getRangeAt(0).getClientRects()[0];
     if(!rect)return;
     const center=rect.top+rect.height/2;
     if(up?center>=rowRect.top+pitch:center<rowRect.bottom-pitch)return;
   }
   const offset=domOffset(target,0);
   event.preventDefault();
   select(offset);
   target.scrollIntoView({block:'nearest',inline:'nearest'});
 }

 function remember(){if(!state||state.composing)return;const sel=getSelection();if(sel.rangeCount&&state.area.contains(sel.anchorNode)&&state.area.contains(sel.focusNode)){state.range=sel.getRangeAt(0).cloneRange();state.offsets=offsets();if(state.offsets.start!==state.offsets.end)state.typing=null;const st=state.typing||styleOf(sel.anchorNode.nodeType===3?sel.anchorNode.parentElement:state.area);if(state.controls){state.controls.color.value=st.color;state.controls.highlight.value=st.highlight;state.controls.size.value=[18,22,26,32,36,48,60,72].includes(st.size)?String(st.size):'0';for(const [key,b] of Object.entries(state.controls.flags))b.setAttribute('aria-pressed',String(st[key]));}position();}}
 function restore(){state.area.focus({preventScroll:true});if(state.range&&state.area.contains(state.range.startContainer)&&state.area.contains(state.range.endContainer)){const sel=getSelection();sel.removeAllRanges();sel.addRange(state.range);}else select(state.offsets?.start||0,state.offsets?.end||0);}
 const sameRuns=(a,b)=>JSON.stringify(a||[])===JSON.stringify(b||[]);
 function writeText(data,group='',trackStyle=false){
   const {t,hooks}=state,changed=data.text!==t.text;
   const styleChanged=!sameRuns(data.runs,t.runs);
   if(changed||trackStyle&&styleChanged)hooks.before?.(group);
   Object.assign(t,data);
   return changed||styleChanged;
 }
 function caretRect(){
  if(!state)return null;const sel=getSelection();if(!sel.rangeCount||!state.area.contains(sel.focusNode||sel.anchorNode))return null;
  const range=sel.getRangeAt(0).cloneRange();range.collapse(false);const rect=range.getClientRects()[0];if(rect?.height)return {top:rect.top,bottom:rect.bottom??rect.top+rect.height};
  const {g,scale}=state.hooks.geometry(),at=offsets().end,ctx=document.getElementById('ink-canvas').getContext('2d'),lines=C.richLayout(ctx,{...state.t,text:state.t.text.slice(0,at),flowTail:false}),row=lines.at(-1),box=state.area.getBoundingClientRect(),top=box.top+(row?.y||0)*scale;return {top,bottom:top+(row?.height||C.lineHeight(state.t))*scale};
 }
 function captureView(){const editor=document.getElementById?.('editor');if(!editor)return null;const flow=document.getElementById('page-flow'),caret=caretRect();return {top:editor.scrollTop,left:editor.scrollLeft,flowLeft:flow?.scrollLeft||0,caretTop:caret?.top};}
 function stableView(){return state?.viewRestore?.viewport||captureView();}
 function cancelViewRestore(){if(!state)return;if(typeof cancelAnimationFrame==='function')cancelAnimationFrame(state.viewFrame||0);state.viewFrame=0;state.viewRestore=null;}
 function restoreView(view,reveal=true){
  if(!view||!state)return;const editing=state,editor=document.getElementById?.('editor');if(!editor)return;
  cancelViewRestore();const correction={viewport:view};editing.viewRestore=correction;
  const apply=()=>{if(state!==editing||editing.viewRestore!==correction)return;editor.scrollTop=view.top;editor.scrollLeft=view.left;const flow=document.getElementById('page-flow');if(flow)flow.scrollLeft=view.flowLeft;
   if(reveal){let caret=caretRect();if(view.anchor&&caret&&Number.isFinite(view.caretTop)){editor.scrollTop+=caret.top-view.caretTop;caret=caretRect();}const box=editor.getBoundingClientRect();if(caret){if(caret.top<box.top+8)editor.scrollTop+=caret.top-box.top-8;else if(caret.bottom>box.bottom-12)editor.scrollTop+=caret.bottom-box.bottom+12;}}
   correction.viewport=captureView();
  };apply();
  // Native deletion may scroll the selection after input or after the first
  // layout frame. Pagination must inherit our stable position during both.
  if(typeof requestAnimationFrame==='function'){let remaining=2;const settle=()=>{if(state!==editing||editing.viewRestore!==correction)return;editing.viewFrame=0;apply();if(--remaining)editing.viewFrame=requestAnimationFrame(settle);else editing.viewRestore=null;};editing.viewFrame=requestAnimationFrame(settle);}else editing.viewRestore=null;
 }
 function save(reflow=false,group='',trackStyle=false,view=stableView(),reveal=true){
   const selection=offsets(),raw=read(state.area),data=C.autoLinks?C.autoLinks({...state.t,...raw}):raw,linked=!sameRuns(data.runs,raw.runs);
   const changed=writeText({text:data.text,runs:data.runs},group,trackStyle||linked);
   if(changed){updateIndent();state.hooks.layout();}
   if(reflow||linked){paint();select(selection.start,selection.end);}
   if(changed)state.hooks.save();
   remember();restoreView(view,reveal);
 }
 function insert(text,style,group=''){
  if(!state||state.composing)return;const view=state.beforeView||stableView();state.beforeView=null;cancelViewRestore();restore();
  const sel=getSelection(),r=sel.getRangeAt(0),inherited=style||state.typing||styleOf(r.startContainer.nodeType===3?r.startContainer.parentElement:state.area),range=offsets(),source={...state.t,...read(state.area)};
  // Explicit edits splice logical text. Deleting a Range across block edges
  // does not itself merge the paragraphs and used to leave stray empty rows.
  let next=spliceRich(source,range.start,range.end,{text,runs:text?[{...C.richStyle(inherited),start:0,end:text.length}]:[]});
  if(C.autoLinks)next=C.autoLinks({...state.t,...next});
  const changed=writeText({text:next.text,runs:next.runs},group,true);paint();select(range.start+text.length);
  if(changed){state.hooks.layout();state.hooks.save();}remember();restoreView(view);
 }
 function bulletPlan(text,start,symbol){
  const at=Math.max(0,Math.min(text.length,start)),line=at===0?0:text.lastIndexOf('\n',at-1)+1;
  const old=/^[☐☑・■□▢◯○●◇◆→✓➤✧＋+][ \t]*/.exec(text.slice(line))?.[0]||'';
  return {start:line,end:line+old.length,text:symbol||'',delta:(symbol?symbol.length:0)-old.length};
 }
 function emptyLinePlan(text,at){const start=at===0?0:text.lastIndexOf('\n',at-1)+1,next=text.indexOf('\n',start),end=next<0?text.length:next;if(text.slice(start,end).trim())return null;return next>=0?{start,end:next+1,text:''}:start>0?{start:start-1,end,text:''}:null;}
 function editPlan(text,start,end,key){if(start===end){if(key==='backspace'&&start>0&&text[start-1]==='\n')return {start:start-1,end:start,text:''};if(key==='delete'&&text[start]==='\n')return {start,end:start+1,text:''};}const line=(start===0?0:text.lastIndexOf('\n',start-1)+1),m=/^[☐☑・■□▢◯○●◇◆→✓➤✧＋+][ \t]*/.exec(text.slice(line));if(!m)return null;const prefix=m[0],stop=text.indexOf('\n',line),tail=text.slice(line+prefix.length,stop<0?text.length:stop);if(key==='enter'){if(!tail.trim())return {start:line,end:line+prefix.length,text:''};return {start,end,text:'\n'+prefix[0].replace('☑','☐')+(prefix.length>1?' ':'')};}if(start===end&&((key==='backspace'&&start===line+prefix.length)||(key==='delete'&&start===line)))return {start:line,end:line+prefix.length,text:''};return null;}
 function bullet(symbol){
  if(!state||state.composing)return false;
  const view=captureView();restore();const selection=offsets(),source=read(state.area,false).text,plan=bulletPlan(source,selection.start,symbol);
  const next=plan.end,run=C.richRuns(state.t.runs,source.length).find(r=>r.start<=next&&r.end>next),style=state.typing||run||C.richStyle(state.t);
  select(plan.start,plan.end);insert(plan.text,style);
  const adjust=n=>Math.max(plan.start+plan.text.length,n+plan.delta);
  select(adjust(selection.start),adjust(selection.end));remember();restoreView(view);return true;
 }
 function syncSize(size){const t=state.t;t.bodyFontSize=t.size;const largest=Math.max(size||0,...C.richRuns(t.runs,t.text.length).map(r=>r.size),t.runs?.length?0:t.size);t.bodyFontSize=t.size=largest;state.hooks.resizeLines?.(largest*1.5);state.hooks.layout();}
 function format(key,value,group=''){
   if(!state||state.composing)return;
   const view=captureView(),patch=typeof key==='object'?key:{[key]:value};
   restore();
   const selection=offsets(),t=state.t;
   if(selection.start===selection.end){
     const anchor=getSelection().anchorNode;
     state.typing={...(state.typing||styleOf(anchor.nodeType===3?anchor.parentElement:state.area)),...patch};
     if(patch.size&&patch.size!==t.size){state.hooks.before?.(group);syncSize(patch.size);state.hooks.save();}
     position();
     state.status.textContent='これから入力する文字に適用';restoreView(view);
     return;
   }
   const source=read(state.area);
   const runs=C.formatRange({...t,...source},selection.start,selection.end,patch);
   if(sameRuns(runs,source.runs))return;
   state.hooks.before?.(group);
   Object.assign(t,{text:source.text,runs});
   if(patch.size)syncSize();
   paint();select(selection.start,selection.end);
   state.hooks.save();state.hooks.layout();
   state.status.textContent='選択した文字に適用 · 自動保存';
   remember();restoreView(view);
 }
 function position(){if(!state)return;const {t,area,box,hooks}=state,{g,scale}=hooks.geometry(),pitch=hooks.pitch?.()||C.lineHeight(t),line=C.lineHeight(t);Object.assign(box.style,{left:(t.x-g.x)*scale+'px',top:(t.y-g.y)*scale+'px',width:t.width+'px',height:Math.max(line,(hooks.writingBottom?.()??g.y+g.h/g.zoom)-t.y)+'px',overflow:'clip',transform:'scale('+scale+')'});Object.assign(area.style,{fontSize:t.size+'px',lineHeight:line+'px',minHeight:box.style.height});for(const paragraph of area.querySelectorAll('[data-paragraph]')){paragraph.style.lineHeight=line+'px';paragraph.style.minHeight=line+'px';}const sel=getSelection();let top=0,left=0;const active=sel.rangeCount&&area.contains(sel.anchorNode);if(active){const r=sel.getRangeAt(0).cloneRange();r.collapse(false);const rect=r.getClientRects()[0],origin=area.getBoundingClientRect();if(rect&&rect.height){top=Math.max(0,(rect.top-origin.top)/scale);left=Math.max(0,(rect.left-origin.left)/scale);}else{const before=read(area,false).text.slice(0,domOffset(r.startContainer,r.startOffset)),ctx=document.getElementById('ink-canvas').getContext('2d'),lines=C.richLayout(ctx,{...t,text:before,flowTail:false}),last=lines.at(-1);if(last){top=last.y;left=last.items.reduce((sum,item)=>sum+item.width,0);}}}
   // Glyph bounds include font ascenders; snap the writing band to the paper grid.
   const row=Math.max(0,Math.floor((t.y+top+Math.min(t.size,line)/2)/pitch))*pitch-t.y;
   box.style.setProperty('--body-line-top',row+'px');box.style.setProperty('--body-line-height',pitch+'px');
   let caret=box.querySelector('.body-caret');if(!caret){caret=document.createElement('span');caret.className='body-caret';caret.setAttribute('aria-hidden','true');box.append(caret);}caret.hidden=!active||!sel.isCollapsed||document.activeElement!==area;Object.assign(caret.style,{left:left+'px',top:(row+pitch*.1)+'px',height:(pitch*.8)+'px'});
 }

 function idleToolbar({t,activate}){
   const bar=document.createElement('div');bar.id='body-idle-controls';bar.className='body-format-row';bar.setAttribute('aria-label','文字の書式と行編集');
   const size=document.createElement('select');size.className='body-text-size';size.setAttribute('aria-label','選択文字のサイズ');
   for(const n of [0,18,22,26,32,36,48,60,72]){const option=document.createElement('option');option.value=n;option.textContent=n?n+'px':'標準';size.append(option);}size.value='0';size.onchange=()=>activate('size',Number(size.value)||t.size);bar.append(size);
   bar.append(window.TTColors.create({value:t.color,label:'文字',showArrow:false,onChange:value=>activate('color',value)}));
   for(const [key,text,name] of [['bold','B','太字'],['italic','I','斜体'],['underline','U','下線']]){const b=document.createElement('button');b.type='button';b.className='text-format '+key;b.textContent=text;b.setAttribute('aria-label',name);b.setAttribute('aria-pressed',String(!!t[key]));b.onclick=()=>activate(key,!t[key]);bar.append(b);}
   bar.append(window.TTColors.create({value:t.highlight||'',label:'背景',clear:true,marker:true,showArrow:false,onChange:value=>activate('highlight',value)}));
   return bar;
 }
 function open(hooks){const view=hooks.viewport||captureView();close();const t=hooks.t,box=document.createElement('div');box.id='sheet-text-editor';box.className='body-editor';if(windows)box.classList.add('native-caret');box.dataset.textId=t.id;const area=document.createElement('div');area.className='body-rich';area.style.color=t.color;area.style.fontFamily=t.fontFamily||'sans-serif';area.contentEditable='true';area.lang='ja';area.inputMode='text';area.setAttribute('role','textbox');area.setAttribute('aria-multiline','true');area.setAttribute('aria-label','本文');area.dataset.placeholder='ここから書き始める…';box.append(area);const bar=document.createElement('div');bar.id='sheet-text-controls';bar.className='body-format-row';const status=document.createElement('span');status.className='body-edit-status';status.setAttribute('role','status');status.hidden=true;state={hooks,t,box,area,bar,status,typing:null};document.getElementById('editor')?.classList.add('body-typing');document.getElementById('paper').classList.add('body-input');document.getElementById('paper').append(box);document.querySelector('.ink-toolbar').after(bar);
   const releaseView=()=>{if(state?.area!==area)return;state.beforeView=null;state.compositionView=null;cancelViewRestore();};
   for(const event of ['pointerdown','touchstart','wheel'])document.addEventListener(event,releaseView,{capture:true,passive:true});
   const scroller=document.getElementById('editor'),onScroll=()=>{if(state?.area!==area)return;const view=state.viewRestore?.viewport;if(!view||Math.abs(scroller.scrollTop-view.top)>1||Math.abs(scroller.scrollLeft-view.left)>1)releaseView();};
   scroller?.addEventListener('scroll',onScroll,{passive:true});
   state.releaseView=()=>{for(const event of ['pointerdown','touchstart','wheel'])document.removeEventListener(event,releaseView,true);scroller?.removeEventListener?.('scroll',onScroll);};
   area.addEventListener('keydown',e=>{if(state?.area!==area)return;if(e.isComposing||e.keyCode===229||e.key==='Process'){beginComposition();return;}if(state.compositionPrimed)releaseCompositionPrime();const view=stableView();cancelViewRestore();state.beforeView=['Backspace','Delete','Enter'].includes(e.key)&&!imeActive(e)?view:null;},true);
   const keep=()=>remember();bar.addEventListener('pointerdown',keep,true);const label=(text,input)=>{const l=document.createElement('label');l.className='rich-format-label';l.append(document.createTextNode(text),input);bar.append(l);};
   const size=document.createElement('select');size.className='body-text-size';for(const n of [0,18,22,26,32,36,48,60,72]){const o=document.createElement('option');o.value=n;o.textContent=n?n+'px':'標準';size.append(o);}size.value='0';size.setAttribute('aria-label','選択文字のサイズ');size.onchange=()=>format('size',Number(size.value)||t.size);bar.append(size);
   const color=window.TTColors.create({value:t.color,label:'文字',showArrow:false,onChange:value=>format('color',value)});bar.append(color);
   const flags={};for(const [key,text,name] of [['bold','B','太字'],['italic','I','斜体'],['underline','U','下線']]){const b=document.createElement('button');b.type='button';b.className='text-format '+key;flags[key]=b;b.textContent=text;b.setAttribute('aria-label',name);b.onpointerdown=e=>{remember();e.preventDefault();};b.onclick=()=>{const old=state.typing?.[key]??(state.range?styleOf(state.range.startContainer.nodeType===3?state.range.startContainer.parentElement:area)[key]:false);format(key,!old);b.setAttribute('aria-pressed',String(!old));};bar.append(b);}
   const highlight=window.TTColors.create({value:'',label:'背景',clear:true,marker:true,showArrow:false,onChange:value=>format('highlight',value)});bar.append(highlight);state.controls={size,color,highlight,flags};
   const menus=document.getElementById('body-format-menus');if(menus)bar.append(...menus.children);bar.append(status);
   area.addEventListener('input',e=>{
     if(state?.area!==area)return;
     if(state.compositionEnding){if(typeof e.data==='string'&&state.compositionResult===undefined)state.compositionResult=e.data;settleComposition();return;}
     if(e.isComposing||e.inputType==='insertCompositionText'){beginComposition(true);if(typeof e.data==='string')state.compositionData=e.data;return;}
     if(state.compositionPrimed&&!e.isComposing&&e.inputType!=='insertCompositionText')releaseCompositionPrime();
     if(!imeActive(e)){const view=state.beforeView;state.beforeView=null;save(false,e.inputType,e.inputType?.startsWith('format'),view||stableView());}
   });
   area.addEventListener('compositionstart',()=>{
     if(state?.area!==area)return;
     beginComposition(true);
   });
   area.addEventListener('compositionupdate',e=>{if(state?.area===area&&typeof e.data==='string')state.compositionData=e.data;});
   area.addEventListener('compositionend',e=>{
     if(state?.area!==area)return;state.compositionResult=typeof e.data==='string'?e.data:undefined;state.compositionPrimed=false;state.compositionEnding=true;settleComposition();
   });
   area.addEventListener('beforeinput',e=>{
     if(state?.area!==area)return;
     if(!state.compositionEnding&&(e.isComposing||e.inputType==='insertCompositionText')){beginComposition(true);return;}
     if(state.compositionPrimed&&!e.isComposing)releaseCompositionPrime();
     if(imeActive(e)||hooks.history?.(e))return;
     const view=state.beforeView||stableView();cancelViewRestore();state.beforeView=view;protectCaret();
     if(['insertParagraph','insertLineBreak'].includes(e.inputType)){
       e.preventDefault();
       remember();
       const data=read(state.area,false).text,sel=offsets(),plan=editPlan(data,sel.start,sel.end,'enter');
       if(plan){select(plan.start,plan.end);insert(plan.text);}
       else insert('\n');
     }else if(['deleteContentBackward','deleteContentForward'].includes(e.inputType)){
       const sel=offsets();if(hooks.boundary?.(e.inputType==='deleteContentBackward'?'Backspace':'Delete',sel,false)){e.preventDefault();return;}const plan=editPlan(read(state.area,false).text,sel.start,sel.end,e.inputType==='deleteContentBackward'?'backspace':'delete');
       if(plan){e.preventDefault();select(plan.start,plan.end);insert(plan.text);}
     }else if(state.typing&&e.inputType==='insertText'&&e.data){
       e.preventDefault();remember();insert(e.data,undefined,e.inputType);
     }
   });
   let tap;area.addEventListener('pointerdown',e=>{if(state?.area!==area||e.button>0)return;state.typing=null;cancelViewRestore();state.beforeView=null;state.compositionView=null;tap={id:e.pointerId,pointerType:e.pointerType,x:e.clientX,y:e.clientY,view:captureView(),rect:area.getBoundingClientRect(),hit:hitCaret(e.clientX,e.clientY)};});area.addEventListener('pointercancel',()=>tap=null);
   const extendDrag=e=>{if(!tap||tap.id!==e.pointerId||tap.pointerType==='touch'||state?.area!==area||state.composing||!e.buttons||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<8)return;const r=area.getBoundingClientRect(),v=document.getElementById?.('editor')?.getBoundingClientRect(),edge=v&&(e.clientY<v.top+24||e.clientY>v.bottom-24||e.clientX<v.left+24||e.clientX>v.right-24);if(!edge&&e.clientY>=r.top&&e.clientY<=r.top+r.height&&e.clientX>=r.left&&e.clientX<=r.left+r.width)return;const sel=getSelection();if(!area.contains(sel.anchorNode))return;const drag={offset:domOffset(sel.anchorNode,sel.anchorOffset??sel.getRangeAt(0).startOffset),pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY};if(hooks.crossSelection?.(drag)){e.preventDefault();tap=null;}};
   // Mouse events leave the contenteditable when a drag crosses the paper edge.
   // Track on the document, retaining native selection until that boundary.
   document.addEventListener('pointermove',extendDrag,true);
   const endDrag=()=>{tap=null;};document.addEventListener('pointerup',endDrag);document.addEventListener('pointercancel',endDrag);
   state.releaseDrag=()=>{document.removeEventListener('pointermove',extendDrag,true);document.removeEventListener('pointerup',endDrag);document.removeEventListener('pointercancel',endDrag);tap=null;};
   area.addEventListener('pointerup',e=>{const origin=tap;tap=null;if(!origin||Math.hypot(e.clientX-origin.x,e.clientY-origin.y)>8||state?.area!==area)return;const {scale}=hooks.geometry(),rect=origin.rect,point=[t.x+(e.clientX-rect.left)/scale,t.y+(e.clientY-rect.top)/scale];if(state.composing){state.pendingTap={point,view:origin.view,hit:origin.hit};return;}if(!getSelection().isCollapsed)return;place(point,origin.view,origin.hit);});
   area.addEventListener('paste',e=>{if(state?.area!==area||state.composing)return;e.preventDefault();remember();const text=e.clipboardData.getData('text/plain'),clip=window.TTTextSelection?.clipboard();if(clip?.text===text){const view=captureView(),range=offsets(),next=spliceRich({...state.t,...read(area)},range.start,range.end,clip);state.hooks.before?.();Object.assign(state.t,next);paint();select(range.start+text.length);state.hooks.layout();state.hooks.save();remember();restoreView(view);}else insert(text);});area.addEventListener('keydown',e=>{if(state?.area!==area||imeActive(e)||hooks.history?.(e))return;if(e.key.toLowerCase()==='a'&&(e.ctrlKey||e.metaKey)&&hooks.selectAll?.()){e.preventDefault();}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();insert('\n');hooks.pageBreak?.();}else if(e.key==='Escape'){e.preventDefault();hooks.done();}else if(hooks.boundary?.(e.key,selectionEdges(),e.shiftKey)){e.preventDefault();}else moveToBlankRow(e);});area.addEventListener('keyup',()=>{if(state?.area===area&&state.compositionPrimed){releaseCompositionPrime();save(false,'',false,captureView(),false);state.hooks.save();}});area.addEventListener('blur',()=>{if(state?.area===area){releaseCompositionPrime();if(!state.composing)save(false,'',false,captureView(),false);}});document.addEventListener('selectionchange',selectionChanged);paint();area.focus({preventScroll:true});select(hooks.selection?.start??t.text.length,hooks.selection?.end??hooks.selection?.start??t.text.length);position();restoreView(view,!!hooks.viewport);
 }
 function ready(){if(!state?.composing)return Promise.resolve();const editing=state;return new Promise(resolve=>{(editing.readyWaiters||=[]).push(resolve);editing.area.blur();if(editing.compositionEnding)settleComposition();});}
 function close(){if(!state)return;if(state.composing){state.compositionEnding=true;finishComposition();}for(const resolve of state.readyWaiters||[])resolve();clearTimeout(state.compositionTimer);cancelViewRestore();state.releaseView?.();state.releaseDrag?.();document.getElementById('editor')?.classList.remove('body-typing');const menus=document.getElementById('body-format-menus');if(menus)for(const control of state.bar.querySelectorAll('.bullet-menu,.line-edit-menu,#body-input-done,.text-selection-button,.text-link-button')){if(control.tagName==='DETAILS')control.open=false;menus.append(control);}const changed=writeText(read(state.area));if(changed)state.hooks.save();document.removeEventListener('selectionchange',selectionChanged);state.area.onblur=null;state=null;}
 function checkpoint(){if(!state||state.composing)return null;return {selection:offsets(),text:state.t.text,typing:state.typing,viewport:stableView()};}
 // Use browser layout for visible paragraphs. Canvas estimates can wrap a
 // long meeting-attendee paragraph differently from the editable DOM.
 function hitCaret(x,y){
  if(!state||!document.caretPositionFromPoint&&!document.caretRangeFromPoint)return null;
  const area=state.area,box=area.getBoundingClientRect();if(x<box.left||x>box.left+box.width)return null;
  const row=Array.from(area.children).find(row=>{const r=row.getBoundingClientRect();return y>=r.top&&y<r.top+r.height;});if(!row)return null;
  if(!read(row,false).text)return {node:row,offset:0};
  try{
   const pos=document.caretPositionFromPoint?.(x,y),range=pos?null:document.caretRangeFromPoint?.(x,y),node=pos?.offsetNode||range?.startContainer,offset=pos?.offset??range?.startOffset;
   if(node&&row.contains(node)&&Number.isInteger(offset))return {node,offset};
  }catch{}
  return null;
 }
 function place(point,view=captureView(),hit=null){
   if(!state)return false;if(state.composing){state.pendingTap={point,view,hit};return true;}
   const {t,area,hooks}=state,{g}=hooks.geometry(),ctx=document.getElementById('ink-canvas').getContext('2d'),bottom=hooks.writingBottom?.()??g.y+g.h/g.zoom;
   if(point[1]>=bottom)return false;cancelViewRestore();state.beforeView=null;
   if(!hit){const rect=area.getBoundingClientRect(),scale=hooks.geometry().scale;hit=hitCaret(rect.left+(point[0]-t.x)*scale,rect.top+(point[1]-t.y)*scale);}
   if(hit&&area.contains(hit.node)){area.focus({preventScroll:true});select(domOffset(hit.node,hit.offset));state.typing=null;remember();restoreView(view,false);return true;}
   const data=read(area),x=Math.max(0,Math.min(t.width-1,point[0]-t.x)),y=Math.max(0,point[1]-t.y),rows=C.richLayout(ctx,{...t,...data}),last=rows.at(-1);
   area.focus({preventScroll:true});
   if(last&&y>=last.y+last.height){select(data.text.length);insert('\n'.repeat(Math.min(1000,1+Math.floor((y-last.y-last.height)/C.lineHeight(t)))));}
   else{const row=rows.find(row=>y<row.y+row.height)||last;let offset=row?.end??0;for(const item of row?.items||[]){if(x<item.x+item.width/2){offset=item.start;break;}}select(offset);remember();}
   state.typing=null;restoreView(view,false);return true;
 }
 function lineInfo(){if(!state||state.composing)return null;const text=read(state.area,false).text,s=offsets(),line=n=>text.slice(0,n).split('\n').length;return {count:text.split('\n').length,start:line(s.start),end:line(s.end>s.start&&text[s.end-1]==='\n'?s.end-1:s.end)};}
 function deleteRows(first,last){
   if(!state||state.composing)return false;const view=captureView(),text=read(state.area,false).text,rows=text.split('\n');
   first=Math.max(1,Math.min(rows.length,first));last=Math.max(first,Math.min(rows.length,last));
   let start=0;for(let i=1;i<first;i++)start+=rows[i-1].length+1;
   let end=start;for(let i=first;i<=last;i++)end+=rows[i-1].length+(i<rows.length?1:0);
   select(start,end);const done=lineAction('delete');restoreView(view);return done;
 }
 let lineClipboard=null;
 function lineBounds(text,start,end=start){const a=start?text.lastIndexOf('\n',start-1)+1:0;const last=end>start&&text[end-1]==='\n'?end-1:end;const n=text.indexOf('\n',last);return {start:a,end:n<0?text.length:n+1};}
 function spliceRich(t,start,end,clip){const delta=clip.text.length-(end-start),runs=[];for(const r of C.formatRange(t,0,0,{})){if(r.start<start)runs.push({...r,end:Math.min(start,r.end)});if(r.end>end)runs.push({...r,start:Math.max(end,r.start)+delta,end:r.end+delta});}for(const r of clip.runs||[])runs.push({...r,start:r.start+start,end:r.end+start});return {text:t.text.slice(0,start)+clip.text+t.text.slice(end),runs:C.richRuns(runs,t.text.length+delta)};}
 function lineAction(action){if(!state||state.composing)return false;const view=captureView();restore();const selection=offsets(),t={...state.t,...read(state.area)},range=lineBounds(t.text,selection.start,selection.end);let start=range.start,end=range.end,clip={text:'',runs:[]};
 if(action==='copy'||action==='cut'){const runs=C.formatRange(t,0,0,{}).filter(r=>r.end>start&&r.start<end).map(r=>({...r,start:Math.max(start,r.start)-start,end:Math.min(end,r.end)-start}));lineClipboard={text:t.text.slice(start,end),runs};if(!lineClipboard.text.endsWith('\n'))lineClipboard.text+='\n';if(action==='copy'){state.status.textContent='行をコピーしました';return true;}}
 if(action==='paste'){if(!lineClipboard){state.status.textContent='先に行をコピー／切り取りしてください';return true;}end=start;clip=lineClipboard;}
 else if(action==='insert'){end=start;clip={text:'\n',runs:[]};}
 else if((action==='delete'||action==='cut')&&end===t.text.length&&start>0&&(start===end||t.text[end-1]!=='\n'))start--;
 const next=spliceRich(t,start,end,clip);if(next.text===t.text&&sameRuns(next.runs,t.runs))return true;state.hooks.before?.();Object.assign(state.t,next);paint();select(Math.min(start,next.text.length));state.hooks.layout();state.hooks.save();remember();restoreView(view);return true;}
 function linkInfo(){
  if(!state||state.composing)return null;restore();const t={...state.t,...read(state.area)},range=offsets();let {start,end}=range;const runs=C.formatRange(t,0,0,{}),link=runs.find(r=>r.href&&r.start<=start&&r.end>start)||runs.find(r=>r.href&&r.end===start);
  if(start===end&&link){let first=runs.indexOf(link),last=first;while(first>0&&runs[first-1].href===link.href&&runs[first-1].end===runs[first].start)first--;while(last+1<runs.length&&runs[last+1].href===link.href&&runs[last].end===runs[last+1].start)last++;start=runs[first].start;end=runs[last].end;}return {owner:state.t,start,end,text:t.text.slice(start,end),href:link?.href||'',linked:!!link};
 }
 function changeLink(info,href,label,remove=false){
  if(!state||state.composing)throw Error('文字変換を確定してから操作してください');const view=captureView(),t={...state.t,...read(state.area)};if(info.owner!==state.t||t.text.slice(info.start,info.end)!==info.text)throw Error('選択範囲が変わりました。選び直してください');
  const patch=remove?{href:'',linkOff:true,autoLink:false}:{href:C.safeLink(href),linkOff:false,autoLink:false};if(!remove&&!patch.href)throw Error('WEBアドレスを確認してください');state.hooks.before?.();let next;
  if(remove||label===info.text){next={...t,runs:C.formatRange(t,info.start,info.end,patch)};}
  else{const style=C.formatRange(t,0,0,{}).find(r=>r.start<=info.start&&r.end>info.start)||C.richStyle(t);next=spliceRich(t,info.start,info.end,{text:label,runs:[{...style,...patch,start:0,end:label.length}]});}
  Object.assign(state.t,next);paint();select(info.start,info.start+(remove?info.text.length:label.length));state.hooks.layout();state.hooks.save();remember();restoreView(view);return true;
 }
 function done(){state?.hooks.done();}
 function focus(){state?.area.focus({preventScroll:true});}
 Object.assign(window.TTLinks||{}, {info:linkInfo,change:changeLink});
 return {open,close,position,focus,remember,bullet,bulletPlan,editPlan,emptyLinePlan,lineAction,lineBounds,spliceRich,done,renderView,preview,checkpoint,place,lineInfo,deleteRows,idleToolbar,format,ready};
})();
