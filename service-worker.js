const build='rc32.1',assets=["./ai-adapter.mjs", "./app.js", "./apple-touch-icon-precomposed.png", "./apple-touch-icon.png", "./body-editor.js", "./body-flow.js", "./calendar-sync.mjs", "./calendar.mjs", "./canvas.js", "./colors.js", "./writing-tools.js", "./drive-core.js", "./drive-sync.js", "./drive-ui.css", "./drive-ui.js", "./editing.js", "./favicon.svg", "./file-intake.js", "./icon.png", "./icons/icon-180.png", "./icons/icon-192.png", "./icons/icon-512.png", "./ics.mjs", "./import-documents.js", "./index.html", "./install.js", "./lib/audio-parts.mjs", "./lib/ocr.mjs", "./lib/summary.mjs", "./lib/transcribe.mjs", "./lists.js", "./live-transcription.js", "./manifest.webmanifest", "./media.js", "./meeting-catalog.js", "./meeting-presets.js", "./migration.js", "./objects.js", "./ocr/core/tesseract-core-lstm.wasm.js", "./ocr/core/tesseract-core-simd-lstm.wasm.js", "./ocr/core/tesseract-core-simd.wasm.js", "./ocr/core/tesseract-core.wasm.js", "./ocr/lang/eng.traineddata.gz", "./ocr/lang/jpn.traineddata.gz", "./ocr/tesseract.min.js", "./ocr/worker.min.js", "./ocr-assets.json", "./offline.html", "./offline.js", "./outlook-callback.html", "./outlook.mjs", "./paper-settings.js", "./pcm-recorder.js", "./photo-editor.js", "./planner-drive.mjs", "./planner-edit.mjs", "./planner-layout.mjs", "./planner.mjs", "./recognition.js", "./recordings.js", "./row-edit.js", "./start.js", "./styles.css", "./stylus.js", "./table-model.js", "./tables.js", "./task-callback.html", "./task-link.js", "./text-links.js", "./text-selection.js", "./vendor/fflate.js", "./vendor/mediabunny.mjs", "./vendor/pdf/cmaps/78-EUC-H.bcmap", "./vendor/pdf/cmaps/78-EUC-V.bcmap", "./vendor/pdf/cmaps/78-H.bcmap", "./vendor/pdf/cmaps/78-RKSJ-H.bcmap", "./vendor/pdf/cmaps/78-RKSJ-V.bcmap", "./vendor/pdf/cmaps/78-V.bcmap", "./vendor/pdf/cmaps/78ms-RKSJ-H.bcmap", "./vendor/pdf/cmaps/78ms-RKSJ-V.bcmap", "./vendor/pdf/cmaps/83pv-RKSJ-H.bcmap", "./vendor/pdf/cmaps/90ms-RKSJ-H.bcmap", "./vendor/pdf/cmaps/90ms-RKSJ-V.bcmap", "./vendor/pdf/cmaps/90msp-RKSJ-H.bcmap", "./vendor/pdf/cmaps/90msp-RKSJ-V.bcmap", "./vendor/pdf/cmaps/90pv-RKSJ-H.bcmap", "./vendor/pdf/cmaps/90pv-RKSJ-V.bcmap", "./vendor/pdf/cmaps/Add-H.bcmap", "./vendor/pdf/cmaps/Add-RKSJ-H.bcmap", "./vendor/pdf/cmaps/Add-RKSJ-V.bcmap", "./vendor/pdf/cmaps/Add-V.bcmap", "./vendor/pdf/cmaps/Adobe-CNS1-0.bcmap", "./vendor/pdf/cmaps/Adobe-CNS1-1.bcmap", "./vendor/pdf/cmaps/Adobe-CNS1-2.bcmap", "./vendor/pdf/cmaps/Adobe-CNS1-3.bcmap", "./vendor/pdf/cmaps/Adobe-CNS1-4.bcmap", "./vendor/pdf/cmaps/Adobe-CNS1-5.bcmap", "./vendor/pdf/cmaps/Adobe-CNS1-6.bcmap", "./vendor/pdf/cmaps/Adobe-CNS1-UCS2.bcmap", "./vendor/pdf/cmaps/Adobe-GB1-0.bcmap", "./vendor/pdf/cmaps/Adobe-GB1-1.bcmap", "./vendor/pdf/cmaps/Adobe-GB1-2.bcmap", "./vendor/pdf/cmaps/Adobe-GB1-3.bcmap", "./vendor/pdf/cmaps/Adobe-GB1-4.bcmap", "./vendor/pdf/cmaps/Adobe-GB1-5.bcmap", "./vendor/pdf/cmaps/Adobe-GB1-UCS2.bcmap", "./vendor/pdf/cmaps/Adobe-Japan1-0.bcmap", "./vendor/pdf/cmaps/Adobe-Japan1-1.bcmap", "./vendor/pdf/cmaps/Adobe-Japan1-2.bcmap", "./vendor/pdf/cmaps/Adobe-Japan1-3.bcmap", "./vendor/pdf/cmaps/Adobe-Japan1-4.bcmap", "./vendor/pdf/cmaps/Adobe-Japan1-5.bcmap", "./vendor/pdf/cmaps/Adobe-Japan1-6.bcmap", "./vendor/pdf/cmaps/Adobe-Japan1-UCS2.bcmap", "./vendor/pdf/cmaps/Adobe-Korea1-0.bcmap", "./vendor/pdf/cmaps/Adobe-Korea1-1.bcmap", "./vendor/pdf/cmaps/Adobe-Korea1-2.bcmap", "./vendor/pdf/cmaps/Adobe-Korea1-UCS2.bcmap", "./vendor/pdf/cmaps/B5-H.bcmap", "./vendor/pdf/cmaps/B5-V.bcmap", "./vendor/pdf/cmaps/B5pc-H.bcmap", "./vendor/pdf/cmaps/B5pc-V.bcmap", "./vendor/pdf/cmaps/CNS-EUC-H.bcmap", "./vendor/pdf/cmaps/CNS-EUC-V.bcmap", "./vendor/pdf/cmaps/CNS1-H.bcmap", "./vendor/pdf/cmaps/CNS1-V.bcmap", "./vendor/pdf/cmaps/CNS2-H.bcmap", "./vendor/pdf/cmaps/CNS2-V.bcmap", "./vendor/pdf/cmaps/ETHK-B5-H.bcmap", "./vendor/pdf/cmaps/ETHK-B5-V.bcmap", "./vendor/pdf/cmaps/ETen-B5-H.bcmap", "./vendor/pdf/cmaps/ETen-B5-V.bcmap", "./vendor/pdf/cmaps/ETenms-B5-H.bcmap", "./vendor/pdf/cmaps/ETenms-B5-V.bcmap", "./vendor/pdf/cmaps/EUC-H.bcmap", "./vendor/pdf/cmaps/EUC-V.bcmap", "./vendor/pdf/cmaps/Ext-H.bcmap", "./vendor/pdf/cmaps/Ext-RKSJ-H.bcmap", "./vendor/pdf/cmaps/Ext-RKSJ-V.bcmap", "./vendor/pdf/cmaps/Ext-V.bcmap", "./vendor/pdf/cmaps/GB-EUC-H.bcmap", "./vendor/pdf/cmaps/GB-EUC-V.bcmap", "./vendor/pdf/cmaps/GB-H.bcmap", "./vendor/pdf/cmaps/GB-V.bcmap", "./vendor/pdf/cmaps/GBK-EUC-H.bcmap", "./vendor/pdf/cmaps/GBK-EUC-V.bcmap", "./vendor/pdf/cmaps/GBK2K-H.bcmap", "./vendor/pdf/cmaps/GBK2K-V.bcmap", "./vendor/pdf/cmaps/GBKp-EUC-H.bcmap", "./vendor/pdf/cmaps/GBKp-EUC-V.bcmap", "./vendor/pdf/cmaps/GBT-EUC-H.bcmap", "./vendor/pdf/cmaps/GBT-EUC-V.bcmap", "./vendor/pdf/cmaps/GBT-H.bcmap", "./vendor/pdf/cmaps/GBT-V.bcmap", "./vendor/pdf/cmaps/GBTpc-EUC-H.bcmap", "./vendor/pdf/cmaps/GBTpc-EUC-V.bcmap", "./vendor/pdf/cmaps/GBpc-EUC-H.bcmap", "./vendor/pdf/cmaps/GBpc-EUC-V.bcmap", "./vendor/pdf/cmaps/H.bcmap", "./vendor/pdf/cmaps/HKdla-B5-H.bcmap", "./vendor/pdf/cmaps/HKdla-B5-V.bcmap", "./vendor/pdf/cmaps/HKdlb-B5-H.bcmap", "./vendor/pdf/cmaps/HKdlb-B5-V.bcmap", "./vendor/pdf/cmaps/HKgccs-B5-H.bcmap", "./vendor/pdf/cmaps/HKgccs-B5-V.bcmap", "./vendor/pdf/cmaps/HKm314-B5-H.bcmap", "./vendor/pdf/cmaps/HKm314-B5-V.bcmap", "./vendor/pdf/cmaps/HKm471-B5-H.bcmap", "./vendor/pdf/cmaps/HKm471-B5-V.bcmap", "./vendor/pdf/cmaps/HKscs-B5-H.bcmap", "./vendor/pdf/cmaps/HKscs-B5-V.bcmap", "./vendor/pdf/cmaps/Hankaku.bcmap", "./vendor/pdf/cmaps/Hiragana.bcmap", "./vendor/pdf/cmaps/KSC-EUC-H.bcmap", "./vendor/pdf/cmaps/KSC-EUC-V.bcmap", "./vendor/pdf/cmaps/KSC-H.bcmap", "./vendor/pdf/cmaps/KSC-Johab-H.bcmap", "./vendor/pdf/cmaps/KSC-Johab-V.bcmap", "./vendor/pdf/cmaps/KSC-V.bcmap", "./vendor/pdf/cmaps/KSCms-UHC-H.bcmap", "./vendor/pdf/cmaps/KSCms-UHC-HW-H.bcmap", "./vendor/pdf/cmaps/KSCms-UHC-HW-V.bcmap", "./vendor/pdf/cmaps/KSCms-UHC-V.bcmap", "./vendor/pdf/cmaps/KSCpc-EUC-H.bcmap", "./vendor/pdf/cmaps/KSCpc-EUC-V.bcmap", "./vendor/pdf/cmaps/Katakana.bcmap", "./vendor/pdf/cmaps/NWP-H.bcmap", "./vendor/pdf/cmaps/NWP-V.bcmap", "./vendor/pdf/cmaps/RKSJ-H.bcmap", "./vendor/pdf/cmaps/RKSJ-V.bcmap", "./vendor/pdf/cmaps/Roman.bcmap", "./vendor/pdf/cmaps/UniCNS-UCS2-H.bcmap", "./vendor/pdf/cmaps/UniCNS-UCS2-V.bcmap", "./vendor/pdf/cmaps/UniCNS-UTF16-H.bcmap", "./vendor/pdf/cmaps/UniCNS-UTF16-V.bcmap", "./vendor/pdf/cmaps/UniCNS-UTF32-H.bcmap", "./vendor/pdf/cmaps/UniCNS-UTF32-V.bcmap", "./vendor/pdf/cmaps/UniCNS-UTF8-H.bcmap", "./vendor/pdf/cmaps/UniCNS-UTF8-V.bcmap", "./vendor/pdf/cmaps/UniGB-UCS2-H.bcmap", "./vendor/pdf/cmaps/UniGB-UCS2-V.bcmap", "./vendor/pdf/cmaps/UniGB-UTF16-H.bcmap", "./vendor/pdf/cmaps/UniGB-UTF16-V.bcmap", "./vendor/pdf/cmaps/UniGB-UTF32-H.bcmap", "./vendor/pdf/cmaps/UniGB-UTF32-V.bcmap", "./vendor/pdf/cmaps/UniGB-UTF8-H.bcmap", "./vendor/pdf/cmaps/UniGB-UTF8-V.bcmap", "./vendor/pdf/cmaps/UniJIS-UCS2-H.bcmap", "./vendor/pdf/cmaps/UniJIS-UCS2-HW-H.bcmap", "./vendor/pdf/cmaps/UniJIS-UCS2-HW-V.bcmap", "./vendor/pdf/cmaps/UniJIS-UCS2-V.bcmap", "./vendor/pdf/cmaps/UniJIS-UTF16-H.bcmap", "./vendor/pdf/cmaps/UniJIS-UTF16-V.bcmap", "./vendor/pdf/cmaps/UniJIS-UTF32-H.bcmap", "./vendor/pdf/cmaps/UniJIS-UTF32-V.bcmap", "./vendor/pdf/cmaps/UniJIS-UTF8-H.bcmap", "./vendor/pdf/cmaps/UniJIS-UTF8-V.bcmap", "./vendor/pdf/cmaps/UniJIS2004-UTF16-H.bcmap", "./vendor/pdf/cmaps/UniJIS2004-UTF16-V.bcmap", "./vendor/pdf/cmaps/UniJIS2004-UTF32-H.bcmap", "./vendor/pdf/cmaps/UniJIS2004-UTF32-V.bcmap", "./vendor/pdf/cmaps/UniJIS2004-UTF8-H.bcmap", "./vendor/pdf/cmaps/UniJIS2004-UTF8-V.bcmap", "./vendor/pdf/cmaps/UniJISPro-UCS2-HW-V.bcmap", "./vendor/pdf/cmaps/UniJISPro-UCS2-V.bcmap", "./vendor/pdf/cmaps/UniJISPro-UTF8-V.bcmap", "./vendor/pdf/cmaps/UniJISX0213-UTF32-H.bcmap", "./vendor/pdf/cmaps/UniJISX0213-UTF32-V.bcmap", "./vendor/pdf/cmaps/UniJISX02132004-UTF32-H.bcmap", "./vendor/pdf/cmaps/UniJISX02132004-UTF32-V.bcmap", "./vendor/pdf/cmaps/UniKS-UCS2-H.bcmap", "./vendor/pdf/cmaps/UniKS-UCS2-V.bcmap", "./vendor/pdf/cmaps/UniKS-UTF16-H.bcmap", "./vendor/pdf/cmaps/UniKS-UTF16-V.bcmap", "./vendor/pdf/cmaps/UniKS-UTF32-H.bcmap", "./vendor/pdf/cmaps/UniKS-UTF32-V.bcmap", "./vendor/pdf/cmaps/UniKS-UTF8-H.bcmap", "./vendor/pdf/cmaps/UniKS-UTF8-V.bcmap", "./vendor/pdf/cmaps/V.bcmap", "./vendor/pdf/cmaps/WP-Symbol.bcmap", "./vendor/pdf/pdf.min.mjs", "./vendor/pdf/pdf.worker.min.mjs", "./vendor/pdf/standard_fonts/FoxitDingbats.pfb", "./vendor/pdf/standard_fonts/FoxitFixed.pfb", "./vendor/pdf/standard_fonts/FoxitFixedBold.pfb", "./vendor/pdf/standard_fonts/FoxitFixedBoldItalic.pfb", "./vendor/pdf/standard_fonts/FoxitFixedItalic.pfb", "./vendor/pdf/standard_fonts/FoxitSerif.pfb", "./vendor/pdf/standard_fonts/FoxitSerifBold.pfb", "./vendor/pdf/standard_fonts/FoxitSerifBoldItalic.pfb", "./vendor/pdf/standard_fonts/FoxitSerifItalic.pfb", "./vendor/pdf/standard_fonts/FoxitSymbol.pfb", "./vendor/pdf/standard_fonts/LiberationSans-Bold.ttf", "./vendor/pdf/standard_fonts/LiberationSans-BoldItalic.ttf", "./vendor/pdf/standard_fonts/LiberationSans-Italic.ttf", "./vendor/pdf/standard_fonts/LiberationSans-Regular.ttf", "./vendor/pdf/wasm/jbig2.wasm", "./vendor/pdf/wasm/jbig2_nowasm_fallback.js", "./vendor/pdf/wasm/openjpeg.wasm", "./vendor/pdf/wasm/openjpeg_nowasm_fallback.js", "./vendor/pdf/wasm/qcms_bg.wasm", "./vendor/pdf/wasm/quickjs-eval.js", "./vendor/pdf/wasm/quickjs-eval.wasm", "./view-state.js", "./voice/index.html", "./voice-link.js", "./wide-toolbar.js"];
const base=self.registration.scope,url=p=>new URL(p,base).href;
const name='ttnotes2-'+build+'-'+base,legacy='ttnotes2-rc4-'+base,flag=url('./__only');
const extras=p=>p.startsWith('./ocr/')||p.startsWith('./vendor/pdf/');
const main=assets.filter(p=>!extras(p));
const simd=()=>{try{return WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]))}catch{return false}};
const core='./ocr/core/tesseract-core-'+(simd()?'simd-':'')+'lstm.wasm.js';
const ocr=assets.filter(p=>p.startsWith('./ocr/')&&(!p.includes('/core/')||p===core));
const pdf=assets.filter(p=>p.startsWith('./vendor/pdf/'));
const key=p=>url(p)+'?v='+build;
async function stopped(c){return (await (await c.match(flag))?.text())==='true'}
async function store(c,p){
 const k=key(p);
 if(await c.match(k))return;
 const r=await fetch(k,{cache:'reload'});
 if(!r.ok)throw Error(p+' HTTP '+r.status);
 if(p==='./index.html'||p==='./body-editor.js'){
   if(!(await r.clone().text()).includes('tt-notes-2-'+build))throw Error('版が一致しません');
 }
 await c.put(k,r);
}
async function prepare(c,list,port){
 let count=0;
 for(let i=0;i<list.length;i+=6)await Promise.all(list.slice(i,i+6).map(async p=>{
   await store(c,p);
   port?.postMessage({progress:++count,total:list.length,file:p});
 }));
}
async function previous(){
 const names=await caches.keys();
 return names.filter(k=>k!==name&&k.startsWith('ttnotes2-rc')&&k.endsWith('-'+base));
}
self.oninstall=e=>e.waitUntil((async()=>{
 const c=await caches.open(name);
 const prior=(await previous()).pop();
 const old=prior?await caches.open(prior):null;
 const oldKey=p=>prior===legacy?url(p):url(p)+'?v='+prior.slice('ttnotes2-'.length,-base.length-1);
 if(old&&await stopped(old))throw Error('通信停止中');
 if(old&&await old.match(oldKey('./index.html'))){
   await prepare(c,main);
   for(const p of [...ocr,...pdf]){
     const r=await old.match(oldKey(p));if(r)await c.put(key(p),r);
   }
 }
 await self.skipWaiting();
})());
self.onactivate=e=>e.waitUntil((async()=>{
 await self.clients.claim();
 const c=await caches.open(name);
 if(await c.match(key('./index.html'))&&await c.match(key('./body-editor.js'))){
   const keys=new Set((await c.keys()).map(r=>r.url));
   if(main.every(p=>keys.has(key(p))))for(const prior of await previous())if(!await stopped(await caches.open(prior)))await caches.delete(prior);
 }
})());
self.onmessage=e=>{
 const port=e.ports[0];if(!port)return;
 e.waitUntil((async()=>{
  try{
   const c=await caches.open(name);
   if(e.data.type==='LOCAL_ONLY')await c.put(flag,new Response(String(e.data.value)));
   const localOnly=await stopped(c);
   if(e.data.type==='PREPARE'){
     if(localOnly)throw Error('通信停止中です');
     const {ocr:wantOCR=true,pdf:wantPDF=true}=e.data.value||{};
     await prepare(c,[...main,...(wantOCR?ocr:[]),...(wantPDF?pdf:[])],port);
   }
   const keys=new Set((await c.keys()).map(r=>r.url)),ready=list=>list.every(p=>keys.has(key(p)));
   port.postMessage({done:true,localOnly,appReady:ready(main),ocrReady:ready(ocr),pdfReady:ready(pdf)});
  }catch(err){port.postMessage({done:true,error:err.message})}
 })());
};
async function receiveShared(req){
 const id=crypto.randomUUID(),receipt=url('./__shared_inbox/'+id),paths=[];
 let cache;
 try{
  const form=await req.formData(),files=form.getAll('files');
  const str=k=>typeof form.get(k)==='string'?form.get(k):'';
  const text=[...new Set(['title','text','url'].map(str).filter(x=>x.trim()))].join('\n');
  if((!text&&!files.length)||text.length>500000||files.length>20||files.some(f=>!(f instanceof Blob)||!f.size||!/^image\/(jpeg|png|gif|webp|avif|heic|heif|bmp)$/i.test(f.type)))throw Error();
  cache=await caches.open('tt-notes-incoming');
  const record={text,files:[],created:Date.now()};
  for(const f of files){
   const path=receipt+'/'+paths.length;
   await cache.put(path,new Response(f,{headers:{'Content-Type':f.type}}));
   paths.push(path);record.files.push({path,name:f.name,type:f.type});
  }
  await cache.put(receipt,new Response(JSON.stringify(record)));
  return Response.redirect(url('./?shared='+id),303);
 }catch{
  if(cache)await Promise.allSettled(paths.map(p=>cache.delete(p)));
  return Response.redirect(url('./?share-error=1'),303);
 }
}
self.onfetch=e=>{
 if(e.request.method==='POST'&&e.request.url===url('./receive-share')){e.respondWith(receiveShared(e.request));return}
 const req=e.request;
 if(req.method!=='GET'||!req.url.startsWith(base)||req.headers.has('range'))return;
 const u=new URL(req.url),p='./'+(u.pathname.slice(new URL(base).pathname.length)||'index.html');
 if(!assets.includes(p)||u.searchParams.has('v')&&u.searchParams.get('v')!==build)return;
 e.respondWith((async()=>{
   const c=await caches.open(name),k=key(p),hit=await c.match(k);
   if(hit)return hit;
   if(await stopped(c))return Response.error();
   const r=await fetch(req);
   if(r.ok&&!r.redirected)try{await c.put(k,r.clone())}catch{}
   return r;
 })());
};
