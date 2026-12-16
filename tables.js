/* Table controls use the same paper coordinates and history as other objects. */
window.TTTables=(()=>{
  'use strict';
  const T=window.TTTableModel;
  const gridRows=6,gridColumns=6;
  const columnLabel=index=>{let s='';for(let n=index+1;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
  const sizeLabel=(rows,columns)=>rows+'行 × '+columns+'列';
  const svg=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
  const element=(tag,content='',className='')=>{
    const node=document.createElement(tag);
    if(content)node.textContent=content;
    if(className)node.className=className;
    return node;
  };
  function button(label,action,className='secondary-small'){
    const node=element('button',label,className);
    node.type='button';node.onclick=action;
    return node;
  }

  function label(parent,caption,control){
    const field=element('label',caption);field.append(control);parent.append(field);return control;
  }
  function selectField(parent,caption,values){
    const select=element('select');
    for(const [value,name] of values){const option=element('option',name);option.value=value;select.append(option);}
    return label(parent,caption,select);
  }
  function numberInput(min,max,value,step=1){
    const input=element('input');input.type='number';input.inputMode=step===1?'numeric':'decimal';
    input.min=String(min);input.max=String(max);input.step=String(step);input.required=true;input.value=String(value);
    return input;
  }
  function numberField(parent,caption,min,max,value,step=1){
    return label(parent,caption,numberInput(min,max,value,step));
  }
  function showDialog(dialog,focus){
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);dialog.showModal();focus.focus({preventScroll:true});
  }
  function menu(hooks){
    const root=element('details','','workspace-menu table-insert-menu');
    root.id='table-insert-menu';
    const trigger=element('summary','','tool-btn');
    trigger.setAttribute('aria-label','表挿入');
    trigger.innerHTML='<span class="tool-label object-tool-label"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9.3h18M3 14.7h18M9 4v16M15 4v16"/></svg><span>表挿入</span></span><span class="tool-dropdown" aria-hidden="true">▼</span>';
    const panel=element('div','','workspace-menu-panel table-insert-panel');
    const preview=element('strong','表のサイズを選択','table-size-preview');
    const grid=element('div','','table-size-grid');
    grid.setAttribute('role','group');grid.setAttribute('aria-label','マス目で表のサイズを選択');
    const cells=[];
    function highlight(rows,columns){
      preview.textContent=rows?'表（'+sizeLabel(rows,columns)+'）':'表のサイズを選択';
      for(const cell of cells)cell.button.classList.toggle('highlighted',cell.rows<=rows&&cell.columns<=columns);
    }
    function place(rows,columns){
      if(!T.validSize(rows,columns))return false;
      if(!hooks.place(rows,columns))return false;
      root.open=false;trigger.focus({preventScroll:true});
      return true;
    }
    for(let rows=1;rows<=gridRows;rows++)for(let columns=1;columns<=gridColumns;columns++){
      const square=button('',()=>place(rows,columns),'table-size-cell');
      square.setAttribute('aria-label',sizeLabel(rows,columns));
      square.tabIndex=rows===1&&columns===1?0:-1;
      square.addEventListener('pointerenter',()=>highlight(rows,columns));
      square.addEventListener('focus',()=>{
        for(const cell of cells)cell.button.tabIndex=cell.button===square?0:-1;
        highlight(rows,columns);
      });
      square.addEventListener('keydown',event=>{
        const arrows={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
        const delta=arrows[event.key];if(!delta)return;
        event.preventDefault();
        const nextRow=Math.min(gridRows,Math.max(1,rows+delta[0]));
        const nextColumn=Math.min(gridColumns,Math.max(1,columns+delta[1]));
        cells[(nextRow-1)*gridColumns+nextColumn-1].button.focus();
      });
      cells.push({rows,columns,button:square});
      grid.append(square);
    }
    grid.addEventListener('pointerleave',()=>highlight(0,0));

    const manual=element('details','','table-size-manual');
    manual.append(element('summary','行数・列数を指定…'));
    const form=element('form','','table-size-form');
    const rows=numberField(form,'行数',1,T.limits.rows,3),columns=numberField(form,'列数',1,T.limits.columns,3);
    const confirm=element('button','挿入','primary-small');confirm.type='submit';
    const hint=element('small','最大 '+sizeLabel(T.limits.rows,T.limits.columns));
    form.append(confirm,hint);manual.append(form);
    form.onsubmit=event=>{
      event.preventDefault();
      if(!form.reportValidity())return;
      place(Number(rows.value),Number(columns.value));
    };

    const existing=element('div','','table-menu-existing');
    root.addEventListener('toggle',()=>{
      if(!root.open)return;
      highlight(0,0);manual.open=false;
      const tables=hooks.tables();
      existing.replaceChildren();
      existing.hidden=!tables.length;
      if(tables.length)existing.append(element('strong','このページの表を編集'));
      for(const [index,table] of tables.entries())existing.append(button('表'+(index+1)+'（'+sizeLabel(table.rows,table.columns)+'）',()=>{
        root.open=false;hooks.edit(table);
      }));
    });
    root.addEventListener('keydown',event=>{
      if(event.key!=='Escape'||event.isComposing||!root.open)return;
      event.stopPropagation();root.open=false;trigger.focus({preventScroll:true});
    });
    panel.append(preview,grid,manual,existing);
    root.append(trigger,panel);
    return root;
  }

  function place({rows,columns,frame,defaultSize,preview,save}){
    const dialog=element('dialog','','table-placement-dialog table-dialog');
    dialog.setAttribute('aria-label','表の配置');
    const heading=element('h2','表の配置（'+sizeLabel(rows,columns)+'）');
    const form=element('form');
    const controls=element('div','','table-placement-controls');
    const mode=selectField(controls,'配置方法',[
      ['range','用紙上の範囲をドラッグ'],['sized','文字サイズ・幅を指定'],
    ]);
    const sizing=element('div','','table-placement-controls');
    const size=numberField(sizing,'文字サイズ',8,72,defaultSize);
    const widthMode=selectField(sizing,'表の幅',[['full','用紙の全幅'],['characters','文字数で指定']]);
    const chars=numberField(sizing,'1列の全角文字数',1,40,4);
    controls.append(sizing);
    const guide=element('p','','table-placement-guide');
    const surface=element('div','','table-range-surface');
    surface.setAttribute('aria-label','縮小した用紙のプレビュー');
    surface.style.setProperty('--paper-aspect',String(frame.w/frame.h));
    surface.style.setProperty('--preview-width',(frame.w/frame.h*42)+'dvh');
    const rectangle=element('div','','table-range-rectangle');
    rectangle.setAttribute('aria-hidden','true');
    surface.append(rectangle);
    const message=element('p','','feedback');message.setAttribute('role','alert');message.hidden=true;
    const actions=element('div','','action-row');
    const cancel=button('キャンセル',()=>dialog.close());
    const insert=element('button','この位置に挿入','primary-small');insert.type='submit';
    actions.append(cancel,insert);
    form.append(controls,guide,surface,message,actions);
    dialog.append(heading,form);
    let drag=null,rangeBox=null,origin={x:12,y:12};
    const bound=(value,min,max)=>Math.max(min,Math.min(max,value));
    const point=event=>{
      const r=surface.getBoundingClientRect();
      return {x:bound((event.clientX-r.left)*frame.w/r.width,0,frame.w),y:bound((event.clientY-r.top)*frame.h/r.height,0,frame.h)};
    };
    function box(){
      if(mode.value==='range')return rangeBox;
      const font=Number(size.value),count=Number(chars.value),maxWidth=frame.w-24;
      if(!Number.isInteger(font)||font<8||font>72)return null;
      if(widthMode.value==='characters'&&(!Number.isInteger(count)||count<1||count>40))return null;
      const w=widthMode.value==='full'?maxWidth:columns*(font*count+12);
      if(w>maxWidth)return null;
      return {x:bound(origin.x,12,frame.w-w-12),y:bound(origin.y,0,Math.max(0,frame.h-20)),w,h:T.rowHeight(font)*rows,size:font};
    }
    function showMessage(text){message.hidden=!text;message.textContent=text;}
    function refresh(){
      const sized=mode.value==='sized',selected=box();
      sizing.hidden=!sized;size.disabled=widthMode.disabled=!sized;
      chars.disabled=!sized||widthMode.value!=='characters';chars.parentElement.hidden=chars.disabled;
      guide.textContent=sized?'用紙をタップして、表の左上の位置を指定できます。':'縮小した用紙の上で、表を入れる範囲をドラッグしてください。';
      insert.disabled=!selected||selected.w<20||selected.h<20;
      showMessage(sized&&!selected?'文字サイズ・文字数を確認してください。用紙幅に収まらないときは「用紙の全幅」を選べます。':'');
      rectangle.hidden=!selected;
      if(selected){
        Object.assign(rectangle.style,{left:selected.x/frame.w*100+'%',top:selected.y/frame.h*100+'%',
          width:selected.w/frame.w*100+'%',height:selected.h/frame.h*100+'%',
          backgroundSize:100/columns+'% '+100/rows+'%'});
      }
    }
    const rangeBoxTo=end=>{
      rangeBox={x:Math.min(drag.start.x,end.x),y:Math.min(drag.start.y,end.y),w:Math.abs(drag.start.x-end.x),
        h:Math.abs(drag.start.y-end.y),size:defaultSize};
      refresh();
    };
    surface.onpointerdown=event=>{
      if(drag||event.button>0)return;
      event.preventDefault();
      const at=point(event);
      if(mode.value==='sized'){origin=at;refresh();return;}
      drag={id:event.pointerId,start:at,before:rangeBox};
      surface.setPointerCapture(event.pointerId);rangeBoxTo(at);
    };
    surface.onpointermove=event=>{if(drag?.id===event.pointerId)rangeBoxTo(point(event));};
    surface.onpointerup=event=>{if(drag?.id===event.pointerId){rangeBoxTo(point(event));drag=null;}};
    surface.onpointercancel=surface.onlostpointercapture=event=>{
      if(drag?.id===event.pointerId){rangeBox=drag.before;drag=null;refresh();}
    };
    for(const field of [mode,size,widthMode,chars])field.addEventListener('input',refresh);
    form.onsubmit=event=>{
      event.preventDefault();
      const selected=box();
      if(!selected||selected.w<20||selected.h<20||!form.reportValidity())return;
      const error=save({...selected,x:selected.x+frame.x,y:selected.y+frame.y});
      if(error){showMessage(error);return;}
      dialog.close();
    };
    showDialog(dialog,cancel);refresh();
    void preview().then(canvas=>{if(dialog.open)surface.prepend(canvas);}).catch(()=>{});
  }

  function borderGrid(sheet,matrix,table,readBrush,scale){
    const layer=svg('svg');
    layer.setAttribute('class','table-border-preview');layer.setAttribute('aria-hidden','true');
    sheet.append(layer);
    let edges=[],tracing=false,stroke=null;
    const guide={width:1,line:'dotted',color:'#aebdcb'};
    function paint(){
      const groups=new Map();
      for(const edge of edges){
        const border=stroke?.keys.has(edge.key)?stroke.style:T.borderAt(table,edge.direction,edge.row,edge.column);
        if(border.line==='none'&&!tracing)continue;
        const style=border.line==='none'?guide:border,color=style.color||T.borderColor;
        const key=style.width+':'+style.line+':'+color;
        if(!groups.has(key))groups.set(key,{...T.borderStroke(style,scale()),color,segments:[]});
        const {segments,offsets}=groups.get(key);
        for(const offset of offsets){
          const at=edge.at+offset;
          segments.push(edge.direction==='h'?'M'+edge.start+' '+at+'H'+edge.end:'M'+at+' '+edge.start+'V'+edge.end);
        }
      }
      const paths=[];
      for(const {segments,width,dash,color} of groups.values()){
        const path=svg('path');
        path.setAttribute('d',segments.join(' '));path.setAttribute('fill','none');
        path.setAttribute('stroke',color);path.setAttribute('stroke-width',String(width));
        if(dash.length)path.setAttribute('stroke-dasharray',dash.join(' '));
        paths.push(path);
      }
      layer.replaceChildren(...paths);
    }
    function layout(){
      const frame=matrix.getBoundingClientRect();
      if(!frame.width||!frame.height)return;
      const header=matrix.children[0].children[0],body=matrix.children[1];
      const headers=[...header.children].slice(1).map(cell=>cell.getBoundingClientRect());
      const rows=[...body.children].map(row=>row.getBoundingClientRect());
      const xs=[...headers.map(rect=>rect.left-frame.left),headers.at(-1).right-frame.left];
      const ys=[...rows.map(rect=>rect.top-frame.top),rows.at(-1).bottom-frame.top];
      edges=Array.from(T.borderEdges(table),edge=>edge.direction==='h'?
        {...edge,at:ys[edge.row],start:xs[edge.column],end:xs[edge.column+1]}:
        {...edge,at:xs[edge.column],start:ys[edge.row],end:ys[edge.row+1]});
      layer.setAttribute('viewBox','0 0 '+frame.width+' '+frame.height);
      paint();
    }
    const position=(event,frame)=>({x:event.clientX-frame.left,y:event.clientY-frame.top});
    function follow(next){
      const {last,tolerance,keys}=stroke,dx=next.x-last.x,dy=next.y-last.y;
      if(Math.hypot(dx,dy)<3)return;
      stroke.last=next;stroke.moved=true;
      const horizontal=Math.abs(dx)>=Math.abs(dy),direction=horizontal?'h':'v';
      const a=horizontal?last.x:last.y,b=horizontal?next.x:next.y;
      const low=Math.min(a,b),high=Math.max(a,b);
      const crossStart=horizontal?last.y:last.x,crossEnd=horizontal?next.y:next.x;
      // Snap to the nearest parallel grid line. Passing through a junction
      // should not paint the perpendicular line or skip intervening cells.
      let closest=null,distance=Infinity;
      const hit=[];
      for(const edge of edges){
        if(edge.direction!==direction||low>=edge.end||high<=edge.start)continue;
        const gap=Math.max(Math.abs(edge.at-crossStart),Math.abs(edge.at-crossEnd));
        if(gap>tolerance||gap>distance)continue;
        if(gap<distance){closest=edge.at;distance=gap;hit.length=0;}
        if(edge.at===closest)hit.push(edge.key);
      }
      for(const key of hit)keys.add(key);
    }
    function closestEdge(point,tolerance){
      let distance=tolerance,closest;
      for(const edge of edges){
        const horizontal=edge.direction==='h';
        const along=horizontal?point.x:point.y,cross=horizontal?point.y:point.x;
        const gap=Math.hypot(Math.max(edge.start-along,0,along-edge.end),edge.at-cross);
        if(gap<=distance){closest=edge.key;distance=gap;}
      }
      return closest;
    }
    sheet.onpointerdown=event=>{
      if(!tracing||stroke||event.button>0||event.isPrimary===false)return;
      event.preventDefault();
      const style=readBrush();if(!style)return;
      layout();
      stroke={id:event.pointerId,last:position(event,matrix.getBoundingClientRect()),keys:new Set(),
        style,tolerance:event.pointerType==='touch'?11:7,moved:false};
      sheet.setPointerCapture(event.pointerId);
    };
    sheet.onpointermove=event=>{
      if(stroke?.id!==event.pointerId)return;
      const count=stroke.keys.size,frame=matrix.getBoundingClientRect(),samples=event.getCoalescedEvents?.();
      for(const sample of samples?.length?samples:[event])follow(position(sample,frame));
      if(stroke.keys.size!==count)paint();
    };
    sheet.onpointerup=event=>{
      if(stroke?.id!==event.pointerId)return;
      const point=position(event,matrix.getBoundingClientRect());
      follow(point);
      if(!stroke.moved){
        const key=closestEdge(point,stroke.tolerance);
        if(key)stroke.keys.add(key);
      }
      T.applyBorderKeys(table,stroke.keys,stroke.style);
      stroke=null;paint();
    };
    sheet.onpointercancel=sheet.onlostpointercapture=event=>{
      if(stroke?.id===event.pointerId){stroke=null;paint();}
    };
    return {layout,paint,setTracing(on){tracing=on;stroke=null;sheet.classList.toggle('tracing',on);paint();}};
  }

  function edit(table,save,pointsPerUnit=210*72/25.4/1000){
    const draft={...T.normalize(table),w:table.w,h:table.h};
    const mmPerUnit=pointsPerUnit*25.4/72;
    const millimeters=units=>Number((units*mmPerUnit).toFixed(2));
    const previewScale={row:44*table.rows/table.h,column:105*table.columns/table.w};
    const dialog=element('dialog','','table-edit-dialog table-dialog');
    dialog.setAttribute('aria-label','表編集');
    const heading=element('h2');
    const form=element('form');
    const toolbar=element('div','','table-editor-toolbar');
    const tabs=element('div','','table-editor-tabs');
    tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','表の入力と編集');
    const inputTab=button('入力',()=>setEditorTab('input'));
    const editTab=button('編集',()=>setEditorTab('edit'));
    for(const [key,tab] of [['input',inputTab],['edit',editTab]]){
      tab.id='table-'+key+'-tab';tab.setAttribute('role','tab');tab.setAttribute('aria-controls','table-edit-panel');
    }
    tabs.onkeydown=event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      event.preventDefault();
      setEditorTab(event.key==='Home'?'input':event.key==='End'?'edit':activeTab==='input'?'edit':'input');
      (activeTab==='input'?inputTab:editTab).focus();
    };
    tabs.append(inputTab,editTab);
    const magnification=element('div','','table-editor-zoom');
    magnification.setAttribute('role','group');magnification.setAttribute('aria-label','表の表示倍率');
    const zoomOut=button('−',()=>setZoom(zoom-25));
    zoomOut.setAttribute('aria-label','表を縮小');
    const zoomReset=button('100%',()=>setZoom(100));
    const zoomIn=button('＋',()=>setZoom(zoom+25));
    zoomIn.setAttribute('aria-label','表を拡大');
    for(const control of [zoomOut,zoomReset,zoomIn]){
      control.onpointerdown=event=>{if(scroller.contains(document.activeElement))event.preventDefault();};
    }
    magnification.append(zoomOut,zoomReset,zoomIn);toolbar.append(magnification);
    const panel=element('div','','table-edit-panel');panel.id='table-edit-panel';panel.setAttribute('role','tabpanel');
    const scroller=element('div','','table-edit-scroll');
    const sheet=element('div','','table-edit-sheet');
    const matrix=element('table');
    sheet.append(matrix);scroller.append(sheet);
    const capacity=element('span','','table-capacity-label'),pointSize=element('span','','table-capacity-label');
    capacity.title='1行に入る全角文字数の目安';pointSize.title='用紙上の文字サイズの目安';
    const sample=svg('svg'),marks=svg('text');
    sample.setAttribute('class','table-capacity-sample');sample.setAttribute('aria-hidden','true');
    sample.setAttribute('preserveAspectRatio','xMinYMid meet');sample.append(marks);
    marks.setAttribute('lengthAdjust','spacingAndGlyphs');
    const rangeStatus=element('p','','table-selection-status');rangeStatus.setAttribute('aria-live','polite');
    const controls=element('div','','table-edit-controls');
    const pickers=element('div','','table-control-row');
    const selectRange=button('範囲選択',()=>{commitPending();setTracing(false);extending=!extending;paintSelection();});
    const selectAll=button('表全体',pickAll);
    toolbar.append(rangeStatus);
    const formatting=element('div','','table-control-row');
    const toPoints=units=>Number((units*pointsPerUnit).toFixed(2));
    const minPoints=toPoints(T.limits.minSize),maxPoints=toPoints(T.limits.maxSize);
    const sizeGroup=element('div','','table-font-size');
    const sizeCaption=element('label','文字サイズ');sizeCaption.htmlFor='table-font-size';
    const size=numberInput(minPoints,maxPoints,toPoints(T.defaultStyle.size),'any');
    size.id='table-font-size';size.setAttribute('aria-label','文字サイズ（pt）');
    const presets=element('select');
    presets.setAttribute('aria-label','文字サイズの候補');
    const arrow=element('option','▼');arrow.value='';arrow.disabled=true;presets.append(arrow);
    const commonSizes=[6,7,8,9,10,11,12,13,14,16,18,20,24,28,32,36,40,48,54,60,72];
    const choices=new Set([minPoints,...commonSizes.filter(pt=>pt>=minPoints&&pt<=maxPoints),maxPoints]);
    for(const pt of choices){const option=element('option',pt+' pt');option.value=String(pt);presets.append(option);}
    presets.value='';
    const sizePicker=element('div','','table-font-size-picker');
    sizePicker.append(size,element('span','pt'),presets);sizeGroup.append(sizeCaption,sizePicker);formatting.append(sizeGroup);
    size.oninput=()=>{sizeDirty=true;};
    size.onchange=commitSize;
    size.onkeydown=event=>{
      if(event.key!=='Enter'||event.isComposing)return;
      event.preventDefault();
      if(size.reportValidity())commitSize();
    };
    presets.onchange=()=>{
      if(!presets.value)return;
      size.value=presets.value;presets.value='';sizeDirty=true;commitSize();
    };
    const textColor=label(formatting,'文字色',element('input'));textColor.type='color';
    const flags={};
    for(const [key,name,description] of [['bold','B','太字'],['italic','I','斜体'],['underline','U','下線']]){
      const toggle=button(name,()=>applyStyle({[key]:!currentStyle()[key]}));
      toggle.setAttribute('aria-label',description);toggle.title=description;flags[key]=toggle;formatting.append(toggle);
    }
    const align=selectField(formatting,'横揃え',[['left','左揃え'],['center','中央揃え'],['right','右揃え']]);
    const vertical=selectField(formatting,'縦揃え',[['top','上揃え'],['middle','中央揃え'],['bottom','下揃え']]);
    const fill=label(formatting,'背景色',element('input'));fill.type='color';
    formatting.append(button('背景なし',()=>applyStyle({fill:''})));
    align.onchange=()=>applyStyle({align:align.value});
    vertical.onchange=()=>applyStyle({verticalAlign:vertical.value});
    textColor.onchange=()=>applyStyle({color:textColor.value});
    fill.onchange=()=>applyStyle({fill:fill.value});

    const lines=element('div','','table-control-row');
    const scope=selectField(lines,'適用範囲',[
      ['all','全罫線'],['outside','外枠'],['horizontal','内側の横'],['vertical','内側の縦'],
      ['top','上'],['bottom','下'],['left','左'],['right','右'],
    ]);
    const width=numberField(lines,'太さ',.5,12,draft.border.width,.1);
    const line=selectField(lines,'線種',[['solid','実線'],['dashed','破線'],['dotted','点線'],['double','二重線'],['none','線なし']]);
    line.value=draft.border.line;
    const borderColor=label(lines,'罫線色',element('input'));borderColor.type='color';borderColor.value=draft.border.color||T.borderColor;
    const readBrush=()=>width.reportValidity()?{width:Number(width.value),line:line.value,color:borderColor.value}:null;
    const trace=button('なぞって変更',()=>{if(tracing||readBrush())setTracing(!tracing);});
    trace.setAttribute('aria-pressed','false');
    const traceHint=element('p','表の罫線に沿ってドラッグしてください。線種を「線なし」にすると、なぞった罫線を消せます。','table-trace-hint');
    traceHint.hidden=true;
    lines.append(button('罫線を反映',()=>{
      const style=readBrush();if(!style)return;
      T.applyBorder(draft,area,scope.value,style);borderView.paint();
    }),button('罫線を消す',()=>{
      T.applyBorder(draft,area,scope.value,{line:'none'});borderView.paint();
    }),trace,traceHint);

    const structure=element('div','','table-control-row');
    const merge=button('セル結合',()=>{T.merge(draft,area);rebuild();});
    const unmerge=button('結合解除',()=>{T.unmerge(draft,area);rebuild();});
    const addRow=button('下に行挿入',()=>change('row',area.bottom+1,1));
    const deleteRow=button('行削除',()=>change('row',area.top,area.top-area.bottom-1));
    const addColumn=button('右に列挿入',()=>change('column',area.right+1,1));
    const deleteColumn=button('列削除',()=>change('column',area.left,area.left-area.right-1));
    structure.append(merge,unmerge,addRow,deleteRow,addColumn,deleteColumn);
    const dimensions=element('div','','table-control-row table-dimensions');
    const tableWidth=numberField(dimensions,'表の幅（mm）',.01,millimeters(T.limits.maxExtent),millimeters(draft.w),'any');
    const tableHeight=numberField(dimensions,'表の高さ（mm）',.01,millimeters(T.limits.maxExtent),millimeters(draft.h),'any');
    const trackLabel=element('label'),trackName=element('span');
    const trackSize=numberInput(.01,millimeters(T.limits.maxExtent),1,'any');
    trackLabel.append(trackName,trackSize);
    const fix=button('表全体を固定',()=>{
      commitPending();fixedSize=!fixedSize;
      fix.setAttribute('aria-pressed',String(fixedSize));paintDimensions();
    });
    fix.setAttribute('aria-pressed','false');
    const equalize=button('均等にする',()=>{
      commitPending();
      const [first,last]=trackRange();
      if(axisSelection&&T.equalizeTracks(draft,axisSelection,first,last))refreshGeometry();
    });
    const dimensionHint=element('p','セルをドラッグして範囲選択。行番号・列記号・左上角でまとめて選べます。境界や右下の角をドラッグできます。','table-dimension-hint');
    dimensions.append(trackLabel,fix,equalize,dimensionHint);
    structure.append(dimensions);
    bindDimension(tableWidth,value=>T.resizeTable(draft,value,draft.h));
    bindDimension(tableHeight,value=>T.resizeTable(draft,draft.w,value));
    bindDimension(trackSize,value=>{
      const [first,last]=trackRange();
      if(axisSelection)T.resizeTracks(draft,axisSelection,first,last,value,fixedSize);
    });
    const categories=element('div','','table-edit-tabs');
    categories.setAttribute('role','tablist');categories.setAttribute('aria-label','表の編集項目');
    const sections=[['文字・背景',formatting],['罫線',lines],['セル・行・列',structure]].map(([name,content],index)=>{
      const tab=button(name,()=>setCategory(index));
      tab.id='table-edit-tab-'+index;content.id='table-edit-section-'+index;
      tab.setAttribute('role','tab');tab.setAttribute('aria-controls',content.id);
      content.setAttribute('role','tabpanel');content.setAttribute('aria-labelledby',tab.id);
      categories.append(tab);
      return {tab,content};
    });
    categories.onkeydown=event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      event.preventDefault();
      const index=event.key==='Home'?0:event.key==='End'?sections.length-1:
        (category+(event.key==='ArrowRight'?1:-1)+sections.length)%sections.length;
      setCategory(index);sections[index].tab.focus();
    };
    controls.append(categories,formatting,lines,structure);
    form.noValidate=true;

    const message=element('p','','feedback');message.setAttribute('role','alert');message.hidden=true;
    const actions=element('div','','action-row');
    const close=button('キャンセル',()=>dialog.close());
    const confirm=element('button','表に反映','primary-small');confirm.type='submit';
    actions.append(close,confirm);
    panel.append(controls,scroller);
    form.append(toolbar,panel,message,actions);
    dialog.append(heading,form);

    let anchor={row:0,column:0},area=T.expand(draft,T.range(anchor,anchor)),extending=false,rendered=[];
    let axisSelection=null,axisAnchor=0,headers={row:[],column:[]},corner;
    let fixedSize=false,pendingDimension=null,resize=null,resizeFrame=0;
    let activeTab='',zoom=100,category=0,tracing=false,sizeDirty=false;
    const tableGrip=resizeHandle('表全体のサイズを変更','table-size-grip',null);
    sheet.append(tableGrip);
    const borderView=borderGrid(sheet,matrix,draft,readBrush,()=>zoom/100);
    function setTracing(on){
      if(on===tracing)return;
      tracing=on;trace.setAttribute('aria-pressed',String(on));
      trace.textContent=on?'なぞりを終了':'なぞって変更';traceHint.hidden=!on;
      borderView.setTracing(on);
    }
    function setCategory(index){
      commitPending();
      category=index;
      if(sections[index].content!==lines)setTracing(false);
      for(const [i,{tab,content}] of sections.entries()){
        tab.setAttribute('aria-selected',String(i===index));tab.tabIndex=i===index?0:-1;content.hidden=i!==index;
      }
    }
    function setEditorTab(tab){
      if(activeTab===tab)return;
      commitPending();
      activeTab=tab;
      const editing=tab==='edit';
      inputTab.setAttribute('aria-selected',String(!editing));inputTab.tabIndex=editing?-1:0;
      editTab.setAttribute('aria-selected',String(editing));editTab.tabIndex=editing?0:-1;
      panel.setAttribute('aria-labelledby',editing?editTab.id:inputTab.id);
      controls.hidden=!editing;tableGrip.hidden=!editing;extending=false;matrix.classList.toggle('editing',editing);
      if(!editing)setTracing(false);
      rebuild();
    }
    function setZoom(value){
      const next=Math.max(50,Math.min(200,value));
      const left=scroller.scrollLeft*next/zoom,top=scroller.scrollTop*next/zoom;
      zoom=next;
      scroller.style.setProperty('--table-zoom',String(zoom/100));
      layoutDimensions();
      scroller.scrollLeft=left;scroller.scrollTop=top;
      zoomOut.disabled=zoom===50;zoomIn.disabled=zoom===200;
      zoomReset.textContent=zoom+'%';
      zoomReset.setAttribute('aria-label',zoom+'%表示。100%に戻す');
      if(dialog.open)borderView.layout();
    }
    const currentStyle=()=>T.cellStyle(draft,area.top,area.left);
    const trackRange=()=>axisSelection==='row'?[area.top,area.bottom]:[area.left,area.right];
    function bindDimension(field,apply){
      field.oninput=()=>{pendingDimension={field,apply};};
      field.onchange=commitDimension;
      field.onkeydown=event=>{
        if(event.key!=='Enter'||event.isComposing)return;
        event.preventDefault();commitDimension();
      };
    }
    function commitDimension(){
      if(!pendingDimension)return;
      const {field,apply}=pendingDimension,value=Number(field.value);
      pendingDimension=null;
      if(!Number.isFinite(value)||value<=0){paintDimensions();return;}
      apply(value/mmPerUnit);refreshGeometry();
    }
    function commitPending(){commitSize();commitDimension();}
    function paintDimensions(){
      const show=(field,value)=>{if(pendingDimension?.field!==field)field.value=value==null?'':String(millimeters(value));};
      show(tableWidth,draft.w);show(tableHeight,draft.h);
      const [first,last]=trackRange();
      trackLabel.hidden=!axisSelection;
      equalize.disabled=!axisSelection||first===last;
      if(!axisSelection)return;
      const row=axisSelection==='row',sizes=T.axisSizes(draft,axisSelection),value=sizes[first];
      const mixed=sizes.slice(first,last+1).some(size=>Math.abs(size-value)>1e-7);
      trackName.textContent=row?'行の高さ（mm）':'列の幅（mm）';
      trackSize.setAttribute('aria-label',trackName.textContent);
      trackSize.placeholder=mixed?'複数':'';
      trackSize.disabled=fixedSize&&last-first+1===sizes.length;
      trackSize.title=trackSize.disabled?'全体固定中は一部の行・列を選んで寸法を変えられます':'';
      show(trackSize,mixed?null:value);
    }
    function layoutDimensions(view=draft){
      const pixels=(axis,units)=>Math.max(6,units*previewScale[axis]*zoom/100);
      let dataWidth=0;
      T.axisSizes(view,'column').forEach((units,i)=>{
        const w=pixels('column',units);
        headers.column[i].th.style.width=w+'px';dataWidth+=w;
      });
      T.axisSizes(view,'row').forEach((units,i)=>{
        matrix.style.setProperty('--table-row-'+i,pixels('row',units)+'px');
      });
      matrix.style.setProperty('--table-data-width',dataWidth+'px');
    }
    function refreshGeometry(view=draft){
      layoutDimensions(view);paintCapacity(view);
      if(view===draft)paintDimensions();
      if(dialog.open)borderView.layout();
    }
    function resizeHandle(name,className,axis,index){
      const grip=element('button','',className);
      grip.type='button';grip.tabIndex=-1;grip.title=name;grip.setAttribute('aria-label',name);
      grip.onpointerdown=event=>{
        if(resize||event.button>0||event.isPrimary===false)return;
        event.preventDefault();event.stopPropagation?.();
        if(axis)pickAxis(axis,index,false);else pickAll();
        const base={w:draft.w,h:draft.h,rows:draft.rows,columns:draft.columns,
          rowSizes:draft.rowSizes,columnSizes:draft.columnSizes};
        const length=axis?T.axisSizes(base,axis)[index]:0;
        resize={id:event.pointerId,axis,index,base,length,x:event.clientX,y:event.clientY,fixed:fixedSize,
          scaleX:previewScale.column*zoom/100,scaleY:previewScale.row*zoom/100};
        grip.setPointerCapture(event.pointerId);
      };
      grip.onpointermove=event=>{
        if(resize?.id!==event.pointerId)return;
        resize.point={x:event.clientX,y:event.clientY};
        if(!resizeFrame)resizeFrame=requestAnimationFrame(()=>{
          resizeFrame=0;
          if(resize)refreshGeometry(resized(resize,resize.point));
        });
      };
      grip.onpointerup=event=>{
        if(resize?.id!==event.pointerId)return;
        if(resizeFrame)cancelAnimationFrame(resizeFrame);
        resizeFrame=0;
        const dx=event.clientX-resize.x,dy=event.clientY-resize.y;
        const distance=resize.axis==='row'?Math.abs(dy):resize.axis==='column'?Math.abs(dx):Math.hypot(dx,dy);
        if(distance>=1){
          const {w,h,rowSizes,columnSizes}=resized(resize,{x:event.clientX,y:event.clientY});
          Object.assign(draft,{w,h,rowSizes,columnSizes});
        }
        resize=null;refreshGeometry();
      };
      grip.onpointercancel=grip.onlostpointercapture=event=>{
        if(resize?.id!==event.pointerId)return;
        if(resizeFrame)cancelAnimationFrame(resizeFrame);
        resizeFrame=0;resize=null;refreshGeometry();
      };
      return grip;
    }
    function resized(gesture,point){
      const {axis,index,base,length,scaleX,scaleY,fixed}=gesture;
      const dx=(point.x-gesture.x)/scaleX,dy=(point.y-gesture.y)/scaleY,view={...base};
      if(axis)T.resizeTracks(view,axis,index,index,length+(axis==='row'?dy:dx),fixed);
      else T.resizeTable(view,base.w+dx,base.h+dy);
      return view;
    }
    function commitSize(){
      if(!sizeDirty)return;
      sizeDirty=false;
      const pt=Number(size.value),current=currentStyle().size;
      if(!size.value||!Number.isFinite(pt)||pt<minPoints||pt>maxPoints){
        size.value=String(toPoints(current));return;
      }
      const units=pt===toPoints(current)?current:
        Math.max(T.limits.minSize,Math.min(T.limits.maxSize,pt/pointsPerUnit));
      applyStyle({size:units});
    }
    function applyStyle(values){
      const height=draft.h;
      T.applyStyle(draft,area,values,fixedSize);
      if(height!==draft.h)layoutDimensions();
      paintCells(area);paintSelection();
      borderView.layout();
    }
    function paintCapacity(view=draft){
      const editing=activeTab==='edit';
      capacity.hidden=pointSize.hidden=!editing;
      if(!editing){sample.style.display='none';return;}
      const {box,cell}=rendered[0];
      const {xs,ys}=T.gridOffsets(view);
      const w=xs[box.right+1],h=ys[box.bottom+1];
      const {size,padding,width}=T.cellTextBox(T.cellStyle(draft,0,0).size,w,h);
      const count=Math.min(T.limits.cellLength,Math.floor(width/size));
      capacity.textContent='全角約'+count+'字';pointSize.textContent='約'+(size*pointsPerUnit).toFixed(1)+' pt';
      sample.style.display=count?'':'none';
      cell.classList.toggle('empty',!draft.cells[0]);
      if(!count)return;
      sample.setAttribute('viewBox','0 0 '+w+' '+size);
      marks.setAttribute('x',String(padding));marks.setAttribute('y',String(size*.84));marks.setAttribute('font-size',String(size));
      marks.setAttribute('textLength',String(count*size));marks.textContent='○'.repeat(count);
    }
    function paintCells(region){
      for(const {box,cell,field,frame} of rendered){
        if(region&&!T.intersects(box,region))continue;
        const s=T.cellStyle(draft,box.top,box.left);
        cell.style.background=s.fill||'#fff';
        frame.style.justifyContent={top:'flex-start',middle:'center',bottom:'flex-end'}[s.verticalAlign];
        field.style.setProperty('--cell-size',Math.max(10,s.size)+'px');
        Object.assign(field.style,{textAlign:s.align,color:s.color,
          fontWeight:s.bold?'bold':'normal',fontStyle:s.italic?'italic':'normal',textDecoration:s.underline?'underline':'none'});
      }
      paintCapacity();
    }
    function paintSelection(){
      const style=currentStyle();
      if(!sizeDirty)size.value=String(toPoints(style.size));
      align.value=style.align;vertical.value=style.verticalAlign;textColor.value=style.color;fill.value=style.fill||'#ffffff';
      for(const [key,toggle] of Object.entries(flags))toggle.setAttribute('aria-pressed',String(style[key]));
      selectRange.setAttribute('aria-pressed',String(extending));
      const allRows=area.top===0&&area.bottom===draft.rows-1,allColumns=area.left===0&&area.right===draft.columns-1;
      const [first,last]=trackRange();
      const names=first===last?String(first+1):(first+1)+'–'+(last+1);
      rangeStatus.textContent=extending?'範囲の終点をタップ':axisSelection?
        names+(axisSelection==='row'?'行':'列')+'を選択':allRows&&allColumns?'表全体を選択':
          (area.top+1)+'–'+(area.bottom+1)+'行 · '+(area.left+1)+'–'+(area.right+1)+'列';
      corner?.setAttribute('aria-pressed',String(allRows&&allColumns));
      headers.row.forEach(({select},index)=>select?.setAttribute('aria-pressed',String(allColumns&&index>=area.top&&index<=area.bottom)));
      headers.column.forEach(({select},index)=>select?.setAttribute('aria-pressed',String(allRows&&index>=area.left&&index<=area.right)));
      paintDimensions();
      merge.disabled=area.top===area.bottom&&area.left===area.right;
      unmerge.disabled=!draft.merges.some(box=>T.intersects(box,area));
      addRow.disabled=draft.rows>=T.limits.rows;deleteRow.disabled=area.bottom-area.top+1>=draft.rows;
      addColumn.disabled=draft.columns>=T.limits.columns;deleteColumn.disabled=area.right-area.left+1>=draft.columns;
      for(const entry of rendered){
        const selected=T.intersects(entry.box,area);
        if(entry.selected===selected)continue;
        entry.selected=selected;
        entry.cell.classList.toggle('table-cell-selected',selected);
        entry.field.setAttribute('aria-selected',String(selected));
      }
    }
    function pickAll(){
      commitPending();setTracing(false);axisSelection=null;anchor={row:0,column:0};
      area=T.whole(draft);extending=false;paintSelection();
    }
    function pickAxis(axis,index,extend){
      commitPending();setTracing(false);
      if(!extend||axisSelection!==axis)axisAnchor=index;
      axisSelection=axis;extending=false;
      const first=Math.min(axisAnchor,index),last=Math.max(axisAnchor,index);
      area=T.whole(draft);
      if(axis==='row'){area.top=first;area.bottom=last;}
      else{area.left=first;area.right=last;}
      anchor={row:area.top,column:area.left};paintSelection();
    }
    function pick(row,column,extend=false){
      const point={row,column};
      axisSelection=null;
      if(!extend)anchor=point;
      area=T.expand(draft,T.range(anchor,point));extending=false;paintSelection();
    }
    function axisHeader(axis,index,editing){
      const row=axis==='row',captionText=row?String(index+1):columnLabel(index),name=captionText+(row?'行':'列');
      const th=element('th');th.scope=row?'row':'col';
      const caption=row?element('div','','table-row-caption'):th;
      let select;
      if(editing){
        select=button(captionText,event=>pickAxis(axis,index,event?.shiftKey||extending),'table-axis-select');
        select.setAttribute('aria-label',name+'全体を選択');select.title=name+'全体を選択';
        select.onpointerdown=event=>{if(event.button===0)event.preventDefault();};
        caption.append(select);
        th.append(resizeHandle(name+'の'+(row?'高さ':'幅')+'を変更','table-axis-grip '+(row?'row':'column'),axis,index));
      }else caption.append(element('span',String(index+1)));
      if(index===0)caption.append(row?pointSize:capacity);
      if(row){
        caption.style.height='var(--table-row-'+index+')';th.append(caption);
      }
      headers[axis].push({th,select});
      return th;
    }
    function rebuild(){
      heading.textContent='表編集（'+sizeLabel(draft.rows,draft.columns)+'）';
      const editing=activeTab==='edit';
      if(resizeFrame)cancelAnimationFrame(resizeFrame);
      resizeFrame=0;resize=null;headers={row:[],column:[]};corner=null;
      const header=element('tr'),cornerCell=element('th');
      if(editing){
        corner=button('◢',pickAll,'table-axis-select table-select-corner');
        corner.setAttribute('aria-label','表全体を選択');corner.title='表全体を選択';
        corner.onpointerdown=event=>{if(event.button===0)event.preventDefault();};
        cornerCell.append(corner);
      }
      header.append(cornerCell);
      for(let column=0;column<draft.columns;column++)header.append(axisHeader('column',column,editing));
      const head=element('thead');head.append(header);
      const body=element('tbody'),grid=T.regions(draft);
      rendered=[];
      for(let row=0;row<draft.rows;row++){
        const tr=element('tr');
        tr.style.height='var(--table-row-'+row+')';
        tr.append(axisHeader('row',row,editing));
        for(let column=0;column<draft.columns;column++){
          const key=T.index(draft,row,column),box=grid[key];
          if(box.top!==row||box.left!==column)continue;
          const cell=element('td'),frame=element('div','','table-cell-frame'),field=element('textarea');cell.dataset.row=String(row);cell.dataset.column=String(column);
          cell.rowSpan=box.bottom-box.top+1;cell.colSpan=box.right-box.left+1;
          const rows=Array.from({length:cell.rowSpan},(_,i)=>'var(--table-row-'+(row+i)+')');
          frame.style.height='calc('+rows.join(' + ')+')';
          field.setAttribute('aria-label',(row+1)+'行 '+(column+1)+'列');
          field.className='table-cell-input';field.rows=1;field.maxLength=T.limits.cellLength;field.value=draft.cells[key]||'';
          field.oninput=()=>{if(field.value)draft.cells[key]=field.value;else delete draft.cells[key];paintCapacity();};
          field.onfocus=()=>{if(!rangeDrag){commitPending();pick(row,column);}};
          frame.onpointerdown=event=>{if(event.shiftKey)event.preventDefault();};
          frame.onclick=event=>{if(tracing)return;if(ignoreCellClick){ignoreCellClick=false;return;}commitPending();pick(row,column,!!event.shiftKey);};
          field.onkeydown=event=>{if(event.isComposing)return;if(event.key==='Tab'){event.preventDefault();const offset=event.shiftKey?-1:1,index=Math.max(0,Math.min(draft.rows*draft.columns-1,key+offset));rendered.find(entry=>T.index(draft,entry.box.top,entry.box.left)===index)?.field.focus();}};

          frame.append(field);
          if(key===0){cell.className='table-capacity-cell';frame.append(sample);}
          cell.append(frame);tr.append(cell);rendered.push({box,cell,field,frame,selected:false});
        }
        body.append(tr);
      }
      matrix.replaceChildren(head,body);layoutDimensions();paintCells();paintSelection();
      if(dialog.open)borderView.layout();
    }
    let rangeDrag=null,ignoreCellClick=false,rangeFrame=0;
    matrix.style.touchAction='none';
    matrix.addEventListener('pointerdown',event=>{
      if(tracing||event.button>0||event.target.closest('th,.table-axis-grip'))return;const cell=event.target.closest('td');if(!cell)return;
      commitPending();pick(Number(cell.dataset.row),Number(cell.dataset.column),event.shiftKey);
      rangeDrag={id:event.pointerId,x:event.clientX,y:event.clientY,clientX:event.clientX,clientY:event.clientY,anchor:{...anchor},moved:false};
    });
    function extendRange(){
      const drag=rangeDrag;if(!drag?.moved)return;
      const rect=scroller.getBoundingClientRect(),edge=24;
      const dx=drag.clientX<rect.left+edge?-14:drag.clientX>rect.right-edge?14:0,dy=drag.clientY<rect.top+edge?-14:drag.clientY>rect.bottom-edge?14:0;
      scroller.scrollLeft+=dx;scroller.scrollTop+=dy;
      const x=Math.max(rect.left+2,Math.min(rect.right-2,drag.clientX)),y=Math.max(rect.top+2,Math.min(rect.bottom-2,drag.clientY));
      let cell=document.elementFromPoint(x,y)?.closest('td');
      if(!cell||!matrix.contains(cell)){
        let distance=Infinity;for(const entry of rendered){const r=entry.cell.getBoundingClientRect(),d=Math.max(r.left-x,0,x-r.right)**2+Math.max(r.top-y,0,y-r.bottom)**2;if(d<distance){distance=d;cell=entry.cell;}}
      }
      if(cell&&matrix.contains(cell)){const point={row:Number(cell.dataset.row),column:Number(cell.dataset.column)};if(Number.isInteger(point.row)&&Number.isInteger(point.column)){axisSelection=null;anchor=drag.anchor;area=T.expand(draft,T.range(anchor,point));paintSelection();}}
      if((dx||dy)&&!rangeFrame)rangeFrame=requestAnimationFrame(()=>{rangeFrame=0;extendRange();});
    }
    const moveRange=event=>{
      const drag=rangeDrag;if(drag?.id!==event.pointerId||tracing)return;drag.clientX=event.clientX;drag.clientY=event.clientY;
      if(!drag.moved&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<4)return;
      if(!drag.moved){drag.moved=true;matrix.setPointerCapture(event.pointerId);document.activeElement?.blur();}
      event.preventDefault();getSelection()?.removeAllRanges();extendRange();
    };
    const endRange=event=>{
      if(rangeDrag?.id!==event.pointerId)return;const moved=rangeDrag.moved;
      if(moved){rangeDrag.clientX=event.clientX;rangeDrag.clientY=event.clientY;extendRange();}
      rangeDrag=null;cancelAnimationFrame(rangeFrame);rangeFrame=0;
      if(matrix.hasPointerCapture(event.pointerId))matrix.releasePointerCapture(event.pointerId);
      if(moved){ignoreCellClick=true;event.preventDefault();}
    };
    document.addEventListener('pointermove',moveRange,{capture:true,passive:false});
    document.addEventListener('pointerup',endRange,true);document.addEventListener('pointercancel',endRange,true);
    dialog.addEventListener('close',()=>{rangeDrag=null;cancelAnimationFrame(rangeFrame);document.removeEventListener('pointermove',moveRange,true);document.removeEventListener('pointerup',endRange,true);document.removeEventListener('pointercancel',endRange,true);},{once:true});
    function change(axis,at,delta){
      if(!T.changeAxis(draft,axis,at,delta))return;
      const row=Math.min(draft.rows-1,axis==='row'?at:area.top);
      const column=Math.min(draft.columns-1,axis==='column'?at:area.left);
      axisSelection=null;anchor={row,column};area=T.expand(draft,T.range(anchor,anchor));extending=false;rebuild();
    }
    form.onsubmit=event=>{
      event.preventDefault();
      commitPending();
      if(save(draft)){dialog.close();return;}
      message.hidden=false;message.textContent='表が更新されました。表編集を開き直してください';
    };
    dialog.addEventListener('cancel',event=>{if(tracing){event.preventDefault();setTracing(false);}});
    setCategory(0);setEditorTab('edit');setZoom(100);showDialog(dialog,rendered[0].field);borderView.layout();
    if(typeof ResizeObserver==='function'){
      const observer=new ResizeObserver(borderView.layout);
      observer.observe(matrix);
      dialog.addEventListener('close',()=>observer.disconnect(),{once:true});
    }
  }

  return {menu,place,edit};
})();
