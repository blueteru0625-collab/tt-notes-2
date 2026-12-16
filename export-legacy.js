if(location.hostname!=='suminote-teruhisa.blueteru.chatgpt.site')throw Error('旧TT_Notesで実行してください');
/* Full-fidelity backup: JSON metadata plus original binary attachments. */
(()=>{
 'use strict';
 const limit=64*1024*1024,encoder=new TextEncoder(),decoder=new TextDecoder();
 const safeSetting=k=>/^(tt_|suminote_)/.test(k)&&!/(key|token|credential|recognition_settings|groq_settings|synced|versions|cloud_|index_stamp|pending_|sync_base|cleanup)/i.test(k);
 const hash=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
 function open(name,store){return new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{for(const s of store)if(!r.result.objectStoreNames.contains(s))r.result.createObjectStore(s,{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 function get(db,store,id){return new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 function all(db,store){return new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 function putAll(db,store,rows){return new Promise((resolve,reject)=>{const t=db.transaction(store,'readwrite');for(const row of rows)t.objectStore(store).put(row);t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}
 function checkNote(n){if(!n||typeof n.id!=='string'||!/^[\w-]{1,110}$/.test(n.id)||!Array.isArray(n.pages)||!Number.isFinite(n.updatedAt))throw Error('メモデータの形式が正しくありません');}
 function assetList(notes){const assets=new Map();for(const n of notes)for(const a of n.attachments||[]){if(!a?.id||!/^[\w-]{1,110}$/.test(a.id))throw Error('添付IDが不正です');assets.set(a.id,a);}return [...assets.values()];}
 async function exportAll({legacy=false,onProgress=()=>{},onPart=()=>{}}={}){
  if(!window.fflate)throw Error('ZIP機能が読み込まれていません。メモ画面を開いてから実行してください');
  if(window.SumiMedia?.isRecording())throw Error('録音を終了してから書き出してください');
  const db=await open(legacy?'SumiNoteDB':'TTNotes2Notes',['notes']);
  const files=await open(legacy?'SumiNoteFiles':'TTNotes2Files',['files','recordings','chunks']);
  try{
   await window.TTNotesExport?.flush();
   let notes=await all(db,'notes');
   if(!notes.length&&legacy){try{notes=JSON.parse(localStorage.getItem('suminote_localnotes')||'[]');}catch{}}
   if(!notes.length)throw Error('移行元のメモがありません。TT_Notesのメモ画面上で実行してください');
   // Recover notes not yet cached by the old client. Keep local edits intact.
   if(legacy&&navigator.onLine){
    let cursor='';const local=new Set(notes.map(n=>n.id));
    do{
     const response=await fetch('/api/notes?mode=index&compact=1&after='+encodeURIComponent(cursor),{cache:'no-store'});
     if(!response.ok)throw Error('旧TT_Notesに再ログインしてから書き出してください');
     const index=await response.json();if(!Array.isArray(index.items))throw Error('旧TT_Notesの一覧を確認できません');
     const missing=index.items.filter(r=>!r.deleted&&!local.has(r.id)).map(r=>r.id);
     for(let i=0;i<missing.length;i+=5){const r=await fetch('/api/notes?ids='+encodeURIComponent(missing.slice(i,i+5).join(',')),{cache:'no-store'});if(!r.ok)throw Error('未受信メモの取得に失敗しました');const batch=await r.json();for(const row of batch.items){const n=JSON.parse(row.payload);notes.push(n);local.add(n.id);}}
     cursor=index.next||'';
    }while(cursor);
   }
   notes=notes.filter(n=>!n.deleted);notes.forEach(checkNote);
   const assets=assetList(notes),source=legacy?localStorage:window.TTStorage;
   const settings=Object.fromEntries(Array.from({length:source.length},(_,i)=>source.key(i)).filter(k=>safeSetting(k)).map(k=>[k,source.getItem(k)]));
   const interrupted=await all(files,'recordings');if(interrupted.length)throw Error('未復旧の録音があります。先に「録音を復旧」を実行してください');
   const packageId=crypto.randomUUID(),groups=[[]];let bytes=0;
   for(const a of assets){if(groups.at(-1).length&&bytes+(Number(a.size)||limit)>limit){groups.push([]);bytes=0;}groups.at(-1).push(a);bytes+=Number(a.size)||limit;}
   const backup={format:'TT_Notes_2',version:1,packageId,exportedAt:new Date().toISOString(),source:legacy?'TT_Notes':'TT_Notes_2',notes,settings,assets:assets.map(a=>a.id),parts:groups.length};
   for(let part=0;part<groups.length;part++){
    const entries={},records=[];
    if(part===0)entries['backup.json']=encoder.encode(JSON.stringify(backup));
    for(const a of groups[part]){
     onProgress('添付を取得中：'+(a.name||a.id));
     const cached=await get(files,'files',a.id);let blob=cached?.blob;
     if(!blob){
      if(legacy){const r=await fetch('/api/files?note='+encodeURIComponent(a.noteId)+'&id='+encodeURIComponent(a.id));if(!r.ok)throw Error('添付を取得できません：'+(a.name||a.id));blob=await r.blob();}
      else blob=await window.SumiMedia.file(a);
     }
     if(!blob?.size)throw Error('空の添付があります：'+(a.name||a.id));
     const body=new Uint8Array(await blob.arrayBuffer()),sha256=await hash(body);
     const name='assets/'+a.id;entries[name]=body;records.push({id:a.id,name,size:body.byteLength,sha256,type:blob.type||a.type});
    }
    entries['manifest.json']=encoder.encode(JSON.stringify({format:'TT_Notes_2-part',version:1,packageId,part,total:groups.length,records}));
    // Store original bytes without compression; recordings are already compressed.
    const zip=await new Promise((resolve,reject)=>fflate.zip(entries,{level:0},(e,data)=>e?reject(e):resolve(data)));
    const name='TT_Notes_2_backup_'+packageId.slice(0,8)+'_part'+String(part+1).padStart(3,'0')+'of'+groups.length+'.zip';
    await onPart(new Blob([zip],{type:'application/zip'}),name);
   }
   onProgress('書き出し完了：メモ '+notes.length+'件／添付 '+assets.length+'件。すべての分割ZIPを保存してください。');
   return {notes:notes.length,assets:assets.length,parts:groups.length};
  }finally{db.close();files.close();}
 }
 async function importAll(selected,onProgress=()=>{}){
  if(window.TTDrive?.connected())throw Error('一度Driveを切断してから移行してください');
  const notesDb=await open('TTNotes2Notes',['notes']),filesDb=await open('TTNotes2Files',['files','recordings','chunks']);
  const stage=await open('TTNotes2Migration',['files']);
  try{
   const existing=await all(notesDb,'notes');if(existing.some(n=>!n.starter)||window.TTStorage.getItem('drive_bound_client'))throw Error('この端末には既存メモがあります。移行は空のTT_Notes_2で行ってください（既存データは変更していません）');
   if(!selected.length)throw Error('バックアップZIPを選んでください');
   let backup=null,identity='',total=0;const parts=new Set(),assetIds=new Set();
   for(const file of selected){
    onProgress('検証中：'+file.name);if(file.size>220*1024*1024)throw Error('分割ZIPが大きすぎます（220MBまで）');
    let size=0,count=0;
    const entries=fflate.unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:e=>{size+=e.originalSize;if(size>256*1024*1024||++count>20000)throw Error('ZIPの展開量が上限を超えています');if(e.name.includes('..')||e.name.startsWith('/'))throw Error('ZIP内の名前が不正です');return true;}});
    if(!entries['manifest.json'])throw Error('TT_Notes_2の分割ZIPではありません');
    const m=JSON.parse(decoder.decode(entries['manifest.json']));
    if(m.format!=='TT_Notes_2-part'||m.version!==1||!Number.isInteger(m.part)||!Number.isInteger(m.total)||m.total<1||m.part<0||m.part>=m.total)throw Error('バックアップ形式が正しくありません');
    if(identity&&(identity!==m.packageId||total!==m.total))throw Error('別の書き出しデータが混ざっています');identity=m.packageId;total=m.total;
    if(parts.has(m.part))throw Error('同じ分割ZIPが重複しています');parts.add(m.part);
    if(entries['backup.json']){if(backup)throw Error('メモデータが重複しています');backup=JSON.parse(decoder.decode(entries['backup.json']));}
    for(const r of m.records){const bytes=entries[r.name];if(!bytes||bytes.byteLength!==r.size||await hash(bytes)!==r.sha256)throw Error('添付の検証に失敗しました：'+r.id);if(assetIds.has(r.id))throw Error('添付IDが重複しています');assetIds.add(r.id);await putAll(stage,'files',[{id:identity+':'+r.id,blob:new Blob([bytes],{type:r.type})}]);}
    await new Promise(r=>setTimeout(r,0));
   }
   if(parts.size!==total||!backup||backup.packageId!==identity||backup.format!=='TT_Notes_2'||backup.version!==1||backup.parts!==total)throw Error('分割ZIPが不足しています。すべてのpartをまとめて選択してください');
   if(!Array.isArray(backup.notes)||!Array.isArray(backup.assets))throw Error('メモ一覧が不正です');backup.notes.forEach(checkNote);
   if(new Set(backup.notes.map(n=>n.id)).size!==backup.notes.length)throw Error('メモIDが重複しています');
   const attachments=assetList(backup.notes);if(attachments.some(a=>!assetIds.has(a.id))||backup.assets.some(id=>!assetIds.has(id))||assetIds.size!==backup.assets.length)throw Error('添付ファイルが不足しています');
   // No live notes are touched before every part and binary checksum is checked.
   for(const a of attachments){const r=await get(stage,'files',identity+':'+a.id);await putAll(filesDb,'files',[{...a,blob:r.blob,synced:false}]);}
   await new Promise((resolve,reject)=>{const tx=notesDb.transaction('notes','readwrite'),store=tx.objectStore('notes');for(const n of backup.notes)store.add(n);tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
   for(const [key,value] of Object.entries(backup.settings||{}))if(safeSetting(key)&&typeof value==='string')window.TTStorage.setItem(key,value);
   const catalog=JSON.parse(window.TTStorage.getItem('tt_meeting_catalog')||'null');
   if(catalog?.templates){const id=crypto.randomUUID();window.TTStorage.setItem('tt_meeting_change_'+id,JSON.stringify({type:'import',templates:catalog.templates,id,queuedAt:1}));window.TTStorage.removeItem('tt_meeting_catalog');}
   window.TTDrive.queueSettings();
   // Staging is disposable only after the complete notes transaction succeeds.
   await new Promise((resolve,reject)=>{const t=stage.transaction('files','readwrite');t.objectStore('files').clear();t.oncomplete=resolve;t.onerror=()=>reject(t.error);});
   return {notes:backup.notes.length,assets:assetIds.size};
  }finally{notesDb.close();filesDb.close();stage.close();}
 }
 function download(blob,name,host){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.textContent='保存：'+name;a.className='tt-drive-download';host.append(a);return a;}
 async function exportLegacy(){
  const dialog=document.createElement('dialog'),heading=document.createElement('h2'),status=document.createElement('p'),links=document.createElement('div'),close=document.createElement('button');
  heading.textContent='TT_Notes_2へ移行するバックアップ';close.textContent='閉じる';close.onclick=()=>dialog.close();dialog.append(heading,status,links,close);document.body.append(dialog);dialog.showModal();
  try{await exportAll({legacy:true,onProgress:t=>status.textContent=t,onPart:(blob,name)=>download(blob,name,links)});}catch(e){status.textContent=e.message+'。元のメモは変更していません。';}
 }
 window.TTMigration={exportAll,importAll,exportLegacy,download,safeSetting};
})();

void window.TTMigration.exportLegacy();