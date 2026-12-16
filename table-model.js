/* Editable data for a table object. Dimensions and coordinates use paper units. */
window.TTTableModel=(()=>{
  'use strict';
  const limits=Object.freeze({rows:100,columns:20,cellLength:160,minSize:8,maxSize:72,minExtent:20,maxExtent:10000});
  const axes={row:{count:'rows',extent:'h',weights:'rowSizes'},column:{count:'columns',extent:'w',weights:'columnSizes'}};
  const defaultStyle=Object.freeze({size:22,color:'#263a51',align:'left',bold:false,italic:false,underline:false,fill:''});
  const defaultBorder=Object.freeze({width:1.6,line:'solid'});
  const borderColor='#3c586e';
  const alignments=['left','center','right'];
  const verticalAlignments=['top','middle','bottom'];
  const lineTypes=['solid','dashed','dotted','double','none'];
  const hex=value=>typeof value==='string'&&/^#[\da-f]{6}$/i.test(value);
  const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const sum=values=>values.reduce((total,value)=>total+value,0);
  const validSize=(rows,columns)=>integer(rows,1,limits.rows)&&integer(columns,1,limits.columns);
  const index=(table,row,column)=>row*table.columns+column;
  const rowHeight=size=>Math.ceil(size*1.25+8);
  const borderKey=(direction,row,column)=>direction+row+':'+column;
  const range=(a,b)=>({top:Math.min(a.row,b.row),bottom:Math.max(a.row,b.row),left:Math.min(a.column,b.column),right:Math.max(a.column,b.column)});
  const whole=table=>({top:0,bottom:table.rows-1,left:0,right:table.columns-1});
  const intersects=(a,b)=>a.top<=b.bottom&&b.top<=a.bottom&&a.left<=b.right&&b.left<=a.right;
  const union=(a,b)=>({top:Math.min(a.top,b.top),bottom:Math.max(a.bottom,b.bottom),left:Math.min(a.left,b.left),right:Math.max(a.right,b.right)});
  function isWhole(table,area){
    return area.top===0&&area.left===0&&area.bottom===table.rows-1&&area.right===table.columns-1;
  }
  function normalizeTracks(values,count){
    if(!Array.isArray(values)||values.length!==count||values.some(value=>!Number.isFinite(value)||value<=0||value>limits.maxExtent))return;
    if(values.every(value=>Math.abs(value-values[0])<1e-7))return;
    return values.slice();
  }
  function axisSizes(table,axis){
    const {count,extent,weights}=axes[axis];
    const span=table[extent],values=table[weights]||Array(table[count]).fill(1),total=sum(values);
    return values.map(value=>span*(value/total));
  }
  function gridOffsets(table){
    const offsets=axis=>{
      const points=[0];
      for(const size of axisSizes(table,axis))points.push(points.at(-1)+size);
      points[points.length-1]=table[axes[axis].extent];
      return points;
    };
    return {xs:offsets('column'),ys:offsets('row')};
  }
  function setAxisSizes(table,axis,sizes,span){
    const {extent,weights}=axes[axis];
    table[extent]=span;
    table[weights]=normalizeTracks(sizes,sizes.length);
  }
  function resizeTable(table,width,height){
    table.w=clamp(width,limits.minExtent,limits.maxExtent);
    table.h=clamp(height,limits.minExtent,limits.maxExtent);
  }
  function resizeTracks(table,axis,first,last,size,fixed){
    const {count,extent}=axes[axis],length=table[count],span=table[extent];
    if(!integer(first,0,length-1)||!integer(last,first,length-1)||!Number.isFinite(size))return false;
    const selected=last-first+1,others=length-selected;
    if(fixed&&!others)return false;
    const sizes=axisSizes(table,axis),selectedTotal=sum(sizes.slice(first,last+1)),otherTotal=span-selectedTotal;
    const minimum=Math.min(1,span/length/2);
    const maxSize=fixed?(span-others*minimum)/selected:(limits.maxExtent-otherTotal)/selected;
    if(maxSize<=0)return false;
    const minSize=fixed?minimum:Math.min(maxSize,Math.max(minimum,(limits.minExtent-otherTotal)/selected));
    const each=clamp(size,minSize,maxSize);
    const nextSpan=fixed?span:otherTotal+each*selected;
    const remainder=Math.max(0,span-each*selected-others*minimum);
    const free=fixed?sum([...sizes.slice(0,first),...sizes.slice(last+1)].map(value=>Math.max(0,value-minimum))):0;
    const next=sizes.map((value,index)=>{
      if(index>=first&&index<=last)return each;
      if(!fixed)return value;
      const share=free?Math.max(0,value-minimum)/free:1/others;
      return minimum+remainder*share;
    });
    setAxisSizes(table,axis,next,nextSpan);
    return true;
  }
  function equalizeTracks(table,axis,first,last){
    const {count,extent}=axes[axis];
    if(!integer(first,0,table[count]-1)||!integer(last,first+1,table[count]-1))return false;
    const sizes=axisSizes(table,axis),average=sum(sizes.slice(first,last+1))/(last-first+1);
    sizes.fill(average,first,last+1);
    setAxisSizes(table,axis,sizes,table[extent]);
    return true;
  }
  function style(value){
    const output={};
    if(Number.isFinite(value?.size)&&value.size>=limits.minSize&&value.size<=limits.maxSize)output.size=value.size;
    if(hex(value?.color))output.color=value.color;
    if(alignments.includes(value?.align))output.align=value.align;
    if(verticalAlignments.includes(value?.verticalAlign))output.verticalAlign=value.verticalAlign;
    if(hex(value?.fill)||value?.fill==='')output.fill=value.fill;
    for(const key of ['bold','italic','underline'])if(typeof value?.[key]==='boolean')output[key]=value[key];
    return output;
  }
  function border(value){
    const result={
      width:typeof value?.width==='number'&&Number.isFinite(value.width)?Math.min(12,Math.max(.5,value.width)):defaultBorder.width,
      line:lineTypes.includes(value?.line)?value.line:defaultBorder.line,
    };
    // Preserve the serialized shape of existing, default-colored borders.
    if(hex(value?.color)&&value.color.toLowerCase()!==borderColor)result.color=value.color.toLowerCase();
    return result;
  }
  function indexed(value,limit,normalize){
    const output={};
    for(const [key,entry] of Object.entries(value||{})){
      const cell=Number(key);
      if(!integer(cell,0,limit-1)||String(cell)!==key)continue;
      const clean=normalize(entry);
      if(clean!==undefined)output[cell]=clean;
    }
    return output;
  }
  function normalize(value){
    if(!validSize(value?.rows,value?.columns))return null;
    const {rows,columns}=value,count=rows*columns;
    const cells=indexed(value.cells,count,text=>typeof text==='string'&&text.trim()?text.slice(0,limits.cellLength):undefined);
    const styles=indexed(value.styles,count,entry=>{
      const cleaned=style(entry);
      return Object.keys(cleaned).length?cleaned:undefined;
    });
    const merges=[], occupied=new Set();
    for(const box of Array.isArray(value.merges)?value.merges:[]){
      if(!integer(box?.top,0,rows-1)||!integer(box?.bottom,box.top,rows-1)||
          !integer(box?.left,0,columns-1)||!integer(box?.right,box.left,columns-1)||
          (box.top===box.bottom&&box.left===box.right))continue;
      const keys=[];
      for(let r=box.top;r<=box.bottom;r++)for(let c=box.left;c<=box.right;c++)keys.push(r*columns+c);
      if(keys.some(key=>occupied.has(key)))continue;
      keys.forEach(key=>occupied.add(key));
      merges.push({top:box.top,bottom:box.bottom,left:box.left,right:box.right});
    }
    const borders={};
    for(const [key,entry] of Object.entries(value.borders||{})){
      const match=key.match(/^([hv])(0|[1-9]\d*):(0|[1-9]\d*)$/);
      if(!match)continue;
      const horizontal=match[1]==='h',r=Number(match[2]),c=Number(match[3]);
      if(integer(r,0,horizontal?rows:rows-1)&&integer(c,0,horizontal?columns-1:columns))borders[key]=border(entry);
    }
    const tableStyle={...defaultStyle,...style(value.style)};
    if(tableStyle.verticalAlign==='middle')delete tableStyle.verticalAlign;
    return {rows,columns,cells,style:tableStyle,styles,merges,border:border(value.border),borders,
      rowSizes:normalizeTracks(value.rowSizes,rows),columnSizes:normalizeTracks(value.columnSizes,columns)};
  }
  function cellStyle(table,row,column){
    return {verticalAlign:'middle',...defaultStyle,...table.style,...table.styles?.[index(table,row,column)]};
  }
  function cellTextBox(fontSize,w,h){
    const size=Math.min(fontSize,h*.7),padding=Math.min(5,w*.1,h*.09);
    return {size,padding,width:w-padding*2};
  }
  function cellsFor(table,area){
    const keys=[];
    for(let r=area.top;r<=area.bottom;r++)for(let c=area.left;c<=area.right;c++)keys.push(index(table,r,c));
    return keys;
  }
  function regions(table){
    const grid=Array.from({length:table.rows*table.columns},(_,key)=>{
      const row=Math.floor(key/table.columns),column=key%table.columns;
      return {top:row,bottom:row,left:column,right:column};
    });
    for(const box of table.merges||[])for(const key of cellsFor(table,box))grid[key]=box;
    return grid;
  }
  function expand(table,area){
    let changed;
    do{
      changed=false;
      for(const box of table.merges||[]){
        if(!intersects(area,box))continue;
        const expanded=union(area,box);
        if(expanded.top!==area.top||expanded.bottom!==area.bottom||expanded.left!==area.left||expanded.right!==area.right){
          area=expanded;changed=true;
        }
      }
    }while(changed);
    return area;
  }
  function merge(table,area){
    area=expand(table,area);
    table.merges=table.merges.filter(box=>!intersects(box,area));
    if(area.top!==area.bottom||area.left!==area.right)table.merges.push({...area});
  }
  function unmerge(table,area){
    table.merges=table.merges.filter(box=>!intersects(box,area));
  }
  function applyStyle(table,area,values,keepHeight=false){
    const patch=style(values),keys=Object.keys(patch);
    if(isWhole(table,area)){
      Object.assign(table.style,patch);
      if(table.style.verticalAlign==='middle')delete table.style.verticalAlign;
      for(const [key,override] of Object.entries(table.styles)){
        for(const field of keys)delete override[field];
        if(!Object.keys(override).length)delete table.styles[key];
      }
    }else{
      const base={verticalAlign:'middle',...table.style};
      const affected=new Set(cellsFor(table,area));
      for(const box of table.merges)if(intersects(box,area))for(const key of cellsFor(table,box))affected.add(key);
      for(const key of affected){
        const override={...table.styles[key],...patch};
        for(const field of keys)if(override[field]===base[field])delete override[field];
        if(Object.keys(override).length)table.styles[key]=override;else delete table.styles[key];
      }
    }
    if(patch.size&&!keepHeight&&!table.rowSizes)table.h=Math.max(table.h,rowHeight(patch.size)*table.rows);
  }
  function edgeKeys(area,scope){
    const {top,bottom,left,right}=area,keys=[];
    const horizontal=(r)=>{for(let c=left;c<=right;c++)keys.push(borderKey('h',r,c));};
    const vertical=(c)=>{for(let r=top;r<=bottom;r++)keys.push(borderKey('v',r,c));};
    if(['all','outside','top'].includes(scope))horizontal(top);
    if(['all','outside','bottom'].includes(scope))horizontal(bottom+1);
    if(['all','outside','left'].includes(scope))vertical(left);
    if(['all','outside','right'].includes(scope))vertical(right+1);
    if(['all','horizontal'].includes(scope))for(let r=top+1;r<=bottom;r++)horizontal(r);
    if(['all','vertical'].includes(scope))for(let c=left+1;c<=right;c++)vertical(c);
    return keys;
  }
  function applyBorder(table,area,scope,value){
    if(isWhole(table,area)&&scope==='all'){table.border=border(value);table.borders={};return;}
    applyBorderKeys(table,edgeKeys(area,scope),value);
  }
  function applyBorderKeys(table,keys,value){
    const next=border(value),base=table.border;
    for(const key of keys){
      if(next.width===base.width&&next.line===base.line&&next.color===base.color)delete table.borders[key];
      else table.borders[key]=next;
    }
  }
  function borderAt(table,direction,row,column){
    return table.borders?.[borderKey(direction,row,column)]||table.border||defaultBorder;
  }
  function* borderEdges(table,grid=regions(table)){
    const {rows,columns}=table;
    for(let row=0;row<=rows;row++)for(let column=0;column<columns;column++){
      const key=index(table,row,column);
      if(row>0&&row<rows&&grid[key]===grid[key-columns])continue;
      yield {direction:'h',row,column,key:borderKey('h',row,column)};
    }
    for(let row=0;row<rows;row++)for(let column=0;column<=columns;column++){
      const key=index(table,row,column);
      if(column>0&&column<columns&&grid[key]===grid[key-1])continue;
      yield {direction:'v',row,column,key:borderKey('v',row,column)};
    }
  }
  function borderStroke({width,line},scale=1){
    const w=width*scale;
    return {width:line==='double'?w/3:w,
      dash:line==='dashed'?[w*4,w*2]:line==='dotted'?[w,w*2]:[],
      offsets:line==='double'?[-w/3,w/3]:[0]};
  }
  function changeAxis(table,axis,at,delta){
    const rows=table.rows,columns=table.columns,byRow=axis==='row',length=byRow?rows:columns;
    const removed=Math.max(0,-delta),added=Math.max(0,delta),end=at+removed;
    const nextRows=byRow?rows+delta:rows,nextColumns=byRow?columns:columns+delta;
    if(!validSize(nextRows,nextColumns)||!integer(at,0,length)||end>length||!Number.isInteger(delta)||delta===0)return false;
    const sizes=axisSizes(table,axis),neighbor=sizes[Math.max(0,at-1)];
    sizes.splice(at,removed,...Array(added).fill(neighbor));
    const move=position=>position<at?position:position<end?-1:position+delta;
    const boundary=position=>{
      if(position===0)return 0;
      if(position===length)return length+delta;
      if(!removed)return position<at?position:position+added;
      if(position===at||position===end)return at;
      if(position>at&&position<end)return -1;
      return move(position);
    };
    for(const field of ['cells','styles']){
      const mapped={};
      for(const [key,value] of Object.entries(table[field])){
        let row=Math.floor(Number(key)/columns),column=Number(key)%columns;
        if(byRow)row=move(row);else column=move(column);
        if(row>=0&&column>=0)mapped[row*nextColumns+column]=value;
      }
      table[field]=mapped;
    }
    table.merges=table.merges.flatMap(box=>{
      const low=byRow?'top':'left',high=byRow?'bottom':'right',positions=[];
      for(let p=box[low];p<=box[high];p++){const target=move(p);if(target>=0)positions.push(target);}
      if(!positions.length)return [];
      const mapped={...box,[low]:positions[0],[high]:positions.at(-1)};
      return mapped.top===mapped.bottom&&mapped.left===mapped.right?[]:[mapped];
    });
    const borders={};
    for(const [key,value] of Object.entries(table.borders)){
      const direction=key[0];
      let [r,c]=key.slice(1).split(':').map(Number);
      if(byRow)r=direction==='h'?boundary(r):move(r);
      else c=direction==='v'?boundary(c):move(c);
      if(r>=0&&c>=0)borders[borderKey(direction,r,c)]??=value;
    }
    table.borders=borders;
    const extent=byRow?clamp(sum(sizes),limits.minExtent,limits.maxExtent):table.w;
    setAxisSizes(table,axis,sizes,extent);
    table.rows=nextRows;table.columns=nextColumns;
    return true;
  }

  return {limits,defaultStyle,defaultBorder,borderColor,validSize,index,rowHeight,range,whole,intersects,normalize,cellStyle,cellTextBox,regions,
    expand,merge,unmerge,applyStyle,applyBorder,applyBorderKeys,borderAt,borderEdges,borderStroke,changeAxis,
    axisSizes,gridOffsets,resizeTable,resizeTracks,equalizeTracks};
})();
