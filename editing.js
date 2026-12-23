/* Mixed-content clipboard and note-list selection. The clipboard stays on this device. */
window.TTEditing=(()=>{
 const clone=x=>structuredClone(x),$=id=>document.getElementById(id);
 const rect=(a,b)=>({x:Math.min(a[0],b[0]),y:Math.min(a[1],b[1]),w:Math.abs(a[0]-b[0]),h:Math.abs(a[1]-b[1])});
 const overlap=(a,b)=>a.x<=b.x+b.w&&a.x+a.w>=b.x&&a.y<=b.y+b.h&&a.y+a.h>=b.y;
 function bounds(kind,o,ctx){if(kind==='strokes'){const shape=window.SumiCanvas.shapeBounds(o,2);if(shape)return shape;let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;for(const p of o.points){left=Math.min(left,p[0]);right=Math.max(right,p[0]);top=Math.min(top,p[1]);bottom=Math.max(bottom,p[1]);}const pad=Math.max(2,o.size*(o.tool==='marker'?5.5:1)/2);return {x:left-pad,y:top-pad,w:right-left+pad*2,h:bottom-top+pad*2};}if(kind==='texts')return window.SumiCanvas.textBoxBounds(o,ctx);const c=Math.abs(Math.cos(o.rotation||0)),s=Math.abs(Math.sin(o.rotation||0)),w=o.w*c+o.h*s,h=o.w*s+o.h*c;return {x:o.x+o.w/2-w/2,y:o.y+o.h/2-h/2,w,h};}
 const selectableText=t=>window.SumiCanvas.isLayerText(t);
 const strokeBoxes=new WeakMap();
 function entryBounds(kind,o,ctx){
  if(kind!=='strokes')return bounds(kind,o,ctx);
  const key=[o.points,o.points.length,o.size,o.tool,o.shape,o.shapeStyle],cached=strokeBoxes.get(o);
  if(cached&&key.every((value,i)=>value===cached.key[i]))return cached.box;
  const box=bounds(kind,o,ctx);strokeBoxes.set(o,{key,box});return box;
 }
 function entries(page,ctx,selection){return ['texts','objects','strokes'].flatMap(kind=>(page[kind]||[])
  .filter(o=>(!selection||selection.has(kind+':'+o.id))&&(kind==='texts'?selectableText(o):kind!=='strokes'||o.points.length))
  .map(o=>({kind,id:o.id,box:entryBounds(kind,o,ctx)})));}
 function selectionBounds(items){
  let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
  for(const {box} of items){
   x=Math.min(x,box.x);y=Math.min(y,box.y);
   right=Math.max(right,box.x+box.w);bottom=Math.max(bottom,box.y+box.h);
  }
  return {x,y,w:right-x,h:bottom-y};
 }
 function nearStroke(stroke,[x,y],pad){
  const hit=window.SumiCanvas.shapeHit(stroke,[x,y],pad);
  if(hit!==null)return hit;
  const reach=pad+stroke.size*(stroke.tool==='marker'?5.5:1)/2;
  return stroke.points.some((b,i)=>{
   const a=stroke.points[Math.max(0,i-1)],dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
   const t=length?Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/length)):0;
   return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy)<=reach;
  });
 }
 function tapTarget(page,point,ctx,pad){
  const hit=window.SumiCanvas.layerEntries(page).findLast(({kind,item})=>{
   if(kind==='strokes')return nearStroke(item,point,pad);
   if(kind==='texts')return window.SumiCanvas.textBoxHit(item,point,ctx,pad);
   const angle=item.rotation||0,c=Math.cos(angle),s=Math.sin(angle);
   const dx=point[0]-item.x-item.w/2,dy=point[1]-item.y-item.h/2;
   return Math.abs(dx*c+dy*s)<=item.w/2+pad&&Math.abs(dy*c-dx*s)<=item.h/2+pad;
  });
  return hit?.key;
 }
 function reorderLayers(order,selected,direction){
  const chosen=entry=>selected.has(entry.key);
  if(direction==='front'||direction==='back'){
   const moved=order.filter(chosen),rest=order.filter(entry=>!chosen(entry));
   return direction==='front'?[...rest,...moved]:[...moved,...rest];
  }
  const step=direction==='forward'?1:-1,next=order.slice();
  for(let i=step===1?next.length-2:1;i>=0&&i<next.length;i-=step){
   const neighbor=next[i+step];
   if(chosen(next[i])&&neighbor&&!chosen(neighbor))[next[i],next[i+step]]=[neighbor,next[i]];
  }
  return next;
 }
 function selectedContent(page,selected,copy=true){const out={};for(const k of ['strokes','texts','objects']){const items=(page[k]||[]).filter(o=>selected.has(k+':'+o.id));out[k]=copy?clone(items):items;}return out;}
 function translated(data,dx,dy,uid){const out=clone(data);for(const s of out.strokes){s.id=uid();s.points=s.points.map(p=>[p[0]+dx,p[1]+dy,...p.slice(2)]);}for(const k of ['texts','objects'])for(const o of out[k]){o.id=uid();o.x+=dx;o.y+=dy;}return out;}
 function rangeIds(ids,anchor,end){const a=ids.indexOf(anchor),b=ids.indexOf(end);return a<0||b<0?[end]:ids.slice(Math.min(a,b),Math.max(a,b)+1);}
 const inside=(point,poly)=>window.SumiCanvas.inside(point,poly);
 const polygonHit=(points,poly,filled)=>window.SumiCanvas.polygonHit(points,poly,filled);
 function shiftSelected(page,selected,dx,dy){for(const k of ['strokes','texts','objects'])page[k]=(page[k]||[]).map(o=>{if(!selected.has(k+':'+o.id))return o;return k==='strokes'?{...o,points:o.points.map(p=>[p[0]+dx,p[1]+dy,...p.slice(2)])}:{...o,x:o.x+dx,y:o.y+dy};});}
 function transformContent(data,cx,cy,scale,angle,dx=0,dy=0){const out=clone(data),c=Math.cos(angle),s=Math.sin(angle),pt=(x,y)=>[cx+scale*((x-cx)*c-(y-cy)*s)+dx,cy+scale*((x-cx)*s+(y-cy)*c)+dy];for(const o of out.strokes){o.points=o.points.map(p=>[...pt(p[0],p[1]),...p.slice(2)]);o.size=Math.max(.1,Math.min(40,o.size*scale));}for(const o of out.objects){const [x,y]=pt(o.x+o.w/2,o.y+o.h/2);o.w*=scale;o.h*=scale;o.x=x-o.w/2;o.y=y-o.h/2;if(angle)o.rotation=(o.rotation||0)+angle;}
  for(const t of out.texts){
   [t.x,t.y]=pt(t.x,t.y);
   if(angle)t.rotation=((t.rotation||0)+angle)%(Math.PI*2);
   if(scale!==1)t.scale=(t.scale||1)*scale;
  }
  return out;
 }
 // Preview and commit share one world-space pivot. Keep the opposite handle
 // fixed, including rotated images and selections containing several objects.
 function cornerResize(box,corner,dx,dy,data){
  const east=corner.includes('e'),south=corner.includes('s'),cx=box.x+(east?0:box.w),cy=box.y+(south?0:box.h);
  const vx=(east?1:-1)*box.w,vy=(south?1:-1)*box.h;
  let low=.05,high=10;
  for(const o of data.objects){low=Math.max(low,Math.min(1,20/Math.min(o.w,o.h)));high=Math.min(high,Math.max(1,10000/Math.max(o.w,o.h)));}
  for(const t of data.texts){low=Math.max(low,.1/(t.scale||1));high=Math.min(high,10/(t.scale||1));}
  const scale=Math.max(low,Math.min(high,1+(dx*vx+dy*vy)/Math.max(1,vx*vx+vy*vy)));
  return {cx,cy,scale,angle:0};
 }
 function showShapeFormat(stroke,shape,canvas,save){
  const C=window.SumiCanvas,initial=C.shapeStyle(stroke,shape.kind);
  const el=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
  const button=(label,className,type='button')=>{const node=el('button',label);node.type=type;node.className=className;return node;};
  function selectChoice(group,value){
   group.value=String(value);
   for(const option of group.children)option.setAttribute('aria-pressed',String(option.value===group.value));
  }
  let openPicker;
  function picker(id,label,options,value,onPick=refresh,caption){
   const trigger=button('','secondary-small shape-choice-trigger');
   const title=el('span',caption);
   title.id='shape-format-'+id+'-value';
   trigger.setAttribute('aria-label',label);
   trigger.setAttribute('aria-haspopup','dialog');
   trigger.append(title);
   if(!caption){
    const arrow=el('span','▾');arrow.setAttribute('aria-hidden','true');
    trigger.setAttribute('aria-describedby',title.id);trigger.append(arrow);
   }
   function update(key){
    trigger.value=String(key);
    if(!caption)title.textContent=options.find(([key])=>String(key)===trigger.value)?.[1]||label;
   }
   trigger.onclick=()=>{
    if(openPicker?.open)return;
    const popup=el('dialog'),header=el('div'),list=el('div');
    popup.className='shape-choice-dialog';popup.setAttribute('aria-label',label);
    header.className='dialog-head';list.className='shape-choice-options';
    const dismiss=button('×','icon-btn');dismiss.setAttribute('aria-label','選択を閉じる');dismiss.onclick=()=>popup.close();
    header.append(el('h2',label),dismiss);
    for(const [key,name] of options){
     const option=button(name,'secondary-small');
     const selected=String(key)===trigger.value;
     option.setAttribute('aria-pressed',String(selected));
     option.autofocus=selected;
     option.onclick=()=>{update(key);popup.close();onPick(key);};
     list.append(option);
    }
    popup.append(header,list);
    popup.addEventListener('close',()=>{
     if(openPicker===popup)openPicker=null;
     popup.remove();
     if(dialog.open)trigger.focus({preventScroll:true});
    },{once:true});
    openPicker=popup;
    document.body.append(popup);popup.showModal();
   };
   update(value);
   return {trigger,update};
  }
  function choiceField(label,...controls){
   const wrapper=el('div');wrapper.className='shape-format-choice';
   wrapper.append(el('span',label),...controls);
   return wrapper;
  }
  function endChoices(label,options,value,className){
   const group=el('div');group.className='shape-end-options '+className;
   group.setAttribute('role','group');group.setAttribute('aria-label',label);
   for(const [key,label] of options){
    const option=button(label,'secondary-small');option.value=String(key);
    option.onclick=()=>{selectChoice(group,key);refresh();};
    group.append(option);
   }
   selectChoice(group,value);
   return group;
  }
  const group=label=>{const box=el('fieldset');box.append(el('legend',label));return box;};
  const dialog=el('dialog');dialog.className='shape-format-dialog';dialog.setAttribute('aria-label','図形の書式');
  const form=el('form'),head=el('div');head.className='dialog-head';
  const close=button('×','icon-btn');close.setAttribute('aria-label','閉じる');close.onclick=()=>dialog.close();
  head.append(el('h2','図形の書式'),close);
  const body=el('div');body.className='dialog-body shape-format-body';
  const preview=el('canvas');preview.className=shape.a?'shape-format-preview':'shape-format-preview fill-preview';preview.width=480;preview.height=168;
  preview.setAttribute('role','img');preview.setAttribute('aria-label','図形の書式のプレビュー');
  const ctx=preview.getContext('2d');
  const previewPoints=shape.a?C.shapePoints(shape.kind,[85,84],[395,84]):C.shapePoints(shape.kind,[105,41],[375,127]);
  const lineBox=group('線');lineBox.className='shape-format-line';
  const pointsPerUnit=C.shapeWidthPointsPerUnit(canvas);
  const inPoints=units=>Number((units*pointsPerUnit).toPrecision(4));
  const originalWidth=stroke.size||4;
  let width=originalWidth;
  const size=el('input');size.type='number';size.inputMode='decimal';size.step='any';size.required=true;
  size.min=String(inPoints(.1));size.max=String(inPoints(40));size.value=String(inPoints(width));
  size.setAttribute('aria-label','線の太さ（pt）');
  const presets=[.25,.5,.75,1,1.5,2,3,4,5,6]
   .filter(point=>point>=Number(size.min)&&point<=Number(size.max))
   .map(point=>[point,point+' pt']);
  const widths=picker('width','線の太さの候補',presets,size.value,point=>{size.value=String(point);updateWidth();},'▼');
  const widthBox=el('div'),widthLabel=el('label','太さ（pt）'),widthControl=el('div');
  widthBox.className='shape-format-width';
  widthControl.className='shape-width-control';
  size.id='shape-format-width-input';widthLabel.htmlFor=size.id;
  widths.trigger.className='shape-width-arrow';widths.trigger.disabled=presets.length===0;
  widthControl.append(size,widths.trigger);
  widthBox.append(widthLabel,widthControl);
  function updateWidth(){
   width=size.value?Math.max(.1,Math.min(40,Number(size.value)/pointsPerUnit)):originalWidth;
   widths.update(size.value);
   refresh();
  }
  size.addEventListener('input',updateWidth);
  const line=picker('line','線種',Object.entries(C.shapeLines),initial.line);
  const color=window.TTColors.create({label:'線の色',value:stroke.color,onChange:refresh});
  lineBox.append(widthBox,choiceField('線種',line.trigger),color);
  body.append(preview,lineBox);
  const ends={};let fill,transparency;
  const fillPercentage=()=>Math.max(0,Math.min(100,Math.round(Number(transparency.value)||0)));
  if(shape.a){
   const endsRow=el('div');endsRow.className='shape-format-ends';
   for(const [key,label] of [['start','始点'],['end','終点']]){
    const box=el('section');box.className='shape-format-end';box.append(el('h3',label));
    const type=endChoices(label+'の形',Object.entries(C.shapeEnds),initial[key].type,'shape-end-types');
    const factor=endChoices(label+'の大きさ',C.shapeSizes,initial[key].size,'shape-end-sizes');
    ends[key]={type,factor};
    box.append(choiceField('形',type),choiceField('大きさ',factor));endsRow.append(box);
   }
   body.append(endsRow);
  }else{
   const fillBox=group('塗りつぶし'),clear=button('塗りつぶしなし','secondary-small');
   fill=window.TTColors.create({label:'塗りつぶしの色',value:initial.fill,onChange:refresh});
   clear.onclick=()=>{fill.value='';refresh();};
   const controls=el('div'),label=el('label','透明度（%）'),slider=el('input');
   controls.className='shape-format-transparency';
   transparency=el('input');transparency.type='number';transparency.inputMode='numeric';transparency.id='shape-fill-transparency';
   transparency.setAttribute('aria-label','透明度（%）');
   slider.type='range';slider.setAttribute('aria-label','透明度スライダー');
   for(const input of [transparency,slider]){
    input.min='0';input.max='100';input.step='1';input.value=String(initial.fillTransparency||0);
   }
   label.htmlFor=transparency.id;
   transparency.addEventListener('input',()=>{slider.value=String(fillPercentage());refresh();});
   transparency.addEventListener('change',()=>{transparency.value=String(fillPercentage());});
   slider.addEventListener('input',()=>{transparency.value=slider.value;refresh();});
   controls.append(label,transparency,slider);
   fillBox.append(fill,clear,controls);body.append(fillBox);
  }
  function read(){
   const shapeStyle={line:line.trigger.value};
   if(fill){
    shapeStyle.fill=fill.value;
    const percentage=fillPercentage();if(percentage)shapeStyle.fillTransparency=percentage;
   }else for(const [key,{type,factor}] of Object.entries(ends))shapeStyle[key]={type:type.value,size:Number(factor.value)};
   return {size:width,color:color.value,shape:shape.kind,shapeStyle};
  }
  function refresh(){
   for(const {type,factor} of Object.values(ends)){
    const disabled=type.value==='none';
    for(const option of factor.children)option.disabled=disabled;
   }
   const draft=read();
   ctx.clearRect(0,0,preview.width,preview.height);
   C.drawStyledShape(ctx,{...draft,tool:'pen',points:previewPoints});
  }
  const actions=el('div');actions.className='shape-format-actions';
  const cancel=button('キャンセル','secondary-small');cancel.onclick=()=>dialog.close();
  actions.append(cancel,button('適用','primary-small','submit'));
  form.onsubmit=e=>{e.preventDefault();save(read());dialog.close();};
  dialog.addEventListener('close',()=>{
   if(openPicker?.open)openPicker.close();
   dialog.remove();
  },{once:true});
  form.append(head,body,actions);dialog.append(form);document.body.append(dialog);
  refresh();dialog.showModal();
 }
 // Legacy automatic conflict copies retained the original creation time and page IDs.
 // Group only proven conflict IDs; equal titles alone must never hide another note.
 function legacyCopyGroups(items){const originals=items.filter(n=>!String(n.id).startsWith('conflict-')),groups=new Map(),parents=new Map();for(const copy of items){if(!String(copy.id).startsWith('conflict-'))continue;const ids=new Set((copy.pages||[]).map(p=>p.id));const candidates=originals.filter(n=>n.createdAt===copy.createdAt&&(n.pages||[]).some(p=>ids.has(p.id)));if(candidates.length!==1)continue;const id=candidates[0].id;parents.set(copy.id,id);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(copy);}const ordered=[];for(const n of items)if(!parents.has(n.id)){ordered.push(n,...(groups.get(n.id)||[]));}return {groups,parents,ordered};}
 function dropPlacement(box,anchor,point,g){
  const left=g.x||0,top=g.y||0,right=left+g.w/(g.zoom||1),bottom=top+g.h/(g.zoom||1);
  const x=Math.max(left,Math.min(right-box.w,point[0]-(anchor[0]-box.x))),y=Math.max(top,Math.min(bottom-box.h,point[1]-(anchor[1]-box.y)));
  return {dx:x-box.x,dy:y-box.y,x,y};
 }
 function moveAcrossPages(note,sourceId,targetId,data,anchor,point,ctx){
  const draft=clone(note),source=draft.pages.find(p=>p.id===sourceId),target=draft.pages.find(p=>p.id===targetId),C=window.SumiCanvas;
  if(!source||!target||source===target)throw Error('移動先のページを選んでください');
  const keys=['strokes','texts','objects'],caps={strokes:20000,texts:1000,objects:60};
  for(const key of keys){if((target[key]?.length||0)+(data[key]?.length||0)>caps[key])throw Error('移動先ページの上限を超えています');for(const item of data[key]||[])if(!source[key]?.some(o=>o.id===item.id)||target[key]?.some(o=>o.id===item.id)||key==='texts'&&!selectableText(item))throw Error('移動する内容が変更されました');}
  const boxes=entries(data,ctx);if(!boxes.length)throw Error('移動する図を選択してください');const box=selectionBounds(boxes),offset=dropPlacement(box,anchor,point,C.pageGeometry(target)),moved=transformContent(data,0,0,1,0,offset.dx,offset.dy),order=[...C.layerEntries(target),...C.layerEntries(moved)];
  for(const key of keys){const ids=new Set(data[key].map(o=>o.id));source[key]=(source[key]||[]).filter(o=>!ids.has(o.id));target[key]=[...(target[key]||[]),...moved[key]];}
  C.setLayerOrder(target,order);draft.pageIndex=draft.pages.indexOf(target);return draft;
 }
 function initCanvas(h){let selected=new Set(),clip=null,mode=false,pasting=false,start=null,selectionPage=null,busy=false,selectionKind='tap',multiView=null,inputMode=null;
  const direct=()=>mode&&selectionKind==='tap'&&!pasting;
  const layer=document.createElement('div');layer.id='content-selection';layer.tabIndex=-1;layer.hidden=true;$('paper').append(layer);
  const bar=document.createElement('div');bar.className='clipboard-controls';const btn=(label,fn,container=bar)=>{const b=document.createElement('button');b.type='button';b.className='secondary-small';b.textContent=label;b.onclick=fn;container.append(b);return b;};
  const methods={
   tap:{label:'タップ・クリックで選択',path:'M6 3.5v15l3.6-3.1 2.5 5 2.4-1.2-2.5-4.9 4.8-.5L6 3.5Z'},
   lasso:{label:'なげなわ',path:'M5 5C14 0 23 7 19 16C16 23 4 22 3 14C2 10 6 7 9 11C13 16 5 25 2 22'},
   rect:{label:'四角で囲んで選択',path:'M4 4H20V20H4Z'},
  };
  function selectionIcon(kind){
   const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
   svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','object-selection-icon');
   path.setAttribute('d',methods[kind].path);
   if(kind==='rect')path.setAttribute('stroke-dasharray','3 2');
   svg.append(path);return svg;
  }
  const selectButton=btn('',()=>{if(mode&&!pasting)endSelection();else beginSelection(selectionKind);});
  selectButton.id='content-select';
  const objectLabel=document.createElement('span');objectLabel.textContent='選択';
  function updateSelectionButton(){
   selectButton.title='オブジェクト選択（'+methods[selectionKind].label+'）';
   selectButton.setAttribute('aria-label',selectButton.title);
   selectButton.replaceChildren(selectionIcon(selectionKind),objectLabel);
  }
  updateSelectionButton();
  function beginSelection(kind,ids=[]){
   if(busy||!h.page()||h.canBegin?.()===false)return;
   if(!mode||pasting)selectButton.dataset.origin=inputMode||"pen";
   closeActions();cancelTransform();h.begin?.();h.finish();if(!multiView)multiView=h.beginPages?.();
   if(selectionKind!==kind){selectionKind=kind;updateSelectionButton();}
   mode=true;pasting=false;selectionPage=h.page();
   selected=new Set(ids.map(id=>'objects:'+id));
   render();h.changed?.();
  }
  function endSelection(){
   if(busy)return;
   closeActions();cancelTransform();mode=false;pasting=false;selected.clear();const view=multiView;multiView=null;view?.close();render();h.changed?.();
  }
  const selectionMenu=document.createElement('details'),selectionSummary=document.createElement('summary'),selectionOptions=document.createElement('div');
  selectionMenu.id='content-selection-menu';selectionMenu.className='workspace-menu';
  selectionSummary.textContent='▼';selectionSummary.title='オブジェクトの選択方法';
  selectionSummary.setAttribute('aria-label',selectionSummary.title);
  selectionOptions.className='workspace-menu-panel content-selection-options';
  const heading=document.createElement('h3');heading.textContent='選択方法';selectionOptions.append(heading);
  const choices=Object.entries(methods).map(([kind,method])=>{
   const option=btn('',()=>{selectionSummary.focus();beginSelection(kind);},selectionOptions);
   option.id='content-select-'+kind;
   const label=document.createElement('span');label.textContent=method.label;
   option.append(selectionIcon(kind),label);
   return {kind,option};
  });
  selectionMenu.append(selectionSummary,selectionOptions);bar.append(selectionMenu);
  const actionMenu=document.createElement('details'),actionSummary=document.createElement('summary'),actionPanel=document.createElement('div');
  actionMenu.id='content-actions-menu';actionMenu.className='workspace-menu';actionMenu.hidden=true;
  const actionLabel=document.createElement('span'),actionArrow=document.createElement('span');
  actionLabel.textContent='編集';
  actionArrow.className='tool-toggle-arrow';actionArrow.textContent='▼';actionArrow.setAttribute('aria-hidden','true');
  const svgNS='http://www.w3.org/2000/svg';
  const actionIcon=document.createElementNS(svgNS,'svg'),actionPath=document.createElementNS(svgNS,'path');
  actionIcon.setAttribute('class','toolbar-icon object-actions-icon');
  actionIcon.setAttribute('viewBox','0 0 24 24');actionIcon.setAttribute('aria-hidden','true');
  actionPath.setAttribute('d','M11 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-6M9 15l1-4 8-8 3 3-8 8-4 1Zm7-10 3 3');
  actionIcon.append(actionPath);
  actionSummary.append(actionIcon,actionLabel,actionArrow);actionSummary.title='オブジェクト編集';
  actionSummary.setAttribute('aria-label',actionSummary.title);
  actionPanel.className='workspace-menu-panel';
  const selectionHelp=document.createElement('p');selectionHelp.className='content-actions-hint';
  actionPanel.append(selectionHelp);actionMenu.append(actionSummary,actionPanel);bar.append(actionMenu);
  function closeActions(){selectionMenu.open=false;actionMenu.open=false;layerMenu.open=false;closeContext();}
  const command=(label,run,container=actionPanel)=>btn(label,()=>{
   if(actionMenu.open)actionSummary.focus();
   closeActions();run();
  },container);
  const cut=command('切り取り',()=>copy(true)),copyButton=command('コピー',()=>copy(false));
  const remove=command('削除',deleteSelected);remove.id='content-delete';remove.title='選択したオブジェクトを削除';
  function selectedTable(){
    const tables=(h.page()?.objects||[]).filter(o=>o.kind==='table'&&selected.has('objects:'+o.id));
    return tables.length===1?tables[0]:null;
  }
  const editTable=command('表編集',()=>{const table=selectedTable();if(table&&!busy)h.editTable?.(table);});
  editTable.id='content-table-edit';editTable.hidden=true;
  const selectedText=()=>selected.size===1?
    h.page()?.texts?.find(text=>selected.has('texts:'+text.id)):null;
  const editText=command('文字を編集',()=>{const text=selectedText();if(text&&!busy)h.editText?.(text);});
  editText.id='content-text-edit';editText.hidden=true;
  const selectedImage=()=>selected.size===1?h.page()?.objects?.find(o=>o.asset&&o.kind!=='table'&&selected.has('objects:'+o.id)):null;
  const editImage=command('写真を編集',()=>{const image=selectedImage();if(image&&!busy)h.editImage?.(image);});editImage.id='content-image-edit';editImage.hidden=true;
  const rotateExact=command('角度を指定して回転',()=>{
   if(!selected.size||busy)return;const dialog=document.createElement('dialog'),heading=document.createElement('h2'),field=document.createElement('input'),direction=document.createElement('select'),apply=document.createElement('button'),cancel=document.createElement('button'),message=document.createElement('p');
   dialog.className='rotation-dialog';heading.textContent='選択内容の回転';field.type='number';field.min='0.1';field.max='3600';field.step='any';field.value='90';field.setAttribute('aria-label','回転角度（度）');for(const [value,text] of [['1','右回り'],['-1','左回り']]){const o=document.createElement('option');o.value=value;o.textContent=text;direction.append(o);}direction.setAttribute('aria-label','回転方向');apply.textContent='回転を適用';cancel.textContent='キャンセル';apply.type=cancel.type='button';cancel.onclick=()=>dialog.close();const page=h.page();
   apply.onclick=()=>{const degrees=Number(field.value);if(!field.reportValidity()||!Number.isFinite(degrees)||degrees<=0||degrees>3600)return;if(h.page()!==page){message.textContent='ページを開き直してください';return;}const all=entries(page,$('ink-canvas').getContext('2d'),selected);if(!all.length)return;const b=selectionBounds(all),data=selectedContent(page,selected);h.before();put(transformContent(data,b.x+b.w/2,b.y+b.h/2,1,degrees*Number(direction.value)*Math.PI/180));h.save();h.refresh();render();dialog.close();};dialog.append(heading,direction,field,document.createTextNode('°'),message,cancel,apply);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();field.focus();
  });
  const formatButton=command('図形の書式',openShapeFormat);
  formatButton.id='content-shape-format';formatButton.hidden=true;formatButton.setAttribute('aria-haspopup','dialog');
  function openShapeFormat(){
   if(busy||start)return;
   const page=h.page(),stroke=selectedStroke(page),C=window.SumiCanvas;
   const shape=stroke&&C.strokeShape(stroke);
   if(!shape)return;
   h.pauseSync();
   const original=JSON.stringify(C.shapeStyle(stroke,shape.kind));
   showShapeFormat(stroke,shape,page.canvas,draft=>{
    if(h.page()!==page||!page.strokes.includes(stroke)){h.toast('図形が更新されました。もう一度選択してください');return;}
    if(draft.size===stroke.size&&draft.color===stroke.color&&JSON.stringify(draft.shapeStyle)===original)return;
    h.pauseSync();h.before(['strokes']);
    page.strokes=page.strokes.map(item=>item===stroke?{...item,...draft}:item);
    h.save();h.refresh();render();
   });
  }
  const layerMenu=document.createElement('details'),layerSummary=document.createElement('summary'),layerPanel=document.createElement('div');
  layerMenu.className='layer-order-menu';layerMenu.id='content-layer-order';
  layerSummary.className='secondary-small';layerSummary.textContent='重なり順';
  const layerArrow=document.createElement('span');
  layerArrow.className='tool-toggle-arrow';layerArrow.textContent='▼';layerArrow.setAttribute('aria-hidden','true');
  layerSummary.append(layerArrow);
  layerPanel.className='layer-order-options';
  for(const [direction,label] of [['forward','前へ'],['backward','後ろへ'],['front','最前面へ'],['back','最背面へ']]){
   command(label,()=>moveLayer(direction),layerPanel);
  }
  layerMenu.append(layerSummary,layerPanel);actionPanel.append(layerMenu);
  actionMenu.addEventListener('toggle',()=>{if(actionMenu.open)actionPanel.scrollTop=0;else layerMenu.open=false;});
  function moveLayer(direction){
   const page=h.page();
   if(busy||start||!page||!selected.size)return;
   const C=window.SumiCanvas,order=C.layerEntries(page),next=reorderLayers(order,selected,direction);
   if(next.every((entry,index)=>entry===order[index])){h.toast('これ以上は移動できません');return;}
   h.pauseSync();h.before();C.setLayerOrder(page,next);h.save();h.refresh();render();
  }
  const paste=btn('貼付',()=>{if(!clip||busy||!h.page()||h.canBegin?.()===false)return;closeActions();h.begin?.();h.finish();mode=true;pasting=true;selected.clear();selectionPage=h.page();render();h.changed?.();h.toast('貼り付けたい位置をタップしてください');});paste.id='content-paste';
  const clearPaste=btn('貼付クリア',()=>{if(!clip||busy)return;const wasPasting=pasting;cancelTransform();clip=null;pasting=false;if(wasPasting){mode=false;selected.clear();}render();h.changed?.();h.toast('貼付内容をクリアしました');});clearPaste.id='clipboard-clear';clearPaste.title='保持しているコピー・切り取り内容をクリア';
  const doneButton=btn('選択終了',endSelection);doneButton.id='content-select-done';doneButton.hidden=true;doneButton.setAttribute('aria-label','選択終了');
  const status=document.createElement('span');status.className='clipboard-hint';status.setAttribute('role','status');bar.append(status);document.querySelector('.ink-toolbar').append(bar);
  function selectedStroke(page){
   if(selected.size!==1||!page)return null;
   const key=selected.values().next().value;
   return key.startsWith('strokes:')?page.strokes?.find(stroke=>stroke.id===key.slice(8)):null;
  }
  function selectedShape(page){
   const stroke=selectedStroke(page);
   return stroke?window.SumiCanvas.strokeShape(stroke):null;
  }
  function render(){
   if(start?.transform)return;
   const p=h.page();
   if(selectionPage!==p){closeActions();selectionPage=p;selected.clear();mode=false;pasting=false;}
   for(const key of selected){
    const separator=key.indexOf(':'),kind=key.slice(0,separator),id=key.slice(separator+1);
    if(!p?.[kind]?.some(o=>o.id===id))selected.delete(key);
   }
   layer.hidden=!mode;layer.classList.toggle('direct-select',direct());
   bar.classList.toggle('clipboard-ready',mode||!!clip);
   selectButton.setAttribute('aria-pressed',String(mode&&!pasting));selectButton.disabled=busy||!p;
   for(const {kind,option} of choices){
    option.setAttribute('aria-pressed',String(selectionKind===kind));option.disabled=busy||!p;
   }
   cut.disabled=copyButton.disabled=remove.disabled=!selected.size||busy;
   const hideActions=!selected.size||busy;
   if(actionMenu.hidden!==hideActions){
    actionMenu.hidden=hideActions;
    if(hideActions){actionMenu.open=false;layerMenu.open=false;}
   }
   editTable.hidden=!selectedTable();editTable.disabled=busy;
   editText.hidden=!selectedText();editText.disabled=busy;editImage.hidden=!selectedImage();editImage.disabled=busy;rotateExact.disabled=!selected.size||busy;
   paste.disabled=clearPaste.disabled=!clip||busy;
   doneButton.disabled=busy;doneButton.hidden=!mode;
   const instruction=direct()?'':selectionKind==='lasso'?'自由に囲んで選択':'四角で囲んで選択';
   const canvas=$('ink-canvas');
   const items=mode&&p&&selected.size?entries(p,canvas.getContext('2d'),selected):[];
   const shape=selectedShape(p);
   formatButton.hidden=!shape||busy;
   const lineShape=!!shape?.a;
   const editHint=shape?(lineShape?'両端で形を変更':'四隅・辺の中央でサイズ変更'):'角で拡縮';
   const moveHint=lineShape?'線をドラッグで移動':'内側をドラッグで移動';
   selectionHelp.textContent=moveHint+'・'+editHint+'・↻で回転。Shift＋クリックで選択を追加／解除';
   status.textContent=busy?'貼付データを保存中…':pasting?'貼付位置をタップ':
    mode?selected.size?selected.size+'個選択':instruction:'';
   layer.replaceChildren();
   if(!items.length)return;
   const g=h.geometry(),scale=canvas.getBoundingClientRect().width/g.w*g.zoom;
   const place=(el,b)=>Object.assign(el.style,{left:(b.x-g.x)*scale+'px',top:(b.y-g.y)*scale+'px',width:b.w*scale+'px',height:b.h*scale+'px'});
   if(!lineShape)for(const {box:b} of items){
    const outline=document.createElement('div');outline.className='content-outline';place(outline,b);layer.append(outline);
   }
   const bounds=selectionBounds(items),{x,y}=bounds;
   const frame=document.createElement('div');frame.className=shape?'transform-frame shape-frame':'transform-frame';place(frame,bounds);
   if(shape){
    const handles=window.SumiCanvas.shapeHandles(shape);
    const names={start:'始点',end:'終点',nw:'左上',n:'上辺の中央',ne:'右上',e:'右辺の中央',se:'右下',s:'下辺の中央',sw:'左下',w:'左辺の中央'};
    for(const [key,[px,py]] of handles){
     const button=document.createElement('button');button.type='button';button.className='transform-handle shape-handle';
     button.dataset.transform='reshape';button.dataset.shapeHandle=key;
     button.setAttribute('aria-label',names[key]+'をドラッグ');
     const nearest=Math.min(...handles.filter(([other])=>other!==key).map(([,p])=>Math.hypot(px-p[0],py-p[1])*scale));
     button.style.setProperty('--shape-handle-size',Math.max(12,Math.min(28,nearest-1))+'px');
     Object.assign(button.style,{left:(px-x)*scale+'px',top:(py-y)*scale+'px'});
     frame.append(button);
    }
   }
   for(const corner of shape?['rotate']:['nw','ne','sw','se','rotate']){
    const button=document.createElement('button');button.type='button';button.className='transform-handle '+corner;
    button.dataset.transform=corner;
    if(corner==='rotate'){
     const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
     icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
     const arrow=document.createElementNS('http://www.w3.org/2000/svg','path');
     arrow.setAttribute('d','M19 8a8 8 0 1 0 0 8M19 4v4h-4');icon.append(arrow);button.append(icon);
    }
    button.setAttribute('aria-label',corner==='rotate'?'選択内容を回転':'選択内容を拡大縮小');frame.append(button);
   }
   if((y-g.y)*scale<45)frame.classList.toggle('rotate-below',true);
   layer.append(frame);
  }
  function put(data){const p=h.page();for(const k of ['strokes','texts','objects']){const map=new Map(data[k].map(o=>[o.id,o]));p[k]=(p[k]||[]).map(o=>map.get(o.id)||o);}}
  function progressiveTransformRaster(d,b,maxSide){
   const C=window.SumiCanvas,images=h.images?.(),data={...h.page(),background:null,...d.original};
   const dense=d.original.strokes.reduce((sum,s)=>sum+(s.points?.length||0),0)>2048;
   if(!dense)return C.raster(data,b,h.draw,images,maxSide,1,true);
   const bitmap=C.raster({...data,strokes:[],texts:[],objects:[]},b,h.draw,images,maxSide,1,true),ctx=bitmap.getContext('2d'),order=C.layerEntries(data);
   let index=0,offset=0;d.rasterPending=true;
   const step=()=>{
    d.rasterFrame=0;if(start!==d)return;
    const began=performance.now();let chunks=0;
    while(index<order.length){
     const entry=order[index],s=entry.item;
     if(entry.kind==='strokes'&&!s.shapeStyle&&s.points.length>256){const end=Math.min(s.points.length,offset+256);h.draw(ctx,{...s,points:s.points.slice(offset?offset-1:0,end)});offset=end;if(end===s.points.length){index++;offset=0;}}
     else{C.drawLayerEntries(ctx,[entry],h.draw,images);index++;}
     if(++chunks>=4||performance.now()-began>=3)break;
    }
    if(index<order.length)d.rasterFrame=requestAnimationFrame(step);
    else{d.rasterPending=false;h.previewStart(selected);}
   };
   d.rasterFrame=requestAnimationFrame(step);return bitmap;
  }
  function beginTransformPreview(d){
   if(d.previewPrepared)return;d.previewPrepared=true;if(!h.draw||!h.previewStart)return;
   try{const boxes=entries(h.page(),$('ink-canvas').getContext('2d'),selected),b=selectionBounds(boxes),g=h.geometry(),scale=$('ink-canvas').getBoundingClientRect().width/g.w*g.zoom;
    const bitmap=d.transform==='reshape'?document.createElement('canvas'):progressiveTransformRaster(d,b,Math.max(240,Math.min(d.transform==='move'?900:1600,Math.ceil(Math.max(b.w,b.h)*scale*(d.transform==='move'?1:Math.min(2,window.devicePixelRatio||1))))));bitmap.className='selection-bitmap';Object.assign(bitmap.style,{position:'absolute',pointerEvents:'none',left:(b.x-g.x)*scale+'px',top:(b.y-g.y)*scale+'px',width:b.w*scale+'px',height:b.h*scale+'px',transformOrigin:'50% 50%',willChange:'transform'});layer.append(bitmap);d.preview=bitmap;d.previewBounds=b;if(!d.rasterPending)h.previewStart(selected);
   }catch{d.preview=null;}
  }
  function transformValues(d,b){
   if(d.transform==='move')return {cx:0,cy:0,dx:b[0]-d.a[0],dy:b[1]-d.a[1],scale:1,angle:0};
   if(d.transform==='rotate')return {cx:d.cx,cy:d.cy,scale:1,angle:Math.atan2(b[1]-d.cy,b[0]-d.cx)-Math.atan2(d.a[1]-d.cy,d.a[0]-d.cx)};
   return cornerResize(d.box,d.transform,b[0]-d.a[0],b[1]-d.a[1],d.original);
  }
  function previewShape(d){
   const data=transformAt(d,d.b),stroke=data.strokes[0],C=window.SumiCanvas,b=bounds('strokes',stroke),g=h.geometry(),css=$('ink-canvas').getBoundingClientRect().width/g.w*g.zoom;
   const pixels=Math.min(css*Math.min(2,window.devicePixelRatio||1),1600/Math.max(b.w,b.h)),bitmap=d.preview,ctx=bitmap.getContext('2d');
   const width=Math.max(1,Math.ceil(b.w*pixels)),height=Math.max(1,Math.ceil(b.h*pixels));
   if(bitmap.width!==width)bitmap.width=width;if(bitmap.height!==height)bitmap.height=height;
   ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,width,height);ctx.setTransform(pixels,0,0,pixels,-b.x*pixels,-b.y*pixels);h.draw(ctx,stroke);
   const place=node=>Object.assign(node.style,{left:(b.x-g.x)*css+'px',top:(b.y-g.y)*css+'px',width:b.w*css+'px',height:b.h*css+'px'});
   place(bitmap);for(const node of layer.children)if(node!==bitmap)place(node);
   const frame=layer.querySelector('.transform-frame'),handles=C.shapeHandles(C.strokeShape(stroke));
   for(const [key,[x,y]] of handles){const handle=Array.from(frame?.children||[]).find(node=>node.dataset.shapeHandle===key);if(handle)Object.assign(handle.style,{left:(x-b.x)*css+'px',top:(y-b.y)*css+'px'});}
  }
  function previewTransform(d){
   if(d.transform==='reshape'){previewShape(d);return;}
   const g=h.geometry(),cssScale=$('ink-canvas').getBoundingClientRect().width/g.w*g.zoom,{cx,cy,dx=0,dy=0,angle,scale}=transformValues(d,d.b);
   const transform='translate('+dx*cssScale+'px,'+dy*cssScale+'px) rotate('+angle+'rad) scale('+scale+')';
   for(const node of layer.children){node.style.transformOrigin=((cx-g.x)*cssScale-parseFloat(node.style.left))+'px '+((cy-g.y)*cssScale-parseFloat(node.style.top))+'px';node.style.transform=transform;}
  }
  function movingTarget(d){
   if(!d.pointer)return null;
   for(const surface of h.surfaces?.()||[]){const r=surface.paper.getBoundingClientRect(),{x,y}=d.pointer;if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom){const g=surface.geometry();return {...surface,rect:r,g,point:[g.x+(x-r.left)*g.w/r.width/g.zoom,g.y+(y-r.top)*g.h/r.height/g.zoom]};}}
   return null;
  }
  function drawMoving(d){
   if(!d.pointer)return;const target=movingTarget(d),box=d.previewBounds||(d.previewBounds=selectionBounds(entries(d.original,$('ink-canvas').getContext('2d')))),g=target?.g||h.geometry(),r=target?.rect||$('ink-canvas').getBoundingClientRect(),scale=r.width/g.w*g.zoom;
   if(d.dropSurface!==target?.paper){d.dropSurface?.classList.remove('object-drop-target');d.dropSurface=target?.paper;if(target?.pageId!==d.sourceId)d.dropSurface?.classList.add('object-drop-target');}
   if(!d.ghost){d.ghost=d.preview||document.createElement('div');d.ghost.className='page-drag-ghost';document.body.append(d.ghost);}
   const place=target?dropPlacement(box,d.a,target.point,g):null,x=place?r.left+(place.x-g.x)*scale:d.pointer.x-(d.a[0]-box.x)*scale,y=place?r.top+(place.y-g.y)*scale:d.pointer.y-(d.a[1]-box.y)*scale;
   Object.assign(d.ghost.style,{position:'fixed',left:x+'px',top:y+'px',width:box.w*scale+'px',height:box.h*scale+'px',transform:'none',pointerEvents:'none',zIndex:'10000'});
   if(!d.badge){d.badge=document.createElement('div');d.badge.className='page-drag-label';document.body.append(d.badge);}d.badge.textContent=target?(target.pageIndex+1)+'ページ · 離して配置':'用紙の上で離してください';Object.assign(d.badge.style,{left:(d.pointer.x+18)+'px',top:(d.pointer.y+18)+'px'});
   status.textContent=target&&target.pageId!==d.sourceId?(target.pageIndex+1)+'ページへ移動（離して確定）':'図を移動中 · ページをまたいでドラッグできます';
  }
  function dragAcrossPages(d){
   d.dragFrame=0;if(start!==d||!d.pointer)return;const editor=$('editor'),r=editor?.getBoundingClientRect(),host=h.scrollHost?.(),xr=host?.getBoundingClientRect()||r;
   let scrolling=false;if(r){const delta=(v,a,b)=>v<a+42?-Math.min(22,(a+42-v)/2):v>b-42?Math.min(22,(v-b+42)/2):0,dx=delta(d.pointer.x,xr.left,xr.right),dy=delta(d.pointer.y,r.top,r.bottom);if(dx||dy){const sx=host?.scrollLeft,sy=editor?.scrollTop;h.scroll?.(dx,dy);scrolling=sx!==host?.scrollLeft||sy!==editor?.scrollTop;d.b=point({clientX:d.pointer.x,clientY:d.pointer.y});}}drawMoving(d);
   if(scrolling)d.dragFrame=requestAnimationFrame(()=>dragAcrossPages(d));
  }
  function clearMoving(d){if(!d)return;cancelAnimationFrame(d.rasterFrame);cancelAnimationFrame(d.dragFrame);d.ghost?.remove();d.badge?.remove();d.dropSurface?.classList.remove('object-drop-target');}
  function transformAt(d,b){
   if(d.transform==='reshape'){
    const dx=b[0]-d.a[0],dy=b[1]-d.a[1],stroke=d.original.strokes[0];
    if(Math.hypot(dx,dy)<1e-6)return d.original;
    const points=window.SumiCanvas.resizeShape(d.shape,d.shapeHandle,dx,dy,stroke.size);
    if(!points.length)return d.original;
    return {...d.original,strokes:[{...stroke,points,shape:d.shape.kind}]};
   }
   if(d.transform==='move'){
    const dx=b[0]-d.a[0],dy=b[1]-d.a[1];
    return Math.hypot(dx,dy)<1e-6?d.original:transformContent(d.original,0,0,1,0,dx,dy);
   }
   const {cx,cy,scale,angle}=transformValues(d,b);return Math.abs(scale-1)<1e-6&&Math.abs(angle)<1e-6?d.original:transformContent(d.original,cx,cy,scale,angle);}
  function cancelTransform(){
   const d=start;start=null;clearMoving(d);
   if(d?.transform){cancelAnimationFrame(d.frame);put(d.original);h.previewEnd?.();h.refresh();}
   render();
  }

  function point(e){const r=$('ink-canvas').getBoundingClientRect(),g=h.geometry();return [(e.clientX-r.left)/r.width*g.w/g.zoom+g.x,(e.clientY-r.top)/r.height*g.h/g.zoom+g.y];}
  layer.onpointerdown=e=>{
   if(busy||start||e.button>0||e.isPrimary===false)return;
   e.preventDefault();closeContext();layer.focus({preventScroll:true});h.pauseSync();
   const add=e.shiftKey||e.ctrlKey||e.metaKey;
   const page=h.page(),a=point(e),all=entries(page,$('ink-canvas').getContext('2d'),selected);
   const handle=e.target?.closest?.('[data-transform]');
   const box=all.length?selectionBounds(all):null;
   if(handle&&box&&!add){
    const {transform,shapeHandle}=handle.dataset,shape=transform==='reshape'?selectedShape(page):null;
    if(transform==='reshape'&&!shape)return;
    start={id:e.pointerId,a,b:a,transform,shape,shapeHandle,box,cx:box.x+box.w/2,cy:box.y+box.h/2,original:selectedContent(page,selected,false)};
   }else{
    const moving=!!box&&!pasting&&!add&&overlap(box,{x:a[0]-4,y:a[1]-4,w:8,h:8});
    start={id:e.pointerId,a,b:a,path:[a],moving,add,clientX:e.clientX,clientY:e.clientY,moved:false,sourceId:page.id};
   }
   layer.setPointerCapture(e.pointerId);
  };
  layer.onpointermove=e=>{
   if(start?.id!==e.pointerId||pasting)return;
   const d=start;
   d.b=point(e);d.pointer={x:e.clientX,y:e.clientY};
   const g=h.geometry(),scale=$('ink-canvas').getBoundingClientRect().width/g.w*g.zoom;
   if((direct()||d.moving)&&!d.transform&&!d.moved){
    d.moved=Math.hypot(e.clientX-d.clientX,e.clientY-d.clientY)>7;
    if(!d.moved)return;
    if(d.moving){d.transform='move';d.original=selectedContent(h.page(),selected,false);}
   }
   if(d.transform){
    h.pauseSync();
    beginTransformPreview(d);
    if(d.transform==='move'&&h.surfaces){if(!d.dragFrame)d.dragFrame=requestAnimationFrame(()=>dragAcrossPages(d));return;}
    if(!d.preview&&d.transform==='move')for(const box of layer.children)box.style.transform='translate('+((d.b[0]-d.a[0])*scale)+'px,'+((d.b[1]-d.a[1])*scale)+'px)';
    if(!d.frame)d.frame=requestAnimationFrame(()=>{
     if(start!==d)return;
     d.frame=0;if(d.preview)previewTransform(d);else{put(transformAt(d,d.b));h.refresh();}
    });
    return;
   }
   if(direct()&&!start.moving){
    if(e.pointerType==='touch')h.scroll?.(start.clientX-e.clientX,start.clientY-e.clientY);
    start.clientX=e.clientX;start.clientY=e.clientY;return;
   }
   if(start.moving){for(const box of layer.children)box.style.transform=`translate(${(start.b[0]-start.a[0])*scale}px,${(start.b[1]-start.a[1])*scale}px)`;return;}if(selectionKind==='lasso'){if(Math.hypot(start.b[0]-start.path.at(-1)[0],start.b[1]-start.path.at(-1)[1])>2)start.path.push(start.b);let svg=layer.querySelector('.selection-path');if(!svg){svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','selection-path');svg.append(document.createElementNS('http://www.w3.org/2000/svg','polygon'));layer.append(svg);}svg.setAttribute('viewBox',[g.x,g.y,g.w/g.zoom,g.h/g.zoom].join(' '));svg.firstChild.setAttribute('points',start.path.map(p=>p.join(',')).join(' '));return;}let box=layer.querySelector('.content-drag');if(!box){box=document.createElement('div');box.className='content-drag';layer.append(box);}const b=rect(start.a,start.b);Object.assign(box.style,{left:(b.x-g.x)*scale+'px',top:(b.y-g.y)*scale+'px',width:b.w*scale+'px',height:b.h*scale+'px'});};
  layer.onpointercancel=cancelTransform;layer.onlostpointercapture=()=>{if(start)cancelTransform();};layer.onpointerup=async e=>{if(start?.id!==e.pointerId)return;const d=start;start=null;d.b=point(e);d.pointer={x:e.clientX,y:e.clientY};const target=d.transform==='move'?movingTarget(d):null;clearMoving(d);if(d.transform){
    cancelAnimationFrame(d.frame);
    h.previewEnd?.();put(d.original);
    if(target&&target.pageId!==d.sourceId&&h.movePage){
     busy=true;try{await h.movePage(d.sourceId,target.pageId,d.original,d.a,target.point);mode=true;pasting=false;selectionPage=h.page();selected=new Set(['strokes','texts','objects'].flatMap(k=>d.original[k].map(o=>k+':'+o.id)));h.toast('図を'+(target.pageIndex+1)+'ページへ移動しました。「元に戻す」で復元できます');}catch(error){h.toast('移動できませんでした：'+error.message);}finally{busy=false;h.refresh();render();}return;
    }
    if(d.transform==='move'&&h.surfaces&&!target){h.refresh();render();return;}
    if(target){const b=selectionBounds(entries(d.original,$('ink-canvas').getContext('2d'))),offset=dropPlacement(b,d.a,target.point,target.g);d.b=[d.a[0]+offset.dx,d.a[1]+offset.dy];}
    const changed=transformAt(d,d.b);
    if(changed!==d.original){h.before(['strokes','texts','objects'].filter(k=>d.original[k].length));put(changed);h.save();}
    h.refresh();render();return;
  }if(pasting){if(Math.hypot(d.a[0]-d.b[0],d.a[1]-d.b[1])<10)void insert(d.b);return;}if(direct()&&!d.moved&&Math.hypot(e.clientX-d.clientX,e.clientY-d.clientY)<=7){
    const canvas=$('ink-canvas'),g=h.geometry(),scale=canvas.getBoundingClientRect().width/g.w*g.zoom;
    const key=tapTarget(h.page(),d.b,canvas.getContext('2d'),(e.pointerType==='touch'?7:3)/scale);
    if(d.add){if(key){if(selected.has(key))selected.delete(key);else selected.add(key);}}else selected=new Set(key?[key]:[]);render();return;
   }
   if(direct()&&!d.moving){render();return;}
   if(d.moving){const dx=d.b[0]-d.a[0],dy=d.b[1]-d.a[1];if(Math.hypot(dx,dy)>1){h.before();shiftSelected(h.page(),selected,dx,dy);h.save();h.refresh();}render();return;}const b=rect(d.a,d.b),all=entries(h.page(),$('ink-canvas').getContext('2d'));if(!d.add)selected.clear();if(b.w+b.h<10&&d.path.length<3){const key=tapTarget(h.page(),d.b,$('ink-canvas').getContext('2d'),4);if(key){if(d.add&&selected.has(key))selected.delete(key);else selected.add(key);}}else for(const o of all){let hit=overlap(o.box,b);if(selectionKind==='lasso'){const obj=h.page()[o.kind].find(x=>x.id===o.id),r=o.box;hit=o.kind==='strokes'?(window.SumiCanvas.shapeRegionHit(obj,d.path)??polygonHit(obj.points,d.path)):
     polygonHit([[r.x,r.y],[r.x+r.w,r.y],[r.x+r.w,r.y+r.h],[r.x,r.y+r.h]],d.path,true);}if(hit)selected.add(o.kind+':'+o.id);}render();};
  function copy(remove){if(!selected.size||busy)return;const p=h.page(),data=selectedContent(p,selected),boxes=entries(p,$('ink-canvas').getContext('2d'),selected).map(e=>e.box);clip={data,x:Math.min(...boxes.map(b=>b.x)),y:Math.min(...boxes.map(b=>b.y))};render();if(remove){h.before();for(const k of ['strokes','texts','objects'])p[k]=(p[k]||[]).filter(o=>!selected.has(k+':'+o.id));h.save();selected.clear();h.refresh();}render();h.toast(remove?'切り取りました。貼付位置を指定できます。「元に戻す」で復元できます':'コピーしました。別ページ・別メモにも貼り付けできます');}
  function deleteSelected(){if(!selected.size||busy)return;cancelTransform();const p=h.page();h.before();for(const k of ['strokes','texts','objects'])p[k]=(p[k]||[]).filter(o=>!selected.has(k+':'+o.id));selected.clear();pasting=false;h.save();h.refresh();render();h.changed?.();h.toast('選択したオブジェクトを削除しました。「元に戻す」で復元できます');}
  async function insert(at){if(busy||!clip)return;busy=true;const n=h.current(),p=h.page(),data=translated(clip.data,at[0]-clip.x,at[1]-clip.y,h.uid);render();try{const assets=new Map();for(const o of data.objects){if(o.kind==='table')continue;for(const key of ['asset','sourceAsset']){const source=o[key];if(!source||source.noteId===n.id)continue;if(!assets.has(source.id)){const blob=await window.SumiMedia.file(source);assets.set(source.id,await window.SumiMedia.storeFile(blob,source.name,source.kind,n.id));}o[key]=clone(assets.get(source.id));}}if(h.current()!==n||h.page()!==p)throw Error('ページが切り替わりました。貼付先で再度お試しください');if((p.texts||[]).length+data.texts.length>1000||(p.objects||[]).length+data.objects.length>60||(p.strokes||[]).length+data.strokes.length>20000||(n.attachments||[]).length+assets.size>1000)throw Error('このページの貼付上限に達しています');const C=window.SumiCanvas,order=C.hasLayers(p)||C.hasLayers(data)?[...C.layerEntries(p),...C.layerEntries(data)]:null;
   h.before();for(const k of ['strokes','texts','objects']){p[k]||=[];p[k].push(...data[k]);}
   if(order)C.setLayerOrder(p,order);
   n.attachments||=[];n.attachments.push(...assets.values());selected=new Set(['strokes','texts','objects'].flatMap(k=>data[k].map(o=>k+':'+o.id)));pasting=false;h.save();h.refresh();h.toast('貼り付けました');}catch(e){h.toast('貼付できませんでした：'+e.message);}finally{busy=false;render();}}
  const contextMenu=document.createElement('div');contextMenu.id='content-context-menu';contextMenu.className='content-context-menu';contextMenu.hidden=true;contextMenu.setAttribute('role','menu');contextMenu.setAttribute('aria-label','選択したオブジェクトの操作');
  let contextPoint=null,contextPage=null,contextListening=false;
  const editable=target=>!!target?.isContentEditable||!!target?.closest?.('dialog[open],input,textarea,select,[contenteditable="true"],[role="textbox"]');
  function closeContext(){contextMenu.hidden=true;contextMenu.remove();contextPoint=null;contextPage=null;if(contextListening){document.removeEventListener('pointerdown',outsideContext,true);document.removeEventListener('scroll',closeContext,true);window.removeEventListener?.('resize',closeContext);contextListening=false;}}
  function outsideContext(e){if(!contextMenu.contains(e.target))closeContext();}
  function pasteAt(at){
   if(!clip||busy||start||!h.page()||h.canBegin?.()===false)return;
   const data=entries(clip.data,$('ink-canvas').getContext('2d'));if(!data.length)return;
   const box=selectionBounds(data),g=h.geometry(),chosen=mode?entries(h.page(),$('ink-canvas').getContext('2d'),selected):[],origin=chosen.length?selectionBounds(chosen):null;
   at||=origin?[origin.x+24,origin.y+24]:[g.x+40,g.y+40];
   const offset=dropPlacement(box,[clip.x,clip.y],at,g);
   if(!mode)beginSelection('tap');closeActions();
   return insert([clip.x+offset.dx,clip.y+offset.dy]);
  }
  const contextButtons=[['切り取り','Ctrl/⌘+X',()=>copy(true)],['コピー','Ctrl/⌘+C',()=>copy(false)],['貼り付け','Ctrl/⌘+V',at=>pasteAt(at)],['削除','Del',deleteSelected]].map(([label,key,run],index)=>{
   const b=btn('',()=>{const at=contextPoint,page=contextPage;closeContext();if(page!==h.page()||busy||start)return;layer.focus({preventScroll:true});return run(at);},contextMenu);b.setAttribute('role','menuitem');const name=document.createElement('span'),shortcut=document.createElement('kbd');name.textContent=label;shortcut.textContent=key;b.append(name,shortcut);return {b,index};
  });
  $('paper').addEventListener('contextmenu',e=>{
   if(e.defaultPrevented||busy||start||editable(e.target)||h.canBegin?.()===false||!h.page())return;
   const at=point(e),key=tapTarget(h.page(),at,$('ink-canvas').getContext('2d'),4);
   if(!mode&&!key)return;
   e.preventDefault();e.stopPropagation();if(!mode)beginSelection('tap');
   if(key&&!selected.has(key)){selected=new Set([key]);render();}
   closeActions();contextPoint=at;contextPage=h.page();
   for(const {b,index} of contextButtons)b.disabled=index===2?!clip:!selected.size;
   document.body.append(contextMenu);contextMenu.hidden=false;document.addEventListener('pointerdown',outsideContext,true);document.addEventListener('scroll',closeContext,true);window.addEventListener?.('resize',closeContext);contextListening=true;const r=contextMenu.getBoundingClientRect(),v=window.visualViewport,left=v?.offsetLeft||0,top=v?.offsetTop||0,w=v?.width||window.innerWidth,ht=v?.height||window.innerHeight;
   contextMenu.style.left=Math.max(left+8,Math.min(e.clientX,left+w-r.width-8))+'px';contextMenu.style.top=Math.max(top+8,Math.min(e.clientY,top+ht-r.height-8))+'px';
   contextButtons.find(({b})=>!b.disabled)?.b.focus({preventScroll:true});
  });
  contextMenu.onkeydown=e=>{
   const buttons=contextButtons.map(x=>x.b).filter(b=>!b.disabled),index=buttons.indexOf(document.activeElement);
   if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)&&buttons.length){e.preventDefault();e.stopPropagation();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+(e.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length].focus();}
   else if(e.key==='Escape'||e.key==='Tab'){closeContext();if(e.key==='Escape'){e.preventDefault();e.stopPropagation();layer.focus({preventScroll:true});}}
  };
  document.addEventListener('keydown',e=>{
   if(e.isComposing||e.keyCode===229||e.defaultPrevented||editable(e.target)||busy||start)return;
   if(selectionPage!==h.page())render();
   if(e.key==='Escape'){if(mode)endSelection();return;}
   if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key==='Delete'&&mode&&selected.size){e.preventDefault();closeContext();deleteSelected();return;}
   if(!(e.ctrlKey||e.metaKey)||e.altKey)return;const k=e.key.toLowerCase();
   if(k==='c'&&mode&&selected.size){e.preventDefault();closeContext();copy(false);}
   if(k==='x'&&mode&&selected.size){e.preventDefault();closeContext();copy(true);}
   if(k==='v'&&clip&&h.page()&&h.canBegin?.()!==false){e.preventDefault();pasteAt();}
  });
  return {render,close:endSelection,cancelGesture:cancelTransform,busy:()=>busy||!!start?.transform,active:()=>mode,
   direct,selectButton,doneButton,selectLasso:()=>beginSelection('lasso'),setInputMode(next){if(next===inputMode)return;inputMode=next;if(!mode){selectionKind=next==='pen'?'lasso':'tap';updateSelectionButton();}},selectObjects:ids=>beginSelection('tap',ids)};
 }
 function initList(h){let enabled=false,ids=[],anchor=null,range=false;const selection=new Set();const bar=document.createElement('div');bar.className='note-bulk';const toggle=document.createElement('button');toggle.type='button';toggle.className='secondary-small';toggle.textContent='複数選択';const panel=document.createElement('div');panel.className='note-bulk-panel';panel.hidden=true;bar.append(toggle,panel);$('note-list').before(bar);const add=(text,fn)=>{const b=document.createElement('button');b.type='button';b.className='secondary-small';b.textContent=text;b.onclick=fn;panel.append(b);return b;};
  add('すべて選択',()=>{ids.forEach(id=>selection.add(id));h.render();});add('選択解除',()=>{selection.clear();anchor=null;h.render();});const rangeBtn=add('範囲選択',()=>{range=!range;anchor=null;h.render();});const status=document.createElement('span');status.setAttribute('role','status');panel.append(status);const destination=document.createElement('select');destination.setAttribute('aria-label','選択したメモの移動先');panel.append(destination);const move=add('まとめて移動',()=>h.batch([...selection],'move',destination.value));const remove=add('まとめて削除',()=>h.batch([...selection],'delete'));
  toggle.onclick=()=>{enabled=!enabled;if(!enabled){selection.clear();range=false;anchor=null;}h.render();};
  function update(rows){ids=rows.map(n=>n.id);for(const id of selection)if(!ids.includes(id))selection.delete(id);if(!ids.includes(anchor))anchor=null;panel.hidden=!enabled;toggle.setAttribute('aria-pressed',String(enabled));toggle.textContent=enabled?'選択終了':'選択';rangeBtn.setAttribute('aria-pressed',String(range));status.textContent=selection.size+'件選択'+(range?(anchor?' · 終点を選択':' · 始点を選択'):'');move.disabled=remove.disabled=!selection.size;const old=destination.value;destination.replaceChildren(new Option('未分類',''));for(const f of h.folders())destination.add(new Option(h.path(f.id),f.id));destination.value=[...destination.options].some(o=>o.value===old)?old:'';}
  function select(id,event={}){if(!enabled&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey)return false;if(!enabled)enabled=true;if((range||event.shiftKey)&&anchor){rangeIds(ids,anchor,id).forEach(x=>selection.add(x));if(range)anchor=null;}else{if(selection.has(id))selection.delete(id);else selection.add(id);anchor=id;}h.render();return true;}
  function decorate(row,n){if(!enabled)return;row.classList.toggle('bulk-selected',selection.has(n.id));const label=document.createElement('label');label.className='note-check';const c=document.createElement('input');c.type='checkbox';c.checked=selection.has(n.id);c.setAttribute('aria-label',n.title+'を選択');c.onclick=e=>{e.stopPropagation();select(n.id,e);};label.append(c);row.prepend(label);}
  return {update,select,decorate,reset:()=>{enabled=false;range=false;anchor=null;selection.clear();},clear:()=>{selection.clear();anchor=null;h.render();}};
 }
 return {cornerResize,dropPlacement,moveAcrossPages,transformContent,legacyCopyGroups,inside,polygonHit,shiftSelected,rect,overlap,bounds,entries,selectedContent,translated,rangeIds,initCanvas,initList};
})();

