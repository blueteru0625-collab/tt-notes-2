/* Local-only canvas geometry and PDF export. No network requests. */
window.SumiCanvas=(()=>{
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function settings(s={}){s=s||{};return {continuous:s.mode==='infinite'&&s.infiniteAxis==='vertical'&&s.continuous===true,textDefaults:s.textDefaults?richStyle(s.textDefaults):null,infiniteAxis:['vertical','horizontal'].includes(s.infiniteAxis)?s.infiniteAxis:null,paperWidthMm:Number(s.paperWidthMm)>0&&Number(s.paperWidthMm)<2000?Number(s.paperWidthMm):null,paperHeightMm:Number(s.paperHeightMm)>0&&Number(s.paperHeightMm)<2000?Number(s.paperHeightMm):null,aspect:Number(s.aspect)>=.1&&Number(s.aspect)<=10?Number(s.aspect):null,mode:s.mode==='infinite'?'infinite':'page',orientation:s.orientation==='landscape'?'landscape':'portrait',writing:s.writing==='vertical'?'vertical':'horizontal',lines:['horizontal','vertical','grid','none'].includes(s.lines)?s.lines:'horizontal',pitch:Number(s.pitch)>=3&&Number(s.pitch)<=30?Number(s.pitch):8.4,x:clamp(Number(s.x)||0,-1e7,1e7),y:clamp(Number(s.y)||0,-1e7,1e7),zoom:clamp(Number(s.zoom)||1,.25,4)};}
  function geometry(s){s=settings(s);if(s.mode==='page'&&s.paperWidthMm&&s.paperHeightMm)s.aspect=s.paperWidthMm/s.paperHeightMm;const small=s.mode==='page'&&((Math.min(s.paperWidthMm,s.paperHeightMm)===105&&Math.max(s.paperWidthMm,s.paperHeightMm)===148.5)||(Math.min(s.paperWidthMm,s.paperHeightMm)===148&&Math.max(s.paperWidthMm,s.paperHeightMm)===210)),w=small?s.paperWidthMm/210*1000:s.orientation==='landscape'?1400:1000;return {w,h:s.aspect?w/s.aspect:s.orientation==='landscape'?1000:1400,x:s.mode==='infinite'&&s.infiniteAxis!=='vertical'?s.x:0,y:s.mode==='infinite'&&s.infiniteAxis!=='horizontal'?s.y:0,zoom:s.mode==='infinite'?s.zoom:1};}
  // Only complete ruled bands accept body input on paged paper.
  function writingArea(page){const s=settings(page?.canvas),g=s.continuous?pageGeometry(page):geometry(s),pitch=s.pitch/210*1000,bottom=s.mode==='page'?Math.min(g.h,Math.floor((g.h+.02)/pitch)*pitch):g.y+g.h/g.zoom;return {top:s.mode==='page'?0:g.y,bottom,height:bottom-(s.mode==='page'?0:g.y),pitch,count:Math.max(1,Math.floor((g.h/g.zoom+.02)/pitch))};}
  const label=s=>(s.mode==='infinite'?(s.infiniteAxis==='vertical'?'縦長無限':s.infiniteAxis==='horizontal'?'横長無限':'無限キャンバス'):'ページ')+' · '+(s.orientation==='landscape'?'横長':'縦長')+' · '+(s.writing==='vertical'?'縦書き':'横書き')+' · '+({horizontal:'横罫線',vertical:'縦罫線',grid:'方眼',none:'無地'}[s.lines])+(s.lines==='none'?'':' '+s.pitch+' mm')+(s.aspect?' · 資料比率 '+s.aspect.toFixed(2)+':1':'');
  function texts(items){return Array.isArray(items)?items.filter(t=>t&&typeof t.id==='string').slice(0,1000).map(t=>({id:t.id,...(t.id===bodyId&&typeof t.flowId==='string'?{flowId:t.flowId.slice(0,120),pageBreakBefore:t.pageBreakBefore==='soft'?'soft':'hard',...(t.flowTail?{flowTail:true}:{})}:{}),...(isLayerText(t)?{...layerFields(t),...(t.callout===true?{callout:true}:{})}:{}),...textTransform(t),writingMode:t.writingMode==='vertical-rl'?'vertical-rl':'horizontal-tb',height:Number(t.height)>0?clamp(Number(t.height),30,10000):0,fontFamily:fontFamily(t.fontFamily),text:String(t.text||'').slice(0,500000),x:clamp(Number(t.x)||0,-1e7,1e7),y:clamp(Number(t.y)||0,-1e7,1e7),width:clamp(Number(t.width)||400,1,1400),size:clamp(Number(t.size)||26,.1,72),bodyFontSize:Number(t.bodyFontSize)>=12&&Number(t.bodyFontSize)<=72?Number(t.bodyFontSize):0,lineHeight:Number(t.lineHeight)>0?clamp(Number(t.lineHeight),1,300):0,bold:!!t.bold,italic:!!t.italic,underline:!!t.underline,runs:richRuns(t.runs,String(t.text||'').length),color:/^#[0-9a-f]{6}$/i.test(t.color)?t.color:'#263a51'})):[];}
  // A reserved text ID keeps body text compatible with existing backups and search.
  const bodyId='tt-notes-body';
  function textTransform(t){
    if(t.id===bodyId)return {};
    const rotation=Number(t.rotation),scale=Number(t.scale),out={};
    if(Number.isFinite(rotation)&&rotation)out.rotation=rotation%(Math.PI*2);
    if(Number.isFinite(scale)&&scale>0&&scale!==1)out.scale=clamp(scale,.1,10);
    return out;
  }
  const layerKinds=['objects','texts','strokes'];
  const isLayerText=t=>t.id!==bodyId&&t.id!=='tt-todo-extent'&&!t.id.startsWith('tt-bullet-');
  const validLayer=item=>Number.isSafeInteger(item.layer)&&item.layer>=0;
  const layerFields=item=>validLayer(item)?{layer:item.layer}:{};
  const compareLayers=(a,b)=>(a.layer??Infinity)-(b.layer??Infinity);
  const hasLayers=page=>!!page&&layerKinds.some(kind=>page[kind]?.some(validLayer));
  function layerEntries(page,useSavedOrder=true){
    const entries=[];
    for(const kind of layerKinds)for(const item of page[kind]||[]){
      if(kind==='texts'&&!isLayerText(item)||kind==='strokes'&&!item.points.length)continue;
      entries.push({kind,item,key:kind+':'+item.id});
    }
    if(useSavedOrder&&hasLayers(page))entries.sort((a,b)=>compareLayers(a.item,b.item));
    return entries;
  }
  function setLayerOrder(page,entries){
    const natural=layerEntries(page,false);
    const layers=new Map(entries.map(({key},index)=>[key,index]));
    const useDefaults=natural.every(({key},index)=>layers.get(key)===index);
    for(const kind of layerKinds)if(page[kind])page[kind]=page[kind].map(item=>{
      const layer=useDefaults?undefined:layers.get(kind+':'+item.id);
      if(layer===item.layer)return item;
      const {layer:previous,...content}=item;
      return layer===undefined?content:{...content,layer};
    });
  }
  function drawLayerEntries(ctx,entries,drawStroke,images,skip,query){
    for(const {kind,item} of entries){
      if(kind==='objects')window.SumiMedia?.drawObject?.(ctx,item,images?.get?.(item.asset?.id));
      else if(kind==='texts')drawTexts(ctx,{texts:[item]},skip,query);
      else drawStroke(ctx,item);
    }
  }
  function bodyText(p){return p.texts?.find(t=>t.id===bodyId);}
  function setPageTextSize(page,size){size=clamp(Number(size)||26,12,72);for(const t of page.texts||[]){if(t.id==='tt-todo-extent')continue;t.size=size;t.runs=richRuns(t.runs,t.text?.length||0).map(r=>({...r,size}));if(t.id===bodyId)t.bodyFontSize=size;else t.lineHeight=size*1.5;}page.canvas={...settings(page.canvas),pitch:size*1.5*210/1000};layoutBody(page);return size;}
  function layoutBody(p){const t=bodyText(p);if(!t)return;const s=settings(p.canvas),g=geometry(s),pitch=s.pitch/210*1000;t.x=40;t.y=0;t.width=g.w-80;t.size=t.bodyFontSize||pitch/1.5;const largest=Math.max(t.size,...richRuns(t.runs,t.text.length).map(r=>r.size));if(largest*1.5>pitch+.001){t.bodyFontSize=t.size;p.canvas={...s,pitch:largest*1.5*210/1000};}t.lineHeight=Math.max(pitch,largest*1.5);}
  const bodyHeights=new WeakMap();let bodyMeasureContext;
  function measuredBodyHeight(t){
    const cached=bodyHeights.get(t);if(cached&&cached.text===t.text&&cached.runs===t.runs&&cached.width===t.width&&cached.size===t.size&&cached.lineHeight===t.lineHeight)return cached.height;
    if(!bodyMeasureContext&&typeof document!=='undefined')bodyMeasureContext=document.createElement('canvas').getContext('2d');
    if(!bodyMeasureContext)return textHeight(t);const rows=richLayout(bodyMeasureContext,t),last=rows.at(-1),height=last?last.y+last.height:lineHeight(t);
    bodyHeights.set(t,{text:t.text,runs:t.runs,width:t.width,size:t.size,lineHeight:t.lineHeight,height});return height;
  }
  function pageGeometry(p){
    const g=geometry(p?.canvas),settingsValue=settings(p?.canvas);
    if(p&&settingsValue.continuous){const pitch=settingsValue.pitch/210*1000,t=bodyText(p),other=bounds({...p,texts:(p.texts||[]).filter(text=>text.id!==bodyId)}),bottom=Math.max(t?t.y+measuredBodyHeight(t):0,other.bottom||0);g.x=g.y=0;g.zoom=1;// Reserve a half sheet immediately and extend in bands, never per point.
      const band=Math.max(pitch*8,Math.ceil(g.h/2/pitch)*pitch);
      g.h=band*Math.max(3,Math.ceil((bottom+pitch*4)/band));return g;}
    if(p&&g.zoom===1&&settings(p.canvas).mode==='page'){
      const t=bodyText(p),extent=p.texts?.find(t=>t.id==='tt-todo-extent');
      const textBottom=t?t.y+measuredBodyHeight(t):0;let bottom=Math.max(t?.flowId?Math.min(g.h,textBottom):textBottom,extent?extent.y:0);
      for(const o of p.objects||[])if(o.kind==='table')bottom=Math.max(bottom,o.y+o.h+12);
      g.h=Math.max(g.h,Math.ceil((bottom-.02)/g.h)*g.h);
    }
    return g;
  }
  function objects(items){
    if(!Array.isArray(items))return [];
    const result=[];
    for(const o of items){
      if(!o||typeof o.id!=='string')continue;
      const table=o.kind==='table'?window.TTTableModel?.normalize(o):null;
      if(o.kind==='table'?!table:typeof o.asset?.id!=='string')continue;
      const placement={id:o.id,x:clamp(Number(o.x)||0,-1e7,1e7),y:clamp(Number(o.y)||0,-1e7,1e7),
        w:clamp(Number(o.w)||400,20,10000),h:clamp(Number(o.h)||400,20,10000),
        rotation:Number.isFinite(o.rotation)?o.rotation%(Math.PI*2):0,...layerFields(o)};
      // Keep the existing image representation, including its serialized field order.
      result.push(table?{...placement,kind:'table',...table}:{id:o.id,asset:o.asset,...placement,...(typeof o.sourceAsset?.id==='string'?{sourceAsset:o.sourceAsset}:{})});
      if(result.length>=60)break;
    }
    return result;
  }
  function drawTable(ctx,o){
    const T=window.TTTableModel,{xs,ys}=T.gridOffsets(o);
    const regions=T.regions(o);
    ctx.save();
    ctx.translate(o.x+o.w/2,o.y+o.h/2);ctx.rotate(o.rotation||0);ctx.translate(-o.w/2,-o.h/2);
    for(const box of new Set(regions)){
      const s=T.cellStyle(o,box.top,box.left),key=T.index(o,box.top,box.left);
      const x=xs[box.left],y=ys[box.top],w=xs[box.right+1]-x,h=ys[box.bottom+1]-y;
      if(s.fill){ctx.fillStyle=s.fill;ctx.fillRect(x,y,w,h);}
      const text=o.cells?.[key];if(!text)continue;
      const {size,padding,width}=T.cellTextBox(s.size,w,h),lineHeight=size*1.15;
      const lines=textLines(ctx,{...s,text,size,width}),shown=lines.slice(0,Math.max(1,Math.floor((h-padding*2)/lineHeight)));
      if(lines.length>shown.length){
        const last=Array.from(shown.at(-1));
        while(last.length&&ctx.measureText(last.join('')+'…').width>width)last.pop();
        shown[shown.length-1]=last.join('')+'…';
      }
      const left=s.align==='center'?x+w/2:s.align==='right'?x+w-padding:x+padding;
      const spare=h-shown.length*lineHeight;
      const top=s.verticalAlign==='top'?padding:s.verticalAlign==='bottom'?spare-padding:spare/2;
      ctx.fillStyle=s.color;ctx.textAlign=s.align;ctx.textBaseline='middle';
      for(const [line,value] of shown.entries()){
        const center=y+top+(line+.5)*lineHeight;
        ctx.fillText(value,left,center,width);
        if(s.underline){
          const length=Math.min(width,ctx.measureText(value).width);
          const start=s.align==='center'?left-length/2:s.align==='right'?left-length:left;
          ctx.fillRect(start,center+size*.46,length,Math.max(.6,size*.06));
        }
      }
    }
    const groups=new Map();
    for(const {direction,row,column} of T.borderEdges(o,regions)){
      const s=T.borderAt(o,direction,row,column),color=s.color||T.borderColor;
      if(s.line==='none')continue;
      const key=s.width+':'+s.line+':'+color,x=xs[column],y=ys[row];
      if(!groups.has(key))groups.set(key,{...s,color,lines:[]});
      groups.get(key).lines.push({direction,x,y,right:direction==='h'?xs[column+1]:x,bottom:direction==='v'?ys[row+1]:y});
    }
    for(const style of groups.values()){
      const {width,dash,offsets}=T.borderStroke(style);
      ctx.strokeStyle=style.color;ctx.lineWidth=width;ctx.setLineDash(dash);
      ctx.beginPath();
      for(const edge of style.lines)for(const offset of offsets){
        const dx=edge.direction==='v'?offset:0,dy=edge.direction==='h'?offset:0;
        ctx.moveTo(edge.x+dx,edge.y+dy);ctx.lineTo(edge.right+dx,edge.bottom+dy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  const fontFamily=value=>['serif','monospace'].includes(value)?value:'sans-serif';
  const textFont=t=>(t.italic?'italic ':'')+(t.bold?'bold ':'')+t.size+'px '+fontFamily(t.fontFamily);
  const lineHeight=t=>t.lineHeight||t.size*1.5;
  function safeLink(value){
    if(typeof value!=='string'||value.length>4096||/[\u0000-\u0020\u007f]/.test(value.trim()))return '';let text=value.trim();if(/^www\./i.test(text))text='https://'+text;
    try{const url=new URL(text);return ['http:','https:'].includes(url.protocol)&&url.hostname&&!url.username&&!url.password?url.href:'';}catch{return '';}
  }
  function autoLinks(t){
    let result={...t,runs:richRuns(t.runs,t.text.length).map(r=>r.autoLink?Object.fromEntries(Object.entries(r).filter(([key])=>!['href','autoLink'].includes(key))):r)};const pattern=/(?:https?:\/\/|www\.)[^\s<>"'「」『』]+/gi;
    for(const match of t.text.matchAll(pattern)){const text=match[0].replace(/[.,;:!?。、，．）)\]】]+$/u,''),start=match.index,end=start+text.length,href=safeLink(text);if(!href||result.runs.some(r=>r.end>start&&r.start<end&&(r.linkOff||r.href)))continue;result.runs=formatRange(result,start,end,{href,autoLink:true});}return result;
  }
  function richStyle(s={}){return {...(safeLink(s.href)?{href:safeLink(s.href)}:{}),...(s.linkOff?{linkOff:true}:{}),...(s.autoLink&&safeLink(s.href)?{autoLink:true}:{}),fontFamily:fontFamily(s.fontFamily),size:clamp(Number(s.size)||26,12,72),color:/^#[0-9a-f]{6}$/i.test(s.color)?s.color:'#263a51',bold:!!s.bold,italic:!!s.italic,underline:!!s.underline,highlight:/^#[0-9a-f]{6}$/i.test(s.highlight)?s.highlight:''};}
  function richRuns(runs,length){let end=0;const out=[];for(const r of (Array.isArray(runs)?runs:[]).slice(0,10000).sort((a,b)=>a.start-b.start)){const start=Math.max(end,clamp(Math.floor(Number(r.start)||0),0,length)),stop=clamp(Math.floor(Number(r.end)||0),start,length);if(stop<=start)continue;end=stop;const style=richStyle(r),last=out.at(-1);if(last&&last.end===start&&Object.keys(style).every(k=>last[k]===style[k])&&['href','linkOff','autoLink'].every(k=>last[k]===style[k]))last.end=stop;else out.push({start,end:stop,...style});}return out;}

  function formatRange(t,start,end,patch){start=clamp(start,0,t.text.length);end=clamp(end,start,t.text.length);const old=richRuns(t.runs,t.text.length),points=new Set([0,t.text.length,start,end]);old.forEach(r=>{points.add(r.start);points.add(r.end);});const boundaries=[...points].sort((a,b)=>a-b),runs=[];for(let i=1;i<boundaries.length;i++){const a=boundaries[i-1],b=boundaries[i],base=old.find(r=>r.start<=a&&r.end>a)||richStyle(t);runs.push({...base,start:a,end:b,...(a>=start&&b<=end?patch:{})});}return richRuns(runs,t.text.length);}
  function richLayout(ctx,t){const runs=richRuns(t.runs,t.text.length),lines=[];let index=0,ri=0,x=0,y=0,items=[],height=lineHeight(t),indent=0,prefixEnd=0;const prefix=()=>{const m=/^[☐☑・■□▢◯○●◇◆→✓➤✧＋+][ \t]*/.exec(t.text.slice(index));prefixEnd=m?index+m[0].length:0;indent=0;};prefix();const flush=()=>{lines.push({y,height,items,end:index});y+=height;x=0;items=[];height=lineHeight(t);};for(const char of t.text){while(ri<runs.length&&runs[ri].end<=index)ri++;const run=runs[ri],style=run&&run.start<=index?run:richStyle(t);ctx.font=textFont(style);if(char==='\n'){flush();index+=char.length;prefix();continue;}const width=ctx.measureText(char).width;if(x&&x+width>t.width){flush();x=indent;}height=Math.max(height,style.size*1.5);items.push({text:char,x,width,start:index,end:index+char.length,style});x+=width;index+=char.length;if(prefixEnd&&index===prefixEnd)indent=x;}if(!(t.flowTail&&t.text.endsWith('\n')&&!items.length))flush();return lines;}
  // Padding needed to place a caret in the blank portion of a rich-text row.
  function richBlankInsertion(ctx,t,x,y){
    const rows=richLayout(ctx,t),last=rows.at(-1);x=clamp(x,0,t.width-1);y=Math.max(0,y);
    const hit=rows.find(row=>y>=row.y&&y<row.y+row.height);
    if(hit){const at=hit.items[0]?.start??hit.end,line=at? t.text.lastIndexOf('\n',at-1)+1:0,end=t.text.indexOf('\n',line);if(/^[☐☑・■□▢◯○●◇◆→✓➤✧＋+][ \t\u00a0\u3000]*$/.test(t.text.slice(line,end<0?t.text.length:end)))return null;}
    if(y>=last.y+last.height){ctx.font=textFont(t);return {offset:t.text.length,text:'\n'.repeat(Math.min(1000,1+Math.floor((y-last.y-last.height)/lineHeight(t))))+' '.repeat(Math.min(1000,Math.floor(x/Math.max(1,ctx.measureText(' ').width))))};}
    let start=0;
    for(const row of rows){const tail=row.items.at(-1),end=tail?tail.end:start;
      if(y<row.y+row.height){const right=tail?tail.x+tail.width:0;ctx.font=textFont(tail?.style||t);const count=Math.min(1000,Math.max(0,Math.floor((x-right)/Math.max(1,ctx.measureText(' ').width))));return count?{offset:end,text:' '.repeat(count)}:null;}
      start=end+(t.text[end]==='\n'?1:0);
    }return null;
  }
  const windowsText=typeof navigator!=='undefined'&&/Windows/i.test(navigator.userAgent);
  const bodyBaselines=new Map();
  function bodyLineMetrics(ctx,style,height){
    const font=textFont(style),key=font+'|'+height;if(bodyBaselines.has(key))return bodyBaselines.get(key);
    const sample=windowsText?'漢字かなカナ':'Hgあ',previousFont=ctx.font,previousBaseline=ctx.textBaseline;
    ctx.font=font;ctx.textBaseline='alphabetic';
    const metrics=ctx.measureText(sample);
    ctx.font=previousFont;ctx.textBaseline=previousBaseline;
    const ascent=Number.isFinite(metrics.fontBoundingBoxAscent)?metrics.fontBoundingBoxAscent:style.size*.8,descent=Number.isFinite(metrics.fontBoundingBoxDescent)?metrics.fontBoundingBoxDescent:style.size*.2;
    let baseline=(height+ascent-descent)/2,probe;
    // Canvas "top" omits the CSS line box's leading. Measure the same browser
    // line box used while editing so OS and fallback-font metrics stay aligned.
    if(typeof document!=='undefined'&&document.body&&document.createElement){try{
      probe=document.createElement('div');probe.setAttribute('aria-hidden','true');Object.assign(probe.style,{position:'fixed',left:'-10000px',top:'0',visibility:'hidden',pointerEvents:'none',display:'block',width:'max-content',margin:'0',padding:'0',border:'0',whiteSpace:'pre',font,lineHeight:height+'px',textSizeAdjust:'none',webkitTextSizeAdjust:'none'});
      probe.lang='ja';const text=document.createElement('span');text.textContent=sample;const marker=document.createElement('span');Object.assign(marker.style,{display:'inline-block',verticalAlign:'baseline',width:'0',height:'0',margin:'0',padding:'0',border:'0',lineHeight:'0'});probe.append(text,marker);document.body.append(probe);const box=probe.getBoundingClientRect(),measured=marker.getBoundingClientRect().top-box.top;if(box.height>0&&Number.isFinite(measured)&&measured>0)baseline=measured;
    }catch{}finally{probe?.remove?.();}}
    const {actualBoundingBoxAscent:inkAscent,actualBoundingBoxDescent:inkDescent}=metrics;
    // Center the visible Japanese glyphs in the ruled band on Windows.
    const centered=windowsText&&Number.isFinite(inkAscent)&&Number.isFinite(inkDescent)&&inkAscent+inkDescent>0
      ? (height+inkAscent-inkDescent)/2 : baseline;
    const result={baseline:centered,offset:centered-baseline};
    if(bodyBaselines.size>=256)bodyBaselines.delete(bodyBaselines.keys().next().value);
    bodyBaselines.set(key,result);
    return result;
  }
  const bodyTextOffset=(ctx,style,height)=>windowsText?bodyLineMetrics(ctx,style,height).offset:0;
  function drawRich(ctx,t,query){const body=t.id===bodyId,previousBaseline=ctx.textBaseline;if(body)ctx.textBaseline='alphabetic';const ranges=[];if(query){const lower=t.text.toLocaleLowerCase(),q=query.toLocaleLowerCase();let i=0;while((i=lower.indexOf(q,i))>=0){ranges.push([i,i+q.length]);i+=q.length;}}for(const row of richLayout(ctx,t))for(const a of row.items){const st=a.style,x=t.x+a.x;ctx.font=textFont(st);const y=t.y+row.y+(body?bodyLineMetrics(ctx,st,row.height).baseline:(row.height-st.size*1.5)/2);if(st.highlight){ctx.fillStyle=st.highlight;ctx.fillRect(x,t.y+row.y,a.width,row.height);}if(ranges.some(r=>a.start<r[1]&&a.end>r[0])){ctx.fillStyle='#fff09a';ctx.fillRect(x,t.y+row.y,a.width,row.height);}ctx.fillStyle=st.href?'#245caa':st.color;ctx.fillText(a.text,x,y);if(st.underline||st.href)ctx.fillRect(x,y+(body?Math.max(1,st.size*.08):st.size*1.05),a.width,Math.max(1,st.size/18));}ctx.textBaseline=previousBaseline;}

  // Split at visual line boundaries, keeping every character and rich style.
  function paginateBody(ctx,t,canvasValue){
    const paper=geometry(canvasValue),height=Math.max(lineHeight(t),writingArea({canvas:canvasValue}).bottom-(t.y||0)),rows=richLayout(ctx,{...t,flowTail:false}),cuts=[0];let used=0;
    for(const row of rows){const start=row.items[0]?.start??row.end;if(used&&used+row.height>height+.02&&start>cuts.at(-1)){cuts.push(start);used=0;}used+=row.height;}
    cuts.push(t.text.length);const runs=richRuns(t.runs,t.text.length),parts=[],{flowTail:previousTail,...base}=t;
    // A URL split between papers keeps its complete destination. Each fragment
    // becomes an ordinary link so local edits cannot truncate the other half.
    const splitLinks=new Set(cuts.slice(1,-1).flatMap(cut=>{const left=runs.find(r=>r.start<cut&&r.end>=cut),right=runs.find(r=>r.start<=cut&&r.end>cut);return left?.href&&left.href===right?.href?[left.href]:[];}));
    for(let i=0;i<cuts.length-1;i++){const start=cuts[i],end=cuts[i+1];parts.push({...base,...(i<cuts.length-2&&t.text[end-1]==='\n'?{flowTail:true}:{}),text:t.text.slice(start,end),runs:runs.filter(r=>r.end>start&&r.start<end).map(r=>({...r,start:Math.max(start,r.start)-start,end:Math.min(end,r.end)-start,...(splitLinks.has(r.href)?{autoLink:false}:{})}))});}
    return parts;
  }
  function textPages(ctx,text,settingsValue,makeId){
    const canvas=settings({...settingsValue,mode:'page',x:0,y:0,zoom:1}),sample={texts:[{id:bodyId,text,color:'#202b36'}],canvas};layoutBody(sample);
    const parts=paginateBody(ctx,sample.texts[0],canvas),pages=[],flowId=makeId();
    for(const [i,part] of parts.entries())pages.push({id:i?makeId():flowId,canvas:{...canvas},strokes:[],objects:[],texts:[{...part,flowId,pageBreakBefore:i?'soft':'hard'}]});
    return pages;
  }
  function textLines(ctx,t){ctx.font=textFont(t);const lines=[];for(const paragraph of t.text.split('\n')){let line='';for(const ch of paragraph){if(line&&ctx.measureText(line+ch).width>t.width){lines.push(line);line='';}line+=ch;}lines.push(line);}return lines;}
  function bodyCaret(ctx,t,point){
    ctx.font=textFont(t);const rows=[];let start=0,line='';
    for(const ch of t.text){if(ch==='\n'){rows.push({text:line,start});start+=line.length+1;line='';continue;}if(line&&ctx.measureText(line+ch).width>t.width){rows.push({text:line,start});start+=line.length;line='';}line+=ch;}rows.push({text:line,start});
    const row=clamp(Math.floor((point[1]-t.y)/(lineHeight(t))),0,1000),x=clamp(point[0]-t.x,0,t.width-1);let text=t.text;
    while(rows.length<=row){text+='\n';rows.push({text:'',start:text.length});}
    const r=rows[row];if(!r.text){const spaces=' '.repeat(Math.min(1000,Math.floor(x/Math.max(1,ctx.measureText(' ').width))));text=text.slice(0,r.start)+spaces+text.slice(r.start);return {text,offset:r.start+spaces.length};}
    let offset=0,prefix='';for(const ch of r.text){const width=ctx.measureText(prefix+ch).width,previous=ctx.measureText(prefix).width;if(x<(width+previous)/2)break;prefix+=ch;offset+=ch.length;}return {text,offset:r.start+offset};
  }
  function textHeight(t){if(t.writingMode==='vertical-rl')return t.height||240;if(t.runs?.length){const size=Math.max(t.size,...t.runs.map(r=>r.size||t.size)),height=Math.max(lineHeight(t),size*1.5);return t.text.split('\n').reduce((n,l)=>n+Math.max(1,Math.ceil(Array.from(l).length*size/t.width)),0)*height;}return Math.max(lineHeight(t),(t.text.split('\n').reduce((n,l)=>n+Math.max(1,Math.ceil(Array.from(l).length*t.size/t.width)),0))*lineHeight(t));}
  function textBoxHeight(t,ctx){
    if(!ctx||t.writingMode==='vertical-rl')return textHeight(t);
    if(t.runs?.length||t.id===bodyId)return richLayout(ctx,t).reduce((height,row)=>height+row.height,0);
    return textLines(ctx,t).length*lineHeight(t);
  }
  const calloutPadding=10,calloutTail=14;
  function calloutOutline(w,h){
    return [[0,0],[w,0],[w,h],[Math.min(46,w*.52),h],
      [Math.min(14,w*.16),h+calloutTail],[Math.min(25,w*.28),h],[0,h]];
  }
  function textBoxFrame(t,ctx){
    const height=textBoxHeight(t,ctx);
    if(!t.callout)return {x:0,y:0,w:t.width,h:height};
    return {x:-calloutPadding,y:-calloutPadding,w:t.width+2*calloutPadding,
      h:Math.max(height,t.height||0)+2*calloutPadding+calloutTail};
  }
  function textBoxHit(t,[x,y],ctx,pad=0){
    const dx=x-t.x,dy=y-t.y,angle=t.rotation||0,scale=t.scale||1;
    const c=Math.cos(angle),s=Math.sin(angle);
    const localX=(dx*c+dy*s)/scale,localY=(dy*c-dx*s)/scale,edge=pad/scale;
    const frame=textBoxFrame(t,ctx);
    return localX>=frame.x-edge&&localX<=frame.x+frame.w+edge&&localY>=frame.y-edge&&localY<=frame.y+frame.h+edge;
  }
  function textBoxBounds(t,ctx){
    const angle=t.rotation||0,scale=t.scale||1,frame=textBoxFrame(t,ctx);
    const w=frame.w*scale,h=frame.h*scale;
    const c=Math.cos(angle),s=Math.sin(angle);
    const xs=[0,w*c,-h*s,w*c-h*s],ys=[0,w*s,h*c,w*s+h*c];
    const left=Math.min(...xs),top=Math.min(...ys);
    return {x:t.x+(frame.x*c-frame.y*s)*scale+left,y:t.y+(frame.x*s+frame.y*c)*scale+top,
      w:Math.max(...xs)-left,h:Math.max(...ys)-top};
  }
  function drawCallout(ctx,t){
    const {x,y,w,h}=textBoxFrame(t,ctx);
    const outline=calloutOutline(w,h-calloutTail).map(([px,py])=>[t.x+x+px,t.y+y+py]);
    ctx.save();ctx.fillStyle='#fffefa';ctx.strokeStyle='#53738e';ctx.lineWidth=2;ctx.lineJoin='round';
    ctx.beginPath();trace(ctx,outline,true);ctx.fill();ctx.stroke();ctx.restore();
  }
  function verticalCells(t){const out=[];let col=0,row=0;const rows=Math.max(1,Math.floor((t.height||240)/t.size));for(const char of t.text){if(char==='\n'){col++;row=0;continue;}if(row>=rows){col++;row=0;}out.push({char,x:t.x+t.width-lineHeight(t)*(col+1)+(lineHeight(t)-t.size)/2,y:t.y+row*t.size});row++;}return out;}
  function drawVertical(ctx,t,query){ctx.font=textFont(t);ctx.fillStyle=t.color;for(const c of verticalCells(t)){if(query&&query.includes(c.char)){ctx.fillStyle='#fff09a';ctx.fillRect(c.x,c.y,t.size,t.size);ctx.fillStyle=t.color;}ctx.fillText(c.char,c.x,c.y);}}
  function drawTexts(ctx,p,skip,query=''){ctx.save();ctx.textBaseline='top';for(const t of texts(p.texts)){if(t.id===skip)continue;if(t.id.startsWith('tt-bullet-')){
 const kind=['square-open','circle-open','square','circle','check','dot'].find(k=>t.id.startsWith('tt-bullet-'+k+'-'))||'dot',size=t.size,x=t.x,y=t.y;
 ctx.save();ctx.strokeStyle=ctx.fillStyle=t.color;ctx.lineWidth=1.8;
 if(kind==='dot'){ctx.beginPath();ctx.arc(x+size/2,y+size/2,size*.12,0,Math.PI*2);ctx.fill();}
 else if(kind.startsWith('circle')){ctx.beginPath();ctx.arc(x+size/2,y+size/2,size/2-1,0,Math.PI*2);kind==='circle'?ctx.fill():ctx.stroke();}
 else{if(kind==='square')ctx.fillRect(x+1,y+1,size-2,size-2);else ctx.strokeRect(x+1,y+1,size-2,size-2);if(kind==='check'&&t.text==='☑'){ctx.beginPath();ctx.moveTo(x+size*.2,y+size*.5);ctx.lineTo(x+size*.43,y+size*.74);ctx.lineTo(x+size*.82,y+size*.22);ctx.stroke();}}
 ctx.restore();continue;
 }
 if(t.id.startsWith('tt-day-')&&t.height){ctx.save();ctx.beginPath();ctx.rect(t.x,t.y,t.width,t.height);ctx.clip();drawText(ctx,t,query);ctx.restore();continue;}
 if(t.rotation||t.scale){
  ctx.save();
  ctx.translate(t.x,t.y);
  ctx.rotate(t.rotation||0);
  ctx.scale(t.scale||1,t.scale||1);
  drawText(ctx,{...t,x:0,y:0},query);
  ctx.restore();
 }else drawText(ctx,t,query);
 }ctx.restore();}
  function drawText(ctx,t,query){if(t.callout)drawCallout(ctx,t);if(t.writingMode==='vertical-rl'){drawVertical(ctx,t,query);return;}if(t.runs?.length||t.id===bodyId){drawRich(ctx,t,query);return;}const lines=textLines(ctx,t);lines.forEach((line,i)=>{const y=t.y+i*lineHeight(t);ctx.fillStyle=t.color;if(query){let from=0,index;while((index=line.toLocaleLowerCase().indexOf(query.toLocaleLowerCase(),from))>=0){ctx.fillStyle='#fff09a';ctx.fillRect(t.x+ctx.measureText(line.slice(0,index)).width,y,ctx.measureText(line.slice(index,index+query.length)).width,lineHeight(t));from=index+query.length;}ctx.fillStyle=t.color;}ctx.fillText(line,t.x,y);if(t.underline&&line){ctx.fillRect(t.x,y+t.size*1.05,ctx.measureText(line).width,Math.max(1,t.size/18));}});}
  const rightArrow=[[0,.28],[.55,.28],[.55,0],[1,.5],[.55,1],[.55,.72],[0,.72]];
  const polygonOutlines={
    triangle:[[0,1],[1,1],[.5,0]],
    'arrow-up':rightArrow.map(([x,y])=>[y,1-x]),
    'arrow-down':rightArrow.map(([x,y])=>[1-y,x]),
    'arrow-right':rightArrow,
    'arrow-left':rightArrow.map(([x,y])=>[1-x,1-y]),
  };
  const shapeLabels={
    line:'直線',arrow:'矢印（線）',rect:'四角',ellipse:'円・楕円',triangle:'三角形',
    'arrow-up':'上向き矢印','arrow-down':'下向き矢印','arrow-right':'右向き矢印','arrow-left':'左向き矢印',
  };
  const shapeLines={solid:'実線',dashed:'破線',dotted:'点線',dashdot:'一点鎖線'};
  const shapeEnds={none:'なし',circle:'丸',open:'開いた矢印',triangle:'三角矢印',stealth:'くぼみ矢印',diamond:'ひし形'};
  const shapeSizes=[[.6,'小'],[1,'標準'],[1.5,'大'],[2,'特大']];
  const shapeWidthScale=.915;
  function shapeWidthPointsPerUnit(canvas){
    const paper=settings(canvas),widthMm=paper.paperWidthMm||(paper.orientation==='landscape'?297:210);
    return shapeWidthScale*widthMm*72/25.4/geometry(paper).w;
  }
  function shapeStyle(stroke,kind=stroke.shape){
    const style=stroke.shapeStyle||{};
    const line=typeof style.line==='string'&&Object.hasOwn(shapeLines,style.line)?style.line:'solid';
    if(kind==='line'||kind==='arrow'){
      const ending=(value,fallback)=>({
        type:typeof value?.type==='string'&&Object.hasOwn(shapeEnds,value.type)?value.type:fallback,
        size:shapeSizes.some(([factor])=>factor===value?.size)?value.size:1,
      });
      return {line,start:ending(style.start,'none'),end:ending(style.end,kind==='arrow'?'open':'none')};
    }
    const fillTransparency=Number.isFinite(style.fillTransparency)?clamp(Math.round(style.fillTransparency),0,100):0;
    return {line,fill:typeof style.fill==='string'&&/^#[0-9a-f]{6}$/i.test(style.fill)?style.fill:'',
      ...(fillTransparency?{fillTransparency}:{})};
  }
  function shapeFields(stroke){
    if(typeof stroke.shape!=='string'||!Object.hasOwn(shapeLabels,stroke.shape))return {};
    return stroke.shapeStyle&&typeof stroke.shapeStyle==='object'?{shape:stroke.shape,shapeStyle:shapeStyle(stroke)}:{shape:stroke.shape};
  }
  const shapeEpsilon=1e-6;
  const difference=(a,b)=>[a[0]-b[0],a[1]-b[1]];
  const distance=(a,b)=>Math.hypot(...difference(a,b));
  const rotatePoint=([x,y],angle)=>[x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle)];
  const boxPoint=(shape,x,y)=>{
    const [dx,dy]=rotatePoint([x,y],shape.angle);
    return [shape.origin[0]+dx,shape.origin[1]+dy];
  };
  function sampledCorners(points,maxCorners=4){
    const corners=[points[0]];
    let step;
    for(let i=1;i<points.length;i++){
      const next=difference(points[i],points[i-1]);
      if(Math.hypot(...next)<shapeEpsilon)continue;
      if(step&&distance(next,step)>shapeEpsilon){
        corners.push(points[i-1]);
        if(corners.length>maxCorners)return [];
      }
      step=next;
    }
    return [...corners,points.at(-1)];
  }
  function rectangleShape([a,b,c,d]){
    const u=difference(b,a),v=difference(d,a);
    const w=Math.hypot(...u),h=Math.hypot(...v);
    if(Math.min(w,h)<shapeEpsilon||Math.abs(u[0]*v[0]+u[1]*v[1])>shapeEpsilon*w*h)return null;
    if(distance(c,[a[0]+u[0]+v[0],a[1]+u[1]+v[1]])>shapeEpsilon)return null;
    let angle=Math.atan2(u[1],u[0]);
    if(angle>Math.PI/2)angle-=Math.PI;
    else if(angle<=-Math.PI/2)angle+=Math.PI;
    const local=[b,c,d].map(point=>rotatePoint(difference(point,a),-angle));
    const [dx,dy]=rotatePoint([Math.min(0,...local.map(p=>p[0])),Math.min(0,...local.map(p=>p[1]))],angle);
    return {kind:'rect',origin:[a[0]+dx,a[1]+dy],w,h,angle};
  }
  function ellipseShape(points){
    const count=points.length-1;
    if(count<48||count>2048||distance(points[0],points[count])>shapeEpsilon)return null;
    const [x,y]=points[0];
    let cx=0,cy=0;
    for(let i=0;i<count;i++){cx+=points[i][0]-x;cy+=points[i][1]-y;}
    const center=[x+cx/count,y+cy/count],u=difference(points[0],center);
    const quarter=Math.floor(count/4),theta=quarter/count*Math.PI*2;
    const offset=difference(points[quarter],center);
    const v=offset.map((value,i)=>(value-u[i]*Math.cos(theta))/Math.sin(theta));
    const rx=Math.hypot(...u),ry=Math.hypot(...v);
    if(Math.min(rx,ry)<shapeEpsilon||Math.abs(u[0]*v[0]+u[1]*v[1])>shapeEpsilon*rx*ry)return null;
    if(u[0]*v[1]-u[1]*v[0]<=0)return null;
    for(let i=1;i<count;i++){
      const a=i/count*Math.PI*2;
      const expected=center.map((value,j)=>value+u[j]*Math.cos(a)+v[j]*Math.sin(a));
      if(distance(expected,points[i])>shapeEpsilon)return null;
    }
    let angle=Math.atan2(u[1],u[0]);
    if(angle>Math.PI/2)angle-=Math.PI;
    else if(angle<=-Math.PI/2)angle+=Math.PI;
    const [dx,dy]=rotatePoint([-rx,-ry],angle);
    return {kind:'ellipse',origin:[center[0]+dx,center[1]+dy],w:rx*2,h:ry*2,angle};
  }
  function arrowShape([a,b,left,,right]){
    const length=distance(a,b),head=distance(b,left),angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
    if(length<shapeEpsilon||head<shapeEpsilon||head>length*.35+shapeEpsilon)return null;
    const tip=theta=>[b[0]-head*Math.cos(theta),b[1]-head*Math.sin(theta)];
    return distance(left,tip(angle-.5))<=shapeEpsilon&&distance(right,tip(angle+.5))<=shapeEpsilon
      ?{kind:'arrow',a:a.slice(0,2),b:b.slice(0,2)}:null;
  }
  function polygonShape(kind,points){
    const outline=polygonOutlines[kind],corners=sampledCorners(points,outline.length);
    if(corners.length!==outline.length+1||distance(corners[0],corners.at(-1))>shapeEpsilon)return null;
    // Recover the rotated box axes from the first three outline vertices.
    const [ax,ay]=difference(outline[1],outline[0]),[bx,by]=difference(outline[2],outline[0]);
    const first=difference(corners[1],corners[0]),second=difference(corners[2],corners[0]);
    const determinant=ax*by-ay*bx;
    const u=first.map((value,i)=>(value*by-second[i]*ay)/determinant);
    const v=second.map((value,i)=>(value*ax-first[i]*bx)/determinant);
    const w=Math.hypot(...u),h=Math.hypot(...v);
    if(Math.min(w,h)<shapeEpsilon)return null;
    const [x,y]=outline[0],origin=corners[0].slice(0,2).map((value,i)=>value-x*u[i]-y*v[i]);
    const shape={kind,origin,w,h,angle:Math.atan2(u[1],u[0])};
    return outline.every(([x,y],i)=>distance(corners[i],boxPoint(shape,x*w,y*h))<=shapeEpsilon)?shape:null;
  }
  function strokeShape(stroke){
    const {points,tool,shape}=stroke;
    if(tool&&tool!=='pen'||points.length<2||points.length>8193)return null;
    // Old notes have only the evenly sampled points produced by the drawing tools.
    if(!shape&&points.some(p=>p[2]!==.5))return null;
    if(Object.hasOwn(polygonOutlines,shape))return polygonShape(shape,points);
    if(shape==='ellipse')return ellipseShape(points);
    const corners=sampledCorners(points),[a,b,,,end]=corners;
    if(corners.length===2&&(!shape||shape==='line')&&distance(a,b)>shapeEpsilon)return {kind:'line',a:a.slice(0,2),b:b.slice(0,2)};
    if(corners.length===5){
      if((!shape||shape==='arrow')&&distance(b,corners[3])<=shapeEpsilon)return arrowShape(corners);
      if((!shape||shape==='rect')&&distance(a,end)<=shapeEpsilon)return rectangleShape(corners);
    }
    return shape?null:ellipseShape(points);
  }
  // A single outline and set of end marks is used for paint, selection and erasing.
  const shapePaints=new WeakMap();
  function lineEnd(point,angle,ending,size,length,color){
    const {type,size:factor}=ending;
    if(type==='none')return null;
    if(type==='circle'){
      const radius=Math.min(length*.24,Math.max(5,size*1.4)*factor);
      return {center:point,radius,fill:color};
    }
    const head=Math.min(length*.48,Math.min(length*.35,Math.max(18,size*5))*factor);
    const x=head*Math.cos(.5),y=head*Math.sin(.5);
    const points=type==='diamond'?[[-x/2,0],[0,-y],[x/2,0],[0,y]]
      :type==='stealth'?[[-x,-y],[0,0],[-x,y],[-x*.72,0]]
      :[[-x,-y],[0,0],[-x,y]];
    return {points:points.map(offset=>{
      const [dx,dy]=rotatePoint(offset,angle);
      return [point[0]+dx,point[1]+dy];
    }),fill:type==='open'?'':color};
  }
  function shapePaint(stroke){
    if(!stroke.shapeStyle)return null;
    const cached=shapePaints.get(stroke);
    if(cached?.points===stroke.points)return cached.paint;
    const shape=strokeShape(stroke);
    if(!shape)return null;
    const style=shapeStyle(stroke,shape.kind),size=stroke.size||4,color=stroke.color||'#263a51';
    const opacity=1-(style.fillTransparency||0)/100;
    const outline={points:shape.a?[shape.a,shape.b]:stroke.points,fill:opacity?style.fill||'':'',opacity,closed:!shape.a};
    const marks=[];
    if(shape.a){
      const length=distance(shape.a,shape.b),angle=Math.atan2(shape.b[1]-shape.a[1],shape.b[0]-shape.a[0]);
      const start=lineEnd(shape.a,angle+Math.PI,style.start,size,length,color),end=lineEnd(shape.b,angle,style.end,size,length,color);
      if(start)marks.push(start);
      if(end)marks.push(end);
    }
    const paint={outline,marks,line:style.line,color,width:size*shapeWidthScale};
    shapePaints.set(stroke,{points:stroke.points,paint});
    return paint;
  }
  function trace(ctx,points,closed){
    ctx.moveTo(...points[0].slice(0,2));
    for(let i=1;i<points.length;i++)ctx.lineTo(points[i][0],points[i][1]);
    if(closed)ctx.closePath();
  }
  function drawStyledShape(ctx,stroke){
    const paint=shapePaint(stroke);
    if(!paint)return false;
    const {outline,marks,line,color,width}=paint;
    ctx.save();
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();trace(ctx,outline.points,outline.closed);
    if(outline.fill){
      ctx.save();ctx.globalAlpha*=outline.opacity;ctx.fillStyle=outline.fill;ctx.fill();ctx.restore();
    }
    const dash={solid:[],dashed:[4,2.5],dotted:[0,2.6],dashdot:[4,2.5,0,2.5]};
    ctx.setLineDash(dash[line].map(value=>value*width));ctx.stroke();
    ctx.setLineDash([]);
    for(const mark of marks){
      ctx.beginPath();
      if(mark.center)ctx.arc(...mark.center,mark.radius,0,Math.PI*2);
      else trace(ctx,mark.points,!!mark.fill);
      if(mark.fill){ctx.fillStyle=mark.fill;ctx.fill();}else ctx.stroke();
    }
    ctx.restore();
    return true;
  }
  function inside(point,poly){
    let yes=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const a=poly[i],b=poly[j];
      if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;
    }
    return yes;
  }
  function crosses(a,b,c,d){
    const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
    return [0,1].every(i=>Math.min(a[i],b[i])<=Math.max(c[i],d[i])&&Math.min(c[i],d[i])<=Math.max(a[i],b[i]))
      &&cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0;
  }
  function polygonHit(points,poly,filled=false){
    if(points.some(p=>inside(p,poly)))return true;
    for(let i=1;i<points.length+(filled?1:0);i++){
      for(let j=0;j<poly.length;j++)if(crosses(points[i-1],points[i%points.length],poly[j],poly[(j+1)%poly.length]))return true;
    }
    return filled&&poly.some(p=>inside(p,points));
  }
  function shapeRegionHit(stroke,poly){
    const paint=shapePaint(stroke);
    if(!paint)return null;
    return [paint.outline,...paint.marks].some(path=>{
      const points=path.center?Array.from({length:32},(_,i)=>{
        const angle=i*Math.PI/16;
        return [path.center[0]+path.radius*Math.cos(angle),path.center[1]+path.radius*Math.sin(angle)];
      }):path.points;
      return polygonHit(points,poly,!!path.fill);
    });
  }
  function shapeHit(stroke,point,pad){
    const paint=shapePaint(stroke);
    if(!paint)return null;
    return [paint.outline,...paint.marks].some(path=>{
      if(path.center)return distance(path.center,point)<=path.radius+pad;
      if(path.fill&&inside(point,path.points))return true;
      const reach=pad+(path.fill&&path!==paint.outline?0:paint.width/2);
      return path.points.some((b,i)=>{
        const a=path.points[i-1]||(path.fill?path.points.at(-1):b),[dx,dy]=difference(b,a),length=dx*dx+dy*dy;
        const t=length?clamp(((point[0]-a[0])*dx+(point[1]-a[1])*dy)/length,0,1):0;
        return distance([a[0]+t*dx,a[1]+t*dy],point)<=reach;
      });
    });
  }
  function shapeBounds(stroke,padding=0){
    const paint=shapePaint(stroke);
    if(!paint)return null;
    let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;
    for(const path of [paint.outline,...paint.marks]){
      const points=path.center?[
        [path.center[0]-path.radius,path.center[1]-path.radius],
        [path.center[0]+path.radius,path.center[1]+path.radius],
      ]:path.points;
      for(const point of points){x=Math.min(x,point[0]);y=Math.min(y,point[1]);right=Math.max(right,point[0]);bottom=Math.max(bottom,point[1]);}
    }
    const pad=paint.width/2+padding;
    return {x:x-pad,y:y-pad,w:right-x+pad*2,h:bottom-y+pad*2};
  }

  const boxHandles={nw:[0,0],n:[.5,0],ne:[1,0],e:[1,.5],se:[1,1],s:[.5,1],sw:[0,1],w:[0,.5]};
  function shapeHandles(shape){
    if(shape.a)return [['start',shape.a],['end',shape.b]];
    return Object.entries(boxHandles).map(([key,[x,y]])=>[key,boxPoint(shape,x*shape.w,y*shape.h)]);
  }
  function resizeShape(shape,handle,dx,dy,size){
    if(shape.a){
      const a=handle==='start'?[shape.a[0]+dx,shape.a[1]+dy]:shape.a;
      const b=handle==='end'?[shape.b[0]+dx,shape.b[1]+dy]:shape.b;
      return shapePoints(shape.kind,a,b,size);
    }
    const [u,v]=boxHandles[handle],[x,y]=rotatePoint([dx,dy],-shape.angle);
    const minW=Math.min(2,shape.w),minH=Math.min(2,shape.h);
    const left=u===0?Math.min(shape.w-minW,x):0,right=u===1?Math.max(minW,shape.w+x):shape.w;
    const top=v===0?Math.min(shape.h-minH,y):0,bottom=v===1?Math.max(minH,shape.h+y):shape.h;
    if(Math.max(Math.abs(left),Math.abs(top),Math.abs(right-shape.w),Math.abs(bottom-shape.h))<shapeEpsilon)return [];
    return shapePoints(shape.kind,[left,top],[right,bottom],size).map(([px,py,p])=>[...boxPoint(shape,px,py),p]);
  }

  // Sample outlines as normal strokes, including intermediate points for eraser hit tests.
  function shapePoints(kind,a,b,size=4){
    const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);if(length<2)return [];
    const point=(x,y)=>[x,y,.5],vertices=[];
    if(kind==='ellipse'){
      const cx=(a[0]+b[0])/2,cy=(a[1]+b[1])/2,rx=Math.abs(dx)/2,ry=Math.abs(dy)/2;
      const steps=Math.min(2048,Math.max(48,Math.ceil(Math.PI*(rx+ry)/6)));
      for(let i=0;i<=steps;i++){const angle=i/steps*Math.PI*2;vertices.push(point(cx+rx*Math.cos(angle),cy+ry*Math.sin(angle)));}return vertices;
    }
    if(Object.hasOwn(polygonOutlines,kind)){
      const left=Math.min(a[0],b[0]),top=Math.min(a[1],b[1]);
      for(const [x,y] of polygonOutlines[kind])vertices.push(point(left+x*Math.abs(dx),top+y*Math.abs(dy)));
      vertices.push(vertices[0]);
    }else if(kind==='rect')vertices.push(a,point(b[0],a[1]),b,point(a[0],b[1]),a);
    else if(kind==='arrow'){
      const angle=Math.atan2(dy,dx),head=Math.min(length*.35,Math.max(18,size*5));
      vertices.push(a,b,point(b[0]-head*Math.cos(angle-.5),b[1]-head*Math.sin(angle-.5)),b,point(b[0]-head*Math.cos(angle+.5),b[1]-head*Math.sin(angle+.5)));
    }else vertices.push(a,b);
    const result=[point(vertices[0][0],vertices[0][1])],maxSteps=Math.min(2048,Math.floor(8192/(vertices.length-1)));
    for(let i=1;i<vertices.length;i++){const from=vertices[i-1],to=vertices[i],steps=Math.min(maxSteps,Math.max(1,Math.ceil(Math.hypot(to[0]-from[0],to[1]-from[1])/8)));for(let j=1;j<=steps;j++)result.push(point(from[0]+(to[0]-from[0])*j/steps,from[1]+(to[1]-from[1])*j/steps));}return result;
  }
  function bounds(p){let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;for(const s of p.strokes){
    const box=shapeBounds(s);
    if(box){left=Math.min(left,box.x);right=Math.max(right,box.x+box.w);top=Math.min(top,box.y);bottom=Math.max(bottom,box.y+box.h);continue;}
    for(const q of s.points){const m=(s.size||4)*(s.tool==='marker'?5.5:1);left=Math.min(left,q[0]-m);right=Math.max(right,q[0]+m);top=Math.min(top,q[1]-m);bottom=Math.max(bottom,q[1]+m);}
  }for(const t of texts(p.texts)){const b=textBoxBounds(t);left=Math.min(left,b.x);top=Math.min(top,b.y);right=Math.max(right,b.x+b.w);bottom=Math.max(bottom,b.y+b.h);}for(const o of objects(p.objects)){left=Math.min(left,o.x);top=Math.min(top,o.y);right=Math.max(right,o.x+o.w);bottom=Math.max(bottom,o.y+o.h);}if(p.background){left=Math.min(left,p.background.x||0);top=Math.min(top,p.background.y||0);right=Math.max(right,(p.background.x||0)+p.background.w);bottom=Math.max(bottom,(p.background.y||0)+p.background.h);}return Number.isFinite(left)?{left,top,right,bottom}:{left:0,top:0,right:0,bottom:0};}
  function tiles(p){const s=settings(p.canvas),g=geometry(s);if(s.mode!=='infinite'){const out=[],height=pageGeometry(p).h;if(height/g.h>100)throw Error('本文が100ページを超えます。メモを分けてください。');for(let y=0;y<height;y+=g.h)out.push({x:0,y,w:g.w,h:g.h});return out;}if((!p.strokes.length&&!p.background&&!p.texts?.length&&!p.objects?.length))return [{x:0,y:0,w:g.w,h:g.h}];const b=bounds(p),x0=Math.floor(b.left/g.w),x1=Math.floor(b.right/g.w),y0=Math.floor(b.top/g.h),y1=Math.floor(b.bottom/g.h);if((x1-x0+1)*(y1-y0+1)>100)throw Error('無限キャンバスが広いため100ページを超えます。メモを分けて出力してください。');const out=[];for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)out.push({x:x*g.w,y:y*g.h,w:g.w,h:g.h});return out;}
  function raster(p,t,draw,backgroundImage,maxSide=2100,pixelRatio=1,transparent=false){
    const c=document.createElement('canvas'),side=Math.max(t.w,t.h),standard=Math.min(1.5,maxSide/side);
    const scale=pixelRatio===2?Math.min(standard*2,4096/side,Math.sqrt(16e6/(t.w*t.h))):standard;
    c.width=Math.ceil(t.w*scale);c.height=Math.ceil(t.h*scale);const ctx=c.getContext('2d');if(!transparent){ctx.fillStyle='#fffefa';ctx.fillRect(0,0,c.width,c.height);}ctx.scale(scale,scale);ctx.translate(-t.x,-t.y);if(backgroundImage)window.SumiMedia.drawBackground(ctx,p,backgroundImage,'background');const s=settings(p.canvas),pitch=s.pitch/210*1000;c.paperAspect=s.aspect;c.paperWidthMm=s.paperWidthMm;c.paperHeightMm=s.paperHeightMm;const ruleBottom=s.mode==='page'?Math.min(t.y+t.h,t.y+writingArea(p).height):t.y+t.h;ctx.strokeStyle='#e3e8ec';ctx.lineWidth=.6;
    if(!transparent&&(s.lines==='horizontal'||s.lines==='grid'))for(let y=Math.ceil(t.y/pitch)*pitch;y<ruleBottom-1e-6;y+=pitch){ctx.beginPath();ctx.moveTo(t.x,y);ctx.lineTo(t.x+t.w,y);ctx.stroke();}
    if(!transparent&&(s.lines==='vertical'||s.lines==='grid'))for(let x=Math.ceil(t.x/pitch)*pitch;x<t.x+t.w;x+=pitch){ctx.beginPath();ctx.moveTo(x,t.y);ctx.lineTo(x,ruleBottom);ctx.stroke();}
    if(hasLayers(p)){
      drawTexts(ctx,{texts:(p.texts||[]).filter(t=>!isLayerText(t))});
      drawLayerEntries(ctx,layerEntries(p),draw,backgroundImage);
    }else{
      drawTexts(ctx,{texts:(p.texts||[]).filter(t=>t.id===bodyId)});
      window.SumiMedia?.drawBackground?.(ctx,p,backgroundImage,'objects');
      drawTexts(ctx,{texts:(p.texts||[]).filter(t=>t.id!==bodyId)});
      for(const stroke of p.strokes)draw(ctx,stroke);
    }
    return c;
  }
  // Small binary PDF writer: JPEG pages preserve Japanese glyphs and ink offline.
  const enc=new TextEncoder();
  function makePDF(images){const pieces=[],offsets=[0];let length=0;const add=b=>{if(typeof b==='string')b=enc.encode(b);pieces.push(b);length+=b.length;};const obj=(n,body)=>{offsets[n]=length;add(n+' 0 obj\n');if(Array.isArray(body))body.forEach(add);else add(body);add('\nendobj\n');};
    add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
    images.forEach((im,i)=>{const n=3+i*3,w=im.paperWidthMm?im.paperWidthMm*72/25.4:im.width>im.height?841.89:595.28,h=im.paperHeightMm?im.paperHeightMm*72/25.4:im.paperAspect?w/im.paperAspect:im.width>im.height?595.28:841.89;obj(n,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im ${n+1} 0 R >> >> /Contents ${n+2} 0 R >>`);obj(n+1,[`<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`,im.bytes,'\nendstream']);const scale=Math.min(w/im.width,h/im.height),iw=im.width*scale,ih=im.height*scale;const content=`q ${iw} 0 0 ${ih} ${(w-iw)/2} ${(h-ih)/2} cm /Im Do Q`;obj(n+2,`<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`);});const xref=length;add(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');add(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);return new Blob(pieces,{type:'application/pdf'});
  }
  async function pdf(input,draw,progress){
    const notes=Array.isArray(input)?input:[input],images=[];
    let totalBytes=0;
    const add=async canvas=>{
      if(images.length>=100)throw Error('PDFは100ページまでです。選ぶメモを減らしてください。');
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));
      if(!blob)throw Error('画像変換に失敗しました');
      totalBytes+=blob.size;
      if(totalBytes>60*1024*1024)throw Error('PDFが大きすぎます。メモを分けてください。');
      images.push({width:canvas.width,height:canvas.height,paperAspect:canvas.paperAspect,
        paperWidthMm:canvas.paperWidthMm,paperHeightMm:canvas.paperHeightMm,bytes:new Uint8Array(await blob.arrayBuffer())});
      canvas.width=1;canvas.height=1;
      progress('PDFを作成中… '+images.length+'ページ');
      await new Promise(resolve=>setTimeout(resolve,0));
    };
    for(const note of notes){
      // Text pages are included alongside every handwritten page; long text is paginated.
      if(note.body?.trim()){
        let c,ctx,x,y;const vertical=settings(note.pages[note.pageIndex]?.canvas).writing==='vertical';
        const fresh=()=>{c=document.createElement('canvas');c.width=1500;c.height=2100;ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1500,2100);ctx.fillStyle='#263a51';ctx.font='bold 32px sans-serif';ctx.fillText((note.title||'無題のメモ').slice(0,45),80,80);ctx.font='26px sans-serif';x=vertical?1390:80;y=150;};fresh();
        for(const ch of note.body){if(vertical){if(ch==='\n'||y>1980){x-=48;y=150;}if(x<80){await add(c);fresh();}if(ch!=='\n'){ctx.fillText(ch,x,y);y+=34;}}else{const w=ctx.measureText(ch).width;if(ch==='\n'||x+w>1420){x=80;y+=45;}if(y>2010){await add(c);fresh();}if(ch!=='\n'){ctx.fillText(ch,x,y);x+=w;}}}await add(c);
      }
      for(const page of note.pages){
        const background=await window.SumiMedia.pageImages(page);
        for(const tile of tiles(page))await add(raster(page,tile,draw,background));
      }
    }
    return makePDF(images);
  }
  function strokeFragment(stroke,id,points){
    const {shape,shapeStyle,...ink}=stroke;
    return {...ink,id,points};
  }
  // Clip every segment, including segments whose endpoints both lie outside.
  function eraseRect(strokes,a,b,id){
    const r={l:Math.min(a[0],b[0]),r:Math.max(a[0],b[0]),t:Math.min(a[1],b[1]),b:Math.max(a[1],b[1])};
    const inside=p=>p[0]>=r.l&&p[0]<=r.r&&p[1]>=r.t&&p[1]<=r.b;
    const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
    function interval(a,b){let lo=0,hi=1;const dx=b[0]-a[0],dy=b[1]-a[1];
      for(const [p,q] of [[-dx,a[0]-r.l],[dx,r.r-a[0]],[-dy,a[1]-r.t],[dy,r.b-a[1]]]){
        if(p===0){if(q<0)return null;continue;}const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi)return null;
      }return [lo,hi];
    }
    const polygon=[[r.l,r.t],[r.r,r.t],[r.r,r.b],[r.l,r.b]];
    let changed=false;const output=[];
    for(const stroke of strokes){
      const hit=shapeRegionHit(stroke,polygon);
      if(hit!==null){if(hit)changed=true;else output.push(stroke);continue;}
      const pts=stroke.points;if(!pts.length){output.push(stroke);continue;}
      if(pts.length===1){if(inside(pts[0]))changed=true;else output.push(stroke);continue;}
      let cut=false,part=[],parts=[];const flush=()=>{if(part.length)parts.push(part);part=[];};
      for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],range=interval(a,b);
        if(!range||range[1]-range[0]<1e-10){if(!part.length)part.push(a);part.push(b);continue;}
        cut=true;const [lo,hi]=range;
        if(lo>0){if(!part.length)part.push(a);part.push(mix(a,b,lo));}flush();
        if(hi<1)part=[mix(a,b,hi),b];
      }flush();
      if(!cut)output.push(stroke);else{changed=true;for(const points of parts)output.push(strokeFragment(stroke,id(),points));}
    }
    return {strokes:output,changed};
  }
  function erasePolygon(strokes,polygon,id){
    if(polygon.length<3)return {strokes,changed:false};
    const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
    function inside(p){let hit=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){const a=polygon[j],b=polygon[i],dx=b[0]-a[0],dy=b[1]-a[1];if(Math.abs(cross([p[0]-a[0],p[1]-a[1]],[dx,dy]))<1e-7&&p[0]>=Math.min(a[0],b[0])&&p[0]<=Math.max(a[0],b[0])&&p[1]>=Math.min(a[1],b[1])&&p[1]<=Math.max(a[1],b[1]))return true;if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}
    const out=[];let changed=false;
    for(const stroke of strokes){
      const hit=shapeRegionHit(stroke,polygon);
      if(hit!==null){if(hit)changed=true;else out.push(stroke);continue;}
      const pts=stroke.points;if(pts.length===1){if(inside(pts[0]))changed=true;else out.push(stroke);continue;}let part=[],parts=[],cut=false;const flush=()=>{if(part.length)parts.push(part);part=[];};
      for(let k=1;k<pts.length;k++){const a=pts[k-1],b=pts[k],v=[b[0]-a[0],b[1]-a[1]],ts=[0,1],mix=t=>a.map((n,i)=>n+(b[i]-n)*t);
        for(let i=0;i<polygon.length;i++){const c=polygon[i],d=polygon[(i+1)%polygon.length],w=[d[0]-c[0],d[1]-c[1]],den=cross(v,w);if(Math.abs(den)<1e-9)continue;const q=[c[0]-a[0],c[1]-a[1]],t=cross(q,w)/den,u=cross(q,v)/den;if(t>0&&t<1&&u>=0&&u<=1)ts.push(t);}
        ts.sort((a,b)=>a-b);for(let i=1;i<ts.length;i++){const lo=ts[i-1],hi=ts[i];if(hi-lo<1e-9)continue;if(inside(mix((lo+hi)/2))){cut=true;flush();}else{if(!part.length)part.push(mix(lo));part.push(mix(hi));}}
      }flush();if(cut){changed=true;for(const points of parts)out.push(strokeFragment(stroke,id(),points));}else out.push(stroke);
    }return {strokes:out,changed};
  }
  function viewportWidth(editor){const css=getComputedStyle(editor);return Math.max(40,editor.clientWidth-(parseFloat(css.paddingLeft)||0)-(parseFloat(css.paddingRight)||0)-4);}
  return {safeLink,autoLinks,writingArea,paginateBody,strokeShape,shapeFields,shapeHandles,resizeShape,shapeStyle,shapeLabels,shapeLines,shapeEnds,shapeSizes,shapeWidthPointsPerUnit,drawStyledShape,shapeHit,shapeBounds,shapeRegionHit,inside,polygonHit,layerEntries,layerFields,isLayerText,hasLayers,compareLayers,setLayerOrder,drawLayerEntries,verticalCells,setPageTextSize,textPages,viewportWidth,richBlankInsertion,formatRange,richStyle,richRuns,richLayout,lineHeight,textFont,bodyCaret,bodyTextOffset,bodyId,bodyText,layoutBody,pageGeometry,erasePolygon,objects,drawTable,shapePoints,texts,textLines,textHeight,textBoxHit,textBoxBounds,calloutOutline,calloutPadding,calloutTail,drawTexts,eraseRect,settings,geometry,label,bounds,tiles,raster,makePDF,pdf};
})();
