(()=>{
 async function migration(){if(!window.TTMigration)await import('./migration.js?v=rc55');return window.TTMigration}
 const D=window.TTDrive,S=window.TTStorage;
 const button=document.createElement('button');button.type='button';button.className='outline-btn tt-drive-open';button.textContent='Drive設定';button.title='Google Drive接続・移行・バックアップ';
 let startButton,summary,manual;
 function syncLabel(){
   if(!summary)return;
   const quick=document.getElementById('quick-sync'),label=document.getElementById('sync-label');
   const active=D.connected();
   const info=D.state();
   summary.textContent=!navigator.onLine?'オフライン · 端末保存':window.SumiOffline?.localOnly?'通信停止中':active?((info.conflicts.length?'競合 '+info.conflicts.length+'件 · ':'')+(info.error||label?.textContent||'同期状況を確認中')+' ／ Drive上の添付 '+info.assetCount+'件'):info.clientId?'Google Driveに再接続してください':'Google Drive未接続';
   manual.textContent=active?(quick?.textContent||'データ同期'):D.state().clientId?'再接続して同期':'Drive設定を開く';
   manual.disabled=!!quick?.disabled;
 }
 const host=document.querySelector('.top-actions')||document.body;host.prepend(button);function installStart(){const start=document.querySelector('.start-settings');if(!start)return false;const open=button.cloneNode(true);open.onclick=()=>button.click();startButton=open;start.after(open);
 const card=document.createElement('section');card.className='tt-sync-summary';
 summary=document.createElement('div');summary.setAttribute('role','status');
 manual=document.createElement('button');manual.type='button';manual.className='secondary-small';
 manual.onclick=()=>window.dispatchEvent(new Event('tt-manual-sync'));
 card.append(summary,manual);start.closest('aside').append(card);
 const watch=new MutationObserver(syncLabel);
 for(const node of [document.getElementById('sync-label'),document.getElementById('quick-sync')])if(node)watch.observe(node,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled']});
 window.addEventListener('offline',syncLabel);window.addEventListener('online',syncLabel);
 queueMicrotask(paint);return true;}
 if(!installStart()){const observer=new MutationObserver(()=>{if(installStart())observer.disconnect()});observer.observe(document.body,{childList:true,subtree:true})}
 const dialog=document.createElement('dialog');dialog.className='tt-drive-dialog';
 dialog.innerHTML=`<header><h2>TT_Notes_2 · 保存と同期</h2><button type="button" data-close aria-label="閉じる">×</button></header>
 <p class="tt-drive-intro">編集内容はこの端末に保存されます。Google Driveへ接続すると、同じGoogleアカウントの端末間で共有できます。</p>
 <section><h3>Google Drive</h3><label>OAuthクライアントID<input data-client type="text" autocomplete="off" spellcheck="false" placeholder="…apps.googleusercontent.com"></label>
 <div class="tt-drive-actions"><button type="button" data-connect>Googleで接続</button><button type="button" data-disconnect>切断</button><button type="button" data-refresh>同期を確認</button></div>
 <p data-state role="status"></p><p data-storage></p>
 <details><summary>保存先を移行</summary>
 <p>全端末の同期を済ませ、他端末のアプリを閉じてください。更新履歴・削除済みの履歴・添付・予定表も通常のDriveに複製します。元データは残り、追加容量が必要です。移行先を共有したり、中のファイルを変更しないでください。</p>
 <label>移行先のフォルダURL<input type="url" data-target placeholder="TT_Application 内の TT_Notes_2"></label>
 <label>Google Picker 用ブラウザAPIキー（初回の選択用）<input type="password" autocomplete="off" data-picker-key></label>
 <p role="status" data-result></p><button type="button" data-migrate>保存先を確認して移行</button>
 <button type="button" data-stop-picker hidden>選択を中止</button></details>
 <p data-settings hidden>共有設定を受信しました。入力を完了して再読み込みすると反映されます。</p></section>
 <section><h3>旧TT_Notesからの移行</h3><p>旧TT_Notesで移行用バックアップを書き出し、すべての分割ZIPを一度に選択してください。初回の空の状態で取り込めます。</p>
 <p><a href="./導入手順.md" target="_blank" rel="noopener">導入・移行手順</a> · <a href="./export-legacy.js" download>旧アプリ用の書き出しコード</a></p>
 <button type="button" data-import>バックアップZIPを取り込む</button><input data-file type="file" accept=".zip" multiple hidden>
 <p data-import-state role="status"></p></section>
 <section><h3>全データのバックアップ</h3><p>メモ・フォルダ・図・録音・設定を分割ZIPで書き出します。APIキーとログイン情報は含みません。</p>
 <button type="button" data-export>完全バックアップを書き出す</button><p data-export-state role="status"></p><div data-downloads></div></section>
 <section><h3>同時編集の確認</h3><p>異なる内容が同時に届いた場合、両方を保持します。「両方残す」で保存版を別メモに分けられます。</p><button type="button" data-conflicts>競合を確認</button><div data-conflict-list></div></section>
 <footer>コード版：TT_Notes_2 RC55 · 元のTT_Notesは変更されません。</footer>`;
 document.body.append(dialog);const q=s=>dialog.querySelector(s),state=q('[data-state]');const field=q('[data-client]');field.value=D.state().clientId;
 const copy=document.createElement('button');copy.type='button';copy.textContent='他端末用にIDをコピー';
 copy.onclick=async()=>{try{if(!field.value.trim())return;await navigator.clipboard.writeText(field.value.trim());copy.textContent='コピーしました';setTimeout(()=>copy.textContent='他端末用にIDをコピー',2500);}catch{field.focus();field.select();}};
 field.closest('label').after(copy);
 field.addEventListener('paste',e=>{const ids=e.clipboardData?.getData('text').match(/[0-9]+-[\w-]+\.apps\.googleusercontent\.com/g);if(ids?.length===1){e.preventDefault();field.value=ids[0];}});
 button.onclick=()=>{paint();dialog.showModal();};q('[data-close]').onclick=()=>dialog.close();
 const migrate=q('[data-migrate]'),result=q('[data-result]');
 const stop=q('[data-stop-picker]');
 function targetId(text){
  try{
   const url=new URL(text.trim());
   if(url.origin!=='https://drive.google.com')return '';
   const id=url.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)\/?$/)?.[1]||(url.pathname==='/open'?url.searchParams.get('id'):'');
   return /^[\w-]+$/.test(id||'')?id:'';
  }catch{return ''}
 }
 migrate.onclick=async()=>{
  migrate.disabled=true;
  const report=text=>{
   result.textContent=text;
   result.scrollIntoView({block:'nearest'});
  };
  const controller=new AbortController();
  stop.onclick=()=>controller.abort();
  result.classList.remove('migration-error');
  report('入力内容を確認中…');
  try{
   if(!D.connected())throw Error('未接続または接続期限切れです。上の「Googleで接続」を押してから再実行してください');
   const target=D.storageFolder()||targetId(q('[data-target]').value);
   if(!target)throw Error('保存先のGoogle DriveフォルダURLを入力してください');
   if(!D.storageFolder()){
    const key=q('[data-picker-key]').value.trim();
    if(!key)throw Error('Google Picker APIを有効にし、ブラウザ用APIキーを入力してください');
    q('[data-picker-key]').value='';
    let picked;
    stop.hidden=false;
    try{
     picked=await D.pickFolder(key,report,controller.signal,()=>{
      dialog.close();dialog.show();
     });
    }finally{
     stop.hidden=true;
     if(dialog.open)dialog.close();
     dialog.showModal();
    }
    if(!picked)return report('選択を中止しました');
    if(target!==picked)throw Error('指定URLと選択先が異なります。移行を中止しました');
   }
   if(!confirm('TT_Notes_2 に全履歴を複製し、照合後に保存先を切り替えます。移行中は画面を開いたままにしてください。'))return report('移行を中止しました');
   report('保存先を確認中…');
   await D.migrate(target,report);paint();
  }catch(e){result.classList.add('migration-error');report(e.message)}
  finally{migrate.disabled=false;stop.onclick=null}
 };
 function paint(){q('[data-storage]').textContent=!D.connected()?'接続後に保存先を確認できます':D.storageFolder()?'保存先　Google Drive ／ TT_Notes_2':'保存先　Driveの非表示のアプリ専用領域';const s=D.state();button.textContent=s.conflicts.length?'Drive · 確認 '+s.conflicts.length:s.connected?'Drive接続中':'Drive設定';button.classList.toggle('tt-drive-connected',s.connected);if(startButton){startButton.textContent=button.textContent;startButton.classList.toggle('tt-drive-connected',s.connected);}syncLabel();state.textContent=s.error||(s.connected?'Google Driveに接続中です。':'未接続 · 端末への保存は利用できます。');q('[data-settings]').hidden=!s.settingsReceived;}
 async function action(button,run){button.disabled=true;try{await run();}catch(e){state.textContent=e.message;}finally{button.disabled=false;}}
 q('[data-connect]').onclick=e=>action(e.target,async()=>{state.textContent='Google認証中…';const account=await D.connect(q('[data-client]').value.trim());state.textContent='接続しました：'+account;});
 q('[data-disconnect]').onclick=()=>D.disconnect();
 q('[data-refresh]').onclick=e=>action(e.target,async()=>{if(!D.connected()){await D.connect(field.value.trim());}window.dispatchEvent(new Event('tt-manual-sync'));paint();});
 q('[data-import]').onclick=()=>q('[data-file]').click();
 q('[data-file]').onchange=async e=>{const b=q('[data-import]'),p=q('[data-import-state]');b.disabled=true;try{await window.TTNotesExport?.flush();const result=await (await migration()).importAll([...e.target.files],t=>p.textContent=t);p.textContent='取り込み完了：メモ '+result.notes+'件／添付 '+result.assets+'件。';const reload=document.createElement('button');reload.textContent='再読み込みして開く';reload.onclick=()=>location.reload();p.after(reload);}catch(error){p.textContent=error.message;}finally{b.disabled=false;e.target.value='';}};
 q('[data-export]').onclick=async e=>{e.target.disabled=true;const p=q('[data-export-state]'),downloads=q('[data-downloads]');try{const M=await migration();await M.exportAll({onProgress:t=>p.textContent=t,onPart:(blob,name)=>M.download(blob,name,downloads)});}catch(error){p.textContent=error.message;}finally{e.target.disabled=false;}};
 q('[data-conflicts]').onclick=e=>action(e.target,async()=>{
  const list=q('[data-conflict-list]');list.textContent='確認中…';const items=await D.conflicts();list.textContent=items.length?'':'同時編集の競合はありません。';
  for(const item of items){const card=document.createElement('article');for(const v of item.versions){const p=document.createElement('p');p.textContent=(v.note.title||'メモ')+' · '+new Date(v.date).toLocaleString();const save=document.createElement('button');save.textContent='この版のJSONを保存';save.onclick=async()=>(await migration()).download(new Blob([JSON.stringify(v.note,null,2)],{type:'application/json'}),'TT_Notes_2_version_'+v.id+'.json',card).click();card.append(p,save);}const keep=document.createElement('button');keep.textContent='両方残して解決';keep.onclick=()=>action(keep,async()=>{await D.keepBoth(item.id);card.textContent='双方の保存を完了しました。同期後に一覧へ反映されます。';paint();});card.append(keep);list.append(card);}
 });
 const renew=document.createElement('button');
 renew.type='button';renew.hidden=true;
 renew.style.cssText='position:fixed;bottom:54px;right:12px;max-width:94vw;z-index:10000;background:#213a55;color:white;padding:10px;border-radius:9px';
 document.body.append(renew);
 let timer;
 function remind(){
   clearTimeout(timer);
   const left=D.expiry()-Date.now();
   renew.hidden=!S.getItem('drive_account')||!!S.getItem('drive_signed_out')||!navigator.onLine||window.SumiOffline?.localOnly||left>300000;
   renew.textContent=left>15000?'同期の接続期限まで5分以内 · Googleに再接続':'端末に保存中 · Googleに再接続';
   if(left>15000)timer=setTimeout(()=>{remind();paint()},Math.max(100,left-(left>300000?300000:15000)+20));
 }
 renew.onclick=async()=>{
   renew.disabled=true;
   try{await D.connect(S.getItem('drive_client'));window.dispatchEvent(new Event('tt-manual-sync'))}
   catch(e){paint();if(!dialog.open)dialog.showModal();state.textContent=e.message}
   finally{renew.disabled=false;remind()}
 };
 for(const event of ['online','offline','pageshow','suminote-network','tt-drive-state'])window.addEventListener(event,remind);
 document.addEventListener('visibilitychange',remind);
 window.addEventListener('tt-drive-state',paint);paint();remind();
 // Also reachable from the existing settings dialog and start screen sidebar.
 const settings=document.querySelector('#settings-dialog .settings-section');if(settings){const b=button.cloneNode(true);b.onclick=()=>{document.getElementById('settings-dialog')?.close();button.click();};settings.prepend(b);}
})();