window.TTFilters=(()=>{
 const defaults=()=>({dateField:'updatedAt',from:'',to:'',folderEnabled:false,folderIds:[],descendants:true});
 function day(value,end=false){if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return null;const [y,m,d]=value.split('-').map(Number),date=new Date(y,m-1,d);if(date.getFullYear()!==y||date.getMonth()!==m-1||date.getDate()!==d)return null;if(end)date.setDate(date.getDate()+1);return date.getTime();}
 function matches(n,state,folders){const from=day(state.from),to=day(state.to,true),time=Number(n[state.dateField==='createdAt'?'createdAt':'updatedAt']);if((from!==null&&time<from)||(to!==null&&time>=to))return false;if(!state.folderEnabled)return true;const selected=new Set(state.folderIds||[]);let id=n.folderId||'';if(selected.has(id))return true;if(!state.descendants)return false;const seen=new Set();while(id&&!seen.has(id)){seen.add(id);const f=folders.get(id);if(!f||f.deleted||f.kind!=='folder')break;id=f.parentId||'';if(id&&selected.has(id))return true;}return false;}
 function init(h){let state=defaults();try{const saved=JSON.parse(window.TTStorage.getItem('tt_notes_filters')||'null');if(saved)state={...state,dateField:saved.dateField==='createdAt'?'createdAt':'updatedAt',from:day(saved.from)!==null?saved.from:'',to:day(saved.to)!==null?saved.to:'',folderEnabled:!!saved.folderEnabled,folderIds:Array.isArray(saved.folderIds)?saved.folderIds.filter(x=>typeof x==='string'):[],descendants:saved.descendants!==false};}catch{}
  const scope=document.createElement('div');scope.id='selected-folder-scope';scope.setAttribute('role','status');scope.setAttribute('aria-live','polite');scope.hidden=true;document.querySelector('.list-head').before(scope);
  const root=document.createElement('details');root.className='note-filters';const summary=document.createElement('summary');summary.textContent='検索・表示の絞り込み';const panel=document.createElement('div');panel.className='note-filter-panel';const label=(text,el)=>{const l=document.createElement('label');l.append(document.createTextNode(text),el);panel.append(l);return el;};
  const field=label('期間の基準',document.createElement('select'));field.add(new Option('更新日','updatedAt'));field.add(new Option('作成日','createdAt'));const from=label('開始日',document.createElement('input')),to=label('終了日（当日を含む）',document.createElement('input'));from.type=to.type='date';const enabled=label('フォルダを指定（複数選択可）',document.createElement('input'));enabled.type='checkbox';const children=label('子フォルダも含める',document.createElement('input'));children.type='checkbox';const choices=document.createElement('div');choices.className='filter-folders';panel.append(choices);const hint=document.createElement('p');hint.textContent='期間 × 選択フォルダ × キーワードで絞り込みます。キーワードなしでも利用できます。';const message=document.createElement('p');message.className='filter-status';message.setAttribute('role','status');const clear=document.createElement('button');clear.className='secondary-small';clear.textContent='期間・フォルダ条件を解除';clear.onclick=()=>{state=defaults();syncInputs();save();};panel.append(hint,message,clear);root.append(summary,panel);document.getElementById('search').closest('.search-box').after(root);
  function syncInputs(){field.value=state.dateField;from.value=state.from;to.value=state.to;enabled.checked=state.folderEnabled;children.checked=state.descendants;}
  function save(){try{window.TTStorage.setItem('tt_notes_filters',JSON.stringify(state));}catch{}h.render();}
  function change(){if(from.value&&to.value&&from.value>to.value){message.textContent='終了日は開始日以降を指定してください（前の条件を適用中）';return;}state={...state,dateField:field.value,from:from.value,to:to.value,folderEnabled:enabled.checked,descendants:children.checked};save();}for(const el of [field,from,to,enabled,children])el.onchange=change;
  function refresh(){scope.hidden=!state.folderEnabled;const paths=state.folderIds.map(id=>id?(h.path(id)||'見つからないフォルダ'):'未分類');scope.textContent='フォルダ：'+(paths.length?paths.join(' ／ '):'未選択（対象なし）')+(state.descendants&&paths.length?'（子フォルダを含む）':'');scope.title=scope.textContent;const folderButton=document.getElementById('sidebar-folder-button');if(folderButton){folderButton.textContent=state.folderEnabled?'フォルダ ●':'フォルダ';folderButton.title=state.folderEnabled?scope.textContent:'フォルダを選択・整理';}choices.hidden=!state.folderEnabled;children.disabled=!state.folderEnabled;choices.replaceChildren();const folders=h.folders();const add=(text,id,missing=false)=>{const l=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=state.folderIds.includes(id);check.onchange=()=>{state.folderIds=check.checked?[...new Set([...state.folderIds,id])]:state.folderIds.filter(x=>x!==id);save();};l.append(check,document.createTextNode(text+(missing?'（見つかりません）':'')));choices.append(l);};add('未分類','');for(const f of folders.sort((a,b)=>h.path(a.id).localeCompare(h.path(b.id),'ja')))add(h.path(f.id),f.id);for(const id of state.folderIds)if(id&&!folders.some(f=>f.id===id))add(id,id,true);const bits=[];if(state.from||state.to)bits.push((state.dateField==='createdAt'?'作成日':'更新日')+' '+(state.from||'指定なし')+' ～ '+(state.to||'指定なし'));if(state.folderEnabled)bits.push('フォルダ '+state.folderIds.length+'件'+(state.descendants?'・子を含む':''));summary.textContent='検索・表示の絞り込み'+(bits.length?'（適用中）':'');message.textContent=bits.join(' ／ ')||'期間・フォルダの指定なし';const trigger=document.getElementById('sidebar-filter-button');if(trigger){trigger.textContent=bits.length?'絞込 ●':'絞込';trigger.title=message.textContent;}}
  syncInputs();return {refresh,reset:()=>{state=defaults();syncInputs();try{window.TTStorage.setItem('tt_notes_filters',JSON.stringify(state));}catch{}},clearFolders:()=>{state.folderEnabled=false;state.folderIds=[];syncInputs();save();},apply:items=>{const map=new Map(h.folders().map(f=>[f.id,f]));return items.filter(n=>matches(n,state,map));},active:()=>!!(state.from||state.to||state.folderEnabled),selectFolder:id=>{state.folderEnabled=true;state.folderIds=[id];enabled.checked=true;save();}};
 }
 return {day,matches,defaults,init};
})();

