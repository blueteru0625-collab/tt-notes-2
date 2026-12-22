(()=>{
 const state=window.SumiOffline={localOnly:window.TTStorage.getItem('suminote_local_only')==='true',appReady:false,ocrReady:false};
 const $=id=>document.getElementById(id);let registration,startPromise,busy=false;
 function message(text){$('offline-state').textContent=text;}
 function show(s){Object.assign(state,s);$('local-only').checked=state.localOnly;
 if(!busy)message(state.appReady?(state.ocrReady?'オフライン準備完了：起動・編集・端末内OCR・検索が使えます。外部の手書き認識には通信が必要です。':'起動・編集・検索は準備完了。文字認識データは未保存です。'):'下のボタンでオフライン用データを保存してください。');
 }
 function bounded(p,ms,text){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(text)),ms);})]).finally(()=>clearTimeout(timer));}
 async function rpc(type,value,onProgress){
   if(!registration)await start();
   const worker=registration?.active||navigator.serviceWorker.controller;if(!worker)throw Error('保存機能の起動待ちです。アプリを開き直して再試行してください。');
   return new Promise((resolve,reject)=>{
    const channel=new MessageChannel();let timer;
    const arm=()=>{clearTimeout(timer);timer=setTimeout(()=>{channel.port1.close();reject(Error('保存処理からの応答がありません。通信を確認して再試行してください。保存済みのファイルは再利用します。'));},type==='PREPARE'?90000:20000);};arm();
    channel.port1.onmessage=e=>{if(Number.isFinite(e.data.progress)){arm();onProgress?.(e.data);return;}clearTimeout(timer);channel.port1.close();if(e.data.error)reject(Error(e.data.error));else resolve(e.data);};
    try{worker.postMessage({type,value},[channel.port2]);}catch(e){clearTimeout(timer);channel.port1.close();reject(e);}
   });
 }
 function waitForActive(reg,expected=null){
   return new Promise((resolve,reject)=>{
    let timer,poll,watched;const cleanup=()=>{clearTimeout(timer);clearInterval(poll);watched?.removeEventListener?.('statechange',check);reg.removeEventListener?.('updatefound',check);};
    const finish=error=>{cleanup();error?reject(error):resolve();};
    function check(){
     if((expected||reg.active)?.state==='activated'){finish();return;}
     const worker=expected||reg.installing||reg.waiting||reg.active;
     if(worker!==watched){watched?.removeEventListener?.('statechange',check);watched=worker;watched?.addEventListener?.('statechange',check);}
     if(watched?.state==='redundant'){finish(Error('保存機能のインストールに失敗しました。ブラウザがスクリプトを読み込めなかった可能性があります。SafariでアプリURLを直接開いて再試行してください。'));}
    }
    timer=setTimeout(()=>finish(Error('保存機能が有効になりませんでした（状態：'+(watched?.state||'未登録')+'）。SafariでアプリURLを直接開き、再試行してください。')),45000);
    poll=setInterval(check,250);reg.addEventListener?.('updatefound',check);check();
   });
 }
 async function start(){
   if(startPromise)return startPromise;
   startPromise=(async()=>{
    if(!('serviceWorker'in navigator))throw Error('この画面ではオフライン保存を利用できません。HTTPSのアプリURLをSafariなどの通常ブラウザで開いてください。');
    registration=await bounded(navigator.serviceWorker.getRegistration('./'),15000,'保存機能を確認できませんでした。アプリを開き直して再試行してください。');
    if(!registration||!state.localOnly)registration=await bounded(navigator.serviceWorker.register('./service-worker.js?build=ttn2rc32.1',{scope:'./',updateViaCache:'none'}),30000,'保存機能を登録できませんでした。通信とログイン状態を確認してください。');
    await waitForActive(registration);
   })();
   try{await startPromise;}finally{startPromise=null;}
 }
 state.update=async()=>{
   if(state.localOnly||navigator.onLine===false)throw Error('通信を有効にしてからアプリを更新してください。');
   const reg=await navigator.serviceWorker?.getRegistration?.('./');if(!reg)return;
   await bounded(reg.update(),15000,'アプリの更新確認が時間切れになりました。');
   const next=reg.installing||reg.waiting;if(next)await waitForActive(reg,next);
 };
 $('local-only').checked=state.localOnly;
 $('local-only').addEventListener('change',async()=>{
   const value=$('local-only').checked;state.localOnly=value;window.TTStorage.setItem('suminote_local_only',String(value));
   try{await start();show(await rpc('LOCAL_ONLY',value));window.dispatchEvent(new Event('suminote-network'));}catch(e){message(e.message);}
 });
 $('offline-prepare').addEventListener('click',async()=>{
   if(busy)return;busy=true;const button=$('offline-prepare'),progress=$('offline-progress');button.disabled=true;button.textContent='保存を準備中…';$('local-only').disabled=true;
   progress.hidden=false;progress.removeAttribute('value');
   const began=Date.now();let detail='保存機能を起動しています…';
   const paint=()=>message(detail+'（経過 '+Math.floor((Date.now()-began)/1000)+'秒）');paint();const tick=setInterval(paint,1000);
   try{
    if(state.localOnly)throw Error('「通信を停止して端末だけで使う」をOFFにしてから、保存を実行してください。');
    if(navigator.onLine===false)throw Error('通信できません。オンラインになってから保存してください。');
    await start();await rpc('LOCAL_ONLY',false);
    button.textContent='データを保存中…';
    const result=await rpc('PREPARE',{ocr:$('save-ocr').checked,pdf:$('save-pdf').checked},p=>{const percent=Math.floor(p.progress/Math.max(1,p.total)*100);progress.max=p.total;progress.value=p.progress;detail=(p.phase||'保存中')+' '+p.progress+' / '+p.total+' ファイル（'+percent+'%）'+(p.file?' · '+p.file:'');paint();});
    if(!result.appReady||($('save-ocr').checked&&!result.ocrReady)||($('save-pdf').checked&&!result.pdfReady))throw Error('必要なデータが揃っていません。もう一度保存を実行してください。');
    clearInterval(tick);busy=false;show(result);progress.max=1;progress.value=1;button.textContent='保存完了・もう一度確認';
    // Persistence permission is optional and must never hide successful completion.
    navigator.storage?.persist?.().catch(()=>{});
   }catch(e){clearInterval(tick);message('保存できませんでした：'+e.message);progress.hidden=true;button.textContent='もう一度保存する';}
   finally{clearInterval(tick);busy=false;button.disabled=false;$('local-only').disabled=false;}
 });
 navigator.serviceWorker?.addEventListener('controllerchange',()=>{if(!busy)rpc('LOCAL_ONLY',state.localOnly).then(show).catch(e=>message(e.message));});
 start().then(()=>rpc('LOCAL_ONLY',state.localOnly)).then(show).catch(e=>{if(!busy)message(e.message);});
})();
