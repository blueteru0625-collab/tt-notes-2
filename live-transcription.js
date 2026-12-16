window.SumiLive=(()=>{
 const endpoint='wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';
 const sessionMs=9*60000;
 const audioEnd={realtimeInput:{audioStreamEnd:true}};
 const model='gemini-3.5-transcribe-live';

 function waitFor(promise,ms){
  let timer;
  return Promise.race([promise,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),ms);})]).finally(()=>clearTimeout(timer));
 }
 function audioFrame(samples){
  const bytes=new Uint8Array(samples.length*2),view=new DataView(bytes.buffer);
  for(let i=0;i<samples.length;i++)view.setInt16(i*2,samples[i],true);
  return {realtimeInput:{audio:{mimeType:'audio/pcm;rate=16000',data:btoa(String.fromCharCode(...bytes))}}};
 }

 function create({key,onUpdate,terms}){
  const AudioContext=window.AudioContext||window.webkitAudioContext;
  if(!AudioContext||!window.AudioWorkletNode||!window.WebSocket)throw Error('このブラウザではリアルタイム認識を開始できません。');
  const context=new AudioContext();
  if(!context.audioWorklet){context.close().catch(()=>{});throw Error('このブラウザではリアルタイム認識を開始できません。');}
  // Resume during the start gesture, before the microphone permission prompt.
  const captureReady=Promise.all([context.resume(),context.audioWorklet.addModule('./pcm-recorder.js')]);
  captureReady.catch(()=>{});
  let node,source,muted,connection,flushDone,finished,paused=false,stopping=false,disposed=false,failed=false,partial=false;
  let waiting=[],waitingSamples=0,characters=0,status='リアルタイム認識を準備中',failureMessage='';
  const segments=[];
  function report(message=status){
   status=message;
   onUpdate({status,interim:connection?.interim||'',recent:segments.slice(-8).map(s=>s.text).join('\n'),count:segments.length});
  }
  function releaseAudio(){
   if(node){node.port.onmessage=null;node.disconnect();node=null;}
   source?.disconnect();source=null;muted?.disconnect();muted=null;
   if(context.state!=='closed')context.close().catch(()=>{});
  }
  function disconnect(link){
   if(!link)return;
   link.expected=true;clearTimeout(link.deadline);clearTimeout(link.rotation);
   link.controller.abort();link.readyDone?.(false);link.closeDone?.(true);
   if(link.socket&&link.socket.readyState<2)link.socket.close();
   if(connection===link)connection=null;
  }
  function interrupt(message){
   if(disposed||failed)return;
   failed=true;partial=true;failureMessage=message;waiting=[];waitingSamples=0;
   disconnect(connection);releaseAudio();
   report(message+(stopping?' 確定した発言を保存します。':' 音声の録音は続いています。'));
  }
  function send(link,message){
   if(link.socket?.readyState!==1||link.socket.bufferedAmount>512*1024)throw Error('Geminiへの音声送信が途切れました。');
   link.socket.send(JSON.stringify(message));
  }
  function pushSamples(samples){
   if(paused||disposed||failed||!samples?.length)return;
   try{
    if(connection?.ready&&!connection.draining)send(connection,audioFrame(samples));
    else{
     waitingSamples+=samples.length;
     if(waitingSamples>16000*20)throw Error('Geminiへの接続に時間がかかっています。');
     waiting.push(samples);
    }
   }catch(e){interrupt(e.message);}
  }
  function receive(link,packet){
   if(connection!==link||link.expected)return;
   if(packet.error){interrupt(packet.error.code===429?'Geminiの利用上限に達しました。':'Geminiのリアルタイム認識でエラーが発生しました。');return;}
   if(packet.setupComplete)link.readyDone?.(true);
   const content=packet.serverContent;
   const final=content?.inputTranscription;
   const interim=content?.interimInputTranscription?.text;
   if(typeof interim==='string')link.interim=interim.slice(0,2000);
   if(typeof final?.text==='string'){
    if(final.finished===false)link.interim=final.text.slice(0,2000);
    else{
     link.interim='';
     const text=final.text.trim();
     if(text){
      if(segments.length>=6000||characters+text.length+2>300000){interrupt('文字起こし結果が保存上限に達しました。');return;}
      characters+=text.length+2;
      segments.push({speaker:0,startSeconds:null,endSeconds:null,text});
     }
    }
   }
   if(content)report();
   if(packet.goAway&&!link.draining){
    if(!link.ready||Date.now()-link.readyAt<30000)interrupt('Geminiのリアルタイム接続を維持できませんでした。');
    else rotate(link);
   }
  }
  async function connect(){
   if(connection||paused||stopping||disposed||failed)return;
   const link={controller:new AbortController(),ready:false,interim:''};
   connection=link;link.closed=new Promise(resolve=>{link.closeDone=resolve;});
   link.deadline=setTimeout(()=>interrupt('Geminiのリアルタイム接続が時間切れになりました。'),16000);
   try{
    const response=await (window.TTDrive?.localRequest||fetch)('/api/live-transcribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apiKey:key,terms,confirmed:true}),signal:link.controller.signal,redirect:'error',cache:'no-store'});
    const data=await response.json().catch(()=>({}));
    if(connection!==link||stopping)return;
    if(!response.ok)throw Error(data.error||'Geminiの接続情報を取得できませんでした。');
    if(typeof data.token!=='string'||data.setup?.model!=='models/'+model)throw Error('Geminiの接続情報を確認できませんでした。');
    const url=new URL(endpoint);url.searchParams.set('access_token',data.token);
    const socket=link.socket=new WebSocket(url.href);socket.binaryType='arraybuffer';
    const ready=new Promise(resolve=>{link.readyDone=resolve;});
    socket.onopen=()=>{if(connection!==link)return;try{send(link,{setup:data.setup});}catch{interrupt('Geminiのリアルタイム接続を開始できませんでした。');}};
    socket.onmessage=event=>{
     if(connection!==link||link.expected)return;
     try{const raw=typeof event.data==='string'?event.data:new TextDecoder().decode(event.data);receive(link,JSON.parse(raw));}
     catch{interrupt('Geminiのリアルタイム応答を読み取れませんでした。');}
    };
    socket.onclose=()=>{
     link.closeDone(true);
     if(link.expected||link.draining)return;
     if(paused){if(link.interim)partial=true;disconnect(link);return;}
     interrupt('Geminiのリアルタイム接続が切れました。');
    };
    socket.onerror=()=>{if(!link.expected&&!link.draining&&!paused)interrupt('Geminiのリアルタイム接続に失敗しました。');};
    if(!await ready||connection!==link||stopping)return;
    link.ready=true;link.readyAt=Date.now();
    for(const samples of waiting)send(link,audioFrame(samples));
    waiting=[];waitingSamples=0;
    if(paused)send(link,audioEnd);
    link.rotation=setTimeout(()=>rotate(link),sessionMs);
    report(paused?'リアルタイム認識を一時停止中':'リアルタイム文字起こし中');
   }catch(e){if(connection===link&&!link.expected&&!stopping)interrupt(e.name==='TypeError'?'Geminiのリアルタイム接続に失敗しました。':e.message);}
   finally{clearTimeout(link.deadline);}
  }
  function drain(link){
   if(!link)return Promise.resolve();
   if(link.draining)return link.draining;
   clearTimeout(link.rotation);clearTimeout(link.deadline);
   link.draining=(async()=>{
    if(link.ready&&link.socket?.readyState===1){
     try{send(link,audioEnd);await waitFor(link.closed,2500);}catch{partial=true;}
    }
    if(link.interim)partial=true;
    disconnect(link);
   })();
   return link.draining;
  }
  function rotate(link){
   if(connection!==link||link.draining||stopping||failed||disposed)return;
   if(!paused)report('リアルタイム認識の接続を更新中');
   void drain(link).then(connect);
  }

  async function attach(stream){
   report();
   try{
    if(!await waitFor(captureReady,12000)||context.state!=='running')throw Error('マイクをリアルタイム認識へ接続できませんでした。');
    if(stopping||disposed||failed)return;
    source=context.createMediaStreamSource(stream);
    node=new AudioWorkletNode(context,'pcm-recorder',{channelCount:1,processorOptions:{samplesPerChunk:1600}});
    muted=context.createGain();muted.gain.value=0;
    node.port.onmessage=({data})=>{if(data.done)flushDone?.(true);else pushSamples(data.samples);};
    node.onprocessorerror=()=>interrupt('リアルタイム認識用の音声処理が停止しました。');
    source.connect(node);node.connect(muted);muted.connect(context.destination);
    if(paused)node.port.postMessage('pause');
    else void connect();
   }catch{if(!stopping&&!disposed)interrupt('マイクをリアルタイム認識へ接続できませんでした。');}
  }
  function pause(){
   if(stopping||disposed||failed)return;
   paused=true;node?.port.postMessage('pause');
   if(connection?.ready&&!connection.draining){try{send(connection,audioEnd);}catch(e){interrupt(e.message);return;}}
   report('リアルタイム認識を一時停止中');
  }
  function resume(){
   if(stopping||disposed||failed)return;
   paused=false;node?.port.postMessage('resume');
   if(connection?.ready&&!connection.draining)report('リアルタイム文字起こし中');
   else if(node&&!connection){report('リアルタイム認識の接続を再開中');void connect();}
  }
  function finish(){
   if(finished)return finished;
   stopping=true;
   finished=(async()=>{
    if(node&&!failed){
     const flushed=new Promise(resolve=>{flushDone=resolve;});
     node.port.postMessage('stop');
     if(!await waitFor(flushed,300))partial=true;
    }
    releaseAudio();
    if(waiting.length)partial=true;
    waiting=[];waitingSamples=0;
    await drain(connection);
    disposed=true;
    return {model,segments,partial,failureMessage};
   })();
   return finished;
  }
  function cancel(){disposed=true;waiting=[];waitingSamples=0;disconnect(connection);releaseAudio();}
  return {attach,pause,resume,finish,cancel};
 }
 return {create};
})();
