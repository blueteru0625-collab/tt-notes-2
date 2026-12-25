window.SumiMedia=(()=>{
 const $=id=>document.getElementById(id),uid=()=>globalThis.crypto?.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=globalThis.crypto?.getRandomValues?crypto.getRandomValues(new Uint8Array(1))[0]%16:Math.random()*16|0;return(c==='x'?r:(r&3|8)).toString(16)}),MAX=32*1024*1024;let hooks,dbPromise,recording=null,starting=false,images=new Map(),renderToken=0,lastRenderKey=null,preview=[],pendingDocument=null,importMode='background';const players=new Set();
 const previewURLs=new Set();
 function previewURL(blob){const url=URL.createObjectURL(blob);previewURLs.add(url);return url;}
 function clearPreview(){for(const url of previewURLs)URL.revokeObjectURL(url);previewURLs.clear();$('document-preview').replaceChildren();}
 function db(){return dbPromise||=(new Promise((resolve,reject)=>{const r=indexedDB.open('TTNotes2Files',1);r.onupgradeneeded=()=>{r.result.createObjectStore('files',{keyPath:'id'});r.result.createObjectStore('recordings',{keyPath:'id'});r.result.createObjectStore('chunks',{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);}));}
 async function run(store,mode,action){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction(store,mode),r=action(t.objectStore(store));t.oncomplete=()=>resolve(r.result);t.onerror=()=>reject(t.error);});}
 const put=(store,v)=>run(store,'readwrite',s=>s.put(v)),get=(store,id)=>run(store,'readonly',s=>s.get(id)),all=store=>run(store,'readonly',s=>s.getAll()),del=(store,id)=>run(store,'readwrite',s=>s.delete(id));
 function status(s){$('media-status').textContent=s;}
 function offline(){return window.SumiOffline?.localOnly||!navigator.onLine;}
 function url(a){return '/api/files?note='+encodeURIComponent(a.noteId)+'&id='+encodeURIComponent(a.id);}
 async function storeFile(blob,name,kind,noteId){if(!blob.size)throw Error('音声・ファイルが空のため保存できません。録音の復旧を確認してください');if(blob.size>(kind==='audio'?AUDIO_LIMIT:MAX))throw Error(kind==='audio'?'音声は1ファイル128MBまでです':'資料は1ファイル32MBまでです');const a={id:uid(),noteId,name,type:blob.type||'application/octet-stream',size:blob.size,kind,createdAt:Date.now()};await put('files',{...a,blob,synced:false});return a;}
 async function file(a){const local=await get('files',a.id);if(local?.blob)return local.blob;if(offline())throw Error('このファイルは端末にありません。オンラインで「このメモを圏外用に保存」を実行してください');const r=await (window.TTDrive?.localRequest||fetch)(url(a));if(!r.ok)throw Error('ファイルを取得できません。元の端末で同期を完了してください');const blob=await r.blob();await put('files',{...a,blob,synced:true});return blob;}
 const uploads=new Map();
 async function upload(a,local,signal,onProgress=()=>{}){
  if(uploads.has(a.id)){await uploads.get(a.id);return;}
  const task=(async()=>{
   if(offline())throw Error('音声・資料の送信には通信が必要です。元のファイルは端末に残っています');
   if(!local.blob?.size)throw Error('録音データが空です。元の端末で再生または「録音を復旧」を確認してください');
   let uploadUrl;
   async function request(target,options){const r=await (window.TTDrive?.localRequest||fetch)(target,{...options,signal,redirect:'error',cache:'no-store'});let data;try{data=await r.json();}catch{throw Error('ログイン状態を確認してアプリを開き直してください。録音は端末に残っています');}if(!r.ok)throw Error(data.error||'録音の送信に失敗しました（HTTP '+r.status+'）。元の録音は端末に保存されています。');return data;}
   try{
    const session=await request(url(a),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'start',type:a.type,size:local.blob.size})});
    if(!session.uploadId||session.chunkSize!==6*1024*1024)throw Error('送信の準備に失敗しました');
    uploadUrl=url(a)+'&upload='+encodeURIComponent(session.uploadId);const parts=[];
    for(let offset=0;offset<local.blob.size;offset+=session.chunkSize){
     if(signal?.aborted)throw new DOMException('中止','AbortError');
     // ArrayBuffer avoids Safari Blob-body transfer issues; memory stays bounded.
     const body=await local.blob.slice(offset,offset+session.chunkSize).arrayBuffer();
     if(!body.byteLength)throw Error('音声を読み出せません。端末内の元の録音は保持しています');
     const part=await request(uploadUrl+'&part='+(parts.length+1),{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body});parts.push(part);
     onProgress(Math.min(offset+body.byteLength,local.blob.size),local.blob.size);
    }
    const result=await request(uploadUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'complete',parts})});
    if(!result.saved)throw Error('送信の完了を確認できませんでした');local.synced=true;await put('files',local);
   }catch(e){if(uploadUrl){const cleanup=new AbortController(),timer=setTimeout(()=>cleanup.abort(),10000);try{await (window.TTDrive?.localRequest||fetch)(uploadUrl,{method:'DELETE',signal:cleanup.signal,redirect:'error'});}catch{}finally{clearTimeout(timer);}}throw e;}
  })();uploads.set(a.id,task);try{await task;}finally{uploads.delete(a.id);}
 }
 async function sync(n,signal,onProgress=()=>{}){for(const a of n.attachments||[]){if(signal?.aborted)throw new DOMException('中止','AbortError');const local=await get('files',a.id);if(local&&!local.synced){onProgress(a.name,0,local.blob.size);await upload(a,local,signal,(done,total)=>onProgress(a.name,done,total));}}}
 async function prepareTranscription(a,signal,onProgress){const local=await get('files',a.id);if(!local?.blob)await file(a);}
 async function image(a){if(images.has(a.id))return images.get(a.id);const blob=await file(a),src=URL.createObjectURL(blob),im=new Image();try{await new Promise((resolve,reject)=>{im.onload=resolve;im.onerror=()=>reject(Error('画像を開けません'));im.src=src;});if(typeof im.decode==='function')await im.decode();}finally{URL.revokeObjectURL(src);}images.set(a.id,im);if(images.size>4)images.delete(images.keys().next().value);return im;}
 async function pageImages(p){const entries=[...(p?.background?[p.background]:[]),...(p?.objects||[])],out=new Map();for(const o of entries)if(o.asset)out.set(o.asset.id,await image(o.asset));return out;}
 function drawObject(ctx,object,picture){
  if(object.kind==='table'){window.SumiCanvas.drawTable(ctx,object);return;}
  if(!picture)return;
  ctx.save();
  ctx.translate((object.x||0)+object.w/2,(object.y||0)+object.h/2);
  ctx.rotate(object.rotation||0);
  ctx.drawImage(picture,-object.w/2,-object.h/2,object.w,object.h);
  ctx.restore();
 }
 function drawBackground(ctx,p,im,layer='all'){
  if(layer!=='objects'&&p.background)drawObject(ctx,p.background,im instanceof Map?im.get(p.background.asset.id):im);
  if(layer!=='background')for(const object of p.objects||[])drawObject(ctx,object,im instanceof Map?im.get(object.asset?.id):null);
 }
 let backgroundRenderKey=null,layeredAssets=null;
 function layerImages(page){
  const assets=new Map((page.objects||[]).filter(o=>o.asset).map(o=>[o.asset.id,o.asset]));
  const key=JSON.stringify([...assets.keys()].sort());
  if(layeredAssets?.page===page&&layeredAssets.key===key)return layeredAssets.images;
  const ready=new Map(),frame={page,key,images:ready,redraw:false};
  const previous=layeredAssets?.page===page?layeredAssets.images:null;
  layeredAssets=frame;
  for(const asset of assets.values()){
   const cached=previous?.get(asset.id)||images.get(asset.id);
   if(cached){ready.set(asset.id,cached);continue;}
   image(asset).then(picture=>{
    if(layeredAssets!==frame)return;
    ready.set(asset.id,picture);
    if(frame.redraw)return;
    frame.redraw=true;
    requestAnimationFrame(()=>{
     frame.redraw=false;
     if(layeredAssets===frame)hooks?.refreshLayers?.();
    });
   }).catch(e=>{if(layeredAssets===frame)status(e.message);});
  }
  return ready;
 }
 async function renderBackground(p,g,layered=false){
  const c=$('background-canvas'),ink=$('ink-canvas');
  if(!c||!ink)return;
  if(!layered)layeredAssets=null;
  const bodyView=typeof window.TTBody?.renderView==='function',query=$('search')?.value||'';
  if(bodyView)window.TTBody.renderView(p,g,query);
  const bodyTexts=(p?.texts||[]).filter(t=>t.id===window.SumiCanvas.bodyId);
  const skip=$('sheet-text-editor')?.dataset.textId,materials=layered?{background:p.background}:p;
  const key=JSON.stringify([p?.id,materials?.background,materials?.objects,bodyTexts,g,ink.width,ink.height,skip,query,layered]);
  if(backgroundRenderKey===key)return;
  backgroundRenderKey=key;
  const token=++renderToken;
  let objects=$('objects-canvas');
  if(!objects){objects=document.createElement('canvas');objects.id='objects-canvas';objects.setAttribute('aria-hidden','true');c.after(objects);}
  const clear=()=>{for(const layer of [c,objects]){layer.width=ink.width;layer.height=ink.height;layer.getContext('2d').clearRect(0,0,layer.width,layer.height);}};
  if(renderBackground.pageId!==p?.id){clear();renderBackground.pageId=p?.id;}
  if(!p){clear();return;}
  // Await assets before replacing the visible layers, so dragging never flashes a blank page.
  const paint=im=>{
   clear();const ctx=c.getContext('2d'),oc=objects.getContext('2d');
   for(const context of [ctx,oc])context.setTransform(c.width/g.w*g.zoom,0,0,c.height/g.h*g.zoom,-g.x*c.width/g.w*g.zoom,-g.y*c.height/g.h*g.zoom);
   drawBackground(ctx,materials,im,'background');
   if(!bodyView)window.SumiCanvas.drawTexts(ctx,{texts:bodyTexts},skip,query);
   drawBackground(oc,materials,im,'objects');
  };
  try{
   const im=await pageImages(materials);
   if(token!==renderToken)return;
   paint(im);
  }catch(e){
   if(token!==renderToken)return;
   backgroundRenderKey=null;paint(null);status(e.message);
  }
 }

 function wavHeader(size){const a=new ArrayBuffer(44),d=new DataView(a);const str=(o,s)=>[...s].forEach((c,i)=>d.setUint8(o+i,c.charCodeAt(0)));str(0,'RIFF');d.setUint32(4,size+36,true);str(8,'WAVE');str(12,'fmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,16000,true);d.setUint32(28,32000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);str(36,'data');d.setUint32(40,size,true);return a;}
 const MAX_RECORDING_MS=120*60*1000,AUDIO_LIMIT=128*1024*1024,TARGET_BPS=32000;
 function recordingFormat(mime){const type=mime.toLowerCase();return type.includes('mp4')?{extension:'m4a',label:'M4A'}:type.includes('ogg')?{extension:'ogg',label:'Ogg / Opus'}:{extension:'webm',label:'WebM / Opus'};}
 function createRecorder(stream){for(const mimeType of ['audio/mp4;codecs=mp4a.40.2','audio/mp4','audio/webm;codecs=opus','audio/ogg;codecs=opus']){if(!MediaRecorder.isTypeSupported(mimeType))continue;try{return new MediaRecorder(stream,{mimeType,audioBitsPerSecond:TARGET_BPS});}catch{}}throw Error('このブラウザは対応する圧縮録音形式を利用できません。Safari・Chrome・Edgeの新しいバージョンで開いてください');}
 function recordingLimit(elapsed,bytes){return elapsed>=MAX_RECORDING_MS?'120分に達したため自動停止しました':bytes>=120*1024*1024?'容量保護のため自動停止しました（120MB）':'';}
 function recordingButton(active){
  if($('recorder-session'))$('recorder-session').hidden=!active;
  const button=$('record-button');
  button.innerHTML='<span class="record-symbol" aria-hidden="true">'+(active?'■':'●')+'</span><span>'+(active?'停止<span class="record-save-suffix">・保存</span>':'録音')+'</span>';
  button.setAttribute('aria-label',active?'録音を停止して保存':'録音開始');
  button.classList.toggle('is-recording',active);
  $('record-pause').hidden=!active;
  $('record-pause').disabled=false;
  $('record-pause').textContent='一時停止';
 }
 function recordedMs(r,now=Date.now()){return (r.pausedAt||now)-r.session.startedAt-(r.pausedMs||0);}
 function pauseRecording(){const r=recording;if(!r||r.stopping)return;try{if(r.recorder.state==='recording'){r.recorder.requestData();r.recorder.pause();r.pausedAt=Date.now();r.live?.pause();$('record-pause').textContent='録音を再開';$('record-state').textContent='一時停止中 · 停止して保存、または再開できます';}else if(r.recorder.state==='paused'){r.recorder.resume();r.pausedMs=(r.pausedMs||0)+Date.now()-r.pausedAt;r.pausedAt=0;r.lastDataAt=Date.now();r.live?.resume();$('record-pause').textContent='一時停止';$('record-state').textContent='録音を再開しました';}}catch(e){status('一時停止・再開に失敗しました：'+e.message);}}
 function assembleRecording(session,chunks){const size=chunks.reduce((s,c)=>s+c.blob.size,0);return new Blob(session.kind==='compressed'?chunks.map(c=>c.blob):[wavHeader(size),...chunks.map(c=>c.blob)],{type:session.kind==='compressed'?session.mime:'audio/wav'});}
 async function finishSession(session){
  if(session.recoveredAssetId){status('中断録音は既にメモへ追加済みです。再生できるか確認してください');return;}
  const chunks=(await run('chunks','readonly',s=>s.getAll(IDBKeyRange.bound(session.id+'-',session.id+'-\uffff')))).sort((a,b)=>a.index-b.index);
  if(!chunks.length){throw Error('保存できる音声データがありません');}
  const blob=assembleRecording(session,chunks),n=hooks.find(session.noteId);if(!n)throw Error('録音先のメモを読み込んでから復旧してください');
  const incomplete=session.kind==='compressed'&&!session.completed;
  const name=incomplete?session.name.replace(/\.(m4a|webm|ogg)$/,'_中断.$1'):session.name;
  const a=await storeFile(blob,name,'audio',n.id);a.durationMs=session.durationMs||0;n.attachments||=[];n.attachments.push(a);
  const live=session.liveTranscript;
  let transcript=null;
  if(live?.segments?.length&&(n.transcripts?.length||0)<1000){
   transcript=window.SumiRecognition.normalizeTranscript({id:uid(),assetId:a.id,name:name+'（リアルタイム'+(live.partial?'・途中まで':'')+'）',model:live.model,segments:live.segments,updatedAt:Date.now()});
   if(transcript.segments?.length){n.transcripts||=[];n.transcripts.push(transcript);}else transcript=null;
  }
  await hooks.save(n);
  if(incomplete){session.recoveredAssetId=a.id;await put('recordings',session);}else{for(const c of chunks)await del('chunks',c.id);await del('recordings',session.id);}
  render();if(transcript)hooks.liveTranscriptSaved?.(n,a,transcript);
  status(incomplete?'中断データをメモに追加しました。圧縮録音は正常に終了していない場合、再生できないことがあります。復旧用データは保持しています。':(session.stopReason?session.stopReason+'。':'')+'録音を'+(session.kind==='compressed'?recordingFormat(session.mime).label:'WAV')+'でメモに保存しました');
  return transcript;
 }
 async function stop(reason=''){
  const r=recording;if(!r||r.stopping)return;r.stopping=true;$('record-pause').disabled=true;clearInterval(r.timer);$('record-button').disabled=true;$('record-state').textContent='音声を保存しています…';if(reason)r.session.stopReason=reason;
  const durationMs=recordedMs(r);
  let timeout;
  try{
   const liveResult=r.live?.finish().catch(()=>null);
   if(r.recorder.state!=='inactive')r.recorder.stop();
   await Promise.race([r.done,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('録音の終了処理が完了しませんでした')),15000);})]);
   await r.queue;if(r.error)throw r.error;
   const live=await liveResult;
   if(live?.segments?.length)r.session.liveTranscript=live;
   r.session.durationMs=durationMs;r.session.completed=true;await put('recordings',r.session);
   const transcript=await finishSession(r.session);
   const message=transcript?(live.partial?'録音と途中までの文字起こしを保存しました。':'録音とリアルタイム文字起こしを保存しました。'):'録音を保存しました。 '+(live?.failureMessage||'リアルタイム認識の確定結果はありません。');
   r.liveUpdate?.({status:message,recent:'',interim:'',count:0});
  }catch(e){const message='録音保存を完了できませんでした。'+e.message+' 保存済み部分は「録音を復旧」から確認できます。';status(message);r.liveUpdate?.({status:message,recent:'',interim:'',count:0});}
  finally{clearTimeout(timeout);r.live?.cancel();r.stream.getTracks().forEach(t=>t.stop());await r.wake?.release().catch(()=>{});recording=null;$('record-button').disabled=false;recordingButton(false);$('record-state').textContent='録音停止';$('recover-recordings').hidden=false;}
 }
 async function start(liveConfig=null){
  if(starting)return;if(recording){if(!liveConfig)await stop();return;}
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){const message='録音にはHTTPS接続とMediaRecorder対応ブラウザが必要です。';status(message);liveConfig?.onUpdate({status:message,recent:'',interim:'',count:0});return;}
  const n=hooks.current();let stream,live;starting=true;$('record-button').disabled=true;
  try{
   if(liveConfig){
    try{live=window.SumiLive.create(liveConfig);}catch(e){liveConfig.onUpdate({status:e.message+' 通常の録音を開始します。',recent:'',interim:'',count:0});}
   }
   stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
   const recorder=createRecorder(stream),mime=recorder.mimeType,format=recordingFormat(mime),session={id:uid(),kind:'compressed',mime,noteId:n.id,name:'録音_'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+format.extension,startedAt:Date.now(),completed:false};
   await put('recordings',session);
   const r=recording={session,stream,recorder,live,liveUpdate:liveConfig?.onUpdate,index:0,bytes:0,lastDataAt:Date.now(),queue:Promise.resolve(),stopping:false};
   let resolveDone;r.done=new Promise(resolve=>{resolveDone=resolve;});
   recorder.ondataavailable=e=>{if(!e.data?.size)return;const blob=e.data,index=r.index++;r.bytes+=blob.size;r.lastDataAt=Date.now();r.queue=r.queue.then(()=>put('chunks',{id:session.id+'-'+index,session:session.id,index,blob})).catch(err=>{r.error=err;stop('端末への一時保存に失敗したため停止しました');});const reason=recordingLimit(recordedMs(r),r.bytes);if(reason)stop(reason);};
   recorder.onstop=()=>{resolveDone();if(!r.stopping)stop(r.session.stopReason||'マイク入力が終了したため停止しました');};
   recorder.onerror=e=>{r.session.stopReason='録音エラーにより停止しました：'+(e.error?.message||'音声入力を確認してください');stop(r.session.stopReason);};
   recorder.start(5000);
   void live?.attach(stream);
   r.timer=setInterval(()=>{const elapsed=recordedMs(r),seconds=Math.floor(elapsed/1000);$('record-state').textContent=(r.pausedAt?'一時停止中 ':'録音中 ')+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' / 120分 · '+(r.bytes/1024/1024).toFixed(1)+' MB · '+format.label+' ／ '+(n.title||'無題');const reason=recordingLimit(elapsed,r.bytes);if(reason)stop(reason);else if(!r.pausedAt&&Date.now()-r.lastDataAt>30000)status('音声データの受信を待っています。マイクや画面ロックの状態を確認してください。');},1000);
   try{r.wake=await navigator.wakeLock?.request('screen');}catch{}
   if(recording!==r||r.stopping){await r.wake?.release().catch(()=>{});return;}
   const track=stream.getAudioTracks()[0];track.onended=()=>stop('マイク入力が終了したため停止しました');track.onmute=()=>status('マイク入力が一時停止しています。録音中表示だけで判断せず、入力状態を確認してください。');
   recordingButton(true);$('record-state').textContent='録音中 · '+format.label;
   status('最大120分の圧縮録音。画面を開いたままご利用ください。'+(r.wake?'画面の自動消灯を抑止しています。':'画面の自動消灯を抑止できません。端末の自動ロック設定を確認してください。'));
  }catch(e){live?.cancel();stream?.getTracks().forEach(t=>t.stop());recording=null;const message=e.name==='NotAllowedError'?'マイクの使用が許可されていません。ブラウザの設定を確認してください。':e.message;status(message);liveConfig?.onUpdate({status:message,recent:'',interim:'',count:0});}
  finally{starting=false;$('record-button').disabled=false;}
 }
 async function render(){const n=hooks.current(),list=$('attachment-list'),key=n?.id+':'+(n?.attachments||[]).map(a=>a.id+':'+(a.deletedAt||0)+':'+a.name).join(',');if(key===lastRenderKey)return;lastRenderKey=key;for(const p of players){p.audio.pause();p.audio.removeAttribute('src');URL.revokeObjectURL(p.src);}players.clear();list.replaceChildren();const audioList=$('audio-sources'),trash=$('audio-trash');audioList.replaceChildren();trash.replaceChildren();let audioCount=0,trashCount=0;$('attachment-count').textContent=(n?.attachments||[]).filter(a=>a.kind!=='audio'&&a.kind!=='background'&&!a.deletedAt).length+' ファイル';for(const a of n?.attachments||[]){if(a.kind==='background')continue;if(a.deletedAt){if(a.kind==='audio'){trashCount++;const line=document.createElement('div');line.className='attachment-row deleted-recording';line.dataset.assetId=a.id;const label=document.createElement('span');label.textContent=a.name;const restore=document.createElement('button');restore.textContent='元に戻す';restore.className='secondary-small';restore.onclick=async()=>{try{delete a.deletedAt;await hooks.save(n);render();}catch(e){status(e.message);}};line.append(label,restore);trash.append(line);}continue;}const row=document.createElement('div');row.className=a.kind==='audio'?'attachment-row recording-card':'attachment-row';row.dataset.assetId=a.id;const title=document.createElement('span');title.className='recording-title';title.textContent=a.name+'（'+(a.size/1024/1024).toFixed(1)+' MB'+(a.durationMs?' · '+Math.floor(a.durationMs/60000)+'分'+Math.floor(a.durationMs/1000)%60+'秒':'')+'）';const download=document.createElement('button');download.className='secondary-small';download.textContent='音声を保存';if(a.kind!=='audio')download.textContent='ファイルを保存';download.onclick=async()=>{try{hooks.saveFile(await file(a),a.name);}catch(e){status(e.message);}};row.append(title,download);if(a.kind==='audio'){const transcribe=document.createElement('button');transcribe.className='secondary-small';transcribe.textContent='文字起こし';transcribe.dataset.transcribe=a.id;transcribe.onclick=()=>hooks.transcribe(n,a);row.append(transcribe);const remove=document.createElement('button');remove.textContent='削除';remove.className='secondary-small delete-recording';remove.onclick=async()=>{if(hooks.transcribing?.(a.id)){status('文字起こしを中止してから削除してください');return;}if(!confirm('この録音を一覧から削除しますか？文字起こし結果は残ります。「削除した録音」から元に戻せます。'))return;try{a.deletedAt=Date.now();await hooks.save(n);render();status('録音を削除しました。「削除した録音」から元に戻せます');}catch(e){status(e.message);}};row.append(remove);const play=document.createElement('button');play.className='secondary-small';play.textContent='▶ 再生';play.onclick=async()=>{
 play.disabled=true;const noteId=n.id;
 try{const blob=await file(a);if(hooks.current()?.id!==noteId)return;
 const audio=document.createElement('audio');audio.controls=true;audio.preload='metadata';audio.setAttribute('aria-label',a.name+'の再生');
 const src=URL.createObjectURL(blob);audio.src=src;players.add({audio,src});
 const controls=document.createElement('div');controls.className='attachment-player';controls.append(audio);
 for(const [label,seconds] of [['10秒戻る',-10],['30秒進む',30]]){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{if(Number.isFinite(audio.duration))audio.currentTime=Math.max(0,Math.min(audio.duration,audio.currentTime+seconds));};controls.append(b);}
 const speed=document.createElement('select');speed.setAttribute('aria-label','再生速度');for(const v of [.75,1,1.25,1.5,2]){const o=document.createElement('option');o.value=v;o.textContent=v+'倍速';o.selected=v===1;speed.append(o);}speed.onchange=()=>{audio.playbackRate=Number(speed.value);};controls.append(speed);
 audio.onplay=()=>{for(const p of players)if(p.audio!==audio)p.audio.pause();};audio.onerror=()=>status('この端末では音声を再生できません。「保存」でファイルを確認してください。');
 row.append(controls);play.remove();try{await audio.play();}catch{status('音声を読み込みました。プレーヤーの▶を押してください。');}
 }catch(e){status(e.message);play.disabled=false;}};const controlsMenu=document.createElement('details');controlsMenu.className='recording-more';const moreLabel=document.createElement('summary');moreLabel.textContent='録音の管理 ▾';controlsMenu.append(moreLabel,download,remove);const actions=document.createElement('div');actions.className='recording-main-actions';actions.append(play,transcribe,controlsMenu);row.append(actions);audioList.append(row);audioCount++;}else list.append(row);}if(!audioCount){const empty=document.createElement('p');empty.className='recording-empty';empty.textContent='録音はまだありません。上の赤い●で録音を開始できます。';audioList.append(empty);}$('audio-trash-details').hidden=!trashCount;$('audio-trash-details').querySelector('summary').textContent='削除済み録音（'+trashCount+'件）';hooks.recordingsRendered?.();}
 async function cacheNote(){const n=hooks.current();try{let i=0;for(const a of n.attachments||[]){await file(a);status('圏外用に保存中 '+(++i)+' / '+n.attachments.length);}status('このメモの資料・録音を端末に保存しました');}catch(e){status(e.message);}}
 async function bundle(){const n=structuredClone(hooks.current());try{status('PDF・資料・音声をまとめています…');const files={},folder=(n.title||'メモ').replace(/[\\/:*?"<>|]/g,'_').slice(0,60)+'/';files[folder+'メモ.pdf']=new Uint8Array(await (await hooks.pdf(n)).arrayBuffer());files[folder+'メモ.txt']=fflate.strToU8(n.body||'');files[folder+'手書き文字認識.txt']=fflate.strToU8(n.pages.map((p,i)=>(i+1)+'ページ\n'+(p.handwriting?.text??p.ocr?.text??'')).join('\n\n'));files[folder+'音声文字認識.txt']=fflate.strToU8((n.transcripts||[]).map(t=>t.name+'\n'+t.text).join('\n\n'));files[folder+'編集データ.json']=fflate.strToU8(JSON.stringify({format:'SumiNote',version:1,notes:[n]}));let size=0;for(const a of n.attachments||[]){const b=await file(a);size+=b.size;if(size>120*1024*1024)throw Error('一括保存は120MBまでです。各ファイルの保存をご利用ください');files[folder+(a.kind==='background'?'ページ画像/':'資料・録音/')+a.id.slice(0,8)+'_'+a.name.replace(/[\\/:*?"<>|]/g,'_')]=new Uint8Array(await b.arrayBuffer());}const zip=await new Promise((resolve,reject)=>fflate.zip(files,{level:0},(e,d)=>e?reject(e):resolve(d)));hooks.saveFile(new Blob([zip],{type:'application/zip'}),folder.slice(0,-1)+'.zip');status('ZIPを作成しました。展開するとPDF・画像・音声ファイルを開けます');}catch(e){status(e.message);}}
 function resizeCrop(c,edge,q){let l=c.x,r=c.x+c.w,t=c.y,b=c.y+c.h;if(edge.includes('w'))l=Math.max(0,Math.min(r-1,q[0]));if(edge.includes('e'))r=Math.min(100,Math.max(l+1,q[0]));if(edge.includes('n'))t=Math.max(0,Math.min(b-1,q[1]));if(edge.includes('s'))b=Math.min(100,Math.max(t+1,q[1]));return {x:l,y:t,w:r-l,h:b-t};}
 function cropControls(p,im){
  const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='トリミング';details.className='crop-tools';details.append(summary);const frame=document.createElement('div');frame.className='crop-frame';im.parentElement?.removeChild(im);frame.append(im);const rect=document.createElement('div');rect.className='crop-rect';frame.append(rect);const viewport=document.createElement('div');viewport.className='crop-viewport';viewport.append(frame);details.append(viewport);p.crop={x:0,y:0,w:100,h:100};const fields=document.createElement('div');fields.className='crop-fields';const inputs={},handles={};
  const redraw=()=>{const c=p.crop;Object.assign(rect.style,{left:c.x+'%',top:c.y+'%',width:c.w+'%',height:c.h+'%'});for(const k of ['x','y','w','h'])inputs[k].value=String(Math.round(c[k]*10)/10);for(const [edge,h] of Object.entries(handles)){const x=edge.includes('w')?c.x:edge.includes('e')?c.x+c.w:c.x+c.w/2,y=edge.includes('n')?c.y:edge.includes('s')?c.y+c.h:c.y+c.h/2;h.style.left='clamp(13px, '+x+'%, calc(100% - 13px))';h.style.top='clamp(13px, '+y+'%, calc(100% - 13px))';}};
  for(const [k,label] of [['x','左位置'],['y','上位置'],['w','幅'],['h','高さ']]){const l=document.createElement('label'),input=document.createElement('input');input.type='number';input.min=k==='w'||k==='h'?1:0;input.max=100;input.step=.1;l.textContent=label+' (%)';l.append(input);fields.append(l);inputs[k]=input;input.oninput=()=>{const c=p.crop;c[k]=Math.max(k==='w'||k==='h'?1:0,Math.min(100,Number(input.value)||0));c.x=Math.min(c.x,99);c.y=Math.min(c.y,99);c.w=Math.min(Math.max(1,c.w),100-c.x);c.h=Math.min(Math.max(1,c.h),100-c.y);redraw();};}
  const zoomTools=document.createElement('div');zoomTools.className='crop-zoom-tools';const zoomIn=document.createElement('button'),zoomOut=document.createElement('button'),zoomLabel=document.createElement('span'),panLabel=document.createElement('label'),pan=document.createElement('input');zoomIn.type=zoomOut.type='button';zoomIn.textContent='選択範囲を拡大';zoomOut.textContent='全体表示';zoomLabel.textContent='100%';pan.type='checkbox';panLabel.append(pan,document.createTextNode('表示を移動'));zoomTools.append(zoomIn,zoomOut,zoomLabel,panLabel);details.insertBefore(zoomTools,viewport);let zoom=1;const setZoom=value=>{zoom=value;frame.style.width=(zoom*100)+'%';viewport.classList.toggle('zoomed',zoom>1);zoomLabel.textContent=Math.round(zoom*100)+'%';requestAnimationFrame(()=>{viewport.scrollLeft=(p.crop.x+p.crop.w/2)/100*frame.offsetWidth-viewport.clientWidth/2;viewport.scrollTop=(p.crop.y+p.crop.h/2)/100*frame.offsetHeight-viewport.clientHeight/2;});};zoomIn.onclick=()=>setZoom(Math.min(8,Math.max(1,Math.min(90/p.crop.w,85/p.crop.h))));zoomOut.onclick=()=>{setZoom(1);pan.checked=false;frame.classList.remove('crop-pan');};pan.onchange=()=>frame.classList.toggle('crop-pan',pan.checked);
  let start,panStart;const point=e=>{const r=frame.getBoundingClientRect();return [Math.max(0,Math.min(100,(e.clientX-r.left)/r.width*100)),Math.max(0,Math.min(100,(e.clientY-r.top)/r.height*100))];};frame.onpointerdown=e=>{if(e.button&&e.pointerType==='mouse')return;e.preventDefault();if(pan.checked){panStart={id:e.pointerId,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};frame.setPointerCapture(e.pointerId);return;}start=point(e);frame.setPointerCapture(e.pointerId);};frame.onpointermove=e=>{if(panStart?.id===e.pointerId){e.preventDefault();viewport.scrollLeft=panStart.left+panStart.x-e.clientX;viewport.scrollTop=panStart.top+panStart.y-e.clientY;return;}if(!start)return;const q=point(e);p.crop={x:Math.min(start[0],q[0],99),y:Math.min(start[1],q[1],99),w:Math.max(1,Math.abs(q[0]-start[0])),h:Math.max(1,Math.abs(q[1]-start[1]))};p.crop.w=Math.min(p.crop.w,100-p.crop.x);p.crop.h=Math.min(p.crop.h,100-p.crop.y);redraw();};frame.onpointerup=frame.onpointercancel=frame.onlostpointercapture=()=>{start=null;panStart=null;};for(const [edge,name] of [['nw','左上'],['n','上辺中央'],['ne','右上'],['e','右辺中央'],['se','右下'],['s','下辺中央'],['sw','左下'],['w','左辺中央']]){const h=document.createElement('button');h.type='button';h.className='crop-handle';h.dataset.edge=edge;h.setAttribute('aria-label',name+'を調整');h.title=name+'をドラッグして調整';handles[edge]=h;frame.append(h);let drag;h.onpointerdown=e=>{if(e.button&&e.pointerType==='mouse')return;e.preventDefault();e.stopPropagation();if(start)return;drag={id:e.pointerId,c:{...p.crop},point:point(e)};h.setPointerCapture(e.pointerId);};h.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;e.preventDefault();e.stopPropagation();const q=point(e),c=drag.c,x=edge.includes('w')?c.x:c.x+c.w,y=edge.includes('n')?c.y:c.y+c.h;p.crop=resizeCrop(c,edge,[x+q[0]-drag.point[0],y+q[1]-drag.point[1]]);redraw();};const end=e=>{if(!drag||drag.id!==e.pointerId)return;e.stopPropagation();if(e.type==='pointercancel')p.crop=drag.c;drag=null;redraw();};h.onpointerup=h.onpointercancel=h.onlostpointercapture=end;h.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const c=p.crop,x=edge.includes('w')?c.x:c.x+c.w,y=edge.includes('n')?c.y:c.y+c.h,step=e.shiftKey?5:1;p.crop=resizeCrop(c,edge,[x+(e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0),y+(e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0)]);redraw();};} const reset=document.createElement('button');reset.type='button';reset.textContent='全体に戻す';reset.onclick=()=>{p.crop={x:0,y:0,w:100,h:100};redraw();};const help=document.createElement('p');help.textContent='画像上をドラッグして範囲を指定し、四隅・各辺中央の丸いハンドルで微調整できます。「選択範囲を拡大」で最大8倍に拡大できます。「表示を移動」にチェックすると、画像をドラッグして表示位置を動かせます。';details.append(help,fields,reset);redraw();return details;
 }
 async function croppedPage(p){const r=p.crop;if(!r||r.x===0&&r.y===0&&r.w===100&&r.h===100)return p;const url=URL.createObjectURL(p.blob);try{const im=new Image();await new Promise((resolve,reject)=>{im.onload=resolve;im.onerror=()=>reject(Error('トリミング画像を読み込めませんでした'));im.src=url;});const c=document.createElement('canvas'),sx=Math.floor(im.naturalWidth*r.x/100),sy=Math.floor(im.naturalHeight*r.y/100);c.width=Math.max(1,Math.min(im.naturalWidth-sx,Math.round(im.naturalWidth*r.w/100)));c.height=Math.max(1,Math.min(im.naturalHeight-sy,Math.round(im.naturalHeight*r.h/100)));c.getContext('2d').drawImage(im,sx,sy,c.width,c.height,0,0,c.width,c.height);const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!blob)throw Error('トリミングに失敗しました');return {...p,sourceBlob:p.sourceBlob||p.blob,blob,width:c.width,height:c.height,paperWidthMm:p.paperWidthMm*r.w/100,paperHeightMm:p.paperHeightMm*r.h/100};}finally{URL.revokeObjectURL(url);}}
 async function documentSources(files){
  const sources=[];let size=0,count=0;
  function reserve(bytes){
   if(bytes>MAX)throw Error('資料は1ファイル32MBまでです');
   size+=bytes;count++;
   if(size>2*MAX||count>20)throw Error('一括取り込みは20ファイル・合計64MBまでです');
  }
  for(const file of files){
   if(!/\.zip$/i.test(file.name)){reserve(file.size);sources.push(file);continue;}
   if(file.size>MAX)throw Error('ZIPは1ファイル32MBまでです');
   const pdfs=fflate.unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{
    if(!/\.pdf$/i.test(entry.name)||entry.name.startsWith('__MACOSX/'))return false;
    reserve(entry.originalSize);return true;
   }});
   const entries=Object.entries(pdfs);
   if(!entries.length)throw Error('「'+file.name+'」にPDFが見つかりません');
   for(const [name,bytes] of entries)sources.push(new File([bytes],name.split('/').at(-1),{type:'application/pdf'}));
  }
  return sources;
 }
 async function choose(input){
  const files=Array.isArray(input)?input:input?[input]:[];
  if(!files.length)return;
  const note=hooks.current();
  if(!note){status('取り込み先のメモを開いてください');return;}
  const job={note,page:note.pages[note.pageIndex||0],mode:importMode,ready:false,accepting:false};
  pendingDocument=job;preview=[];clearPreview();
  const placement=$('document-placement'),dialog=$('document-dialog'),progress=$('document-progress');
  const confirm=$('accept-document');
  let layout=$('word-import-layout');
  if(!layout){
   const label=document.createElement('label');label.className='field-label';label.textContent='Wordの用紙';
   layout=document.createElement('select');layout.id='word-import-layout';
   for(const [value,text] of [['source','元の用紙サイズ・向き（A3横など）'],['a4','A4縦へ簡易変換・分割']]){
    const option=document.createElement('option');option.value=value;option.textContent=text;layout.append(option);
   }
   label.append(layout);placement.parentElement.before(label);
  }
  layout.parentElement.hidden=files.length!==1||!/\.docx$/i.test(files[0].name);
  layout.onchange=()=>{if(!job.accepting)choose(files);};
  placement.value='pages';
  let fit=$('document-paper-fit');
  if(!fit){
   const label=document.createElement('label');label.className='field-label';label.id='document-paper-fit-label';label.textContent='用紙サイズ';
   fit=document.createElement('select');fit.id='document-paper-fit';
   for(const [value,text] of [['keep','現在の用紙に合わせる'],['source','資料の縦横比に用紙を合わせる']]){
    const option=document.createElement('option');option.value=value;option.textContent=text;fit.append(option);
   }
   label.append(fit);placement.parentElement.after(label);
  }
  const asObjects=job.mode==='objects';
  placementControls(job,placement);
  fit.value='source';placement.parentElement.hidden=fit.parentElement.hidden=asObjects;
  confirm.textContent=asObjects?'配置確定':'取り込み確定';confirm.disabled=true;
  $('document-title').textContent=asObjects?'写真・PDFを貼付':'背景に資料を読み込む';
  $('document-placement-help').textContent=asObjects
   ?'貼り付けるページを選びます。「トリミング」で範囲を指定でき、配置後は図を選択して移動や拡大縮小ができます。'
   :'背景資料の上に書き込めます。一括の場合は、新しいページへファイル順に追加します。20ファイル・合計64MB・120ページまで。';
  if(!dialog.open)dialog.showModal();
  progress.textContent='端末内で変換しています…';
  try{
   const sources=await documentSources(files);
   const pages=[];
   for(const [i,file] of sources.entries()){
    if(pendingDocument!==job||!dialog.open)return;
    const prefix=sources.length>1?(i+1)+' / '+sources.length+' '+file.name+' · ':'';
    const converted=await SumiImport.convert(file,message=>{
     if(pendingDocument===job&&dialog.open)progress.textContent=prefix+message;
    },{wordLayout:layout.value||'source'});
    if(!converted.length)throw Error(file.name+'のページを取得できませんでした');
    if(pages.length+converted.length>120)throw Error('一括取り込みは120ページまでです');
    pages.push(...converted.map((page,index)=>({...page,file,number:index+1})));
   }
   if(pendingDocument!==job||!dialog.open)return;
   preview=pages;job.ready=true;
   placement.querySelector('[value="current"]').disabled=preview.length!==1||!job.page||!!job.page.background;
   const syncSelection=()=>{const count=$('document-preview').querySelectorAll('input[type=checkbox]:checked').length;placement.querySelector('[value=\"current\"]').disabled=count!==1||!job.page||!!job.page.background;if(!count||placement.querySelector('[value=\"current\"]').disabled&&placement.value==='current')placement.value='pages';if(asObjects)$('object-arrangement').hidden=count<2;confirm.disabled=!count;};
   for(const [i,page] of preview.entries()){
    const title=(sources.length>1?page.file.name+' · ':'')+page.number+'ページ';
    const im=document.createElement('img');im.src=previewURL(page.blob);im.alt=title+'の取り込みプレビュー';
    im.onerror=()=>{if(pendingDocument===job){progress.textContent='プレビューを表示できませんでした。資料を選び直してください。';job.ready=false;confirm.disabled=true;}};
    const label=document.createElement('label'),select=document.createElement('input');
    select.type='checkbox';select.onchange=syncSelection;select.checked=!asObjects||i===0;select.dataset.page=i;select.setAttribute('aria-label',title+'を選択');
    label.append(select,document.createTextNode(title));
    const card=document.createElement('div');card.className='document-page-card';
    const thumb=im.cloneNode();thumb.onerror=im.onerror;
    let crop=cropControls(page,im);card.append(label,thumb,crop);if(window.TTPhoto)card.append(window.TTPhoto.controls(page,im,out=>{const source=previewURL(out.blob);im.src=thumb.src=source;const next=cropControls(page,im);crop.replaceWith(next);crop=next;crop.open=true;}));$('document-preview').append(card);
   }
   const selectionBar=document.createElement('div');selectionBar.className='action-row document-select-all';for(const [caption,value] of [['すべて選択',true],['すべて解除',false]]){const b=document.createElement('button');b.type='button';b.className='secondary-small';b.textContent=caption;b.onclick=()=>{for(const check of $('document-preview').querySelectorAll('input[type=checkbox]'))check.checked=value;syncSelection();};selectionBar.append(b);}$('document-preview').prepend(selectionBar);
   progress.textContent=sources.length+'ファイル・'+preview.length+'ページ。確認して「'+confirm.textContent+'」を押してください。';
   confirm.disabled=false;
  }catch(e){if(pendingDocument===job&&dialog.open)progress.textContent=e.message;}
 }
 function arrangeDocuments(note,items,columns,start,percent=0){
  const draft=structuredClone(note),index=draft.pageIndex||0,root=draft.pages[index];
  const settings=SumiCanvas.settings(root.canvas),g=SumiCanvas.geometry(settings);
  const infinite=settings.mode==='infinite'&&settings.infiniteAxis!=='horizontal';
  const gap=12,width=(g.w-(columns-1)*gap)/columns;
  const added=[],ids=[];
  let target=root,y=g.y,first=-1;
  function nextSheet(){
   if(draft.pages.length+added.length>=300)throw Error('1メモは300ページまでです。選択枚数を減らしてください。');
   target={id:uid(),canvas:{...settings,x:0,y:0,zoom:1},objects:[],texts:[],strokes:[]};
   added.push(target);y=0;
  }
  if(start==='next')nextSheet();
  else if(start==='offset')y+=SumiCanvas.pageGeometry(root).h*percent/100;
  else if(start==='after'){
   const bottom=SumiCanvas.bounds({...root,strokes:root.strokes||[]}).bottom;
   if(bottom>0)y=Math.max(y,bottom+gap);
  }
  for(let i=0;i<items.length;i+=columns){
   const row=items.slice(i,i+columns).map(p=>{
    if(!(p.width>0&&p.height>0))throw Error('資料のサイズを取得できません。');
    const scale=Math.min(width/p.width,infinite?Infinity:g.h/p.height);
    return {w:p.width*scale,h:p.height*scale,asset:p.asset,sourceAsset:p.sourceAsset||null};
   });
   const height=Math.max(...row.map(o=>o.h));
   if((!infinite&&y+height>g.h+.001)||(target.objects?.length||0)+row.length>60)nextSheet();
   if(first<0)first=index+added.length;
   target.objects||=[];
   row.forEach((o,col)=>{
    const id=uid();
    if(first===index+added.length)ids.push(id);
    target.objects.push({...o,id,x:(target===root?g.x:0)+col*(width+gap)+(width-o.w)/2,y});
   });
   y+=height+gap;
  }
  draft.pages.splice(index+1,0,...added);draft.pageIndex=first;
  return {draft,ids};
 }
 function placementControls(job,placement){
  $('object-arrangement')?.remove();
  if(job.mode!=='objects')return;
  const box=document.createElement('div');box.id='object-arrangement';box.hidden=true;
  box.innerHTML='<div style="display:flex;gap:10px;flex-wrap:wrap"><label class="field-label">並べ方<select id="layout-columns"><option value="1">1列・横幅いっぱい</option><option value="2">2列・左から右へ</option><option value="0">重ねて配置（従来）</option></select></label><label class="field-label">開始位置<select id="layout-start"><option value="after">記入済み部分の下</option><option value="offset">現在の用紙の上から指定</option><option value="next">直後に新しい用紙を挿入</option></select></label></div><label hidden>上から <output>0%</output><input type="range" min="0" max="100" value="0" style="width:100%"></label><p class="feedback"></p>';
  placement.parentElement.after(box);
  const columns=$('layout-columns'),start=$('layout-start'),slider=box.querySelector('input');
  box.oninput=()=>{
   const manual=start.value==='offset';
   start.parentElement.hidden=columns.value==='0';
   slider.parentElement.hidden=!manual||columns.value==='0';
   box.querySelector('output').textContent=slider.value+'%';
   box.querySelector('p').textContent=columns.value==='0'?'同じ用紙に少しずつずらして配置します。':(manual?'指定位置のメモと重なる場合があります。':'')+'用紙に収まらない段は次の新しい用紙に配置します。縦長無限は下へ続きます。';
  };
  box.oninput();
 }
 async function accept(){
  const job=pendingDocument;
  if(!job?.ready||job.accepting)return;
  const {note:n,page,mode}=job;
  const asObjects=mode==='objects';
  const onCurrent=!asObjects&&$('document-placement').value==='current';
  const fitSource=!asObjects&&$('document-paper-fit').value==='source';
  const chosen=new Set([...$('document-preview').querySelectorAll('input:checked')].map(el=>Number(el.dataset.page)));
  let selected=preview.filter((_,i)=>chosen.has(i));
  const columns=asObjects&&selected.length>1?Number($('layout-columns').value):0;
  const start=columns&&$('layout-start').value,percent=columns&&Number($('object-arrangement').querySelector('input').value);
  const validTarget=()=>hooks.current()===n&&job===pendingDocument&&$('document-dialog').open&&
   (!(asObjects||onCurrent)||n.pages[n.pageIndex||0]===page);
  const checkLimits=()=>{
   if(!validTarget())throw Error('取り込み先のページを開き直してください');
   if(asObjects&&!columns&&(page.objects?.length||0)+selected.length>60)throw Error('画像と表は1ページ合計60個までです');
   if(onCurrent&&(selected.length!==1||!page||page.background))throw Error('今のシートには資料のないページに1枚だけ貼り付けられます');
   if(!asObjects&&!onCurrent&&n.pages.length+selected.length>300)throw Error('1メモは300ページまでです。別のメモに取り込んでください');
  };
  job.accepting=true;$('accept-document').disabled=true;
  const staged=[],pages=[];
  let committed=false;
  const store=async(blob,name,kind)=>{
   const asset=await storeFile(blob,name,kind,n.id);staged.push(asset);return asset;
  };
  try{
   if(!selected.length)throw Error('取り込むページを選択してください');
   checkLimits();
   $('document-progress').textContent='トリミングを適用しています…';
   selected=await Promise.all(selected.map(croppedPage));
   if(fitSource&&selected.some(p=>p.width/p.height<.1||p.width/p.height>10))throw Error('縦横比が極端です。切り抜く範囲を広げてください');
   for(const file of new Set(selected.map(p=>p.file)))await store(file,file.name,'source');
   for(const p of selected){
    const name=p.file.name+'_'+p.number;
    const a=await store(p.blob,name+'.png','background');
    if(p.sourceBlob)p.sourceAsset=await store(p.sourceBlob,name+'_全体.png','background');
    const canvas=SumiCanvas.settings(fitSource
     ?{orientation:p.width>p.height?'landscape':'portrait',aspect:p.width/p.height,paperWidthMm:p.paperWidthMm,paperHeightMm:p.paperHeightMm,lines:'none'}
     :{...page?.canvas,mode:'page',x:0,y:0,zoom:1});
    const {w,h}=SumiCanvas.geometry(canvas),scale=Math.min(w/p.width,h/p.height);
    pages.push({id:uid(),strokes:[],canvas,background:{asset:a,sourceAsset:p.sourceAsset||null,text:p.text||'',x:(w-p.width*scale)/2,y:(h-p.height*scale)/2,w:p.width*scale,h:p.height*scale}});
   }
   checkLimits();
   if((n.attachments?.length||0)+staged.length>1000)throw Error('添付ファイルが上限の1000件を超えます。別のメモに取り込んでください');
   if(columns){
    hooks.beforeMedia();
    const items=selected.map((p,i)=>({...pages[i].background,width:p.width,height:p.height}));
    const {draft,ids}=arrangeDocuments(n,items,columns,start,percent);
    draft.attachments=[...(draft.attachments||[]),...staged];
    const next=await hooks.commitDraft(n,draft);
    committed=true;job.ready=false;
    try{await job.onAccepted?.()}catch{}
    if(pendingDocument===job){$('document-dialog').close();preview=[];pendingDocument=null}
    if(hooks.current()===next){hooks.refresh();hooks.revealDocuments?.();hooks.selectObjects?.(ids)}
    status(selected.length+'枚を'+columns+'列に配置しました。');
    return;
   }
   if(asObjects)hooks.beforePageEdit?.(['objects']);
   else if(onCurrent)hooks.beforePageEdit?.(fitSource?['background','canvas']:['background']);
   const previous={attachments:n.attachments,updatedAt:n.updatedAt,objects:page?.objects,canvas:page?.canvas,background:page?.background};
   n.attachments=[...(n.attachments||[]),...staged];
   const insertedIds=[];
   let rollbackPages;
   if(asObjects){
    const g=SumiCanvas.geometry(page.canvas);
    page.objects=[...(page.objects||[])];
    for(const [i,p] of selected.entries()){
     const scale=Math.min(g.w/g.zoom*.55/p.width,g.h/g.zoom*.55/p.height);
     const id=uid();insertedIds.push(id);
     page.objects.push({id,asset:pages[i].background.asset,sourceAsset:pages[i].background.sourceAsset||null,x:g.x+40+i*24,y:g.y+60+i*24,w:p.width*scale,h:p.height*scale});
    }
   }else if(onCurrent){
    const p=selected[0];
    if(fitSource)page.canvas=SumiCanvas.settings({...page.canvas,orientation:p.width>p.height?'landscape':'portrait',aspect:p.width/p.height,paperWidthMm:p.paperWidthMm,paperHeightMm:p.paperHeightMm});
    const g=SumiCanvas.geometry(page.canvas),scale=Math.min(g.w/p.width,g.h/p.height);
    page.background={asset:pages[0].background.asset,sourceAsset:p.sourceAsset||null,text:p.text||'',x:g.x+(g.w-p.width*scale)/2,y:g.y+(g.h-p.height*scale)/2,w:p.width*scale,h:p.height*scale};
   }else rollbackPages=hooks.addPages(n,pages,job.mode==='onenote');
   try{await hooks.save(n);}
   catch(e){
    rollbackPages?.();n.attachments=previous.attachments;n.updatedAt=previous.updatedAt;
    if(page){page.objects=previous.objects;page.canvas=previous.canvas;page.background=previous.background;}
    throw e;
   }
   committed=true;job.ready=false;try{await job.onAccepted?.();}catch{}
   if(hooks.current()===n)hooks.refresh();
   render();
   if(pendingDocument===job){$('document-dialog').close();preview=[];pendingDocument=null;}
   if(insertedIds.length&&hooks.current()===n&&n.pages[n.pageIndex||0]===page)hooks.selectObjects?.(insertedIds);
   status(asObjects?'貼り付けました。オブジェクト選択で位置を調整できます。':'資料を背景に取り込みました。ペンで書き込めます。');
  }catch(e){
   if(!committed)await Promise.allSettled(staged.map(asset=>del('files',asset.id)));
   if(pendingDocument===job){
    $('document-progress').textContent=e.message;
    $('accept-document').disabled=committed;
   }
  }finally{
   job.accepting=false;
  }
 }
 async function clipboardImage(items){
  const supported=['image/png','image/jpeg','image/webp','image/gif','image/bmp'],candidates=[];
  for(const item of items||[])for(const type of item.types||[item.type])if(supported.includes(type))candidates.push({item,type});
  candidates.sort((a,b)=>supported.indexOf(a.type)-supported.indexOf(b.type));
  for(const {item,type} of candidates){const blob=item.getType?await item.getType(type):item;if(!blob?.size)continue;if(blob.size>MAX)throw Error('画像は32MBまでです');return blob;}
  return null;
 }
 async function pasteClipboardImage(){
  const note=hooks.current(),page=note?.pages[note.pageIndex||0];if(!note){status('取り込み先のメモを開いてください');return;}
  hooks.beforeMedia?.();
  const insert=async blob=>{if(hooks.current()!==note||note.pages[note.pageIndex||0]!==page){status('貼り付け先のページが変わりました。もう一度貼り付けてください');return;}importMode='objects';const ext={'image/jpeg':'jpg','image/webp':'webp','image/gif':'gif','image/bmp':'bmp'}[blob.type]||'png';await choose(new File([blob],'クリップボード.'+ext,{type:blob.type}));};
  let message='画像をコピーした後、下の欄に貼り付けてください。';
  if(navigator.clipboard?.read)try{const blob=await clipboardImage(await navigator.clipboard.read());if(blob){await insert(blob);return;}message='クリップボードに画像がありません。画像をコピーした後、下の欄に貼り付けてください。';}catch(e){message=e.message==='画像は32MBまでです'?e.message:'直接読み取れませんでした。下の欄に貼り付けてください。';}
  const dialog=document.createElement('dialog'),head=document.createElement('div'),title=document.createElement('h2'),close=document.createElement('button'),body=document.createElement('div'),help=document.createElement('p'),target=document.createElement('textarea');
  dialog.className='clipboard-image-dialog';head.className='dialog-head';body.className='dialog-body';title.textContent='クリップボードから図を貼り付け';close.type='button';close.textContent='キャンセル';help.textContent=message+' パソコンはCtrl＋V（Macは⌘＋V）、スマホは長押しで「貼り付け」を選びます。';help.setAttribute('role','status');target.rows=3;target.placeholder='ここに画像を貼り付け';target.setAttribute('aria-label','画像の貼り付け欄');head.append(title,close);body.append(help,target);dialog.append(head,body);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());close.onclick=()=>dialog.close();
  target.addEventListener('paste',async e=>{e.preventDefault();const files=[...(e.clipboardData?.files||[])];if(!files.length)for(const item of e.clipboardData?.items||[]){const file=item.getAsFile?.();if(file)files.push(file);}try{const blob=await clipboardImage(files);if(!dialog.open)return;if(!blob){help.textContent='画像が見つかりません。画像をコピーして、もう一度貼り付けてください。';return;}dialog.close();await insert(blob);}catch(error){help.textContent=error.message;}});
  dialog.showModal();target.focus();
 }
 function installImageSources(){const paste=$('paste-document'),menu=document.createElement('details'),summary=document.createElement('summary'),panel=document.createElement('div'),camera=document.createElement('button'),clipboard=document.createElement('button'),capture=document.createElement('input');menu.className='workspace-menu image-source-menu';summary.className='tool-btn';summary.textContent='図挿入 ▼';summary.setAttribute('aria-label','図挿入の方法を選択');panel.className='workspace-menu-panel';paste.before(menu);paste.textContent='ファイルから挿入';camera.type='button';camera.className='secondary-small';camera.textContent='カメラ撮影';clipboard.type='button';clipboard.className='secondary-small';clipboard.id='paste-clipboard-image';clipboard.textContent='クリップボードから貼り付け';clipboard.onclick=()=>{menu.open=false;pasteClipboardImage();};capture.type='file';capture.accept='image/*';capture.setAttribute('capture','environment');capture.hidden=true;capture.id='camera-file';panel.append(paste,clipboard,camera);menu.append(summary,panel,capture);paste.onclick=()=>{menu.open=false;pickDocument('objects');};capture.onchange=e=>{const f=e.target.files?.[0];e.target.value='';if(f){importMode='objects';choose(f);}};
  camera.onclick=async()=>{menu.open=false;importMode='objects';if(/iPad|iPhone|Android/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1)){capture.click();return;}if(!navigator.mediaDevices?.getUserMedia){capture.click();return;}
   const dialog=document.createElement('dialog'),head=document.createElement('div'),video=document.createElement('video'),snap=document.createElement('button'),cancel=document.createElement('button'),message=document.createElement('p');dialog.className='camera-dialog';head.className='dialog-head';snap.type=cancel.type='button';snap.className='primary-small';cancel.className='secondary-small';snap.textContent='撮影してトリミング';cancel.textContent='キャンセル';snap.disabled=true;video.autoplay=true;video.muted=true;video.playsInline=true;message.textContent='カメラへのアクセスを許可してください';head.append(snap,cancel);dialog.append(head,video,message);document.body.append(dialog);dialog.showModal();let stream=null,closed=false;const stop=()=>{closed=true;stream?.getTracks().forEach(t=>t.stop());dialog.remove();};dialog.addEventListener('close',stop);cancel.onclick=()=>dialog.close();try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});if(closed){stream.getTracks().forEach(t=>t.stop());return;}video.srcObject=stream;await video.play();snap.disabled=false;message.textContent='撮影後にトリミングしてから挿入できます';}catch(e){stream?.getTracks().forEach(t=>t.stop());message.textContent='カメラを利用できません。ブラウザのカメラ許可と接続を確認してください。';}
   snap.onclick=()=>{if(!video.videoWidth||!video.videoHeight)return;snap.disabled=true;const c=document.createElement('canvas');c.width=video.videoWidth;c.height=video.videoHeight;c.getContext('2d').drawImage(video,0,0);c.toBlob(blob=>{if(closed)return;if(!blob){snap.disabled=false;message.textContent='撮影できませんでした。再度お試しください';return;}dialog.close();importMode='objects';choose(new File([blob],'カメラ_'+new Date().toISOString().replace(/[:.]/g,'-')+'.jpg',{type:'image/jpeg'}));},'image/jpeg',.92);};
  };
 }
 async function changeBackground(){
  const n=hooks.current(),p=n?.pages[n.pageIndex||0],bg=p?.background;if(!bg)return;
  const dialog=document.createElement('dialog'),head=document.createElement('div'),title=document.createElement('h2'),close=document.createElement('button'),body=document.createElement('div'),save=document.createElement('button'),message=document.createElement('p');
  head.className='dialog-head';body.className='dialog-body';title.textContent='背景資料の変更';close.textContent='キャンセル';save.textContent='変更を保存';save.className='primary-small';save.disabled=true;head.append(title,close);body.append(message);dialog.append(head,body,save);document.body.append(dialog);dialog.showModal();close.onclick=()=>dialog.close();let imageURL;dialog.addEventListener('close',()=>{if(imageURL)URL.revokeObjectURL(imageURL);dialog.remove();});
  try{const source=bg.sourceAsset||bg.asset,blob=await file(source),im=new Image();imageURL=URL.createObjectURL(blob);await new Promise((resolve,reject)=>{im.onload=resolve;im.onerror=()=>reject(Error('画像を読み込めませんでした'));im.src=imageURL;});if(!dialog.open)return;
   const item={blob,width:im.naturalWidth,height:im.naturalHeight};const controls=cropControls(item,im);controls.open=true;body.append(controls);message.textContent='残す範囲を指定してください。手書き・文字の位置は変わりません。';save.disabled=false;
   save.onclick=async()=>{save.disabled=true;try{if(hooks.current()!==n||n.pages[n.pageIndex||0]!==p||p.background!==bg)throw Error('対象のページが変わりました。開き直してください');const out=await croppedPage(item),asset=await storeFile(out.blob,source.name+'_変更.png','background',n.id);if(hooks.current()!==n||n.pages[n.pageIndex||0]!==p||p.background!==bg)throw Error('対象のページが変わりました。開き直してください');hooks.beforePageEdit?.(['background']);n.attachments||=[];n.attachments.push(asset);const scale=Math.min(bg.w/out.width,bg.h/out.height);p.background={...bg,sourceAsset:source,asset,w:out.width*scale,h:out.height*scale};await hooks.save(n);hooks.refresh();dialog.close();}catch(e){message.textContent=e.message;save.disabled=false;}};
  }catch(e){message.textContent=e.message;}
 }
 async function editImage(object){
  const n=hooks.current(),p=n?.pages[n.pageIndex||0];if(!p?.objects?.includes(object)||!object.asset)return;hooks.beforeMedia?.();const originalAsset=object.asset;
  const dialog=document.createElement('dialog'),head=document.createElement('div'),body=document.createElement('div'),title=document.createElement('h2'),cancel=document.createElement('button'),save=document.createElement('button'),message=document.createElement('p');dialog.className='photo-edit-dialog';head.className='dialog-head';body.className='dialog-body';title.textContent='写真の編集';cancel.textContent='キャンセル';save.textContent='変更を保存';save.className='primary-small';save.disabled=true;save.type=cancel.type='button';head.append(title,cancel,save);body.append(message);dialog.append(head,body);document.body.append(dialog);dialog.showModal();cancel.onclick=()=>dialog.close();const urls=[];dialog.addEventListener('close',()=>{urls.forEach(u=>URL.revokeObjectURL(u));dialog.remove();});
  try{const blob=await file(originalAsset),image=new Image(),url=URL.createObjectURL(blob);urls.push(url);await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('写真を読み込めませんでした'));image.src=url;});if(!dialog.open)return;const item={blob,width:image.naturalWidth,height:image.naturalHeight};let crop=cropControls(item,image);crop.open=true;body.append(crop);if(window.TTPhoto)body.append(window.TTPhoto.controls(item,image,out=>{const nextURL=URL.createObjectURL(out.blob);urls.push(nextURL);image.src=nextURL;const next=cropControls(item,image);crop.replaceWith(next);crop=next;crop.open=true;}));save.disabled=false;
   save.onclick=async()=>{save.disabled=true;let staged;try{const valid=()=>hooks.current()===n&&n.pages[n.pageIndex||0]===p&&p.objects.includes(object)&&object.asset===originalAsset;if(!valid())throw Error('写真が更新されました。編集を開き直してください');const out=await croppedPage(item);if(out.blob===blob){dialog.close();return;}staged=await storeFile(out.blob,'写真_編集.png','background',n.id);if(!valid())throw Error('写真が更新されました。編集を開き直してください');const previous=structuredClone(object),attachments=n.attachments;hooks.beforePageEdit?.(['objects']);const scale=Math.min(object.w/out.width,object.h/out.height),w=out.width*scale,h=out.height*scale;Object.assign(object,{asset:staged,sourceAsset:object.sourceAsset||originalAsset,x:object.x+(object.w-w)/2,y:object.y+(object.h-h)/2,w,h});n.attachments=[...(n.attachments||[]),staged];try{await hooks.save(n);}catch(e){Object.assign(object,previous);n.attachments=attachments;throw e;}hooks.refresh();dialog.close();}catch(e){if(staged&&!n.attachments?.some(a=>a.id===staged.id))await del('files',staged.id).catch(()=>{});message.textContent=e.message;save.disabled=false;}};
  }catch(e){message.textContent=e.message;}
 }
 async function inspectBackground(){
  const n=hooks.current(),p=n?.pages[n.pageIndex||0],bg=p?.background;if(!bg){status('背景資料のあるページを開いてください');return;}hooks.beforeMedia?.();
  const dialog=document.createElement('dialog'),head=document.createElement('div'),body=document.createElement('div'),title=document.createElement('h2'),close=document.createElement('button'),message=document.createElement('p');dialog.className='background-inspector';head.className='dialog-head';body.className='dialog-body';title.textContent='背景資料を拡大・コピー';close.textContent='閉じる';head.append(title,close);dialog.append(head,body);document.body.append(dialog);dialog.showModal();close.onclick=()=>dialog.close();let sourceURL;dialog.addEventListener('close',()=>{if(sourceURL)URL.revokeObjectURL(sourceURL);dialog.remove();});
  try{const blob=await file(bg.asset),image=new Image();sourceURL=URL.createObjectURL(blob);await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('背景画像を読み込めませんでした'));image.src=sourceURL;});if(!dialog.open)return;
   const item={blob,width:image.naturalWidth,height:image.naturalHeight},crop=cropControls(item,image);crop.open=true;const actions=document.createElement('div'),copy=document.createElement('button'),insert=document.createElement('button');actions.className='action-row';copy.textContent='選択範囲を画像コピー';insert.textContent='選択範囲を図挿入';
   copy.onclick=()=>{const data=croppedPage(item).then(x=>x.blob);if(navigator.clipboard?.write&&typeof ClipboardItem!=='undefined')navigator.clipboard.write([new ClipboardItem({'image/png':data})]).then(()=>message.textContent='画像をコピーしました',()=>message.textContent='画像をコピーできません。「選択範囲を図挿入」を利用できます。');else message.textContent='このブラウザは画像コピーに対応していません。「選択範囲を図挿入」を利用できます。';};
   insert.onclick=async()=>{try{if(hooks.current()!==n)throw Error('メモを開き直してください');const out=await croppedPage(item);dialog.close();importMode='objects';await choose(new File([out.blob],'背景の切り抜き.png',{type:'image/png'}));}catch(e){message.textContent=e.message;}};actions.append(copy,insert);
   const pages=document.createElement('select'),pageCopy=document.createElement('button');pages.setAttribute('aria-label','背景のコピー先');const option=document.createElement('option');option.value='new';option.textContent='新しいページ';pages.append(option);for(const [i,page] of n.pages.entries())if(page!==p&&!page.background){const o=document.createElement('option');o.value=page.id;o.textContent=(i+1)+'ページ';pages.append(o);}pageCopy.textContent='背景を他ページへコピー';
   pageCopy.onclick=async()=>{pageCopy.disabled=true;try{if(hooks.current()!==n)throw Error('メモを開き直してください');const background=structuredClone(bg);if(pages.value==='new'){if(n.pages.length>=200)throw Error('ページ数の上限です');hooks.addPages(n,[{id:uid(),canvas:structuredClone(p.canvas),strokes:[],texts:[],objects:[],background}]);}else{const index=n.pages.findIndex(x=>x.id===pages.value);if(index<0||n.pages[index].background)throw Error('コピー先を選び直してください');await hooks.switchPage(index);hooks.beforePageEdit?.(['background']);const target=n.pages[index],g=SumiCanvas.geometry(target.canvas),scale=Math.min(g.w/background.w,g.h/background.h);target.background={...background,x:(g.w-background.w*scale)/2,y:(g.h-background.h*scale)/2,w:background.w*scale,h:background.h*scale};}await hooks.save(n);hooks.refresh();dialog.close();}catch(e){message.textContent=e.message;pageCopy.disabled=false;}};
   const text=document.createElement('textarea'),textTitle=document.createElement('h3'),copyText=document.createElement('button');textTitle.textContent='資料の文字情報';text.readOnly=true;text.value=bg.text||'';text.placeholder='文字情報がありません。スキャンPDF・写真は文字認識が必要です。';text.setAttribute('aria-label','背景資料の文字情報');copyText.textContent='テキストをコピー';copyText.onclick=async()=>{try{await navigator.clipboard.writeText(text.value.slice(text.selectionStart,text.selectionEnd)||text.value);message.textContent='テキストをコピーしました';}catch{text.focus();text.select();message.textContent='選択したテキストをコピーしてください';}};body.append(crop,actions,pages,pageCopy,textTitle,text,copyText,message);
  }catch(e){message.textContent=e.message;body.append(message);}
 }
 function installBackgroundMenu(){const load=$('document-import'),menu=document.createElement('details'),summary=document.createElement('summary'),panel=document.createElement('div');menu.id='background-menu';menu.className='workspace-menu';summary.textContent='背景資料 ▼';panel.className='workspace-menu-panel';load.textContent='読み込み';const action=load.onclick;load.onclick=()=>{menu.open=false;action();};const change=document.createElement('button'),remove=document.createElement('button');change.textContent='変更';change.dataset.action='change';remove.textContent='削除';remove.dataset.action='delete';change.className=remove.className='secondary-small';change.onclick=()=>{menu.open=false;changeBackground();};remove.onclick=()=>{menu.open=false;window.SumiObjects.removeMaterial('background');};const inspect=document.createElement('button');inspect.type='button';inspect.textContent='拡大・コピー';inspect.className='secondary-small';inspect.onclick=()=>{menu.open=false;inspectBackground();};panel.append(load,change,inspect,remove);menu.append(summary,panel);const row=document.createElement('div');row.className='paper-material-controls';$('canvas-options').before(row);row.append($('canvas-options'),menu);}
 function pickDocument(mode,format){
  const input=$('document-file'),other='.docx,.xlsx,.pptx,.doc,.xls,.ppt,image/*';
  importMode=mode;
  input.multiple=mode==='objects'||format==='pdf';
  input.accept=format==='pdf'?'.pdf,application/pdf,.zip,application/zip':format==='other'?other:'.pdf,'+other;
  input.click();
 }
 function init(h){hooks=h;const top=document.createElement('button');top.id='accept-document-top';top.type='button';top.className='primary-small';top.textContent='取り込み確定';top.disabled=true;$('document-dialog').querySelector('.dialog-head').append(top);top.onclick=()=>$('accept-document').click();if(window.MutationObserver)new MutationObserver(()=>{top.disabled=$('accept-document').disabled;}).observe($('accept-document'),{attributes:true,attributeFilter:['disabled']});recordingButton(false);$('document-import').onclick=()=>pickDocument('background');$('paste-document').onclick=()=>pickDocument('objects');installImageSources();installBackgroundMenu();$('document-file').onchange=e=>{const files=[...e.target.files];e.target.value='';choose(files);};$('close-document').onclick=()=>$('document-dialog').close();$('document-dialog').addEventListener('close',()=>{pendingDocument=null;preview=[];clearPreview();});$('accept-document').onclick=accept;$('record-button').onclick=()=>window.notesVoice?.open();$('record-pause').onclick=pauseRecording;$('open-recordings').onclick=()=>hooks.openAudio();$('cache-files').onclick=cacheNote;$('export-bundle').onclick=bundle;$('recover-recordings').onclick=async()=>{try{for(const session of await all('recordings')){if(recording?.session.id===session.id)continue;await finishSession(session);}}catch(e){status(e.message);}};all('recordings').then(a=>{$('recover-recordings').hidden=!a.length;}).catch(e=>status(e.message));document.addEventListener('visibilitychange',()=>{if(document.hidden&&recording){stop('画面が非表示になったため録音を停止・保存しました');}});window.addEventListener('beforeunload',e=>{if(recording){e.preventDefault();e.returnValue='';}});}
 return {arrangeDocuments,discardCalendarFile:id=>del('files',id),init,editImage,pickDocument,clipboardImage,importFiles:async(files,mode,onAccepted)=>{importMode=mode;await choose(files);if(pendingDocument)pendingDocument.onAccepted=onAccepted;},render,file,prepareTranscription,sync,image,pageImages,renderBackground,drawBackground,drawObject,layerImages,wavHeader,recordingFormat,recordingLimit,recordedMs,assembleRecording,createRecorder,startLive:config=>start(config),isRecording:()=>!!recording,recordingNote:()=>recording?.session.noteId,storeFile};
})();