// Keep sidebar controls out of the note-list's vertical space.
window.TTCompactSidebar={init(h){
 const sidebar=document.getElementById('sidebar'),search=sidebar.querySelector('.search-box'),bar=document.createElement('div');bar.className='sidebar-quick-actions';search.after(bar);
 function panel(label,id,content){const button=document.createElement('button');button.type='button';button.className='secondary-small';button.id=id;button.textContent=label;button.setAttribute('aria-haspopup','dialog');bar.append(button);const dialog=document.createElement('dialog');dialog.className='sidebar-options-dialog';dialog.setAttribute('aria-label',label);const head=document.createElement('div');head.className='sidebar-options-head';const title=document.createElement('strong');title.textContent=label==='絞込'?'検索・表示の絞り込み':'フォルダを選択・整理';const close=document.createElement('button');close.type='button';close.className='secondary-small';close.textContent='完了';close.onclick=()=>dialog.close();head.append(title,close);dialog.append(head,content);document.body.append(dialog);button.onclick=()=>{if(id==='sidebar-folder-button')document.getElementById('view-folder').click();dialog.showModal();};return {button,dialog};}
 const filters=sidebar.querySelector('.note-filters');filters.open=true;panel('絞込','sidebar-filter-button',filters);
 const folderControls=sidebar.querySelector('.folder-controls'),folder=panel('フォルダ','sidebar-folder-button',folderControls);folderControls.querySelector('.view-switch').hidden=true;
 const all=document.createElement('button');all.type='button';all.className='secondary-small all-folders-button';all.textContent='全フォルダのメモを表示';all.onclick=()=>{h.allFolders();folder.dialog.close();};folderControls.prepend(all);
 document.getElementById('folder-tree').addEventListener('click',e=>{if(e.target.closest('.folder-entry'))folder.dialog.close();});
 const bulk=sidebar.querySelector('.note-bulk'),toggle=bulk.querySelector('button');toggle.textContent='選択';toggle.title='複数メモを選択して移動・削除';bar.append(toggle);sidebar.querySelector('.sidebar-foot').before(bulk);
 const reset=document.createElement('button');reset.type='button';reset.id='reset-note-list';reset.className='secondary-small';reset.textContent='リセット';reset.title='検索・期間・フォルダ・複数選択を解除して全メモを表示';reset.onclick=()=>h.reset();bar.append(reset);
 sidebar.classList.add('compact-notes-sidebar');
}};

