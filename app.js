/* SumiNote 1.0 - self-hosted, no analytics or external dependencies */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let autoSync=true,manualSync=false;try{autoSync=window.TTStorage.getItem('tt_auto_sync')!=='false';}catch{}
  let syncDeletions=true;const hiddenHere=new Set();try{syncDeletions=window.TTStorage.getItem('tt_sync_deletions')!=='false';for(const id of JSON.parse(window.TTStorage.getItem('tt_hidden_here')||'[]'))hiddenHere.add(id);}catch{}
  async function hideNotesHere(ids){for(const id of ids)hiddenHere.add(id);window.TTStorage.setItem('tt_hidden_here',JSON.stringify([...hiddenHere]));noteSelection?.clear();if(ids.includes(activeId)&&!startScreen?.active()){const next=[...notes.values()].find(n=>!n.deleted&&n.kind!=='folder'&&!hiddenHere.has(n.id));if(next)await selectNote(next.id);else await createNew();}renderList();toast('この端末の一覧から除きました。他の端末には残ります');}
  const BASE_W = 1000, BASE_H = 1400;
  const M=window.SumiMedia;
  const R=window.SumiRecognition;
  const C=window.SumiCanvas; let panMode=false,panStart=null;
  const paperDisplay=window.TTViewState?.paperDisplay?.(navigator,C,window.TTStorage);
  const canvasSettings=p=>C.settings(p?.canvas);
  const geometry=()=>C.pageGeometry(notePage());
  const now = () => Date.now();
  const imeActive=(e,composing=false)=>composing||!!e.isComposing||e.keyCode===229||e.key==='Process';
  const uid = () => (globalThis.crypto?.randomUUID?.() || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return c==='x'?r:(r&3|8)}));
  const $all = selector => Array.from(document.querySelectorAll(selector));
  const safeTitle = note => (note.title || '').trim() || '無題のメモ';
  const clip = (n,a,b)=>Math.min(b,Math.max(a,n));
  const escapeName = name => String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,60) || 'メモ';
  const formatDate = time => new Intl.DateTimeFormat('ja-JP',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(time||Date.now()));
  const dateWord = time => new Intl.DateTimeFormat('ja-JP',{year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(time||Date.now()));
  const deepCopy = x => JSON.parse(JSON.stringify(x));
  const isIPad=/iPad/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const current = () => notes.get(activeId);
  const notePage = () => { const n=current();return n && n.pages[clip(n.pageIndex||0,0,n.pages.length-1)]; };
  let db = null, fallback = false, notes = new Map(), activeId = null, editingMode = 'text';
  let shapeFrame=0;const shapeTools=Object.keys(C.shapeLabels);
  let tool = 'pen', inkColor = '#171717', size = 4, drawing = null, eraseAffected = false;
  let changeTimer = null, toastTimer = null, listTimer = null, syncTimer = null, syncBusy = false;
  let pageFlow=null,taskLists=null,todoInput=false,meetingMenus=null,viewState=null;
  let startScreen=null,noteReference=null,lastEditedHere='';
  try{lastEditedHere=window.TTStorage.getItem('tt_start_last_edited')||'';}catch{}
  let pinchControl=null,activePointerType=null;
  let session = null, cloudConfig = null, syncRequest = false, fingerScroll = true, touchScroll = null;
  let undoHistory = new Map(), redoHistory = new Map();
  const dirtyNotes=new Set();
  let lastInkAt=0,inkRect=null,inkGeometry=null,eraseFrame=0;
  let contentClipboard=null,noteSelection=null,listFilters=null,batchBusy=false;
  let listMode=window.TTStorage.getItem('suminote_list_mode')||'time',selectedFolder='';

  function toast(msg){ const node=$('toast');node.textContent=msg;node.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove('show'),3000); }
  let syncConnecting=false;
  function setSaved(dirty){if(dirty)syncConfirmed=false;updateSyncButton();$('saved-state').textContent=dirty?'端末に保存中…':'端末保存済';$('saved-state').classList.toggle('dirty',!!dirty);}
  function setSyncStatus(message,kind='ok'){syncConfirmed=kind==='ok'&&message.startsWith('同期済み');updateSyncButton();$('sync-label').textContent=message;$('sync-dot').className='status-dot '+(kind==='ok'?'':kind);}
  function deviceName(){const custom=window.TTStorage.getItem('tt_notes_device_name');if(custom)return custom;const ua=navigator.userAgent||'';return /iPad/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)?'iPad':/iPhone/.test(ua)?'iPhone':/Android/.test(ua)?'Android':/Windows/.test(ua)?'Windows':/Macintosh/.test(ua)?'Mac':'この端末';}
  function provisionalTitle(time=now()){const d=new Date(time),pad=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())+' メモ_'+deviceName();}
  function uniqueTitle(title,id='',force=false){const base=String(title||'').trim().slice(0,140)||'無題のメモ',used=new Set([...notes.values()].filter(n=>!n.deleted&&n.kind!=='folder'&&n.id!==id).map(n=>safeTitle(n).normalize('NFKC').toLocaleLowerCase()));if(!force&&!used.has(base.normalize('NFKC').toLocaleLowerCase()))return base;const suffix='_'+deviceName(),stem=base.endsWith(suffix)?base.slice(0,-suffix.length):base;let candidate=stem.slice(0,140-suffix.length)+suffix,i=2;while(used.has(candidate.normalize('NFKC').toLocaleLowerCase())){const tail=suffix+'_'+i++;candidate=stem.slice(0,140-tail.length)+tail;}return candidate;}
  function applyNoteTitle(value){
    const n=current();if(!n)return false;
    const title=uniqueTitle(value.trim()||provisionalTitle(n.createdAt),n.id);
    $('note-title').value=title;$('current-crumb').textContent=title;
    if(n.title!==title){n.title=title;scheduleSave(n);}
    return true;
  }
  async function renameNote(id){const n=notes.get(id);if(!n||n.deleted)return;const value=prompt('メモの名前',safeTitle(n));if(value===null||!value.trim())return;await flushChanges();n.title=uniqueTitle(value,n.id);await saveImmediate(n);if(n.id===activeId){$('note-title').value=n.title;$('current-crumb').textContent=n.title;}toast('名前を変更しました');}
  function newNote(title='',text=''){
    const id=uid(), t=now();title=uniqueTitle(title||provisionalTitle(t));return {id,noteType:'note',listsVersion:3,lists:{shopping:[],todo:[]},listView:'',sheetVersion:1,textStyleVersion:2,bodyFlowVersion:1,paperVersion:1,inkVersion:1,objectVersion:1,mediaVersion:1,recognitionVersion:1,documentVersion:1,transcripts:[],attachments:[],kind:'note',folderId:selectedFolder,title,body:text,createdAt:t,updatedAt:t,deleted:false,lastMode:'text',pageIndex:0,pages:[{id:uid(),canvas:C.settings({paperWidthMm:210,paperHeightMm:297,aspect:210/297}),strokes:[]}]};
  }
  function validPoints(points){
    if(points.length<=25000 && points.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)&&Math.abs(p[0])<=1e7&&Math.abs(p[1])<=1e7&&p[2]>=.1&&p[2]<=1))return points;
    return points.slice(0,25000).filter(q=>Array.isArray(q)&&Number.isFinite(q[0])&&Number.isFinite(q[1])).map(q=>[clip(q[0],-10000000,10000000),clip(q[1],-10000000,10000000),clip(Number(q[2])||.5,.1,1)]);
  }
  function normalizeNote(n){
    if(!n||typeof n!=='object'||typeof n.id!=='string'||n.id.length>90)return null;
    const pages = Array.isArray(n.pages)?n.pages.slice(0,300).map(p=>({id:typeof p.id==='string'?p.id:uid(),canvas:C.settings(p.canvas),...(Number.isInteger(p.listGapBefore)&&p.listGapBefore>0&&p.listGapBefore<1000000?{listGapBefore:p.listGapBefore}:{}),...(['hard','soft'].includes(p.listPageBreakBefore)?{listPageBreakBefore:p.listPageBreakBefore}:{}),texts:C.texts(p.texts),objects:C.objects(p.objects),background:p.background&&p.background.asset?{asset:p.background.asset,sourceAsset:p.background.sourceAsset||null,text:String(p.background.text||'').slice(0,500000),x:Number(p.background.x)||0,y:Number(p.background.y)||0,w:Math.max(1,Number(p.background.w)||1000),h:Math.max(1,Number(p.background.h)||1400)}:null,...(p.handwritingResults?{handwritingResults:Object.fromEntries(['ocrspace','gemini'].filter(k=>p.handwritingResults?.[k]).map(k=>[k,{text:String(p.handwritingResults[k].text||'').slice(0,50000),inkHash:String(p.handwritingResults[k].inkHash||''),provider:k,updatedAt:Number(p.handwritingResults[k].updatedAt)||0}]))}:{} ),handwriting:p.handwriting?{text:String(p.handwriting.text||'').slice(0,50000),inkHash:String(p.handwriting.inkHash||''),provider:String(p.handwriting.provider||''),updatedAt:Number(p.handwriting.updatedAt)||0}:null,ocr:{text:String(p.ocr?.text||'').slice(0,50000),inkHash:String(p.ocr?.inkHash||''),updatedAt:Number(p.ocr?.updatedAt)||0},strokes:Array.isArray(p.strokes)?p.strokes.slice(0,20000).filter(s=>s&&Array.isArray(s.points)).map(s=>({id:typeof s.id==='string'?s.id:uid(),tool:['marker','pencil'].includes(s.tool)?s.tool:'pen',color:/^#[0-9a-f]{6}$/i.test(s.color)?s.color:'#263a51',size:clip(Number(s.size)||4,.1,40),points:validPoints(s.points),...C.layerFields(s),...C.shapeFields(s)})):[]})) : [];
    if(!pages.length)pages.push({id:uid(),canvas:C.settings({paperWidthMm:210,paperHeightMm:297,aspect:210/297}),strokes:[]});
    const audioHints=window.TTMeetings?.normalizeHints(n.audioHints),meetingDetails=window.TTMeetings?.normalizeDetails(n.meetingDetails);
    return {id:n.id,...(['note','todo','shopping'].includes(n.noteType)?{noteType:n.noteType}:{}),...(typeof n.voiceLink?.id==='string'?{voiceLink:deepCopy(n.voiceLink)}:{}),...(audioHints?{audioHints}:{}),...(meetingDetails?{meetingDetails}:{}),...(n.lists||n.listsVersion?{listsVersion:3,lists:window.TTLists?window.TTLists.normalize(n.lists):{shopping:[],todo:[]},todoHeaderHidden:!!n.todoHeaderHidden,todoOptions:window.TTLists?.normalizeOptions(n.todoOptions),listView:['shopping','todo'].includes(n.listView)?n.listView:''}:{}),...(n.starter?{starter:true}:{}),sheetVersion:1,textStyleVersion:2,bodyFlowVersion:1,paperVersion:1,inkVersion:1,objectVersion:1,mediaVersion:1,recognitionVersion:1,documentVersion:1,transcripts:Array.isArray(n.transcripts)?n.transcripts.filter(t=>t&&typeof t.id==='string').slice(0,1000).map(R.normalizeTranscript):[],attachments:Array.isArray(n.attachments)?n.attachments.filter(a=>a&&typeof a.id==='string'&&typeof a.noteId==='string'&&typeof a.name==='string').slice(0,1000):[],kind:n.kind==='folder'?'folder':'note',folderId:typeof n.folderId==='string'?n.folderId:'',parentId:typeof n.parentId==='string'?n.parentId:'',title:String(n.title||'無題のメモ').slice(0,140),body:String(n.body||'').slice(0,500000),createdAt:Number(n.createdAt)||now(),updatedAt:Number(n.updatedAt)||now(),deleted:!!n.deleted,lastMode:['ink','mixed','handwriting','audio'].includes(n.lastMode)?n.lastMode:'text',pageIndex:clip(Number(n.pageIndex)||0,0,pages.length-1),pages};
  }
  function pristineStarter(n){return !!n?.starter&&n.title==='最初のメモ'&&n.body===WELCOME_TEXT&&n.pages.length===1&&!n.pages.some(p=>p.strokes?.length||p.texts?.some(t=>t.text?.trim())||p.objects?.length||p.background||p.ocr?.text||p.handwriting?.text)&&!n.attachments?.length&&!n.transcripts?.length&&!n.lists?.shopping?.length&&!n.lists?.todo?.length;}
  const WELCOME_TEXT='TT_Notes_2へようこそ！\n\nペンで手書き、T 文字で紙面の好きな位置に文字を入力できます。\n同じシートに手書きと文字をまとめて残せます。\n\nメモはこの端末に自動保存されます。\nDrive設定から同じGoogleアカウントで接続できます。';
  function openDB(){return new Promise((res,rej)=>{if(!('indexedDB'in window)){rej(Error('IndexedDBに対応していません'));return;}const req=indexedDB.open('TTNotes2Notes',1);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains('notes'))d.createObjectStore('notes',{keyPath:'id'});};req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error);});}
  function dbReadAll(){if(fallback){try{return Promise.resolve(JSON.parse(window.TTStorage.getItem('suminote_localnotes')||'[]'))}catch{return Promise.resolve([])}}return new Promise((res,rej)=>{const tx=db.transaction('notes','readonly');const req=tx.objectStore('notes').getAll();req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error);});}
  function dbWriteMany(items){
    if(fallback){
      try{
        const saved=new Map(notes);
        for(const n of items)saved.set(n.id,n);
        window.TTStorage.setItem('suminote_localnotes',JSON.stringify([...saved.values()]));
        return Promise.resolve();
      }catch(e){return Promise.reject(e);}
    }
    return new Promise((resolve,reject)=>{
      if(!items.length){resolve();return;}
      const tx=db.transaction('notes','readwrite'),store=tx.objectStore('notes');
      tx.oncomplete=()=>resolve();
      tx.onerror=tx.onabort=()=>reject(tx.error||Error('端末の保存処理が中断されました'));
      try{for(const n of items)store.put(n);}
      catch(e){tx.abort();reject(e);}
    });
  }
  async function persistNote(n){const stamp=n.updatedAt;try{await dbWriteMany([n]);if(n.updatedAt===stamp)dirtyNotes.delete(n.id);setSaved(dirtyNotes.size>0);return true;}catch(e){setSaved(true);toast('保存エラー：空き容量やブラウザ設定を確認してください');console.error(e);return false;}}
  function scheduleSave(n,delay=330){if(!n)return;checkedNotes.delete(n);if(n.id===activeId)noteEditedHere(n);dirtyNotes.add(n.id);pendingSyncIds.add(n.id);n.updatedAt=Math.max(now(),(n.updatedAt||0)+1);setSaved(true);clearTimeout(changeTimer);const commit=async()=>{if(drawing||now()-lastInkAt<900){changeTimer=setTimeout(commit,350);return;}try{await flushChanges();}catch{changeTimer=setTimeout(commit,3000);return;}requestSync(1200);};changeTimer=setTimeout(commit,delay);clearTimeout(listTimer);listTimer=setTimeout(()=>{if(!drawing&&now()-lastInkAt>900&&!document.body.classList.contains('sidebar-collapsed'))renderList();},1200);}
  async function flushChanges(){clearTimeout(changeTimer);changeTimer=null;for(const id of [...dirtyNotes]){const n=notes.get(id);if(n&&!await persistNote(n))throw Error('端末への保存に失敗しました。内容を保持して再試行します');}}
  async function saveImmediate(n){n.updatedAt=now();if(await persistNote(n))noteEditedHere(n);renderList();requestSync(1500);}

  const openCopyGroups=new Set();
  function renderList(){renderFolders();const items=[...notes.values()].filter(n=>!n.deleted&&n.kind!=='folder'&&!hiddenHere.has(n.id)).sort((a,b)=>b.updatedAt-a.updatedAt);noteReference?.refresh(items);const search=searchKey($('search').value);listFilters?.refresh();const scoped=listFilters?listFilters.apply(items):items;const filtered=search?scoped.filter(n=>[n.title,n.body,...(n.lists?.shopping||[]).map(x=>x.text),...(n.lists?.todo||[]).map(x=>x.text),...n.pages.flatMap(p=>[p.background?.text||'',p.ocr?.text||'',p.handwriting?.text||'',...Object.values(p.handwritingResults||{}).map(r=>r.text),...(p.texts||[]).map(t=>t.text)]),...(n.transcripts||[]).map(t=>t.text)].some(s=>searchKey(s).includes(search))):scoped;const grouping=window.TTEditing.legacyCopyGroups(filtered),allGrouping=window.TTEditing.legacyCopyGroups(items);const expanded=id=>openCopyGroups.has(id)||!!search||grouping.groups.get(id)?.some(n=>n.id===activeId);const visible=grouping.ordered.filter(n=>!grouping.parents.has(n.id)||expanded(grouping.parents.get(n.id)));noteSelection?.update(visible);$('note-count').textContent=(filtered.length-grouping.parents.size)+' / '+(items.length-allGrouping.parents.size)+' 件'+(grouping.parents.size?' · 保管 '+grouping.parents.size+'件':'');document.querySelector('.list-head > span').textContent=search||listFilters?.active()?'絞り込み結果':'すべてのメモ';const list=$('note-list');list.replaceChildren();if(!filtered.length){const el=document.createElement('p');el.className='list-empty';el.textContent=search||listFilters?.active()?'条件に一致するメモはありません。検索語や期間・フォルダ条件を変更してください。':'メモがありません。新規作成してください。';list.append(el);return;}
    const copyContainers=new Map(),rootList=list;
    grouping.ordered.forEach(n=>{
      const parent=grouping.parents.get(n.id);if(parent&&!expanded(parent))return;const list=parent?copyContainers.get(parent):rootList;
      const btn=document.createElement('button');btn.type='button';btn.className='note-item'+(n.id===activeId?' selected':'');btn.setAttribute('role','option');btn.setAttribute('aria-selected',String(n.id===activeId));
      const glyph=document.createElement('span');glyph.className='note-glyph';glyph.append(window.TTStart.noteIcon(window.TTStart.noteKind(n)));
      const box=document.createElement('span');box.className='note-summary';const title=document.createElement('strong');R.highlight(title,safeTitle(n),$('search').value);const desc=document.createElement('p');desc.textContent=(n.body||n.pages.flatMap(p=>(p.texts||[]).map(t=>t.text)).join(' ')).trim().replace(/\s+/g,' ').slice(0,90)||((n.pages||[]).some(p=>p.strokes.length)?'✎ 手書きメモ':'タップして編集');const date=document.createElement('small');date.textContent=formatDate(n.updatedAt);const footer=document.createElement('span');footer.className='note-card-footer';footer.append(date);window.TTStart.folderBadge(footer,n,folderPath);const recording=window.TTRecordings?.badge(n);if(recording)footer.append(recording);box.append(title,desc,footer);btn.append(glyph,box);btn.addEventListener('click',async e=>{if(noteSelection?.select(n.id,e))return;if(!await selectNote(n.id))return;if(search){const view=(n.lists?.shopping||[]).some(x=>searchKey(x.text).includes(search))?'shopping':(n.lists?.todo||[]).some(x=>searchKey(x.text).includes(search))?'todo':searchKey(n.body).includes(search)?'text':n.pages.some(p=>[p.ocr?.text,p.handwriting?.text,...Object.values(p.handwritingResults||{}).map(r=>r.text)].some(t=>searchKey(t).includes(search)))?'handwriting':(n.transcripts||[]).some(t=>searchKey(t.text).includes(search))?'audio':null;if(view==='text')chooseInputMode('text',false);else if(view)setTab(view,false);}});const row=document.createElement('div');row.className='note-list-row';const actions=document.createElement('div');actions.className='note-list-actions';for(const [label,action] of [['名前変更',()=>renameNote(n.id)],['削除',()=>deleteNote(n.id)]]){const actionButton=document.createElement('button');actionButton.type='button';actionButton.textContent=label;actionButton.setAttribute('aria-label',safeTitle(n)+'を'+label);actionButton.onclick=action;actions.append(actionButton);}row.append(btn,actions);noteSelection?.decorate(row,n);list.append(row);if(grouping.groups.has(n.id)){const details=document.createElement('details');details.className='legacy-copy-group';details.open=expanded(n.id);const summary=document.createElement('summary');summary.textContent='以前の競合コピー '+grouping.groups.get(n.id).length+'件（内容を保管）';const hint=document.createElement('p');hint.textContent='以前の自動複製です。内容は統合・削除せず保管しています。開いて確認・編集できます。';const children=document.createElement('div');details.append(summary,hint,children);rootList.append(details);copyContainers.set(n.id,children);details.ontoggle=()=>{if(details.open===openCopyGroups.has(n.id))return;if(details.open)openCopyGroups.add(n.id);else openCopyGroups.delete(n.id);if(!search&&!grouping.groups.get(n.id).some(x=>x.id===activeId))renderList();};}if(search){n.pages.forEach((p,i)=>{for(const t of p.texts||[]){if(!searchKey(t.text).includes(search))continue;const hit=document.createElement('button');hit.className='page-search-hit';R.highlight(hit,'↳ '+(i+1)+'ページ：'+R.snippet(t.text,$('search').value),$('search').value);hit.onclick=async()=>{if(!await selectNote(n.id))return;await switchPage(i);const p=notePage();if(p.canvas.mode==='infinite'){p.canvas={...p.canvas,x:t.x-30,y:t.y-60,zoom:1};applyCanvas();}renderPage();$('paper').scrollIntoView({block:'start'});};list.append(hit);}});n.pages.forEach((p,i)=>{if([p.ocr?.text,p.handwriting?.text,...Object.values(p.handwritingResults||{}).map(r=>r.text)].some(t=>searchKey(t).includes(search))){const hit=document.createElement('button');hit.className='page-search-hit';R.highlight(hit,'↳ 手書き '+(i+1)+'ページ：'+R.snippet([p.handwriting?.text,p.ocr?.text,...Object.values(p.handwritingResults||{}).map(r=>r.text)].filter(Boolean).join('\n'),$('search').value),$('search').value);hit.title='クリックして右側に元の手書きページを表示';hit.addEventListener('click',()=>openHandwritingSource(n.id,p.id));list.append(hit);}});for(const t of n.transcripts||[]){if(searchKey(t.text).includes(search)){const hit=document.createElement('button');hit.className='page-search-hit';R.highlight(hit,'↳ 音声 '+t.name+'：'+R.snippet(t.text,$('search').value),$('search').value);hit.onclick=async()=>{if(!await selectNote(n.id))return;setTab('audio');requestAnimationFrame(()=>document.getElementById('transcript-'+t.id)?.scrollIntoView({block:'center'}));};list.append(hit);}}}
    });
  }
  async function selectNote(id){
    if(!notes.has(id)||notes.get(id).deleted||notes.get(id).kind==='folder')return false;
    const request=(selectNote.request||0)+1;selectNote.request=request;
    const comparison=noteReference?.active()?noteReference:null;
    if(comparison&&!comparison.beginSwitch())return false;
    try{
      finishSheetText(true);saveView();await flushChanges();if(globalThis.TTBodyFlow?.migrate)await migrateOverflowNotes(id);
      if(selectNote.request!==request)return false;
      let n=notes.get(id);
      if(!n||n.deleted||n.kind==='folder')return false;
      if(viewState)await viewState.prepare(n);if(selectNote.request!==request)return false;n=notes.get(id);if(!n||n.deleted)return false;
      if(comparison?.active()&&!comparison.placeEditor(id))return false;
      if(document.activeElement?.classList?.contains('recognition-edit'))document.activeElement.blur();
      const fromStart=startScreen?.active();
      if(fromStart){startScreen.close();closeSidebar();$('editor').scrollTop=0;}
      activeId=id;restoreView(n);comparison?.applyView(n);window.TTStorage.setItem('suminote_active',id);
      $('note-title').value=n.title;$('note-title').dataset.noteKind=window.TTStart.noteKind(n);$('note-text').value=n.body;$('updated-label').textContent=dateWord(n.updatedAt);$('current-crumb').textContent=safeTitle(n);
      restoreInputMode(n);
      if(comparison?.active())pageFlow?.render();
      meetingMenus?.renderHints();if(!fromStart)renderList();updateWordCount();renderMoveOptions();M?.render();
      comparison?.restoreScroll();viewState?.restore(n);
      return true;
    }finally{comparison?.endSwitch();}
  }
  async function openHandwritingSource(noteId,pageId){
    if(drawing)return;
    if(activeId!==noteId)await selectNote(noteId);
    const n=current();if(!n||n.id!==noteId)return;
    const index=n.pages.findIndex(p=>p.id===pageId);if(index<0)return;
    setTab('ink',false);
    await switchPage(index);
    requestAnimationFrame(()=>{
      if(current()?.id!==noteId||notePage()?.id!==pageId)return;
      if(pageFlow)pageFlow.reveal();else $('paper').scrollIntoView({block:'start'});
    });
  }
  function updateWordCount(){$('word-count').textContent=((current()?.body||'').length+(current()?.pages||[]).reduce((n,p)=>n+(p.texts||[]).reduce((m,t)=>m+t.text.length,0),0)).toLocaleString('ja-JP')+' 文字';}
  function setTab(next,saveMode=true){
    if(drawing)return;
    const requested=next,n=current();
    todoInput=['todo','shopping'].includes(requested);
    if(['text','mixed','todo','shopping'].includes(next))next='ink';
    finishSheetText();editingMode=next;
    if(n&&saveMode&&['todo','shopping'].includes(requested)){
      const view=requested;
      if(!n.noteType&&window.TTStart.noteKind(n)!=='calendar'){n.noteType=window.TTStart.noteKind(n);scheduleSave(n);}
      if(n.listView!==view){n.listsVersion=3;n.listView=view;$('note-title').dataset.noteKind=window.TTStart.noteKind(n);scheduleSave(n);}
      saveInputMode(n,requested);
    }
    taskLists?.render(requested);
    for(const mode of ['text','ink','mixed','handwriting','audio']){$('tab-'+mode).classList.toggle('active',next===mode);$('tab-'+mode).setAttribute(['handwriting','audio'].includes(mode)?'aria-pressed':'aria-selected',String(next===mode));}
    $('text-panel').classList.toggle('hidden',next!=='ink'||!current()?.body);$('ink-panel').classList.toggle('hidden',!['ink','mixed'].includes(next));$('handwriting-panel').classList.toggle('hidden',next!=='handwriting');$('audio-panel').classList.toggle('hidden',next!=='audio');renderRecognition();$('editor').classList.toggle('mixed-mode',next==='mixed');
    if($('legacy-text'))$('legacy-text').hidden=next!=='ink'||!current()?.body;
    if($('copy-saved-body'))$('copy-saved-body').hidden=next!=='ink'||!current()?.body||!blankSharedPaper(current());
    if($('back-to-note'))$('back-to-note').hidden=['text','ink','mixed'].includes(next);
    $('recognize-page').hidden=!['ink','mixed'].includes(next);
    if(next==='audio')meetingMenus?.renderHints();
    applyTextDirection();
    updateInputMode();if(['ink','mixed'].includes(next))requestAnimationFrame(()=>{updatePageUI();resizeCanvas();renderPage();});
  }
  let creatingNote=false;
  function blankSharedPaper(n){
    const p=n?.pages?.[0];
    return !!p&&n.pages.length===1&&!n.listView&&!p.strokes?.length&&!p.background&&!p.objects?.length&&!p.texts?.some(t=>t.id!==C.bodyId||t.text?.length)&&!Object.values(n.lists||{}).some(a=>a?.length);
  }
  function putSharedText(n,text){
    if(!blankSharedPaper(n))throw Error('用紙に内容があるため、コピーを中止しました。');
    const p=n.pages[0];
    text=text.replace(/\r\n?/g,'\n');
    p.texts=[{id:C.bodyId,text,color:'#263a51'}];C.layoutBody(p);
    const flow=window.TTBodyFlow.plan(n,0,$('ink-canvas').getContext('2d'),uid,{offset:0});
    if(flow?.error)throw Error(flow.error);
    if(flow)n.pages=flow.pages;
    if(n.pages.map(page=>C.bodyText(page)?.text||'').join('')!==text)throw Error('本文の改ページを確認できません。取り込みを中止しました。');
    n.pageIndex=0;
  }
  function calPage(){
    const bg=notePage()?.background,m=/^(W[1-9]|D[12]|T[12]|M[123])-(\d{4}-\d\d-\d\d)(?:-[a-z0-9-]+)?\.png$/.exec(bg?.asset?.name)
    return m&&{bg,type:m[1],day:m[2]}
  }
  function calendarPoint(point){
    const p=calPage();if(!p)return
    const {bg,type}=p
    return {...p,x:(point[0]-bg.x)/bg.w*(/^W[456789]$/.test(type)||/-axis-[hv]|-spread/.test(bg.asset.name)?1600:800),y:(point[1]-bg.y)/bg.h*1120}
  }
  function diaryBox(page,j){
    if(/^W7-/.test(page?.background?.asset?.name||'')){
      const work=/-work(?:-|\.)/.test(page.background.asset.name),h=work?188:164;
      return j<5?{x:1055,top:140+j*h,w:510,lines:4}:{x:990+(j-5)*296,top:140+5*h+28,w:278,lines:2}
    }
    return {x:910,top:j<5?140+j*152:900+(j-5)*90,w:650,lines:j<5?4:2}
  }
  function dailyMemo(pos){
    const {bg,y,day}=pos,page=notePage(),note=current()
    const modern=pos.type==='W7',work=/-work(?:-|\.)/.test(bg.asset.name),h=work?188:164,end=140+5*h;
    if(y<140||y>=1080||pos.x<(modern?984:828)||pos.x>1575||/-nomemo(?:-|\.)/.test(bg.asset.name))return
    const j=modern?(y<end?Math.floor((y-140)/h):pos.x<1280?5:6):(y<900?Math.floor((y-140)/152):5+Math.floor((y-900)/90));
    if(work&&j>=5)return
    const {x,top,w,lines}=diaryBox(page,j),id='tt-day-'+j,old=page.texts?.find(a=>a.id===id)
    const date=new Date(Date.parse(day)+j*86400000).toISOString().slice(0,10)
    if(document.getElementById('tt-rule-input'))return
    const a=document.createElement('textarea');a.id='tt-rule-input';a.value=old?.text||''
    const canvas=$('ink-canvas'),host=canvas.parentElement
    const g=geometry(),scale=canvas.getBoundingClientRect().width*g.zoom/g.w
    const unit=bg.h/1120*scale
    a.style.cssText='position:absolute;z-index:25;resize:none;padding:0;border:0;outline:1px solid #7197b5;background:#fffef6ed;color:#213a55;box-sizing:border-box;font-family:sans-serif;overflow:auto'
    Object.assign(a.style,{left:canvas.offsetLeft+(bg.x+x*bg.w/1600-g.x)*scale+'px',top:canvas.offsetTop+(bg.y+top*bg.h/1120-g.y)*scale+'px',width:bg.w*w/1600*scale+'px',height:lines*32*unit+'px',fontSize:20*unit+'px',lineHeight:32*unit+'px'})
    const commit=bindDiary(a,note,page,j)
    a.onblur=()=>{if(commit())a.remove();else a.focus()}
    a.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing){a.value=page.texts.find(t=>t.id===id)?.text||'';a.blur()}}
    host.append(a);a.focus()
  }
  function bindDiary(a,note,page,j,live=false){
    a.dataset.noteId=note.id
    const id='tt-day-'+j,bg=page.background,{x,top,w,lines}=diaryBox(page,j),unit=bg.w/1600,W=window.TTWritingTools;
    const ctx=document.createElement('canvas').getContext('2d'),width=w*unit;
    const find=()=>page.texts?.find(t=>t.id===id);
    let last=find()?.text||'',lastFormat=W.readFormat(find()||{},unit,20),history=false
    a.value=last;a.maxLength=2000;
    a.ttPlannerFormat=live&&a.ttPlannerFormat?{...a.ttPlannerFormat}:lastFormat;
    W.applyTextStyle(a,a.ttPlannerFormat);
    function commit(){
      const fmt=a.ttPlannerFormat||lastFormat,formatted=JSON.stringify(fmt)!==JSON.stringify(lastFormat);
      if(last===a.value&&(!formatted||!a.value))return true
      if(notes.get(note.id)!==note||note.deleted||!note.pages.includes(page)||(find()?.text||'')!==last||find()&&JSON.stringify(W.readFormat(find(),unit,20))!==JSON.stringify(lastFormat)){a.setCustomValidity('用紙が変更されました。内容をコピーしてください');a.reportValidity();return false}
      const sz=fmt.size*unit;ctx.font=(fmt.italic?'italic ':'')+(fmt.bold?'bold ':'')+sz+'px sans-serif';
      let rows=1,line=''
      for(const ch of a.value){
        if(ch==='\n'){rows++;line='';continue}
        if(line&&ctx.measureText(line+ch).width>width){rows++;line=''}
        line+=ch
      }
      if(!live&&rows>lines){a.setCustomValidity(lines+'行まで入力できます');a.reportValidity();return false}
      a.setCustomValidity('')
      if(!history&&page===notePage()){beforeContentChange(['texts']);history=true}
      const previous=find();page.texts=(page.texts||[]).filter(t=>t.id!==id)
      if(a.value)page.texts.push({...previous,id,text:a.value,x:bg.x+x*bg.w/1600,y:bg.y+(top+6)*bg.h/1120,width,lineHeight:Math.max(32*bg.h/1120,sz*1.25),height:lines*32*bg.h/1120,...W.formatFields(fmt,a.value,unit)})
      last=a.value;lastFormat={...fmt};scheduleSave(note);if(page===notePage())renderPage();return true
    }
    a.ttApplyPlannerFormat=fmt=>{a.ttPlannerFormat=fmt;W.applyTextStyle(a,fmt);return commit()};
    a.oninput=e=>{a.setCustomValidity('');if(!e.isComposing)commit()}
    a.oncompositionend=()=>commit()
    return commit
  }
  const plannerWrites=new Map()
  const plannerId=name=>'planner-'+name.replace(/\.png$/,'')
  function findPlannerPaper(name){
    for(const n of notes.values())if(!n.deleted&&!hiddenHere.has(n.id)&&n.kind!=='folder'){
      const p=n.pages?.find(p=>p.background?.asset?.name===name)
      if(p)return [n,p]
    }
  }
  async function ensurePlannerPaper(spec){
    const found=findPlannerPaper(spec.name);if(found)return found
    if(plannerWrites.has(spec.name))return plannerWrites.get(spec.name)
    const job=(async()=>{
      await flushChanges()
      const existing=findPlannerPaper(spec.name);if(existing)return existing
      const id=plannerId(spec.name),drive=window.TTDrive
      if(drive?.connected()&&!notes.has(id)){
        // Load the exact period before creating it, so another device's
        // annotations can be edited in place even when bulk sync is still running.
        try{
          const remote=await drive.plannerNote(id)
          if(remote&&!notes.has(id)){
            const incoming=normalizeNote(remote.value)
            if(incoming){
              await dbWriteMany([incoming]);notes.set(id,incoming);
              versions[id]=remote.revision;synced[id]=signature(incoming);syncedContent[id]=contentSignature(incoming);rememberSyncBase(incoming);storeSyncProgress();
              if(!incoming.deleted){const existing=findPlannerPaper(spec.name);if(existing)return existing;throw Error('既存の手帳が見つかりました。同期して開き直してください')}
            }
          }
        }catch(e){if(notes.has(id)&&!notes.get(id).deleted)throw e;console.warn('手帳の最新版確認を保留しました',e.message)}
      }
      const latestBeforeCreate=findPlannerPaper(spec.name);if(latestBeforeCreate)return latestBeforeCreate
      if(notes.has(id)&&!notes.get(id).deleted)throw Error('保存済みの手帳をメモ一覧から確認してください')
      const n=newNote(spec.title),wide=spec.width>spec.height
      n.id=id;
      const asset=await M.storeFile(await spec.blob(),spec.name,'background',n.id)
      try{
        const latest=findPlannerPaper(spec.name);if(latest){await M.discardCalendarFile(asset.id);return latest}
        const width=wide?297:210,height=width*spec.height/spec.width
        const canvas=C.settings({orientation:wide?'landscape':'portrait',paperWidthMm:width,paperHeightMm:height,lines:'none'})
        const {w,h}=C.geometry(canvas)
        const p={id:id+'-page',canvas,listPageBreakBefore:'hard',texts:[],objects:[],strokes:[],background:{asset,sourceAsset:null,text:'',x:0,y:0,w,h}}
        n.pages=[p];n.lastMode='ink';n.attachments=[asset]
        // Never bake imported ICS subjects into the synchronized note's background.
        await dbWriteMany([n]);notes.set(n.id,n);saveInputMode(n,'pen')
        pendingSyncIds.add(n.id);noteEditedHere(n);requestSync(1500)
        return [n,p]
      }catch(e){if(!notes.has(n.id))await M.discardCalendarFile(asset.id).catch(()=>{});throw e}
    })()
    plannerWrites.set(spec.name,job)
    try{return await job}finally{plannerWrites.delete(spec.name)}
  }
  async function ensureWeeklyPaper(monday){
    const name='W7-'+monday+'.png',found=findPlannerPaper(name);if(found)return found
    const {draw,range}=await import('./calendar.mjs?v=rc54'),canvas=document.createElement('canvas')
    draw(canvas,'W8',range('W8',monday,1)[0],false)
    return ensurePlannerPaper({name,width:canvas.width,height:canvas.height,title:'手帳 '+monday+' 週',blob:()=>new Promise((res,rej)=>canvas.toBlob(b=>b?res(b):rej(Error('用紙画像を作成できません')),'image/png'))})
  }
  function findPlannerDiary(monday,j,layout){
    const modern=findPlannerPaper('W7-'+monday+'.png'),legacy=findPlannerPaper('W9-'+monday+'.png')||findPlannerPaper('W8-'+monday+'.png');
    const hasText=pair=>pair?.[1].texts?.some(x=>x.id==='tt-day-'+j&&x.text);
    return layout==='legacy'?(legacy||modern):(hasText(modern)?modern:hasText(legacy)?legacy:modern||legacy);
  }
  const plannerBridge={
    find:findPlannerPaper,ensure:ensurePlannerPaper,drawStroke,image:a=>M.image(a),
    diary(monday,j,layout){const p=findPlannerDiary(monday,j,layout)?.[1],entry=p?.texts?.find(x=>x.id==='tt-day-'+j);return entry?.text?{text:entry.text,format:window.TTWritingTools.readFormat(entry,p.background.w/1600,20)}:null},
    syncNow(){manualSync=true;requestSync(0)},
    async persist(n,p){
      if(notes.get(n.id)!==n||n.deleted||!n.pages.includes(p))throw Error('メモが更新されました。手帳を開き直してください')
      scheduleSave(n);await flushChanges();noteEditedHere(n);requestSync(1500);if(n.id===activeId)renderPage()
    },
    async addImage(n,p,file,g){
      if(!file.type.startsWith('image/'))throw Error('画像ファイルを選択してください')
      if(n.attachments.length>=1000)throw Error('添付上限です')
      const asset=await M.storeFile(file,file.name,'background',n.id)
      try{
        const image=await M.image(asset)
        const scale=Math.min(g.w*.32/image.naturalWidth,g.h*.32/image.naturalHeight)
        const w=Math.max(20,image.naturalWidth*scale),h=Math.max(20,image.naturalHeight*scale)
        const object={id:uid(),asset,x:g.x+g.w*.5-w/2,y:g.y+g.h*.5-h/2,w,h}
        if(notes.get(n.id)!==n||!n.pages.includes(p)||n.deleted)throw Error('メモが更新されました。再選択してください')
        n.attachments.push(asset);p.objects.push(object);return object
      }catch(e){await M.discardCalendarFile(asset.id).catch(()=>{});throw e}
    }
  }
  async function openPlannerUI(action){
    try{
      if(current())finishSheetText(true)
      const drive=window.TTDrive,storage=window.TTStorage;
      // Opening the planner is a user gesture; respect sign-out/local-only.
      if(autoSync&&!drive?.connected()&&drive?.state()?.clientId&&storage.getItem('drive_account')&&!storage.getItem('drive_signed_out')&&!window.SumiOffline?.localOnly&&navigator.onLine&&navigator.userActivation?.isActive!==false){
        void drive.connect(drive.state().clientId).catch(()=>{})
      }
      const mod=await import('./outlook.mjs?v=rc54')
      outlookView??=mod.setup(notePage,geometry,$('outlook-button'))
      await outlookView.restore()
      void outlookView.syncCalendar(true);requestSync(0)
      const {openPlanner}=await import('./planner.mjs?v=rc54')
      const saved=new Set()
      for(const n of notes.values())if(!n.deleted&&!hiddenHere.has(n.id)&&n.kind!=='folder')for(const p of n.pages||[])if(p.background?.asset?.name)saved.add(p.background.asset.name)
      if(document.getElementById('tt-planner'))return
      await openPlanner(outlookView,async(t,raw,name)=>{
        try{
          for(const n of notes.values()){
            if(n.deleted||hiddenHere.has(n.id)||n.kind==='folder')continue
            const i=n.pages?.findIndex(p=>p.background?.asset?.name===name)
            if(i>=0){if(await selectNote(n.id))await switchPage(i);return}
          }
          await calendarDialog(true,{t,raw})
        }catch{toast('用紙を開けませんでした')}
      },startScreen?.active()?null:mod.period(notePage()?.background),saved,action,(a,monday,j,layout)=>{
        const name='W7-'+monday+'.png'
        const find=()=>findPlannerDiary(monday,j,layout);
        const found=find()
        if(found){bindDiary(a,...found,j,true);return}
        let creating=false
        a.oninput=async e=>{
          if(creating||e.isComposing||!a.value)return
          creating=true;a.dataset.pending='1'
          try{
            if(!find())await ensureWeeklyPaper(monday)
            const pair=find()
            if(!pair){a.setCustomValidity('用紙を作成できません。入力をコピーしてください');a.reportValidity();return}
            const draft=a.value
            saved.add(name)
            const commit=bindDiary(a,...pair,j,true)
            if(a.value){a.value=draft;a.setCustomValidity('別の書き込みがあります。入力をコピーしてください');a.reportValidity();return}
            a.value=draft;commit()
          }catch(e){a.setCustomValidity('保存できません：'+e.message);a.reportValidity()}finally{delete a.dataset.pending;creating=false}
        }
        a.oncompositionend=()=>a.oninput({isComposing:false})
      },plannerBridge)
    }catch(e){console.error(e);toast('カレンダーを開けません。アプリを更新してください')}
  }
  async function calendarDialog(fresh,auto=null){
    try{
      const source=current(),target=source?.pages[source.pageIndex||0]
      if(!fresh&&!target)return
      if(!fresh){finishSheetText(true);contentClipboard?.close();setInsertToolsOpen(false)}
      const {openCalendar}=await import('./calendar.mjs?v=rc54')
      return await openCalendar(fresh,async(mode,count,title,generate)=>{
        await flushChanges()
        const isNew=mode==='new',obj=mode==='object',n=isNew?newNote(title):source
        const stamp=n.updatedAt,assets=[],pages=[]
        function check(){
          if(!isNew&&(current()!==source||target!==n.pages[n.pageIndex||0]||n.deleted||n.updatedAt!==stamp))throw Error('メモが変更されました。開き直してください')
          if(!obj&&!isNew&&n.pages.length+count>200)throw Error('合計200ページまでです。新規手帳を選んでください')
          if((n.attachments?.length||0)+count>1000)throw Error('添付上限を超えます')
          if(obj&&(target.objects?.length||0)>=500)throw Error('別のページに挿入してください')
        }
        let committed=false
        try{
          check()
          for(let k=0;k<count;k++){
            const {blob,name,wide}=await generate(k)
            const asset=await M.storeFile(blob,name,'background',n.id);assets.push(asset)
            const canvas=C.settings({orientation:wide?'landscape':'portrait',paperWidthMm:wide?297:210,paperHeightMm:wide?210:297,lines:'none'})
            const {w,h}=C.geometry(canvas)
            pages.push({id:uid(),canvas,listPageBreakBefore:'hard',texts:[],objects:[],strokes:[],background:{asset,sourceAsset:null,text:'',x:0,y:0,w,h}})
          }
          check()
          if(isNew){n.pages=pages;n.pageIndex=0;n.lastMode='ink';n.attachments=assets;await dbWriteMany([n]);committed=true;notes.set(n.id,n);saveInputMode(n,'pen')}
          else{
            const previous=n.attachments,oldObjects=target.objects,idx=n.pageIndex,len=n.pages.length
            let selected
            if(obj){
              const g=C.geometry(target.canvas),bg=pages[0].background,scale=.9*Math.min(g.w/bg.w,g.h/bg.h)/g.zoom
              beforeContentChange(['objects']);selected=uid()
              target.objects=[...(oldObjects||[]),{id:selected,asset:bg.asset,x:g.x+g.w*.05/g.zoom,y:g.y+g.h*.05/g.zoom,w:bg.w*scale,h:bg.h*scale}]
            }else insertPagesWithHistory(n,pages)
            n.attachments=[...(previous||[]),...assets];n.updatedAt=Math.max(now(),stamp+1);checkedNotes.delete(n)
            try{await dbWriteMany([n]);committed=true}
            catch(err){n.updatedAt=stamp;n.attachments=previous;if(obj)target.objects=oldObjects;else{n.pages.splice(len);n.pageIndex=idx;undoHistory.delete(n.id+':'+pages[0].id)}throw err}
            pendingSyncIds.add(n.id);noteEditedHere(n);requestSync(500)
            setTab('ink');updatePageUI();renderPage();pageFlow?.reveal();if(selected)contentClipboard?.selectObjects([selected]);renderList();return
          }
          pendingSyncIds.add(n.id);noteEditedHere(n);requestSync(500);if(auto?.silent)return;$('search').value='';await selectNote(n.id)
        }catch(e){
          if(committed){toast('保存済みです。メモ一覧から開き直してください');return}
          await Promise.allSettled(assets.map(a=>M.discardCalendarFile(a.id)));throw e
        }
      },auto)
    }catch(e){toast('カレンダーを開けません。アプリを更新してください');console.error(e)}
  }
  async function importPageGroups(groups){
    if(batchBusy||creatingNote)throw Error('別の保存処理が進行中です。');
    batchBusy=true;syncAbort?.abort();
    const staged=[],created=[];
    let saved=false;
    try{
      finishSheetText(true);await flushChanges();
      if(!groups.length)throw Error('ページを選択してください');
      for(const group of groups){
        const n=newNote(group.title);n.folderId=group.folder;n.pages=[];n.lastMode='ink';
        for(const p of group.pages){
          const asset=await M.storeFile(p.blob,'page-'+p.num+'.png','background',n.id);
          staged.push(asset);n.attachments.push(asset);
          const canvas=C.settings({orientation:p.width>p.height?'landscape':'portrait',aspect:p.width/p.height,paperWidthMm:p.paperWidthMm,paperHeightMm:p.paperHeightMm,lines:'none',mode:'page',zoom:1,x:0,y:0});
          const {w,h}=C.geometry(canvas),scale=Math.min(w/p.width,h/p.height);
          n.pages.push({id:uid(),canvas,strokes:[],background:{asset,text:p.text||'',x:(w-p.width*scale)/2,y:(h-p.height*scale)/2,w:p.width*scale,h:p.height*scale}});
        }
        if(!n.pages.length)throw Error('空のNoteは作成できません');
        created.push(n);
      }
      if(created.some(n=>n.folderId&&!folders().some(f=>f.id===n.folderId)))throw Error('保存先が変更されました。選び直してください。');
      await dbWriteMany(created);saved=true;
      for(const n of created){notes.set(n.id,n);pendingSyncIds.add(n.id)}
      requestSync(500);renderList();startScreen?.refresh();
    }catch(e){
      if(!saved){await Promise.allSettled(staged.map(a=>M.discardCalendarFile(a.id)));throw e}
      console.warn(e);
    }finally{batchBusy=false}
  }
  async function createNew(kind='note',sharedText='',source=null){if(kind==='planner')return openPlannerUI();if(kind==='calendar')return calendarDialog(true);if(creatingNote)return;creatingNote=true;try{await flushChanges();const shopping=kind==='shopping',todo=kind==='todo'||shopping;const d=new Date(),title=todo?d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+(shopping?' チェックリスト_'+deviceName():' ToDoリスト'):'';const text=typeof sharedText==='string'?sharedText:'';if(source?.folderId&&!folders().some(f=>f.id===source.folderId))throw Error('保存先を選び直してください');const n=newNote(source?.title||text.trim().split(/\r?\n/)[0].slice(0,65)||title);if(source)n.folderId=source.folderId;if(text)putSharedText(n,text);if(todo){n.noteType=shopping?'shopping':'todo';n.listView='todo';n.lastMode='ink';n.pages[0].canvas=C.settings({...n.pages[0].canvas,paperWidthMm:105,paperHeightMm:148.5,aspect:105/148.5,orientation:'portrait',mode:'page'});}if(shopping){n.listView='shopping';n.lists.shopping=Array.from({length:5},(_,i)=>({id:uid(),text:'',done:false,parentId:'',pageId:n.pages[0].id,sheetY:i*40}));}notes.set(n.id,n);saveInputMode(n,shopping?'shopping':todo?'todo':!isIPad||$('text-focused-mode')?.checked?'text':'pen');await dbWriteMany([n]);pendingSyncIds.add(n.id);noteEditedHere(n);$('search').value='';const opened=await selectNote(n.id);requestSync(500);if(!opened||activeId!==n.id)return;if(todo){setTab(shopping?'shopping':'todo');$('editor').scrollTop=0;}else if(!isIPad){$('note-title').focus();$('note-title').select();}else{$('editor').scrollTop=0;}return n;}finally{creatingNote=false;}}
  let duplicatingNote=false;
  async function duplicateNote(){const n=current();if(!n||duplicatingNote)return;duplicatingNote=true;try{await flushChanges();const copy=window.TTStart.duplicate(n,uid(),uniqueTitle('コピー - '+safeTitle(n)),uid,now());await dbWriteMany([copy]);notes.set(copy.id,copy);pendingSyncIds.add(copy.id);noteEditedHere(copy);await selectNote(copy.id);requestSync(1500);toast('メモを複製しました');}finally{duplicatingNote=false;}}
  async function deleteNote(id=activeId){const n=notes.get(typeof id==='string'?id:activeId);if(M?.recordingNote()===n?.id){toast('録音を停止してから削除してください');return;}if(!n||!confirm('「'+safeTitle(n)+'」を削除しますか？\n'+(syncDeletions?'次回同期時に他の端末でも削除されます。':'この端末の一覧から除きます。他の端末には残ります。')))return;if(n.id===activeId)finishSheetText();await flushChanges();if(!syncDeletions){await hideNotesHere([n.id]);return;}n.deleted=true;await saveImmediate(n);if(n.id===activeId){const others=[...notes.values()].filter(x=>!x.deleted&&x.kind!=='folder').sort((a,b)=>b.updatedAt-a.updatedAt);if(others.length)await selectNote(others[0].id);else await createNew();}openSidebar();toast('メモを削除しました');}

  async function duplicateSelectedNotes(ids){
    if(batchBusy)return;batchBusy=true;syncAbort?.abort();try{finishSheetText(true);await flushChanges();const copies=[],reserved=new Set([...notes.values()].map(safeTitle));
      for(const id of ids){const source=notes.get(id);if(!source||source.deleted||source.kind==='folder')continue;const base='コピー - '+safeTitle(source);let title=uniqueTitle(base),suffix=2;while(reserved.has(title))title=base.slice(0,125)+' ('+(suffix++)+')';reserved.add(title);copies.push(window.TTStart.duplicate(source,uid(),title,uid,now()));}
      if(!copies.length)return;await dbWriteMany(copies);for(const copy of copies){notes.set(copy.id,copy);pendingSyncIds.add(copy.id);}renderList();requestSync(500);toast(copies.length+'件のメモを複製しました');
    }finally{batchBusy=false;}
  }
  async function batchNotes(ids,action,folderId=''){
    if(batchBusy)return;const targets=ids.map(id=>notes.get(id)).filter(n=>n&&!n.deleted&&n.kind!=='folder');if(!targets.length)return;
    if(targets.some(n=>M?.recordingNote()===n.id)){toast('選択したメモの録音を停止してから操作してください');return;}
    if(action==='move'&&folderId&&!folders().some(f=>f.id===folderId)){toast('移動先が見つかりません');return;}
    if(action==='delete'&&!confirm(targets.length+'件のメモをまとめて削除しますか？\n'+targets.slice(0,5).map(safeTitle).join('\n')+(targets.length>5?'\nほか '+(targets.length-5)+'件':'')+'\n'+(syncDeletions?'次回同期時に他の端末でも削除されます。':'この端末の一覧から除きます。他の端末には残ります。')))return;
    if(action==='delete'&&!syncDeletions){finishSheetText();await flushChanges();await hideNotesHere(targets.map(n=>n.id));return;}batchBusy=true;syncAbort?.abort();try{finishSheetText();await flushChanges();const changed=targets.map(n=>({...n,updatedAt:now(),...(action==='delete'?{deleted:true}:{folderId})}));await dbWriteMany(changed);for(const n of changed){notes.set(n.id,n);dirtyNotes.delete(n.id);pendingSyncIds.add(n.id);}noteSelection?.clear();if(action==='delete'&&targets.some(n=>n.id===activeId)&&!startScreen?.active()){const next=[...notes.values()].find(n=>!n.deleted&&n.kind!=='folder');if(next)await selectNote(next.id);else await createNew();}renderList();renderMoveOptions();requestSync();toast(changed.length+'件を'+(action==='delete'?'削除':'移動')+'しました');}catch(e){toast('保存できませんでした：'+e.message);}finally{batchBusy=false;}
  }
  function openSidebar(){document.body.classList.remove('sidebar-collapsed');renderList();$('sidebar').classList.add('open');$('sidebar-shade').classList.add('show');}
  function closeSidebar(){document.body.classList.add('sidebar-collapsed');$('sidebar').classList.remove('open');$('sidebar-shade').classList.remove('show');}

  let displayedSheet=null;
  function resizeCanvas(previousHeight=0){
    if(drawing||panStart||pinchControl?.active())return;
    const c=$('ink-canvas'),rect=c.getBoundingClientRect();if(!rect.width||!rect.height)return;
    // Paper pixels follow document geometry, not toolbar width or CSS zoom.
    // This keeps a dense memo's ink raster reusable across view-only changes.
    const g=geometry(),ratio=Math.min(2,4096/g.w,4096/g.h,Math.sqrt(4000000/(g.w*g.h)));
    const w=Math.max(1,Math.round(g.w*ratio)),h=Math.max(1,Math.round(g.h*ratio));
    if(c.width===w&&c.height===h)return false;
    // Preserve the existing pixels at the same paper coordinates during extension.
    const retain=typeof previousHeight==='number'&&previousHeight>0&&previousHeight<g.h&&inkHasComplete&&inkPresentedPage===notePage()?.id;
    if(retain){
      inkFrame.width=c.width;inkFrame.height=c.height;inkFrame.getContext('2d').drawImage(c,0,0);
    }
    c.width=w;c.height=h;inkHasComplete=retain;
    if(retain)c.getContext('2d').drawImage(inkFrame,0,0,w,h*previousHeight/g.h);
    renderPage();return true;
  }
  const compactPoint=p=>[Math.round(p[0]*10)/10,Math.round(p[1]*10)/10,Math.round(p[2]*100)/100];
  function getCanvasCoords(e){const rect=inkRect||$('ink-canvas').getBoundingClientRect(),g=inkGeometry||geometry();return [(e.clientX-rect.left)/rect.width*g.w/g.zoom+g.x,(e.clientY-rect.top)/rect.height*g.h/g.zoom+g.y,e.pressure>0?clip(e.pressure,.15,1):.5];}
  function canvasTransform(ctx,c){const g=inkGeometry||geometry();ctx.setTransform(c.width/g.w*g.zoom,0,0,c.height/g.h*g.zoom,-g.x*c.width/g.w*g.zoom,-g.y*c.height/g.h*g.zoom);}
  const pencilPatterns=new Map();
  function pencilPattern(ctx,color){if(pencilPatterns.has(color))return pencilPatterns.get(color);if(!document.createElement||!ctx.createPattern)return null;const tile=document.createElement('canvas');tile.width=tile.height=64;const tc=tile.getContext('2d');if(!tc?.createImageData)return null;const data=tc.createImageData(64,64),rgb=/^#[0-9a-f]{6}$/i.test(color)?[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)):[23,23,23];let seed=71633;for(let i=0;i<4096;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const n=seed/4294967296;data.data.set([rgb[0],rgb[1],rgb[2],n<.18?0:Math.round(110+140*Math.pow((n-.18)/.82,.65))],i*4);}tc.putImageData(data,0,0);const pattern=ctx.createPattern(tile,'repeat');if(pattern){if(pattern.setTransform&&typeof DOMMatrix!=='undefined')pattern.setTransform(new DOMMatrix().scale(.85));if(pencilPatterns.size>=24)pencilPatterns.delete(pencilPatterns.keys().next().value);pencilPatterns.set(color,pattern);}return pattern;}
  function drawPencil(ctx,s){const pts=s.points,texture=pencilPattern(ctx,s.color);ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.setLineDash([]);const segment=(a,b)=>{const pressure=clip((a[2]+b[2])/2,.1,1),width=s.size*(.72+.38*pressure);for(let layer=0;layer<2;layer++){ctx.strokeStyle=ctx.fillStyle=layer?(texture||s.color):s.color;ctx.lineCap=layer?'butt':'round';ctx.globalAlpha=layer?(texture ? .78+.20*pressure : .40+.22*pressure):.13+.20*pressure;ctx.lineWidth=Math.max(.35,width*(layer?1:.62));ctx.beginPath();if(a===b){ctx.arc(a[0],a[1],Math.max(.3,ctx.lineWidth/2),0,Math.PI*2);ctx.fill();}else{ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();}}};if(pts.length===1)segment(pts[0],pts[0]);else for(let i=1;i<pts.length;i++)segment(pts[i-1],pts[i]);ctx.restore();}
  function drawStroke(ctx,s){if(!s?.points?.length)return;if(s.shapeStyle&&C.drawStyledShape(ctx,s))return;if(s.tool==='pencil'){drawPencil(ctx,s);return;}const pts=s.points;ctx.save();ctx.strokeStyle=s.color;ctx.fillStyle=s.color;ctx.globalAlpha=s.tool==='marker'?.38:1;ctx.lineCap='round';ctx.lineJoin='round';let width=s.size*(s.tool==='marker'?5.5:1);if(pts.length===1){ctx.beginPath();ctx.arc(pts[0][0],pts[0][1],Math.max(1,width*(.65+pts[0][2]*.55)/2),0,Math.PI*2);ctx.fill();}else if(s.tool==='pen'&&!s.shapeStyle){
      // Batch contiguous segments of equal pressure without dropping input samples.
      let pressure=-1;
      for(let i=1;i<pts.length;i++){
        const a=pts[i-1],b=pts[i],next=a[2]+b[2];
        if(i===1||pressure!==next){
          if(i>1)ctx.stroke();
          pressure=next;ctx.lineWidth=width*(.64+next*.275);
          ctx.beginPath();ctx.moveTo(a[0],a[1]);
        }
        ctx.lineTo(b[0],b[1]);
      }
      ctx.stroke();
    }else{for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];ctx.lineWidth=width*(s.tool==='marker'?1:(.64+((a[2]+b[2])/2)*.55));ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();}}ctx.restore();}
  // Keep up to six ink rasters within a 12-megapixel budget. Zoom changes CSS size, not the bitmap resolution.
  const inkRasters=new Map();let inkWarmFrame=0,inkFrame=null,inkPresentedPage=null,inkHasComplete=false;
  function scheduleInkWarm(){if(inkWarmFrame)return;inkWarmFrame=requestAnimationFrame(()=>{inkWarmFrame=0;if(drawing||panStart||pinchControl?.active()){inkWarmFrame=setTimeout(()=>{inkWarmFrame=0;scheduleInkWarm();},100);return;}renderPage(true);});}
  function drawPageInk(ctx,page,c){
    if(!document.createElement){page.strokes.forEach(s=>drawStroke(ctx,s));return true;}
    const g=geometry(),key=[c.width,c.height,g.x,g.y,g.w,g.h,g.zoom].join(':');
    const cacheId=JSON.stringify([page.id,!!selectionPreviewKeys,key]);
    let cached=inkRasters.get(cacheId);
    const unchanged=cached&&cached.key===key&&cached.strokes.length<=page.strokes.length&&cached.strokes.every((s,i)=>s===page.strokes[i])&&(!cached.partialStroke||cached.partialStroke===page.strokes[cached.strokes.length]);
    if(!unchanged){const bitmap=document.createElement('canvas');bitmap.width=c.width;bitmap.height=c.height;cached={bitmap,key,strokes:[]};}
    const target=cached.bitmap.getContext('2d');
    if(cached.strokes.length!==page.strokes.length){target.save();canvasTransform(target,cached.bitmap);const started=performance.now();while(cached.strokes.length<page.strokes.length){const stroke=page.strokes[cached.strokes.length],points=stroke.points;
      if(!stroke.shapeStyle&&points?.length>256){const offset=cached.pointOffset||0,end=Math.min(points.length,offset+256);drawStroke(target,{...stroke,points:points.slice(offset?offset-1:0,end)});if(end<points.length){cached.partialStroke=stroke;cached.pointOffset=end;}else{cached.strokes.push(stroke);cached.partialStroke=null;cached.pointOffset=0;}}
      else{drawStroke(target,stroke);cached.strokes.push(stroke);}
      if(performance.now()-started>3)break;
    }target.restore();}
    if(cached.strokes.length<page.strokes.length)scheduleInkWarm();
    inkRasters.delete(cacheId);inkRasters.set(cacheId,cached);
    while(inkRasters.size>6||[...inkRasters.values()].reduce((sum,v)=>sum+v.bitmap.width*v.bitmap.height,0)>12000000&&inkRasters.size>1){const id=inkRasters.keys().next().value,old=inkRasters.get(id);old.bitmap.width=old.bitmap.height=0;inkRasters.delete(id);}
    ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(cached.bitmap,0,0);ctx.restore();
    return cached.strokes.length===page.strokes.length;
  }
  // Navigation is local view state: no note revision, full-note write or sync job.
  function saveView(){const n=current();if(!n)return;if(typeof viewState!=='undefined'&&viewState){viewState.save(n);return;}try{window.TTStorage.setItem('tt_view_'+n.id,JSON.stringify({pageId:notePage().id,pages:n.pages.map(p=>({id:p.id,x:p.canvas?.x||0,y:p.canvas?.y||0,zoom:p.canvas?.zoom||1}))}));}catch{}}
  function savedView(id){try{return JSON.parse(window.TTStorage.getItem('tt_view_'+id)||'null');}catch{return null;}}
  function restoreView(n){
    const v=savedView(n.id);
    if(v){const i=n.pages.findIndex(p=>p.id===(v.anchor?.pageId||v.pageId));if(i>=0)n.pageIndex=i;
      for(const p of n.pages){const view=v.pages?.find?.(x=>x?.id===p.id);if(view)p.canvas={...canvasSettings(p),x:Number(view.x)||0,y:Number(view.y)||0,zoom:clip(Number(view.zoom)||1,.25,4)};}}
    applyPaperDisplay(n);
  }
  function drawOrderedPage(ctx,page,c,strokePainter=drawStroke){
    const order=C.layerEntries(page),images=M?.layerImages(page),skip=sheetEditing?.id,query=$('search').value;
    C.drawTexts(ctx,{texts:(page.texts||[]).filter(t=>t.id!==C.bodyId&&!C.isLayerText(t))},skip,query);
    if(!c){C.drawLayerEntries(ctx,order,strokePainter,images,skip,query);return;}
    // Reuse the ink raster for the longest uninterrupted group of strokes.
    let first=0,last=0,run=0;
    for(let i=0;i<=order.length;i++){
      if(order[i]?.kind==='strokes')continue;
      if(i-run>last-first){first=run;last=i;}
      run=i+1;
    }
    C.drawLayerEntries(ctx,order.slice(0,first),drawStroke,images,skip,query);
    const ready=last<=first||drawPageInk(ctx,{id:page.id,strokes:order.slice(first,last).map(e=>e.item)},c);
    C.drawLayerEntries(ctx,order.slice(last),drawStroke,images,skip,query);
    return ready;
  }
  function positionPaperLayers(page){
    taskLists?.refreshPage(editingMode);if(page)window.TTTextSelection?.breakMark($('paper'),page,current()?.pageIndex||0,removePageBreakAt);
    positionSheetEditor();
    window.SumiObjects?.render(page);
    contentClipboard?.render();
  }
  let selectionPreviewKeys=null,outlookView=null;
  function renderPage(inkOnly=false,refreshLayers=false){
    if(startScreen?.active()||pinchControl?.active()||(drawing&&!drawing.shape&&!refreshLayers))return;
    const live=notePage(),page=selectionPreviewKeys&&live?{...live,strokes:live.strokes.filter(o=>!selectionPreviewKeys.has('strokes:'+o.id)),texts:(live.texts||[]).filter(o=>!selectionPreviewKeys.has('texts:'+o.id)),objects:(live.objects||[]).filter(o=>!selectionPreviewKeys.has('objects:'+o.id))}:live,layered=C.hasLayers(page);
    if(!inkOnly){const bar=$('tt-calendar-nav');if(bar)bar.style.display=calPage()?'flex':'none';M?.renderBackground(page,geometry(),layered);outlookView?.render()}
    const c=$('ink-canvas');if(!c.width||!c.height)return;
    inkFrame||=document.createElement('canvas');
    if(inkFrame.width!==c.width)inkFrame.width=c.width;if(inkFrame.height!==c.height)inkFrame.height=c.height;
    const ctx=inkFrame.getContext('2d');ctx.clearRect(0,0,c.width,c.height);ctx.save();canvasTransform(ctx,c);
    let ready=true;
    if(layered)ready=drawOrderedPage(ctx,page,c);
    else if(page){
      C.drawTexts(ctx,{texts:(page.texts||[]).filter(t=>t.id!==C.bodyId)},sheetEditing?.id,$('search').value);
      ready=drawPageInk(ctx,page,c);
    }
    if(drawing?.stroke&&!drawing.preview)drawStroke(ctx,drawing.stroke);
    ctx.restore();
    if(inkPresentedPage!==live?.id){inkPresentedPage=live?.id;inkHasComplete=false;}
    // Prepare changed ink offscreen; retain the complete visible page while it warms.
    if(ready||!inkHasComplete){const front=c.getContext('2d');front.save();front.setTransform(1,0,0,1,0,0);front.clearRect(0,0,c.width,c.height);front.drawImage(inkFrame,0,0);front.restore();if(ready)inkHasComplete=true;}
    if(!inkOnly)positionPaperLayers(page);
  }
  function historyKey(){const n=current(),p=notePage();return n&&p?n.id+':'+p.id:null;}
  function pageSnapshot(fields=['strokes','texts','objects'],page=notePage()){
    const snapshot={};
    for(const field of fields){
      if(field==='strokes')snapshot.strokes=page.strokes.slice();
      else if(field==='pitch')snapshot.pitch=canvasSettings(page).pitch;
      else if(field==='canvas')snapshot.canvas=deepCopy(canvasSettings(page));
      else snapshot[field]=deepCopy(page[field]??(field==='background'?null:[]));
    }
    return snapshot;
  }
  function restorePageSnapshot(snapshot){
    const page=notePage();
    if(Array.isArray(snapshot)){page.strokes=snapshot;return;}
    const {canvas,pitch,...content}=snapshot;
    const tableGeometryChanged=snapshot.objects&&(snapshot.objects.some(o=>o.kind==='table')||page.objects?.some(o=>o.kind==='table'));
    Object.assign(page,content);
    if(canvas){
      const {x,y,zoom}=canvasSettings(page);
      page.canvas={...canvas,x,y,zoom};
    }
    if(pitch!==undefined)page.canvas={...canvasSettings(page),pitch};
    if(snapshot.texts||canvas||pitch!==undefined){applyCanvas();updateWordCount();}
    else if(tableGeometryChanged)applyCanvas();
  }
  function addUndoEntries(key,entries){
    if(!key||!entries.length)return;
    undoHistory.set(key,[...(undoHistory.get(key)||[]),...entries].slice(-40));
    redoHistory.set(key,[]);
    updateUndoUI();
  }
  function captureContentChange(fields){
    const key=historyKey();
    if(!key)return;
    const snapshot=pageSnapshot(fields);
    return ()=>addUndoEntries(key,[snapshot]);
  }
  function beforeInkChange(){const key=historyKey();if(key)addUndoEntries(key,[notePage().strokes.slice()]);}
  function extendWritingSpace(page,stroke){
    if(!page.canvas?.continuous||displayedSheet?.page!==page)return;
    const old=displayedSheet.g.h,b=strokeBounds(stroke);
    if(b.y+b.h+4*canvasSettings(page).pitch/210*1000<old)return;
    if(C.pageGeometry(page).h<=old)return;
    applyCanvas(false,false);
    if(!resizeCanvas(old))renderPage();
  }
  function appendInk(stroke){
    const page=notePage(),index=page.strokes.length;
    page.strokes.push(stroke);
    addUndoEntries(historyKey(),[{inkAppend:{stroke,index}}]);
    extendWritingSpace(page,stroke);
  }
  function beforeContentChange(fields){if(sheetEditing)finishSheetText(true);captureContentChange(fields)?.();}
  function listDeletionSnapshot(){const n=current(),pages=deepCopy(n.pages);return {lists:deepCopy(n.lists),fullPages:pages,pageIndex:n.pageIndex,pageOrder:pages.map(p=>p.id),pages:pages.map(p=>({id:p.id,listPageBreakBefore:p.listPageBreakBefore,listGapBefore:p.listGapBefore,strokes:p.strokes||[],texts:p.texts||[],objects:p.objects||[]}))};}
  function recordListDeletion(before){
    if(!before)return;const n=current(),after=listDeletionSnapshot(),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),changed=new Set([...before.pages,...after.pages].filter(p=>!same(before.pages.find(x=>x.id===p.id),after.pages.find(x=>x.id===p.id))).map(p=>p.id));
    const addedPages=deepCopy(n.pages.filter(p=>!before.pageOrder.includes(p.id))),removedPages=deepCopy(before.fullPages?.filter(p=>!after.pageOrder.includes(p.id))||[]);delete before.fullPages;delete after.fullPages;
    before.pages=before.pages.filter(p=>changed.has(p.id));after.pages=after.pages.filter(p=>changed.has(p.id));
    const key=historyKey(),stack=undoHistory.get(key)||[];stack.push({listDeletion:{before,after,addedPages,removedPages}});undoHistory.set(key,stack.slice(-40));redoHistory.set(key,[]);updateUndoUI();
  }
  function applyListDeletionHistory(action,forward){
    const n=current(),expected=forward?action.before:action.after,next=forward?action.after:action.before,same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    const changedPages=action.addedPages?.length>0||action.removedPages?.length>0;
    if(!same(n.lists,expected.lists)||changedPages&&!same(n.pages.map(p=>p.id),expected.pageOrder)||expected.pages.some(p=>{const live=n.pages.find(x=>x.id===p.id);return !live||!same({id:live.id,listPageBreakBefore:live.listPageBreakBefore,listGapBefore:live.listGapBefore,strokes:live.strokes||[],texts:live.texts||[],objects:live.objects||[]},p);})){toast('行の内容が変更されています。先にその変更を戻してください。');return false;}
    if(changedPages){
      const pages=new Map(n.pages.map(p=>[p.id,p]));for(const p of [...(action.addedPages||[]),...(action.removedPages||[])])if(!pages.has(p.id))pages.set(p.id,deepCopy(p));
      n.pages=next.pageOrder.map(id=>pages.get(id));n.pageIndex=Math.min(next.pageIndex||0,n.pages.length-1);
    }
    n.lists=deepCopy(next.lists);for(const p of next.pages){const live=n.pages.find(x=>x.id===p.id);live.strokes=deepCopy(p.strokes);live.texts=deepCopy(p.texts);live.objects=deepCopy(p.objects);if(p.listPageBreakBefore)live.listPageBreakBefore=p.listPageBreakBefore;else delete live.listPageBreakBefore;if(p.listGapBefore)live.listGapBefore=p.listGapBefore;else delete live.listGapBefore;}
    scheduleSave(n);taskLists?.render(editingMode);pageFlow?.render(true);if(changedPages)updatePageUI();renderPage();renderOCR();queueOCR();return true;
  }

  function undoPageInsertion(action){
    const n=current(),ids=new Set(action.pages.map(p=>p.id));if(action.beforeLists&&JSON.stringify(n.lists)!==JSON.stringify(action.afterLists)){toast('ToDoが変更されています。先にその変更を戻してください');return false;}if(n.pages.every(p=>ids.has(p.id))){toast('最後の1ページは残してください');return false;}
    if(action.beforeLists)n.lists=deepCopy(action.beforeLists);action.pages=deepCopy(n.pages.filter(p=>ids.has(p.id)));n.pages=n.pages.filter(p=>!ids.has(p.id));n.pageIndex=Math.max(0,n.pages.findIndex(p=>p.id===action.previousPageId));if(action.body){const original=n.pages.find(p=>p.id===action.body.pageId);if(original){original.texts=deepCopy(action.body.before.texts);if(action.body.before.pitch!==undefined)original.canvas={...canvasSettings(original),pitch:action.body.before.pitch};}}
    const key=historyKey(),redo=redoHistory.get(key)||[];redo.push({pageInsertion:action});redoHistory.set(key,redo);scheduleSave(n);pageFlow?.render(true);updatePageUI();renderPage();pageFlow?.reveal();return true;
  }
  function redoPageInsertion(action){
    const n=current();if(action.afterLists&&JSON.stringify(n.lists)!==JSON.stringify(action.beforeLists)){toast('ToDoが変更されています。先にその変更を戻してください');return false;}if(n.pages.length+action.pages.length>(action.limit||200)){toast('ページ数の上限です');return false;}if(action.afterLists)n.lists=deepCopy(action.afterLists);const index=Math.min(action.index,n.pages.length);n.pages.splice(index,0,...deepCopy(action.pages));n.pageIndex=action.afterPageId?Math.max(0,n.pages.findIndex(p=>p.id===action.afterPageId)):index;if(action.body){const original=n.pages.find(p=>p.id===action.body.pageId);if(original){original.texts=deepCopy(action.body.after.texts);if(action.body.after.pitch!==undefined)original.canvas={...canvasSettings(original),pitch:action.body.after.pitch};}}
    const key=historyKey(),undo=undoHistory.get(key)||[];undo.push({pageInsertion:action});undoHistory.set(key,undo);scheduleSave(n);pageFlow?.render(true);updatePageUI();renderPage();pageFlow?.reveal();return true;
  }
  function updateUndoUI(){
    const key=historyKey();
    const pending=sheetEditing?.key===key&&sheetEditing?.history?.length;
    $('undo-btn').disabled=!(pending||undoHistory.get(key)?.length);
    $('redo-btn').disabled=!!pending||!redoHistory.get(key)?.length;
  }
  let overflowMigrationTimer=0,overflowMigrationBusy=false;
  function queueOverflowMigration(){
    if(overflowMigrationTimer)return;overflowMigrationTimer=setTimeout(()=>{overflowMigrationTimer=0;migrateOverflowNotes().catch(error=>{console.error(error);toast('用紙外の補正を保存できませんでした。元データを保持しています');});},500);
  }
  async function migrateOverflowNotes(onlyId){
    if(overflowMigrationBusy||syncBusy){if(!onlyId)queueOverflowMigration();return;}
    overflowMigrationBusy=true;let changed=0;
    try{
      const ctx=$('ink-canvas').getContext('2d');
      for(const original of [...notes.values()]){
        if(onlyId&&original.id!==onlyId||original.deleted||original.kind==='folder'||syncConflicts.has(original.id))continue;
        if(original.id===activeId&&(globalThis.document?.activeElement?.closest?.('#list-input-panel')||sheetEditing||(window.TTRowEdit?.active()||window.TTTextSelection?.active())||drawing||panStart||pinchControl?.active())||dirtyNotes.has(original.id)){queueOverflowMigration();continue;}
        const result=window.TTBodyFlow.migrate(original,ctx);if(!result)continue;if(result.error){console.warn(result.error);continue;}
        const stamp=original.updatedAt,before={pages:deepCopy(original.pages),lists:deepCopy(original.lists),pageIndex:original.pageIndex||0};
        const next={...original,...result,updatedAt:Math.max(now(),stamp+1)};try{await dbWriteMany([next]);}catch(error){console.error(error);toast('用紙外の補正を保存できませんでした。元データを保持しています');continue;}
        if(notes.get(original.id)!==original||original.updatedAt!==stamp||dirtyNotes.has(original.id)||original.id===activeId&&(sheetEditing||globalThis.document?.activeElement?.closest?.('#list-input-panel'))){
          const live=notes.get(original.id);if(live)await dbWriteMany([live]);queueOverflowMigration();continue;
        }
        notes.set(next.id,next);pendingSyncIds.add(next.id);changed++;
        const after={pages:deepCopy(next.pages),lists:deepCopy(next.lists),pageIndex:next.pageIndex};
        addUndoEntries(next.id+':'+next.pages[next.pageIndex].id,[{bodyFlow:{before,after}}]);
        if(next.id===activeId&&!startIsOpen()){pageFlow?.render(true);updatePageUI(true);taskLists?.render(editingMode);renderPage();updateInputMode();}
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      if(changed){renderList();startScreen?.refresh();requestSync(500);}
    }finally{overflowMigrationBusy=false;}
    return changed;
  }
  function pageState(note){return {pages:deepCopy(note.pages),lists:note.lists?deepCopy(note.lists):undefined,attachments:deepCopy(note.attachments||[]),pageIndex:note.pageIndex||0,listView:note.listView||'',listsVersion:note.listsVersion||0};}
  async function commitPageDraft(original,draft){
    if(notes.get(original.id)!==original)throw Error('メモが更新されました。開き直して操作してください');finishSheetText(true);window.TTRowEdit?.close();window.TTTextSelection?.close();contentClipboard?.close();lastInkAt=now();syncAbort?.abort();
    const stamp=original.updatedAt,before=pageState(original),next={...original,...draft,updatedAt:Math.max(now(),stamp+1)};await dbWriteMany([next]);
    if(notes.get(original.id)!==original||original.updatedAt!==stamp){const live=notes.get(original.id);if(live)await dbWriteMany([live]);throw Error('処理中にメモが更新されました。もう一度操作してください');}
    notes.set(next.id,next);dirtyNotes.delete(next.id);pendingSyncIds.add(next.id);noteEditedHere(next);const after=pageState(next);addUndoEntries(next.id+':'+next.pages[next.pageIndex].id,[{bodyFlow:{before,after}}]);
    if(activeId===next.id){pageFlow?.render(true);updatePageUI();taskLists?.render(editingMode);renderPage();updateInputMode();}renderList();requestSync(600);return next;
  }
  function applyBodyFlowHistory(action,forward){
    const n=current(),expected=forward?action.before:action.after,next=forward?action.after:action.before;
    if(contentKey(n)!==contentKey({...n,pages:expected.pages,...(expected.lists?{lists:expected.lists}:{}),...(expected.attachments?{attachments:expected.attachments}:{}),...(Object.hasOwn(expected,'listView')?{listView:expected.listView,listsVersion:expected.listsVersion}:{})})){toast('本文が変更されています。先にその変更を戻してください');return false;}
    const zoom=canvasSettings(notePage()).zoom;n.pages=deepCopy(next.pages);if(next.lists)n.lists=deepCopy(next.lists);if(next.attachments)n.attachments=deepCopy(next.attachments);if(Object.hasOwn(next,'listView')){n.listView=next.listView;n.listsVersion=next.listsVersion;}for(const p of n.pages)p.canvas={...canvasSettings(p),zoom};n.pageIndex=next.pageIndex;
    const target=forward?undoHistory:redoHistory,key=historyKey();target.set(key,[...(target.get(key)||[]),{bodyFlow:action}]);
    scheduleSave(n);pageFlow?.render(true);updatePageUI();taskLists?.render(editingMode);renderPage();updateInputMode();pageFlow?.reveal();return true;
  }
  function applyPageHistory(forward){
    if(drawing||contentClipboard?.busy())return;
    finishSheetText();
    const key=historyKey(),page=notePage();
    const source=forward?redoHistory:undoHistory,target=forward?undoHistory:redoHistory;
    const stack=source.get(key),action=stack?.at(-1);
    if(!page||!action)return;
    contentClipboard?.close();
    let inverse=action;
    if(action.bodyFlow){
      if(applyBodyFlowHistory(action.bodyFlow,forward)){stack.pop();updateUndoUI();}
      return;
    }else if(action.listDeletion){
      if(applyListDeletionHistory(action.listDeletion,forward)){stack.pop();const nextKey=historyKey();target.set(nextKey,[...(target.get(nextKey)||[]),action]);updateUndoUI();}
      return;
    }else if(Object.hasOwn(action,'legacyBody')){
      const n=current();inverse={legacyBody:n.body};n.body=action.legacyBody;
      $('note-text').value=n.body;
      const show=editingMode==='ink'&&!!n.body;
      $('text-panel').classList.toggle('hidden',!show);
      if($('legacy-text')){$('legacy-text').hidden=!show;$('legacy-text').open=show;}
      scheduleSave(n);updateWordCount();
    }else if(action.pageInsertion){
      const apply=forward?redoPageInsertion:undoPageInsertion;
      if(apply(action.pageInsertion)){stack.pop();updateUndoUI();}
      return;
    }else{
      if(action.inkAppend){
        const {stroke,index}=action.inkAppend,at=page.strokes.findIndex(s=>s.id===stroke.id);
        if(forward ? at>=0 : at<0){
          toast('同期後の筆跡が変わったため、この操作を戻せません');
          return;
        }
        if(forward)page.strokes.splice(Math.min(index,page.strokes.length),0,stroke);
        else inverse={inkAppend:{stroke:page.strokes.splice(at,1)[0],index:at}};
      }else{
        inverse=Array.isArray(action)?page.strokes.slice():pageSnapshot(Object.keys(action));
        restorePageSnapshot(action);
      }
      scheduleSave(current());
      renderPage();
      renderOCR();
      queueOCR();
    }
    stack.pop();
    target.set(key,[...(target.get(key)||[]),inverse]);
    updateUndoUI();
  }
  function undoInk(){applyPageHistory(false);}
  function redoInk(){applyPageHistory(true);}
  function handleHistoryCommand(e){
    const key=e.key?.toLowerCase(),type=e.inputType;
    const shortcut=(e.ctrlKey||e.metaKey)&&!e.altKey&&(key==='z'||key==='y');
    if(!shortcut&&type!=='historyUndo'&&type!=='historyRedo')return false;
    e.preventDefault();
    if(type==='historyRedo'||shortcut&&(key==='y'||e.shiftKey))redoInk();
    else undoInk();
    return true;
  }
  function distanceToSegment(x,y,ax,ay,bx,by){const dx=bx-ax,dy=by-ay;let t=(dx||dy)?((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy):0;t=clip(t,0,1);return Math.hypot(x-(ax+t*dx),y-(ay+t*dy));}
  function strokeHit(s,x,y){if(s.shapeStyle){const hit=C.shapeHit(s,[x,y],12);if(hit!==null)return hit;}const pts=s.points,threshold=Math.max(14,(s.size||4)*(s.tool==='marker'?5.5:1)/2+12);for(let i=0;i<pts.length;i++){const p=pts[i];if(Math.abs(p[0]-x)>threshold+30||Math.abs(p[1]-y)>threshold+30)continue;if(i===0){if(Math.hypot(x-p[0],y-p[1])<threshold)return true}else{const a=pts[i-1];if(distanceToSegment(x,y,a[0],a[1],p[0],p[1])<threshold)return true}}return false;}
  const inkBounds=new WeakMap();let eraseDirty=null;
  function strokeBounds(s){let b=inkBounds.get(s);if(b)return b;if(s.shapeStyle){b=C.shapeBounds(s,3);if(b){inkBounds.set(s,b);return b;}}let x=Infinity,y=Infinity,r=-Infinity,bottom=-Infinity;for(const p of s.points){x=Math.min(x,p[0]);y=Math.min(y,p[1]);r=Math.max(r,p[0]);bottom=Math.max(bottom,p[1]);}const pad=Math.max(4,(s.size||4)*(s.tool==='marker'?5.5:1));b={x:x-pad,y:y-pad,w:r-x+pad*2,h:bottom-y+pad*2};inkBounds.set(s,b);return b;}
  function redrawErased(){eraseFrame=0;const b=eraseDirty;eraseDirty=null;if(!b)return;const c=$('ink-canvas'),ctx=c.getContext('2d');ctx.save();canvasTransform(ctx,c);ctx.beginPath();ctx.rect(b.x,b.y,b.w,b.h);ctx.clip();ctx.clearRect(b.x,b.y,b.w,b.h);const p=notePage();
    const strokePainter=(ctx,s)=>{if(window.TTEditing.overlap(strokeBounds(s),b))drawStroke(ctx,s);};
    if(drawing?.layered||C.hasLayers(p))drawOrderedPage(ctx,p,null,strokePainter);
    else{C.drawTexts(ctx,{texts:(p.texts||[]).filter(t=>t.id!==C.bodyId)},sheetEditing?.id,$('search').value);for(const s of p.strokes)strokePainter(ctx,s);}
    ctx.restore();
  }
  function eraseAt(pt){const page=notePage();if(!page)return;const target={x:pt[0]-40,y:pt[1]-40,w:80,h:80};let removed=false;const kept=page.strokes.filter(s=>{const b=strokeBounds(s);if(!window.TTEditing.overlap(b,target)||!strokeHit(s,pt[0],pt[1]))return true;removed=true;if(!eraseDirty)eraseDirty={...b};else{const r=Math.max(eraseDirty.x+eraseDirty.w,b.x+b.w),bottom=Math.max(eraseDirty.y+eraseDirty.h,b.y+b.h);eraseDirty.x=Math.min(eraseDirty.x,b.x);eraseDirty.y=Math.min(eraseDirty.y,b.y);eraseDirty.w=r-eraseDirty.x;eraseDirty.h=bottom-eraseDirty.y;}return false;});if(removed){page.strokes=kept;eraseAffected=true;if(!eraseFrame)eraseFrame=requestAnimationFrame(redrawErased);}}
  function drawNewPoints(stroke,points){
    const c=$('ink-canvas'),ctx=drawing.context||=c.getContext('2d',{alpha:true,desynchronized:!/Android/i.test(navigator.userAgent)});
    ctx.save();
    canvasTransform(ctx,c);
    drawStroke(ctx,{...stroke,points});ctx.restore();
  }
  function showLasso(){const g=inkGeometry||geometry(),el=$('lasso-selection');el.removeAttribute('hidden');el.setAttribute('viewBox',[g.x,g.y,g.w/g.zoom,g.h/g.zoom].join(' '));el.querySelector('polygon').setAttribute('points',drawing.points.map(p=>p[0]+','+p[1]).join(' '));}
  function showEraseBox(){const d=drawing,g=inkGeometry||geometry(),box=$('erase-selection');box.hidden=false;
    box.style.left=(Math.min(d.start[0],d.end[0])-g.x)*g.zoom/g.w*100+'%';box.style.top=(Math.min(d.start[1],d.end[1])-g.y)*g.zoom/g.h*100+'%';
    box.style.width=Math.abs(d.end[0]-d.start[0])*g.zoom/g.w*100+'%';box.style.height=Math.abs(d.end[1]-d.start[1])*g.zoom/g.h*100+'%';
  }
  function updatePencilHint(){
    $('pencil-hint').textContent=fingerScroll?'1本指で上下左右に移動。ペンはそのまま書けます。筆記中は指の移動を無効にします。':$('pen-only').checked?'ペンで筆記・2本指で上下左右に移動。1本指で動かすときは「1本指スクロール」をON。':'指やマウスでも描けます。移動には「1本指スクロール」をON。';
  }
  // Text placement is a completed tap, never the beginning of a scroll.
  let textGesture=null,textBoxMode='horizontal-tb',textBoxDraw=false,textBoxBounds=null;
  const textPointers=new Set();
  function openTablePlacement(rows,columns){
    const n=current(),page=notePage(),T=window.TTTableModel;
    if(!n||!page||drawing||contentClipboard?.busy()||!T.validSize(rows,columns))return false;
    if((page.objects?.length||0)>=60){toast('画像と表は1ページ合計60個までです');return false;}
    finishSheetText(true);contentClipboard?.close();
    const g=geometry(),frame={x:g.x,y:g.y,w:g.w/g.zoom,h:g.h/g.zoom};
    const defaultSize=clip(Math.round(canvasSettings(page).textDefaults?.size||T.defaultStyle.size),8,72);
    window.TTTables.place({rows,columns,frame,defaultSize,preview:async()=>{
      let images;try{images=await M?.pageImages(page);}catch{}
      return C.raster(page,frame,drawStroke,images,920);
    },save:box=>{
      const live=current(),target=notePage();
      if(live?.id!==n.id||target?.id!==page.id||drawing||contentClipboard?.busy())return '配置先のページを選び直してください';
      if((target.objects?.length||0)>=60)return '画像と表は1ページ合計60個までです';
      if(box.w>10000||box.h>10000)return '範囲が広すぎます。表を分けて配置してください';
      const [table]=C.objects([{id:uid(),kind:'table',rows,columns,x:box.x,y:box.y,w:box.w,h:box.h,style:{size:box.size}}]);
      if(!table)return '表のサイズを確認してください';
      chooseInputMode('text',false);beforeContentChange(['objects']);
      target.objects||=[];target.objects.push(table);
      scheduleSave(live);updatePageUI();renderPage();
      requestAnimationFrame(()=>{
        if(notePage()!==target)return;
        const rect=$('ink-canvas').getBoundingClientRect(),view=$('editor').getBoundingClientRect(),currentView=geometry();
        const top=rect.top+(table.y-currentView.y)*currentView.zoom/currentView.h*rect.height;
        if(top<view.top||top>view.bottom-48)$('editor').scrollTop+=top-view.top-16;
      });
      toast('表を挿入しました。表をタップするとセルを編集できます');
      return '';
    }});
    return true;
  }
  function tableAt(page,[x,y]){
    const objects=(page?.objects||[]).slice().sort(C.compareLayers);
    for(let i=objects.length-1;i>=0;i--){
      const o=objects[i],dx=x-o.x-o.w/2,dy=y-o.y-o.h/2,cos=Math.cos(o.rotation||0),sin=Math.sin(o.rotation||0);
      if(Math.abs(dx*cos+dy*sin)<=o.w/2&&Math.abs(dy*cos-dx*sin)<=o.h/2)return o.kind==='table'?o:null;
    }
    return null;
  }
  function openTableEditor(table){
    const n=current(),page=notePage(),T=window.TTTableModel;
    if(!n||!page||!page.objects?.includes(table)||drawing||contentClipboard?.busy())return;
    const original=JSON.stringify(T.normalize(table)),originalHeight=table.h,originalWidth=table.w;
    const paper=canvasSettings(page),widthMm=paper.paperWidthMm||(paper.orientation==='landscape'?297:210);
    const pointsPerUnit=widthMm*72/25.4/C.geometry(paper).w;
    finishSheetText(true);contentClipboard?.close();
    window.TTTables.edit(table,draft=>{
      const live=current(),target=notePage()?.objects?.find(o=>o.id===table.id&&o.kind==='table');
      if(live?.id!==n.id||notePage()?.id!==page.id||!target||JSON.stringify(T.normalize(target))!==original)return false;
      const data=T.normalize(draft);
      const sizeAfterEdit=(current,next,original)=>clip(current===original?next:current*(next/original),T.limits.minExtent,T.limits.maxExtent);
      const w=sizeAfterEdit(target.w,draft.w,originalWidth),h=sizeAfterEdit(target.h,draft.h,originalHeight);
      if(!data)return false;
      if(JSON.stringify(data)===original&&w===target.w&&h===target.h)return true;
      beforeContentChange(['objects']);Object.assign(target,data,{w,h});
      scheduleSave(live);updatePageUI();renderPage();
      return true;
    },pointsPerUnit);
  }
  function resetTextGesture(){textGesture=null;textPointers.clear();$('text-box-preview')?.remove();}
  function beginTextGesture(e){
    if(e.pointerType==='mouse'&&e.button!==0)return;
    e.preventDefault();textPointers.add(e.pointerId);
    if(textGesture){textGesture.blocked=true;return;}
    textGesture={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false,blocked:textPointers.size>1,locked:!!sheetEditing,draw:tool==='text'&&textBoxDraw,start:getCanvasCoords(e)};
    try{$('ink-canvas').setPointerCapture(e.pointerId);}catch{}
  }
  function moveTextGesture(e){
    const g=textGesture;if(!g||g.id!==e.pointerId)return;
    e.preventDefault();
    if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>8)g.moved=true;
    if(g.draw&&!g.blocked){const point=getCanvasCoords(e),geo=geometry(),scale=$('ink-canvas').getBoundingClientRect().width/geo.w*geo.zoom;let frame=$('text-box-preview');if(!frame){frame=document.createElement('div');frame.id='text-box-preview';$('paper').append(frame);}Object.assign(frame.style,{left:(Math.min(g.start[0],point[0])-geo.x)*scale+'px',top:(Math.min(g.start[1],point[1])-geo.y)*scale+'px',width:Math.abs(point[0]-g.start[0])*scale+'px',height:Math.abs(point[1]-g.start[1])*scale+'px'});return;}if(g.moved&&!g.blocked&&e.pointerType==='touch')$('editor').scrollTop+=g.lastY-e.clientY;
    if(g.moved&&!g.blocked&&e.pointerType==='touch')paperScrollHost().scrollLeft+=g.lastX-e.clientX;
    g.lastX=e.clientX;g.lastY=e.clientY;
  }
  function endTextGesture(e){
    textPointers.delete(e.pointerId);
    if(!textGesture||textGesture.id!==e.pointerId)return;
    if(e.type==='pointerup')moveTextGesture(e);
    const g=textGesture;textGesture=null;$('text-box-preview')?.remove();
    if(g.draw){
      if(e.type==='pointerup'&&!g.blocked&&!textPointers.size){
        const point=getCanvasCoords(e),callout=textBoxMode==='callout';
        const padding=callout?C.calloutPadding:0,tail=callout?C.calloutTail:0;
        textBoxBounds={width:Math.max(80,Math.abs(point[0]-g.start[0]))-2*padding,
          height:Math.max(80,Math.abs(point[1]-g.start[1]))-2*padding-tail,...(callout?{callout:true}:{})};
        textBoxDraw=false;
        openSheetText([Math.min(g.start[0],point[0])+padding,Math.min(g.start[1],point[1])+padding]);
      }
      return;
    }
    if(e.type==='pointerup'&&!g.moved&&!g.blocked&&!textPointers.size&&sheetEditing?.moveMode){inkRect=null;inkGeometry=null;const point=getCanvasCoords(e),t=sheetEditing.page.texts.find(t=>t.id===sheetEditing.id);if(t){if(t.x!==point[0]||t.y!==point[1])beforeSheetTextChange();t.x=point[0];t.y=point[1];sheetEditing.moveMode=false;$('sheet-text-editor')?.classList.remove('moving');$('sheet-text-move').setAttribute('aria-pressed','false');positionSheetEditor();scheduleSave(current());renderPage();}return;}
    // A deliberate tap starts the next free-text box; a slide only scrolls.
    // Existing text moves only through its explicit Move control.
    if(e.type==='pointerup'&&!g.moved&&!g.blocked&&!textPointers.size&&tool==='body'){inkRect=null;inkGeometry=null;const point=getCanvasCoords(e),pos=calendarPoint(point);if(pos&&!/-axis-[hv]/.test(pos.bg.asset.name)&&/^W[456789]$/.test(pos.type)&&pos.x>=(pos.type==='W7'?984:828)){finishSheetText(true);dailyMemo(pos);return}if(!sheetEditing){const table=tableAt(notePage(),point);if(table){openTableEditor(table);return;}openSheetText(point,true);}placeBodyCaret(point);return;}
    if(e.type==='pointerup'&&!g.moved&&!g.blocked&&!textPointers.size&&tool==='text'){
      inkRect=null;inkGeometry=null;const point=getCanvasCoords(e);finishSheetText();setTool('body');openSheetText(point,true);
    }
  }
  let scrollMomentum=0;
  let panFrame=0,panX=0,panY=0;
  function flushFingerPan(){
    if(panFrame)cancelAnimationFrame(panFrame);
    panFrame=0;
    if(panY)$('editor').scrollTop+=panY;
    if(panX)paperScrollHost().scrollLeft+=panX;
    panX=panY=0;
  }
  function stopScrollMomentum(){if(scrollMomentum)cancelAnimationFrame(scrollMomentum);scrollMomentum=0;}
  function endPaperTouch(e){
    flushFingerPan();const last=touchScroll;touchScroll=null;
    if(e.type!=='touchend'||e.touches?.length||!last||performance.now()-last.time>100)return;
    let vx=last.vx||0,vy=last.vy||0,time=performance.now();
    if(Math.hypot(vx,vy)<.08)return;
    stopScrollMomentum();
    const tick=stamp=>{
      scrollMomentum=0;
      if(drawing||pinchControl?.active())return;
      const dt=Math.min(32,Math.max(1,stamp-time));time=stamp;
      const editor=$('editor'),flow=paperScrollHost(),top=editor.scrollTop,left=flow.scrollLeft;
      editor.scrollTop+=vy*dt;
      flow.scrollLeft+=vx*dt;
      if(editor.scrollTop===top)vy=0;
      if(flow.scrollLeft===left)vx=0;
      const friction=Math.exp(-dt/240);vx*=friction;vy*=friction;
      if(Math.hypot(vx,vy)>.025)scrollMomentum=requestAnimationFrame(tick);
    };
    scrollMomentum=requestAnimationFrame(tick);
  }
  function paperScrollHost(){return typeof pageFlow!=='undefined'&&pageFlow?.scrollHost? pageFlow.scrollHost():$('editor');}
  function onPaperTouch(e){
    if(todoInput)return;
    stopScrollMomentum();
    if(typeof contentClipboard!=='undefined'&&contentClipboard?.active()){e.preventDefault();return;}
    if(tool==='text'||tool==='body'||(shapeTools.includes(tool)&&!panMode)){touchScroll=null;e.preventDefault();return;}
    if(!$('pen-only').checked&&!fingerScroll){touchScroll=null;return;}
    e.preventDefault();
    const fingers=Array.from(e.touches).filter(t=>t.touchType!=='stylus');
    if(drawing||panStart||now()-lastInkAt<90||fingers.length!==(fingerScroll?1:2)){touchScroll=null;return;}
    const x=fingers.reduce((sum,t)=>sum+t.clientX,0)/fingers.length,y=fingers.reduce((sum,t)=>sum+t.clientY,0)/fingers.length,ids=fingers.map(t=>t.identifier).sort().join(',');
    if(e.type==='touchmove'&&touchScroll?.ids===ids){
      const dx=touchScroll.x-x,dy=touchScroll.y-y;
      panX+=dx;panY+=dy;
      if(!panFrame)panFrame=requestAnimationFrame(flushFingerPan);
    }
    const time=performance.now(),previous=touchScroll,dt=previous?Math.max(1,time-previous.time):16;
    const vx=previous?.ids===ids?(previous.x-x)/dt:0,vy=previous?.ids===ids?(previous.y-y)/dt:0;
    touchScroll={ids,x,y,time,vx:clip(vx,-3,3),vy:clip(vy,-3,3)};
  }
  function onPointerDown(e){
    if(todoInput)return;
    if(sheetEditing&&['pen','pencil','marker'].includes(tool)&&e.pointerType==='pen'){
      if(!window.TTBody?.checkpoint())return;
      finishSheetText(true);
    }
    if(outlookView&&!drawing&&e.button===0&&!panMode&&(tool==='body'||e.pointerType==='mouse'&&tool==='pen')){
      const pos=calendarPoint(getCanvasCoords(e)),show=pos&&outlookView.hit(pos.x,pos.y)
      if(show){e.preventDefault();show();return}
    }
    stopScrollMomentum();
    if(pinchControl?.active()||current()?.deleted)return;
    const shape=shapeTools.includes(tool)&&!panMode;
    if(e.pointerType==='pen'){flushFingerPan();touchScroll=null;}
    if(drawing||panStart||(e.pointerType==='mouse'&&e.button!==0)||((shape||panMode)&&e.pointerType==='touch'&&e.isPrimary===false))return;
    const page=notePage();
    if(panMode&&page&&canvasSettings(page).mode==='infinite'){
      e.preventDefault();syncAbort?.abort();
      const canvas=$('ink-canvas'),paper=$('paper');
      panStart={id:e.pointerId,x:e.clientX,y:e.clientY,page,rect:canvas.getBoundingClientRect(),view:canvasSettings(page),paper,dx:0,dy:0,frame:0};
      paper.style.willChange='transform';
      try{canvas.setPointerCapture(e.pointerId);}catch{}
      return;
    }
    if(tool==='text'||tool==='body'){beginTextGesture(e);return;}
    if(!shape&&((fingerScroll&&e.pointerType==='touch')||($('pen-only').checked&&e.pointerType!=='pen'))){e.preventDefault();return;}
    if(!page)return;activePointerType=e.pointerType;e.preventDefault();lastInkAt=now();clearTimeout(ocrIdleTimer);
    // Abort background sync before it can replace a page being written.
    syncAbort?.abort();if(ocrBusy)$('ocr-cancel').click();
    inkRect=$('ink-canvas').getBoundingClientRect();
    inkGeometry=displayedSheet?.page===page&&page.canvas?.continuous?displayedSheet.g:geometry();
    try{$('ink-canvas').setPointerCapture(e.pointerId)}catch{}
    const p=getCanvasCoords(e);
    if(tool==='lasso'){drawing={pointerId:e.pointerId,lasso:true,points:[p]};showLasso();return;}
    if(tool==='range'){drawing={pointerId:e.pointerId,range:true,start:p,end:p};showEraseBox();return;}
    if(shape){drawing={pointerId:e.pointerId,shape:tool,start:p,stroke:{id:uid(),tool:'pen',color:inkColor,size,points:[compactPoint(p)]}};return;}
    if(tool==='eraser'){
      eraseAffected=false;drawing={pointerId:e.pointerId,eraser:true,history:{key:historyKey(),strokes:page.strokes.slice()},layered:C.hasLayers(page)};eraseAt(p);
    }else{
      drawing={pointerId:e.pointerId,stroke:{id:uid(),tool:['marker','pencil'].includes(tool)?tool:'pen',color:inkColor,size,points:[compactPoint(p)]}};
      drawNewPoints(drawing.stroke,[p]);
    }
  }
  function clearPaperPan(){
    if(!panStart)return;
    cancelAnimationFrame(panStart.frame);
    panStart.paper.style.transform='';
    panStart.paper.style.willChange='';
    panStart=null;
  }
  function drawShapePreview(){
    const d=drawing;if(!d?.shape)return;
    const base=$('ink-canvas');
    if(!d.preview){d.preview=document.createElement('canvas');d.preview.className='shape-draw-preview';d.preview.setAttribute('aria-hidden','true');Object.assign(d.preview.style,{pointerEvents:'none',zIndex:'9'});$('paper').append(d.preview);}
    const canvas=d.preview;
    if(canvas.width!==base.width)canvas.width=base.width;if(canvas.height!==base.height)canvas.height=base.height;
    const ctx=canvas.getContext('2d');ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);ctx.save();canvasTransform(ctx,canvas);drawStroke(ctx,d.stroke);ctx.restore();
  }
  function onPointerMove(e){
    if(panStart?.id===e.pointerId){
      const pan=panStart;
      e.preventDefault();
      pan.dx=pan.view.infiniteAxis==='vertical'?0:e.clientX-pan.x;
      pan.dy=pan.view.infiniteAxis==='horizontal'?0:e.clientY-pan.y;
      if(!pan.frame)pan.frame=requestAnimationFrame(()=>{
        pan.frame=0;
        if(panStart===pan)pan.paper.style.transform=`translate3d(${pan.dx}px,${pan.dy}px,0)`;
      });
      return;
    }
    if(tool==='text'||tool==='body'){moveTextGesture(e);return;}
    if(!drawing||e.pointerId!==drawing.pointerId)return;e.preventDefault();lastInkAt=now();
    if(drawing.shape){
      const {shape,start,stroke}=drawing,end=getCanvasCoords(e);
      if(shape!=='line'&&shape!=='arrow'&&Math.hypot(end[0]-start[0],end[1]-start[1])>=2){
        for(let axis=0;axis<2;axis++){
          const delta=end[axis]-start[axis];
          if(Math.abs(delta)<2)end[axis]=start[axis]+(delta<0?-2:2);
        }
      }
      stroke.points=C.shapePoints(shape,start,end,stroke.size);
      if(!shapeFrame)shapeFrame=requestAnimationFrame(()=>{shapeFrame=0;drawShapePreview();});
      return;
    }
    if(drawing.lasso){const p=getCanvasCoords(e),last=drawing.points.at(-1);if(Math.hypot(p[0]-last[0],p[1]-last[1])>3&&drawing.points.length<1000)drawing.points.push(p);showLasso();return;}
    if(drawing.range){drawing.end=getCanvasCoords(e);showEraseBox();return;}
    const samples=e.getCoalescedEvents?.();const events=samples?.length?samples:[e];
    if(drawing.eraser){for(const sample of events)eraseAt(getCanvasCoords(sample));return;}
    const stroke=drawing.stroke,points=stroke.points,tail=[points[points.length-1]];
    for(const sample of events){const p=compactPoint(getCanvasCoords(sample)),last=points[points.length-1];if((last[0]-p[0])**2+(last[1]-p[1])**2>.25||Math.abs(p[2]-last[2])>.05){points.push(p);tail.push(p);}}
    if(tail.length>1)drawNewPoints(stroke,tail);
  }
  function onPointerUp(e){
    if(panStart?.id===e.pointerId){
      const {x,y,page,rect,view}=panStart;
      clearPaperPan();
      const dx=view.infiniteAxis==='vertical'?0:e.clientX-x,dy=view.infiniteAxis==='horizontal'?0:e.clientY-y;
      if(e.type==='pointerup'&&page===notePage()&&rect.width&&rect.height&&(dx||dy)){
        const g=C.geometry(view);
        page.canvas=C.settings({...view,x:view.x-dx/rect.width*g.w/g.zoom,y:view.y-dy/rect.height*g.h/g.zoom});
        applyCanvas(false,false);
        if(!resizeCanvas())renderPage();
        saveView();
      }
      return;
    }
    if(tool==='text'||tool==='body'){endTextGesture(e);return;}
    if(!drawing||e.pointerId!==drawing.pointerId)return;
    if(e.type==='pointerup')onPointerMove(e);
    const d=drawing;if(d.eraser&&eraseDirty){cancelAnimationFrame(eraseFrame);redrawErased();}drawing=null;inkRect=null;inkGeometry=null;lastInkAt=now();
    if(d.shape){d.preview?.remove();if(shapeFrame){cancelAnimationFrame(shapeFrame);shapeFrame=0;}if(e.type==='pointerup'&&d.stroke.points.length>1){appendInk({...d.stroke,shape:d.shape});scheduleSave(current());queueOCR();}renderPage();updateUndoUI();if(e.type==='pointerup')setTool('body');return;}
    if(d.lasso){$('lasso-selection').setAttribute('hidden','');if(e.type==='pointerup'&&d.points.length>=3){const result=C.erasePolygon(notePage().strokes,d.points,uid);if(result.changed){beforeInkChange();notePage().strokes=result.strokes;scheduleSave(current());renderPage();renderOCR();queueOCR();toast('囲んだ範囲の手書きを消しました。「元に戻す」で戻せます');}}updateUndoUI();return;}
    if(d.range){
      $('erase-selection').hidden=true;
      if(e.type==='pointerup'&&Math.abs(d.end[0]-d.start[0])>2&&Math.abs(d.end[1]-d.start[1])>2){
        const result=C.eraseRect(notePage().strokes,d.start,d.end,uid);
        if(result.changed){beforeInkChange();notePage().strokes=result.strokes;scheduleSave(current());renderPage();renderOCR();queueOCR();toast('囲んだ範囲の手書きを消しました。「元に戻す」で戻せます');}
      }return;
    }
    if(!d.eraser)appendInk(d.stroke);
    if(!d.eraser||eraseAffected){
      if(d.history)addUndoEntries(d.history.key,[d.history.strokes]);
      scheduleSave(current(),330);queueOCR();
      if(d.eraser&&d.layered)renderPage();
    }
    if(d.eraser)updateUndoUI();
  }
  function cancelObjectInsertion(e){if(e.key!=='Escape'||imeActive(e)||(!textBoxDraw&&!shapeTools.includes(tool)))return;e.preventDefault();setTool('body');renderPage();}
  function setTool(next){clearPaperPan();if(todoInput&&shapeTools.includes(next))setTab('ink',false);textBoxDraw=false;stopScrollMomentum();hideEraserCursor();if(contentClipboard?.active())contentClipboard.close();if(drawing)onPointerUp({pointerId:drawing.pointerId,type:'pointercancel'});if($('text-focused-mode')?.checked&&['pen','pencil','marker','eraser','range','lasso'].includes(next))next='body';$('shape-help').hidden=!shapeTools.includes(next);$('shape-tools')?.classList.toggle('active',shapeTools.includes(next));finishSheetText();if(tool in toolSizes)toolSizes[tool]=size;tool=next;globalThis.TTStylus?.observeTool(next);size=toolSizes[next]||toolSizes.pen;$('pen-size').value=String(size);if(['pen','pencil','marker'].includes(next))paletteKind=next;inkColor=penPalettes[paletteKind][paletteSlots[paletteKind]];if(next==='pencil')pencilPattern($('ink-canvas').getContext('2d',{alpha:true,desynchronized:!/Android/i.test(navigator.userAgent)}),inkColor);renderPalette();$('sheet-text-help').hidden=next!=='text';if(next==='range'||next==='lasso'||shapeTools.includes(next)){panMode=false;applyCanvas(false);} $('erase-help').hidden=!['range','lasso'].includes(next);$('erase-help').textContent=(next==='lasso'?'ペンで自由に囲み、離すと囲みを閉じて内側の手書きを消します。':'ペンで対角線にドラッグすると、四角の中の手書きを消します。')+'資料画像・入力テキストは消えません。「元に戻す」で復元できます。';$('pen-tools')?.classList.toggle('active',['pen','pencil','marker'].includes(next));$('erase-tools')?.classList.toggle('active',['eraser','range','lasso'].includes(next));if(['pen','pencil','marker'].includes(next)){$('pen-tools').querySelector('.tool-label').textContent={pen:'ペン',pencil:'鉛筆',marker:'蛍光ペン'}[next];$('pen-tools').querySelector('summary').dataset.toolChoice=next;}if(shapeTools.includes(next)){$('shape-tools').querySelector('summary').dataset.toolChoice=next;$('shape-tools').querySelector('summary').title='図形：'+C.shapeLabels[next]+'（▼で種類を選択）';}if(['eraser','range','lasso'].includes(next)){$('erase-tools').querySelector('.tool-label').textContent={eraser:'消しゴム',range:'範囲消し（四角）',lasso:'範囲消し（自由）'}[next];$('erase-tools').querySelector('summary').dataset.toolChoice=next;}['pen','pencil','marker','eraser','range','lasso','text','body',...shapeTools].forEach(t=>$('tool-'+t).classList.toggle('selected',t===tool));updateInputMode();}
  let pageInfoTimer=0,pageSwitchFrame=0;
  function updatePageUI(fast=false){applyPaperDisplay();pageFlow?.render();applyCanvas(!fast);clearTimeout(pageInfoTimer);if(!fast)renderOCR();const n=current();if(!n)return;$('page-label').textContent=(n.pageIndex+1)+'/'+n.pages.length+'ページ';$('prev-page').disabled=n.pageIndex===0;$('next-page').disabled=n.pageIndex>=n.pages.length-1;$('delete-page').disabled=n.pages.length<=1;updateUndoUI();}
  function addPage(){if(drawing)return;finishSheetText();contentClipboard?.close();const n=current();if(!n)return;if(n.pages.length>=200){toast('ページ数の上限です。新しいメモを作成してください');return;}n.pages.push({id:uid(),listPageBreakBefore:'hard',canvas:{...canvasSettings(notePage()),x:0,y:0},strokes:[],texts:[],objects:[]});n.pageIndex=n.pages.length-1;scheduleSave(n);updatePageUI();renderPage();pageFlow?.reveal();}
  function transferPage(move=false){
    finishSheetText();const source=current(),page=notePage();if(!source||!page)return;
    const dialog=document.createElement('dialog'),body=document.createElement('div');body.className='dialog-body';const heading=document.createElement('h2');heading.textContent=move?'別メモへページを移動':'別メモへページをコピー';const select=document.createElement('select');
    for(const n of notes.values()){if(n.id===source.id||n.deleted||n.kind==='folder')continue;const o=document.createElement('option');o.value=n.id;o.textContent=safeTitle(n);select.append(o);}
    const message=document.createElement('p');message.textContent='選んだメモの末尾に追加します。移動元が1ページの場合は、空白ページを残します。';const go=document.createElement('button');go.textContent=move?'移動する':'コピーする';go.disabled=!select.options.length;const cancel=document.createElement('button');cancel.textContent='キャンセル';cancel.onclick=()=>dialog.close();
    go.onclick=async()=>{go.disabled=true;try{await flushChanges();const target=notes.get(select.value);if(!target||target.deleted||target.pages.length>=200)throw Error('移動先を選び直してください（上限200ページ）');const src=deepCopy(source),dst=deepCopy(target),srcKey=signature(source),dstKey=signature(target),copy=deepCopy(page);copy.id=uid();const assets=new Map();
      async function cloneAssets(v){if(!v||typeof v!=='object')return;if(v.id&&v.noteId&&v.type&&v.name){if(!assets.has(v.id))assets.set(v.id,await M.storeFile(await M.file(v),v.name,v.kind,dst.id));return deepCopy(assets.get(v.id));}for(const k of Object.keys(v)){const replacement=await cloneAssets(v[k]);if(replacement)v[k]=replacement;}}
      await cloneAssets(copy);dst.attachments||=[];dst.attachments.push(...assets.values());dst.pages.push(copy);dst.lists||={shopping:[],todo:[]};dst.lists.todo||=[];const tasks=(src.lists?.todo||[]).filter(t=>t.pageId===page.id),ids=new Map(tasks.map(t=>[t.id,uid()]));dst.lists.todo.push(...tasks.map(t=>({...deepCopy(t),id:ids.get(t.id),parentId:ids.get(t.parentId)||'',pageId:copy.id})));dst.listsVersion=3;
      if(move){src.pages=src.pages.filter(p=>p.id!==page.id);if(!src.pages.length)src.pages=[{id:uid(),canvas:deepCopy(page.canvas),strokes:[],texts:[],objects:[]}];src.pageIndex=clip(src.pageIndex,0,src.pages.length-1);if(src.lists?.todo)src.lists.todo=src.lists.todo.filter(t=>t.pageId!==page.id);}
      if(signature(notes.get(source.id))!==srcKey||signature(notes.get(target.id))!==dstKey)throw Error('処理中にメモが更新されました。もう一度お試しください');dst.updatedAt=now();src.updatedAt=now();notes.set(dst.id,dst);if(move)notes.set(src.id,src);try{await dbWriteMany(move?[src,dst]:[dst]);}catch(e){notes.set(target.id,target);notes.set(source.id,source);throw e;}pendingSyncIds.add(dst.id);if(move)pendingSyncIds.add(src.id);renderList();updatePageUI();renderPage();requestSync();dialog.close();toast(move?'ページを移動しました':'ページをコピーしました');
    }catch(e){message.textContent=e.message;go.disabled=false;}};
    body.append(heading,select,message,go,cancel);dialog.append(body);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();
  }
  function movePage(delta){if(drawing)return;finishSheetText();contentClipboard?.close();const n=current();if(!n)return;const from=n.pageIndex,to=from+delta;if(to<0||to>=n.pages.length)return;const [page]=n.pages.splice(from,1);n.pages.splice(to,0,page);n.pageIndex=to;scheduleSave(n);updatePageUI();renderPage();pageFlow?.reveal();}
  function organizePages(ids=null,preset="new"){
    if(batchBusy||drawing)return;
    if(!ids){finishSheetText(true);contentClipboard?.close()}
    const sources=ids?ids.map(id=>notes.get(id)):[current()];
    if(!sources.length||sources.some(n=>!n||n.deleted||n.kind==='folder'))return;
    const n=sources[0],selected=new Set([n.pages[n.pageIndex||0].id]);
    const el=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e};
    const dialog=el('dialog'),grid=el('div'),info=el('p'),status=el('p'),buttons=el('div');
    dialog.className='page-delete-dialog page-organizer';grid.className='page-delete-grid';buttons.className='action-row';
    const select=(label,items)=>{const e=el('select');e.setAttribute('aria-label',label);for(const [id,t] of items)e.add(new Option(t,id));return e};
    const mode=select('操作',ids?[['new','新しいNoteに結合'],['append','先頭のNoteに残りを結合']]:[['new','新しいNoteに抽出'],['append','別のNoteに挿入・結合'],['delete','選択ページを削除']]);
    const targets=[...notes.values()].filter(t=>!t.deleted&&t.kind!=='folder'&&t.id!==n.id&&!hiddenHere.has(t.id)).sort((a,b)=>b.updatedAt-a.updatedAt);
    const target=select('挿入先',targets.map(t=>[t.id,safeTitle(t)+'（'+t.pages.length+'ページ）']));
    const folder=select('保存先',[['','未分類'],...folders().map(f=>[f.id,folderPath(f.id)])]);
    folder.value=n.folderId||'';
    const pos=select('挿入位置',[]),name=el('input');name.maxLength=140;name.setAttribute('aria-label','Note名');
    name.value=uniqueTitle((ids?'結合 - ':'抽出 - ')+safeTitle(n));
    const go=el('button'),cancel=el('button','キャンセル'),all=el('button','全選択'),none=el('button','選択解除');
    let busy=false,expected;
    const stamps=sources.map(t=>signature(t));
    function positions(){
     pos.replaceChildren();expected=notes.get(target.value);
     if(!expected)return;
     pos.add(new Option('末尾に結合',String(expected.pages.length)));
     expected.pages.forEach((p,i)=>pos.add(new Option(i?i+'ページの後に挿入':'先頭に挿入',String(i))));
     pos.dataset.stamp=signature(expected);
    }
    function update(){
     const del=mode.value==='delete',fresh=mode.value==='new';
     name.hidden=folder.hidden=!fresh;target.hidden=pos.hidden=!!ids||fresh||del;
     const count=ids?sources.reduce((s,t)=>s+t.pages.length,0):selected.size;
     info.textContent=ids?'結合順　'+sources.map((t,i)=>(i+1)+'. '+safeTitle(t)+'（'+t.pages.length+'ページ）').join(' → '):count+' / '+n.pages.length+' ページを選択中';
     go.textContent=del?'削除する':fresh?(ids?'結合して作成':'抽出して作成'):ids?'先頭に選んだNoteの末尾に結合':'挿入する';
     go.className=del?'danger':'primary-small';
     go.disabled=!count||(del&&count===n.pages.length)||(!target.hidden&&!target.value);
     status.textContent=del?'最低1ページは残してください。':!target.hidden&&!target.value?'挿入先のNoteがありません。':'元のページは残ります。録音・旧本文・ページに紐づかない添付は元のNoteに残ります。';
     for(const b of grid.children)b.setAttribute('aria-pressed',String(selected.has(b.dataset.pageId)));
    }
    dialog.append(el('h3',ids?'Noteを結合':'ページの整理'),mode,info);
    if(!ids)dialog.append(all,none,grid);
    dialog.append(name,folder,target,pos,status,buttons);buttons.append(cancel,go);
    cancel.onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.oncancel=e=>{if(busy)e.preventDefault()};
    all.onclick=()=>{for(const p of n.pages)selected.add(p.id);update()};none.onclick=()=>{selected.clear();update()};
    mode.value=preset;mode.onchange=update;target.onchange=()=>{positions();update()};positions();
    go.onclick=async()=>{
     if(busy||batchBusy)return;
     const del=mode.value==='delete',fresh=mode.value==='new',dest=fresh?null:ids||del?n:expected;
     if(del&&!confirm('「'+safeTitle(n)+'」の '+n.pages.flatMap((p,i)=>selected.has(p.id)?[i+1]:[]).join('、')+' ページを削除しますか？'))return;
     if(dest&&!del&&!confirm('「'+safeTitle(dest)+'」にページを追加しますか？'+(TTStorage.getItem('googleAuto:'+dest.id)?' このNoteはGoogle Tasksと連携中です。追加したToDoも送信される場合があります。':'')))return;
     const staged=[];let saved=false;
     busy=batchBusy=dialog.inert=true;syncAbort?.abort();
     try{
      await flushChanges();
      const verify=()=>{
       if(sources.some((t,i)=>notes.get(t.id)!==t||signature(t)!==stamps[i])||dest&&!ids&&!del&&(notes.get(dest.id)!==dest||signature(dest)!==pos.dataset.stamp))throw Error('Noteが更新されました。閉じて選び直してください');
       if([...sources,dest].some(t=>t&&M.recordingNote()===t.id))throw Error('録音を停止してから操作してください');
       if(fresh&&folder.value&&!folders().some(f=>f.id===folder.value))throw Error('保存先を選び直してください');
      };
      verify();
      if(del){
       const keep=n.pages.filter(p=>!selected.has(p.id)),index=n.pages.findIndex(p=>selected.has(p.id));
       const part=TTStart.pageSubset(n,keep.map(p=>p.id));
       await commitPageDraft(n,{...part,pageIndex:Math.min(index,keep.length-1)});saved=true;
       pageFlow?.reveal();
      }else{
       if(fresh&&!name.value.trim())throw Error('Note名を入力してください');
       const draft=fresh?newNote(name.value.trim()):deepCopy(dest);
       if(fresh){draft.pages=[];draft.folderId=folder.value;draft.lastMode='ink'}
       const parts=ids?sources.slice(fresh?0:1).map(t=>TTStart.pageSubset(t,t.pages.map(p=>p.id))):[TTStart.pageSubset(n,selected)];
       const added=TTStart.combinePages(draft,parts,fresh?0:ids?draft.pages.length:Number(pos.value),uid);
       const files=new Map();
       async function copyAssets(obj){
        if(!obj||typeof obj!=='object')return;
        for(const key of Object.keys(obj)){
         if(key==='points'||key==='strokes'||key==='texts')continue;
         const v=obj[key];if(!v||typeof v!=='object')continue;
         if(v.id&&v.noteId&&v.type&&v.name){
          if(!files.has(v.id)){
           status.textContent='添付をコピー中 '+(files.size+1)+'件目';
           const asset=await M.storeFile(await M.file(v),v.name,v.kind,draft.id);
           staged.push(asset);files.set(v.id,asset);
          }
          obj[key]=deepCopy(files.get(v.id));
         }else await copyAssets(v);
        }
       }
       await copyAssets(added);draft.attachments||=[];draft.attachments.push(...staged);
       if(draft.attachments.length>1000)throw Error('添付が1000件を超えます');
       verify();draft.updatedAt=Math.max(now(),(dest?.updatedAt||0)+1);
       await dbWriteMany([draft]);
       if(dest&&(notes.get(dest.id)!==dest||signature(dest)!==(ids?stamps[0]:pos.dataset.stamp))){
        const live=notes.get(dest.id);
        if(live)await dbWriteMany([live]);
        throw Error('保存中に挿入先が変更されました。開き直してください');
       }
       saved=true;
       notes.set(draft.id,draft);pendingSyncIds.add(draft.id);noteEditedHere(draft);requestSync(500);
       if(dest?.id===activeId){pageFlow?.render(true);updatePageUI();renderPage();taskLists?.render(editingMode)}
       renderList();startScreen?.refresh();
      }
      dialog.close();toast(del?'ページを削除しました':fresh?'新しいNoteを作成しました':'ページを追加しました');
     }catch(e){
      if(!saved)await Promise.allSettled(staged.map(a=>M.discardCalendarFile(a.id)));
      status.textContent=saved?'保存済みです。一覧を開き直してください。':e.message;
      if(saved)go.disabled=true;
     }finally{busy=batchBusy=dialog.inert=false}
    };
    document.body.append(dialog);dialog.showModal();
    if(ids){update();return}
    for(const [i,p] of n.pages.entries()){const b=document.createElement('button');b.dataset.pageId=p.id;b.textContent=(i+1)+'ページ · 読み込み中';b.onclick=()=>{if(selected.has(p.id))selected.delete(p.id);else selected.add(p.id);update();};grid.append(b);}update();
    (async()=>{for(const [i,p] of n.pages.entries()){if(!dialog.open)break;const button=grid.children[i];if(!button)break;try{const g=C.geometry(p.canvas),overflow=C.pageGeometry(p).h>g.h+1,images=await M?.pageImages(p);if(!dialog.open)break;const canvas=C.raster(p,{x:0,y:0,w:g.w,h:g.h},drawStroke,images,360);const ctx=canvas.getContext('2d'),scale=canvas.width/g.w;ctx.save();ctx.scale(scale,scale);ctx.font='20px sans-serif';ctx.fillStyle='#213a55';for(const kind of ['shopping','todo'])for(const item of n.lists?.[kind]||[])if(item.pageId===p.id)ctx.fillText((item.noCheck?'':item.done?'☑ ':'☐ ')+item.text,20,item.sheetY+28,g.w-40);ctx.restore();button.replaceChildren(canvas,document.createTextNode((i+1)+'ページ'+(overflow?'（用紙外に続きあり）':'')));}catch{button.textContent=(i+1)+'ページ · プレビュー取得不可';}await new Promise(resolve=>requestAnimationFrame(resolve));}})();
  }
  async function switchPage(newIndex,options={}){
    if(drawing)return;const source=current();if(sheetEditing?.id===C.bodyId&&!window.TTBody?.checkpoint()){await window.TTBody?.ready();if(current()!==source)return;}stopScrollMomentum();finishSheetText(true);const n=current();if(!n)return;const index=clip(newIndex,0,n.pages.length-1);if(index===n.pageIndex)return;
    const editor=$('editor'),scroll={top:editor.scrollTop,left:editor.scrollLeft};contentClipboard?.close();n.pageIndex=index;updatePageUI(true);if(!resizeCanvas())renderPage();
    if(options.reveal!==false)pageFlow?.reveal();else{editor.scrollTop=scroll.top;editor.scrollLeft=scroll.left;}
    saveView();cancelAnimationFrame(pageSwitchFrame);const target=notePage();
    if(tool==='body')pageSwitchFrame=requestAnimationFrame(()=>{if(notePage()===target&&tool==='body'){openSheetText(options.point||[40,0],true);if(options.point)placeBodyCaret(options.point);}});
  }
  function saveFile(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
  async function exportPNG(pixelRatio=1){
    const p=notePage(),n=current();if(!p||!n)return;
    finishSheetText(true);
    const page=deepCopy(p),g=geometry(),area={x:g.x,y:g.y,w:g.w/g.zoom,h:g.h/g.zoom};
    const name=escapeName(safeTitle(n))+(pixelRatio===2?'_高画質':'')+'.png';
    try{
      const images=await M.pageImages(page),canvas=C.raster(page,area,drawStroke,images,2100,pixelRatio);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if(!blob)throw Error('画像を作成できませんでした');
      saveFile(blob,name);
    }catch(e){toast(e.message);}
  }
  async function exportBackup(){await flushChanges();const data={format:'SumiNote',version:1,exportedAt:new Date().toISOString(),notes:[...notes.values()].filter(n=>!n.deleted)};saveFile(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),'TT_Notes_backup_'+new Date().toISOString().slice(0,10)+'.json');toast('全メモをバックアップしました');}
  async function importBackup(file){if(file.size>35*1024*1024){toast('ファイルが大きすぎます（35MBまで）');return}let s=await file.text();let incoming=[];const ext=file.name.split('.').pop().toLowerCase();if(ext==='json'){let obj;try{obj=JSON.parse(s)}catch{toast('JSON形式として読み込めません');return;}if(obj?.format!=='SumiNote'||!Array.isArray(obj.notes)){toast('TT_Notes（旧SumiNote）のバックアップではありません');return;}incoming=obj.notes.map(normalizeNote).filter(Boolean).map(n=>({...n,deleted:false}));}else if(ext==='txt'||ext==='md'){incoming=[newNote(file.name.replace(/\.(txt|md)$/i,''),s)];}else{toast('JSON、TXT、MDのみ読み込めます');return;}
    if(!incoming.length){toast('読み込めるメモがありません');return;}
    await flushChanges();for(const n of incoming){const existing=notes.get(n.id);if(existing&&existing.updatedAt>=n.updatedAt){n.id=uid();n.title=uniqueTitle(safeTitle(n),'',true);}if(n.kind!=='folder')n.title=uniqueTitle(n.title,n.id);n.updatedAt=now()+1;notes.set(n.id,n);}await dbWriteMany(incoming);renderList();const first=incoming.find(n=>n.kind!=='folder');if(first)await selectNote(first.id);requestSync(1400);toast(incoming.length+'件のメモを読み込みました');}


  let syncAbort=null;
  let versions = JSON.parse(window.TTStorage.getItem('suminote_versions')||'{}');
  let synced = JSON.parse(window.TTStorage.getItem('suminote_synced')||'{}');
  function cloudFeedback(s,error=false){$('cloud-feedback').textContent=s;$('cloud-feedback').classList.toggle('error',error);}
  function noteEditedHere(n){
    if(!n||n.deleted||n.kind==='folder'||n.id===lastEditedHere)return;
    lastEditedHere=n.id;
    try{window.TTStorage.setItem('tt_start_last_edited',n.id);}catch{}
  }
  function updateCloudUI(){}
  const legacySignature=n=>{const s=JSON.stringify(n);let a=2166136261,b=5381;for(let i=0;i<s.length;i++){a=Math.imul(a^s.charCodeAt(i),16777619);b=Math.imul(b,33)^s.charCodeAt(i);}return s.length+':'+(a>>>0)+':'+(b>>>0);};
  const signature=n=>{if(!n)return legacySignature(n);const {pageIndex,...content}=n;content.pages=n.pages?.map(p=>{const {x,y,zoom,...canvas}=p.canvas||{};return {...p,canvas};});return 'v65:'+legacySignature(content);};
  function migrateViewSignature(input,n){const previous=synced[n.id];if(previous&&!previous.startsWith('v65:')&&(previous===legacySignature(input)||previous===legacySignature(n)))synced[n.id]=signature(n);}
  let indexStamp=window.TTStorage.getItem('tt_index_stamp_v170')||'',cycleStamp='',cycleResolved=true,pullCursor='',cloudNoteCount=window.TTStorage.getItem('tt_cloud_note_count')===null?null:Number(window.TTStorage.getItem('tt_cloud_note_count')),syncConfirmed=false,cleanupComplete=false,pullQueue=[],pullChecked=0,pullTotal=0;const syncFailures=new Map();
  const cloudRecentKey='tt_start_cloud_recent';
  let cloudRecent=null,cloudRecentReady=false,cloudRecentScan=null,scanningCloudRecent=false;
  const cloudDates=new Map();
  try{
    const saved=window.TTStorage.getItem(cloudRecentKey);
    if(saved!==null){cloudRecent=JSON.parse(saved);cloudRecentReady=true;}
  }catch{}
  function mostRecentCloudEdit(best,id,updatedAt){
    const at=Number(updatedAt);
    return typeof id==='string'&&at>0&&Number.isFinite(at)&&(!best||at>best.updatedAt||at===best.updatedAt&&id<best.id)?{id,updatedAt:at}:best;
  }
  function setCloudRecent(latest){
    if(cloudRecentReady&&latest?.id===cloudRecent?.id&&latest?.updatedAt===cloudRecent?.updatedAt)return;
    cloudRecent=latest;cloudRecentReady=true;
    try{window.TTStorage.setItem(cloudRecentKey,JSON.stringify(latest));}catch{}
  }
  function rememberCloudDate(note,revision){
    if(note.deleted||note.kind==='folder')return;
    cloudDates.set(note.id,{revision,updatedAt:note.updatedAt});
    if(scanningCloudRecent)cloudRecentScan=mostRecentCloudEdit(cloudRecentScan,note.id,note.updatedAt);
  }
  const startIsOpen=()=>typeof startScreen!=='undefined'&&startScreen?.active();
  const syncConflicts=new Map();let syncErrorStreak=0,sendPeak=0,receivePeak=0;
  function batchProgress(title,total,left){
    const done=Math.max(0,total-left);
    return title+' '+done+'/'+total+'件 ('+Math.floor(done*100/Math.max(1,total))+'%)';
  }
  const syncBases=new Map();let syncBaseBytes=0;const syncBaseSizes=new Map();
  function rememberSyncBase(n){if(!n)return;const text=JSON.stringify(n);syncBaseBytes-=syncBaseSizes.get(n.id)||0;syncBases.delete(n.id);syncBaseSizes.delete(n.id);if(text.length>1000000)return;syncBases.set(n.id,JSON.parse(text));syncBaseSizes.set(n.id,text.length);syncBaseBytes+=text.length;while(syncBaseBytes>4000000||syncBases.size>10){const id=syncBases.keys().next().value;syncBaseBytes-=syncBaseSizes.get(id)||0;syncBaseSizes.delete(id);syncBases.delete(id);}}
  function mergeIndependentNotes(base,local,remote){
    if(!base||!local||!remote||base.id!==local.id||local.id!==remote.id||local.deleted||remote.deleted)return null;
    const clean=n=>{const c=deepCopy(n);delete c.updatedAt;delete c.lastMode;delete c.pageIndex;for(const p of c.pages||[])for(const k of ['zoom','x','y'])if(p.canvas)delete p.canvas[k];return c;};
    const b=clean(base),l=clean(local),r=clean(remote),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),FAIL=Symbol();
    const scalar=(b,l,r)=>eq(l,r)?l:eq(l,b)?r:eq(r,b)?l:FAIL;
    const collection=(b=[],l=[],r=[],pages=false)=>{const value=scalar(b,l,r);if(value!==FAIL)return value;
      if(![b,l,r].every(a=>Array.isArray(a)&&a.every(x=>x&&typeof x.id==='string')))return FAIL;
      const bm=new Map(b.map(x=>[x.id,x])),lm=new Map(l.map(x=>[x.id,x])),rm=new Map(r.map(x=>[x.id,x]));
      // Preserve ordering changes only when the other side retained the base order.
      const order=a=>a.filter(x=>bm.has(x.id)).map(x=>x.id),bo=b.map(x=>x.id),lo=order(l),ro=order(r);
      if(!eq(lo,bo)&&!eq(ro,bo)&&!eq(lo,ro))return FAIL;
      const spine=!eq(lo,bo)?l:r,ids=[...new Set([...spine,...l,...r].map(x=>x.id))],out=[];
      for(const id of ids){let v=scalar(bm.get(id),lm.get(id),rm.get(id));
        if(v===FAIL&&pages&&bm.has(id)&&lm.has(id)&&rm.has(id)){
          const [before,left,right]=[bm,lm,rm].map(m=>m.get(id));
          const rest=p=>{const {strokes,...other}=p;return other};
          const body=scalar(rest(before),rest(left),rest(right));
          const strokes=collection(before.strokes,left.strokes,right.strokes);
          if(body!==FAIL&&strokes!==FAIL)v={...body,strokes};
        }
        if(v===FAIL)return FAIL;if(v!==undefined)out.push(v);}return out;
    };
    const out={};for(const key of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){
      let v;if(key==='lists'){v={};for(const kind of ['todo','shopping']){v[kind]=collection(b.lists?.[kind],l.lists?.[kind],r.lists?.[kind]);if(v[kind]===FAIL)return null;}}
      else if(['pages','transcripts','attachments'].includes(key))v=collection(b[key],l[key],r[key],key==='pages');else v=scalar(b[key],l[key],r[key]);
      if(v===FAIL)return null;if(v!==undefined)out[key]=v;
    }
    out.updatedAt=Math.max(now(),local.updatedAt||0,remote.updatedAt||0)+1;out.lastMode=local.lastMode;out.pageIndex=local.pageIndex;
    for(const p of out.pages||[]){const view=local.pages?.find(x=>x.id===p.id)?.canvas;if(view&&p.canvas)for(const k of ['zoom','x','y'])if(k in view)p.canvas[k]=view[k];}
    // Refuse merges with removed parents or pages rather than silently flattening data.
    for(const kind of ['todo','shopping']){const rows=out.lists?.[kind]||[],ids=new Set(rows.map(x=>x.id));if(rows.some(x=>x.parentId&&!ids.has(x.parentId)||x.pageId&&!out.pages.some(p=>p.id===x.pageId)))return null;}
    const normalized=normalizeNote(out);for(const kind of ['todo','shopping']){const original=out.lists?.[kind]||[],cleaned=normalized?.lists?.[kind]||[];if(original.length!==cleaned.length||original.some(x=>cleaned.find(y=>y.id===x.id)?.parentId!==(x.parentId||'')))return null;}return normalized;
  }
  async function backgroundMerge(base,local,remote){
    if(!base)return null;
    // A worker keeps comparison and merge CPU work off the ink/rendering thread.
    if(typeof Worker==='undefined')return null;
    return new Promise(resolve=>{let worker,url,timer;const finish=result=>{clearTimeout(timer);worker?.terminate();if(url)URL.revokeObjectURL(url);resolve(result);};try{
      const source='const deepCopy=x=>structuredClone(x),now=()=>Date.now(),normalizeNote=x=>x;'+mergeIndependentNotes.toString()+';onmessage=e=>{try{postMessage(mergeIndependentNotes(...e.data))}catch{postMessage(null)}}';
      url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));worker=new Worker(url);worker.onmessage=e=>finish(e.data);worker.onerror=()=>finish(null);timer=setTimeout(()=>finish(null),5000);worker.postMessage([base,local,remote]);
    }catch{finish(null);}});
  }
  const syncedContent=JSON.parse(window.TTStorage.getItem('tt_synced_content_v100')||'{}');
  const contentSignature=n=>signature({body:contentKey(n)});
  const unchangedContent=n=>!!n&&(signature(n)===synced[n.id]||syncedContent[n.id]===contentSignature(n));
  function isRequestedWelcomeConflict(n){return !!n&&n.kind!=='folder'&&Number(n.createdAt)<=1792921659000&&String(n.title||'').startsWith('最初のメモ（別端末との競合コピー）');}
  async function removeRequestedWelcomeCopies(){const removed=[];for(const n of notes.values())if(!n.deleted&&isRequestedWelcomeConflict(n)){n.deleted=true;n.updatedAt=now();removed.push(n);}if(removed.length)await dbWriteMany(removed);return removed.length;}
  function contentKey(n){const copy=normalizeNote(n)||deepCopy(n);delete copy.updatedAt;delete copy.lastMode;delete copy.pageIndex;for(const p of copy.pages||[]){if(p.canvas){delete p.canvas.x;delete p.canvas.y;delete p.canvas.zoom;}}const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;return JSON.stringify(stable(copy));}
  function sameNoteContent(a,b){return !!a&&!!b&&contentKey(a)===contentKey(b);}
  function storeSyncProgress(){window.TTStorage.setItem('suminote_versions',JSON.stringify(versions));window.TTStorage.setItem('suminote_synced',JSON.stringify(synced));window.TTStorage.setItem('tt_synced_content_v100',JSON.stringify(syncedContent));}
  let pendingSyncIds=new Set(),syncNeedsUpdate=false;
  // Keep fingerprints for writes whose acknowledgement may be interrupted by the pen.
  // Session storage survives a reload without sharing in-flight writes with other tabs.
  const pendingUploadsKey='tt_pending_note_uploads';
  let pendingUploads;
  try{pendingUploads=new Map(JSON.parse(window.TTSession.getItem(pendingUploadsKey)||'[]'));}
  catch{pendingUploads=new Map();}
  function storePendingUploads(){
    try{window.TTSession.setItem(pendingUploadsKey,JSON.stringify([...pendingUploads]));}catch{}
  }
  async function uploadFingerprint(payload){
    try{
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload));
      return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
    }catch{return null;}
  }
  function rememberUpload(id,revision,fingerprint){
    if(!fingerprint)return;
    const previous=pendingUploads.get(id);
    const fingerprints=previous?.revision===revision&&Array.isArray(previous.fingerprints)?previous.fingerprints:[];
    pendingUploads.delete(id);
    pendingUploads.set(id,{revision,fingerprints:[...new Set([...fingerprints,fingerprint])].slice(-8)});
    if(pendingUploads.size>100)pendingUploads.delete(pendingUploads.keys().next().value);
    storePendingUploads();
  }
  async function matchesPendingUpload(local,remote,row){
    if(!local||local.updatedAt<remote.updatedAt)return false;
    const attempt=pendingUploads.get(remote.id);
    if(!attempt||attempt.revision!==row.revision||row.revision<=(versions[remote.id]||0))return false;
    const fingerprint=await uploadFingerprint(row.payload);
    return !!fingerprint&&Array.isArray(attempt.fingerprints)&&attempt.fingerprints.includes(fingerprint);
  }
  function acknowledgeUpload(snapshot,revision){
    const id=snapshot.id;
    versions[id]=revision;
    synced[id]=signature(snapshot);
    syncedContent[id]=contentSignature(snapshot);
    rememberSyncBase(snapshot);
    rememberCloudDate(snapshot,revision);
    if(!snapshot.deleted&&snapshot.kind!=='folder')setCloudRecent(mostRecentCloudEdit(cloudRecent,id,snapshot.updatedAt));
    const live=notes.get(id);
    if(!live||(!dirtyNotes.has(id)&&unchangedContent(live)))pendingSyncIds.delete(id);
    else pendingSyncIds.add(id);
    syncFailures.delete(id);
    syncConflicts.delete(id);
    updateSyncConflicts();
    storeSyncProgress();
    if(pendingUploads.get(id)?.revision<=revision){
      pendingUploads.delete(id);
      storePendingUploads();
    }
  }
  const yieldSync=()=>new Promise(resolve=>setTimeout(resolve,0));
  const checkedNotes=new WeakMap();
  async function scanPendingSync(paused){
    let i=0,lastYield=now();
    for(const n of notes.values()){
      if(++i%8===0||now()-lastYield>=6){await yieldSync();lastYield=now();}
      if(paused())throw Error('筆記を優先しています');
      const id=n.id;
      const key=[n.updatedAt,versions[id],synced[id],syncedContent[id]].join('/');
      if(!pendingSyncIds.has(id)&&!dirtyNotes.has(id)&&checkedNotes.get(n)===key)continue;
      if(synced[id]&&signature(n)===synced[id]){
        if(!n.deleted&&!syncedContent[id])syncedContent[id]=contentSignature(n);
        rememberCloudDate(n,versions[id]);
        pendingSyncIds.delete(id);
      }else if(pristineStarter(n)||(syncedContent[id]&&syncedContent[id]===contentSignature(n)))pendingSyncIds.delete(id);
      else pendingSyncIds.add(id);
      if(!pendingSyncIds.has(id))checkedNotes.set(n,key);
    }
    for(const id of pendingSyncIds)if(!notes.has(id))pendingSyncIds.delete(id);
  }
  function editingSyncTarget(id){
    const focused=document.activeElement;
    const planner=document.querySelector('#tt-planner[open]');
    const editingPlanner=planner&&(planner.dataset.plannerNote===id&&(planner.dataset.editPending||planner.dataset.editActive)||focused?.closest?.('#tt-planner')&&focused?.dataset.noteId===id);
    return editingPlanner||window.notesVoice?.active()===id||id===activeId&&(sheetEditing||(window.TTRowEdit?.active()||window.TTTextSelection?.active())||focused?.closest?.('#list-input-panel')||focused?.classList?.contains('recognition-edit')||[$('note-text'),$('note-title'),$('ocr-text')].includes(focused));
  }
  async function acceptSyncedNote(next,previous,paused){
    const id=next.id,stamp=previous?.updatedAt;
    if(dirtyNotes.has(id)||editingSyncTarget(id))return false;
    await dbWriteMany([next]);
    // A pen stroke or text edit can start while the disk transaction is pending.
    if(paused()||dirtyNotes.has(id)||editingSyncTarget(id)||notes.get(id)!==previous||previous?.updatedAt!==stamp){const live=notes.get(id);if(live)await dbWriteMany([live]);return false;}
    if(id===activeId)restoreView(next);
    notes.set(id,next);
    if(document.getElementById('tt-planner')&&next.pages?.some(p=>/^[WMTD][0-9]-\d{4}-\d\d-\d\d/.test(p.background?.asset?.name||'')))window.dispatchEvent(new CustomEvent('tt-planner-notes'));
    if(id===activeId&&!next.deleted&&!startIsOpen()){
      $('note-title').value=next.title;$('note-title').dataset.noteKind=window.TTStart.noteKind(next);
      $('note-text').value=next.body;
      $('current-crumb').textContent=safeTitle(next);
      pageFlow?.render(true);
      updatePageUI(true);
      if(!resizeCanvas())renderPage();
      taskLists?.render(editingMode);
      updateWordCount();
      renderOCR();renderRecognition();M?.render();
    }
    return true;
  }
  function syncCounts(){const live=[...notes.values()].filter(n=>!n.deleted&&n.kind!=='folder'),count=live.length,localOnly=live.filter(n=>pristineStarter(n)&&!versions[n.id]).length,pending=new Set([...pendingSyncIds,...dirtyNotes,...(typeof viewState!=='undefined'?viewState?.pendingIds()||[]:[])]).size;return {count,pending,localOnly,text:'端末 '+count+'件'+(localOnly?'（初期メモ'+localOnly+'件は端末のみ）':'')+' ／ クラウド '+(cloudNoteCount===null?'確認中':cloudNoteCount+'件')+' ／ 送信待ち '+pending+'件'};}
  async function syncCloud(){
    if(!navigator.locks?.request)return runSync();
    if(syncBusy)return;
    return navigator.locks.request('ttnotes2-drive-sync',{ifAvailable:true},lock=>{
      if(lock)return runSync();
      requestSync(2200+Math.random()*1200);
    }).catch(err=>{console.warn('同期を再試行します',err);requestSync(5000)});
  }
  async function runSync(){
    if(syncNeedsUpdate||syncConnecting)return; if(!window.TTDrive?.connected()){setSyncStatus('端末保存 · Google Drive未接続','pending');return;}
    const inkIdleDelay=manualSync?1800:8000;
    const penBusy=()=>drawing||now()-lastInkAt<inkIdleDelay;
    const editingObjects=()=>typeof contentClipboard!=='undefined'&&(contentClipboard?.busy()||contentClipboard?.active())||
      document.querySelector?.('.table-dialog[open],.shape-format-dialog[open]')||typeof batchBusy!=='undefined'&&batchBusy;
    if(syncBusy){requestSync(1000);return;}if(editingObjects()||pinchControl?.active()||panStart||pdfBusy||penBusy()){requestSync(2000);return;}if(window.SumiOffline?.localOnly){setSyncStatus('端末のみ・通信停止中','pending');return;}
    if(!navigator.onLine){setSyncStatus('端末に保存・接続待ち','pending');return;}
    viewState?.flush();syncBusy=true;updateSyncButton();syncAbort=new AbortController();let timedOut=false,retryDelay=50;let syncTimeout;const arm=(ms=30000)=>{clearTimeout(syncTimeout);syncTimeout=setTimeout(()=>{timedOut=true;syncAbort?.abort();},ms);};const paused=()=>syncAbort?.signal.aborted||pinchControl?.active()||(window.TTRowEdit?.active()||window.TTTextSelection?.active())||panStart||penBusy()||editingObjects();let listChanged=false;setSyncStatus('同期中…','pending');let retry=false;
    try{
      await flushChanges();
      if(!cleanupComplete){arm();const response=await (window.TTDrive?.localRequest||fetch)('/api/notes',{method:'POST',headers:{'Content-Type':'application/json'},signal:syncAbort.signal,body:JSON.stringify({action:'cleanup-welcome-conflicts',syncVersion:4})});if(response.status===401)throw Error('同期には再ログインが必要です');if(response.status===426){syncNeedsUpdate=true;throw Error('この端末のアプリを更新して同期してください');}if(!response.ok)throw Error('競合メモの整理を再試行します（HTTP '+response.status+'）');const result=await response.json();cleanupComplete=result.changed===0;}
      await removeRequestedWelcomeCopies();
      if(!pullQueue.length&&!pullCursor)await scanPendingSync(paused);
      // Compare lightweight revisions; only download changed note bodies.
      if(!pullQueue.length){
        if(!pullCursor){pullChecked=0;pullTotal=0;cycleResolved=true;}
        setSyncStatus('更新差分を確認中 · '+pullChecked+' / '+(pullTotal||'—')+'件','pending');
        arm();const indexResponse=await (window.TTDrive?.localRequest||fetch)('/api/notes?mode=index&compact=1&fast=1&after='+encodeURIComponent(pullCursor)+'&stamp='+encodeURIComponent(notes.size&&cloudNoteCount!==null&&cloudRecentReady?indexStamp:''),{cache:'no-store',signal:syncAbort.signal});
        if(!indexResponse.ok)throw Error('更新確認に失敗しました（HTTP '+indexResponse.status+'）');
        const index=await indexResponse.json();if(!Array.isArray(index.items))throw Error('両端末でアプリを再読み込みしてください');
        if(!pullCursor&&!index.unchanged){cloudRecentScan=null;scanningCloudRecent=true;}
        if(Number.isFinite(index.count)){cloudNoteCount=index.count;window.TTStorage.setItem('tt_cloud_note_count',String(index.count));}if(!index.unchanged){pullTotal=index.total;}else{pullTotal=0;}if(!pullCursor)cycleStamp=index.stamp||'';pullChecked+=index.items.length;pullCursor=index.next||'';
        pullQueue=[];let deletionConflictCleared=false;
        for(const row of index.items){
          const local=notes.get(row.id);
          const knownDate=cloudDates.get(row.id),date=Number(row.updatedAt)||(knownDate?.revision===row.revision?knownDate.updatedAt:0);
          if(!row.deleted&&row.kind!=='folder')cloudRecentScan=mostRecentCloudEdit(cloudRecentScan,row.id,date);
          if(row.deleted&&(!local||local.deleted)){
            versions[row.id]=row.revision;
            if(local)synced[row.id]=signature(local);
            pendingSyncIds.delete(row.id);syncFailures.delete(row.id);
            deletionConflictCleared=syncConflicts.delete(row.id)||deletionConflictCleared;
            continue;
          }
          if(!local||row.revision!==(versions[row.id]||0)||(!date&&!row.deleted&&row.kind!=='folder'&&typeof row.updatedAt!=='undefined'))pullQueue.push(row.id);
        }
        if(deletionConflictCleared)updateSyncConflicts();
        if(!pullCursor&&scanningCloudRecent&&cloudRecentScan){
          const recentIndex=pullQueue.indexOf(cloudRecentScan.id);
          if(recentIndex>0)pullQueue.unshift(pullQueue.splice(recentIndex,1)[0]);
          setCloudRecent(cloudRecentScan);
        }
        storeSyncProgress();
      }
      receivePeak=Math.max(receivePeak,pullQueue.length);if(pullQueue.length)setSyncStatus(batchProgress('受信',receivePeak,pullQueue.length)+' · '+syncCounts().text,'pending');
      const receiving=pullQueue.slice(0,5);let batch={items:[]};
      if(receiving.length){arm();const fetched=await (window.TTDrive?.localRequest||fetch)('/api/notes?ids='+encodeURIComponent(receiving.join(',')),{cache:'no-store',signal:syncAbort.signal});
        if(fetched.status===401)throw Error('同期には再ログインが必要です。端末のメモは保存されています');if(!fetched.ok)throw Error('受信できませんでした（HTTP '+fetched.status+'）');
        batch=await fetched.json();if(!Array.isArray(batch.items))throw Error('同期形式が更新されました。アプリを開き直してください');}
      for(const row of batch.items){await yieldSync();if(paused())throw Error('筆記を優先しています。入力確定後に同期を再開します');const n=normalizeNote(JSON.parse(row.payload));if(!n)continue;const local=notes.get(n.id);
        rememberCloudDate(n,row.revision);
        const recovered=await matchesPendingUpload(local,n,row);
        if(paused())throw Error('筆記を優先しています。入力確定後に同期を再開します');
        if(recovered){
          // Advance the cloud base while retaining the newer note in memory and on disk.
          acknowledgeUpload(n,row.revision);
          continue;
        }
        if(editingSyncTarget(n.id)){cycleResolved=false;retry=true;retryDelay=2000;continue;}
        if(!local||(unchangedContent(local)&&row.revision!==(versions[n.id]||0))||sameNoteContent(local,n)){
          if(!await acceptSyncedNote(n,local,paused)){cycleResolved=false;retry=true;retryDelay=2000;continue;}
          listChanged=true;pendingSyncIds.delete(n.id);versions[n.id]=row.revision;synced[n.id]=signature(n);syncedContent[n.id]=contentSignature(n);rememberSyncBase(n);syncConflicts.delete(n.id);updateSyncConflicts();storeSyncProgress();
        }
        if(local&&versions[row.id]!==row.revision&&unchangedContent(n)){versions[row.id]=row.revision;syncConflicts.delete(row.id);updateSyncConflicts();storeSyncProgress();}
        if(syncConflicts.has(row.id)){syncConflicts.set(row.id,{remote:n,revision:row.revision});}
        if(versions[row.id]!==row.revision)cycleResolved=false;
      }
      pullQueue.splice(0,receiving.length);if(!pullQueue.length)receivePeak=0;if(!pullCursor&&!pullQueue.length&&cycleStamp&&cycleResolved&&batch.items.every(row=>versions[row.id]===row.revision)){indexStamp=cycleStamp;window.TTStorage.setItem('tt_index_stamp_v170',indexStamp);}retry||=!!pullCursor||pullQueue.length>0||!cleanupComplete;await removeRequestedWelcomeCopies();
      if(scanningCloudRecent&&!pullCursor&&!pullQueue.length){scanningCloudRecent=false;setCloudRecent(cloudRecentScan);}
      const pending=[...pendingSyncIds].filter(id=>!syncConflicts.has(id)&&(!syncFailures.has(id)||syncFailures.get(id).until<=now())).sort((a,b)=>(b===activeId?1:0)-(a===activeId?1:0)).slice(0,20),started=now();
      sendPeak=Math.max(sendPeak,pendingSyncIds.size);
      for(const id of pending){await yieldSync();if(paused()){retry=true;break;}if(now()-started>8000){retry=true;break;}if(dirtyNotes.has(id)){retry=true;retryDelay=2000;continue;}const live=notes.get(id);if(!live)continue;const item={note:deepCopy(live),revision:versions[id]||0,syncVersion:4};setSyncStatus('同期中 · '+syncCounts().text,'pending');
        try{
          arm(180000);
          if(!item.note.deleted)await M?.sync(item.note,syncAbort.signal,(name,done,total)=>{
            arm(60000);
            setSyncStatus(batchProgress('送信',sendPeak,pendingSyncIds.size)+' · 添付 '+Math.round(done/Math.max(1,total)*100)+'%','pending');
          });
          if(paused()){retry=true;break;}
          const payload=JSON.stringify(item.note);
          const fingerprint=await uploadFingerprint(payload);
          if(paused()){retry=true;break;}
          /* Immutable Drive commit IDs are acknowledged by content, never predicted. */
          arm();
          setSyncStatus(batchProgress('送信',sendPeak,pendingSyncIds.size)+' · 残り '+pendingSyncIds.size+'件','pending');
          const res=await (window.TTDrive?.localRequest||fetch)('/api/notes',{
            signal:syncAbort.signal,
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:'{"note":'+payload+',"revision":'+JSON.stringify(item.revision)+',"syncVersion":'+item.syncVersion+',"transcriptVersion":2,"tableVersion":4,"textTransformVersion":1,"textLinkVersion":1,"layerVersion":1,"shapeVersion":3,"listLayoutVersion":1,"listStyleVersion":1}'
          });
          if(res.status===401)throw Error('同期には再ログインが必要です。端末のメモは保存されています');
          if(res.status===426){
            const detail=await res.json().catch(()=>({}));
            if(detail?.code==='sync_protocol'){syncNeedsUpdate=true;throw Error('この端末のアプリを更新して同期してください');}
            throw Error('「'+safeTitle(item.note)+'」は保存形式の確認が必要です（HTTP 426）。端末の編集内容は保存されています');
          }
          if(res.status===413){
            const detail=await res.json().catch(()=>({}));
            throw Error('「'+safeTitle(item.note)+'」：'+(detail.error||'メモの容量が送信上限を超えています')+'（HTTP 413）');
          }
          if(!res.ok)throw Error('「'+safeTitle(item.note)+'」を送信できませんでした（HTTP '+res.status+'）');
          const row=await res.json();
          if(!row.conflict){
            acknowledgeUpload(item.note,row.revision);
            retry=true;
            continue;
          }
          if(paused()){retry=true;break;}
          const local=notes.get(id),remote=normalizeNote(JSON.parse(row.payload));
          if(!remote)throw Error('同期先のメモを読み取れません');
          const recovered=sameNoteContent(item.note,remote)||await matchesPendingUpload(local,remote,row);
          if(paused()){retry=true;break;}
          if(recovered){
            acknowledgeUpload(remote,row.revision);
            retry=true;
            continue;
          }
          if(unchangedContent(remote)||(local?.deleted&&isRequestedWelcomeConflict(remote))){
            versions[id]=row.revision;
            pendingSyncIds.add(id);
            storeSyncProgress();
            retry=true;
            continue;
          }
          const captured=contentSignature(local);
          let base=syncBases.get(id);if(base&&signature(base)!==synced[id])base=null;
          if(!base){try{const saved=await window.TTDrive.base(id,versions[id]);if(saved){const normalized=normalizeNote(saved);if(normalized&&unchangedContent(normalized))base=normalized;}}catch{}}
          const candidate=await backgroundMerge(base,local,remote);
          if(paused()||contentSignature(notes.get(id))!==captured){retry=true;continue;}
          if(candidate){
            const merged=normalizeNote(candidate);
            if(!await acceptSyncedNote(merged,local,paused)){retry=true;retryDelay=2000;continue;}
            versions[id]=row.revision;
            rememberSyncBase(remote);
            pendingSyncIds.add(id);
            storeSyncProgress();
            listChanged=true;
            retry=true;
            continue;
          }
          syncConflicts.set(id,{remote,revision:row.revision});
          updateSyncConflicts();
        }catch(error){if(syncAbort.signal.aborted||paused()||syncNeedsUpdate||/再ログイン/.test(error.message))throw error;syncFailures.set(item.note.id,{until:now()+60000,message:error.message});}
      }
      if(paused()){retry=true;retryDelay=2000;return;}
      const n=current();
      if((!n||n.deleted)&&!startIsOpen()){const next=[...notes.values()].find(x=>!x.deleted&&x.kind!=='folder');if(next)await selectNote(next.id);else await createNew();}
      syncErrorStreak=0;if(!pendingSyncIds.size)sendPeak=0;const counts=syncCounts();retry=retry||[...pendingSyncIds].some(id=>!syncConflicts.has(id));setSyncStatus((retry?'同期中：メモ受信残り '+pullQueue.length+'件（この区間） · ':(syncConflicts.size?'同期の確認 '+syncConflicts.size+'件 · ':'同期済み · '))+counts.text,retry?'pending':'ok');const failure=[...syncFailures.values()][0];if(failure)setSyncStatus('送信を再試行待ち：'+failure.message+' · '+counts.text,'pending');cloudFeedback(counts.text+(failure?' ／ '+failure.message:syncConflicts.size?'。競合を確認して採用する内容を選んでください。':retry?'。少しずつ同期を続けています。':'。同期が完了しました。'),!!failure);
    }catch(e){if(paused()&&!timedOut){retry=true;retryDelay=2000;setSyncStatus('筆記を優先・同期は入力後に再開','pending');return;}syncErrorStreak++;retry=!syncNeedsUpdate&&window.TTDrive.connected()&&navigator.onLine&&syncErrorStreak<=5;retryDelay=Math.min(60000,5000*2**Math.min(syncErrorStreak-1,4));if(timedOut)e=new Error('通信が時間切れになりました。'+(retry?Math.round(retryDelay/1000)+'秒後に再試行します':'データ同期から再試行できます'));setSyncStatus('同期エラー · '+e.message+(retry&&!timedOut?' · '+Math.round(retryDelay/1000)+'秒後に再試行':'')+' · '+syncCounts().text,'pending');cloudFeedback(e.message+' ／ '+syncCounts().text,true);}
    finally{
      const refreshStart=startIsOpen()&&!paused();
      if(listChanged){
        clearTimeout(listTimer);
        const refreshList=()=>{
          if(drawing||pinchControl?.active()||panStart||now()-lastInkAt<1800){listTimer=setTimeout(refreshList,2000);return;}
          if(!document.body.classList.contains('sidebar-collapsed'))renderList();
          else if(typeof noteReference!=='undefined')noteReference?.refresh();
        };
        listTimer=setTimeout(refreshList,2000);
      }
      clearTimeout(syncTimeout);syncAbort=null;syncBusy=false;updateSyncButton();if(retry)requestSync(syncFailures.size?Math.max(15000,retryDelay):retryDelay);else manualSync=false;
      if(listChanged)queueOverflowMigration();
      if(refreshStart)requestAnimationFrame(()=>startScreen.refresh());
    }
  }
  function updateSyncButton(){const b=$('quick-sync');if(!b)return;b.disabled=syncBusy||syncConnecting;b.textContent=syncBusy?'同期中…':syncNeedsUpdate?'更新して同期':syncConflicts.size?'同期の確認 '+syncConflicts.size+'件':'データ同期';b.title=b.disabled&&!syncBusy?'クラウドとの同期は完了しています':'クラウドとデータを同期';}
  let syncUpdating=false;
  async function reloadApplication(){
    if(syncUpdating)return;
    const editing=()=>drawing||sheetEditing||M?.isRecording()||transcription;
    if(editing()){toast('入力・録音・文字起こしを完了してから更新してください');return;}
    syncUpdating=true;
    try{
      await window.SumiOffline?.update?.();await flushChanges();
      if(editing()||dirtyNotes.size){toast('入力を完了してから更新してください');return;}
      location.reload();
    }catch(e){toast(e.message||'アプリを更新できませんでした');}
    finally{syncUpdating=false;}
  }
  function bodyBuildState(){
    const expected=document.querySelector('meta[name="suminote-build"]')?.content||'',actual=window.TTBodyRelease||'';
    return {expected,actual,ready:!expected||expected===actual};
  }
  function installBuildStatus(){
    const {expected,actual,ready}=bodyBuildState(),label=$('app-build-status');
    if(label)label.textContent='アプリ：'+expected.replace('workspace-','')+' ／ 文字入力：'+(actual.replace('workspace-','')||'旧版')+(ready?'':'（更新が必要です）');
    const button=$('app-update');if(button)button.onclick=reloadApplication;
  }
  async function syncFromButton(checkConflicts=false){
    if(syncNeedsUpdate){await reloadApplication();return;}
    if(checkConflicts&&syncConflicts.size){showSyncConflicts();return;}
    if(syncConnecting||syncBusy)return;
    if(window.SumiOffline?.localOnly||!navigator.onLine){setSyncStatus('端末保存 · 通信を確認してください','pending');return;}
    const drive=window.TTDrive;
    if(!drive.connected()){
      const id=drive.state().clientId;
      if(!id){document.querySelector('.tt-drive-open')?.click();return;}
      syncConnecting=true;setSyncStatus('Googleに再接続中…','pending');
      try{await drive.connect(id);}
      catch(e){setSyncStatus(e.message,'pending');toast(e.message);return;}
      finally{syncConnecting=false;updateSyncButton();}
    }
    clearTimeout(syncTimer);requestSync.due=0;
    drive.invalidate();syncErrorStreak=0;manualSync=true;syncFailures.clear();
    setSyncStatus('同期を開始します','pending');void meetingMenus?.refresh();await syncCloud();
  }
  function updateSyncConflicts(){
    const b=$('sync-conflicts');
    if(!b)return;
    b.hidden=!syncConflicts.size;
    b.textContent='同期の確認 '+syncConflicts.size+'件';
  }
  function conflictPreview(n,label){
    const box=document.createElement('section');box.className='conflict-preview';const heading=document.createElement('h4');heading.textContent=label+' · '+new Date(n.updatedAt).toLocaleString('ja-JP',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});const controls=document.createElement('div'),view=document.createElement('div'),canvas=document.createElement('canvas'),status=document.createElement('small');view.className='conflict-preview-view';view.append(canvas);let index=0,zoom=1,token=0;
    const select=document.createElement('select');n.pages.forEach((p,i)=>{const o=document.createElement('option');o.value=i;o.textContent=(i+1)+'ページ';select.append(o);});select.onchange=()=>{index=Number(select.value);render();};controls.append(select);
    const scale=()=>{canvas.style.width=(zoom*100)+'%';};for(const [name,factor] of [['−',.8],['標準',0],['＋',1.25]]){const b=document.createElement('button');b.textContent=name;b.onclick=()=>{zoom=factor?clip(zoom*factor,.25,4):1;scale();};controls.append(b);}
    async function render(){const job=++token,p=n.pages[index];if(!p)return;const g=C.pageGeometry(p),ratio=Math.min(2,2000/Math.max(g.w,g.h));canvas.width=Math.max(1,Math.round(g.w*ratio));canvas.height=Math.max(1,Math.round(g.h*ratio));scale();const ctx=canvas.getContext('2d');ctx.fillStyle='#fffefa';ctx.fillRect(0,0,canvas.width,canvas.height);status.textContent='画像を読み込み中…';let images;try{images=await M?.pageImages(p);if(job!==token)return;status.textContent='';}catch{if(job!==token)return;status.textContent='一部の画像を読み込めませんでした';}ctx.scale(ratio,ratio);M?.drawBackground(ctx,p,images,'background');C.drawTexts(ctx,p);for(const item of n.lists?.todo||[]){if(item.pageId!==p.id)continue;const y=item.sheetY||80;ctx.fillStyle=item.priority?'#fff69a':'#fffefa';ctx.fillRect(35,y,925,40);ctx.fillStyle='#263b4e';ctx.font='22px sans-serif';ctx.fillText((item.done?'☑':'☐')+' '+item.text,40,y+28,730);ctx.fillText(item.due||'',790,y+28);}for(const stroke of p.strokes||[])drawStroke(ctx,stroke);M?.drawBackground(ctx,p,images,'objects');}
    box.append(heading,controls,view,status);render();return box;
  }
  function showSyncConflicts(){let dialog=$('sync-conflict-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='sync-conflict-dialog';document.body.append(dialog);}dialog.replaceChildren();const body=document.createElement('div');body.className='dialog-body';const title=document.createElement('h2');title.textContent='どちらを最新版にするか確認';const hint=document.createElement('p');hint.textContent='双方で変更された箇所を自動統合できませんでした。端末版とサーバー版を比較し、最新版を確定してください。確定するまでは上書きしません。';body.append(title,hint);for(const [id,item] of syncConflicts){const local=notes.get(id);if(!local)continue;const displayedContent=contentKey(local);const card=document.createElement('section'),name=document.createElement('h3');name.textContent=safeTitle(local);card.append(name);const comparison=document.createElement('div');comparison.className='conflict-comparison';comparison.append(conflictPreview(local,'この端末'),conflictPreview(item.remote,'サーバー'));card.append(comparison);for(const [label,n] of [['この端末',local],['サーバー',item.remote]]){const info=document.createElement('p');info.textContent=label+'：'+(n.deleted?'削除済み':n.pages.length+'ページ・手書き '+n.pages.reduce((a,p)=>a+p.strokes.length,0)+'本')+' ／ '+formatDate(n.updatedAt);const preview=document.createElement('textarea');preview.readOnly=true;preview.value=[n.body,...n.pages.flatMap(p=>(p.texts||[]).map(t=>t.text))].join('\n').slice(0,3000);preview.setAttribute('aria-label',label+'のテキスト');card.append(info,preview);}
      for(const [label,choice] of [['この端末版を最新版にする','local'],['サーバー版を最新版にする','remote'],['両方を別メモで残す','both']]){const b=document.createElement('button');b.className='secondary-small';b.textContent=label;b.onclick=async()=>{if(!confirm(label+'。よろしいですか？'))return;b.disabled=true;try{await flushChanges();const check=await (window.TTDrive?.localRequest||fetch)('/api/notes?ids='+encodeURIComponent(id),{cache:'no-store'});if(!check.ok)throw Error('サーバーの最新版を確認できません');const latest=(await check.json()).items?.find(x=>x.id===id);if(!latest||latest.revision!==item.revision||contentKey(notes.get(id))!==displayedContent){if(latest)syncConflicts.set(id,{remote:normalizeNote(JSON.parse(latest.payload)),revision:latest.revision});toast('比較中に更新されました。最新の内容を再確認してください');showSyncConflicts();return;}rememberSyncBase(item.remote);if(choice==='remote'){notes.set(id,item.remote);await dbWriteMany([item.remote]);synced[id]=signature(item.remote);syncedContent[id]=contentSignature(item.remote);pendingSyncIds.delete(id);}else{if(choice==='both'){const copy=deepCopy(item.remote);delete copy.voiceLink;copy.id=uid();copy.title=uniqueTitle(safeTitle(copy),'',true);notes.set(copy.id,copy);await dbWriteMany([copy]);pendingSyncIds.add(copy.id);}pendingSyncIds.add(id);}versions[id]=item.revision;storeSyncProgress();syncConflicts.delete(id);updateSyncConflicts();dialog.close();renderList();if(id===activeId){$('note-title').value=current().title;$('note-text').value=current().body;updatePageUI();renderPage();}requestSync(100);}catch(e){toast('保存できませんでした：'+e.message);b.disabled=false;}};const top=b.cloneNode(true);top.onclick=()=>b.click();top.classList.add('conflict-adopt-top');if(choice==='local')comparison.children[0].insertBefore(top,comparison.children[0].children[1]);else if(choice==='remote')comparison.children[1].insertBefore(top,comparison.children[1].children[1]);card.append(b);}body.append(card);}
    const close=document.createElement('button');close.className='secondary-small';close.textContent='後で確認';close.onclick=()=>dialog.close();body.append(close);dialog.append(body);if(!dialog.open)dialog.showModal();}
  function requestSync(delay=1800){
    if(!autoSync&&!manualSync){clearTimeout(syncTimer);requestSync.due=0;return;}
    const due=now()+delay;if(requestSync.due&&requestSync.due<=due)return;
    clearTimeout(syncTimer);requestSync.due=due;syncTimer=setTimeout(()=>{requestSync.due=0;syncCloud();},delay);
  }
  const searchKey=s=>R.normalize(s);
  const ocrDrafts=new Map();
  let ocrWorker=null,ocrBusy=false,ocrJob=0,ocrIdleTimer=null,ocrAbort=null;
  let ocrBatch=null;
  const ocrPageErrors=new Map();
  const cloudConfigured={ocrspace:false,gemini:false};
  const ocrProvider=()=>$('ocr-provider').value||'ocrspace';
  const draftKey=()=>historyKey()+':'+ocrProvider();
  const inkHashCache=new WeakMap();
  const inkHash=p=>{const cached=inkHashCache.get(p),strokes=p.strokes;if(cached&&cached.strokes.length===strokes.length&&cached.strokes.every((s,i)=>s===strokes[i]))return cached.hash;const hash=signature(strokes.map(s=>{if(s.layer===undefined&&s.shape===undefined&&s.shapeStyle===undefined)return s;const {layer,shape,shapeStyle,...stroke}=s;return stroke;}));inkHashCache.set(p,{strokes:strokes.slice(),hash});return hash;};
  function renderOCR(){
    const p=notePage();if(!p)return;
    if(document.activeElement!==$('ocr-text'))$('ocr-text').value=p.ocr?.text||'';
    const draft=ocrDrafts.get(draftKey());$('ocr-candidate-provider').textContent=draft?' / '+(draft.provider||ocrProvider()):'';$('ocr-review').hidden=!draft||draft.hash!==inkHash(p);if(draft&&document.activeElement!==$('ocr-draft'))$('ocr-draft').value=draft.text;
    $('ocr-state').textContent=p.ocr?.updatedAt?(p.ocr.inkHash===inkHash(p)?'保存済み':'手書き更新あり・再認識できます'):'未認識';
  }
  function queueOCR(){
    $('ocr-state').textContent=notePage()?.ocr?.updatedAt?'手書き更新あり・再認識できます':'未認識';clearTimeout(ocrIdleTimer);
    if(!$('ocr-auto').checked||ocrProvider()!=='local')return;
    const id=activeId,pid=notePage()?.id;
    ocrIdleTimer=setTimeout(()=>{if(!ocrBusy&&!drawing&&id===activeId&&pid===notePage()?.id&&document.visibilityState==='visible'&&window.SumiOffline?.ocrReady)recognizePage(true);},5000);
  }
  function loadOCRScript(){
    if(window.Tesseract)return Promise.resolve();
    return new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='./ocr/tesseract.min.js';script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('文字認識データを取得できません。設定でオフライン準備を完了してください。'));};document.head.append(script);});
  }
  function ocrImage(p){
    const strokes=p.strokes.filter(s=>s.tool!=='marker');
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const s of strokes)for(const q of s.points){minX=Math.min(minX,q[0]);minY=Math.min(minY,q[1]);maxX=Math.max(maxX,q[0]);maxY=Math.max(maxY,q[1]);}
    const left=minX-25,top=minY-25;
    const w=Math.max(80,maxX+25-left),h=Math.max(80,maxY+25-top),scale=Math.min(2,3000/Math.max(w,h));
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(w*scale);canvas.height=Math.ceil(h*scale);
    const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.scale(scale,scale);ctx.translate(-left,-top);
    strokes.forEach(s=>drawStroke(ctx,{...s,color:'#000000',tool:'pen',shapeStyle:undefined}));return canvas;
  }
  function storeHandwritingResult(page,result){if(result.provider!=='local'){page.handwritingResults||={};const previous=page.handwriting;if(previous&&['ocrspace','gemini'].includes(previous.provider)&&!page.handwritingResults[previous.provider])page.handwritingResults[previous.provider]={...previous};page.handwritingResults[result.provider]={...result};}page.handwriting={...result};}
  async function recognizePage(automatic=false,selectedProvider=null,batchPage=null){
    if(ocrBusy||ocrBatch&&!batchPage)return;const n=batchPage?.note||current(),p=batchPage?.page||notePage();
    if(!p?.strokes.some(s=>s.tool!=='marker')){if(!automatic)toast('文字を書いてから認識してください');return;}
    const provider=selectedProvider||ocrProvider();if(automatic&&provider!=='local')return;
    if(provider!=='local'){
      if(navigator.onLine===false||window.SumiOffline?.localOnly){$('ocr-panel').open=true;$('ocr-progress').textContent='通信できません。手書きは保存されています。オンラインに戻ってから文字認識を押してください。';return;}
      if(!$(provider+'-confirm').checked||(!$(provider+'-key').value.trim()&&!cloudConfigured[provider])){openOCRSettings();return;}
    }
    if(provider==='local'&&!window.SumiOffline?.ocrReady){if(!automatic){toast('先に設定の「オフライン用データを保存」を実行してください');$('settings-dialog').showModal();}return;}
    const sourceHash=inkHash(p),oldText=p.ocr?.text||'',oldRecognition=JSON.stringify(p.handwriting),job=++ocrJob;
    const sourceImage=ocrImage(p);
    ocrBusy=true;updateProviderButtons();$('recognize-page').disabled=true;$('ocr-cancel').hidden=false;$('ocr-panel').open=true;
    $('ocr-progress').textContent=provider==='local'?'端末内で文字認識を準備しています…':(provider==='gemini'?'Gemini':'OCR.space')+'へこのページの手書きを送信して認識しています…';
    let watchdog,ocrProgress;const ocrStarted=now();
    if(provider!=='local')ocrProgress=setInterval(()=>{if(job===ocrJob)$('ocr-progress').textContent=(batchPage?batchPage.label+' · ':'')+(provider==='gemini'?'Gemini':'OCR.space')+'で認識中… '+Math.floor((now()-ocrStarted)/1000)+'秒（最大'+(provider==='gemini'?'約3分':'約2分')+'）。この画面を開いたままお待ちください。';},1000);
    try{
      const work=(async()=>{
        if(provider!=='local')return await recognizeOnline(provider,sourceImage,p,job);
        await loadOCRScript();
        if(job!==ocrJob)return;
        const createdWorker=await Tesseract.createWorker('jpn+eng',1,{
          workerPath:'./ocr/worker.min.js',corePath:'./ocr/core',langPath:'./ocr/lang',workerBlobURL:false,
          logger:m=>{if(job===ocrJob&&m.status==='recognizing text')$('ocr-progress').textContent='文字認識中 '+Math.round(m.progress*100)+'%（端末内処理）';}
        });
        if(job!==ocrJob){await createdWorker.terminate();return;}ocrWorker=createdWorker;
        await ocrWorker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
        return await ocrWorker.recognize(sourceImage);
      })();
      const result=await Promise.race([work,new Promise((_,reject)=>{watchdog=setTimeout(()=>reject(Error('処理が長いため中止しました。文字を少なくして再試行してください。')),provider==='gemini'?225000:145000);})]);
      if(job!==ocrJob||!result)return;
      const live=notes.get(n.id),target=live?.pages.find(x=>x.id===p.id);
      if(!target||live.deleted||inkHash(target)!==sourceHash||(target.ocr?.text||'')!==oldText||JSON.stringify(target.handwriting)!==oldRecognition){
        $('ocr-progress').textContent='処理中にページが変更されたため、結果は反映していません。再度認識してください。';return;
      }
      const text=result.data.text.trim();
      if(!text){$('ocr-progress').textContent='文字を読み取れませんでした。検索用テキストにキーワードを入力できます。';return;}
      storeHandwritingResult(target,{text,inkHash:sourceHash,provider,updatedAt:now()});scheduleSave(live);ocrDrafts.set(live.id+':'+target.id+':'+provider,{text,hash:sourceHash,provider});renderOCR();renderRecognition();if(live.id===activeId&&!automatic&&!batchPage)setTab('handwriting');
      $('ocr-progress').textContent='このサービスの手書き認識結果に保存しました。内容を確認し、必要に応じて修正してください。';return true;
    }catch(e){if(job===ocrJob){const message=e.message||'文字認識できませんでした。';$('ocr-progress').textContent=message;ocrPageErrors.set(n.id+':'+p.id+':'+provider,message);}return false;}
    finally{
      clearTimeout(watchdog);clearInterval(ocrProgress);if(job===ocrJob){ocrAbort?.abort();ocrAbort=null;ocrJob++;if(ocrWorker)await ocrWorker.terminate().catch(()=>{});ocrWorker=null;ocrBusy=false;updateProviderButtons();$('recognize-page').disabled=false;$('ocr-cancel').hidden=true;}
    }
  }
  async function recognizeAllPages(provider){
    if(ocrBusy||ocrBatch)return;const n=current();if(!n)return;
    if(navigator.onLine===false||window.SumiOffline?.localOnly){$('ocr-progress').textContent='全ページの認識には通信が必要です。';return;}
    if(!$(provider+'-confirm').checked||(!$(provider+'-key').value.trim()&&!cloudConfigured[provider])){openOCRSettings();return;}
    saveRecognitionSettings();
    const pages=n.pages.filter(p=>p.strokes.some(s=>s.tool!=='marker'));
    if(!pages.length){$('ocr-progress').textContent='手書きのあるページがありません。';return;}
    const batch=ocrBatch={cancelled:false};let completed=0,skipped=0,failed=false;
    updateProviderButtons();$('ocr-cancel').hidden=false;
    try{for(const original of pages){
      if(batch.cancelled)break;
      const live=notes.get(n.id),p=live?.pages.find(p=>p.id===original.id);
      if(!live||live.deleted||!p){failed=true;break;}
      const key=n.id+':'+p.id+':'+provider,result=p.handwritingResults?.[provider]||(p.handwriting?.provider===provider?p.handwriting:null);
      if(result?.text&&result.inkHash===inkHash(p)){skipped++;continue;}
      ocrPageErrors.delete(key);
      const label=(live.pages.indexOf(p)+1)+' / '+live.pages.length+'ページ';
      $('ocr-progress').textContent=label+'を認識しています…';
      const ok=await recognizePage(false,provider,{note:live,page:p,label});
      if(batch.cancelled)break;
      if(!ok){failed=true;if(!ocrPageErrors.has(key))ocrPageErrors.set(key,$('ocr-progress').textContent);break;}
      completed++;await flushChanges();renderRecognition();
    }}catch(e){failed=true;toast('認識結果の保存を確認できませんでした。'+(e.message||''));}finally{if(ocrBatch===batch)ocrBatch=null;updateProviderButtons();$('ocr-cancel').hidden=true;renderRecognition();
      const summary='新規保存 '+completed+'ページ・認識済み '+skipped+'ページ。';
      $('ocr-progress').textContent=batch.cancelled?'中止しました。'+summary:failed?'途中で停止しました。'+summary+'下のエラーを確認して再実行すると、完了済みを除いて続けます。':'全ページの確認が完了しました。'+summary;
    }
  }
  async function openOCRSettings(){
    $('ocr-settings-dialog').showModal();
    $('ocr-key-status').textContent='キーを入力すると利用できます。';
    if(navigator.onLine===false||window.SumiOffline?.localOnly)return;
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
    try{const r=await (window.TTDrive?.localRequest||fetch)('/api/ocr',{cache:'no-store',redirect:'error',signal:controller.signal});if(!r.ok)throw Error('設定を確認できません');if(r.ok){const data=await r.json();cloudConfigured.ocrspace=data.ocrspace===true;cloudConfigured.gemini=data.gemini===true;$('ocr-key-status').textContent=($('gemini-key').value.trim()||$('ocrspace-key').value.trim())?'この画面にキーが入力されています（サービスでの有効性は認識実行時に確認します）。':(data.ocrspace||data.gemini)?'サーバー設定済み：'+[data.ocrspace?'OCR.space':'',data.gemini?'Gemini':''].filter(Boolean).join(' / ')+'。確認チェック後、キー入力なしで利用できます。':'APIキーは未設定です。利用するサービスのキーを入力してください。';}}
    catch{$('ocr-key-status').textContent='サーバー設定を確認できませんでした。通信とログイン状態を確認してください。';}finally{clearTimeout(timer);}
  }
  function updateOCRProvider(){
    const provider=ocrProvider();$('ocr-auto').disabled=provider!=='local';
    $('ocr-provider-note').textContent=provider==='local'?'通信なし・活字向け。日本語の手書きには不向きです。':provider==='gemini'?'Googleへ送信します。機密情報・個人情報を含むメモには使用しないでください。':'OCR.spaceのEngine 3へ送信します。初回は「認識設定」で無料APIキーを入力してください。';renderOCR();
  }
  async function readOCRStream(response,onProgress=null,maxBytes=400000){
    const reader=response.body?.getReader();if(!reader)throw Error('認識サービスの応答を受け取れませんでした。');const decoder=new TextDecoder();let buffer='',result=null,bytes=0;
    const line=s=>{if(!s.trim())return;let data;try{data=JSON.parse(s);}catch{throw Error('認識サービスの応答を読み取れませんでした。');}if(data.type==='error')throw Error(data.error||'認識できませんでした。');if(data.type==='progress'&&data.stage)onProgress?.(data.stage);if(data.type==='result'&&typeof data.text==='string')result={data:{text:data.text,...(Array.isArray(data.segments)?{segments:data.segments}:{})},model:data.model};};
    try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxBytes)throw Error('認識結果が大きすぎます。');buffer+=decoder.decode(value,{stream:true});let i;while((i=buffer.indexOf('\n'))>=0){line(buffer.slice(0,i));buffer=buffer.slice(i+1);}}buffer+=decoder.decode();if(buffer)line(buffer);if(!result)throw Error('認識の通信が途中で切れました。手書きは保存されています。');return result;}finally{await reader.cancel().catch(()=>{});}
  }
  async function recognizeOnline(provider,canvas,p,job){
    let image=canvas.toDataURL('image/png');
    if(image.length>1266500)image=canvas.toDataURL('image/jpeg',.9);
    if(image.length>1266500)throw Error('手書き画像が大きすぎます。ページを分けて認識してください。');
    if(job!==ocrJob)return;
    const controller=ocrAbort=new AbortController();let timedOut=false;const timer=setTimeout(()=>{timedOut=true;controller.abort();},provider==='gemini'?210000:135000);
    try{
      const response=await (window.TTDrive?.localRequest||fetch)('/api/ocr',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/x-ndjson'},cache:'no-store',redirect:'error',signal:controller.signal,body:JSON.stringify({provider,image,apiKey:$(provider+'-key').value.trim(),confirmed:$(provider+'-confirm').checked,vertical:p.canvas?.writing==='vertical'})});
      if(response.ok&&response.headers.get('content-type')?.includes('application/x-ndjson'))return await readOCRStream(response);
      if(!response.headers.get('content-type')?.includes('application/json'))throw Error('ログイン状態を確認し、オンラインでアプリを開き直してください。');
      const data=await response.json();if(!response.ok)throw Error(data.error||'認識できませんでした。');return {data:{text:data.text}};
    }catch(e){if(e.name==='AbortError')throw Error(timedOut?'応答を待ちましたが時間切れになりました。手書きは保存されています。後で再試行するかOCR.spaceを選んでください。':'認識を中止しました。手書きは保存されています。');if(e instanceof TypeError)throw Error('接続できませんでした。通信とログイン状態を確認してください。');throw e;}finally{clearTimeout(timer);}
  }
  function bindOCR(){
    $('ocr-provider').value=window.TTStorage.getItem('suminote_ocr_provider')||'ocrspace';
    if(!['local','ocrspace','gemini'].includes(ocrProvider()))$('ocr-provider').value='ocrspace';
    $('ocr-provider').addEventListener('change',()=>{if(ocrBusy)$('ocr-cancel').click();clearTimeout(ocrIdleTimer);window.TTStorage.setItem('suminote_ocr_provider',ocrProvider());updateOCRProvider();});
    $('ocr-settings').addEventListener('click',openGeneralSettings);
    $('close-ocr-settings').addEventListener('click',()=>$('ocr-settings-dialog').close());
    $('use-ocr-settings').addEventListener('click',()=>{const saved=saveRecognitionSettings();$('ocr-settings-dialog').close();updateAudioKeyStatus();if(saved)toast('手書き文字認識の設定をこの端末に保存しました。次回から設定画面を開かずに使えます。');});
    $('clear-ocr-keys').addEventListener('click',()=>{if(ocrBusy)$('ocr-cancel').click();for(const p of ['ocrspace','gemini']){$(p+'-key').value='';$(p+'-confirm').checked=false;}$('audio-gemini-key').value='';$('audio-consent').checked=false;saveRecognitionSettings();updateAudioKeyStatus();$('ocr-key-status').textContent='入力したキーと確認チェックを消しました。';});
    $('local-only').addEventListener('change',()=>{if($('local-only').checked&&ocrBusy)$('ocr-cancel').click();});
    updateOCRProvider();
    $('ocr-draft').addEventListener('input',()=>{const draft=ocrDrafts.get(draftKey());if(draft)draft.text=$('ocr-draft').value;});
    $('ocr-apply').addEventListener('click',()=>{const p=notePage(),draft=ocrDrafts.get(draftKey());if(!p||!draft||draft.hash!==inkHash(p)){toast('手書きが変わっています。もう一度認識してください');return;}
      const text=$('ocr-draft').value.trim();if(!text)return;p.ocr={text:[p.ocr?.text||'',text].filter(Boolean).join('\n').slice(0,50000),inkHash:draft.hash,updatedAt:now()};ocrDrafts.delete(draftKey());scheduleSave(current());renderOCR();$('ocr-progress').textContent='確認した候補を検索用テキストに追加しました。';
    });
    $('ocr-discard').addEventListener('click',()=>{ocrDrafts.delete(draftKey());renderOCR();$('ocr-progress').textContent='候補を破棄しました。保存済みの検索用テキストは変更していません。';});
    $('recognize-page').addEventListener('click',()=>recognizePage());
    $('ocr-text').addEventListener('input',()=>{const p=notePage();if(!p)return;p.ocr={text:$('ocr-text').value,inkHash:inkHash(p),updatedAt:now()};scheduleSave(current());renderOCR();});
    $('ocr-auto').checked=window.TTStorage.getItem('suminote_auto_ocr')==='true';
    $('ocr-auto').addEventListener('change',()=>{window.TTStorage.setItem('suminote_auto_ocr',String($('ocr-auto').checked));queueOCR();});
    $('ocr-cancel').addEventListener('click',async()=>{if(ocrBatch)ocrBatch.cancelled=true;ocrAbort?.abort();ocrAbort=null;ocrJob++;if(ocrWorker)await ocrWorker.terminate().catch(()=>{});ocrWorker=null;ocrBusy=false;updateProviderButtons();$('recognize-page').disabled=false;$('ocr-cancel').hidden=true;$('ocr-progress').textContent='中止しました。手書きは保存されています。';});
  }

  let transcription=null;
  function recognitionCard(container,{id,title,text,onEdit,onOpen,onSummarize,onInsert,display,getText}){
    const card=document.createElement('article');card.className='recognition-card';card.id=id;
    const heading=document.createElement('h3');heading.textContent=title;
    const view=display||document.createElement('div');
    if(!display){view.className='recognized-text';R.highlight(view,text||'まだ認識結果がありません。',$('search').value);}
    const actions=document.createElement('div');actions.className='action-row';
    const edit=document.createElement('button');edit.className='secondary-small';edit.textContent='編集';edit.hidden=!onEdit;
    const area=document.createElement('textarea');area.className='recognition-edit';area.hidden=true;area.readOnly=!onEdit;area.value=text||'';area.setAttribute('aria-label',title+(onEdit?'の認識結果を修正':'の認識結果をコピー'));
    const currentText=()=>getText?getText():area.value;
    const showTextArea=opening=>{
      area.hidden=!opening;view.hidden=opening;edit.hidden=!opening&&!onEdit;
      edit.textContent=opening?(onEdit?'編集完了':'閉じる'):'編集';
      if(opening){area.value=currentText();area.focus();}else if(!display)R.highlight(view,area.value,$('search').value);
    };
    edit.onclick=()=>showTextArea(area.hidden);
    if(onEdit)area.oninput=()=>onEdit(area.value);
    const copy=document.createElement('button');copy.className='secondary-small';copy.textContent='コピー';
    copy.onclick=async()=>{try{await navigator.clipboard.writeText(currentText());toast('コピーしました');}catch{showTextArea(true);area.select();toast('文字を選択しました。コピー操作を行ってください');}};
    actions.append(copy,edit);
    if(onSummarize){const b=document.createElement('button');b.className='secondary-small';b.textContent='要約';b.onclick=onSummarize;actions.append(b);}
    if(onInsert)for(const [where,label] of [['first','先頭へ挿入'],['last','末尾へ挿入']]){const b=document.createElement('button');b.className='secondary-small';b.textContent=label;b.onclick=()=>onInsert(currentText(),where);actions.append(b);}
    if(onOpen){const b=document.createElement('button');b.className='secondary-small';b.textContent='元の手書きを開く';b.onclick=onOpen;actions.append(b);}
    card.append(heading,view,area,actions);container.append(card);return card;
  }

  function insertPagesWithHistory(n,pages,index=n.pages.length,limit=200){
    if(!pages.length)return;
    const previousPageId=n.pages[n.pageIndex]?.id;
    n.pages.splice(index,0,...pages);
    n.pageIndex=index;
    addUndoEntries(n.id+':'+pages[0].id,[{pageInsertion:{pages:deepCopy(pages),index,previousPageId,limit}}]);
  }
  function insertAudioPages(noteId,text,where){
    const n=notes.get(noteId);if(!n||n.deleted||!text.trim()){toast('挿入できる本文がありません');return;}
    finishSheetText();const ref=where==='first'?n.pages[0]:n.pages.at(-1),ctx=document.createElement('canvas').getContext('2d');
    const pages=C.textPages(ctx,text,ref.canvas,uid);if(n.pages.length+pages.length>200){toast('200ページを超えるため挿入できません。文章を短くしてください');return;}
    insertPagesWithHistory(n,pages,where==='first'?0:n.pages.length);
    scheduleSave(n);
    if(current()?.id===n.id){chooseInputMode('text',false);updatePageUI();renderPage();pageFlow?.reveal();}
    toast(pages.length+'ページを'+(where==='first'?'先頭':'末尾')+'に追加しました');
  }
  function insertMeetingInfo(text,where,details){
    const n=current();
    if(!n||drawing||contentClipboard?.busy())return false;
    finishSheetText(true);
    const first=where==='first',index=first?0:n.pages.length-1,page=n.pages[index];
    const legacy=first&&n.body?.trim(),body=C.bodyText(page);
    const hasPositionedContent=page.background||page.strokes?.length||page.objects?.length||
      page.texts?.some(t=>t.id!==C.bodyId)||['todo','shopping'].some(kind=>n.lists?.[kind]?.some(item=>item.pageId===page.id));
    const existing=legacy?n.body:body?.text||'';
    const block=existing?(first?text+'\n'+existing:existing+'\n\n'+text):text;
    if((legacy||!hasPositionedContent)&&block.length>500000){toast('本文の文字数が上限を超えるため挿入できません');return false;}
    contentClipboard?.close();
    if(legacy){
      n.pageIndex=index;
      addUndoEntries(historyKey(),[{legacyBody:n.body}]);
      n.body=block;$('note-text').value=block;
    }else if(first&&!page.background&&!n.listView){
      const result=window.TTPaper.prependMeeting(n,text,$('ink-canvas').getContext('2d'),uid);
      if(result.error){toast(result.error);return false}
      const before=pageState(n);
      n.pages.splice(0,1,...result.pages);n.pageIndex=0;
      if(result.lists)n.lists=result.lists;
      addUndoEntries(historyKey(),[{bodyFlow:{before,after:pageState(n)}}]);
    }else if(hasPositionedContent){
      // A separate page keeps the original paper's drawing and object positions intact.
      if(n.pages.length>=200){toast('ページ数が上限を超えるため挿入できません');return false;}
      const inserted={
        id:uid(),canvas:C.settings({...page.canvas,mode:'page',x:0,y:0,zoom:1}),strokes:[],objects:[],
        texts:[{id:C.bodyId,text,color:'#202b36'}],
      };
      // Keep the original paragraphs so the block remains identifiable after display wrapping.
      C.layoutBody(inserted);
      if(page.canvas?.continuous&&n.pages.length===1&&!page.background){
        const before=pageState(n),draft={...n,pages:first?[inserted,page]:[page,inserted]};
        const result=window.TTPaper.convert(draft,first?1:0,page.canvas,$('ink-canvas').getContext('2d'),uid);
        if(result.error){toast(result.error);return false}
        const joined=result.note.pages[0];
        if(first)for(const rows of Object.values(result.note.lists||{}))for(const row of rows)if(row.pageId===joined.id)row.pageId=page.id;
        joined.id=page.id;n.pages=[joined];if(n.lists)n.lists=result.note.lists;
        addUndoEntries(historyKey(),[{bodyFlow:{before,after:pageState(n)}}]);
      }else insertPagesWithHistory(n,[inserted],first?0:n.pages.length);
    }else{
      n.pageIndex=index;
      addUndoEntries(historyKey(),[pageSnapshot(sheetHistoryFields,page)]);
      if(body){
        if(first&&existing){
          const offset=text.length+2;
          body.runs=C.richRuns(body.runs,existing.length).map(run=>({...run,start:run.start+offset,end:run.end+offset}));
        }
        body.text=block;
      }else{
        const defaults=canvasSettings(page).textDefaults;
        page.texts||=[];
        page.texts.push({id:C.bodyId,text:block,color:'#263a51',...defaults,...(defaults?{bodyFontSize:defaults.size}:{})});
      }
      C.layoutBody(page);
    }
    if(details)n.meetingDetails=details;
    scheduleSave(n);saveView();
    if(editingMode!=='ink'||todoInput)setTab('ink',false);
    pageFlow?.render(true);updatePageUI();renderPage();updateWordCount();
    if(legacy){$('legacy-text').open=true;$('legacy-text').scrollIntoView({block:'start'});}
    else pageFlow?.reveal();
    toast('会議情報を'+(first?'先頭':'末尾')+'に挿入しました');
    return true;
  }
  function meetingInfoBlocks(n){
    const result=[];
    const styles=[
      {heading:'■会議：',fields:['■日時：','■場所：','■出席者：']},
      {heading:'会議名　',fields:['日時　','場所　','出席者　']},
    ];
    const header=line=>styles.find(style=>line.startsWith(style.heading)&&line.slice(style.heading.length).trim());
    const find=(text,pageId,wrapped=false)=>{
      if(!text)return;
      const lines=text.split('\n');
      let start=0;
      for(let i=0;i<lines.length;){
        const style=header(lines[i]);
        if(!style){start+=lines[i++].length+1;continue;}
        let end=start+lines[i].length,field=-1,j=i+1;
        while(j<lines.length&&lines[j].trim()&&!header(lines[j])){
          const next=style.fields.findIndex(label=>lines[j].startsWith(label));
          // Earlier meeting-only pages stored visual line wraps as actual newlines.
          if((next<0&&!(wrapped&&start===0))||(next>=0&&next<=field))break;
          if(next>=0)field=next;
          end+=lines[j++].length+1;
        }
        result.push({pageId,start,end,text:text.slice(start,end),name:lines[i].slice(style.heading.length).trim()});
        i=j;start=end+1;
      }
    };
    find(n.body,null);
    for(const p of n.pages){
      const body=C.bodyText(p);
      if(!body)continue;
      const generatedPage=body.color==='#202b36'&&!body.runs?.length&&p.texts.length===1&&
        !p.strokes?.length&&!p.objects?.length&&!p.background;
      find(body.text,p.id,generatedPage);
    }
    return result;
  }
  function meetingForTranscription(note,name){
    const key=window.TTMeetingCatalog.key;
    const block=meetingInfoBlocks(note).findLast(block=>!name||key(block.name)===key(name));
    if(!block)return null;
    const lines=block.text.split('\n');
    const field=(modern,legacy)=>{
      const line=lines.find(line=>line.startsWith(modern)||line.startsWith(legacy));
      return line?.slice(line.startsWith(modern)?modern.length:legacy.length).trim()||'';
    };
    const when=field('■日時：','日時　').normalize('NFKC');
    const dateParts=when.match(/(\d{4})[年/-](\d{1,2})[月/-](\d{1,2})/);
    const [start='',end='']=Array.from(when.matchAll(/\b(\d{1,2}):(\d{2})\b/g),match=>match[1].padStart(2,'0')+':'+match[2]);
    const room=field('■場所：','場所　'),names=field('■出席者：','出席者　');
    return {
      name:block.name,date:dateParts?dateParts.slice(1).map(part=>part.padStart(2,'0')).join('-'):'',start,end,
      room:room==='未定'?'':room,
      attendees:names.split(/[、,，]/).map(value=>value.trim()).filter(value=>value&&value!=='未定'),
      includePending:[when,room,names].some(value=>value.includes('未定')),
    };
  }
  function deleteMeetingInfo(noteId,selected){
    const n=current();
    if(!n||n.id!==noteId||drawing||contentClipboard?.busy())return false;
    finishSheetText(true);
    const match=meetingInfoBlocks(n).find(block=>block.pageId===selected.pageId&&block.start===selected.start&&
      block.end===selected.end&&block.text===selected.text);
    if(!match){toast('会議情報が更新されています。選び直してください');return false;}
    const legacy=match.pageId===null,index=legacy?0:n.pages.findIndex(p=>p.id===match.pageId);
    const page=n.pages[index],body=legacy?null:C.bodyText(page),text=legacy?n.body:body.text;
    let {start,end}=match;
    if(text.startsWith('\n\n',end))end+=2;
    else if(start>=2&&text.slice(start-2,start)==='\n\n')start-=2;
    else if(text[end]==='\n')end++;
    else if(text[start-1]==='\n')start--;
    contentClipboard?.close();
    n.pageIndex=index;
    if(legacy){
      addUndoEntries(historyKey(),[{legacyBody:n.body}]);
      n.body=text.slice(0,start)+text.slice(end);
      $('note-text').value=n.body;
      $('legacy-text').open=!!n.body;
    }else{
      addUndoEntries(historyKey(),[pageSnapshot(sheetHistoryFields,page)]);
      Object.assign(body,window.TTBody.spliceRich(body,start,end,{text:''}));
      if(!body.text.trim())page.texts=page.texts.filter(item=>item!==body);
      C.layoutBody(page);
    }
    scheduleSave(n);saveView();
    if(legacy||editingMode!=='ink'||todoInput)setTab('ink',false);
    pageFlow?.render(true);updatePageUI();renderPage();updateWordCount();
    if(legacy&&n.body)$('legacy-text').scrollIntoView({block:'start'});
    else pageFlow?.reveal();
    toast('会議情報を削除しました');
    return true;
  }
  function showMeetingInfoDeletion(){
    const n=current();
    if(!n||drawing||contentClipboard?.busy())return false;
    finishSheetText(true);
    const blocks=meetingInfoBlocks(n);
    if(!blocks.length){toast('削除できる会議情報がありません');return false;}
    const dialog=document.createElement('dialog');dialog.className='meeting-manager meeting-delete-dialog';
    dialog.setAttribute('aria-labelledby','meeting-delete-title');
    const title=document.createElement('h2');title.id='meeting-delete-title';title.textContent='会議情報を削除';
    const select=document.createElement('select');select.setAttribute('aria-label','削除する会議情報');
    for(const [i,block] of blocks.entries()){
      const option=document.createElement('option');option.value=String(i);
      const location=block.pageId===null?'メモ本文':(n.pages.findIndex(page=>page.id===block.pageId)+1)+'ページ';
      option.textContent=(i+1)+' · '+location+' · '+block.name.slice(0,80);select.append(option);
    }
    const preview=document.createElement('pre');preview.className='meeting-delete-preview';
    const update=()=>{preview.textContent=blocks[Number(select.value)].text;};
    select.value='0';select.onchange=update;update();
    const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary-small';cancel.textContent='キャンセル';cancel.onclick=()=>dialog.close();
    const remove=document.createElement('button');remove.type='button';remove.className='danger';remove.textContent='選んだ会議情報を削除';
    remove.onclick=()=>{deleteMeetingInfo(n.id,blocks[Number(select.value)]);dialog.close();};
    const actions=document.createElement('div');actions.className='meeting-actions';actions.append(cancel,remove);
    dialog.append(title,select,preview,actions);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);dialog.showModal();cancel.focus();
    return true;
  }
  function selectMeetingSources(n){
    const sources=(n.transcripts||[]).filter(t=>t.model!=='meeting-summary'&&t.summary?.trim());
    if(!sources.length){toast('先に各文字起こしの「要約」を作成してください');return;}
    const dialog=document.createElement('dialog');dialog.className='meeting-source-dialog';const heading=document.createElement('h3');heading.textContent='作成済みの要約を一つにまとめる';
    const hint=document.createElement('p');hint.textContent='Gemini・Groqなどで作成した要約を選択してください。選んだ要約だけを統合します（録音や文字起こし本文は送りません）。';dialog.append(heading,hint);
    const selected=[];for(const t of sources){const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=true;label.append(check,document.createTextNode(t.name+' · '+(t.model||'文字起こし')+' · '+formatDate(t.updatedAt)));const preview=document.createElement('small');preview.textContent=t.summary.slice(0,180)+(t.summary.length>180?'…':'');label.append(preview);dialog.append(label);selected.push({t,check});}
    const close=document.createElement('button');close.textContent='キャンセル';close.onclick=()=>dialog.close();const run=document.createElement('button');run.textContent='選択した要約を統合';run.onclick=()=>{const chosen=selected.filter(x=>x.check.checked).map(x=>x.t);if(!chosen.length){toast('対象を選択してください');return;}const text=chosen.map((t,i)=>'【要約'+(i+1)+'：'+t.name+' / '+(t.model||'認識結果')+'】\n'+t.summary).join('\n\n');if(text.length>300000){toast('合計30万文字までです。対象を減らしてください');return;}dialog.close();summarizeAudioText(n,{id:uid(),assetId:'',name:'統合に使った要約（'+chosen.length+'件）',text,model:'meeting-summary',updatedAt:now()},true);};dialog.append(close,run);dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
  }
  let summaryBusy=false,summaryController=null;
  function chooseSummaryFormat(t,provider){
    const dialog=document.createElement('dialog');dialog.className='summary-format-dialog';
    const form=document.createElement('form');
    const heading=document.createElement('h3');heading.id='summary-format-title';heading.textContent='要約の形式';
    dialog.setAttribute('aria-labelledby',heading.id);
    const select=document.createElement('select');
    select.setAttribute('aria-label','要約の形式');select.autofocus=true;
    const description=document.createElement('p');description.id='summary-format-description';
    description.setAttribute('aria-live','polite');select.setAttribute('aria-describedby',description.id);
    for(const format of R.summaryFormats){
      const option=document.createElement('option');option.value=format.id;option.textContent=format.label;
      select.append(option);
    }
    select.value=R.summaryFormats.some(format=>format.id===t.summaryFormat)?t.summaryFormat:'minutes';
    select.onchange=()=>{description.textContent=R.summaryFormats.find(format=>format.id===select.value).description;};
    select.onchange();
    const consent=document.createElement('p');
    const source=t.model==='meeting-summary'?'選択した要約':'文字起こし本文';
    consent.textContent='作成すると'+source+'を'+(provider==='groq'?'Groq':'Gemini')+'に送信し、サービスの利用枠を消費します。'+
      (t.summary?'作成済みの要約は、新しい要約が完成すると置き換わります。':'');
    const actions=document.createElement('div');actions.className='action-row';
    const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary-small';
    cancel.textContent='キャンセル';cancel.onclick=()=>dialog.close();
    const run=document.createElement('button');run.type='submit';run.className='primary-small';run.textContent='要約を作成';
    actions.append(cancel,run);form.append(heading,select,description,consent,actions);dialog.append(form);
    form.onsubmit=event=>{event.preventDefault();dialog.close(select.value);};
    return new Promise(resolve=>{
      dialog.addEventListener('close',()=>{dialog.remove();resolve(dialog.returnValue||null);},{once:true});
      document.body.append(dialog);dialog.showModal();
    });
  }
  async function summarizeAudioText(n,t,isNew=false){
    if(summaryBusy||transcription){toast('録音の処理中です。完了までお待ちください');return;}
    if(!navigator.onLine||window.SumiOffline?.localOnly){toast('要約には通信が必要です');return;}
    const provider=$('audio-provider').value,key=provider==='groq'?groqSettings.key:$('audio-gemini-key').value.trim();
    if(!key){if(provider==='groq')openGroqSettings();else openAudioSettings();return;}
    const source=t.text;if(!source.trim()||source.length>300000){toast('文字起こしを選び直してください（合計30万文字まで）');return;}
    summaryBusy=true;
    let timeout;
    const status=$('audio-transcribe-state'),cancel=$('audio-transcribe-cancel');
    try{
      const format=await chooseSummaryFormat(t,provider);
      if(!format)return;
      const controller=summaryController=new AbortController();
      timeout=setTimeout(()=>controller.abort(),provider==='groq'?900000:190000);
      status.textContent='要約を作成中…';cancel.hidden=false;
      const res=await (window.TTDrive?.localRequest||fetch)('/api/summarize',{
        method:'POST',headers:{'Content-Type':'application/json','Accept':'application/x-ndjson'},
        body:JSON.stringify({provider,apiKey:key,text:source,format,confirmed:true}),
        signal:controller.signal,redirect:'error',cache:'no-store',
      });
      if(!res.ok){const data=await res.json();throw Error(data.error||'要約できませんでした');}
      const result=await readOCRStream(res,stage=>{status.textContent=stage;},300000);
      const live=notes.get(n.id);
      let target=live?.transcripts?.find(x=>x.id===t.id);
      if(!live||live.deleted||(!target&&!isNew))throw Error('保存先が削除されました');
      if(!target){
        if(live.transcripts.length>=1000)throw Error('認識結果の保存上限です');
        target={...t};live.transcripts.push(target);
      }
      target.summary=result.data.text;target.summarySource=source;target.summaryFormat=format;target.updatedAt=now();
      scheduleSave(live);await flushChanges();
      let selection=audioWorkspaceState.get(n.id);
      if(!selection){
        selection={active:'',results:new Map(),views:new Map()};
        audioWorkspaceState.set(n.id,selection);
      }
      const group=target.model==='meeting-summary'?'meeting':target.assetId||'other';
      selection.active=group;selection.results.set(group,'transcript-'+target.id);selection.views.set(group,'summary');
      renderRecognition();status.textContent='要約を保存しました。内容をご確認ください。';
    }catch(e){
      status.textContent=e.name==='AbortError'?'要約を中止、または時間切れになりました。元の文章は残っています。':e.message;
    }finally{
      clearTimeout(timeout);
      if(summaryController)cancel.hidden=true;
      summaryController=null;summaryBusy=false;
    }
  }
  function updateProviderButtons(){document.querySelectorAll('[data-ocr-provider]').forEach(b=>b.disabled=ocrBusy||!!ocrBatch);}
  function renderRecognition(){
    const n=current();if(!n||!R)return;
    const query=$('search').value;
    $('text-search-preview').hidden=!searchKey(query);$('note-text').hidden=!!searchKey(query);R.highlight($('text-search-preview'),n.body,query);
    if(document.activeElement?.classList?.contains('recognition-edit'))return;
    const hand=$('handwriting-results');hand.replaceChildren();
    const providers=[['ocrspace','OCR.space'],['gemini','Google Gemini']];
    const actions=document.createElement('div');actions.className='recognition-compare';hand.append(actions);
    for(const [provider,name] of providers){
      const run=document.createElement('button');run.className='primary-small';run.dataset.ocrProvider=provider;run.disabled=ocrBusy||!!ocrBatch;run.textContent=name+'で全ページを認識';run.onclick=()=>recognizeAllPages(provider);actions.append(run);
    }
    const hint=document.createElement('p');hint.className='feedback';hint.textContent='同じページの結果を左右で比較できます。全ページを順番に認識し、変更のない認識済みページはスキップします。';hand.append(hint);
    n.pages.forEach((p,i)=>{
      const section=document.createElement('section');section.className='provider-page';section.id='recognition-page-'+p.id;hand.append(section);
      const heading=document.createElement('h3');heading.textContent=(i+1)+'ページ';section.append(heading);
      const pair=document.createElement('div');pair.className='recognition-compare';section.append(pair);
      for(const [provider,name] of providers){
        const column=document.createElement('div');column.className='provider-result';pair.append(column);
        const result=p.handwritingResults?.[provider]||(p.handwriting?.provider===provider?p.handwriting:null);
        recognitionCard(column,{id:'recognition-'+p.id+'-'+provider,title:name,text:result?.text||'',onEdit:value=>{p.handwritingResults||={};p.handwritingResults[provider]={...(result||{}),provider,text:value.slice(0,50000),updatedAt:now()};if(p.handwriting?.provider===provider)p.handwriting={...p.handwritingResults[provider]};scheduleSave(n);},onOpen:()=>openHandwritingSource(n.id,p.id)});
        const error=ocrPageErrors.get(n.id+':'+p.id+':'+provider);if(error){const message=document.createElement('p');message.className='feedback audio-action-error';message.textContent=error;column.append(message);}
      }
      if(p.ocr?.text||(p.handwriting?.text&&!['ocrspace','gemini'].includes(p.handwriting.provider))){const legacy=document.createElement('div');legacy.className='recognized-text';R.highlight(legacy,'以前の認識結果：'+(p.ocr?.text||p.handwriting.text),query);section.append(legacy);}
    });
    document.querySelectorAll('#audio-sources .recognition-card, #audio-trash .recognition-card, #audio-meeting-results .recognition-card').forEach(card=>card.remove());
    const audio=$('audio-results');audio.replaceChildren();
    $('audio-combine-summaries')?.remove();const combine=document.createElement('button');combine.id='audio-combine-summaries';combine.className='secondary-small';combine.textContent='複数の要約を一つにまとめる';combine.onclick=()=>selectMeetingSources(n);audio.append(combine);
    for(const t of n.transcripts||[]){
      const display=t.segments?.length?R.transcriptView(t,query,changes=>{
        const live=notes.get(n.id);
        if(!live||live.deleted||!live.transcripts?.includes(t))return '別の端末で内容が更新されました。入力内容を控えてから、発言を開き直してください。';
        Object.assign(t,changes);t.updatedAt=now();scheduleSave(live);
      }):null;
      const card=recognitionCard(audio,{
        id:'transcript-'+t.id,title:t.name+' · '+formatDate(t.updatedAt),text:t.text,display,getText:display?()=>t.text:undefined,
        onEdit:display?undefined:value=>{t.text=value.slice(0,300000);t.updatedAt=now();scheduleSave(n);},
        onSummarize:()=>summarizeAudioText(n,t),onInsert:(text,where)=>insertAudioPages(n.id,text,where)
      });
      if(t.summary){
        const format=R.summaryFormats.find(format=>format.id===t.summaryFormat);
        const title=(t.model==='meeting-summary'?'会議全体の統合要約':'要約')+(format?'（'+format.label+'）':'')+
          ' · AI生成・内容をご確認ください'+(t.summarySource&&t.summarySource!==t.text?' · 本文が変更されています':'');
        recognitionCard(card,{id:'summary-'+t.id,title,text:t.summary,
          onInsert:(text,where)=>insertAudioPages(n.id,text,where),
          onEdit:value=>{t.summary=value.slice(0,50000);t.updatedAt=now();scheduleSave(n);}});
      }
    }
    if(!n.transcripts?.length){const p=document.createElement('p');p.className='feedback';p.textContent='文字起こし結果はまだありません。上の録音カードの「文字起こし」から実行できます。';audio.append(p);}
    M?.render();updateRecordingActions();
  }
  async function deleteAudioResult(noteId,transcriptId){
    const note=notes.get(noteId);
    const result=note?.transcripts?.find(t=>t.id===transcriptId);
    if(!result||note.deleted)return;
    const target=result.model==='meeting-summary'?'この統合要約':result.summary?'この文字起こしと要約':'この文字起こし';
    if(!confirm(result.name+'（'+formatDate(result.updatedAt)+'）\n'+target+'を削除しますか？'))return;
    note.transcripts=note.transcripts.filter(t=>t.id!==transcriptId);
    scheduleSave(note);
    if(document.activeElement?.classList?.contains('recognition-edit'))document.activeElement.blur();
    renderRecognition();
    try{
      await flushChanges();
      requestSync(1500);
      toast('結果を削除しました');
    }catch{
      if(notes.get(noteId)===note&&!note.deleted)scheduleSave(note,3000);
    }
  }
  function updateRecordingActions(){updateAudioLibrary();document.querySelectorAll('[data-transcribe]').forEach(b=>{b.disabled=!!transcription;b.textContent=transcription?.assetId===b.dataset.transcribe?'文字起こし中…':'文字起こし';});}
  function selectTranscript(noteId,assetId,transcriptId){
    let selection=audioWorkspaceState.get(noteId);
    if(!selection){selection={active:'',results:new Map(),views:new Map()};audioWorkspaceState.set(noteId,selection);}
    selection.active=assetId;selection.results.set(assetId,'transcript-'+transcriptId);selection.views.set(assetId,'text');
  }
  async function startTranscription(n,a){
    if(a.deletedAt)return;
    if(transcription||summaryBusy){toast('録音の処理中です。完了までお待ちください');return;}
    setTab('audio');
    const message=s=>{$('audio-transcribe-state').textContent=s;};
    message('文字起こしの開始を確認しています…');$('audio-transcribe-state').scrollIntoView?.({block:'nearest'});
    if(navigator.onLine===false||window.SumiOffline?.localOnly){message('音声の文字起こしには通信が必要です。録音は保存されています。');return;}
    const provider=$('audio-provider').value,groq=provider==='groq';const checked=groq?{key:groqSettings.key,error:!groqSettings.key}:R.apiKey($('audio-gemini-key').value),key=checked.key;
    if(groq&&(!key||!groqSettings.consent)){openGroqSettings({n,a});return;}
    if(!groq&&((checked.error&&!(cloudConfigured.gemini&&!key))||!$('audio-consent').checked)){openAudioSettings({noteId:n.id,assetId:a.id});return;}
    const hints=meetingMenus?.hintsFor(n);
    const job=transcription={noteId:n.id,assetId:a.id,controller:new AbortController()},began=Date.now();
    $('audio-transcribe-cancel').hidden=false;renderRecognition();let phase='録音を送信する準備中';
    const progress=setInterval(()=>message(phase+' · '+Math.floor((Date.now()-began)/1000)+'秒（'+safeTitle(n)+'）'),1000);
    const timeout=setTimeout(()=>job.controller.abort(),900000);
    try{
      message(phase);await M.prepareTranscription(a,job.controller.signal,(sent,total)=>{phase='録音を送信中 '+Math.round(sent/total*100)+'%';message(phase);});
      if(job.controller.signal.aborted)throw new DOMException('中止','AbortError');
      phase=(groq?'Groq':'Gemini')+'で音声を文字起こししています。画面を開いたままお待ちください';
      const playbackDuration=$('audio-pane-'+a.id)?.querySelector('audio')?.duration;
      const durationMs=Number.isFinite(playbackDuration)&&playbackDuration>0?playbackDuration*1000:a.durationMs;
      const res=await (window.TTDrive?.localRequest||fetch)('/api/transcribe',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/x-ndjson'},body:JSON.stringify({noteId:a.noteId,assetId:a.id,apiKey:key,provider,durationMs,hints,confirmed:true}),signal:job.controller.signal,redirect:'error',cache:'no-store'});
      let result;
      if(res.ok&&res.headers.get('content-type')?.includes('application/x-ndjson')){
        const streamed=await readOCRStream(res,stage=>{phase=stage;message(phase);},5*1024*1024);
        result={...streamed.data,model:streamed.model};
      }else{
        if(!res.headers.get('content-type')?.includes('application/json'))throw Error('通信経路の応答エラー（HTTP '+res.status+'）。録音は保存されています。');
        result=await res.json();if(!res.ok)throw Error(result.error||'音声の文字起こしに失敗しました。');
      }
      if(job.controller.signal.aborted)return;
      const live=notes.get(n.id);
      if(!live||live.deleted||!live.attachments?.some(item=>item.id===a.id&&!item.deletedAt))throw Error('元の録音またはメモが削除されました。');
      live.transcripts||=[];
      if(live.transcripts.length>=1000)throw Error('このメモの文字起こし結果は保存上限に達しています。');
      const t=R.normalizeTranscript({id:uid(),assetId:a.id,name:a.name+'（'+(groq?'Groq':'Gemini')+'）',text:result.text,segments:result.segments,model:result.model,updatedAt:now()});
      if(!t.text.trim()||Array.isArray(result.segments)&&!t.segments?.length)throw Error('文字起こしの結果を読み取れませんでした。録音と保存済みの結果は残っています。');
      live.transcripts.push(t);scheduleSave(live);await flushChanges();requestSync();
      selectTranscript(n.id,a.id,t.id);
      message('「'+safeTitle(live)+'」の音声文字認識に保存しました。内容を確認し、必要に応じて修正してください。');renderRecognition();renderList();
    }catch(e){message(e.name==='AbortError'?'文字起こしを中止、または時間切れになりました。元の録音・保存済みの文字は残っています。':e.message+(/HTTP 429/.test(e.message||'')?' 元の録音は保存されています。時間をおいて、この録音の「文字起こし」から再実行できます。上限が解除される時刻は取得できていません。':''));}
    finally{clearInterval(progress);clearTimeout(timeout);transcription=null;$('audio-transcribe-cancel').hidden=true;renderRecognition();}
  }

  let groqSettings={key:'',consent:false},groqTarget=null;
  function openGroqSettings(target=null){groqTarget=target;$('groq-key').value=groqSettings.key;$('groq-consent').checked=groqSettings.consent;$('groq-feedback').textContent='';$('groq-dialog').showModal();}
  function installGroq(){
    try{const saved=JSON.parse(window.TTStorage.getItem('tt_groq_settings')||'{}');groqSettings={key:typeof saved.key==='string'?saved.key:'',consent:saved.consent===true};}catch{}
    const bar=document.createElement('div');bar.className='groq-provider-bar';
    const label=document.createElement('label');label.textContent='音声認識サービス ';const select=document.createElement('select');select.id='audio-provider';for(const [value,name] of [['gemini','Google Gemini'],['groq','Groq · Whisper（無料プラン）']]){const o=document.createElement('option');o.value=value;o.textContent=name;select.append(o);}select.value=window.TTStorage.getItem('tt_audio_provider')==='groq'?'groq':'gemini';select.onchange=()=>{try{window.TTStorage.setItem('tt_audio_provider',select.value);}catch{} };label.append(select);
    const settings=document.createElement('button');settings.type='button';settings.textContent='Groq設定';settings.onclick=()=>openGroqSettings();bar.append(label,settings);$('audio-sources').before(bar);
    const general=settings.cloneNode(true);general.onclick=()=>openGroqSettings();$('settings-dialog').querySelector('.dialog-body').append(general);
    const dialog=document.createElement('dialog');dialog.id='groq-dialog';dialog.innerHTML='<div class="dialog-head"><h2>Groq 音声文字起こし</h2></div><div class="dialog-body"><p>GroqのFreeプランで作成したAPIキーを入力してください。録音をGroqへ送信します。1ファイル25MBまで対応します。</p><label>APIキー<input id="groq-key" type="password" autocomplete="off" spellcheck="false"></label><label class="voice-consent"><input id="groq-consent" type="checkbox"> GroqのFreeプランを使用し、録音を送信することを確認しました。</label><p>有料プランのキーかどうかをアプリから判定することはできません。Groq側でFreeプランであることを確認してください。キーはこの端末に保存します。</p><p id="groq-feedback" role="status"></p><button id="groq-save" type="button">保存して使う</button> <button id="groq-close" type="button">閉じる</button></div>';document.body.append(dialog);
    $('groq-close').onclick=()=>{dialog.close();groqTarget=null;};dialog.addEventListener('cancel',()=>{groqTarget=null;});
    $('groq-save').onclick=()=>{const key=$('groq-key').value.replace(/\s/g,'');if(!/^gsk_[A-Za-z0-9_-]{8,}$/.test(key)||!$('groq-consent').checked){$('groq-feedback').textContent='Groq APIキーと確認欄を確認してください。';return;}groqSettings={key,consent:true};try{window.TTStorage.setItem('tt_groq_settings',JSON.stringify(groqSettings));window.TTStorage.setItem('tt_audio_provider','groq');}catch{$('groq-feedback').textContent='設定を端末に保存できませんでした。';return;}select.value='groq';dialog.close();const target=groqTarget;groqTarget=null;if(target)startTranscription(target.n,target.a);else toast('Groq設定を保存しました。録音の文字起こしから使えます。');};
  }
  const recognitionSettingsKey='suminote_recognition_settings_v1';
  function loadRecognitionSettings(){
    try{const saved=JSON.parse(window.TTStorage.getItem(recognitionSettingsKey)||'null');if(!saved||saved.version!==1)return;
      for(const [id,key] of [['gemini-key','geminiKey'],['ocrspace-key','ocrspaceKey']])if(typeof saved[key]==='string'&&saved[key].length<=2048)$(id).value=saved[key];
      $('audio-gemini-key').value=$('gemini-key').value;
      for(const [id,key] of [['audio-consent','audioConsent'],['gemini-confirm','geminiConsent'],['ocrspace-confirm','ocrspaceConsent']])$(id).checked=saved[key]===true;
    }catch{toast('認識設定を読み込めませんでした。設定から再入力してください。');}
  }
  function saveRecognitionSettings(){
    try{window.TTStorage.setItem(recognitionSettingsKey,JSON.stringify({version:1,geminiKey:$('gemini-key').value.trim(),ocrspaceKey:$('ocrspace-key').value.trim(),audioConsent:$('audio-consent').checked,geminiConsent:$('gemini-confirm').checked,ocrspaceConsent:$('ocrspace-confirm').checked}));updateRecognitionSettingsSummary();return true;}
    catch{toast('このブラウザに認識設定を保存できませんでした。今回の起動中は使えますが、次回は再入力が必要です。');return false;}
  }
  function updateRecognitionSettingsSummary(){
    const gemini=!!$('gemini-key').value.trim(),ocrspace=!!$('ocrspace-key').value.trim();
    $('recognition-settings-summary').textContent='Gemini（手書き・音声共通）：'+(gemini?'キー設定済み':'未設定')+' ／ OCR.space：'+(ocrspace?'キー設定済み':'未設定');
    $('recognition-feature-summary').textContent='音声文字起こし：'+(gemini&&$('audio-consent').checked?'準備完了':'初回設定が必要')+' ／ 手書き文字認識：'+((gemini&&$('gemini-confirm').checked)||(ocrspace&&$('ocrspace-confirm').checked)?'準備完了':'初回設定が必要');
  }
  function openGeneralSettings(){renderOCR();updateRecognitionSettingsSummary();$('settings-dialog').showModal();closeSidebar();}
  let pendingAudio=null;
  function updateAudioKeyStatus(){
    const checked=R.apiKey($('audio-gemini-key').value);
    $('audio-key-status').textContent=cloudConfigured.gemini&&!checked.key?'サーバー側にGeminiキーが設定されています。':checked.error||'キーを入力済みです。形式は確認できました。有効性と無料枠は未確認です。';
    $('audio-ready-state').textContent=(!checked.error||(cloudConfigured.gemini&&!checked.key))?'Geminiキー入力済み · 録音カードの「文字起こし」から開始できます。':'音声用Geminiキーを設定してください。手書きのOCR.spaceキーは音声には使いません。';
  }
  function openAudioSettings(target=null){
    pendingAudio=target;$('audio-submit-status').textContent='';$('audio-gemini-key').value=$('gemini-key').value;
    $('apply-audio-settings').textContent=target?'設定してこの録音を文字起こし':'この設定を使う';
    const note=target&&notes.get(target.noteId),asset=note?.attachments?.find(a=>a.id===target.assetId);
    $('audio-setting-target').textContent=asset?'対象の録音：'+asset.name:'音声の文字起こしにはGeminiを使います。';
    updateAudioKeyStatus();$('audio-settings-dialog').showModal();
  }
  function bindRecognition(){
    $('ocrspace-key').addEventListener('input',saveRecognitionSettings);
    for(const id of ['audio-consent','gemini-confirm','ocrspace-confirm'])$(id).addEventListener('change',saveRecognitionSettings);
    $('audio-settings').onclick=openGeneralSettings;
    $('manage-handwriting-settings').onclick=openOCRSettings;
    $('manage-audio-settings').onclick=()=>openAudioSettings();
    $('close-audio-settings').onclick=()=>{$('audio-settings-dialog').close();pendingAudio=null;};
    $('audio-settings-dialog').addEventListener('cancel',()=>{pendingAudio=null;});
    $('audio-gemini-key').addEventListener('input',()=>{$('gemini-key').value=$('audio-gemini-key').value;updateAudioKeyStatus();saveRecognitionSettings();});
    $('gemini-key').addEventListener('input',()=>{$('audio-gemini-key').value=$('gemini-key').value;updateAudioKeyStatus();saveRecognitionSettings();});
    $('clear-audio-key').onclick=()=>{$('audio-gemini-key').value='';$('gemini-key').value='';$('audio-consent').checked=false;$('gemini-confirm').checked=false;saveRecognitionSettings();updateAudioKeyStatus();};
    $('apply-audio-settings').onclick=async()=>{
      const button=$('apply-audio-settings'),feedback=$('audio-submit-status');
      if(button.disabled)return;
      const fail=text=>{feedback.textContent=text;feedback.className='feedback audio-action-error';feedback.scrollIntoView?.({block:'nearest'});};
      try{
      feedback.textContent='入力内容を確認しています…';feedback.className='feedback';
      const checked=R.apiKey($('audio-gemini-key').value);
      if(checked.error&&!(cloudConfigured.gemini&&!checked.key)){updateAudioKeyStatus();fail(checked.error);return;}
      if(!$('audio-consent').checked){fail('音声の送信内容・無料枠を確認し、確認欄にチェックしてください。');return;}
      $('audio-gemini-key').value=checked.key;$('gemini-key').value=checked.key;updateAudioKeyStatus();
      const saved=saveRecognitionSettings();button.disabled=true;feedback.textContent='文字起こしを開始しています…';
      const target=pendingAudio;pendingAudio=null;$('audio-settings-dialog').close();
      if(target){const note=notes.get(target.noteId),asset=note?.attachments?.find(a=>a.id===target.assetId&&!a.deletedAt);if(note&&!note.deleted&&asset)await startTranscription(note,asset);else toast('対象の録音が見つかりません。録音一覧から選び直してください。');}
      else if(saved)toast('音声の設定をこの端末に保存しました。次回から録音の「文字起こし」で開始できます。');
      }catch{const text='開始処理で問題が発生しました。元の録音は保持されています。アプリを再読み込みし、配信対応版27で再試行してください。';fail(text);$('audio-transcribe-state').textContent=text;}finally{button.disabled=false;}
    };
    $('audio-transcribe-cancel').onclick=()=>(transcription?.controller||summaryController)?.abort();
    $('local-only').addEventListener('change',()=>{if($('local-only').checked)transcription?.controller.abort();});
    updateAudioKeyStatus();
  }

  function folders(){return [...notes.values()].filter(n=>n.kind==='folder'&&!n.deleted).sort((a,b)=>a.title.localeCompare(b.title,'ja'));}
  function folderPath(id){let f=notes.get(id),parts=[],seen=new Set();while(f?.kind==='folder'&&!seen.has(f.id)){seen.add(f.id);parts.unshift(f.title);f=notes.get(f.parentId);}return parts.join(' / ');}
  function renderMoveOptions(){
    const el=$('move-folder');if(!el)return;const selected=current()?.folderId||'';
    el.replaceChildren(new Option('未分類',''));
    folders().sort((a,b)=>folderPath(a.id).localeCompare(folderPath(b.id),'ja')).forEach(f=>el.add(new Option(folderPath(f.id),f.id)));el.value=selected;
  }
  function renderFolders(){
    $('view-time').classList.toggle('active',listMode==='time');$('view-folder').classList.toggle('active',listMode==='folder');
    const tree=$('folder-tree');tree.hidden=listMode!=='folder';tree.replaceChildren();
    const make=(name,id,depth=0)=>{const row=document.createElement('div');row.className='folder-row';const b=document.createElement('button');b.className='folder-entry'+(selectedFolder===id?' active':'');b.textContent=name;b.style.paddingLeft=(10+Math.min(depth,8)*14)+'px';b.title=id?folderPath(id):'未分類';b.addEventListener('click',()=>{selectedFolder=id;if(listFilters)listFilters.selectFolder(id);else renderList();});row.append(b);if(id){const edit=document.createElement('button');edit.className='folder-edit';edit.textContent='名前・階層';edit.setAttribute('aria-label',folderPath(id)+'の名前・階層を変更');edit.onclick=()=>openFolderEditor(id);row.append(edit);}tree.append(row);};
    make('未分類','');const all=folders(),seen=new Set();const walk=(parent,depth)=>{for(const f of all.filter(f=>(f.parentId||'')===parent)){if(seen.has(f.id))continue;seen.add(f.id);make('▱ '+f.title,f.id,depth);walk(f.id,depth+1);}};walk('',0);for(const f of all)if(!seen.has(f.id)){seen.add(f.id);make('▱ '+f.title,f.id);walk(f.id,1);}
  }
  function validFolderParent(id,parentId){if(!parentId)return true;let parent=notes.get(parentId),seen=new Set();if(!parent||parent.deleted||parent.kind!=='folder')return false;while(parent){if(parent.id===id||seen.has(parent.id))return false;seen.add(parent.id);if(!parent.parentId)return true;parent=notes.get(parent.parentId);if(!parent||parent.deleted||parent.kind!=='folder')return false;}return true;}
  async function commitFolder(id,title,parentId){title=String(title||'').trim();if(!title||title.length>80)throw Error('フォルダ名は1～80文字で入力してください');const old=id?notes.get(id):null;if(id&&(!old||old.deleted||old.kind!=='folder'))throw Error('このフォルダは見つかりません');if(!validFolderParent(id,parentId))throw Error('自分自身や子フォルダの中には移動できません。親フォルダを選び直してください');if(folders().some(f=>f.id!==id&&(f.parentId||'')===parentId&&f.title.normalize('NFKC').toLocaleLowerCase()===title.normalize('NFKC').toLocaleLowerCase()))throw Error('同じ階層に同じ名前のフォルダがあります');const f={...(old||newNote(title)),title,kind:'folder',parentId,folderId:'',updatedAt:now()};await dbWriteMany([f]);notes.set(f.id,f);selectedFolder=f.id;listMode='folder';window.TTStorage.setItem('suminote_list_mode',listMode);if(typeof listFilters!=='undefined'&&listFilters)listFilters.selectFolder(f.id);renderList();renderMoveOptions();startScreen?.refresh();requestSync();return f;}
  function manageFolders(initial){
    const d=document.createElement('dialog');d.className='folder-dialog';
    d.innerHTML='<form><h2>フォルダ管理</h2><label>対象のフォルダ<select></select></label><button type="button" class="primary-small">名前・階層の変更 ／ 削除</button><button type="button" class="secondary-small">＋ フォルダを作成</button><button type="button" class="secondary-small">閉じる</button></form>';
    const select=d.querySelector('select'),[edit,create,close]=d.querySelectorAll('button');
    for(const f of folders().sort((a,b)=>folderPath(a.id).localeCompare(folderPath(b.id),'ja')))select.add(new Option(folderPath(f.id),f.id));
    if(folders().some(f=>f.id===initial))select.value=initial;
    const tree=document.createElement('div');tree.className='folder-tree';
    select.parentElement.before(tree);
    const help=document.createElement('small');help.textContent='⠿ を移動先の親フォルダにドラッグ。最上位にも戻せます。';
    tree.before(help);
    const all=folders();
    let drag=null,target=null;
    function highlight(){for(const row of tree.children)row.classList.toggle('chosen',row.dataset.id===select.value)}
    select.onchange=highlight;
    for(const option of [new Option('最上位',''),...select.options]){
     const id=option.value,f=notes.get(id),row=document.createElement('button');
     row.type='button';row.dataset.id=id;
     row.style.paddingLeft=(6+Math.max(0,TTStart.levelsFor(all,id).length-1)*16)+'px';
     if(f){
      const grip=document.createElement('span');grip.textContent='⠿';row.append(grip);
      grip.onpointerdown=e=>{
       if(e.button||drag)return;
       grip.setPointerCapture(e.pointerId);drag={f,pid:e.pointerId};e.preventDefault();
      };
      row.onclick=()=>{select.value=id;highlight()};
     }
     row.append(f?'└ '+f.title:'最上位');tree.append(row);
    }
    highlight();
    tree.onpointermove=e=>{
     if(drag?.pid!==e.pointerId)return;
     target?.classList.remove('drop');target=null;
     const box=tree.getBoundingClientRect();
     if(e.clientY<box.top+24)tree.scrollTop-=12;
     if(e.clientY>box.bottom-24)tree.scrollTop+=12;
     const row=document.elementFromPoint(e.clientX,e.clientY)?.closest('button[data-id]');
     if(row&&tree.contains(row)&&validFolderParent(drag.f.id,row.dataset.id)){
      target=row;row.classList.add('drop');
     }
    };
    function resetDrag(){target?.classList.remove('drop');target=drag=null}
    tree.onpointercancel=resetDrag;
    tree.onpointerup=async e=>{
     if(drag?.pid!==e.pointerId)return;
     const f=drag.f,parent=target?.dataset.id;resetDrag();
     if(parent===undefined||parent===(f.parentId||''))return;
     if(!confirm('「'+f.title+'」を「'+(folderPath(parent)||'最上位')+'」へ移動しますか？'))return;
     try{
      if(notes.get(f.id)!==f)throw Error('フォルダを開き直してください');
      await commitFolder(f.id,f.title,parent);d.close();manageFolders(f.id);
     }catch(err){help.textContent=err.message}
    };
    edit.disabled=select.disabled=!select.value;
    edit.onclick=()=>{d.close();openFolderEditor(select.value)};
    create.onclick=()=>{d.close();openFolderEditor('','')};
    close.onclick=()=>d.close();d.onclose=()=>d.remove();document.body.append(d);d.showModal();
  }
  async function removeFolder(f,dialog,error){
    if(batchBusy)return;
    batchBusy=true;syncAbort?.abort();
    try{
      finishSheetText(true);await flushChanges();
      if(notes.get(f.id)!==f||!validFolderParent(f.id,f.parentId||''))throw Error('フォルダを開き直してください');
      const changes=TTStart.folderRemoval([...notes.values()],f.id,now());
      const destination=f.parentId?folderPath(f.parentId):'最上位（メモは未分類）';
      if(!confirm('「'+folderPath(f.id)+'」だけを削除しますか？直下のメモと子フォルダ計'+(changes.length-1)+'件は '+destination+' へ移動します。フォルダの変更は他の端末にも同期されます。'))return;
      await dbWriteMany(changes);
      for(const item of changes){Object.assign(notes.get(item.id),item);pendingSyncIds.add(item.id)}
      if(selectedFolder===f.id)selectedFolder=f.parentId||'';
      listFilters?.selectFolder(selectedFolder);renderList();renderMoveOptions();startScreen?.refresh();requestSync(500);dialog.close();toast('フォルダを削除しました');
    }catch(e){error.textContent=e.message}finally{batchBusy=false}
  }
  function openFolderEditor(id='',initialParentId=selectedFolder){
    const f=id?notes.get(id):null;if(id&&(!f||f.deleted||f.kind!=='folder'))return;const dialog=document.createElement('dialog');dialog.className='folder-dialog';const form=document.createElement('form');const heading=document.createElement('h2');heading.textContent=id?'フォルダの名前・階層を変更':'フォルダを作成';const label=document.createElement('label');label.textContent='フォルダ名';const name=document.createElement('input');name.type='text';name.inputMode='text';name.autofocus=true;name.required=true;name.maxLength=80;name.value=f?.title||'';label.append(name);const parentLabel=document.createElement('label');parentLabel.textContent='親フォルダ（保存する階層）';const parent=document.createElement('select');parent.add(new Option('最上位（親フォルダなし）',''));folders().filter(x=>validFolderParent(id,x.id)).sort((a,b)=>folderPath(a.id).localeCompare(folderPath(b.id),'ja')).forEach(x=>parent.add(new Option(folderPath(x.id),x.id)));parent.value=f?f.parentId||'':initialParentId||'';if(!parent.value)parent.value='';if(f&&!f.parentId)parent.value='';parentLabel.append(parent);const hint=document.createElement('p');hint.textContent='親フォルダを選ぶと、その中に配置します。既存のメモ・子フォルダはそのまま引き継ぎます。';const error=document.createElement('p');error.className='feedback';error.setAttribute('role','alert');const actions=document.createElement('div');actions.className='action-row';const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary-small';cancel.textContent='キャンセル';cancel.onclick=()=>dialog.close();const save=document.createElement('button');save.type='submit';save.className='primary-small';save.textContent=id?'変更を保存':'作成';if(f){const del=document.createElement('button');del.type='button';del.className='secondary-small';del.style.color='#ae2934';del.textContent='フォルダを削除';del.onclick=()=>removeFolder(f,dialog,error);actions.append(del)}
    actions.style.flexWrap='wrap';actions.append(cancel,save);form.append(heading,label);const keyboardHelp=window.TTStylus?.keyboardHelp();if(keyboardHelp)form.append(keyboardHelp);form.append(parentLabel,hint,error,actions);dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());form.onsubmit=async e=>{e.preventDefault();if(batchBusy)return;batchBusy=true;syncAbort?.abort();save.disabled=true;cancel.disabled=true;try{await flushChanges();if(f&&notes.get(id)!==f)throw Error('フォルダを開き直してください');await commitFolder(id,name.value,parent.value);dialog.close();toast(id?'フォルダの名前・階層を変更しました':'フォルダを作成しました');}catch(e){error.textContent=e.message;}finally{batchBusy=false;save.disabled=false;cancel.disabled=false;}};dialog.showModal();name.focus({preventScroll:true});name.select();
  }
  function createFolder(){openFolderEditor();}
  function focusView(on){document.body.classList.toggle('focus-view',on);$('fullscreen-btn').textContent=on?'全画面を終了':'全画面';if(on)closeSidebar();requestAnimationFrame(resizeCanvas);}
  function bindFolders(){
    $('view-time').addEventListener('click',()=>{listMode='time';selectedFolder='';window.TTStorage.setItem('suminote_list_mode',listMode);renderList();});
    $('view-folder').addEventListener('click',()=>{listMode='folder';window.TTStorage.setItem('suminote_list_mode',listMode);renderList();});
    $('new-folder').addEventListener('click',createFolder);
    $('move-folder').addEventListener('change',async()=>{if(!current())return;current().folderId=$('move-folder').value;await saveImmediate(current());toast('保存先を変更しました');});
    $('fullscreen-btn').addEventListener('click',async()=>{
      const on=!document.body.classList.contains('focus-view');focusView(on);
      try{if(on&&document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else if(!on&&document.fullscreenElement)await document.exitFullscreen();}
      catch{toast('このブラウザではアプリ内の最大表示を使います');}
    });
    document.addEventListener('fullscreenchange',()=>focusView(!!document.fullscreenElement));
    document.addEventListener('keydown',e=>{if(imeActive(e))return;if(e.key==='Escape'&&!document.fullscreenElement)focusView(false);});
  }

  function paperViewport(){
    const editor=$('editor'),css=getComputedStyle(editor);
    return {width:C.viewportWidth(editor),height:Math.max(40,editor.clientHeight-(parseFloat(css.paddingTop)||0)-(parseFloat(css.paddingBottom)||0)-28)};
  }
  function applyPaperDisplay(n=current()){if(paperDisplay?.enabled)paperDisplay.apply(n,paperViewport());}
  function fitPaper(mode='standard'){
    if(drawing||panStart||pinchControl?.active())return;
    const p=notePage();if(!p)return;finishSheetText();
    const s=canvasSettings(p),g=C.pageGeometry(p),viewport=paperViewport();
    if(mode==='height'&&s.mode==='infinite'){toast('縦全体の表示はページ形式の用紙で選べます');return;}
    const zoom=mode==='standard'&&paperDisplay?.enabled&&s.mode==='page'
      ?paperDisplay.zoom('standard',p,viewport)
      :mode==='height'?clip(viewport.height/(viewport.width*g.h/g.w),.25,4):1;
    p.canvas={...s,x:0,y:0};setMemoZoom(zoom,mode);
    requestAnimationFrame(()=>{$('paper').scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});});
  }
  function refreshPaperScale(page,zoomOnly=false){
    applyPaperDisplay();
    const reuse=zoomOnly&&displayedSheet?.page===page&&(page.canvas?.mode==='page'||page.canvas?.continuous);
    pageFlow?.resizeAll(reuse);
    applyCanvas(false,false,reuse?displayedSheet.g:null);
    if(reuse||!resizeCanvas()){
      if(page.canvas?.mode==='infinite'&&!page.canvas.continuous)renderPage();
      else{
        window.TTBody?.renderView(page,displayedSheet.g,$('search').value);
        positionPaperLayers(page);
      }
    }
  }
  function setMemoZoom(zoom,mode='manual',afterPinch=false){
    const n=current(),page=notePage();
    if(!n||!page||drawing||panStart)return;
    zoom=clip(zoom,.25,4);
    paperDisplay?.remember(n,paperViewport(),zoom,mode);
    for(const p of n.pages)p.canvas={...canvasSettings(p),zoom};
    refreshPaperScale(page,true);
    if(afterPinch)requestAnimationFrame(()=>{if(current()===n&&!drawing&&!pinchControl?.active())saveView()});else saveView();
  }
  let viewportFrame=0;
  function resizeForViewport(){
    if(viewportFrame)return;
    viewportFrame=requestAnimationFrame(()=>{
      viewportFrame=0;
      const page=notePage();
      if(page&&!startScreen?.active()&&!drawing&&!panStart&&!pinchControl?.active()&&!contentClipboard?.busy())refreshPaperScale(page);
    });
  }
  function applyTextDirection(){$('note-text').classList.toggle('vertical-writing',canvasSettings(notePage()).writing==='vertical');}
  function applyCanvas(resize=true,layoutText=true,knownGeometry=null){
    const p=notePage();if(!p)return;if(layoutText)C.layoutBody(p);const s=canvasSettings(p),g=knownGeometry||C.pageGeometry(p),paper=$('paper');
    displayedSheet={page:p,g};paper.style.aspectRatio=g.w+' / '+g.h;pageFlow?.resizeActive(g);paper.style.maxWidth='none';paper.style.width=(s.mode==='page'||s.continuous)?Math.max(40,C.viewportWidth($('editor'))*s.zoom)+'px':'100%';
    const pitch=s.pitch/210*1000*g.zoom;
    const horizontal='linear-gradient(#e3e8ec 1px, transparent 1px)',vertical='linear-gradient(90deg,#e3e8ec 1px, transparent 1px)';
    paper.style.backgroundImage='none';let ruling=paper.querySelector('.paper-ruling');if(!ruling){ruling=document.createElement('div');ruling.className='paper-ruling';ruling.setAttribute('aria-hidden','true');paper.prepend(ruling);}
    const gridScale=paper.clientWidth/g.w,area=s.mode==='page'?C.writingArea(p):null;ruling.style.height=s.mode==='page'?(area.bottom/g.h*100)+'%':'100%';
    ruling.style.backgroundImage=s.lines==='none'?'none':s.lines==='grid'?horizontal+','+vertical:s.lines==='vertical'?vertical:horizontal;
    ruling.style.backgroundSize=(pitch*gridScale)+'px '+(pitch*gridScale)+'px';
    ruling.style.backgroundPosition=(-g.x*g.zoom*gridScale)+'px '+(-g.y*g.zoom*gridScale)+'px';
    const base=C.geometry(s),sheets=s.mode==='page'?Math.max(1,Math.round(g.h/base.h)):1;
    const paperW=s.paperWidthMm||(s.orientation==='landscape'?297:210),paperH=s.paperHeightMm||(s.aspect?paperW/s.aspect:s.orientation==='landscape'?210:297),dimensions=[paperW,paperH].sort((a,b)=>a-b),paperName=Math.abs(dimensions[0]-148)<1&&Math.abs(dimensions[1]-210)<1?'A5':Math.abs(dimensions[0]-105)<.1&&Math.abs(dimensions[1]-148.5)<.1?'A6相当':Math.abs(dimensions[0]-210)<1&&Math.abs(dimensions[1]-297)<1?'A4':Math.abs(dimensions[0]-297)<1&&Math.abs(dimensions[1]-420)<1?'A3':'';
    paper.classList.toggle('continued-paper',sheets>1);paper.style.setProperty('--sheet-height',(base.h/g.h*100)+'%');
    $('canvas-paper-size').textContent=s.mode==='infinite'
      ? (s.infiniteAxis==='vertical'?'縦長無限':s.infiniteAxis==='horizontal'?'横長無限':'無限キャンバス')
      : (paperName||(Math.round(paperW*10)/10+'×'+Math.round(paperH*10)/10+'mm'))+(paperW<paperH?'縦':'横');
    $('canvas-zoom-label').textContent=Math.round(s.zoom*100)+'%';

    $('canvas-navigation').hidden=s.mode!=='infinite'||s.continuous;$('canvas-pan').hidden=s.mode!=='infinite'||s.continuous;if(s.mode!=='infinite'||s.continuous){panMode=false;clearPaperPan();}
    $('canvas-pan').setAttribute('aria-pressed',String(panMode));$('canvas-pan').textContent=panMode?'筆記に戻る':'移動モード';paper.classList.toggle('canvas-pan',panMode);applyTextDirection();if(resize)resizeCanvas();
    noteReference?.syncEditorHeader();
  }
  let preparedPDFs=[],preparedTitle='',pdfBusy=false;
  function setPreparedPDFs(files,title,destination){
    preparedPDFs=files;preparedTitle=title;
    const canShare=!!(navigator.share&&navigator.canShare?.({files}));
    const multiple=files.length>1,saveLabel=multiple?'ZIPで保存':'PDFを保存';
    const share=$('share-pdf'),download=$('download-pdf');
    share.hidden=!canShare;share.textContent=multiple?'PDFをまとめて共有':'PDFを共有';
    download.disabled=false;download.textContent=saveLabel;$('compose-mail').hidden=multiple;
    const recipient=destination||'受け取り先のアプリ';
    $('pdf-description').textContent=(multiple?files.length+'件のPDFを用意しました。':'')+(canShare?
      '「'+share.textContent+'」から'+(destination||'共有メニューに表示されるアプリ')+'へ渡せます。':
      '「'+saveLabel+'」で端末に保存し、'+(multiple?'ZIPを展開してから':'')+recipient+'で開いてください。');
  }
  async function preparePDF(selected=[current()],separate=false){
    if(pdfBusy||!selected.length||selected.some(note=>!note))return;
    finishSheetText(true);
    const batch=selected.map(deepCopy),dialog=$('pdf-dialog'),description=$('pdf-description');
    const share=$('share-pdf'),download=$('download-pdf'),mail=$('compose-mail');
    const progress=message=>{description.textContent=message;$('pdf-status').textContent=message;};
    pdfBusy=true;preparedPDFs=[];
    $('note-actions').open=false;$('save-pdf').disabled=true;
    share.hidden=mail.hidden=true;download.disabled=true;
    clearTimeout(ocrIdleTimer);syncAbort?.abort();
    try{
      progress('PDFを作成中…');dialog.showModal();
      const title=batch.length===1?safeTitle(batch[0]):'TT_Notes 一括書き出し';
      const files=[];
      if(separate&&batch.length>1){
        let bytes=0;
        for(const [i,note] of batch.entries()){
          if(!dialog.open)return;
          const blob=await C.pdf(note,drawStroke,message=>progress((i+1)+' / '+batch.length+' · '+message));
          bytes+=blob.size;
          if(bytes>64*1024*1024)throw Error('一括書き出しは合計64MBまでです。選ぶメモを減らしてください');
          files.push(new File([blob],String(i+1).padStart(2,'0')+' '+escapeName(safeTitle(note))+'.pdf',{type:'application/pdf'}));
        }
      }else{
        const blob=await C.pdf(batch,drawStroke,progress);
        files.push(new File([blob],escapeName(title)+'.pdf',{type:'application/pdf'}));
      }
      if(!dialog.open)return;
      setPreparedPDFs(files,title);
      $('pdf-status').textContent='PDFを作成しました';
    }catch(e){progress('PDFを作成できませんでした：'+e.message);}
    finally{pdfBusy=false;$('save-pdf').disabled=false;}
  }
  async function downloadPreparedPDFs(){
    const files=preparedPDFs,title=preparedTitle,download=$('download-pdf');
    if(!files.length)return;
    if(files.length===1){saveFile(files[0],files[0].name);return;}
    download.disabled=true;
    try{
      const entries=Object.fromEntries(await Promise.all(files.map(async file=>[file.name,new Uint8Array(await file.arrayBuffer())])));
      if(preparedPDFs===files)saveFile(new Blob([fflate.zipSync(entries,{level:0})],{type:'application/zip'}),escapeName(title)+'.zip');
    }catch(e){$('pdf-description').textContent='ZIPを保存できませんでした：'+e.message;}
    finally{if(preparedPDFs===files)download.disabled=false;}
  }
  function bindCanvas(){
    const preset=document.createElement('select');preset.id='paper-preset';for(const [value,text] of [['a6p','A6相当 縦（105×148.5mm）'],['a6l','A6相当 横（148.5×105mm）'],['a5p','A5縦（148×210mm）'],['a5l','A5横（210×148mm）'],['a4p','A4縦'],['a4l','A4横'],['a3p','A3縦'],['a3l','A3横'],['vertical','縦長無限'],['horizontal','横長無限'],['infinite','無限キャンバス'],['custom','現在の資料サイズ']]){const o=document.createElement('option');o.value=value;o.textContent=text;preset.append(o);}const label=document.createElement('label');label.className='field-label';label.textContent='用紙';label.append(preset);$('canvas-mode').parentElement.before(label);$('canvas-mode').parentElement.hidden=true;$('canvas-orientation').parentElement.hidden=true;

    $('canvas-options').addEventListener('click',()=>{finishSheetText();const s=canvasSettings(notePage());for(const key of ['mode','orientation','writing','lines','pitch']){const input=$('canvas-'+key);input.value=String(s[key]);if(key==='pitch'&&!input.value)input.value=[...input.options].reduce((best,option)=>Math.abs(Number(option.value)-s.pitch)<Math.abs(Number(best.value)-s.pitch)?option:best).value;}preset.value=s.mode==='infinite'?(s.infiniteAxis||'infinite'):[105,148.5].includes(s.paperWidthMm)?'a6'+(s.orientation==='landscape'?'l':'p'):Math.min(s.paperWidthMm,s.paperHeightMm)===148&&Math.max(s.paperWidthMm,s.paperHeightMm)===210?'a5'+(s.orientation==='landscape'?'l':'p'):s.aspect&&!([210,297,420].includes(s.paperWidthMm))?'custom':(Math.max(s.paperWidthMm||210,s.paperHeightMm||297)>300?'a3':'a4')+(s.orientation==='landscape'?'l':'p');$('canvas-dialog').querySelector('.dialog-head h2').textContent='用紙の設定（'+(current().pageIndex+1)+'ページ目）';const body=$('canvas-dialog').querySelector('.dialog-body');body.append($('apply-canvas'));for(const paragraph of body.querySelectorAll('p'))if(paragraph.textContent.startsWith('現在のページに適用'))paragraph.textContent='選んだ範囲の用紙を変更します。新しいページにも設定を引き継ぎます。';if($('paper-change-feedback'))$('paper-change-feedback').textContent='';$('canvas-dialog').showModal();});
    $('close-canvas').addEventListener('click',()=>$('canvas-dialog').close());
    const scope=document.createElement('select');scope.id='paper-change-scope';scope.setAttribute('aria-label','用紙変更の適用範囲');for(const [value,text] of [['all','メモ全体'],['page','このページのみ']]){const option=document.createElement('option');option.value=value;option.textContent=text;scope.append(option);}const scopeLabel=document.createElement('label');scopeLabel.className='field-label';scopeLabel.textContent='適用範囲';scopeLabel.append(scope);const paperHelp=document.createElement('p');const describePaper=()=>{paperHelp.textContent=preset.value==='vertical'&&scope.value==='all'?'全ページを縦につないで1枚にします。用紙変更後は「戻す」で元に戻せます。':'このページのみを選ぶと他のページは残ります。'};preset.addEventListener('change',describePaper);scope.addEventListener('change',describePaper);$('canvas-options').addEventListener('click',()=>{scope.value='all';describePaper()});const paperFeedback=document.createElement('p');paperFeedback.id='paper-change-feedback';paperFeedback.setAttribute('role','status');$('canvas-dialog').querySelector('.dialog-body').append(scopeLabel,paperHelp,paperFeedback);
    $('apply-canvas').addEventListener('click',async()=>{
      const note=current(),page=notePage();if(!note||!page)return;const fields={};for(const key of ['mode','orientation','writing','lines','pitch'])fields[key]=$('canvas-'+key).value;fields.pitch=Number(fields.pitch);if($('default-text-size'))fields.textDefaults={size:Number($('default-text-size').value)||26,fontFamily:$('default-text-font').value,color:$('default-text-color').value};
      const settings=window.TTPaper.preset(preset.value,canvasSettings(page),fields);
      let result;
      try{result=window.TTPaper.convert(note,note.pageIndex,settings,$('ink-canvas').getContext('2d'),uid,{scope:scope.value})}
      catch{paperFeedback.textContent='用紙を変更できませんでした。元のメモを保持しています。';return}if(result.error){paperFeedback.textContent=result.error;return;}
      const apply=$('apply-canvas');apply.disabled=true;paperFeedback.textContent='用紙を変更しています…';try{await commitPageDraft(note,result.note);$('canvas-dialog').close();pageFlow?.reveal();if(note.pages.length>1&&result.note.pages.length===1&&settings.continuous)toast('縦長無限の1枚にまとめました');}catch(error){paperFeedback.textContent=error.message;}finally{apply.disabled=false;}
    });
    $('canvas-pan').addEventListener('click',()=>{clearPaperPan();panMode=!panMode;applyCanvas(false);});
    for(const [id,factor] of [['canvas-zoom-in',1.25],['canvas-zoom-out',.8]])$(id).addEventListener('click',()=>{if(drawing||panStart||pinchControl?.active())return;const p=notePage();if(!p)return;const s=canvasSettings(p),g=C.geometry(s),zoom=clip(s.zoom*factor,.25,4);if(zoom===s.zoom)return;p.canvas={...s,zoom,x:s.x+g.w/s.zoom/2-g.w/zoom/2,y:s.y+g.h/s.zoom/2-g.h/zoom/2};setMemoZoom(zoom);});
    $('canvas-home').addEventListener('click',()=>fitPaper('standard'));
    $('save-pdf').addEventListener('click',()=>preparePDF());
    $('close-pdf').addEventListener('click',()=>$('pdf-dialog').close());
    $('pdf-dialog').addEventListener('close',()=>{preparedPDFs=[];});
    $('download-pdf').addEventListener('click',downloadPreparedPDFs);
    $('compose-mail').addEventListener('click',()=>{location.href='mailto:?subject='+encodeURIComponent(preparedTitle)+'&body='+encodeURIComponent('ノートのPDFを添付します。\n※保存したPDFを添付してください。');});
    $('share-pdf').addEventListener('click',async()=>{
      if(!preparedPDFs.length)return;
      try{await navigator.share({files:preparedPDFs,title:preparedTitle});}
      catch(e){if(e.name!=='AbortError')$('pdf-description').textContent='共有できませんでした。「'+$('download-pdf').textContent+'」から端末に保存できます。';}
    });
  }

  const bodySelections=new Map();
  function clearIdleTextToolbar(){
    const bar=$('body-idle-controls'),home=$('body-format-menus');if(!bar)return;
    if(home)for(const node of bar.querySelectorAll('.bullet-menu,.line-edit-menu,#body-input-done,.text-selection-button,.text-link-button'))home.append(node);bar.remove();
  }
  function ensureBodyEditing(){
    if(sheetEditing?.id===C.bodyId)return;
    const n=current(),p=notePage();if(!n||!p)return;
    contentClipboard?.close();if(editingMode!=='ink')setTab('ink',false);
    const selection=bodySelections.get(n.id+':'+p.id)||{start:0,end:0};openSheetText([40,0],true,undefined,{selection});
  }
  function syncIdleTextToolbar(){
    if(!globalThis.TTBody?.idleToolbar||!$('body-format-menus'))return;
    const show=!!current()&&!window.TTTextSelection?.active()&&!sheetEditing&&!todoInput&&['body','text'].includes(tool)&&['ink','mixed'].includes(editingMode);
    if(!show){clearIdleTextToolbar();return;}
    let bar=$('body-idle-controls');if(!bar){const t=C.bodyText(notePage())||{size:26,color:inkColor,...(canvasSettings(notePage()).textDefaults||{})};bar=window.TTBody.idleToolbar({t,activate:(key,value)=>{ensureBodyEditing();window.TTBody.format(key,value);}});document.querySelector('.ink-toolbar').after(bar);}
    const home=$('body-format-menus');for(const node of [...home.children])bar.append(node);
    const line=document.querySelector('.line-edit-menu');if(line&&line.parentElement!==bar)bar.append(line);
  }
  let sheetEditing=null;
  const sheetHistoryFields=['texts','pitch'];
  function beforeSheetTextChange(group='',snapshot){
    const edit=sheetEditing;
    if(!edit?.history)return;
    const time=now();
    if(!edit.history.length||!group||group!==edit.historyGroup||time-edit.historyTime>900){
      const before=edit.history.length?(snapshot||pageSnapshot(sheetHistoryFields,edit.page)):edit.historyBase;
      edit.history.push(before);
      if(edit.history.length>40)edit.history.shift();
    }
    edit.historyGroup=group;
    edit.historyTime=time;
    updateUndoUI();
  }
  function finishSheetText(quiet=false,cancelled=false){
    resetTextGesture();
    const edit=sheetEditing;
    if(!edit)return;
    const caret=window.TTBody?.checkpoint();if(caret&&edit.id===C.bodyId)bodySelections.set((edit.note||current()).id+':'+edit.page.id,caret.selection);
    window.TTBody?.close();
    const {page,id}=edit,n=edit.note||current();
    const box=$('sheet-text-editor'),area=box?.querySelector('textarea');
    const text=page.texts?.find(t=>t.id===id);
    if(area&&text&&text.text!==area.value){
      beforeSheetTextChange();
      text.text=area.value;
      scheduleSave(n);
    }
    sheetEditing=null;
    box?.remove();
    $('sheet-text-controls')?.remove();
    if(globalThis.TTBody?.idleToolbar)syncIdleTextToolbar();globalThis.TTWideToolbar?.refresh();
    $('paper').classList.remove('body-input');
    if(text&&(id===C.bodyId?!text.text:!text.text.trim())&&!text.flowId){
      page.texts=page.texts.filter(t=>t.id!==id);
      if(edit.history?.length)scheduleSave(n);
    }
    if(!cancelled&&edit.history?.length){
      // An input group that returns to its starting contents needs no undo step.
      const after=JSON.stringify(pageSnapshot(sheetHistoryFields,page));
      while(edit.history.length&&JSON.stringify(edit.history.at(-1))===after)edit.history.pop();
      addUndoEntries(edit.key,edit.history);
    }
    updateUndoUI();
    // A quiet transition still replaces the editable DOM with the read-only body.
    // Otherwise selecting text in an already continuous view leaves both hidden.
    window.TTBody?.renderView?.(notePage(),geometry(),$('search').value);
    if(!quiet){renderPage();updateWordCount();flushChanges();requestSync(1000);}
  }
  let bodyPaginationFrame=0,bodyBreakRequest=null;
  function queueBodyPagination(kind){
    if(kind)bodyBreakRequest={kind,pageId:sheetEditing?.page.id,offset:window.TTBody?.checkpoint()?.selection.start};
    if(bodyPaginationFrame)return;bodyPaginationFrame=requestAnimationFrame(()=>{
      bodyPaginationFrame=0;const edit=sheetEditing,input=window.TTBody?.checkpoint();
      if(!input||!edit||edit.id!==C.bodyId||edit.page!==notePage()||canvasSettings(edit.page).mode!=='page')return;
      const n=current(),p=edit.page,index=n.pages.indexOf(p),request=bodyBreakRequest?.pageId===p.id?bodyBreakRequest:null,kind=request?.kind;bodyBreakRequest=null;
      const plan=window.TTBodyFlow.plan(n,index,$('ink-canvas').getContext('2d'),uid,{kind,breakOffset:request?.offset,offset:input.selection.start});
      if(!plan){if(kind==='join')toast('このページの前に解除できる改ページがありません');return;}
      if(plan.error){if(!edit.pageLimitWarned){toast(plan.error);edit.pageLimitWarned=true;}return;}
      const before={pages:deepCopy(n.pages),pageIndex:index},snapshot=kind==='join'?null:edit.history?.at(-1)||edit.historyBase;
      if(snapshot){before.pages[index].texts=deepCopy(snapshot.texts);if(snapshot.pitch!==undefined)before.pages[index].canvas={...canvasSettings(p),pitch:snapshot.pitch};}
      const earlier=kind==='join'?edit.history:edit.history?.slice(0,-1);if(earlier?.length)addUndoEntries(edit.key,earlier);
      finishSheetText(true,true);n.pages=plan.pages;n.pageIndex=plan.pageIndex;
      const action={before,after:{pages:deepCopy(n.pages),pageIndex:n.pageIndex}};
      addUndoEntries(historyKey(),[{bodyFlow:action}]);scheduleSave(n);pageFlow?.render(true);updatePageUI();renderPage();
      openSheetText([40,0],true,undefined,{selection:{start:plan.offset,end:plan.offset},viewport:input.viewport?{...input.viewport,anchor:true}:null});refreshPaperScale(notePage());
    });
  }
  function commitInlineTextDraft(original,draft){
    if(current()!==original)throw Error('メモが変わりました。選び直してください');lastInkAt=now();syncAbort?.abort();finishSheetText(true);const before=pageState(original);original.pages=draft.pages;original.pageIndex=draft.pageIndex;const after=pageState(original);addUndoEntries(historyKey(),[{bodyFlow:{before,after}}]);scheduleSave(original);pageFlow?.render(true);updatePageUI();renderPage();
  }
  function resumeBodyAt(point,viewport){
    const note=current(),index=note.pages.findIndex(p=>p.id===point.pageId);if(index<0)return;finishSheetText(true);note.pageIndex=index;pageFlow?.render();updatePageUI(true);applyCanvas();renderPage();openSheetText([40,0],true,undefined,{selection:{start:point.offset,end:point.offset},viewport:viewport?{...viewport,anchor:false}:null});
  }
  function bodyBoundary(key,selection,shift){
    if(selection.start!==selection.end&&!shift||!['Backspace','Delete','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key))return false;
    const note=current(),page=notePage(),point={pageId:page.id,offset:selection.focus??selection.end},T=window.TTTextSelection,ctx=$('ink-canvas').getContext('2d');if(!T)return false;
    if(key==='Backspace'||key==='Delete'){
      const range=T.boundaryDelete(note,point,key);if(!range)return false;const view=window.TTBody.checkpoint()?.viewport,draft=T.change(note,range.start,range.end,{insert:{text:'',runs:[]}},ctx,uid),caret=T.afterInsert(note,draft,range.start,0);commitInlineTextDraft(note,draft);resumeBodyAt(caret,view);return true;
    }
    const next=T.step(note,point,key,ctx);if(!next||next.pageId===page.id)return false;
    if(shift)openTextSelection({selection:{start:{pageId:page.id,offset:selection.anchor??selection.start},end:next}});else resumeBodyAt(next,window.TTBody.checkpoint()?.viewport);return true;
  }
  async function removePageBreakAt(index){
    const note=current();if(!note||index<1)return;if(sheetEditing?.id===C.bodyId&&!window.TTBody?.checkpoint()){await window.TTBody?.ready();if(current()!==note)return;}finishSheetText(true);const plan=window.TTBodyFlow.plan(note,index,$('ink-canvas').getContext('2d'),uid,{kind:'join',offset:0});if(!plan||plan.error){if(plan?.error)toast(plan.error);return;}const draft={...note,pages:plan.pages,pageIndex:plan.pageIndex};commitInlineTextDraft(note,draft);resumeBodyAt({pageId:note.pages[plan.pageIndex].id,offset:plan.offset});
  }
  function removeBodyPageBreak(){
    if(todoInput){toast('改ページの解除は文字入力で操作してください');return;}
    if(!sheetEditing||sheetEditing.id!==C.bodyId)openSheetText([40,0],true);
    queueBodyPagination('join');
  }
  function positionSheetEditor(){if(!sheetEditing)return;const t=sheetEditing.page.texts.find(t=>t.id===sheetEditing.id),box=$('sheet-text-editor');if(!t||!box)return;if(t.id===C.bodyId&&box.querySelector('.body-rich')){window.TTBody.position();return;}const g=geometry(),scale=$('ink-canvas').getBoundingClientRect().width/g.w*g.zoom;box.style.left=(t.x-g.x)*scale+'px';box.style.top=(t.y-g.y)*scale+'px';box.style.width=t.width+'px';box.style.transform='scale('+scale+')'+(t.rotation?' rotate('+t.rotation+'rad)':'')+(t.scale?' scale('+t.scale+')':'');const area=box.querySelector('textarea');area.style.fontSize=t.size+'px';area.style.fontFamily=t.fontFamily||'sans-serif';area.style.writingMode=t.writingMode||'horizontal-tb';area.style.textOrientation='upright';area.style.color=t.color;area.style.fontWeight=t.bold?'700':'400';area.style.fontStyle=t.italic?'italic':'normal';area.style.textDecoration=t.underline?'underline':'none';area.style.lineHeight=C.lineHeight(t)+'px';if(t.id===C.bodyId){area.style.height=Math.max(C.lineHeight(t),g.y+g.h/g.zoom-t.y)+'px';const ctx=$('ink-canvas').getContext('2d'),line=C.textLines(ctx,{...t,text:area.value.slice(0,area.selectionStart)}).length-1;box.style.setProperty('--body-line-top',line*C.lineHeight(t)+'px');box.style.setProperty('--body-line-height',C.lineHeight(t)+'px');}else{area.style.height=t.writingMode==='vertical-rl'?(t.height||240)+'px':'0px';if(t.writingMode!=='vertical-rl')area.style.height=Math.max(C.lineHeight(t),t.height||0,area.scrollHeight)+'px';if(t.callout)positionCalloutOutline(box,t.width,parseFloat(area.style.height));}}
  function placeBodyCaret(point,onlyBlank=false){if($('sheet-text-editor')?.querySelector('.body-rich')){taskLists?.selectPoint(point);return window.TTBody?.place(point);}const page=notePage(),t=C.bodyText(page),area=$('sheet-text-editor')?.querySelector('textarea');if(!t||!area)return;const result=C.bodyCaret($('ink-canvas').getContext('2d'),{...t,text:area.value},point);if(onlyBlank&&result.text===area.value)return;area.value=result.text;area.focus({preventScroll:true});area.setSelectionRange(result.offset,result.offset);if(t.text!==result.text){beforeSheetTextChange();t.text=result.text;scheduleSave(current());applyCanvas();}positionSheetEditor();}
  function positionCalloutOutline(box,width,height){
    const svg=box.querySelector('.callout-outline'),padding=C.calloutPadding;
    const w=width+2*padding,h=height+2*padding;
    svg.setAttribute('viewBox','0 0 '+w+' '+(h+C.calloutTail));
    Object.assign(svg.style,{left:-padding+'px',top:-padding+'px',width:w+'px',height:(h+C.calloutTail)+'px'});
    svg.firstElementChild.setAttribute('points',C.calloutOutline(w,h).map(point=>point.join(',')).join(' '));
  }
  function openSheetText(point,body=false,objectId,options={}){
    if(body&&!/-axis-[hv]/.test(calPage()?.bg.asset.name||'')&&/^W[456789]$/.test(calPage()?.type)&&!C.bodyText(notePage())?.text){
      const pos=calendarPoint(point);if(pos&&point[1]!==0)dailyMemo(pos)
      return
    }
    if(body&&!bodyBuildState().ready){toast('アプリの更新が途中です。「設定・同期」の「アプリを更新」を押してから入力してください。');return;}
    finishSheetText();clearIdleTextToolbar();const page=notePage();if(!page)return;syncAbort?.abort();page.texts||=[];
    const ctx=$('ink-canvas').getContext('2d');
    let t=body?C.bodyText(page):textBoxBounds?null:objectId?page.texts.find(t=>t.id===objectId):
      [...page.texts].reverse().find(t=>t.id!==C.bodyId&&C.textBoxHit(t,point,ctx));
    if(objectId&&!t)return;
    const originalText=t?structuredClone(t):null;
    const historyBase=pageSnapshot(sheetHistoryFields,page);
    if(!t){const g=geometry();t={id:body?C.bodyId:uid(),text:'',x:point[0],y:point[1],width:Math.max(100,Math.min(460,g.x+g.w/g.zoom-point[0]-20)),size:26,color:inkColor,...(canvasSettings(page).textDefaults||{}),writingMode:!body&&textBoxMode==='vertical-rl'?'vertical-rl':'horizontal-tb',...(!body&&textBoxBounds?textBoxBounds:{})};if(body&&canvasSettings(page).textDefaults)t.bodyFontSize=t.size;page.texts.push(t);textBoxBounds=null;}
    if(body){C.layoutBody(page);applyCanvas();}
    const n=current();
    sheetEditing={page,id:t.id,note:n,key:historyKey(),historyBase,history:[]};
    if(body&&window.TTBody){window.TTBody.open({t,notice:toast,selection:options.selection,viewport:options.viewport,selectAll:()=>{const pages=n.pages.filter(p=>C.bodyText(p));if(pages.length<2)return false;openTextSelection({selection:{start:{pageId:pages[0].id,offset:0},end:{pageId:pages.at(-1).id,offset:C.bodyText(pages.at(-1)).text.length}}});return true;},boundary:bodyBoundary,crossSelection:drag=>{if(n.pages.length<2)return false;const point={pageId:page.id,offset:drag.offset};openTextSelection({selection:{start:point,end:point},drag});return true;},pageBreak:()=>queueBodyPagination('hard'),before:beforeSheetTextChange,history:handleHistoryCommand,pageSize:size=>C.setPageTextSize(page,size),resizeLines:height=>{page.canvas={...canvasSettings(page),pitch:Math.max(3,Math.min(30,height*210/1000))};},pitch:()=>canvasSettings(page).pitch/210*1000,writingBottom:()=>C.writingArea(page).bottom,geometry:()=>({g:geometry(),scale:$('ink-canvas').getBoundingClientRect().width/geometry().w*geometry().zoom}),save:()=>{scheduleSave(n);queueBodyPagination();},layout:()=>{C.layoutBody(page);applyCanvas();positionSheetEditor();},done:()=>{finishSheetText();if(!['pen','pencil','marker'].includes(tool))setTool('body');}});renderPage();globalThis.TTWideToolbar?.refresh();queueBodyPagination();return;}
    const box=document.createElement('div');box.id='sheet-text-editor';box.classList.toggle('body-editor',body);box.dataset.textId=t.id;box.classList.toggle('vertical-textbox',t.writingMode==='vertical-rl');
    if(t.callout){
      const svgNS='http://www.w3.org/2000/svg',svg=document.createElementNS(svgNS,'svg');
      svg.setAttribute('class','callout-outline');svg.setAttribute('aria-hidden','true');
      svg.append(document.createElementNS(svgNS,'polygon'));box.classList.add('callout-textbox');box.append(svg);
    }
    $('paper').classList.toggle('body-input',body);const bar=document.createElement('div');bar.className='sheet-text-actions';bar.id='sheet-text-controls';const button=(text,action)=>{const b=document.createElement('button');b.textContent=text;b.type='button';b.onclick=action;bar.append(b);return b;};
    const move=button('↕ 移動',()=>{if(move.dataset.dragged==='true'){move.dataset.dragged='false';return;}if(!sheetEditing)return;sheetEditing.moveMode=!sheetEditing.moveMode;box.classList.toggle('moving',sheetEditing.moveMode);move.setAttribute('aria-pressed',String(sheetEditing.moveMode));toast(sheetEditing.moveMode?'移動先をクリック／タップしてください。文字の上の「↕」をドラッグしても移動できます。':'移動モードを終了しました');});move.id='sheet-text-move';move.hidden=body;move.title='クリックして移動先を指定、またはドラッグ';move.setAttribute('aria-pressed','false');
    const handle=document.createElement('button');handle.type='button';handle.className='free-text-move-handle';handle.textContent='↕ ドラッグして移動';handle.setAttribute('aria-label','自由文字をドラッグして移動');handle.hidden=body;box.append(handle);
    for(const target of [move,handle]){let drag;target.style.touchAction='none';target.onpointerdown=e=>{if(e.button!==0&&e.pointerType==='mouse')return;e.preventDefault();e.stopPropagation();drag={id:e.pointerId,x:e.clientX,y:e.clientY,tx:t.x,ty:t.y,moved:false,history:pageSnapshot(sheetHistoryFields,page)};target.setPointerCapture(e.pointerId);};target.onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;e.preventDefault();const g=geometry(),scale=$('ink-canvas').getBoundingClientRect().width/g.w*g.zoom;if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>3)drag.moved=true;t.x=drag.tx+(e.clientX-drag.x)/scale;t.y=drag.ty+(e.clientY-drag.y)/scale;positionSheetEditor();};const finish=e=>{if(!drag||drag.id!==e.pointerId)return;if(e.type==='pointercancel'){t.x=drag.tx;t.y=drag.ty;}else if(t.x!==drag.tx||t.y!==drag.ty)beforeSheetTextChange('',drag.history);if(target===move)move.dataset.dragged=String(drag.moved);const moved=drag.moved;drag=null;if(moved&&sheetEditing){sheetEditing.moveMode=false;box.classList.remove('moving');move.setAttribute('aria-pressed','false');}scheduleSave(current());renderPage();};target.onpointerup=target.onpointercancel=target.onlostpointercapture=finish;}
    const formatChanged=()=>{if(body){C.layoutBody(page);applyCanvas();}scheduleSave(current());positionSheetEditor();};
    const font=document.createElement('select');font.setAttribute('aria-label',body?'本文全体の文字サイズ':'文字サイズ');for(const size of body?[0,18,22,26,32,36,48,60,72]:[18,26,36,48]){const o=document.createElement('option');o.value=size;o.textContent=size?size+'px':'罫線に合わせる';o.selected=body?(t.bodyFontSize||0)===size:t.size===size;font.append(o);}font.onchange=()=>{const key=body?'bodyFontSize':'size',next=Number(font.value);if(t[key]===next)return;beforeSheetTextChange();t[key]=next;formatChanged();};bar.append(font);
    if(body){const color=document.createElement('input');color.type='color';color.value=t.color;color.title='本文全体の文字色';color.setAttribute('aria-label','本文全体の文字色');color.oninput=()=>{if(t.color===color.value)return;beforeSheetTextChange();t.color=color.value;formatChanged();};bar.append(color);for(const [key,label,title] of [['bold','B','太字'],['italic','I','斜体'],['underline','U','下線']]){const b=button(label,()=>{beforeSheetTextChange();t[key]=!t[key];b.setAttribute('aria-pressed',String(t[key]));formatChanged();});b.title='本文全体：'+title;b.setAttribute('aria-label','本文全体：'+title);b.setAttribute('aria-pressed',String(!!t[key]));b.onpointerdown=e=>e.preventDefault();b.className='text-format '+key;}const hint=document.createElement('span');hint.className='body-edit-status';hint.textContent='本文全体の書式 · 自動保存';bar.append(hint);}

    if(!body){bar.append(window.TTColors.create({value:t.color,label:'文字',onChange:color=>{if(t.color!==color){beforeSheetTextChange();t.color=color;formatChanged();}area.focus({preventScroll:true});}}));}
    const remove=button('削除',()=>{if(t.text&&!confirm('この文字を削除しますか？'))return;if(t.text.trim())beforeSheetTextChange();page.texts=page.texts.filter(x=>x.id!==t.id);finishSheetText();setTool('body');scheduleSave(current());});remove.className='sheet-text-delete';const confirmText=()=>{area.blur();finishSheetText();setTool('body');};const confirmButton=button(body?'完了':'入力確定',confirmText);confirmButton.className='free-text-confirm-toolbar';let cancelText=null;if(!body){cancelText=()=>{area.oninput=null;area.blur();const index=page.texts.findIndex(x=>x.id===t.id);if(originalText){if(index>=0)page.texts[index]=structuredClone(originalText);area.value=originalText.text;}else{page.texts=page.texts.filter(x=>x.id!==t.id);area.value='';}scheduleSave(current());finishSheetText(false,true);setTool('body');};const cancelButton=button('キャンセル',cancelText);cancelButton.className='free-text-cancel-toolbar';bar.insertBefore(cancelButton,confirmButton);const actions=document.createElement('div');actions.className='free-text-actions';const cancel=document.createElement('button');cancel.type='button';cancel.className='free-text-cancel';cancel.textContent='キャンセル';cancel.onclick=cancelText;const nearby=document.createElement('button');nearby.type='button';nearby.className='free-text-confirm';nearby.textContent='✓ 入力確定';nearby.setAttribute('aria-label','自由文字の入力を確定');nearby.onclick=confirmText;actions.append(cancel,nearby);box.append(actions);}
    const area=document.createElement('textarea');area.lang='ja';area.inputMode='text';area.autocapitalize='off';let textComposing=false;area.addEventListener('compositionstart',()=>{textComposing=true;});area.addEventListener('compositionend',()=>{textComposing=false;area.oninput?.();});area.addEventListener('beforeinput',e=>{if(!imeActive(e,textComposing))handleHistoryCommand(e);});area.rows=1;area.setAttribute('aria-label',body?'本文':'シート内の文字');area.placeholder=body?'ここから書き始める…':'ここに入力';area.value=t.text;area.maxLength=500000;if(body){area.onselect=()=>positionSheetEditor();area.onkeyup=()=>positionSheetEditor();area.onclick=()=>positionSheetEditor();}if(body){let tap;area.onpointerdown=e=>{tap={x:e.clientX,y:e.clientY};};area.onpointerup=e=>{if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<8){const r=area.getBoundingClientRect(),scale=r.width/t.width;placeBodyCaret([t.x+(e.clientX-r.left)/scale,t.y+(e.clientY-r.top)/scale],true);}tap=null;};area.onpointercancel=()=>{tap=null;};}area.oninput=e=>{if(imeActive(e||{},textComposing)||t.text===area.value)return;beforeSheetTextChange(e?.inputType||'');t.text=area.value;if(body){C.layoutBody(page);applyCanvas();}scheduleSave(current());positionSheetEditor();if(body){const before={...t,text:area.value.slice(0,area.selectionStart)},line=C.textLines(ctx,before).length-1,scale=$('ink-canvas').getBoundingClientRect().width/geometry().w*geometry().zoom,caret=area.getBoundingClientRect().top+(line+1)*C.lineHeight(t)*scale,v=window.visualViewport,bottom=v?v.offsetTop+v.height:window.innerHeight;if(caret>bottom-40)$('editor').scrollTop+=caret-bottom+40;}};area.onkeydown=e=>{if(imeActive(e,textComposing)||handleHistoryCommand(e))return;if(e.key==='Escape'){e.preventDefault();if(cancelText)cancelText();else{finishSheetText();setTool('body');}}};box.append(area);document.querySelector('.ink-toolbar').after(bar);$('paper').append(box);renderPage();area.focus({preventScroll:true});if(body)area.setSelectionRange(area.value.length,area.value.length);
  }
  const writingTools=window.TTWritingTools,widthChoices=writingTools.widths,widthNames=writingTools.widthNames;
  let writingDefaults={tool:'pen',pen:4,pencil:3,marker:6},toolSizes=writingTools.sizes;
  const {colors:penPalettes,slots:paletteSlots}=writingTools.palette();let paletteKind='pen';
  function normalizeWritingDefaults(value){const out={tool:value?.tool==='pencil'?'pencil':'pen'};for(const [kind,fallback] of [['pen',4],['pencil',3],['marker',6]])out[kind]=widthChoices.includes(Number(value?.[kind]))?Number(value[kind]):fallback;return out;}
  function renderPalette(){const group=document.querySelector('.color-group');if(!group)return;inkColor=writingTools.activeColor(paletteKind);writingTools.renderPalette(group,paletteKind,color=>{inkColor=color},()=>toast('色は変更しましたが、端末への設定保存ができませんでした'));}
  window.addEventListener('tt-writing-width',e=>{if(e.detail?.kind===tool){size=toolSizes[tool];$('pen-size').value=String(size)}});
  window.addEventListener('tt-writing-palette',e=>{if(e.detail?.kind===paletteKind){inkColor=writingTools.activeColor(paletteKind);renderPalette()}});
  function applyWritingDefaults(){Object.assign(toolSizes,{pen:writingDefaults.pen,pencil:writingDefaults.pencil,marker:writingDefaults.marker});size=toolSizes[tool]||toolSizes.pen;setTool(writingDefaults.tool);}
  function loadWritingSettings(){try{writingDefaults=normalizeWritingDefaults(JSON.parse(window.TTStorage.getItem('suminote_writing_defaults')||'{}'));}catch{writingDefaults=normalizeWritingDefaults({});}for(const kind of ['tool','pen','pencil','marker'])$('default-'+kind).value=String(writingDefaults[kind]);applyWritingDefaults();}
  function bindWritingSettings(){
    const deviceLabel=document.createElement('label');deviceLabel.className='field-label';deviceLabel.textContent='この端末の名前（同名・同期競合時に付ける名前）';const deviceInput=document.createElement('input');deviceInput.type='text';deviceInput.maxLength=32;deviceInput.value=deviceName();deviceInput.placeholder='例：会社iPad';deviceInput.onchange=()=>{const name=deviceInput.value.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,32);if(name)window.TTStorage.setItem('tt_notes_device_name',name);else window.TTStorage.removeItem('tt_notes_device_name');deviceInput.value=deviceName();toast('端末名を保存しました');};deviceLabel.append(deviceInput);$('settings-dialog').querySelector('.dialog-body').prepend(deviceLabel);
    const label=document.createElement('label');label.className='text-focused-setting';const check=document.createElement('input');check.type='checkbox';check.id='text-focused-mode';check.checked=window.TTStorage.getItem('tt_notes_text_focused')==='true';const description=document.createElement('span');description.textContent='文字入力中心';label.title='ペン・消しゴムを非表示にします。この端末だけに適用します。';label.append(check,description);document.querySelector('.canvas-controls').prepend(label);document.body.classList.toggle('text-focused-mode',check.checked);check.onchange=()=>{document.body.classList.toggle('text-focused-mode',check.checked);if(check.checked){setTool('body');}try{window.TTStorage.setItem('tt_notes_text_focused',String(check.checked));}catch{toast('表示を切り替えましたが、この端末に設定を保存できませんでした。');}};
    $('save-writing-settings').onclick=()=>{writingDefaults=normalizeWritingDefaults(Object.fromEntries(['tool','pen','pencil','marker'].map(k=>[k,$('default-'+k).value])));applyWritingDefaults();try{window.TTStorage.setItem('suminote_writing_defaults',JSON.stringify(writingDefaults));$('writing-settings-status').textContent='保存しました。今の道具に反映し、次回起動時もこの設定で始めます。';}catch{$('writing-settings-status').textContent='今の道具には反映しましたが、端末への設定保存ができませんでした。';}};
  }
  function organizeWorkspace(){
    const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
    const widthSelect=$('pen-size');writingTools.fillWidths(widthSelect,4);
    const menu=(label,id)=>{const el=make('details','workspace-menu');el.id=id;el.append(make('summary','outline-btn',label));const panel=make('div','workspace-menu-panel');el.append(panel);return {el,panel};};
    const top=document.querySelector('.top-actions'),heading=document.querySelector('.editor-heading'),pdfStatus=$('pdf-status');
    const actions=menu('その他','note-actions');
    actions.panel.append(make('h3','','メモの整理・書き出し'),document.querySelector('.move-folder'),document.querySelector('.pdf-actions'));
    const media=document.querySelector('.media-tools'),recorder=document.querySelector('.recorder-bar');
    recorder.id='recorder-session';recorder.hidden=true;
    $('recover-recordings').className='secondary-small';$('audio-panel').prepend($('recover-recordings'));
    const attach=$('document-import');attach.textContent='背景に資料を読み込む';attach.className='outline-btn';const paste=make('button','outline-btn','写真・PDFを貼付');paste.id='paste-document';top.append(paste,$('record-button'));actions.panel.append(attach);heading.after(recorder);
    const status=$('media-status');recorder.after(status);
    const feedback=make('div','writing-feedback');feedback.append($('ocr-progress'),$('ocr-cancel'),pdfStatus);status.after(feedback);
    actions.panel.append(media,$('export-png'),$('delete-page'),$('fullscreen-btn'),$('duplicate-note'),$('delete-note'));
    const quickSettings=make('button','outline-btn','設定');quickSettings.id='quick-settings';quickSettings.onclick=openGeneralSettings;top.append(quickSettings,actions.el);
    const tabs=document.querySelector('.tabs');tabs.prepend($('tab-ink'));tabs.hidden=true;
    const legacy=document.createElement('details'),summary=document.createElement('summary');summary.textContent='以前のメモ本文（保存済み）';$('text-panel').before(legacy);legacy.append(summary,$('text-panel'));legacy.id='legacy-text';
    const copyBody=document.createElement('button');copyBody.type='button';copyBody.className='secondary-small';copyBody.id='copy-saved-body';copyBody.textContent='保存済みの本文を用紙にコピー';
    legacy.after(copyBody);copyBody.hidden=true;
    copyBody.onclick=async()=>{
      copyBody.disabled=true;
      try{
        finishSheetText(true);const n=current();
        if(!n?.body||!blankSharedPaper(n))throw Error('空白の用紙でのみコピーできます。');
        const draft=deepCopy(n);putSharedText(draft,n.body);
        const next=await commitPageDraft(n,draft);
        if(current()===next){legacy.open=false;copyBody.hidden=true;$('editor').scrollTop=0;toast('用紙にコピーしました。元の本文も残しています。')}
      }catch(e){toast(e.message)}finally{copyBody.disabled=false}
    };
    const textTool=make('button','tool-btn','T 文字');textTool.id='tool-text';textTool.title='同じシートに文字を入力';const pencil=make('button','tool-btn','✎ 鉛筆');pencil.id='tool-pencil';pencil.title='鉛筆';$('tool-pen').after(pencil);pencil.after(textTool);pencil.onclick=()=>setTool('pencil');textTool.onclick=()=>{setTab('ink');setTool('text');};
    const shapes=menu('図形','shape-tools');shapes.el.querySelector('summary').className='tool-btn';textTool.after(shapes.el);for(const [kind,label] of Object.entries(C.shapeLabels)){const b=make('button','secondary-small',label);b.id='tool-'+kind;b.onclick=()=>{setTool(kind);shapes.el.open=false;};shapes.panel.append(b);}
    const group=document.querySelector('.tool-group');const pens=menu('ペン ▾','pen-tools');pens.el.querySelector('summary').className='tool-btn';$('tool-marker').querySelector('span').textContent='蛍光ペン';pens.panel.append($('tool-pen'),pencil,$('tool-marker'));const erasers=menu('消す ▾','erase-tools');erasers.el.querySelector('summary').className='tool-btn';$('tool-range').textContent='範囲消し（四角）';$('tool-eraser').textContent='消しゴム';const lasso=make('button','tool-btn','範囲消し（自由）');lasso.id='tool-lasso';lasso.onclick=()=>setTool('lasso');erasers.panel.append($('tool-eraser'),$('tool-range'),lasso);textTool.textContent='TextBox';textTool.title='位置を指定して文字を挿入';paste.textContent='図挿入';paste.title='写真・PDFを挿入';const bodyTool=make('button','tool-btn','文字入力');bodyTool.id='tool-body';bodyTool.title='罫線に沿って本文を入力';bodyTool.onclick=()=>{if(sheetEditing?.id===C.bodyId){window.TTBody?.focus();$('sheet-text-editor')?.querySelector('textarea')?.focus({preventScroll:true});return;}setTab('ink');setTool('body');openSheetText([40,80],true);};group.replaceChildren(pens.el,erasers.el,bodyTool,textTool,shapes.el,paste);for(const m of [pens,erasers,shapes])m.panel.addEventListener('click',e=>{if(e.target.closest('button'))m.el.open=false;});
    function quickTool(menu,initial){writingTools.quickTool(menu.el,initial,next=>{setTool(next);if(menu===shapes)setInsertToolsOpen(false)},{label:menu===shapes?'図形':undefined});}
    quickTool(pens,'pen');quickTool(erasers,'eraser');quickTool(shapes,'rect');
    for(const [id,path] of [['tool-eraser','M4 14 L13 5 L21 13 L13 21 L9 21 Z M9 10 L17 18'],['tool-range','M4 4 H20 V20 H4 Z'],['tool-lasso','M5 5 C14 0 23 7 19 16 C16 23 4 22 3 14 C2 10 6 7 9 11 C13 16 5 25 2 22']]){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');const shape=document.createElementNS('http://www.w3.org/2000/svg','path');shape.setAttribute('d',path);if(id!=='tool-eraser')shape.setAttribute('stroke-dasharray','3 2');svg.append(shape);$(id).prepend(svg);}

    const right=make('div','toolbar-right');attach.textContent='背景資料読込';right.append(attach,$('record-button'));document.querySelector('.ink-toolbar').append(right);const history=make('div','history-actions');history.append($('undo-btn'),$('redo-btn'));top.append(history);
    const lassoSvg=document.createElementNS('http://www.w3.org/2000/svg','svg');lassoSvg.id='lasso-selection';lassoSvg.setAttribute('preserveAspectRatio','none');lassoSvg.setAttribute('hidden','');lassoSvg.append(document.createElementNS('http://www.w3.org/2000/svg','polygon'));$('paper').append(lassoSvg);
    const shapeHelp=make('p','feedback','ペン・マウス・指でドラッグして図形を描きます。色・太さはペンと共通です。「元に戻す」や消しゴムも使えます。');shapeHelp.id='shape-help';shapeHelp.hidden=true;document.querySelector('.ink-toolbar').after(shapeHelp);
    const help=make('p','feedback','「入力確定」で保存します。空いている場所をクリック／タップしても、続けて文字を入力できます。入力済みの文字はクリックで再編集。位置変更は「↕ 移動」、指でスライドするとスクロールします。');help.id='sheet-text-help';help.hidden=true;document.querySelector('.ink-toolbar').after(help);
    const results=menu('同期・認識','recognition-menu');
    const sync=make('button','secondary-small','データ同期');sync.id='quick-sync';sync.onclick=()=>syncFromButton(true);window.addEventListener('tt-manual-sync',()=>syncFromButton(true));results.panel.append(sync);
    for(const [id,label] of [['recognize-page','手書き文字認識'],['tab-audio','音声文字起こし'],['tab-handwriting','手書きの認識結果']]){const el=$(id);el.className='secondary-small';el.textContent=label;el.removeAttribute('role');el.removeAttribute('aria-selected');el.setAttribute('aria-label',label);results.panel.append(el);}
    document.querySelector('.heading-bottom').append(results.el);
    const back=make('button','secondary-small','← メモに戻る');back.id='back-to-note';back.hidden=true;back.onclick=()=>restoreInputMode();document.querySelector('.heading-bottom').append(back);
    const writingOptions=menu('操作設定','writing-options');writingOptions.panel.append(document.querySelector('.ink-subbar'));
    const canvasControls=document.querySelector('.canvas-controls');canvasControls.append(writingOptions.el);
    $('canvas-options').textContent='用紙';const pages=document.querySelector('.page-navigation');canvasControls.append(pages);
    $('handwriting-panel').insertBefore($('ocr-panel'),$('handwriting-results'));
    for(const item of [actions,results])item.panel.addEventListener('click',e=>{if(e.target.closest('button'))item.el.open=false;});
  }

  function toolbarMenuPlacement(anchor,width,height,viewport){
    const edge=8,gap=5,left=viewport.left+edge,top=viewport.top+edge;
    const right=viewport.left+viewport.width-edge,bottom=viewport.top+viewport.height-edge;
    const above=clip(anchor.top-gap,top,bottom)-top,below=bottom-clip(anchor.bottom+gap,top,bottom);
    const up=height>below&&above>below,available=up?above:below;
    return {
      left:clip(anchor.left,left,Math.max(left,right-width)),
      top:up?top+above-Math.min(height,available):bottom-below,
      height:available,
    };
  }
  function installWorkspaceMenus(){
    const selector='details.workspace-menu',toolbar='.topbar,#input-dock,.bottom-status-bar,.sidebar';
    const openMenus=new Set($all(selector+'[open]'));
    let frame=0;
    function place(menu){
      if(!menu.closest(toolbar)||menu.parentElement.closest('.workspace-menu-panel'))return;
      const summary=menu.querySelector(':scope > summary'),panel=menu.querySelector(':scope > .workspace-menu-panel');
      if(!summary||!panel||!summary.getClientRects().length)return;
      const view=window.visualViewport,viewport={left:view?.offsetLeft||0,top:view?.offsetTop||0,width:view?.width||window.innerWidth,height:view?.height||window.innerHeight};
      panel.classList.add('toolbar-popover');
      panel.style.setProperty('--toolbar-menu-width',Math.max(0,viewport.width-16)+'px');
      const {left,top,height}=toolbarMenuPlacement(summary.getBoundingClientRect(),panel.offsetWidth,panel.scrollHeight+panel.offsetHeight-panel.clientHeight,viewport);
      panel.style.setProperty('--toolbar-menu-left',left+'px');
      panel.style.setProperty('--toolbar-menu-top',top+'px');
      panel.style.setProperty('--toolbar-menu-height',height+'px');
    }
    document.addEventListener('toggle',e=>{
      const menu=e.target.closest?.(selector);
      if(!menu)return;
      if(menu!==e.target){
        if(e.target.tagName==='DETAILS'&&menu.open)place(menu);
        return;
      }
      if(!menu.open){openMenus.delete(menu);return;}
      for(const other of openMenus){
        if(other!==menu&&!other.contains(menu)&&!menu.contains(other))other.open=false;
      }
      openMenus.add(menu);
      place(menu);
    },true);
    document.addEventListener('pointerdown',e=>{
      for(const menu of openMenus){
        if(!menu.open||!menu.isConnected)openMenus.delete(menu);
        else if(!menu.contains(e.target))menu.open=false;
      }
    },true);
    document.addEventListener('keydown',e=>{
      if(e.key!=='Escape'||imeActive(e))return;
      const menus=[...openMenus].filter(menu=>menu.open&&menu.getClientRects().length);
      const menu=menus.findLast(menu=>menu.contains(e.target))||menus.at(-1);
      if(!menu)return;
      e.preventDefault();e.stopPropagation();menu.open=false;menu.querySelector('summary')?.focus();
    },true);
    const reposition=()=>{
      if(frame||!openMenus.size)return;
      frame=requestAnimationFrame(()=>{frame=0;for(const menu of openMenus)if(menu.open&&menu.isConnected)place(menu);});
    };
    window.addEventListener('resize',reposition,{passive:true});
    window.visualViewport?.addEventListener('resize',reposition,{passive:true});
    window.visualViewport?.addEventListener('scroll',reposition,{passive:true});
  }
  function compactTopTools(){
    const group=document.querySelector('.new-note-split'),old=$('new-note');old.before(group);old.hidden=true;
    const top=document.querySelector('.topbar'),tools=document.createElement('div');tools.className='top-document-tools';tools.setAttribute('aria-label','用紙とページの操作');$('open-sidebar').after(tools);
    const paper=document.createElement('div');paper.className='top-paper-info';paper.append($('canvas-options'),$('canvas-label'));
    tools.append(paper,document.querySelector('.top-paper-navigation'));
    const pages=$('page-actions-menu'),pageLabel=$('page-label');
    const pageLabelGroup=document.createElement('div');
    pageLabelGroup.className='page-label-menu';
    pageLabel.before(pageLabelGroup);
    pageLabelGroup.append(pages);
    const pageArrow=document.createElement('span');
    pageArrow.textContent='▼';
    pageArrow.setAttribute('aria-hidden','true');
    const pageSummary=pages.querySelector('summary');
    pageSummary.removeAttribute('aria-label');
    pageSummary.title='ページの移動・追加・削除';
    pageSummary.replaceChildren(pageLabel,pageArrow);
    const background=$('background-menu');$('canvas-dialog').querySelector('.dialog-body').prepend(background);background.addEventListener('click',e=>{if(e.target.closest('button'))$('canvas-dialog').close();},true);
    const storage=document.querySelector('.storage-actions');storage.classList.add('bottom-storage');storage.setAttribute('aria-label','端末保存とデータ同期');document.querySelector('.workspace').append(storage);$('quick-settings').hidden=true;
    const fit=document.createElement('div');fit.className='fit-paper-split';$('canvas-home').before(fit);fit.append($('canvas-home'),document.querySelector('.fit-paper-menu'));
    const footer=document.createElement('footer');footer.className='bottom-status-bar';const zoom=document.createElement('div');zoom.className='bottom-zoom';zoom.setAttribute('aria-label','用紙の拡大縮小');zoom.append($('canvas-zoom-out'),fit,$('canvas-zoom-in'));footer.append(storage,$('phone-display'),zoom);document.body.append(footer);
    installWorkspaceMenus();
    const controls=document.querySelector('.canvas-controls');controls.classList.add('canvas-controls-retired');
    const canvasNavigation=$('canvas-navigation'),previous=$('prev-page'),next=$('next-page');
    const pageOptions=pages.querySelector('.workspace-menu-panel');
    canvasNavigation.querySelector('small')?.remove();
    const narrow=matchMedia('(max-width:700px)');
    const placePageControls=()=>{
      if(narrow.matches){
        previous.textContent='前のページ';
        next.textContent='次のページ';
        pageOptions.prepend(previous,next,canvasNavigation);
      }else{
        previous.textContent='‹';
        next.textContent='›';
        pageLabelGroup.before(previous);
        pageLabelGroup.after(next);
        tools.append(canvasNavigation);
      }
    };
    narrow.addEventListener('change',placePageControls);
    placePageControls();
    document.querySelector('.breadcrumb').hidden=true;
  }
  function startLiveRecording(onUpdate){
    if(!current()||M?.isRecording())return;
    const report=status=>onUpdate({status,recent:'',interim:'',count:0});
    if(navigator.onLine===false||window.SumiOffline?.localOnly){report('リアルタイム文字起こしには通信が必要です。');return;}
    const checked=R.apiKey($('audio-gemini-key').value);
    if((checked.error&&!(cloudConfigured.gemini&&!checked.key))||!$('audio-consent').checked){
      report('Geminiを設定した後、「リアルタイムで録音」を押してください。');openAudioSettings();return;
    }
    report('録音とリアルタイム文字起こしを準備中');
    const terms=meetingMenus?.hintsFor(current())?.terms;
    void M.startLive({key:checked.key,onUpdate,terms});
  }
  function organizeAudioAndSettings(){
    const audio=$('audio-panel'),heading=audio.querySelector('h2');heading.textContent='録音・文字起こし';
    const help=audio.querySelector('p.feedback');if(help)help.hidden=true;
    const entry=document.createElement('div');entry.className='audio-entry-group';entry.setAttribute('role','group');entry.setAttribute('aria-label','録音と文字起こし');
    const tab=$('tab-audio');tab.textContent='▼';tab.title='録音一覧・文字起こし';tab.setAttribute('aria-label','録音一覧・文字起こしを開く');tab.setAttribute('aria-controls','audio-panel');entry.append($('record-button'),tab);$('note-actions').before(entry);
    const capture=document.createElement('section');capture.className='audio-capture-section';const title=document.createElement('h3');title.textContent='録音';const start=document.createElement('button');start.type='button';start.className='primary-small';start.onclick=()=>$('record-button').click();
    const liveStart=document.createElement('button');liveStart.type='button';liveStart.className='secondary-small';liveStart.textContent='リアルタイムで録音';liveStart.title='録音中の音声をGeminiへ送り、認識結果を表示します';
    const livePanel=document.createElement('div');livePanel.className='live-transcription';livePanel.hidden=true;
    const liveStatus=document.createElement('p');liveStatus.className='feedback';liveStatus.setAttribute('role','status');
    const liveRecent=document.createElement('p');liveRecent.className='live-recent';
    const liveInterim=document.createElement('p');liveInterim.className='live-interim';
    livePanel.append(liveStatus,liveRecent,liveInterim);
    liveStart.onclick=()=>startLiveRecording(({status,recent,interim,count})=>{
      livePanel.hidden=false;
      const label=status+(count?' · 確定 '+count+'件':'');if(liveStatus.textContent!==label)liveStatus.textContent=label;
      liveRecent.textContent=recent;liveRecent.hidden=!recent;
      liveInterim.textContent=interim?'認識中 · '+interim:'';liveInterim.hidden=!interim;
    });
    const mirror=()=>{const button=$('record-button');start.innerHTML=button.innerHTML;start.disabled=button.disabled;const active=button.classList.contains('is-recording');start.classList.toggle('is-recording',active);liveStart.disabled=button.disabled||active;};new MutationObserver(mirror).observe($('record-button'),{childList:true,subtree:true,attributes:true});mirror();
    const hint=document.createElement('p');hint.className='feedback';hint.textContent='停止すると、このメモに録音を保存します。リアルタイムで録音すると、録音中の音声をGeminiへ送り、確定した発言を同じメモに保存します。画面を閉じたり他のアプリへ切り替えると、録音は停止します。';const more=document.createElement('details');more.className='audio-help';const moreTitle=document.createElement('summary');moreTitle.textContent='録音の案内・復元';more.append(moreTitle,hint,$('recover-recordings'));title.textContent='TT_VoiceNote AI';hint.textContent='録音を停止したら、音声画面の「反映」でこのメモに保存してください。';capture.append(title,start,$('recorder-session'),more,livePanel);help.after(capture);$('open-recordings').hidden=true;
    const listTitle=document.createElement('h3');listTitle.textContent='録音一覧';const bar=document.querySelector('.groq-provider-bar');bar.before(listTitle);bar.querySelector('label').firstChild.textContent='サービス ';
    const keyButton=bar.querySelector('button');keyButton.textContent='サービス設定';keyButton.onclick=()=>{$('audio-provider').value==='groq'?openGroqSettings():openAudioSettings();};
    const ready=document.createElement('p');ready.id='audio-service-readiness';ready.className='feedback';bar.after(ready);const updateReady=()=>{const groq=$('audio-provider').value==='groq',configured=groq?!!groqSettings.key:!!$('audio-gemini-key').value.trim()||cloudConfigured.gemini;ready.textContent=(groq?'Groq':'Gemini')+'：'+(configured?'キー設定済み':'初回設定が必要です。「サービス設定」からAPIキーを登録してください。');};$('audio-provider').addEventListener('change',updateReady);$('groq-dialog').addEventListener('close',updateReady);$('audio-settings-dialog').addEventListener('close',updateReady);updateReady();
    const outputHint=document.createElement('p');outputHint.className='feedback';outputHint.textContent='結果は各録音の下に表示します。「コピー」「編集」「要約」は結果のすぐ下にあります。';outputHint.hidden=true;$('audio-sources').before(outputHint);$('audio-sources').after($('audio-transcribe-state'),$('audio-transcribe-cancel'));
    const body=$('settings-dialog').querySelector('.dialog-body'),children=[...body.children];
    const groups={};for(const [key,name] of [['input','入力・ペン操作'],['recognition','文字起こし・AI・手書き認識'],['storage','保存・同期・バックアップ'],['offline','オフラインで使う'],['app','アプリ・ホーム画面']]){const d=document.createElement('details');d.className='settings-category';const summary=document.createElement('summary');summary.textContent=name;d.append(summary);body.append(d);groups[key]=d;}
    for(const child of children){let group='app';if(child.querySelector('#default-tool')||child.id==='writing-options'||child.id==='stylus-settings')group='input';else if(child.querySelector('#recognition-settings-summary')||child.querySelector('#ocr-panel')||child.textContent.trim()==='Groq設定')group='recognition';else if(child.querySelector('#offline-prepare'))group='offline';else if(child.querySelector('#export-json')||child.querySelector('#sync-now-btn')||child.querySelector('#persist-btn')||child.matches('label.field-label'))group='storage';groups[group].append(child);}
    $('settings-title').textContent='設定';$('manage-audio-settings').textContent='Geminiの音声・要約設定';
    const menu=$('note-actions'),panel=menu.querySelector('.workspace-menu-panel');
    const menuSummary=menu.querySelector('summary');
    menuSummary.setAttribute('aria-label','メモの管理');
    menuSummary.innerHTML='<span class="note-actions-label">メモの管理</span><span class="note-actions-short" aria-hidden="true">メモ</span>';
    const menuChildren=[...panel.children];const blocks={};for(const [key,name] of [['manage','メモの整理'],['export','ファイルの取り込み・書き出し'],['view','表示・資料']]){const section=document.createElement('section');section.className='note-menu-group';const h=document.createElement('h3');h.textContent=name;section.append(h);panel.append(section);blocks[key]=section;}
    const handwriting=$('tab-handwriting');handwriting.className='secondary-small';handwriting.textContent='手書き認識';handwriting.setAttribute('aria-label','手書き認識を開く');blocks.view.append(handwriting);document.querySelector('.recognition-tabs').remove();
    for(const child of menuChildren){if(child.tagName==='H3'){child.remove();continue;}let group='view';if(child.matches('.move-folder')||['duplicate-note','delete-note'].includes(child.id))group='manage';else if(child.matches('.pdf-actions')||child.id==='export-png')group='export';blocks[group].append(child);}
    const organize=document.createElement('button');organize.type='button';organize.textContent='ページの整理（抽出・挿入・削除）';
    organize.onclick=()=>{$('note-actions').open=false;organizePages()};blocks.manage.prepend(organize);
    blocks.export.append($('export-bundle'));installFileTools(blocks.export,groups.storage);
    const attachments=$('media-details');if(attachments)blocks.view.append(attachments);const media=panel.querySelector('.media-tools');if(media)media.hidden=true;
  }
  function installFileTools(group,storage){
    const closeMenu=()=>$('note-actions').open=false;
    const guide=document.createElement('dialog');guide.className='file-tools-dialog';
    guide.setAttribute('aria-labelledby','file-import-title');
    guide.innerHTML=`<div class="dialog-head"><h2 id="file-import-title">ファイルを取り込む・渡す</h2>
      <form method="dialog"><button class="icon-btn" aria-label="閉じる">×</button></form></div>
      <div class="dialog-body">
        <section><h3>Goodnotes・OneNote・KeynoteからTT_Notes_2へ</h3>
          <p>元のアプリで資料をPDFに書き出します。選んだPDFはメモの背景資料として、ページを指定して取り込めます。</p>
          <ul><li>Goodnotesは共有・書き出しでPDFを選びます。</li>
          <li>OneNoteはPDFにエクスポートするか、印刷からPDFで保存します。</li>
          <li>Keynoteは「書き出して送信」でPDFを選びます。</li></ul>
          <button type="button" class="primary-small" data-file-action="pdf">PDF・PDFのZIPを選ぶ</button>
          <p class="file-tools-hint">複数のPDFを選ぶと、まとめて新しいページに追加します。</p>
          <button type="button" class="secondary-small" data-file-action="other">Office・画像を選ぶ</button>
        </section>
        <section><h3>KeynoteからGoodnotesへ</h3>
          <p>Keynoteで書き出したPDFを一つずつ、またはまとめて選べます。共有先でGoodnotesを選ぶか、保存してGoodnotesの「読み込む」から開きます。</p>
          <button type="button" class="secondary-small" data-file-action="keynote">KeynoteのPDFを選ぶ</button>
          <input type="file" accept=".pdf,application/pdf" multiple hidden>
        </section>
      </div>`;
    document.body.append(guide);
    const input=guide.querySelector('input');
    guide.querySelector('[data-file-action="pdf"]').onclick=()=>{guide.close();M.pickDocument('background','pdf');};
    guide.querySelector('[data-file-action="other"]').onclick=()=>{guide.close();M.pickDocument('background','other');};
    guide.querySelector('[data-file-action="keynote"]').onclick=()=>input.click();
    input.onchange=async()=>{
      const sources=[...input.files];input.value='';
      if(!sources.length)return;
      if(pdfBusy){toast('PDFの作成が終わってから選び直してください');return;}
      try{
        if(sources.length>20||sources.reduce((total,file)=>total+file.size,0)>64*1024*1024)
          throw Error('一括で渡せるのは20ファイル・合計64MBまでです');
        const files=[];
        for(const [i,file] of sources.entries()){
          if(!(await file.slice(0,1024).text()).includes('%PDF-'))throw Error(file.name+'をKeynoteでPDFに書き出してください');
          const name=escapeName(file.name.replace(/\.pdf$/i,''))+'.pdf';
          const prefix=sources.length>1?String(i+1).padStart(2,'0')+' ':'';
          files.push(new File([file],prefix+name,{type:'application/pdf'}));
        }
        if(!guide.open||pdfBusy)return;
        guide.close();
        setPreparedPDFs(files,files.length===1?files[0].name.slice(0,-4):'Keynote から Goodnotes','Goodnotes');
        $('pdf-dialog').showModal();
      }catch(e){toast(e.message);}
    };
    const importFiles=document.createElement('button');importFiles.type='button';importFiles.className='secondary-small';
    importFiles.textContent='資料の取り込み・受け渡し';importFiles.onclick=()=>{closeMenu();guide.showModal();};
    group.firstElementChild.after(importFiles);
    installBatchPDFExport(group,closeMenu);

    const imageDialog=document.createElement('dialog');imageDialog.className='file-tools-dialog';
    imageDialog.setAttribute('aria-labelledby','png-export-title');
    imageDialog.innerHTML=`<div class="dialog-head"><h2 id="png-export-title">PNG画像を書き出す</h2>
      <form method="dialog"><button class="icon-btn" aria-label="閉じる">×</button></form></div>
      <div class="dialog-body"><p>現在の表示範囲をPNGで保存します。</p>
        <div class="action-row"><button class="primary-small" type="button" data-ratio="1">標準</button>
        <button class="secondary-small" type="button" data-ratio="2">高画質（最大2倍）</button></div>
      </div>`;
    for(const button of imageDialog.querySelectorAll('[data-ratio]')){
      button.onclick=()=>{imageDialog.close();exportPNG(Number(button.dataset.ratio));};
    }
    document.body.append(imageDialog);
    $('export-png').textContent='PNG画像を書き出す';
    $('export-png').onclick=()=>{closeMenu();imageDialog.showModal();};
    $('export-bundle').textContent='PDF・資料・音声をZIPで保存';
    const backup=document.createElement('button');backup.type='button';backup.className='secondary-small';
    backup.textContent='TT_Notesのバックアップ・復元';
    backup.onclick=()=>{closeMenu();storage.open=true;openGeneralSettings();storage.scrollIntoView({block:'nearest'});};
    group.append(backup);
  }
  function installBatchPDFExport(group,closeMenu){
    const dialog=document.createElement('dialog');dialog.className='file-tools-dialog';
    dialog.setAttribute('aria-labelledby','batch-pdf-title');
    dialog.innerHTML=`<div class="dialog-head"><h2 id="batch-pdf-title">PDFを一括書き出し</h2>
      <form method="dialog"><button class="icon-btn" aria-label="閉じる">×</button></form></div>
      <div class="dialog-body">
        <p>メモを選びます。一つのPDFにまとめるか、メモ別のPDFを共有・ZIP保存できます。</p>
        <label class="field-label">メモを検索 <input type="search"></label>
        <div class="batch-pdf-notes" aria-label="書き出すメモ"></div>
        <p role="status"></p>
        <div class="action-row"><button type="button" class="primary-small" data-pdf-mode="combined">一つのPDFにまとめる</button>
        <button type="button" class="secondary-small" data-pdf-mode="separate">メモ別のPDFを作成</button></div>
      </div>`;
    const search=dialog.querySelector('input'),list=dialog.querySelector('.batch-pdf-notes');
    const status=dialog.querySelector('[role="status"]'),actions=[...dialog.querySelectorAll('[data-pdf-mode]')];
    const selected=new Set();
    let entries=[];
    function update(){
      status.textContent=selected.size+'件を選択'+(selected.size>20?'（20件まで）':'');
      for(const action of actions)action.disabled=!selected.size||selected.size>20;
    }
    function render(){
      const query=search.value.trim().normalize('NFKC').toLocaleLowerCase();
      list.replaceChildren();
      for(const note of entries.filter(note=>safeTitle(note).normalize('NFKC').toLocaleLowerCase().includes(query))){
        const row=document.createElement('label'),checkbox=document.createElement('input');
        checkbox.type='checkbox';checkbox.checked=selected.has(note.id);
        checkbox.onchange=()=>{if(checkbox.checked)selected.add(note.id);else selected.delete(note.id);update();};
        row.append(checkbox,document.createTextNode(safeTitle(note)));list.append(row);
      }
      if(!list.children.length)list.textContent='該当するメモがありません';
      update();
    }
    search.oninput=render;
    for(const action of actions)action.onclick=()=>{
      const batch=entries.filter(note=>selected.has(note.id)).map(note=>notes.get(note.id)).filter(note=>note&&!note.deleted);
      if(!batch.length||batch.length>20||pdfBusy)return;
      dialog.close();preparePDF(batch,action.dataset.pdfMode==='separate');
    };
    document.body.append(dialog);
    const trigger=document.createElement('button');trigger.type='button';trigger.className='secondary-small';
    trigger.textContent='PDFを一括書き出し';
    trigger.onclick=()=>{
      if(pdfBusy){toast('PDFの作成が終わってから選び直してください');return;}
      entries=[...notes.values()].filter(note=>!note.deleted&&note.kind!=='folder'&&!hiddenHere.has(note.id))
        .sort((a,b)=>b.updatedAt-a.updatedAt);
      selected.clear();if(entries.some(note=>note.id===activeId))selected.add(activeId);
      search.value='';render();closeMenu();dialog.showModal();
    };
    $('export-png').before(trigger);
  }
  const audioWorkspaceState=new Map();
  function arrangeAudioTabs(n){
    let state=audioWorkspaceState.get(n.id);if(!state){state={active:'',results:new Map(),views:new Map()};audioWorkspaceState.set(n.id,state);}
    let tabs=$('audio-recording-tabs');if(!tabs){tabs=document.createElement('div');tabs.id='audio-recording-tabs';tabs.className='audio-tab-strip';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','録音を選択');$('audio-sources').before(tabs);}
    let meetings=$('audio-meeting-results');if(!meetings){meetings=document.createElement('div');meetings.id='audio-meeting-results';$('audio-results').after(meetings);}
    const combine=$('audio-combine-summaries');if(combine)tabs.before(combine);
    const transcripts=new Map((n.transcripts||[]).map(t=>['transcript-'+t.id,t]));
    for(const [id,t] of transcripts)if(t.model==='meeting-summary'){const card=$(id);if(card)meetings.append(card);}
    const groups=[...document.querySelectorAll('#audio-sources .recording-card')].map((pane,i)=>({key:pane.dataset.assetId,pane,label:'録音 '+(i+1),title:(n.attachments||[]).find(a=>a.id===pane.dataset.assetId)?.name||'録音'}));
    if(meetings.querySelector('.recognition-card'))groups.push({key:'meeting',pane:meetings,label:'会議の統合要約',title:'複数の要約をまとめた結果'});
    const other=$('audio-results');if(other.querySelector('.recognition-card'))groups.push({key:'other',pane:other,label:'保存済み結果',title:'録音と関連付けのない保存結果'});
    if(!groups.some(g=>g.key===state.active))state.active=groups[0]?.key||'';
    tabs.replaceChildren();meetings.hidden=true;other.hidden=true;
    for(const group of groups){const tab=document.createElement('button');tab.type='button';tab.textContent=group.label;tab.title=group.title;tab.setAttribute('role','tab');group.pane.id||='audio-pane-'+group.key;tab.setAttribute('aria-controls',group.pane.id);tab.setAttribute('aria-selected',String(state.active===group.key));group.pane.hidden=state.active!==group.key;group.pane.setAttribute('role','tabpanel');tab.onclick=()=>{for(const player of $('audio-panel').querySelectorAll('audio'))player.pause();state.active=group.key;arrangeAudioTabs(n);};tabs.append(tab);
      group.pane.querySelector('.audio-result-switch')?.remove();const cards=[...group.pane.children].filter(el=>el.classList.contains('recognition-card'));if(!cards.length)continue;
      let selected=state.results.get(group.key);if(!cards.some(card=>card.id===selected))selected=cards[0].id;state.results.set(group.key,selected);
      let view=state.views.get(group.key)|| (group.key==='meeting'?'summary':'text');
      const controls=document.createElement('div');controls.className='audio-result-switch';const providers=document.createElement('div');providers.className='audio-tab-strip audio-provider-tabs';providers.setAttribute('aria-label','認識結果を選択');
      for(const [i,card] of cards.entries()){const t=transcripts.get(card.id);const b=document.createElement('button');b.type='button';const model=t?.model||'';b.textContent=group.key==='meeting'?'統合要約 '+(i+1):(model==='gemini-3.5-transcribe-live'?'Gemini Live':/gemini/i.test(model)?'Gemini':/whisper|groq/i.test(model)?'Groq':model||'認識結果')+(cards.length>1?' '+(i+1):'');b.title=t?.name||'';b.setAttribute('aria-pressed',String(card.id===selected));b.onclick=()=>{state.results.set(group.key,card.id);arrangeAudioTabs(n);};providers.append(b);
        card.hidden=card.id!==selected;card.classList.toggle('audio-summary-view',view==='summary');card.classList.toggle('audio-text-view',view==='text');card.querySelector('.audio-summary-empty')?.remove();if(!card.querySelector(':scope > .recognition-card')){const empty=document.createElement('div');empty.className='audio-summary-empty';empty.textContent='要約はまだありません。';const create=document.createElement('button');create.type='button';create.textContent='要約を作成';create.onclick=()=>summarizeAudioText(n,t);empty.append(create);card.append(empty);}
      }
      const views=document.createElement('div');views.className='audio-tab-strip audio-view-tabs';views.setAttribute('aria-label','選択した結果の操作');for(const [key,label] of [['text',group.key==='meeting'?'統合元の要約':'文字起こし'],['summary','要約']]){const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-pressed',String(view===key));b.onclick=()=>{state.views.set(group.key,key);arrangeAudioTabs(n);};views.append(b);}
      const selectedResult=transcripts.get(selected);
      if(selectedResult){
        const remove=document.createElement('button');remove.type='button';remove.className='audio-delete-result';
        remove.textContent='結果を削除';remove.onclick=()=>deleteAudioResult(n.id,selectedResult.id);
        views.append(remove);
      }
      controls.append(providers,views);group.pane.insertBefore(controls,cards[0]);
    }
    tabs.hidden=!groups.length;$('audio-sources').hidden=!!groups.length&&!groups.some(g=>g.key===state.active&&g.key!=='meeting'&&g.key!=='other');
  }
  function updateAudioLibrary(){
    const n=current();if(!n)return;const recordings=(n.attachments||[]).filter(a=>a.kind==='audio'&&!a.deletedAt);
    const button=$('audio-library-button');if(button){button.textContent='♫ 録音一覧 '+recordings.length;button.setAttribute('aria-pressed',String(editingMode==='audio'));}
    for(const row of document.querySelectorAll('#audio-sources .recording-card')){
      row.querySelector('.recording-recognition-state')?.remove();
      const matches=(n.transcripts||[]).filter(t=>t.assetId===row.dataset.assetId);
      const status=document.createElement('p');status.className='recording-recognition-state';status.textContent=matches.length?'文字起こし済み · 下で確認・修正できます':'未文字起こし ·「文字起こし」で検索できるテキストに変換';row.append(status);
      for(const t of matches){const card=$('transcript-'+t.id);if(card)row.append(card);}
    }
    for(const a of (n.attachments||[]).filter(a=>a.kind==='audio'&&a.deletedAt)){const row=[...$('audio-trash').children].find(row=>row.dataset.assetId===a.id);if(row)for(const t of (n.transcripts||[]).filter(t=>t.assetId===a.id)){const card=$('transcript-'+t.id);if(card)row.append(card);}}
    const title=$('other-transcripts-heading');if(title)title.hidden=true;arrangeAudioTabs(n);
  }
  function installRecordingsLibrary(sidebarActions){
    const library=window.TTRecordings.install({notes:()=>[...notes.values()],file:a=>M.file(a),saveFile,notify:toast,
      prepare:async()=>{finishSheetText(true);await flushChanges();},
      open:async(noteId,assetId)=>{if(!await selectNote(noteId))return false;setTab('audio');requestAnimationFrame(()=>{const card=[...document.querySelectorAll('#audio-sources .recording-card')].find(node=>node.dataset.assetId===assetId);card?.scrollIntoView({block:'start'});});return true;},
      commit:async(keys,operation,value)=>{
        if(batchBusy)throw Error('ほかの保存が終わってから再度お試しください');
        if(operation==='delete'&&transcription&&keys.some(key=>key===window.TTRecordings.key(transcription.noteId,transcription.assetId)))throw Error('文字起こしを中止してから削除してください');
        batchBusy=true;syncAbort?.abort();
        try{await flushChanges();const changed=window.TTRecordings.changedNotes([...notes.values()],keys,operation,value,now());await dbWriteMany(changed);
          for(const n of changed){const live=notes.get(n.id);live.attachments=n.attachments;live.updatedAt=n.updatedAt;dirtyNotes.delete(n.id);pendingSyncIds.add(n.id);noteEditedHere(live);}
          renderList();startScreen?.refresh();M.render();renderRecognition();requestSync(1500);
        }finally{batchBusy=false;}
      }
    });
    const entry=document.createElement('button');entry.id='all-recordings-button';entry.type='button';entry.className='outline-btn';entry.textContent='♫ すべての録音';entry.onclick=library.open;sidebarActions.after(entry);
    const menuEntry=entry.cloneNode(true);menuEntry.id='all-recordings-menu';menuEntry.onclick=()=>{menuEntry.closest('details').open=false;library.open();};$('audio-library-button').after(menuEntry);
    const panelEntry=entry.cloneNode(true);panelEntry.id='all-recordings-panel';panelEntry.onclick=library.open;$('audio-panel').querySelector('h2').after(panelEntry);
  }
  function updateInputMode(){
    const controls=document.querySelector('.canvas-controls');if(controls)controls.hidden=!['ink','mixed'].includes(editingMode);
    const editorMode=['ink','mixed'].includes(editingMode),selecting=contentClipboard?.active();
    const objectTools=$('content-object-tools');
    if(objectTools){
      objectTools.hidden=!editorMode;
      if(!editorMode){
        $('content-selection-menu').open=false;
        $('content-actions-menu').open=false;
      }
    }
    const rowMenus=$('body-format-menus'),lineMenu=document.querySelector('.line-edit-menu');if(rowMenus&&lineMenu){if(todoInput||!sheetEditing&&['body','text'].includes(tool)&&paperListLines()){const parent=globalThis.TTWideToolbar?.active()?document.getElementById('wide-mode-tools'):$('input-dock');parent?.append(lineMenu);lineMenu.hidden=false;}else if(!sheetEditing)rowMenus.append(lineMenu);}
    if(globalThis.TTBody?.idleToolbar)syncIdleTextToolbar();globalThis.TTWideToolbar?.refresh();
    const toolbar=document.querySelector('.ink-toolbar');if(toolbar)toolbar.hidden=todoInput||!editorMode;
    const objects=$('object-tools-row');if(objects)objects.hidden=!editorMode||(todoInput&&!document.body.classList.contains('phone-display'));
    const objectToggle=$('phone-objects');if(objectToggle)objectToggle.disabled=!editorMode;
    const paper=$('paper');
    paper?.classList.toggle('todo-input-active',!selecting&&(todoInput));
    paper?.classList.toggle('body-text-tool',editorMode&&!todoInput&&!selecting&&tool==='body');
    const listActive=todoInput&&!selecting&&editingMode==='ink',listKind=current()?.listView==='shopping'?'shopping':'todo';
    $('list-mode-other')?.setAttribute('aria-pressed',String(listActive));for(const kind of ['todo','shopping'])$('list-mode-'+kind)?.setAttribute('aria-pressed',String(listActive&&kind===listKind));taskLists?.updateToolbar?.();if($('line-normal-page'))$('line-normal-page').hidden=!todoInput;globalThis.TTWideToolbar?.refresh();
    const text=tool==='body'||tool==='text';const mode=text?'text':['pen','pencil','marker','eraser','range','lasso'].includes(tool)?'pen':($('text-focused-mode')?.checked?'text':'pen');
    const finish=$('input-mode-finish');if(finish)finish.hidden=!editorMode||todoInput||selecting||!text;
    contentClipboard?.setInputMode?.(todoInput?'todo':mode);globalThis.TTWideToolbar?.refresh();
    document.body.classList.toggle('text-input-active',mode==='text'&&!todoInput);
    for(const kind of ['pen','text']){const b=$('input-mode-'+kind);if(b)b.setAttribute('aria-pressed',String(!todoInput&&!selecting&&editingMode==='ink'&&mode===kind));}
    const status=$('input-mode-status');if(status){const names={pen:'ペン',pencil:'鉛筆',marker:'蛍光ペン',eraser:'消しゴム',range:'四角範囲消し',lasso:'自由範囲消し',body:'文字入力',text:'テキストボックス',line:'直線',arrow:'矢印',rect:'四角',ellipse:'円・楕円'};status.textContent=contentClipboard?.direct()?'オブジェクト選択モード':selecting?'範囲選択・貼付け中':todoInput?(listKind==='shopping'?'チェックリスト入力モード':'ToDo入力モード · 項目・期限を設定'):['shopping','todo'].includes(editingMode)?(editingMode==='shopping'?'チェックリスト入力':'ToDoリスト入力'):(mode==='text'?'文字入力モード':'ペン入力モード')+' · '+(names[tool]||$('tool-'+tool)?.textContent||'');}
  }
  function saveInputMode(n,mode){
    if(!n||!['text','pen','todo','shopping'].includes(mode))return;
    // Keep the user's choice even when browser storage is unavailable.
    (saveInputMode.session||=new Map()).set(n.id,mode);
    try{window.TTStorage.setItem('tt_input_mode_'+n.id,mode);window.TTStorage.setItem('tt_list_mode_explicit_'+n.id,'true');}catch{}
  }
  function savedInputMode(n){
    const type=window.TTStart.noteKind(n);
    if(type==='note'&&['todo','shopping'].includes(n.listView)&&!window.TTStart.hasListContent(n,n.listView))return 'text';
    const accepts=mode=>!['todo','shopping'].includes(mode)||n.listView===mode;
    const active=saveInputMode.session?.get(n.id);if(active&&accepts(active))return active;
    try{
      const mode=window.TTStorage.getItem('tt_input_mode_'+n.id);
      if(mode==='text'&&n.listView==='shopping'&&window.TTStorage.getItem('tt_list_mode_explicit_'+n.id)!=='true')return 'shopping';
      if(['text','pen','todo','shopping'].includes(mode)&&accepts(mode))return mode;
    }catch{}
    if(n.listView==='shopping')return 'shopping';
    if(n.listView==='todo'){
      // Older text notes could keep the ToDo flag after leaving ToDo mode.
      if(!n.lists?.todo?.length&&(n.body?.trim()||n.pages.some(p=>C.bodyText(p)?.text?.trim())))return 'text';
      return 'todo';
    }
    try{if(window.TTStorage.getItem('tt_notes_text_focused')==='true')return 'text';}catch{}
    return 'pen';
  }
  function restoreInputMode(n=current()){
    if(!n||drawing)return;
    const mode=savedInputMode(n);
    saveInputMode(n,mode);
    if(['todo','shopping'].includes(mode)){setTab(mode,false);return;}
    setTab('ink',false);
    chooseInputMode(mode,false);
  }
  function chooseInputMode(mode,saveMode=true){
    todoInput=false;
    if(drawing)onPointerUp({pointerId:drawing.pointerId,type:'pointercancel'});
    contentClipboard?.close();
    const check=$('text-focused-mode');
    if(check){
      check.checked=mode==='text';
      document.body.classList.toggle('text-focused-mode',check.checked);
      if(saveMode){try{window.TTStorage.setItem('tt_notes_text_focused',String(check.checked));}catch{}}
    }
    if(saveMode)saveInputMode(current(),mode);
    if(editingMode!=='ink')setTab('ink',false);
    setTool(mode==='text'?'body':writingDefaults.tool);
    taskLists?.render('ink');updateInputMode();
  }
  function installStylus(){
    window.TTStylus?.install({mount:$('settings-dialog').querySelector('.dialog-body'),context:historyKey,
      eligible:()=>!!current()&&!startScreen?.active()&&!todoInput&&['ink','mixed'].includes(editingMode)&&!['body','text'].includes(tool)&&!sheetEditing&&!window.TTTextSelection?.active()&&!window.TTRowEdit?.active(),
      busy:()=>!!drawing||!!panStart||!!pinchControl?.active()||!!contentClipboard?.busy(),
      tool:()=>tool,setTool,selecting:()=>!!contentClipboard?.active(),closeSelection:()=>contentClipboard?.close(),selectLasso:()=>contentClipboard?.selectLasso(),undo:undoInk,redo:redoInk,notify:toast});
  }
  function installInputDock(){const backgroundText=document.createElement('button');backgroundText.type='button';backgroundText.className='secondary-small';backgroundText.textContent='背景テキスト';backgroundText.onclick=openBackgroundText;$('note-actions').querySelector('.workspace-menu-panel').append(backgroundText);
    const dock=document.createElement('div');dock.id='input-dock';dock.setAttribute('aria-label','入力モードと編集操作');
    const modes=document.createElement('div');modes.className='input-mode-switch';
    for(const mode of ['pen','text']){const b=writingTools.modeButton(mode,()=>chooseInputMode(mode));b.id='input-mode-'+mode;modes.append(b);}
    const status=document.createElement('span');status.id='input-mode-status';status.setAttribute('role','status');
    const recordings=document.createElement('button');recordings.id='audio-library-button';recordings.type='button';recordings.className='outline-btn';recordings.textContent='♫ 録音一覧 0';recordings.onclick=()=>{setTab('audio');$('audio-panel').scrollIntoView({block:'start'});};
    dock.append(modes,document.querySelector('.clipboard-controls'),status,$('record-button'),recordings);document.querySelector('.editor-heading').after(dock);
    $('tool-body').hidden=true;$('text-focused-mode').closest('label').hidden=true;
    const updateHeight=()=>document.documentElement.style.setProperty('--input-dock-height',dock.getBoundingClientRect().height+'px');if(window.ResizeObserver)new ResizeObserver(updateHeight).observe(dock);updateHeight();
    document.querySelector('.clipboard-controls').addEventListener('click',()=>{if(editingMode!=='ink')setTab('ink');},true);document.querySelector('.clipboard-controls').addEventListener('click',()=>updateInputMode());
    $('audio-panel').querySelector('h2').textContent='このメモの録音一覧';const heading=$('audio-results').previousElementSibling;heading.id='other-transcripts-heading';heading.textContent='その他の保存済み文字起こし';
    const navigation=document.createElement('div');navigation.className='top-paper-navigation';navigation.setAttribute('aria-label','拡大とページ操作');for(const id of ['canvas-zoom-out','canvas-zoom-in','canvas-home','prev-page','page-label','next-page','add-page'])navigation.append($(id));document.querySelector('.topbar').append(navigation);
    $('canvas-dialog').querySelector('.dialog-body').prepend($('page-view').closest('label'));$('canvas-dialog').querySelector('.dialog-body').append(document.querySelector('.page-navigation'));
    const writing=$('writing-options');writing.className='settings-section';writing.open=true;$('settings-dialog').querySelector('.dialog-body').append(writing);
    installCompactChrome();taskLists=window.TTLists.init({busy:n=>!!(drawing||sheetEditing||document.activeElement?.matches('input,textarea,[contenteditable=true]')||n.id===activeId&&document.querySelector('dialog[open]')),commitDraft:commitPageDraft,insertPages:(n,pages,index,beforeLists)=>{const afterLists=deepCopy(n.lists);insertPagesWithHistory(n,pages,index);const action=undoHistory.get(historyKey())?.at(-1)?.pageInsertion;if(action){action.beforeLists=beforeLists;action.afterLists=afterLists;}},beforeListDelete:listDeletionSnapshot,afterListDelete:recordListDeletion,current,uid,notify:toast,allNotes:()=>[...notes.values()].filter(n=>!n.deleted&&n.kind!=='folder'),todoMode:()=>todoInput,textMode:()=>!todoInput&&editingMode==='ink'&&['body','text'].includes(tool),geometry,addPage,refresh:()=>{updatePageUI();renderPage();},open:kind=>{contentClipboard?.close();const n=current();if(kind==='todo'&&n&&window.TTStart.noteKind(n)==='todo'&&(!n.title||n.starter||/^\d{4}-\d{2}-\d{2} \d{2}:\d{2} メモ_/.test(n.title))){const d=new Date();n.title=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')+' ToDoリスト';$('note-title').value=n.title;$('current-crumb').textContent=n.title;scheduleSave(n);}if(kind==='ink')chooseInputMode('text');else setTab(kind);},pause:()=>{lastInkAt=now();syncAbort?.abort();},changed:n=>{n.listsVersion=3;lastInkAt=now();syncAbort?.abort();scheduleSave(n);}});installBullets();installTextActions();updateInputMode();updateAudioLibrary();
  }
  function installCompactChrome(){
    const dock=$('input-dock'),toolbar=document.querySelector('.ink-toolbar'),right=toolbar.querySelector('.toolbar-right');
    const recordGroup=document.createElement('div');recordGroup.className='record-split';
    const menu=document.createElement('details');menu.id='record-menu';menu.className='workspace-menu';
    const arrow=document.createElement('summary');arrow.textContent='▼';arrow.setAttribute('aria-label','録音メニュー');
    const panel=document.createElement('div');panel.className='workspace-menu-panel';const recordings=$('audio-library-button'),openRecordings=recordings.onclick;recordings.onclick=()=>{menu.open=false;openRecordings();};panel.append(recordings);menu.append(arrow,panel);recordGroup.append($('record-button'),menu);(right||toolbar).append(recordGroup);
    const row=document.createElement('div');row.className='input-action-row';
    const navigation=document.querySelector('.top-paper-navigation');document.querySelector('.top-actions').append($('add-page'));
    for(const id of ['canvas-zoom-out','canvas-home','canvas-zoom-in','prev-page','page-label','next-page'])navigation.append($(id));
    row.append(dock.querySelector('.input-mode-switch'),dock.querySelector('.clipboard-controls'),$('input-mode-status'),navigation);dock.prepend(row);dock.append(toolbar);
    const controls=document.querySelector('.canvas-controls'),material=document.querySelector('.paper-material-controls');if(material){material.before($('canvas-options'));controls.append($('background-menu'));material.remove();}
    $('canvas-home').textContent='標準';$('canvas-home').title=paperDisplay?.enabled?'読みやすい標準サイズに戻す':'用紙を画面の横幅に合わせる';const fitMenu=document.createElement('details');fitMenu.className='workspace-menu fit-paper-menu';const fitArrow=document.createElement('summary');fitArrow.textContent='▼';fitArrow.setAttribute('aria-label','用紙の表示サイズ');const fitOptions=document.createElement('div');fitOptions.className='workspace-menu-panel';for(const [mode,label] of [['width','↔ 横合わせ'],['height','↕ 縦合わせ']]){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{fitMenu.open=false;fitPaper(mode);};fitOptions.append(b);}fitMenu.append(fitArrow,fitOptions);$('canvas-home').after(fitMenu);
    const navCal=document.createElement('div');navCal.id='tt-calendar-nav';navCal.style.cssText='display:none;gap:4px;overflow:auto;padding:3px 8px;max-width:100%;flex:none;white-space:nowrap'
    for(const [action,label] of [['prev','◀ 前'],['today','今日'],['next','次 ▶'],['M1','月'],['W8','週'],['T1','3日'],['D1','1日'],['view','日付・予定一覧']]){
      const b=document.createElement('button');b.type='button';b.className='secondary-small';b.textContent=label;b.onclick=()=>openPlannerUI(action);navCal.append(b)
    }
    dock.append(navCal)
    const pageMenu=document.createElement('details');pageMenu.id='page-actions-menu';pageMenu.className='workspace-menu';
    const pageSummary=document.createElement('summary');pageSummary.textContent='ページ ▼';pageSummary.setAttribute('aria-label','ページの追加・削除・並べ替え');
    const pageOptions=document.createElement('div');pageOptions.className='workspace-menu-panel';
    const managePages=document.createElement('button');managePages.type='button';managePages.textContent='ページの整理・抽出';managePages.onclick=()=>organizePages();
    pageOptions.append(managePages,$('add-page'));
    const plannerButton=document.createElement('button');plannerButton.type='button';plannerButton.textContent='カレンダー表示切替';plannerButton.onclick=()=>{pageMenu.open=false;openPlannerUI()};pageOptions.append(plannerButton)
    const outlook=document.createElement('button');outlook.id='outlook-button';outlook.type='button';outlook.textContent='Outlook 予定表';pageOptions.append(outlook)
    outlook.onclick=async()=>{try{
      finishSheetText(true)
      outlookView??=(await import('./outlook.mjs?v=rc54')).setup(notePage,geometry,outlook)
      await outlookView.restore();outlookView.open()
    }catch(e){toast('Outlookの画面を開けません。アプリを更新してください');console.error(e)}};
    for(const [delta,label] of [[-1,'上へ移動'],[1,'下へ移動']]){const b=document.createElement('button');b.type='button';b.id=delta<0?'move-page-before':'move-page-after';b.textContent=label;b.onclick=()=>movePage(delta);pageOptions.append(b);}
    for(const [move,label] of [[false,'別メモへコピー'],[true,'別メモへ移動']]){const b=document.createElement('button');b.textContent=label;b.onclick=()=>transferPage(move);pageOptions.append(b);}
    $('delete-page').textContent='ページ削除';pageOptions.append($('delete-page'));pageMenu.append(pageSummary,pageOptions);$('background-menu').before(pageMenu);
    pageMenu.addEventListener('toggle',()=>{if(!pageMenu.open)return;const n=current();$('move-page-before').disabled=!n||n.pageIndex===0;$('move-page-after').disabled=!n||n.pageIndex===n.pages.length-1;});
    pageOptions.addEventListener('click',e=>{if(e.target.closest('button'))pageMenu.open=false;});
    dock.append(controls);$('editor').before(dock);
    const newGroup=document.createElement('div');newGroup.className='new-note-split';
    const newMenu=document.createElement('details');newMenu.className='workspace-menu';newMenu.id='new-note-menu';
    const newArrow=document.createElement('summary');newArrow.textContent='▼';newArrow.setAttribute('aria-label','新規作成の種類を選択');
    const newOptions=document.createElement('div');newOptions.className='workspace-menu-panel';
    for(const [kind,label] of [['note','新規メモ'],['todo','新規ToDo'],['shopping','新規チェックリスト'],['calendar','新規カレンダー']]){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{newMenu.open=false;createNew(kind);};newOptions.append(b);}
    newMenu.append(newArrow,newOptions);$('open-sidebar').after(newGroup);newGroup.append($('quick-note'),newMenu);

    const storage=document.createElement('div');storage.className='storage-actions';storage.append($('saved-state'),$('recognition-menu'));document.querySelector('.top-actions').append(storage,$('note-actions'),$('quick-settings'));
    document.querySelector('.editor-heading').append(document.querySelector('.history-actions'));
    $('saved-state').textContent='端末保存済';$('saved-state').title='この端末への保存状態です。クラウド同期の状態は左下に表示します。';
    installEraserCursor();installRecognitionTabs();dock.prepend(document.querySelector('.editor-heading'));document.body.classList.add('compact-chrome');
    const phone=document.createElement('button');phone.textContent='スマホ表示';phone.type='button';phone.id='phone-display';row.append(phone);
    const narrow=matchMedia('(max-width:600px)');
    let phoneOverride=window.TTStorage.getItem('tt_phone_display');
    const applyPhone=()=>{
      const phoneOn=phoneOverride===null?narrow.matches:phoneOverride==='1';
      document.body.classList.toggle('phone-display',phoneOn);phone.setAttribute('aria-pressed',String(phoneOn));
      placeObjectEditMenu();
      updateInputMode();resizeForViewport();
    };
    narrow.addEventListener('change',()=>{if(phoneOverride===null)applyPhone();});
    phone.onclick=()=>{
      phoneOverride=document.body.classList.contains('phone-display')?'0':'1';
      try{window.TTStorage.setItem('tt_phone_display',phoneOverride);}catch{}
      applyPhone();
    };
    applyPhone();
  }

  function installRecognitionTabs(){
    const storage=document.querySelector('.storage-actions');storage.append($('quick-sync'));
    const tabs=document.createElement('div');tabs.className='recognition-tabs';tabs.setAttribute('aria-label','認識画面');
    for(const [id,label] of [['tab-handwriting','手書き文字認識'],['tab-audio','音声文字起こし']]){const b=$(id);b.textContent=label;b.className='recognition-tab';tabs.append(b);}
    const history=document.querySelector('.history-actions');history.before(tabs);
    for(const [id,forward] of [['undo-btn',false],['redo-btn',true]])writingTools.historyButton($(id),forward);
    const settings=$('settings-dialog').querySelector('.dialog-body');const advanced=document.createElement('details');advanced.className='settings-section';const summary=document.createElement('summary');summary.textContent='文字認識の詳細・端末内OCR';advanced.append(summary,$('ocr-panel'),$('recognize-page'));settings.append(advanced);
    $('handwriting-panel').insertBefore($('ocr-progress'),$('handwriting-results'));$('ocr-progress').after($('ocr-cancel'));
    $('audio-settings').hidden=true;$('audio-ready-state').hidden=true;
    const recordGroup=document.querySelector('.record-split');recordGroup.before($('record-button'));recordGroup.hidden=true;
    $('recognition-menu').hidden=true;
    const manage=$('manage-handwriting-settings');manage.textContent='OCR.spaceの設定';manage.onclick=()=>{openOCRSettings();$('ocrspace-key').closest('section').scrollIntoView({block:'start'});};
    const gemini=document.createElement('button');gemini.className='secondary-small';gemini.textContent='Geminiの手書き認識設定';gemini.onclick=()=>{openOCRSettings();$('gemini-key').closest('section').scrollIntoView({block:'start'});};manage.after(gemini);
    updateSyncButton();
  }
  let eraserCursor=null;
  function hideEraserCursor(){if(eraserCursor)eraserCursor.hidden=true;}
  function installEraserCursor(){eraserCursor=document.createElement('div');eraserCursor.id='eraser-cursor';eraserCursor.hidden=true;eraserCursor.setAttribute('aria-hidden','true');document.body.append(eraserCursor);const c=$('ink-canvas');const move=e=>{if(tool!=='eraser'||pinchControl?.active()||e.pointerType==='touch'||(e.pointerType==='mouse'&&$('pen-only').checked)){hideEraserCursor();return;}eraserCursor.hidden=false;eraserCursor.style.transform='translate3d('+e.clientX+'px,'+e.clientY+'px,0)';};c.addEventListener('pointerdown',move);c.addEventListener('pointermove',move);for(const type of ['pointerleave','pointercancel','pointerup','lostpointercapture'])c.addEventListener(type,hideEraserCursor);window.addEventListener('blur',hideEraserCursor);$('editor').addEventListener('scroll',hideEraserCursor,{passive:true});}
  function resetNoteList(){
    $('search').value='';selectedFolder='';listMode='time';window.TTStorage.setItem('suminote_list_mode',listMode);
    noteSelection?.reset();listFilters?.reset();openSidebar();$('note-list').scrollTop=0;
    renderRecognition();if(!drawing)renderPage();toast('検索・期間・フォルダ・選択を解除しました');
  }
  function openBackgroundText(){
    const n=current();if(!n)return;finishSheetText();let dialog=$('background-text-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='background-text-dialog';dialog.className='background-text-dialog';document.body.append(dialog);}dialog.replaceChildren();const heading=document.createElement('h2');heading.textContent='背景資料のテキスト';const close=document.createElement('button');close.textContent='閉じる';close.onclick=()=>dialog.close();dialog.append(heading,close);for(const [i,p] of n.pages.entries()){if(!p.background)continue;const h=document.createElement('h3');h.textContent=(i+1)+'ページ';const area=document.createElement('textarea');area.readOnly=true;area.value=p.background.text||'';area.placeholder='文字情報がありません。写真・スキャンPDFは文字認識が必要です。';area.setAttribute('aria-label',(i+1)+'ページの背景テキスト');const select=document.createElement('button');select.textContent='全選択';select.onclick=()=>{area.focus();area.select();};const copy=document.createElement('button');copy.textContent='コピー';copy.onclick=async()=>{try{await navigator.clipboard.writeText(area.value);toast('コピーしました');}catch{area.focus();area.select();toast('選択した文字をコピーしてください');}};const matches=document.createElement('p');R.highlight(matches,p.background.text||'',$('search').value);matches.hidden=!$('search').value;dialog.append(h,area,select,copy,matches);}const hint=document.createElement('p');hint.textContent='資料から抽出したテキストです。トリミング前の内容を含みます。範囲を選択してコピーできます。';dialog.append(hint);dialog.showModal();
  }
  let bulletChoice=null,checkboxTap=null;
  function installBullets(){
    const menu=document.createElement('details');menu.className='workspace-menu bullet-menu';
    const summary=document.createElement('summary');summary.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5H22M8 12H22M8 19H22"/><circle cx="3" cy="5" r="1"/><circle cx="3" cy="12" r="1"/><circle cx="3" cy="19" r="1"/></svg><span>▼</span>';summary.title='箇条書き・行頭文字ライブラリ';summary.setAttribute('aria-label',summary.title);menu.append(summary);let textTarget=null;menu.addEventListener('pointerdown',()=>{window.TTBody?.remember();const area=$('sheet-text-editor')?.querySelector('textarea');if(area)textTarget={area,start:area.selectionStart,end:area.selectionEnd};});
    const choices=document.createElement('div');choices.className='workspace-menu-panel bullet-library';const heading=document.createElement('strong');heading.textContent='行頭文字ライブラリ';choices.append(heading);menu.append(choices);
    for(const [kind,label] of [['none','なし'],['dot','・'],['circle-open','◯'],['square-open','▢'],['diamond-open','◇'],['check','☐'],['arrow','→'],['circle','●'],['square','■'],['diamond','◆'],['tick','✓'],['star','✧'],['plus','＋']]){
      const b=document.createElement('button');b.type='button';b.textContent=label;b.title=kind==='check'?'チェックボックス':label;b.setAttribute('aria-label',b.title);b.onclick=()=>{
        menu.open=false;bulletChoice=null;
        const symbol={check:'☐',dot:'・',square:'■','square-open':'▢','circle-open':'◯',circle:'●','diamond-open':'◇',diamond:'◆',arrow:'→',tick:'✓',star:'✧',none:''}[kind];
        if(window.TTBody?.bullet(symbol))return;
        const area=textTarget?.area;
        if(area?.isConnected){const plan=window.TTBody.bulletPlan(area.value,textTarget.start,symbol);area.setRangeText(plan.text,plan.start,plan.end,'preserve');area.oninput?.();area.focus({preventScroll:true});const caret=Math.max(plan.start+plan.text.length,textTarget.start+plan.delta);area.setSelectionRange(caret,caret);textTarget=null;return;}
        if(editingMode!=='ink')setTab('ink');setTool('body');openSheetText([40,0],true);
        if(!window.TTBody?.bullet(symbol))toast('文字入力欄を選択してから、箇条書きを挿入してください');
      };choices.append(b);
    }
    document.querySelector('.image-source-menu').after(menu);
    const canvas=$('ink-canvas');
    canvas.addEventListener('pointerdown',e=>{
      if(todoInput||e.button>0||textBoxDraw||shapeTools.includes(tool))return;
      const point=getCanvasCoords(e);
      if(bulletChoice){e.preventDefault();e.stopImmediatePropagation();beforeContentChange();const p=notePage();p.texts||=[];p.texts.push({id:'tt-bullet-'+bulletChoice+'-'+uid(),text:bulletChoice==='check'?'☐':'',x:point[0],y:point[1],width:24,size:24,color:inkColor});bulletChoice=null;scheduleSave(current());renderPage();return;}
      const t=notePage()?.texts?.find(t=>t.id.startsWith('tt-bullet-check-')&&point[0]>=t.x-4&&point[0]<=t.x+t.size+4&&point[1]>=t.y-4&&point[1]<=t.y+t.size+4);
      if(t&&!['eraser','range','lasso'].includes(tool)){checkboxTap={id:e.pointerId,t,x:e.clientX,y:e.clientY};e.preventDefault();e.stopImmediatePropagation();canvas.setPointerCapture(e.pointerId);}
    },true);
    const release=e=>{if(checkboxTap?.id!==e.pointerId)return;const hit=checkboxTap;checkboxTap=null;if(e.type==='pointerup'&&Math.hypot(e.clientX-hit.x,e.clientY-hit.y)<7){beforeContentChange();hit.t.text=hit.t.text==='☑'?'☐':'☑';scheduleSave(current());renderPage();}};
    canvas.addEventListener('pointerup',release,true);canvas.addEventListener('pointercancel',release,true);
    window.addEventListener('keydown',e=>{if(e.key==='Escape'){bulletChoice=null;checkboxTap=null;}});
  }
  function saveObjectChanges(n=current()){scheduleSave(n);applyCanvas();}
  function bindUI(){listFilters=window.TTFilters.init({render:renderList,folders,path:folderPath});noteSelection=window.TTEditing.initList({render:renderList,folders,path:folderPath,batch:batchNotes});contentClipboard=window.TTEditing.initCanvas({beginPages:()=>pageFlow?.beginMultiPage(),surfaces:()=>pageFlow?.surfaces()||[],scrollHost:()=>pageFlow?.scrollHost(),movePage:async(sourceId,targetId,data,anchor,point)=>{const n=current(),draft=window.TTEditing.moveAcrossPages(n,sourceId,targetId,data,anchor,point,$('ink-canvas').getContext('2d'));await commitPageDraft(n,draft);},draw:drawStroke,images:()=>M?.layerImages(notePage()),previewStart:keys=>{selectionPreviewKeys=new Set(keys);renderPage();},previewEnd:()=>{selectionPreviewKeys=null;},editImage:object=>M?.editImage(object),page:notePage,current,geometry,begin:()=>{window.TTTextSelection?.close();todoInput=false;taskLists?.render('ink');if(editingMode!=='ink')setTab('ink');updateInputMode();},finish:finishSheetText,canBegin:()=>!drawing,scroll:(dx,dy)=>{const editor=$('editor');editor.scrollTop+=dy;const flow=$('page-flow');(flow?.className==='horizontal'?flow:editor).scrollLeft+=dx;},editTable:openTableEditor,editText:text=>{setTool('text');openSheetText([text.x,text.y],false,text.id);},pauseSync:()=>{lastInkAt=now();syncAbort?.abort();},changed:updateInputMode,before:beforeContentChange,save:()=>saveObjectChanges(),refresh:()=>{renderPage();updateUndoUI();},uid,toast});window.SumiObjects?.init({current,beforeEdit:finishSheetText,capture:captureContentChange,save:saveObjectChanges,refresh:renderPage});M?.init({commitDraft:commitPageDraft,revealDocuments:()=>pageFlow?.reveal(),beforeMedia:()=>finishSheetText(true),switchPage,refreshLayers:()=>renderPage(true,true),openAudio:()=>setTab('audio'),transcribing:id=>transcription?.assetId===id,recordingsRendered:updateRecordingActions,liveTranscriptSaved:(n,a,t)=>{selectTranscript(n.id,a.id,t.id);renderRecognition();},transcribe:(n,a)=>{setTab('audio');startTranscription(n,a);},current,find:id=>notes.get(id),save:async n=>{const stamp=n.updatedAt=Math.max(now(),(n.updatedAt||0)+1);await dbWriteMany([n]);noteEditedHere(n);pendingSyncIds.add(n.id);if(n.updatedAt===stamp)dirtyNotes.delete(n.id);setSaved(dirtyNotes.size>0);renderList();startScreen?.refresh();renderRecognition();requestSync(1500);},saveFile,pdf:n=>C.pdf(n,drawStroke,()=>{}),beforePageEdit:beforeContentChange,selectObjects:ids=>contentClipboard.selectObjects(ids),addPages:(n,pages,oneNote)=>{
      finishSheetText(true);
      if(oneNote&&blankSharedPaper(n)){const original=n.pages;n.pages=pages;n.pageIndex=0;return ()=>{n.pages=original;n.pageIndex=0}}
      const index=n.pages.length,previousPage=n.pageIndex,key=n.id+':'+pages[0].id;
      insertPagesWithHistory(n,pages,index,300);
      return ()=>{n.pages.splice(index,pages.length);n.pageIndex=previousPage;undoHistory.delete(key);redoHistory.delete(key);};
    },refresh:()=>{setTab('ink');updatePageUI();renderPage();}});bindCanvas();bindFolders();bindOCR();bindRecognition();closeSidebar();
    const searchHelp=window.TTStylus?.keyboardHelp();if(searchHelp)$('search').closest('.search-box')?.after(searchHelp);$('search').inputMode='search';
    $('quick-note').addEventListener('click',createNew);$('new-note').addEventListener('click',createNew);$('duplicate-note').addEventListener('click',duplicateNote);$('delete-note').addEventListener('click',deleteNote);$('search').addEventListener('input',()=>{renderList();renderRecognition();renderPage();});$('clear-search').addEventListener('click',()=>{$('search').value='';renderList();renderRecognition();renderPage()});$('open-sidebar').addEventListener('click',()=>{if(document.body.classList.contains('sidebar-collapsed'))openSidebar();else closeSidebar();});$('close-sidebar').addEventListener('click',closeSidebar);$('sidebar-shade').addEventListener('click',closeSidebar);
    let titleComposing=false;$('note-title').addEventListener('compositionstart',()=>titleComposing=true);$('note-title').addEventListener('compositionend',()=>titleComposing=false);$('note-title').addEventListener('keydown',e=>{if(e.key==='Enter'&&!imeActive(e,titleComposing)){e.preventDefault();$('note-title').blur();flushChanges();}});
    $('note-title').addEventListener('change',()=>applyNoteTitle($('note-title').value));$('note-title').addEventListener('input',()=>{const n=current();if(!n)return;n.title=$('note-title').value.trim()?$('note-title').value:uniqueTitle(provisionalTitle(n.createdAt),n.id);$('current-crumb').textContent=safeTitle(n);scheduleSave(n)});$('note-text').addEventListener('input',()=>{const n=current();if(!n)return;n.body=$('note-text').value;scheduleSave(n);updateWordCount()});$('tab-text').addEventListener('click',()=>setTab('text'));$('tab-ink').addEventListener('click',()=>setTab('ink'));$('tab-mixed').addEventListener('click',()=>setTab('mixed'));$('tab-handwriting').addEventListener('click',()=>setTab('handwriting'));$('tab-audio').addEventListener('click',()=>setTab('audio'));
    $('tool-pen').addEventListener('click',()=>setTool('pen'));$('tool-marker').addEventListener('click',()=>setTool('marker'));$('tool-eraser').addEventListener('click',()=>setTool('eraser'));$('tool-range').addEventListener('click',()=>setTool('range'));document.addEventListener('keydown',cancelObjectInsertion);
    $('pen-size').addEventListener('change',e=>{size=Number(e.target.value);if(tool in toolSizes){toolSizes[tool]=size;window.dispatchEvent(new CustomEvent('tt-writing-width',{detail:{kind:tool}}))}});bindWritingSettings();
    pageFlow=window.TTPageFlow.init({current,draw:drawStroke,removeBreak:removePageBreakAt,tapBusy:()=>!!drawing||!!panStart||!!pinchControl?.active()||!!contentClipboard?.busy()||!!(window.TTRowEdit?.active()||window.TTTextSelection?.active()),busy:()=>!!startScreen?.active()||!!drawing||!!panStart||!!pinchControl?.active()||!!contentClipboard?.busy()||!!(window.TTRowEdit?.active()||window.TTTextSelection?.active())||now()-lastInkAt<1200,finish:finishSheetText,resize:()=>{applyCanvas();renderPage();},switch:switchPage,add:addPage});
    viewState=window.TTViewState?.init({current,syncNote:n=>!pristineStarter(n),deleted:id=>notes.get(id)?.deleted===true,editor:$('editor'),surfaces:()=>pageFlow.surfaces(),scrollHost:()=>pageFlow.scrollHost(),reveal:()=>pageFlow.reveal(),hidden:()=>!!startScreen?.active(),enabled:()=> (autoSync||manualSync)&&navigator.onLine!==false&&!window.SumiOffline?.localOnly,changed:()=>updateSyncButton()});
    pinchControl=window.TTPinch.init({scrollHost:paperScrollHost,fingerPan:()=>fingerScroll&&!todoInput&&!contentClipboard?.active(),penDown:()=>!!drawing&&activePointerType==='pen',zoom:()=>canvasSettings(notePage()).zoom,cancel:()=>{flushFingerPan();stopScrollMomentum();syncAbort?.abort();finishSheetText();contentClipboard?.cancelGesture();resetTextGesture();touchScroll=null;clearPaperPan();if(drawing){const d=drawing;drawing=null;d.preview?.remove();if(shapeFrame){cancelAnimationFrame(shapeFrame);shapeFrame=0;}if(d.eraser&&d.history&&notePage())notePage().strokes=d.history.strokes;renderPage();}inkRect=null;inkGeometry=null;},apply:zoom=>{const p=notePage();if(!p)return;setMemoZoom(zoom,'manual',true);}});
    window.addEventListener('blur',()=>{clearPaperPan();if(drawing)onPointerUp({pointerId:drawing.pointerId,type:'pointercancel'});resetTextGesture();});
    const penTyping=()=>editingMode==='ink'&&!todoInput&&!drawing&&!panMode&&['pen','pencil','marker'].includes(tool)&&current()&&!current().deleted&&!calPage()&&!document.body.classList.contains('start-screen-open')&&!document.querySelector('dialog[open]');
    function typeWithPen(){
      if(!penTyping())return;
      const end=C.bodyText(notePage())?.text.length||0;
      if(!sheetEditing)openSheetText([40,0],true,undefined,{selection:{start:end,end}});
      window.TTBody?.focus();
    }
    const kb=document.createElement('button');kb.type='button';kb.className='secondary-small';kb.style.cssText='font-size:17px;padding:0 5px;min-width:30px';kb.textContent='⌨';kb.title='ペンのまま本文入力';kb.setAttribute('aria-label',kb.title);
    kb.onclick=typeWithPen;$('pen-size').parentElement.after(kb);
    document.addEventListener('keydown',e=>{
      if(e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey||e.target.closest('input,textarea,select,[contenteditable],dialog')||!penTyping()||sheetEditing)return;
      if(e.key==='Process'||e.keyCode===229){typeWithPen();return}
      if(e.key.length!==1||e.key===' ')return;
      typeWithPen();
      if(document.activeElement?.classList.contains('body-rich')){e.preventDefault();document.execCommand('insertText',false,e.key)}
    });
    document.addEventListener('pointerdown',e=>{
      if(e.pointerType==='pen'&&sheetEditing?.id===C.bodyId&&e.target.closest('#paper')&&!e.target.closest('button,input,select')&&penTyping()){
        e.stopPropagation();onPointerDown(e);
      }
    },true);
    const canvas=$('ink-canvas');canvas.addEventListener('pointerdown',onPointerDown);canvas.addEventListener('pointermove',onPointerMove);canvas.addEventListener('pointerup',onPointerUp);canvas.addEventListener('pointercancel',onPointerUp);canvas.addEventListener('lostpointercapture',onPointerUp);
    canvas.addEventListener('touchstart',onPaperTouch,{passive:false});
    canvas.addEventListener('touchmove',onPaperTouch,{passive:false});
    for(const event of ['touchend','touchcancel'])canvas.addEventListener(event,endPaperTouch,{passive:true});
    try{fingerScroll=window.TTStorage.getItem('tt_finger_scroll')!=='false';$('pen-only').checked=window.TTStorage.getItem('tt_pen_only')!=='false';}catch{}
    const paintInputPreferences=()=>{$('finger-scroll').setAttribute('aria-pressed',String(fingerScroll));$('finger-scroll').textContent='1本指スクロール '+(fingerScroll?'ON':'OFF');updatePencilHint();};paintInputPreferences();
    $('editor').addEventListener('pointerdown',stopScrollMomentum,{passive:true});
    $('editor').addEventListener('wheel',stopScrollMomentum,{passive:true});
    window.addEventListener('blur',stopScrollMomentum);
    $('finger-scroll').addEventListener('click',()=>{fingerScroll=!fingerScroll;try{window.TTStorage.setItem('tt_finger_scroll',String(fingerScroll));}catch{}touchScroll=null;$('finger-scroll').setAttribute('aria-pressed',String(fingerScroll));$('finger-scroll').textContent='1本指スクロール '+(fingerScroll?'ON':'OFF');updatePencilHint();});
    $('pen-only').addEventListener('change',()=>{try{window.TTStorage.setItem('tt_pen_only',String($('pen-only').checked));}catch{}touchScroll=null;updatePencilHint();});
    $('undo-btn').addEventListener('click',undoInk);$('redo-btn').addEventListener('click',redoInk);
    $('prev-page').addEventListener('click',()=>switchPage(current().pageIndex-1));$('next-page').addEventListener('click',()=>switchPage(current().pageIndex+1));$('add-page').addEventListener('click',addPage);$('delete-page').addEventListener('click',()=>organizePages(null,'delete'));
    $('settings-btn').addEventListener('click',openGeneralSettings);$('close-settings').addEventListener('click',()=>$('settings-dialog').close());$('settings-dialog').addEventListener('click',e=>{if(e.target===$('settings-dialog'))$('settings-dialog').close()});
    $('export-json').addEventListener('click',exportBackup);$('import-btn').addEventListener('click',()=>$('import-file').click());$('import-file').addEventListener('change',async e=>{const f=e.target.files[0];if(f)await importBackup(f);e.target.value=''});
    const conflictsButton=document.createElement('button');conflictsButton.id='sync-conflicts';conflictsButton.className='secondary-small';conflictsButton.hidden=true;conflictsButton.onclick=showSyncConflicts;document.querySelector('#sidebar .sidebar-foot').prepend(conflictsButton);
    const autoLabel=document.createElement('label'),autoToggle=document.createElement('input'),autoHelp=document.createElement('p');autoToggle.type='checkbox';autoToggle.checked=autoSync;autoLabel.append(autoToggle,document.createTextNode(' 自動同期：この端末のメモ・編集を他の端末に反映'));autoHelp.className='feedback';autoHelp.textContent='使用する各端末でONにしてください。端末への保存後に送信し、他の端末では起動時・画面復帰時・使用中の定期確認で受信します。通信がない間は端末に保存し、接続後に同期します。';autoToggle.onchange=()=>{autoSync=autoToggle.checked;window.TTStorage.setItem('tt_auto_sync',String(autoSync));if(autoSync)requestSync(100);else{clearTimeout(syncTimer);requestSync.due=0;manualSync=false;syncAbort?.abort();}};$('sync-now-btn').before(autoLabel,autoHelp);
    const deletionSetting=document.createElement('label'),deletionToggle=document.createElement('input');deletionToggle.type='checkbox';deletionToggle.checked=syncDeletions;deletionSetting.append(deletionToggle,document.createTextNode(' この端末で削除したメモを他の端末でも削除する'));const deletionHelp=document.createElement('p');deletionHelp.className='feedback';deletionHelp.textContent='ON：次回同期時にクラウド・他の端末へ削除を反映します。編集中の内容と競合する場合は同期の確認で解決してください。OFF：この端末の一覧だけから除き、データは残します。設定は端末ごとに保存し、変更後の削除から適用します。';const restoreHidden=document.createElement('button');restoreHidden.type='button';restoreHidden.className='secondary-small';restoreHidden.textContent='この端末だけで除いたメモを再表示';restoreHidden.onclick=()=>{hiddenHere.clear();window.TTStorage.removeItem('tt_hidden_here');renderList();toast('再表示しました');};deletionToggle.onchange=()=>{syncDeletions=deletionToggle.checked;window.TTStorage.setItem('tt_sync_deletions',String(syncDeletions));};$('sync-now-btn').before(deletionSetting,deletionHelp,restoreHidden);
    $('sync-now-btn').addEventListener('click',()=>syncFromButton());
    $('persist-btn').addEventListener('click',async()=>{if(!navigator.storage?.persist){$('persist-feedback').textContent='このブラウザは保存保護の要求に対応していません。';return}const success=await navigator.storage.persist();$('persist-feedback').textContent=success?'保存保護が許可されています。':'許可されませんでした。定期的にバックアップを行ってください。';});
    document.addEventListener('keydown',e=>{
      if(e.defaultPrevented||imeActive(e))return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='n'){e.preventDefault();createNew();}
      if(editingMode!=='text'&&!document.activeElement?.isContentEditable&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName))handleHistoryCommand(e);
    });
    window.visualViewport?.addEventListener('resize',()=>{if(!sheetEditing)return;requestAnimationFrame(()=>{const area=$('sheet-text-editor')?.querySelector('textarea,.body-rich');if(!area||document.activeElement!==area)return;const r=area.getBoundingClientRect(),v=window.visualViewport,bottom=v.offsetTop+v.height-32;if(r.top>bottom-64)$('editor').scrollTop+=r.top-(bottom-64);});});
    window.addEventListener('resize',resizeForViewport,{passive:true});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')requestSync(500);else flushChanges().then(()=>requestSync(0)).catch(console.error)});window.addEventListener('pagehide',()=>{flushChanges().catch(console.error)});window.addEventListener('focus',()=>requestSync(500));
    if('ResizeObserver'in window){const paperObserver=new ResizeObserver(resizeForViewport);paperObserver.observe($('paper'));paperObserver.observe($('editor'));}
    setInterval(()=>{if(autoSync&&navigator.onLine&&!document.hidden&&window.TTDrive?.connected()&&document.getElementById('tt-planner')?.open)requestSync(0)},10000);setInterval(()=>{if(autoSync&&navigator.onLine&&!document.hidden&&window.TTDrive?.connected())syncCloud()},30000);window.addEventListener('online',()=>requestSync(800));
  }
  async function openLaunchShortcut(){
    const url=new URL(location.href),action=url.searchParams.get('launch');
    if(!['new-note','today-todo'].includes(action))return;
    url.searchParams.delete('launch');history.replaceState(history.state,'',url.pathname+url.search+url.hash);
    if(action==='new-note'){await createNew();chooseInputMode(isIPad?'pen':'text');document.activeElement?.blur();$('editor').scrollTop=0;return;}
    const d=new Date(),day=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    const matches=[...notes.values()].filter(n=>!n.deleted&&n.kind!=='folder'&&window.TTStart.noteKind(n)==='todo'&&String(n.title).startsWith(day)).sort((a,b)=>b.updatedAt-a.updatedAt);
    if(matches.length){if(!await selectNote(matches[0].id)||activeId!==matches[0].id)return;setTab('todo');$('editor').scrollTop=0;}else await createNew('todo');
  }
  function placeObjectEditMenu(){
    const objects=$('object-tools-row');if(!objects)return;
    const editMenu=$('content-actions-menu');
    const container=(document.body.classList.contains('phone-display')||globalThis.TTWideToolbar?.active())?$('content-object-tools'):objects;
    if(editMenu.parentElement===container)return;
    editMenu.open=false;
    container.append(editMenu);
  }
  function setInsertToolsOpen(open){
    const objects=$('object-tools-row');
    const restoreFocus=!open&&document.body.classList.contains('phone-objects-open')&&objects?.contains(document.activeElement);
    document.body.classList.toggle('phone-objects-open',open);
    $('phone-objects')?.setAttribute('aria-expanded',String(open));
    if(!open)for(const menu of objects?.querySelectorAll('details[open]')||[])menu.open=false;
    if(restoreFocus)$('phone-objects')?.focus({preventScroll:true});
  }
  function closeInsertToolsAfterCommand(event){
    if(!document.body.classList.contains('phone-objects-open'))return;
    const target=event.target.closest(event.type==='submit'?'form':'button');
    if(!target||target.disabled||(event.type==='click'&&target.form))return;
    // Commands close their own menu after acceptance; nested choices and invalid forms stay open.
    const menu=target.closest('details.workspace-menu');
    if(menu&&!menu.open)setInsertToolsOpen(false);
  }
  function installTextControls(){
    const finish=document.createElement('button');finish.id='body-input-done';finish.className='secondary-small';finish.textContent='入力完了';finish.type='button';finish.onclick=()=>{finishSheetText();document.activeElement?.blur();updateInputMode();};
    const finishActions=document.createElement('div');
    finishActions.className='input-finish-actions';
    const objectToggle=document.createElement('button');
    objectToggle.id='phone-objects';objectToggle.type='button';objectToggle.className='secondary-small';
    objectToggle.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="8" height="8" rx="1.6"/><circle cx="6" cy="18" r="4"/><path d="M17.5 13 22 21h-9zM17.5 2v8m-4-4h8"/></svg><span>挿入</span>';
    objectToggle.title='オブジェクトを挿入（文字枠・図形・表・画像・カレンダー）';
    objectToggle.setAttribute('aria-label',objectToggle.title);objectToggle.setAttribute('aria-controls','object-tools-row');objectToggle.setAttribute('aria-expanded','false');
    objectToggle.onclick=()=>setInsertToolsOpen(!document.body.classList.contains('phone-objects-open'));
    finishActions.append(objectToggle,document.querySelector('.history-actions'));
    const modes=document.querySelector('.input-mode-switch');
    modes.setAttribute('role','group');modes.setAttribute('aria-label','入力モード');
    const primaryActions=document.createElement('div');
    primaryActions.className='input-primary-actions';
    modes.before(primaryActions);
    const objectControl=document.createElement('div');objectControl.id='content-object-control';
    objectControl.append(contentClipboard.selectButton,$('content-selection-menu'));
    const objectTools=document.createElement('div');objectTools.id='content-object-tools';
    objectTools.setAttribute('role','group');objectTools.setAttribute('aria-label','オブジェクト選択');
    objectTools.append(objectControl,contentClipboard.doneButton);
    const toolGroups=document.createElement('div');toolGroups.className='input-tool-groups';
    const finishGroup=document.createElement('div');finishGroup.id='input-mode-finish';finishGroup.hidden=true;finishGroup.append(finish);
    modes.append(objectTools);toolGroups.append(modes,finishGroup);
    primaryActions.append(toolGroups,finishActions);
    const lines=document.createElement('details');lines.className='workspace-menu line-edit-menu';const summary=document.createElement('summary');summary.textContent='行編集▾';lines.append(summary);const panel=document.createElement('div');panel.className='workspace-menu-panel';lines.append(panel);for(const [key,label] of [['insert','行挿入'],['delete','行削除'],['cut','行切り取り'],['copy','行コピー'],['paste','行貼り付け']]){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{lines.open=false;if(!performLineAction(key))toast('文字入力で対象の行を選んでください');};panel.append(b);}const chooseRows=document.createElement('button');chooseRows.type='button';chooseRows.textContent='行を選択して編集…';chooseRows.onclick=()=>{lines.open=false;openRowSelection();};panel.prepend(chooseRows);const unbreak=document.createElement('button');unbreak.type='button';unbreak.textContent='改ページ解除（このページの前）';unbreak.onclick=()=>{lines.open=false;removeBodyPageBreak();};const normal=document.createElement('button');normal.id='line-normal-page';normal.textContent='通常ページに戻す';normal.onclick=()=>{lines.open=false;taskLists?.normalPage();};normal.hidden=true;panel.append(unbreak,normal);lines.addEventListener('pointerdown',()=>window.TTBody.remember(),true);const menus=document.createElement('div');menus.id='body-format-menus';menus.hidden=true;menus.append(document.querySelector('.bullet-menu'),lines);$('input-dock').append(menus);
    const text=$('tool-text'),wrapper=document.createElement('details');wrapper.className='workspace-menu textbox-menu';const head=document.createElement('summary');head.title='テキストボックスを描画';head.setAttribute('aria-label',head.title);head.className='tool-btn';head.innerHTML='<span class="tool-label object-tool-label"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" stroke-dasharray="2 2"/><path d="M7 17L12 7L17 17M9 13H15"/></svg><span>ﾃｷｽﾄ</span></span><span class="tool-dropdown" aria-hidden="true"><i class="tt-chevron"></i></span>';const options=document.createElement('div');options.className='workspace-menu-panel';wrapper.append(head,options);text.before(wrapper);text.hidden=true;for(const [mode,label] of [['horizontal-tb','横書きテキストボックスの描画'],['vertical-rl','縦書きテキストボックスの描画'],['callout','吹き出しの描画']]){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{wrapper.open=false;setTab('ink');setTool('text');textBoxMode=mode;textBoxDraw=true;toast('用紙をドラッグして'+(mode==='callout'?'吹き出し':'テキストボックス')+'を描画してください');};options.append(b);}
    const shapeLabel=$('shape-tools').querySelector('.tool-label');shapeLabel.classList.add('object-tool-label');shapeLabel.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="12" height="12" rx="1"/><circle cx="15" cy="15" r="6"/></svg><span>図形</span>';
    const imageSummary=document.querySelector('.image-source-menu>summary');imageSummary.innerHTML='<span class="tool-label object-tool-label"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8" cy="8" r="1.5"/><path d="M3 17l5-5 4 4 4-6 5 7"/></svg><span>図挿入</span></span><span class="tool-dropdown" aria-hidden="true"><i class="tt-chevron"></i></span>';
    const toolbar=document.querySelector('.ink-toolbar'),penRow=toolbar.querySelector('.tool-group');penRow.classList.add('pen-controls-row');penRow.setAttribute('aria-label','ペン・消しゴムと色・太さ');
    const objects=document.createElement('div');objects.id='object-tools-row';objects.className='tool-group object-tools-row';objects.setAttribute('aria-label','オブジェクトの挿入と操作');const tableMenu=window.TTTables.menu({place:openTablePlacement,tables:()=>notePage()?.objects?.filter(o=>o.kind==='table')||[],edit:openTableEditor});
    imageSummary.setAttribute('aria-label','図挿入');
    for(const [menu,label] of [[wrapper,'ﾃｷｽﾄ'],[$('shape-tools'),'図形'],[tableMenu,'表'],[imageSummary.parentElement,'画像']]){
      menu.querySelector('.object-tool-label>span').dataset.compactLabel=label;
    }
    objects.append(wrapper,text,$('shape-tools'),tableMenu,imageSummary.parentElement);
    const cal=document.createElement('button');cal.type='button';cal.className='secondary-small';cal.textContent='カレンダー';cal.title='カレンダーを挿入';cal.setAttribute('aria-label',cal.title);if(matchMedia('(max-width: 640px)').matches){cal.textContent='📅';cal.style.padding='3px'}cal.onclick=()=>calendarDialog(false);objects.append(cal);
    objects.addEventListener('click',closeInsertToolsAfterCommand);
    objects.addEventListener('submit',closeInsertToolsAfterCommand);
    penRow.append(toolbar.querySelector('.color-group'),$('pen-size').closest('.size-label'));
    $('input-dock').append(objects);
    placeObjectEditMenu();updateInputMode();
    for(const element of toolbar.querySelectorAll(':scope > .tool-divider,:scope > .tool-spacer'))element.remove();
    toolbar.querySelector('.toolbar-right').classList.add('hidden');
    const defaults=document.createElement('fieldset');defaults.className='text-defaults';defaults.innerHTML='<legend>デフォルト文字設定</legend><label>大きさ <select id="default-text-size"></select></label><label>種類 <select id="default-text-font"><option value="sans-serif">ゴシック体</option><option value="serif">明朝体</option><option value="monospace">等幅</option></select></label><label>色 <input type="color" id="default-text-color"></label><p>このページで新しく作る本文・テキストボックスに適用します。</p>';$('canvas-dialog').querySelector('.dialog-body').append(defaults);for(const value of [18,22,26,32,36,48,60,72]){const option=document.createElement('option');option.value=value;option.textContent=value+'px';$('default-text-size').append(option);}
    const fill=()=>{const style=canvasSettings(notePage()).textDefaults||{size:26,color:'#263a51',fontFamily:'sans-serif'};$('default-text-size').value=String(style.size);$('default-text-font').value=style.fontFamily||'sans-serif';$('default-text-color').value=style.color;};$('canvas-options').addEventListener('click',fill);
  }
  function paperListLines(){const page=notePage(),n=current();if(!page||!n)return false;return !C.bodyText(page)?.text?.trim()&&Object.values(n?.lists||{}).some(items=>items.some(item=>item.pageId===page?.id));}
  function performLineAction(key){
    if(['cut','copy','paste','delete'].includes(key)&&window.TTRowEdit?.perform(key))return true;
    if(todoInput)return taskLists?.lineAction(key);
    if(paperListLines()){
      finishSheetText(true);const done=taskLists?.lineAction(key,true);updateInputMode();return done;
    }
    ensureBodyEditing();return window.TTBody.lineAction(key);
  }
  function installTextActions(){
    const home=$('body-format-menus');if(!home)return;
    const add=(label,cls,title,action)=>{const button=document.createElement('button');button.type='button';button.className='secondary-small '+cls;button.textContent=label;button.title=title;button.onpointerdown=e=>{window.TTBody.remember();e.preventDefault();};button.onclick=action;home.append(button);};
    add('文字選択','text-selection-button','ページをまたいで文字を選択・編集',openTextSelection);
    add('リンク','text-link-button','選択した文字のリンクを挿入・変更・解除',()=>{
      ensureBodyEditing();const info=window.TTLinks.info();if(!info){toast('文字変換を確定してから操作してください');return;}
      window.TTLinks.dialog({...info,apply:(href,label)=>window.TTLinks.change(info,href,label),remove:()=>window.TTLinks.change(info,'',info.text,true)});
    });
  }
  function openTextSelection(options={}){
    if(window.TTTextSelection?.active()){window.TTTextSelection.close();return;}const note=current(),page=notePage();if(!note||!page)return;
    const checkpoint=window.TTBody.checkpoint();if(sheetEditing&&!checkpoint){toast('文字変換を確定してから選択してください');return;}
    finishSheetText(true);window.TTRowEdit?.close();contentClipboard?.close();lastInkAt=now();syncAbort?.abort();
    window.TTTextSelection.open({note,current,editor:$('editor'),dock:$('input-dock'),context:$('ink-canvas').getContext('2d'),uid,
      inlineCommit:commitInlineTextDraft,resume:resumeBodyAt,drag:options.drag,beginPages:()=>pageFlow.beginMultiPage(),scrollHost:()=>pageFlow.scrollHost(),commit:commitPageDraft,notify:toast,
      selection:options.selection||(checkpoint?{start:{pageId:page.id,offset:checkpoint.selection.start},end:{pageId:page.id,offset:checkpoint.selection.end}}:undefined),
      pause:()=>{lastInkAt=now();syncAbort?.abort();},opened:updateInputMode,closed:updateInputMode});
  }
  function openRowSelection(){
    const note=current(),page=notePage();if(!note||!page)return;if(window.TTRowEdit?.active()){window.TTRowEdit.close();return;}window.TTTextSelection?.close();
    if(sheetEditing?.id===C.bodyId&&!window.TTBody.checkpoint()){toast('文字変換を確定してから選択してください');return;}
    const taskMode=todoInput||paperListLines();finishSheetText(true);contentClipboard?.close();lastInkAt=now();syncAbort?.abort();
    const R=window.TTRowEdit,ctx=$('ink-canvas').getContext('2d'),kind=taskMode?R.taskGrid(note,page).kind:'body',model=R.sheetModel(note,kind,ctx),revision=note.updatedAt,view=pageFlow?.beginMultiPage();
    const surfaces=(view?.surfaces||[{pageId:page.id,paper:$('paper'),geometry:()=>C.pageGeometry(page)}]).map(surface=>({...surface,rows:model.pages.find(p=>p.pageId===surface.pageId).rows}));
    R.open({rows:model.rows,kind,surfaces,editor:$('editor'),dock:$('input-dock'),viewport:()=>{const r=$('editor').getBoundingClientRect(),bottom=document.querySelector('.bottom-status-bar')?.getBoundingClientRect().top??r.bottom;return {left:r.left,right:r.right,top:r.top,bottom:Math.min(r.bottom,bottom)};},horizontal:()=>pageFlow?.scrollHost(),valid:()=>current()===note&&note.updatedAt===revision,pause:()=>{lastInkAt=now();syncAbort?.abort();},onClose:()=>{view?.close();updateInputMode();},capture:selected=>R.captureSheet(note,model,selected),apply:async(action,selected,at,payload,placement)=>{
      if(current()!==note||note.updatedAt!==revision)throw Error('メモが変わりました。開き直してください');
      const draft=R.editSheet(note,model,action,selected,at,payload,ctx,uid,placement);if(contentKey(note)===contentKey(draft))return;
      await commitPageDraft(note,draft);
    }});updateInputMode();
  }
  const previews=new Map();
  async function startPreview(page,active,meeting=false){
    const strokes=(page.strokes||[]).slice(0,100).map(stroke=>{
      const points=stroke.points;
      if(stroke.shapeStyle||points.length<=80)return stroke;
      const sample=[],step=Math.ceil(points.length/80);
      for(let i=0;i<points.length-1;i+=step)sample.push(points[i]);
      sample.push(points.at(-1));
      return {...stroke,points:sample};
    });
    const objects=(page.objects||[]).filter(o=>o.kind==='table').slice(0,2);
    const photo=!page.background&&(page.objects||[]).find(o=>o.asset);
    if(photo)objects.push(photo);
    const texts=(page.texts||[]).filter(t=>t.text).slice(0,6).map(t=>({...t,text:t.text.slice(0,360),runs:t.runs?.slice(0,40)}));
    const preview={...page,strokes,objects,texts};
    const key=photo||page.background?null:JSON.stringify([meeting,page.canvas,strokes,objects,texts]);
    if(key&&previews.get(page)?.key===key)return previews.get(page).image;
    let images;
    try{if(photo||page.background)images=await M?.pageImages(preview);}catch{}
    if(!active()||(!images&&!strokes.length&&!texts.length&&!objects.some(o=>o.kind==='table')))return;
    const g=C.geometry(page.canvas),height=Math.min(g.h,g.w*.66);
    const firstY=strokes[0]?.points[0]?.[1]??objects[0]?.y??g.y;
    const y=meeting&&strokes.length&&!page.background?Math.max(g.y,Math.min(...strokes.map(s=>s.points[0]?.[1]??firstY))-height*.07):texts.length||page.background||firstY<g.y+height?g.y:Math.max(g.y,firstY-height*.2);
    const image=await C.raster(preview,{x:g.x,y,w:g.w,h:height},drawStroke,images,520);
    if(image&&active()&&!photo&&!page.background&&key.length<200000){
      previews.set(page,{key,image});
      if(previews.size>16)previews.delete(previews.keys().next().value);
    }
    return image;
  }
  async function classifyNotes(ids,type){
    if(!['note','todo','shopping'].includes(type))return;
    if(drawing||pinchControl?.active()||contentClipboard?.busy())throw Error('入力を確定してから種類を変更してください');
    finishSheetText(true);await flushChanges();
    const targets=ids.map(id=>notes.get(id)).filter(n=>n&&!n.deleted&&n.kind!=='folder'&&window.TTStart.noteKind(n)!=='calendar');
    if(!targets.length){toast('変更できるNoteがありません');return}
    for(const n of targets){
      n.noteType=type;
      if(n.id===activeId){$('note-title').dataset.noteKind=type;if(type==='note'){setTab('ink',false);chooseInputMode('text');}else{n.listView=type;setTab(type);}}
      else if(type!=='note'){n.listView=type;saveInputMode(n,type);}
      else saveInputMode(n,'text');
      scheduleSave(n);
    }
    await flushChanges();renderList();startScreen?.refresh();requestSync(500);toast(targets.length+'件のNoteの種類を変更しました');
  }
  function installStartScreen(sidebarActions){
    const visible=id=>{const n=notes.get(id);return !!n&&!n.deleted&&n.kind!=='folder'&&!hiddenHere.has(id);};
    let previewQueue=Promise.resolve();
    startScreen=window.TTStart.init({
      plannerPreview:(id,canvas)=>previewQueue=previewQueue.catch(()=>{}).then(async()=>{
        if(!canvas.isConnected)return;
        const mod=await import('./planner.mjs?v=rc54');
        await new Promise(resolve=>requestAnimationFrame(()=>resolve()));
        if(canvas.isConnected&&canvas.getClientRects().length)return mod.previewPlanner(id,canvas,outlookView);
      }),
      planner:openPlannerUI,calendarPage:async(id,pageId)=>{
        if(await selectNote(id)){
          const index=notes.get(id)?.pages.findIndex(p=>p.id===pageId)
          if(index>=0)await switchPage(index)
        }
      },
      notes:()=>[...notes.values()].filter(n=>visible(n.id)),
      device:()=>visible(lastEditedHere)?{id:lastEditedHere,edited:true}:{id:window.TTStorage.getItem('suminote_active')||'',edited:false},
      cloud:()=>cloudRecent,
      title:safeTitle,date:formatDate,open:selectNote,activeId:()=>activeId,classify:classifyNotes,returnToList:()=>button.click(),create:createNew,settings:openGeneralSettings,rename:renameNote,batch:(ids,action,folder)=>action==='duplicate'?duplicateSelectedNotes(ids):batchNotes(ids,action,folder),
      preview:startPreview,merge:organizePages,notify:toast,folders,folderPath,manageFolders,createFolder:parentId=>openFolderEditor('',parentId),pair:ids=>noteReference?.openPair(ids),choosePair:()=>noteReference?.choosePair(),
    });
    const button=document.createElement('button');button.type='button';button.id='back-to-start';button.className='secondary-small';
    button.setAttribute('aria-label','スタート画面へ戻る');button.title='スタート画面へ戻る';
    button.innerHTML='<svg class="toolbar-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m3 11 9-7 9 7M5 10v10h5v-6h4v6h5V10"/></svg><span>スタート</span>';
    button.onclick=()=>{
      if(drawing||pinchControl?.active()||contentClipboard?.busy()||noteReference?.switching())return;
      clearPaperPan();stopScrollMomentum();finishSheetText(true);contentClipboard?.close();
      viewState?.pause();$('note-actions').open=false;closeSidebar();noteReference?.close();startScreen.open();requestSync(600);
    };
    sidebarActions.append(button);
    const quick=document.createElement('button');quick.type='button';quick.id='quick-note-switch';quick.className='secondary-small';quick.title='Note切替・一覧に戻る';quick.setAttribute('aria-label','Note切替');
    quick.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14M5 12h14M5 19h14M3 5h.1M3 12h.1M3 19h.1"/></svg><span>Note切替</span><small>▾</small>';
    quick.onclick=()=>{if(drawing||pinchControl?.active()||contentClipboard?.busy()||noteReference?.switching())return;finishSheetText(true);startScreen.quickOpen()};
    const back=document.createElement('button');
    back.type='button';back.id='return-note-list';back.className='secondary-small';
    back.textContent='‹ 一覧';back.title='元の一覧に戻る';back.setAttribute('aria-label',back.title);
    back.onclick=()=>button.click();
    $('note-title').before(back,quick);
  }

  function installNoteReference(sidebarActions){
    const wide=matchMedia('(min-width:760px)'),editor=$('editor'),workspace=editor.closest('.workspace');
    const make=(tag,className='',text='')=>Object.assign(document.createElement(tag),{className,textContent:text});
    const button=(label,action)=>Object.assign(make('button','secondary-small',label),{type:'button',onclick:action});
    const toggle=button('横並び',()=>{
      if(switching)return;
      if(opened){closeSidebar();close();}else choosePair();
    });
    toggle.id='note-reference-toggle';
    toggle.innerHTML='<svg class="toolbar-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M13 5v14M6 9h4m-4 4h4m6-4h2m-2 4h2"/></svg>';
    const toggleLabel=make('span','','横並び');toggle.append(toggleLabel);
    toggle.setAttribute('aria-controls','note-pane-left note-pane-right');toggle.setAttribute('aria-expanded','false');

    let opened=false,activePane=0,switching=false,renderToken=0,scrollFrame=0,shown=null;
    const views=new Map();
    const panes=['left','right'].map((side,index)=>{
      const label=index===0?'左':'右';
      const head=make('section','note-pane-heading');head.id='note-pane-'+side;head.hidden=true;
      head.setAttribute('aria-label',label+'のメモ');
      const activate=button(label+'を編集',()=>openNote(pane.id));
      activate.className='note-pane-activate';
      const notePicker=button('',()=>chooseNoteFromFolder(pane)),pagePicker=make('select');notePicker.classList.add('note-pane-picker');notePicker.setAttribute('aria-haspopup','dialog');
      notePicker.setAttribute('aria-label',label+'に表示するメモ');
      pagePicker.setAttribute('aria-label',label+'のページ');
      const noteChoice=make('div','note-pane-note-choice');noteChoice.append(notePicker);
      const zoom=make('div','note-pane-zoom');
      zoom.setAttribute('aria-label',label+'の拡大縮小');
      const minus=button('−',()=>changeZoom(pane,.8,'canvas-zoom-out'));
      const reset=button('100%',()=>changeZoom(pane,0,'canvas-home'));
      const plus=button('＋',()=>changeZoom(pane,1.25,'canvas-zoom-in'));
      minus.setAttribute('aria-label',label+'のメモを縮小');
      reset.setAttribute('aria-label',label+'のメモを横幅に合わせる');
      plus.setAttribute('aria-label',label+'のメモを拡大');
      zoom.append(minus,reset,plus);
      head.append(activate,noteChoice,pagePicker,zoom);
      const pane={side,label,index,id:'',head,activate,notePicker,pagePicker,minus,reset,plus};
      notePicker.onchange=()=>chooseNote(pane,notePicker.value);
      pagePicker.onchange=()=>choosePage(pane,pagePicker.value);
      return pane;
    });
    const activeSlot=()=>panes[activePane],inactiveSlot=()=>panes[1-activePane];
    const panel=make('aside','note-reference');panel.id='note-reference';panel.hidden=true;
    const controls=make('div','note-reference-controls');
    const swap=button('↔ 左右入替',()=>swapPanes());swap.id='note-reference-swap';swap.classList.add('note-pane-end-action');swap.setAttribute('aria-label','左右のメモを入れ替え');panes[0].head.append(swap);
    const exit=button('横並び終了',()=>close());exit.id='note-reference-exit';exit.classList.add('note-pane-end-action');exit.setAttribute('aria-label','横並びを終了');panes[1].head.append(exit);
    const area=make('textarea','note-reference-text');area.readOnly=true;area.hidden=true;
    area.placeholder='このページにコピーできる文字はありません。';
    area.setAttribute('aria-label','コピー用の本文');
    const view=make('div','note-reference-paper');
    const status=make('p','note-reference-status');status.setAttribute('role','status');
    const paperButton=button('紙面',()=>setView(false)),textButton=button('本文',()=>setView(true));
    const copyButton=button('本文をコピー',async()=>{
      const selection=area.hidden?'':area.value.slice(area.selectionStart,area.selectionEnd);
      try{await navigator.clipboard.writeText(selection||area.value);toast(selection?'選んだ文章をコピーしました':'表示中の本文をコピーしました');}
      catch{setView(true);area.focus();if(!selection)area.select();toast('本文を選択しました。端末のコピー操作でコピーできます');}
    });
    view.onclick=event=>{if(event.target===view.firstElementChild)openNote(inactiveSlot().id);};
    controls.append(paperButton,textButton,copyButton);
    panel.append(status,view,area,controls);
    workspace.append(...panes.map(pane=>pane.head),panel);
    sidebarActions.append(toggle);

    async function openPair(ids){
      if(!wide.matches){toast('横並びは横幅760px以上で利用できます。横画面でお試しください');return false;}if(switching||!canSwitch())return false;
      const pair=[...new Set(ids||[])].map(id=>notes.get(id)).filter(n=>n&&!n.deleted&&n.kind!=='folder'&&!hiddenHere.has(n.id));if(pair.length!==2){toast('異なるメモを2件選んでください');return false;}
      if(opened)close();finishSheetText(true);if((activeId!==pair[0].id||startScreen?.active())&&!await selectNote(pair[0].id))return false;
      panes[0].id=pair[0].id;panes[1].id=pair[1].id;activePane=0;open();window.TTWideToolbar?.set(true,false);updatePageUI();pageFlow?.render(true);requestAnimationFrame(()=>pageFlow?.reveal());return true;
    }
    function choosePair(){
      if(!wide.matches){toast('横並びは横画面で利用できます');return;}const available=availableNotes().sort((a,b)=>b.updatedAt-a.updatedAt),dialog=make('dialog','pair-picker-dialog'),form=make('form'),title=make('h2','','横並びにする2件を選択'),left=make('select'),right=make('select'),message=make('p','feedback');
      left.setAttribute('aria-label','左に表示するメモ');right.setAttribute('aria-label','右に表示するメモ');for(const n of available){left.append(option(n.id,safeTitle(n)));right.append(option(n.id,safeTitle(n)));}left.value=available[0]?.id||'';right.value=available[1]?.id||'';
      const apply=make('button','primary-small','指定した2件で横並び');apply.type='submit';const latest=button('最新の2件を横並び',async()=>{if(available.length<2){message.textContent='メモが2件必要です';return;}dialog.close();await openPair(available.slice(0,2).map(n=>n.id));});form.append(title,left,right,message,button('キャンセル',()=>dialog.close()),latest,apply);dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());form.onsubmit=async e=>{e.preventDefault();if(left.value===right.value){message.textContent='異なるメモを選択してください';return;}dialog.close();await openPair([left.value,right.value]);};dialog.showModal();
    }
    function stateFor(id){
      if(!views.has(id))views.set(id,{pageId:'',zoom:null,scroll:null,top:0,left:0,text:false});
      return views.get(id);
    }
    function paneContent(pane){
      const note=notes.get(pane.id);
      if(!note||note.deleted)return null;
      const state=stateFor(note.id),live=pane.index===activePane;
      const saved=live?null:savedView(note.id);
      const page=(live?note.pages[note.pageIndex]:note.pages.find(page=>page.id===(state.pageId||saved?.pageId)))||note.pages[note.pageIndex]||note.pages[0];
      if(!page)return null;
      const settings=canvasSettings(page);
      if(!live){
        const position=Array.isArray(saved?.pages)?saved.pages.find(item=>item?.id===page.id):null;
        if(position){
          settings.x=Number(position.x)||0;settings.y=Number(position.y)||0;
          settings.zoom=clip(Number(position.zoom)||1,.25,4);
        }
        if(state.zoom!==null)settings.zoom=state.zoom;
      }
      return {note,page,state,settings};
    }
    const option=(id,label)=>Object.assign(make('option','',label),{value:id});
    function updatePicker(picker,choices,value){
      if(picker.options.length!==choices.length||choices.some(([id,label],i)=>picker.options[i].value!==id||picker.options[i].textContent!==label)){
        picker.replaceChildren(...choices.map(([id,label])=>option(id,label)));
      }
      if(picker.value!==value)picker.value=value;
      picker.disabled=switching||!choices.length;
    }
    function updatePaneView(pane,info){
      updatePicker(pane.pagePicker,(info?.note.pages||[]).map((page,i)=>[page.id,(i+1)+'ページ']),info?.page.id||'');
      const zoom=info?.settings.zoom||1;
      pane.reset.textContent=info?Math.round(zoom*100)+'%':'—';
      pane.reset.disabled=switching||!info;pane.minus.disabled=pane.reset.disabled||zoom<=.25;pane.plus.disabled=pane.reset.disabled||zoom>=4;
    }
    function syncEditorHeader(){if(opened)updatePaneView(activeSlot(),paneContent(activeSlot()));}
    function applyLayout(){
      workspace.setAttribute('data-active-pane',activeSlot().side);
      panel.setAttribute('aria-label',inactiveSlot().label+'のメモの紙面と本文');
      for(const pane of panes){
        const active=pane.index===activePane;
        pane.head.classList.toggle('active',active);
        pane.activate.textContent=pane.label+(active?'で編集中':'を編集');
        pane.activate.setAttribute('aria-pressed',String(active));
        pane.activate.disabled=active||switching||!pane.id;
      }
    }

    const canSwitch=()=>!drawing&&!panStart&&!pinchControl?.active()&&!contentClipboard?.busy();
    function captureEditor(){
      const page=notePage();
      if(!activeId||!page)return;
      const state=stateFor(activeId);
      state.pageId=page.id;state.zoom=null;
      state.scroll={top:editor.scrollTop,left:editor.scrollLeft,flowLeft:$('page-flow')?.scrollLeft||0,width:editor.clientWidth,mode:editingMode};
      saveView();
    }
    function restoreScroll(){
      const id=activeId,state=views.get(id);
      cancelAnimationFrame(scrollFrame);
      scrollFrame=requestAnimationFrame(()=>{
        if(id!==activeId)return;
        const scroll=state?.scroll;
        if(!scroll||scroll.mode!==editingMode){
          editor.scrollTop=editor.scrollLeft=0;
          const flow=$('page-flow');if(flow)flow.scrollLeft=0;
          pageFlow?.reveal();
          return;
        }
        const ratio=['ink','mixed'].includes(editingMode)&&scroll.width>0?editor.clientWidth/scroll.width:1;
        editor.scrollTop=scroll.top*ratio;editor.scrollLeft=scroll.left*ratio;
        const flow=$('page-flow');if(flow)flow.scrollLeft=scroll.flowLeft*ratio;
      });
    }
    function open(){
      if(!wide.matches||!canSwitch()||!activeId)return;
      finishSheetText(true);stopScrollMomentum();captureEditor();closeSidebar();
      const previous=panes.find(pane=>pane.id===activeId);
      activePane=previous?.index??0;
      opened=true;window.TTWideToolbar?.set(true,false);toggle.setAttribute('aria-expanded','true');toggleLabel.textContent='横並びを終了';
      for(const pane of panes)pane.head.hidden=false;
      panel.hidden=false;workspace.classList.add('note-reference-open');
      refresh();resizeForViewport();restoreScroll();
    }
    function close(){
      if(!opened)return;
      captureEditor();rememberPreview();
      opened=false;window.TTWideToolbar?.restore();toggle.setAttribute('aria-expanded','false');toggleLabel.textContent='横並び';
      for(const pane of panes)pane.head.hidden=true;
      panel.hidden=true;workspace.classList.remove('note-reference-open');
      workspace.removeAttribute('data-active-pane');
      renderToken++;clearPaper();shown=null;
      resizeForViewport();restoreScroll();
    }
    function beginSwitch(){
      if(switching||!canSwitch())return false;
      switching=true;stopScrollMomentum();cancelAnimationFrame(scrollFrame);
      refresh();
      return true;
    }
    function placeEditor(id){
      if(!canSwitch())return false;
      captureEditor();rememberPreview();
      const existing=panes.find(pane=>pane.id===id);
      if(existing)activePane=existing.index;
      activeSlot().id=id;
      applyLayout();
      return true;
    }
    function applyView(note){
      const state=views.get(note.id);
      if(!state)return;
      const index=note.pages.findIndex(page=>page.id===state.pageId);
      if(index>=0)note.pageIndex=index;
      if(state.zoom!==null){
        for(const page of note.pages)page.canvas={...canvasSettings(page),zoom:state.zoom};
        state.zoom=null;
      }
      saveView();
    }
    function endSwitch(){switching=false;refresh();}
    async function openNote(id){
      if(!id||id===activeId||switching)return;
      try{if(!await selectNote(id))refresh();}catch(error){toast(error.message);}
    }
    function chooseNote(pane,id){
      const note=notes.get(id);
      if(!opened||switching||!note||note.deleted||note.kind==='folder'||hiddenHere.has(id)||id===panes[1-pane.index].id)return refresh();
      if(pane.index===activePane)return openNote(id);
      rememberPreview();pane.id=id;refresh();
    }
    function swapPanes(){
      if(!opened||switching||!canSwitch())return;finishSheetText(true);captureEditor();rememberPreview();
      const left=panes[0].id;panes[0].id=panes[1].id;panes[1].id=left;activePane=1-activePane;
      applyLayout();refresh();resizeForViewport();restoreScroll();
    }
    function chooseNoteFromFolder(pane){
      const dialog=make('dialog','folder-dialog'),form=make('form');
      const heading=make('h2','',pane.label+'のメモをフォルダから選ぶ');
      dialog.setAttribute('aria-label',heading.textContent);
      const folderPicker=make('select'),picker=make('select');
      const folderField=make('label','','フォルダ'),noteField=make('label','','メモ');
      folderField.append(folderPicker);noteField.append(picker);
      const folderOptions=folders().map(f=>[f.id,folderPath(f.id)])
        .sort((a,b)=>a[1].localeCompare(b[1],'ja'));
      const ids=new Set(folderOptions.map(([id])=>id));
      folderPicker.append(option('__all__','すべてのフォルダ'),option('','未分類'),...folderOptions.map(([id,name])=>option(id,name)));
      const folderOf=note=>ids.has(note?.folderId)?note.folderId:'';
      folderPicker.value=folderOf(notes.get(pane.id));
      const empty=make('p','feedback','このフォルダに選べるメモがありません。');
      empty.setAttribute('role','status');
      const actions=make('div','action-row');
      const cancel=button('キャンセル',()=>dialog.close());
      const apply=make('button','primary-small','表示');apply.type='submit';
      actions.append(cancel,apply);form.append(heading,folderField,noteField,empty,actions);dialog.append(form);
      folderPicker.onchange=()=>{
        const choices=availableNotes().filter(n=>n.id!==panes[1-pane.index].id&&(folderPicker.value==='__all__'||folderOf(n)===folderPicker.value))
          .map(n=>[n.id,safeTitle(n)]);
        const value=choices.some(([id])=>id===pane.id)?pane.id:choices[0]?.[0]||'';
        updatePicker(picker,choices,value);
        apply.disabled=picker.disabled;empty.hidden=choices.length>0;
      };
      folderPicker.onchange();
      form.onsubmit=event=>{
        event.preventDefault();
        if(apply.disabled)return;
        dialog.close();
        return chooseNote(pane,picker.value);
      };
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});
      document.body.append(dialog);dialog.showModal();
    }
    function choosePage(pane,id){
      const info=paneContent(pane);
      if(switching||!info||id===info.page.id)return;
      const index=info.note.pages.findIndex(page=>page.id===id);
      if(index<0)return refresh();
      if(pane.index===activePane)return switchPage(index);
      info.state.pageId=id;info.state.scroll=null;info.state.top=info.state.left=0;
      // Prevent the old page's preview offsets from being copied onto the new page.
      shown=null;refresh();
    }
    function changeZoom(pane,factor,editorButton){
      if(switching||!canSwitch())return;
      if(pane.index===activePane){$(editorButton)?.click();return;}
      const info=paneContent(pane);
      if(!info)return;
      const zoom=factor?clip(info.settings.zoom*factor,.25,4):1;
      if(zoom===info.settings.zoom)return;
      rememberPreview();
      info.state.zoom=zoom;
      if(info.state.scroll&&info.settings.mode!=='infinite'){
        const ratio=zoom/info.settings.zoom;
        for(const field of ['top','left','flowLeft'])info.state.scroll[field]*=ratio;
      }
      refresh();
    }

    function setView(text,remember=true){
      if(remember&&text)rememberPreview();
      const state=inactiveSlot().id&&stateFor(inactiveSlot().id);
      if(remember&&state)state.text=text;
      area.hidden=!text;view.hidden=text;
      if(remember&&!text&&state){view.scrollTop=state.top;view.scrollLeft=state.left;}
      paperButton.setAttribute('aria-pressed',String(!text));textButton.setAttribute('aria-pressed',String(text));
    }
    function rememberPreview(){
      if(shown&&view.firstElementChild&&!view.hidden){
        const state=stateFor(shown.noteId);state.top=view.scrollTop;state.left=view.scrollLeft;
      }
    }
    function clearPaper(){
      const canvas=view.firstElementChild;
      if(canvas)canvas.width=canvas.height=1;
      view.replaceChildren();
    }
    function availableNotes(items=[...notes.values()].sort((a,b)=>b.updatedAt-a.updatedAt)){
      return items
        .filter(note=>!note.deleted&&note.kind!=='folder'&&!hiddenHere.has(note.id));
    }
    function refresh(items){
      if(!opened)return;
      const available=availableNotes(items);
      activeSlot().id=activeId;
      const other=inactiveSlot();
      if(other.id===activeId||!available.some(note=>note.id===other.id)){
        other.id=available.find(note=>note.id!==activeId)?.id||'';
      }
      applyLayout();swap.disabled=switching;
      for(const pane of panes){
        const choices=available.filter(note=>note.id!==panes[1-pane.index].id).map(note=>[note.id,safeTitle(note)]);
        pane.notePicker.value=pane.id;pane.notePicker.textContent=safeTitle(notes.get(pane.id))+' ▾';pane.notePicker.disabled=switching||!choices.length;
        updatePaneView(pane,paneContent(pane));
      }
      renderPreview(paneContent(other));
    }
    function renderPreview(info){
      if(!info){
        renderToken++;shown=null;clearPaper();area.value='';
        copyButton.disabled=paperButton.disabled=textButton.disabled=true;
        setView(false,false);status.textContent='横に表示できる別のメモがありません。';return;
      }
      paperButton.disabled=textButton.disabled=false;
      const {note,page,state,settings}=info;
      const frameKey=settings.mode==='infinite'?[settings.x,settings.y,settings.zoom].join(':'):'paper';
      if(shown?.noteId===note.id&&shown.page===page&&shown.revision===note.updatedAt&&shown.frameKey===frameKey){
        scalePreview(settings);return;
      }
      rememberPreview();
      shown={noteId:note.id,page,revision:note.updatedAt,frameKey};
      setView(state.text,false);
      const listKind=note.listView==='shopping'||note.lists?.shopping?.length?'shopping':'todo';
      const list=(note.lists?.[listKind]||[]).filter(item=>item.pageId===page.id||!item.pageId&&page===note.pages[0]);
      area.value=[page===note.pages[0]?note.body:'',...(page.texts||[]).map(text=>text.text),
        ...list.map(item=>(item.done?'☑ ':'☐ ')+item.text+(item.due?' '+item.due:''))].filter(text=>text?.trim()).join('\n\n');
      copyButton.disabled=!area.value;
      clearPaper();void paint(info,list,listKind==='shopping',++renderToken);
    }
    function scalePreview(settings){
      if(view.firstElementChild)view.firstElementChild.style.width=(settings.mode==='infinite'?100:settings.zoom*100)+'%';
    }
    async function paint(info,list,shopping,token){
      const {page,state,settings}=info,g=C.pageGeometry({...page,canvas:{...settings,zoom:1}});
      const frame=settings.mode==='infinite'?{x:g.x,y:g.y,w:g.w/settings.zoom,h:g.h/settings.zoom}:{x:0,y:0,w:g.w,h:g.h};
      status.textContent='紙面を読み込み中…';
      let images,warning='';
      try{images=await M?.pageImages(page);}catch{warning='一部の画像を表示できませんでした。';}
      while(token===renderToken&&(drawing||panStart||pinchControl?.active()))await new Promise(resolve=>setTimeout(resolve,100));
      if(token!==renderToken)return;
      try{
        const maxSide=2400,canvas=C.raster(page,frame,drawStroke,images,maxSide);
        const ctx=canvas.getContext('2d'),scale=Math.min(1.5,maxSide/Math.max(frame.w,frame.h));
        ctx.setTransform(scale,0,0,scale,-frame.x*scale,-frame.y*scale);
        ctx.textBaseline='middle';
        for(const item of list){
          const row=window.TTLists.paperRow(item.sheetY,settings.pitch,shopping?0:80);
          ctx.font=Math.min(22,row.height*.7)+'px sans-serif';
          if(item.priority){ctx.fillStyle='#fff69a';ctx.fillRect(20,row.top,g.w-40,row.height);}
          ctx.fillStyle='#263b4e';ctx.fillText((item.done?'☑ ':'☐ ')+item.text+(item.due?' '+item.due:''),30,row.top+row.height/2,g.w-60);
        }
        canvas.setAttribute('role','img');canvas.setAttribute('aria-label','メモの紙面');
        view.append(canvas);scalePreview(paneContent(inactiveSlot()).settings);
        view.scrollTop=state.top;view.scrollLeft=state.left;status.textContent=warning;
      }catch{status.textContent='この紙面を表示できませんでした。「本文」で文章を確認できます。';}
    }
    wide.addEventListener('change',()=>{if(!wide.matches)close();});
    setView(false,false);
    return {openPair,choosePair,active:()=>opened,switching:()=>switching,close,refresh,beginSwitch,placeEditor,applyView,restoreScroll,endSwitch,syncEditorHeader};
  }
  async function init(){organizeWorkspace();installGroq();loadRecognitionSettings();bindUI();window.TTCompactSidebar.init({reset:resetNoteList,allFolders:()=>{selectedFolder='';listMode='time';window.TTStorage.setItem('suminote_list_mode',listMode);listFilters.clearFolders();}});loadWritingSettings();installInputDock();installStylus();organizeAudioAndSettings();installBuildStatus();compactTopTools();installTextControls();meetingMenus=window.TTMeetings.install({heading:document.querySelector('.editor-heading'),management:$('note-actions').querySelector('.note-menu-group'),current,rename:applyNoteTitle,insert:insertMeetingInfo,remove:showMeetingInfoDeletion,notify:toast,makeId:uid,hintAnchor:document.querySelector('.groq-provider-bar'),meetingInNote:meetingForTranscription,saveHints:(note,value)=>{note.audioHints=value;scheduleSave(note);},saveDetails:(note,value)=>{if(note!==current()||note.deleted)return false;note.meetingDetails=value;scheduleSave(note);return true;}});
    const sidebarActions=document.createElement('div');sidebarActions.className='sidebar-view-actions';
    $('sidebar').querySelector('.brand-row').after(sidebarActions);
    installStartScreen(sidebarActions);noteReference=installNoteReference(sidebarActions);installRecordingsLibrary(sidebarActions);
    try{db=await openDB()}catch(e){fallback=true;setSyncStatus('簡易保存（要バックアップ）','pending');toast('IndexedDBが利用できません。こまめにバックアップしてください。')}
    try{const existing=await dbReadAll();let sliceStart=performance.now();for(const input of existing){if(performance.now()-sliceStart>12){await yieldSync();sliceStart=performance.now()}const n=normalizeNote(input);if(n){migrateViewSignature(input,n);notes.set(n.id,n);}}storeSyncProgress();}catch(e){toast('保存済みデータを読み込めませんでした');console.error(e)}
    await migrateOverflowNotes();await removeRequestedWelcomeCopies();
    let available=[...notes.values()].filter(n=>!n.deleted&&n.kind!=='folder'&&!hiddenHere.has(n.id)).sort((a,b)=>b.updatedAt-a.updatedAt);
    if(!available.length){const welcome=newNote('最初のメモ',WELCOME_TEXT);welcome.starter=true;notes.set(welcome.id,welcome);await dbWriteMany([welcome]);available=[welcome]}
    const last=window.TTStorage.getItem('suminote_active');
    activeId=available.some(n=>n.id===last)?last:available[0].id;
    if(isIPad)document.body.classList.add('ipad-fast');
    if(['new-note','today-todo'].includes(new URL(location.href).searchParams.get('launch')))await openLaunchShortcut();
    else startScreen.open();
    window.TTWideToolbar?.install({mode:()=>todoInput?'todo':['body','text'].includes(tool)?'text':'pen',refresh:()=>{placeObjectEditMenu();updateInputMode();resizeForViewport();}});
    window.TTFileIntake?.init({importPageGroups,current,createNew,folders,folderPath,selectNote,allNotes:()=>[...notes.values()].filter(n=>!n.deleted&&n.kind!=='folder'),notify:toast});
    window.notesVoice=window.installVoiceLink({current,get:id=>notes.get(id),meeting:meetingForTranscription,flush:flushChanges,
      async save(n){scheduleSave(n);await flushChanges();requestSync(1500);renderList();if(current()===n){renderRecognition();M.render();}},
      templates:()=>meetingMenus.templates(),importTemplates:items=>meetingMenus.importTemplates(items)});
    $('record-button').onclick=()=>window.notesVoice.open();
    $('record-button').title='TT_VoiceNote AIで録音・文字起こし';
    navigator.storage?.persist?.().catch(()=>{});
    void import('./outlook.mjs?v=rc54').then(mod=>{
      if($('outlook-button')){outlookView??=mod.setup(notePage,geometry,$('outlook-button'));return outlookView.restore()}
    }).catch(e=>console.warn('予定表の初期化を後で再試行します',e));
    requestSync(500);
    window.addEventListener('suminote-network',()=>{if(window.SumiOffline?.localOnly)syncAbort?.abort();requestSync(10);});

  }
  window.TTNotesExport={flush:flushChanges,notes:()=>[...notes.values()]};
  init().catch(e=>{console.error(e);toast('起動できませんでした。ページを再読み込みしてください。')});
})();
