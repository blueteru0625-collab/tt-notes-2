window.SumiImport=(()=>{
 const MAXP=60,MAXSIDE=1800,xml=s=>new DOMParser().parseFromString(s,'application/xml'),by=(n,name)=>Array.from(n.getElementsByTagNameNS('*',name)),attr=(n,name)=>n?.getAttribute(name)||Array.from(n?.attributes||[]).find(a=>a.localName===name)?.value||'',text=(n,name='t')=>by(n,name).map(x=>x.textContent).join(''),sleep=()=>new Promise(r=>setTimeout(r,0));
 // PDF.js expects a fresh context with the default alphabetic text baseline.
 // The Office renderer uses top-aligned text and its own text collector.
 function pdfCanvas(view){
  const c=document.createElement('canvas');
  c.width=Math.ceil(view.width);c.height=Math.ceil(view.height);
  return c;
 }
 function canvas(w=1200,h=1680){const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,w,h);x.fillStyle='#24384b';x.font='24px sans-serif';x.textBaseline='top';c.extracted=[];const fill=x.fillText.bind(x);x.fillText=(t,...args)=>{c.extracted.push(String(t));return fill(t,...args);};return c;}
 async function page(c){const blob=await new Promise(r=>c.toBlob(r,'image/png'));if(!blob)throw Error('画像を作成できません');return {blob,width:c.width,height:c.height,text:(c.extracted||[]).join("\n"),paperWidthMm:c.paperWidthMm,paperHeightMm:c.paperHeightMm};}
 function wrap(ctx,s,x,y,width,line=34){let row='';for(const ch of s){if(ch==='\n'||ctx.measureText(row+ch).width>width){ctx.fillText(row,x,y);row='';y+=line;if(ch==='\n')continue;}row+=ch;}ctx.fillText(row,x,y);return y+line;}
 async function bitmap(blob){const src=URL.createObjectURL(blob),im=new Image();try{await new Promise((resolve,reject)=>{im.onload=resolve;im.onerror=()=>reject(Error('この画像形式はブラウザで開けません。JPEGまたはPNGに変換してください'));im.src=src;});if(typeof im.decode==='function')await im.decode();const w=im.naturalWidth||im.width,h=im.naturalHeight||im.height;if(!w||!h)throw Error('写真の読み込みが完了していません。もう一度選択してください');const scale=Math.min(1,MAXSIDE/Math.max(w,h)),c=canvas(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)));c.getContext('2d').drawImage(im,0,0,c.width,c.height);return c;}finally{im.src='';URL.revokeObjectURL(src);}}

 function unzip(bytes){let total=0,count=0;return fflate.unzipSync(bytes,{filter:f=>{total+=f.originalSize;count++;if(total>80*1024*1024||count>10000)throw Error('展開後の資料が大きすぎます');return true;}});}
 const read=(z,p)=>{if(!z[p])return null;const d=xml(fflate.strFromU8(z[p]));if(by(d,'parsererror').length)throw Error('Office資料のXMLを読み込めません');return d;};
 function path(base,target){if(target.startsWith('/'))return target.slice(1);const parts=(base+'/'+target).split('/'),out=[];for(const p of parts){if(p==='..')out.pop();else if(p&&p!=='.')out.push(p);}return out.join('/');}
 function relationships(z,p,base){const d=read(z,p),m={};if(d)for(const r of by(d,'Relationship'))if(attr(r,'TargetMode')!=='External')m[attr(r,'Id')]=path(base,attr(r,'Target'));return m;}
 async function docx(z,progress,options={}){const d=read(z,'word/document.xml');if(!d)throw Error('Word本文を読み込めません');const rel=relationships(z,'word/_rels/document.xml.rels','word'),out=[];const pg=by(d,'pgSz')[0];let mmW=Number(attr(pg,'w'))*25.4/1440||210,mmH=Number(attr(pg,'h'))*25.4/1440||297;if(attr(pg,'orient')==='landscape'&&mmW<mmH)[mmW,mmH]=[mmH,mmW];if(options.wordLayout==='a4'){mmW=210;mmH=297;}const ratio=Math.min(4,1800/Math.max(mmW,mmH)),cw=Math.round(mmW*ratio),ch=Math.round(mmH*ratio);const sheet=()=>{const c=canvas(cw,ch);c.paperWidthMm=mmW;c.paperHeightMm=mmH;return c;};let c=sheet(),ctx=c.getContext('2d'),y=60;
  const next=async()=>{out.push(await page(c));if(out.length>=MAXP)throw Error('資料は60ページまでです');c=sheet();ctx=c.getContext('2d');y=60;await sleep();};
  for(const p of by(d,'p')){const s=text(p);if(s){let line='';for(const ch of s){if(ctx.measureText(line+ch).width>cw-120){ctx.fillText(line,60,y);y+=34;line='';if(y>ch-100)await next();}line+=ch;}ctx.fillText(line,60,y);y+=46;if(y>ch-100)await next();}
   for(const b of by(p,'blip')){const data=z[rel[attr(b,'embed')]];if(!data)continue;try{const im=await bitmap(new Blob([data]));const scale=Math.min((cw-120)/im.width,(ch-120)/im.height,1),w=im.width*scale,h=im.height*scale;if(y+h>ch-60)await next();ctx.drawImage(im,60,y,w,h);y+=h+20;}catch{y=wrap(ctx,'［表示できない画像］',60,y,cw-120);}}
   progress('Wordを簡易変換中 '+(out.length+1)+'ページ');
  }out.push(await page(c));return out;
 }
 async function xlsx(z,progress){const book=read(z,'xl/workbook.xml'),rels=relationships(z,'xl/_rels/workbook.xml.rels','xl'),ss=read(z,'xl/sharedStrings.xml'),shared=ss?by(ss,'si').map(n=>text(n)):[],out=[];if(!book)throw Error('Excelブックを読み込めません');
  for(const sheet of by(book,'sheet')){const d=read(z,rels[attr(sheet,'id')]);if(!d)continue;const cells=[];let maxRow=0,maxCol=0;for(const cell of by(d,'c')){const ref=attr(cell,'r'),m=ref.match(/^([A-Z]+)(\d+)$/);if(!m)continue;let col=0;for(const ch of m[1])col=col*26+ch.charCodeAt(0)-64;const row=Number(m[2]),type=attr(cell,'t'),v=by(cell,'v')[0]?.textContent;let value=type==='s'?shared[Number(v)]||'':type==='inlineStr'?text(cell):v||'';if(!value&&by(cell,'f').length)value='='+by(cell,'f')[0].textContent;if(!value)continue;cells.push({row,col,value});maxRow=Math.max(maxRow,row);maxCol=Math.max(maxCol,col);}
   if(Math.ceil(maxRow/24)*Math.ceil(maxCol/6)>MAXP-out.length)throw Error('Excelの使用範囲が大きすぎます。60ページ以内の範囲をPDFにして取り込んでください');
   for(let r=1;r<=Math.max(1,maxRow);r+=24)for(let k=1;k<=Math.max(1,maxCol);k+=6){const c=canvas(1680,1200),ctx=c.getContext('2d');ctx.font='bold 26px sans-serif';ctx.fillText(attr(sheet,'name')+' ／ 行'+r+'〜'+(r+23)+'・列'+k+'〜'+(k+5),35,25);ctx.font='19px sans-serif';for(let i=0;i<=24;i++){ctx.beginPath();ctx.moveTo(35,90+i*43);ctx.lineTo(1645,90+i*43);ctx.strokeStyle='#cbd3dc';ctx.stroke();}for(let i=0;i<=6;i++){ctx.beginPath();ctx.moveTo(35+i*268,90);ctx.lineTo(35+i*268,1122);ctx.stroke();}for(const cell of cells)if(cell.row>=r&&cell.row<r+24&&cell.col>=k&&cell.col<k+6){const x=41+(cell.col-k)*268,y=99+(cell.row-r)*43;ctx.save();ctx.beginPath();ctx.rect(x,y,254,32);ctx.clip();ctx.fillText(cell.value,x,y);ctx.restore();}out.push(await page(c));progress('Excelを簡易変換中 '+out.length+'ページ');await sleep();}
  }return out;
 }
 // Work in slide points. Keep table coordinates relative to their frame.
 const children=(n,k)=>Array.from(n?.children||[]).filter(a=>a.localName===k);
 const one=(n,k)=>children(n,k)[0];
 const num=(n,k,f=0)=>Number(n?.getAttribute(k)??f);
 const pt=(n,k,f=0)=>num(n,k,f*12700)/12700;
 function slidePainter(ctx,z,theme,defaults){
  const colors={dk1:'000000',lt1:'FFFFFF',dk2:'24384B',lt2:'EEEEEE'};
  for(const n of theme?.children||[]){
   const v=n.children[0];colors[n.localName]=attr(v,'lastClr')||attr(v,'val');
  }
  function color(node,fallback){
   const c=one(node,'solidFill')?.children[0],v=attr(c,'val');
   if(!v)return fallback;
   const hex=c.localName==='schemeClr'?colors[({bg1:'lt1',bg2:'lt2',tx1:'dk1',tx2:'dk2'})[v]||v]:v;
   if(!/^[0-9a-f]{6}$/i.test(hex))return fallback;
   const mod=num(one(c,'lumMod'),'val',100000)/100000,off=num(one(c,'lumOff'),'val')/100000;
   return '#'+hex.match(/../g).map(s=>Math.min(255,Math.max(0,Math.round(parseInt(s,16)*mod+255*off))).toString(16).padStart(2,'0')).join('');
  }
  function drawText(body,box,W,H,cell=false){
   if(!body||!W||!H)return;
   const pr=one(body,'bodyPr'),m=cell?box:pr;
   const margin=(k,f)=>Math.max(0,pt(m,cell?'mar'+k.toUpperCase():k+'Ins',f));
   const left=Math.min(W*.13,margin('l',7.2)),right=Math.min(W*.13,margin('r',7.2));
   const top=Math.min(H*.08,margin('t',3.6)),bottom=Math.min(H*.08,margin('b',3.6));
   const width=W-left-right,lines=[];
   ctx.save();ctx.beginPath();ctx.rect(0,0,W,H);ctx.clip();ctx.textBaseline='alphabetic';
   for(const p of children(body,'p')){
    const pp=one(p,'pPr'),lvl='lvl'+(num(pp,'lvl')+1)+'pPr';
    const def=one(pp,'defRPr')||one(one(one(body,'lstStyle'),lvl),'defRPr')||one(one(defaults,lvl),'defRPr');
    const base=num(def,'sz',1800)/100,align=attr(pp,'algn')||'l';
    const spacing=(k,size,f)=>{const el=one(pp,k)?.children[0];return !el?f:el.localName==='spcPts'?num(el,'val')/100:size*num(el,'val')/100000};
    let parts=[],length=0,size=0,first=true;
    const indent=()=>Math.min(width*.8,Math.max(0,pt(pp,'marL')+(first?pt(pp,'indent'):0)));
    function flush(){
     const fs=size||num(one(p,'endParaRPr'),'sz',base*100)/100;
     const line=fs*1.1;
     lines.push({parts,length,align,indent:indent(),height:Math.max(fs,spacing('lnSpc',line,line)),before:first&&lines.length?spacing('spcBef',fs,0):0,after:0});
     parts=[];length=size=0;first=false;
    }
    for(const run of p.children){
     if(run.localName==='br'){flush();continue}
     const str=one(run,'t')?.textContent;if(!str)continue;
     const rp=one(run,'rPr'),fs=num(rp,'sz',base*100)/100;
     const font=(num(rp,'i')?'italic ':'')+(num(rp,'b',num(def,'b'))?'bold ':'')+fs+'px "Yu Gothic","Meiryo UI","Noto Sans CJK JP",sans-serif';
     const fill=color(rp,color(def,'#111111'));
     ctx.font=font;
     for(const ch of str){
      if(ch==='\t'){
       const step=Math.max(1,pt(pp,'defTabSz',72));
       const stop=children(one(pp,'tabLst'),'tab').map(t=>pt(t,'pos')).find(x=>x>length);
       length=stop||(Math.floor(length/step)+1)*step;
       parts.push({font,fill,str:'',x:length});continue;
      }
      const advance=ctx.measureText(ch).width;
      if(attr(pr,'wrap')!=='none'&&length&&length+advance>(width-indent())*(cell?1.18:1.045))flush();
      let last=parts.at(-1);
      if(!last||last.font!==font||last.fill!==fill){last={font,fill,str:'',x:length};parts.push(last)}
      last.str+=ch;size=Math.max(size,fs);length+=advance;
     }
    }
    flush();lines.at(-1).after=spacing('spcAft',base,0);
   }
   const total=lines.reduce((s,l)=>s+l.before+l.height+l.after,0);
   const scale=Math.min(1,(H-top-bottom)/(total||1)),free=H-top-bottom-total*scale;
   const anchor=attr(m,'anchor')||(cell?'ctr':'t');
   let y=top+free*(anchor==='ctr'?.5:anchor==='b'?1:0);
   for(const line of lines){
    y+=line.before*scale;
    const avail=width-line.indent,sx=Math.min(1,avail/(line.length||1)),dx=(avail-line.length*sx)*(line.align==='ctr'?.5:line.align==='r'?1:0);
    ctx.save();ctx.translate(left+line.indent+dx,y+line.height*scale*.82);ctx.scale(sx,scale);
    for(const part of line.parts){ctx.font=part.font;ctx.fillStyle=part.fill;if(part.str)ctx.fillText(part.str,part.x,0)}
    ctx.restore();y+=(line.height+line.after)*scale;
   }
   ctx.restore();
  }
  function table(tbl,w,h){
   const rows=children(tbl,'tr'),cols=children(one(tbl,'tblGrid'),'gridCol');
   function edges(items,k,span){
    const total=items.reduce((s,n)=>s+num(n,k),0)||1,a=[0];
    for(const n of items)a.push(a.at(-1)+span*num(n,k)/total);
    return a;
   }
   const xs=edges(cols,'w',w),ys=edges(rows,'h',h);
   rows.forEach((row,i)=>children(row,'tc').forEach((tc,j)=>{
    if(num(tc,'hMerge')||num(tc,'vMerge')||j>=cols.length)return;
    const cw=xs[Math.min(cols.length,j+num(tc,'gridSpan',1))]-xs[j],ch=ys[Math.min(rows.length,i+num(tc,'rowSpan',1))]-ys[i];
    const pr=one(tc,'tcPr');
    ctx.save();ctx.translate(xs[j],ys[i]);
    ctx.fillStyle=color(pr,'#ffffff');ctx.fillRect(0,0,cw,ch);
    for(const [k,x,y,u,v] of [['lnL',0,0,0,ch],['lnT',0,0,cw,0],['lnR',cw,0,cw,ch],['lnB',0,ch,cw,ch]]){
     const line=one(pr,k);if(one(line,'noFill'))continue;
     ctx.strokeStyle=color(line,'#555555');ctx.lineWidth=pt(line,'w',.8);
     ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
    }
    drawText(one(tc,'txBody'),pr,cw,ch,true);ctx.restore();
   }));
  }
  const placeholders=new Map();
  async function draw(tree,rels,layout=false){
   for(const node of tree?.children||[]){
    const kind=node.localName;
    if(!['pic','grpSp','graphicFrame','sp','cxnSp'].includes(kind))continue;
    const ph=by(node,'ph')[0],idx=num(ph,'idx');
    const sp=one(node,'spPr')||one(node,'grpSpPr'),tr=one(sp,'xfrm')||one(node,'xfrm')||(ph&&placeholders.get(idx));
    if(layout&&ph){if(tr)placeholders.set(idx,tr);continue}
    if(!tr)continue;
    const off=one(tr,'off'),ext=one(tr,'ext'),w=pt(ext,'cx'),h=pt(ext,'cy');
    ctx.save();ctx.translate(pt(off,'x')+w/2,pt(off,'y')+h/2);ctx.rotate(num(tr,'rot')*Math.PI/10800000);
    ctx.scale(num(tr,'flipH')?-1:1,num(tr,'flipV')?-1:1);ctx.translate(-w/2,-h/2);
    if(kind==='grpSp'){
     const co=one(tr,'chOff'),ce=one(tr,'chExt');
     ctx.scale(w/(pt(ce,'cx')||w||1),h/(pt(ce,'cy')||h||1));ctx.translate(-pt(co,'x'),-pt(co,'y'));await draw(node,rels,layout);
    }else if(kind==='graphicFrame'){
     const tbl=by(node,'tbl')[0];if(tbl)table(tbl,w,h);
    }else if(kind==='pic'){
     const data=z[rels[attr(by(node,'blip')[0],'embed')]];
     if(data)try{
      const im=await bitmap(new Blob([data])),crop=by(node,'srcRect')[0],v=k=>num(crop,k)/100000;
      ctx.drawImage(im,v('l')*im.width,v('t')*im.height,(1-v('l')-v('r'))*im.width,(1-v('t')-v('b'))*im.height,0,0,w,h);
     }catch{ctx.fillStyle='#943';ctx.font='10px sans-serif';ctx.fillText('画像形式未対応',0,0)}
    }else{
     const fill=color(sp,null),ln=one(sp,'ln');
     if(fill){ctx.fillStyle=fill;ctx.fillRect(0,0,w,h)}
     if((ln||kind==='cxnSp')&&!one(ln,'noFill')){
      ctx.lineWidth=pt(ln,'w',1);ctx.strokeStyle=color(ln,'#333333');
      if(kind==='cxnSp'){ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(w,h);ctx.stroke()}else ctx.strokeRect(0,0,w,h);
     }
     drawText(one(node,'txBody'),null,w,h);
    }
    ctx.restore();
   }
  }
  return draw;
 }
 async function pptx(z,progress){const d=read(z,'ppt/presentation.xml');if(!d)throw Error('PowerPointを読み込めません');const size=by(d,'sldSz')[0],w=Number(attr(size,'cx'))||12192000,h=Number(attr(size,'cy'))||6858000,rels=relationships(z,'ppt/_rels/presentation.xml.rels','ppt'),slides=by(d,'sldId').map(n=>rels[n.getAttribute('r:id')||attr(n,'id')]).filter(Boolean),out=[];if(slides.length>MAXP)throw Error('スライドは60枚までです');
  const theme=read(z,'ppt/theme/theme1.xml'),defaults=by(d,'defaultTextStyle')[0];
  for(const f of slides){
   const doc=read(z,f);if(!doc)throw Error('スライドを取得できません');
   const scale=MAXSIDE/Math.max(w,h),c=canvas(Math.round(w*scale),Math.round(h*scale)),ctx=c.getContext('2d');
   ctx.scale(scale*12700,scale*12700);
   const draw=slidePainter(ctx,z,theme&&by(theme,'clrScheme')[0],defaults);
   const refs=file=>relationships(z,file.replace(/([^/]+)$/, '_rels/$1.rels'),file.slice(0,file.lastIndexOf('/')));
   const r=refs(f),layout=Object.values(r).find(name=>name.includes('/slideLayouts/')),base=layout&&read(z,layout);
   if(base)await draw(by(base,'spTree')[0],refs(layout),true);
   await draw(by(doc,'spTree')[0],r);
   out.push(await page(c));progress('PowerPointを簡易変換中 '+out.length+' / '+slides.length);await sleep();
  }return out;
 }
 async function convert(f,progress,options={}){const ext=f.name.split('.').pop().toLowerCase();if(['doc','xls','ppt'].includes(ext))throw Error('旧形式（.doc／.xls／.ppt）は直接変換できません。PDF、または新形式（.docx／.xlsx／.pptx）で保存して取り込んでください。');
  if(ext==='pdf'){const lib=await import('./vendor/pdf/pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc='./vendor/pdf/pdf.worker.min.mjs';const task=lib.getDocument({data:await f.arrayBuffer(),cMapUrl:'./vendor/pdf/cmaps/',cMapPacked:true,standardFontDataUrl:'./vendor/pdf/standard_fonts/',wasmUrl:'./vendor/pdf/wasm/',isEvalSupported:false});task.onPassword=()=>{task.destroy();};let doc;try{doc=await task.promise;}catch{throw Error('PDFを開けません。パスワード付きの場合は解除したPDFをご利用ください。');}try{if(doc.numPages>MAXP)throw Error('PDFは60ページまでです');const out=[];for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i),v=p.getViewport({scale:1}),scale=Math.min(2,MAXSIDE/Math.max(v.width,v.height)),view=p.getViewport({scale}),c=pdfCanvas(view);await p.render({canvasContext:c.getContext('2d'),viewport:view}).promise;const item=await page(c),tc=await p.getTextContent();item.text=tc.items.map(t=>t.str+(t.hasEOL?'\n':' ')).join('');if(options.oneNote)item.heading=pdfHeading(tc.items,v);item.paperWidthMm=v.width*25.4/72;item.paperHeightMm=v.height*25.4/72;out.push(item);c.width=1;c.height=1;p.cleanup();progress('PDFを画像に変換中 '+i+' / '+doc.numPages);await sleep();}return out;}finally{await task.destroy();}}
  if(['docx','xlsx','pptx'].includes(ext)){progress('Office簡易変換：図表・書式・改ページは完全再現できません。必ずプレビューを確認してください。');const z=unzip(new Uint8Array(await f.arrayBuffer()));return ext==='docx'?docx(z,progress,options):ext==='xlsx'?xlsx(z,progress):pptx(z,progress);}
  if(f.type.startsWith('image/')||['jpg','jpeg','png','webp','gif','bmp','heic','heif'].includes(ext)){const im=await bitmap(f),scale=Math.min(1,MAXSIDE/Math.max(im.width,im.height)),c=canvas(Math.ceil(im.width*scale),Math.ceil(im.height*scale));c.getContext('2d').drawImage(im,0,0,c.width,c.height);return [await page(c)];}throw Error('PDF・画像・DOCX・XLSX・PPTXを選んでください');
 }
 function titleCandidate(raw){
  const title=raw.replace(/[\u200b\ufeff]/g,'').replace(/\s+/g,' ').trim();
  const check=title.normalize('NFKC');
  if(!title||title.length>140||!/[a-z\p{L}\d]/iu.test(check))return '';
  if(/^(?:Microsoft\s*)?OneNote$|^(?:無題のページ|Untitled Page|ページ\s*\d+|Page\s*\d+|(?:p\.?\s*)?\d+(?:\s*\/\s*\d+)?)$|^https?:\/\//i.test(check))return '';
  if(/^(?:(?:\d{2,4}[年./-])?\d{1,2}[月./-]\d{1,2}日?\s*(?:\(?[月火水木金土日](?:曜日)?\)?)?\s*)?(?:(?:午前|午後|AM|PM)?\s*\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)?$/i.test(check))return '';
  return title;
 }
 function pdfHeading(items,v){
  const lines=[];
  for(const t of items){
   if(!t.str?.trim()||!t.transform)continue;
   const [x,y]=v.convertToViewportPoint(t.transform[4],t.transform[5]);
   const size=Math.abs(t.height)||Math.hypot(t.transform[2],t.transform[3])||10;
   if(y<0||y>v.height*.28||x<0||x>v.width)continue;
   let line=lines.find(r=>Math.abs(r.y-y)<Math.min(r.size,size)*.4);
   if(!line){line={y,size,runs:[]};lines.push(line)}
   line.size=Math.max(line.size,size);line.runs.push({x,s:t.str,w:t.width||0});
  }
  const candidates=[];
  for(const line of lines.sort((a,b)=>a.y-b.y)){
   let end=null,s='';
   for(const r of line.runs.sort((a,b)=>a.x-b.x)){
    const gap=end===null?0:r.x-end;
    if(gap>line.size*4&&s.trim())break;
    s+=(gap>line.size*.18?' ':'')+r.s;end=r.x+r.w;
   }
   const title=titleCandidate(s);
   if(title)candidates.push({title,size:line.size});
  }
  const first=candidates[0];
  if(!first)return '';
  return candidates.slice(1,3).find(c=>c.size>first.size*1.45)?.title||first.title;
 }
 function wordHeading(doc,body){
  const lines=body.split('\n').map(titleCandidate).filter(Boolean);
  for(const p of by(doc,'p').slice(0,6)){
   const style=attr(by(p,'pStyle')[0],'val');
   if(!/^(?:Title|PageTitle|タイトル|表題)$/i.test(style))continue;
   const title=titleCandidate(text(p));
   if(title&&lines.includes(title))return title;
  }
  return lines[0]||'';
 }
 function oneNoteText(doc){
  const body=by(doc,'body')[0];if(!body)throw Error('Word本文がありません。');
  const parts=[];
  function visit(n){
   if(n.nodeType!==1)return;
   const tag=n.localName;
   if(['del','moveFrom','instrText'].includes(tag))return;
   if(tag==='t'){parts.push(n.textContent);return}
   if(tag==='tab')parts.push('\t');
   if(tag==='br'||tag==='cr')parts.push('\n');
   for(const c of n.children)visit(c);
   if(tag==='p')parts.push('\n');
  }
  visit(body);
  const result=parts.join('').trim();
  if(!result)throw Error('文字がありません。手書き・画像はPDFで取り込んでください。');
  if(result.length>100000)throw Error('本文が10万文字を超えます。ページ単位で書き出してください。');
  return result;
 }
 async function oneNoteWord(file){
  const z=unzip(new Uint8Array(await file.arrayBuffer()));
  const doc=read(z,'word/document.xml');
  if(!doc)throw Error('OneNoteからWord文書として書き出してください。');
  const body=oneNoteText(doc);return {body,heading:wordHeading(doc,body)};
 }
 return {convert,oneNoteWord,oneNoteText};
})();