// Two-finger paper zoom: transform the existing layers during the gesture,
// then rasterize once on release. Never redraw the entire note per touch sample.
window.TTPinch={init(h){const editor=document.getElementById('editor');let paper=document.getElementById('paper');let gesture=null,handoff=null,blocked=false,frame=0;const raf=window.requestAnimationFrame||((f)=>{f();return 0;}),caf=window.cancelAnimationFrame||(()=>{});
 // Browser page zoom must not scale the menus; only the active paper uses our zoom.
 document.addEventListener('touchmove',e=>{if(e.touches.length>1&&!e.target.closest?.('#paper'))e.preventDefault();},{passive:false});
 document.addEventListener('gesturestart',e=>e.preventDefault(),{passive:false});
 const fingers=e=>Array.from(e.touches).filter(t=>t.touchType!=='stylus');
 const measure=a=>({x:(a[0].clientX+a[1].clientX)/2,y:(a[0].clientY+a[1].clientY)/2,d:Math.max(1,Math.hypot(a[0].clientX-a[1].clientX,a[0].clientY-a[1].clientY))});
 const stop=e=>{e.preventDefault();e.stopImmediatePropagation();};
 editor.addEventListener('touchstart',e=>{if(!e.target.closest?.('#paper,.flow-page'))return;const flow=document.getElementById('page-flow');paper=flow&&!flow.hidden?flow:document.getElementById('paper');const a=fingers(e);if(a.length!==2||h.penDown())return;stop(e);handoff=null;h.cancel();const m=measure(a),anchor=e.target.closest?.('.flow-page')||paper,r=paper.getBoundingClientRect(),ar=anchor.getBoundingClientRect();
 const ax=(m.x-ar.left)/Math.max(1,ar.width),ay=(m.y-ar.top)/Math.max(1,ar.height);
 gesture={anchor,ax,ay,...m,zoom:h.zoom(),ratio:1,width:r.width,height:r.height,rx:(m.x-r.left)/r.width,ry:(m.y-r.top)/r.height};blocked=true;if(paper!==flow)paper.style.willChange='transform';paper.style.transformOrigin='0 0';},{capture:true,passive:false});
 editor.addEventListener('touchmove',e=>{if(!gesture){if(!blocked||!handoff||!h.fingerPan?.())return;const a=fingers(e);if(a.length!==1)return;stop(e);const point=a[0],horizontal=h.scrollHost?.()||editor;horizontal.scrollLeft+=handoff.x-point.clientX;editor.scrollTop+=handoff.y-point.clientY;handoff={x:point.clientX,y:point.clientY};return;}stop(e);const a=fingers(e);if(a.length!==2)return;const m=measure(a),g=gesture;g.ratio=Math.max(.25,Math.min(4,g.zoom*m.d/g.d))/g.zoom;g.cx=m.x;g.cy=m.y;if(!frame)frame=raf(()=>{frame=0;if(gesture!==g)return;paper.style.transform=`translate(${g.cx-g.x+g.rx*g.width*(1-g.ratio)}px,${g.cy-g.y+g.ry*g.height*(1-g.ratio)}px) scale(${g.ratio})`;});},{capture:true,passive:false});
 function finish(e){if(!blocked)return;stop(e);if(gesture&&fingers(e).length<2){const g=gesture;gesture=null;caf(frame);frame=0;paper.style.transform='';paper.style.willChange='';blocked=false;if(Math.abs(g.ratio-1)>.0001)h.apply(g.zoom*g.ratio);const r=g.anchor.getBoundingClientRect();const horizontal=document.getElementById('page-flow');const scrollX=h.scrollHost?.()||(horizontal?.className==='horizontal'?horizontal:editor);scrollX.scrollLeft+=r.left+g.ax*r.width-(g.cx??g.x);editor.scrollTop+=r.top+g.ay*r.height-(g.cy??g.y);}const remaining=fingers(e);blocked=remaining.length>0;handoff=e.type!=='touchcancel'&&remaining.length===1?{x:remaining[0].clientX,y:remaining[0].clientY}:null;}
 editor.addEventListener('touchend',finish,{capture:true,passive:false});editor.addEventListener('touchcancel',finish,{capture:true,passive:false});
 for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])editor.addEventListener(type,e=>{if(blocked&&e.pointerType==='touch')stop(e);},{capture:true,passive:false});
 return {active:()=>blocked};
}};

window.TTPageFlow={init(h){
 const $=id=>document.getElementById(id),paper=$('paper'),home=paper.parentElement,editor=$('editor');let mode='vertical',signature='',generation=0,observer=null,timer=null,working=false,layoutKey='',activeSlot=-1;
 try{const saved=window.TTStorage.getItem('tt_notes_page_view');if(['single','vertical','horizontal'].includes(saved))mode=saved;}catch{}
 const select=document.createElement('select');select.id='page-view';select.setAttribute('aria-label','ページの表示方法');for(const [v,t] of [['single','ページ切替'],['vertical','縦に連続'],['horizontal','横に連続']])select.add(new Option(t,v));select.value=mode;const label=document.createElement('label');label.className='page-view-control';label.append(document.createTextNode('表示 '),select);document.querySelector('.canvas-controls').append(label);
 const flow=document.createElement('div');flow.id='page-flow';home.after(flow);const tail=document.createElement('button');tail.type='button';tail.className='page-swipe-add';let drag=null;
 const next=()=>{if(h.busy())return;const n=h.current();if(mode==='single'&&n.pageIndex<n.pages.length-1)h.switch(n.pageIndex+1);else h.add();};tail.onclick=()=>{if(tail.dataset.dragged==='true'){tail.dataset.dragged='false';return;}next();};tail.onpointerdown=e=>{if(e.pointerType==='pen'||e.button>0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};tail.dataset.dragged='false';tail.setPointerCapture(e.pointerId);};tail.onpointermove=e=>{if(drag?.id!==e.pointerId)return;const distance=mode==='horizontal'?drag.x-e.clientX:drag.y-e.clientY;tail.textContent=distance>=90?'離すとページを追加／切替':'そのまま'+(mode==='horizontal'?'左':'上')+'へスライド';};tail.onpointerup=e=>{if(drag?.id!==e.pointerId)return;const distance=mode==='horizontal'?drag.x-e.clientX:drag.y-e.clientY;drag=null;if(distance>=90){tail.dataset.dragged='true';next();}tailLabel();};tail.onpointercancel=()=>{drag=null;tailLabel();};
 function tailLabel(){const n=h.current();tail.textContent=(mode==='horizontal'?'← 左':'↑ 上')+'へスライド '+(mode==='single'&&n&&n.pageIndex<n.pages.length-1?'次のページへ':'ページを追加')+'（タップも可）';}
 // Native body text stays sharp at every zoom. Bitmap layers are sized to the
 // visible paper and device pixel ratio, rather than a fixed thumbnail height.
 const pending=new Set(),painted=new Map(),nearby=new Set();
 function alive(slot,gen){return gen===generation&&flow.children[Number(slot.dataset.index)]?.children[0]===slot;}
 function nativeLayer(slot,p){
   const C=window.SumiCanvas,g=C.pageGeometry(p),body=window.TTBody?.preview(p,document.getElementById('ink-canvas').getContext('2d')),list=window.TTLists?.preview(h.current(),p);
   if(!body&&!list)return null;const layer=document.createElement('div');layer.className='flow-native-layer';layer.style.width=g.w/g.zoom+'px';layer.style.height=g.h/g.zoom+'px';
   if(body)layer.append(body);if(list)layer.append(list);slot.append(layer);window.TTTextSelection?.breakMark(slot,p,h.current().pages.indexOf(p),h.removeBreak);scaleText(slot,p);return layer;
 }
 function scaleText(slot,p,width,geo){const layer=slot.querySelector?.('.flow-native-layer');if(!layer)return;const g=geo||window.SumiCanvas.pageGeometry(p),scale=(width??slot.getBoundingClientRect().width)/g.w*g.zoom;layer.style.transform='scale('+scale+') translate('+(-g.x)+'px,'+(-g.y)+'px)';}
 function enqueue(slot,p,gen=generation){if(painted.get(slot)===p)return;for(const item of pending)if(item.slot===slot)pending.delete(item);pending.add({slot,p,gen});}
 async function drawNext(){
   clearTimeout(timer);if(working||!pending.size)return;if(h.busy()){timer=setTimeout(drawNext,120);return;}
   const item=pending.values().next().value;if(!item)return;pending.delete(item);working=true;const {slot,p,gen}=item;
   try{
     const images=await window.SumiMedia.pageImages(p);if(!alive(slot,gen))return;if(h.busy()){enqueue(slot,p,gen);return;}
     const C=window.SumiCanvas,g=C.pageGeometry(p),frame={x:g.x,y:g.y,w:g.w/g.zoom,h:g.h/g.zoom};
     const width=slot.getBoundingClientRect().width,maxSide=Math.min(4096,Math.max(1200,Math.ceil(width*Math.max(1,frame.h/frame.w)*(window.devicePixelRatio||1))));
     const background=C.raster({...p,objects:[],texts:[],strokes:[]},frame,h.draw,images,maxSide,2);
     const foreground=C.raster({...p,background:null,texts:(p.texts||[]).filter(t=>t.id!==C.bodyId),strokes:[]},frame,h.draw,images,maxSide,2,true),ctx=foreground.getContext('2d');
     let started=performance.now();
     for(const stroke of p.strokes||[]){const points=stroke.points,parts=points?.length>256?Math.ceil(points.length/256):1;
       for(let part=0;part<parts;part++){h.draw(ctx,parts===1?stroke:{...stroke,points:points.slice(part?part*256-1:0,(part+1)*256)});
         if(performance.now()-started>=5){await new Promise(resolve=>setTimeout(resolve,16));if(!alive(slot,gen))return;if(h.busy()){enqueue(slot,p,gen);return;}started=performance.now();}
       }
     }
     if(!alive(slot,gen))return;
     background.className='flow-background';foreground.className='flow-foreground';for(const c of [background,foreground])c.setAttribute('aria-hidden','true');
     slot.replaceChildren(background);nativeLayer(slot,p);slot.append(foreground);caption(slot);
     painted.delete(slot);painted.set(slot,p);
     // Keep the number of large bitmap previews bounded as a long memo scrolls.
     while(painted.size>6){const old=Array.from(painted.keys()).find(el=>!nearby.has(el));if(!old)break;painted.delete(old);for(const c of old.querySelectorAll('canvas'))c.remove();}
   }catch{if(alive(slot,gen)&&!slot.querySelector?.('.flow-caption'))caption(slot);}
   finally{working=false;timer=setTimeout(drawNext,40);}
 }
 function caption(slot){const c=document.createElement('span');c.className='flow-caption';c.textContent=slot.dataset.caption;slot.append(c);}
 function preview(slot,p,i,n){
   const button=document.createElement('button');button.type='button';button.className='flow-preview';button.dataset.index=String(i);button.dataset.caption=(i+1)+' / '+n.pages.length+' ページ · タップして編集';button.setAttribute('aria-label',button.dataset.caption);
   button.onclick=event=>{if(h.tapBusy?h.tapBusy():h.busy())return;const rect=button.getBoundingClientRect?.(),g=window.SumiCanvas.pageGeometry(p);const point=rect&&Number.isFinite(event?.clientX)&&event.detail!==0?[g.x+(event.clientX-rect.left)*g.w/rect.width/g.zoom,g.y+(event.clientY-rect.top)*g.h/rect.height/g.zoom]:null;h.switch(i,point?{point,reveal:false}:undefined);};
   slot.replaceChildren(button);caption(button);if(window.TTBody?.preview||window.TTLists?.preview)nativeLayer(button,p);observer.observe(button);
 }
 function render(force=false){const n=h.current();if(!n)return;const sig=n.id+':'+n.pageIndex+':'+n.pages.map(p=>p.id+':'+(p.canvas?.zoom||1)).join(',')+':'+mode;if(!force&&signature===sig)return;signature=sig;
 const nextLayout=n.id+':'+n.pages.map(p=>p.id+':'+(p.canvas?.zoom||1)).join(',')+':'+mode;
 if(!force&&mode!=='single'&&layoutKey===nextLayout&&activeSlot!==n.pageIndex){
   const previous=flow.children[activeSlot],target=flow.children[n.pageIndex];
   if(previous&&target){const targetPreview=target.children[0];if(targetPreview)observer.unobserve(targetPreview);nearby.delete(targetPreview);painted.delete(targetPreview);for(const item of pending)if(item.slot===targetPreview)pending.delete(item);
     target.replaceChildren(paper);target.classList.add('active');previous.classList.remove('active');preview(previous,n.pages[activeSlot],activeSlot,n);activeSlot=n.pageIndex;tailLabel();return;}
 }
 layoutKey=nextLayout;activeSlot=n.pageIndex;generation++;observer?.disconnect();pending.clear();painted.clear();nearby.clear();clearTimeout(timer);const top=editor.scrollTop,left=editor.scrollLeft,flowLeft=flow.scrollLeft;if(mode==='single'&&paper.parentElement===home&&flow.hidden){tailLabel();return;}home.append(paper);flow.replaceChildren();flow.className=mode;home.hidden=mode!=='single';flow.hidden=mode==='single';tailLabel();if(mode==='single'){home.after(tail);return;}
 const gen=generation;observer=new IntersectionObserver(list=>{for(const entry of list){
   const slot=entry.target;if(!alive(slot,gen))continue;
   if(entry.isIntersecting){nearby.add(slot);enqueue(slot,n.pages[Number(slot.dataset.index)],gen)}
   else{nearby.delete(slot);for(const item of pending)if(item.slot===slot)pending.delete(item)}
 }drawNext();},{root:mode==='horizontal'?flow:editor,rootMargin:'200px'});
 for(const [i,p] of n.pages.entries()){const slot=document.createElement('section'),g=window.SumiCanvas.pageGeometry(p);slot.className='flow-page';slot.style.width=Math.max(40,window.SumiCanvas.viewportWidth(editor)*(p.canvas?.zoom||1))+'px';slot.style.aspectRatio=g.w+' / '+g.h;if(i===n.pageIndex){slot.classList.add('active');slot.append(paper);}else preview(slot,p,i,n);flow.append(slot);}flow.append(tail);editor.scrollTop=top;editor.scrollLeft=left;flow.scrollLeft=flowLeft;
 }
 select.onchange=()=>{h.finish();mode=select.value;try{window.TTStorage.setItem('tt_notes_page_view',mode);}catch{}render(true);h.resize();paper.scrollIntoView({block:'nearest',inline:'nearest'});};
 function resizeAll(zoomOnly=false){const n=h.current();if(!n)return;const viewport=window.SumiCanvas.viewportWidth(editor);if(mode!=='single'){for(const [i,p] of n.pages.entries()){const slot=flow.children[i];if(slot){slot.style.width=Math.max(40,viewport*(p.canvas?.zoom||1))+'px';const g=zoomOnly?window.SumiCanvas.geometry(p.canvas):window.SumiCanvas.pageGeometry(p);if(zoomOnly&&p.canvas?.continuous)Object.assign(g,{x:0,y:0,zoom:1});if(!zoomOnly)slot.style.aspectRatio=g.w+' / '+g.h;const button=slot.children[0];if(i!==n.pageIndex&&button){scaleText(button,p,Math.max(40,viewport*(p.canvas?.zoom||1)),g);}}}}layoutKey=n.id+':'+n.pages.map(p=>p.id+':'+(p.canvas?.zoom||1)).join(',')+':'+mode;signature=n.id+':'+n.pageIndex+':'+n.pages.map(p=>p.id+':'+(p.canvas?.zoom||1)).join(',')+':'+mode;}
 function surfaces(){const n=h.current();return n.pages.flatMap((page,index)=>{const host=mode==='single'?(index===n.pageIndex?paper:null):flow.children[index];return host?[{pageId:page.id,pageIndex:index,paper:host,active:index===n.pageIndex,geometry:()=>window.SumiCanvas.pageGeometry(page)}]:[];});}
 function beginMultiPage(){const previous=mode;if(mode==='single'){mode='vertical';select.value=mode;render(true);h.resize();paper.scrollIntoView({block:'nearest',inline:'nearest'});}return {surfaces:surfaces(),close:()=>{if(previous==='single'&&mode==='vertical'){mode=previous;select.value=mode;render(true);h.resize();}}};}
 return {surfaces,beginMultiPage,scrollHost:()=>mode==='horizontal'?flow:mode==='single'?home:editor,render,resizeAll,resizeActive:geo=>{if(mode!=='single'){const slot=paper.parentElement,g=geo||window.SumiCanvas.pageGeometry(h.current().pages[h.current().pageIndex]);slot.style.aspectRatio=g.w+' / '+g.h;slot.style.width=Math.max(40,window.SumiCanvas.viewportWidth(editor)*(h.current().pages[h.current().pageIndex].canvas?.zoom||1))+'px';}},reveal:()=>{if(mode!=='single')paper.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});},mode:()=>mode};
}};
