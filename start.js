/* The start screen previews only visible cards, one at a time. */
window.TTStart=(()=>{
 const noteTitleCollator=new Intl.Collator('ja',{numeric:true,sensitivity:'base'});
 const noteTime=n=>Number(n.updatedAt)||Number(n.createdAt)||0;
 const sortOptions=[['updated-desc','更新日時：新しい順'],['updated-asc','更新日時：古い順'],['title-asc','タイトル：昇順'],['title-desc','タイトル：降順']];
 function orderNotes(notes,mode='updated-desc'){
  return notes.slice().sort((a,b)=>{
   const result=mode==='updated-asc'?noteTime(a)-noteTime(b):mode==='title-asc'?noteTitleCollator.compare(a.title||'',b.title||''):mode==='title-desc'?noteTitleCollator.compare(b.title||'',a.title||''):noteTime(b)-noteTime(a);
   return result||noteTime(b)-noteTime(a)||String(a.id).localeCompare(String(b.id));
  });
 }
 function firstPage(note){
  return note.pages.find(p=>p.strokes?.length||p.background||p.objects?.length||p.texts?.some(t=>t.text))||note.pages[0];
 }
 function meetingPreview(note,page){
  const text=(note.body?.trim()||page?.texts?.find(t=>t.text)?.text||'').slice(0,8192).trim();
  if(!/^(?:■会議[：:]|会議名　)/.test(text))return null;
  const lines=text.split(/\r?\n/),header=[lines.shift()];
  while(lines.length&&/^(?:■(?:日時|場所|出席者)[：:]|(?:日時|場所|出席者)　)/.test(lines[0]))header.push(lines.shift());
  let body=lines.join('\n').trim(),target=page;
  const ink=p=>p?.strokes?.length||p?.objects?.length||p?.background;
  if(!ink(page)&&!body){
   const next=note.pages.find(p=>p!==page&&(ink(p)||p.texts?.some(t=>t.text?.trim())));
   if(next){target=next;body=next.texts?.find(t=>t.text)?.text||''}
  }
  if(!body&&!ink(target))return null;
  return {heading:header.slice(0,2).join('\n').slice(0,160),body:body.slice(0,360),page:target};
 }
 function previewText(note,page){
  const type=noteKind(note),list=type==='shopping'?note.lists?.shopping:type==='todo'?note.lists?.todo:null;
  const tasks=list?.filter(row=>row.text?.trim()).slice(0,5);
  if(tasks?.length)return tasks.map(row=>(row.done?'☑ ':'☐ ')+row.text.slice(0,90)).join('\n');
  return (note.body||page?.texts?.find(t=>t.text)?.text||note.transcripts?.[0]?.text||'').slice(0,360).trim();
 }
 const calendarPaper=/^(W[1-9]|D[12]|T[12]|M[123])-(\d{4}-\d\d-\d\d)(?:-[a-z0-9-]+)?\.png$/;
 const noteKinds=[['all','全てのNote','Note'],['note','メモ一覧','メモ'],['calendar','カレンダー一覧','カレンダー'],['todo','ToDo一覧','ToDo'],['shopping','チェックリスト一覧','チェックリスト']];
 function hasListContent(n,kind){return (n.lists?.[kind]||[]).some(row=>String(row.text||'').trim()||row.done||row.due||row.deadline)}
 function noteKind(n){
  if((n.pages||[]).some(p=>calendarPaper.test(p.background?.asset?.name||'')))return 'calendar';
  // The editing mode is not the Note's type. Older data did not distinguish them.
  if(['note','todo','shopping'].includes(n.noteType))return n.noteType;
  const title=String(n.title||'').normalize('NFKC').trim();
  const hasMemo=String(n.body||'').trim()||n.attachments?.length||n.transcripts?.length||
   (n.pages||[]).some(p=>p.background||p.strokes?.length||p.objects?.length||p.texts?.some(t=>t.id!=='tt-todo-extent'&&String(t.text||'').trim()));
  if(hasMemo)return 'note';
  if(/^(?:\d{4}-\d{2}-\d{2}\s+)?ToDoリスト(?:_[^\s]+)?$/i.test(title))return 'todo';
  if(/^(?:\d{4}-\d{2}-\d{2}\s+)?チェックリスト(?:_[^\s]+)?$/.test(title))return 'shopping';
  const types=['todo','shopping'].filter(k=>hasListContent(n,k));
  return types.includes(n.listView)?n.listView:types[0]||'note';
 }
 const iconPaths={
  cloud:'M7 19a5 5 0 0 1-1-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8Z',
  device:'M3 4h18v13H3zM12 17v3M8 20h8',
  all:'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
  note:'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h8',
  calendar:'M4 6h16a1 1 0 0 1 1 1v13H3V7a1 1 0 0 1 1-1zM7 3v6M17 3v6M3 11h18M7 15h3M14 15h3M7 18h3',
  todo:'M7 4h10v3H7zM7 5H4v16h16V5h-3M8 12l2 2 5-5M8 18h8',
  shopping:'M3 4h5v5H3zM11 6h10M3 12h5v5H3zM11 14h10M3 20l2 2 4-5M11 21h10'
 };
 function noteIcon(kind){
  const span=document.createElement('span');span.className='note-type-icon note-type-'+kind;span.setAttribute('aria-hidden','true');
  span.innerHTML='<svg viewBox="0 0 24 24" focusable="false" aria-hidden="true"><path d="'+(iconPaths[kind]||iconPaths.note)+'"/></svg>';return span
 }
 function iconContent(node,kind,label){
  const text=document.createElement('span');text.className='note-type-label';text.textContent=label;
  node.replaceChildren(noteIcon(kind),text);return node
 }
 function latestByKind(notes){
  const best=new Map();
  for(const n of notes){
   if(n.deleted||n.kind==='folder')continue;
   const k=noteKind(n),old=best.get(k);
   if(!old||noteTime(n)>noteTime(old)||noteTime(n)===noteTime(old)&&String(n.id)<String(old.id))best.set(k,n);
  }
  return new Map([...best].map(([k,n])=>[n.id,k]));
 }
 function kindLabel(n){return noteKinds.find(([id])=>id===noteKind(n))[2]}
 function filterNotes(notes,query='',options={}){
  const q=query.trim().normalize('NFKC').toLocaleLowerCase('ja-JP'),days=Number(options.days)||0,cutoff=days?Date.now()-days*86400000:0;
  return notes.filter(n=>(!q||String(n.title||'').normalize('NFKC').toLocaleLowerCase('ja-JP').includes(q))&&(!options.kind||options.kind==='all'||noteKind(n)===options.kind)&&(!options.folder||options.folder==='__none__'?!options.folder||!n.folderId:n.folderId===options.folder)&&(!days||n.updatedAt>=cutoff));
 }
 function duplicate(source,id,title,uid,time){
  const next=JSON.parse(JSON.stringify(source)),pages=new Map(next.pages.map(p=>[p.id,uid()])),flows=new Map(),items=new Map(Object.values(next.lists||{}).flat().map(item=>[item.id,uid()]));
  for(const page of next.pages){page.id=pages.get(page.id);for(const item of [...(page.strokes||[]),...(page.objects||[])])item.id=uid();for(const text of page.texts||[])if(!['tt-notes-body','tt-todo-extent'].includes(text.id))text.id=uid();for(const text of page.texts||[])if(text.flowId){if(!flows.has(text.flowId))flows.set(text.flowId,uid());text.flowId=flows.get(text.flowId);}}
  for(const list of Object.values(next.lists||{}))for(const item of list){item.id=items.get(item.id);item.pageId=pages.get(item.pageId)||item.pageId;item.parentId=items.get(item.parentId)||'';}
  Object.assign(next,{id,title,createdAt:time,updatedAt:time,deleted:false});delete next.starter;delete next.voiceLink;return next;
 }
 function plannerPreview(type){
  const c=document.createElement('canvas');c.className='cal-view-preview';c.width=360;c.height=240;c.setAttribute('aria-hidden','true');
  const g=c.getContext('2d'),rect=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h)},line=(x,y,w,h)=>rect(x,y,w,h,'#b6cbd9'),txt=(x,y,t,size=10)=>{g.fillStyle='#365873';g.font='600 '+size+'px sans-serif';g.fillText(t,x,y)};
  rect(0,0,360,240,'#fffefa');rect(0,0,360,29,'#edf4f8');txt(10,19,{'W8':'12/21 — 12/27','M1':'12月','T1':'12/21 — 12/23','D1':'12/21'}[type],13);
  for(let i=0;i<2;i++){const x=286+i*33;rect(x,7,27,3,'#8eabbf');for(let r=0;r<3;r++)for(let j=0;j<7;j++)rect(x+j*4,12+r*4,3,2,(r===1&&j<5)?'#6e9fcb':'#c6d6e1')}
  if(type==='M1'){
   const cell=340/7,rh=185/5;
   for(let j=0;j<7;j++){txt(13+j*cell,42,'月火水木金土日'[j]);if(j>=5)rect(10+j*cell,48,cell,185,j===5?'#edf5fb':'#fff1ee')}
   for(let r=0;r<5;r++)for(let j=0;j<7;j++){const x=10+j*cell,y=48+r*rh;line(x,y,cell,1);line(x,y,1,rh);txt(x+3,y+12,String((r*7+j+29)%31+1),8);if((r+j)%3===0)rect(x+4,y+17,cell-8,6,'#b5d4eb')}
   line(350,48,1,185);line(10,233,340,1);
  }else{
   const n=type==='W8'?6:type==='T1'?3:1,split=216,rh=195/n;
   txt(9,41,'日付');txt(39,41,'午前');txt(102,41,'午後');txt(164,41,'夜');txt(225,41,'メモ');
   rect(split,47,134,186,'#fbfcf7');line(split,46,2,187);
   for(let r=0;r<n;r++){
    const y=45+r*rh,weekend=type==='W8'&&r===5;
    line(9,y,341,1);rect(9,y+1,27,rh-1,weekend?'#edf4f9':'#eaf1f5');txt(12,y+13,String(21+r),10);
    if(weekend){rect(153,y+1,62,rh-1,'#fff0ef');txt(159,y+13,'27 日',9)}
    else for(let k=0;k<3;k++){const x=[37,103,165][k],w=[66,62,51][k];line(x,y,1,rh);for(let a=1;a<4;a++)line(x+1,y+rh*a/4,w-2,1);if((r+k)%3!==1)rect(x+3,y+rh*.28,w-8,Math.max(5,rh*.20),'#b6d6ee')}
    for(let a=1;a<Math.max(2,Math.floor(rh/10));a++)line(split+8,y+rh*a/Math.max(2,Math.floor(rh/10)),124,1);
   }
   line(9,240,341,1)
  }
  return c
 }
 function reorderTabs(ids,from,to,after){
  if(from===to||!ids.includes(from)||!ids.includes(to))return ids;
  const next=ids.filter(id=>id!==from);
  next.splice(next.indexOf(to)+(after?1:0),0,from);
  return next;
 }
 function levelsFor(folders,id){
  const map=new Map(folders.map(f=>[f.id,f])),path=[],seen=new Set();
  while(map.has(id)&&!seen.has(id)){seen.add(id);path.unshift(id);id=map.get(id).parentId}
  return ['',...path];
 }
 function folderHue(id,colors){
   let hash=2166136261;
   for(const c of id)hash=Math.imul(hash^c.charCodeAt(0),16777619);
   return colors.get(id)??(id==='__none__'?215:id?(hash>>>0)%360:208);
 }
 function folderGroups(items,matching,order=[],colors=new Map()){
  const counts=new Map();
  for(const n of matching){
   const id=n.folderId||'__none__';counts.set(id,(counts.get(id)||0)+1);
  }
  const rank=new Map(order.map((id,i)=>[id,i]));
  return [...items].sort(([a],[b])=>(rank.get(a)??Infinity)-(rank.get(b)??Infinity)).map(([id,label])=>{
   return {id,label:id?label:'すべて',count:id?counts.get(id)||0:matching.length,hue:folderHue(id,colors)};
  });
 }
 function init(h){
  const el=(tag,className='',text='')=>{const node=document.createElement(tag);node.className=className;node.textContent=text;return node;};
  const screen=el('main','start-screen');screen.id='start-screen';screen.hidden=true;
  screen.setAttribute('aria-labelledby','start-heading');
  const sidebar=el('aside','start-sidebar'),brand=el('div','start-brand');
  const mark=el('img');mark.src='./icons/icon-192.png?v=rc55';mark.alt='';mark.width=36;mark.height=36;
  const settings=el('button','secondary-small start-settings','設定');settings.type='button';
  settings.onclick=h.settings;
  brand.append(mark,el('strong','','TT_Notes_2'),el('span','app-version',globalThis.TTWritingTools.version()));
  const account=el("div","start-account");account.append(settings);
  const actions=el('div','start-actions'),tabs=el('nav','start-tabs');
  const createChoices=[['note','新規メモ'],['calendar','新規カレンダー'],['todo','新規ToDo'],['shopping','新規チェックリスト']];
  function createMenu(label,className){
   const menu=el('details','start-new-menu '+className),summary=el('summary','start-new-trigger'),choices=el('div','start-new-options');
   summary.append(el('span','',label),el('span','start-new-arrow','▾'));
   for(const [kind,caption] of createChoices){
    const b=el('button','',caption);b.type='button';iconContent(b,kind,caption);b.onclick=()=>{menu.open=false;run(b,()=>h.create(kind))};choices.append(b);
   }
   menu.append(summary,choices);menu.addEventListener('keydown',e=>{if(e.key==='Escape'){menu.open=false;summary.focus()}});
   return menu;
  }
  const globalCreate=createMenu('＋新規Note','start-global-new');actions.append(globalCreate);
  sidebar.append(brand,account,actions,tabs);
  const library=el('section','start-library'),header=el('header','start-header'),heading=el('h1','','全てのNote');
  heading.id='start-heading';heading.tabIndex=-1;iconContent(heading,'all','全てのNote');
  const headingRow=el('div','start-heading-row'),headingCreate=createMenu('＋新規','start-heading-new'),typeCreate=el('button','start-type-new','＋新規');
  typeCreate.type='button';typeCreate.hidden=true;
  typeCreate.onclick=()=>run(typeCreate,()=>h.create(currentTab));
  headingRow.append(heading,headingCreate,typeCreate);
  const search=el('input','start-search');search.type='search';search.inputMode='search';search.placeholder='Note名で検索';search.setAttribute('aria-label','Note名で検索');
  const sort=el('select','start-sort');sort.setAttribute('aria-label','Noteの並び順');
  const searchRow=el('div','start-search-row');searchRow.append(search);header.append(headingRow,searchRow);
  screen.addEventListener('pointerdown',e=>{for(const menu of [globalCreate,headingCreate])if(!menu.contains(e.target))menu.open=false});
  let selecting=false;const selected=new Set(),tools=el('div','start-tools');
  const button=(caption,action)=>{const b=el('button','secondary-small',caption);b.type='button';b.onclick=action;return b;};
  const fields=el('details','start-filter-menu'),filterSummary=el('summary','','絞込'),filterOptions=el('div','start-filter-options'),kind=el('select'),days=el('select'),folder=el('select');fields.append(filterSummary,filterOptions);
  const fill=(select,items,value)=>{select.replaceChildren(...items.map(([id,text])=>{const o=el('option','',text);o.value=id;return o;}));select.value=value;};
  fill(sort,sortOptions,'updated-desc');
  fill(kind,[['','すべて'],['note','通常メモ'],['calendar','カレンダー'],['todo','ToDo'],['shopping','チェックリスト']],'');fill(days,[['','全期間'],['7','過去7日'],['30','過去30日'],['90','過去90日']],'');kind.setAttribute('aria-label','メモの種類');days.setAttribute('aria-label','更新日の絞込');folder.setAttribute('aria-label','フォルダで絞込');
  const folderPicker=el('span','start-folder-picker'),folderArrow=el('span','start-folder-arrow','↕');folderPicker.id='start-folder-picker';folderPicker.hidden=true;folderArrow.setAttribute('aria-hidden','true');folderPicker.append(folder,folderArrow);
  const folderToggle=button('フォルダ',()=>{folderPicker.hidden=!folderPicker.hidden;folderToggle.setAttribute('aria-expanded',String(!folderPicker.hidden));});folderToggle.setAttribute('aria-expanded','false');folderToggle.setAttribute('aria-controls',folderPicker.id);const fallbackManage=button('フォルダ管理',()=>h.manageFolders(folder.value));
  filterOptions.append(kind,days,folderToggle,folderPicker,fallbackManage);
  const createFolderValue='__create_folder__';let selectedFolder='';
  folder.onchange=()=>{
   if(folder.value===createFolderValue){
    // Restore the filter before opening a dialog; a command is never a folder ID.
    folder.value=selectedFolder;
    return run(folder,()=>h.createFolder?.(selectedFolder==='__none__'?'':selectedFolder));
   }
   selectedFolder=folder.value;limit=pageSize;refresh();
  };
  const selectionButton=button('選択',()=>{selecting=!selecting;if(!selecting)selected.clear();refresh();});selectionButton.setAttribute('aria-pressed','false');
  const reset=button('リセット',()=>{search.value=kind.value=days.value=folder.value='';sort.value='updated-desc';selected.clear();selecting=false;limit=pageSize;key='';refresh();});
  const pairMenu=el('details','start-pair-menu'),pairSummary=el('summary','','横並び'),pairOptions=el('div','start-pair-options');pairMenu.append(pairSummary,pairOptions);
  const selectedPair=button('選択した2件を横並び',()=>{pairMenu.open=false;run(selectedPair,()=>h.pair?.([...selected]));});selectedPair.disabled=true;
  const choosePair=button('メモを2件指定して横並び',()=>{pairMenu.open=false;h.choosePair?.();});
  const latestPair=button('最新の2件を横並び',()=>{pairMenu.open=false;const ids=orderNotes(h.notes().filter(n=>currentTab!=='todo'||noteKind(n)==='todo'&&!binding(n))).slice(0,2).map(n=>n.id);if(ids.length<2){h.notify('横並びにするメモが2件必要です');return;}run(latestPair,()=>h.pair?.(ids));});pairOptions.append(selectedPair,choosePair,latestPair);
  for(const field of [kind,days,sort])field.onchange=()=>{limit=pageSize;refresh();};
  const filterRow=el('div','start-filter-row'),actionRow=el('div','start-action-row');filterRow.append(fields);actionRow.append(selectionButton,reset,pairMenu);tools.append(filterRow,actionRow);header.append(tools);
  const keyboardHelp=window.TTStylus?.keyboardHelp();if(keyboardHelp)header.append(keyboardHelp);
  const selectedActions=el('div','start-selected-actions'),selectionCount=el('strong','','0件を選択'),selectionCommands=[];selectedActions.hidden=true;selectedActions.setAttribute('aria-label','選択したメモの操作');
  const command=(label,action)=>{const b=button(label,()=>run(b,async()=>{await action();selected.clear();key='';refresh();}));selectionCommands.push(b);return b;};
  const duplicateButton=command('複製',()=>h.batch?.([...selected],'duplicate')),deleteButton=command('削除',()=>h.batch?.([...selected],'delete')),renameButton=command('名前変更',()=>h.rename?.([...selected][0]));
  const destination=el('select');destination.setAttribute('aria-label','移動先フォルダ');const moveButton=command('フォルダへ移動',()=>h.batch?.([...selected],'move',destination.value));
  const typeDestination=el('select');typeDestination.setAttribute('aria-label','変更後のNoteの種類');fill(typeDestination,[['note','メモ'],['todo','ToDo'],['shopping','チェックリスト']],'note');
  const typeButton=command('種類を変更',()=>h.classify?.([...selected],typeDestination.value));
  const mergeButton=button('Noteを結合',()=>h.merge([...selected]));
  selectedActions.append(selectionCount,mergeButton,duplicateButton,deleteButton,renameButton,destination,moveButton,typeDestination,typeButton);header.append(selectedActions);

  const folderBar=el('div','folder-strip'),track=el('div','folder-track');
  const scrollArrow=(dir,label)=>{
   const b=button(dir<0?'‹':'›',()=>track.scrollBy({left:dir*Math.max(100,track.clientWidth*.78),behavior:'smooth'}));
   b.setAttribute('aria-label',label);b.className='folder-scroll';return b;
  };
  const left=scrollArrow(-1,'左のフォルダを表示'),right=scrollArrow(1,'右のフォルダを表示');
  folderBar.setAttribute('role','group');folderBar.setAttribute('aria-label','フォルダ別に表示');
  const stack=el('div','folder-stack'),top=el('div','folder-top');
  top.append(left,track,right);stack.append(top);folderBar.append(stack);
  const remembered=new Map();
  let lastFolders='',lastActive=null;
  function arrows(){
   if(folderBar.hidden||!track.clientWidth)return;
   const extra=track.scrollWidth-track.clientWidth;
   left.disabled=track.scrollLeft<1;right.disabled=track.scrollLeft>=extra-1;
  }
  track.addEventListener('scroll',arrows,{passive:true});
  if(typeof ResizeObserver==='function')new ResizeObserver(arrows).observe(track);
  const prefKey='noteFolderTabsV1';
  let order=[],colors=new Map();
  try{
   const data=JSON.parse(TTStorage.getItem(prefKey)||'{}');
   if(Array.isArray(data.order))order=data.order;
   colors=new Map(data.colors||[]);
  }catch{}
  function persistTabs(){
   try{TTStorage.setItem(prefKey,JSON.stringify({order,colors:[...colors]}))}
   catch{h.notify('タブの設定を保存できませんでした')}
   lastFolders='';key='';refresh();
  }
  function colorDialog(id){
   const dialog=el('dialog','folder-dialog tab-colors'),list=el('select'),palette=el('div','tab-palette');
   list.setAttribute('aria-label','色を変更するタブ');
   for(const opt of folder.options)if(opt.value!==createFolderValue)list.add(new Option(opt.text,opt.value));
   list.value=id;
   const paint=()=>{for(const b of palette.children)b.setAttribute('aria-pressed',String(String(colors.get(list.value)??'')===b.value))};
   for(const [label,hue] of [['自動',''],['赤',2],['橙',26],['黄',50],['黄緑',85],['緑',142],['青緑',174],['水色',195],['青',218],['紫',268],['藤',290],['桃',335]]){
    const b=button(label,()=>{if(hue==='')colors.delete(list.value);else colors.set(list.value,hue);persistTabs();paint()});
    b.value=String(hue);if(hue!=='')b.style.background='hsl('+hue+' 78% 87%)';palette.append(b);
   }
   list.onchange=paint;paint();
   dialog.append(el('h2','','フォルダ設定'),list,button('フォルダ管理',()=>{dialog.close();h.manageFolders(list.value)}),el('h3','','タブの色'),palette,el('p','','色と並び順はこのブラウザに保存します。⠿ をドラッグするとタブの並べ替えやメモの移動ができます。'),button('並び順を初期化',()=>{order=[];persistTabs()}),button('閉じる',()=>dialog.close()));
   document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
  }
  const paletteButton=button('フォルダ設定',()=>colorDialog(folder.value));
  paletteButton.className='tab-color-trigger';paletteButton.title='フォルダ設定（管理・タブの色・並び順）';paletteButton.setAttribute('aria-label',paletteButton.title);
  function handle(parent,label){
   const grip=el('i','tab-grip','⠿');grip.title=label;grip.setAttribute('aria-hidden','true');parent.prepend(grip);
  }
  let drag=null,blockUntil=0;
  function clearDrop(){
   drag.over?.classList.remove('tab-drop','tab-before','tab-after');drag.over=null;
  }
  function aim(){
   const d=drag;if(!d?.ghost)return;
   const box=track.getBoundingClientRect();
   if(d.y>=box.top-10&&d.y<=box.bottom+10){
    if(d.x<box.left+18&&d.x>box.left-32)track.scrollLeft-=7;
    if(d.x>box.right-18&&d.x<box.right+32)track.scrollLeft+=7;
   }
   const over=document.elementFromPoint(d.x,d.y)?.closest('.folder-chip');
   clearDrop();
   if(over&&(track.contains(over)||stack.contains(over))&&(!d.tab||over.parentElement===d.source.parentElement)&&over!==d.source&&(d.tab||over.dataset.folder)){
    d.over=over;const r=over.getBoundingClientRect();d.after=d.x>r.left+r.width/2;
    over.classList.add(d.tab?(d.after?'tab-after':'tab-before'):'tab-drop');
   }
   d.frame=requestAnimationFrame(aim);
  }
  function finishDrag(e,apply=false){
   const d=drag;if(!d||e?.pointerId!=null&&d.pid!==e.pointerId)return;
   if(d.ghost&&apply){d.x=e.clientX;d.y=e.clientY;cancelAnimationFrame(d.frame);aim()}
   cancelAnimationFrame(d.frame);
   const to=d.over?.dataset.folder;
   clearDrop();drag=null;d.ghost?.remove();d.source.classList.remove('dragging-tab-item');
   if(d.ghost||d.grip&&!d.tab)blockUntil=performance.now()+400;
   if(!apply||!d.ghost||to===undefined||screen.hidden||folderBar.hidden)return;
   if(d.tab){
    const ids=folderGroups([...folder.options].filter(o=>o.value!==createFolderValue).map(o=>[o.value,o.text]),[],order,colors).map(g=>g.id);
    order=reorderTabs(ids,d.id,to,d.after);persistTabs();
    requestAnimationFrame(()=>{const b=[...stack.querySelectorAll(".folder-chip")].find(x=>x.dataset.folder===d.id);if(b)b.scrollIntoView({block:'nearest',inline:'nearest'})});
   }else{
    const dest=to==='__none__'?'':to;
    const note=h.notes().find(n=>n.id===d.id);
    if(!note||(note.folderId||'')===dest)return;
    run(d.source,async()=>{await h.batch([d.id],'move',dest);key='';refresh()});
   }
  }
  screen.addEventListener('pointerdown',e=>{
   if(drag){finishDrag();return}
   if(!e.isPrimary||e.button!==0||opening||folderBar.hidden)return;
   const source=e.target.closest('.folder-chip,.start-card[data-note]');
   const grip=!!e.target.closest('.tab-grip');
   if(!source||e.pointerType!=='mouse'&&!grip)return;
   const tab=track.contains(source)||!!source.parentElement&&stack.contains(source);
   if(!tab&&!grid.contains(source))return;
   drag={source,tab,grip,pid:e.pointerId,x:e.clientX,y:e.clientY,id:tab?source.dataset.folder:source.dataset.note};
  });
  screen.addEventListener('dragstart',e=>{if(drag)e.preventDefault()});
  window.addEventListener('pointermove',e=>{
   const d=drag;if(!d||d.pid!==e.pointerId)return;
   if(!d.ghost){
    if(Math.hypot(d.x-e.clientX,d.y-e.clientY)<7)return;
    if(!d.source.isConnected)return finishDrag();
    d.source.setPointerCapture(e.pointerId);
    d.ghost=el('div','folder-drag-ghost',d.tab?d.source.title:d.source.querySelector('.start-card-title')?.textContent||'メモ');
    document.body.append(d.ghost);d.source.classList.add('dragging-tab-item');
    d.frame=requestAnimationFrame(aim);
   }
   d.x=e.clientX;d.y=e.clientY;d.ghost.style.transform='translate('+d.x+'px,'+d.y+'px)';
  });
  window.addEventListener('pointerup',e=>finishDrag(e,true),true);
  window.addEventListener('pointercancel',e=>finishDrag(e),true);
  window.addEventListener('blur',()=>finishDrag());
  window.addEventListener('keydown',e=>{if(e.key==='Escape')finishDrag()});
  screen.addEventListener('click',e=>{if(e.detail&&performance.now()<blockUntil){e.preventDefault();e.stopImmediatePropagation();blockUntil=0}},true);
  function showFolders(items,matching){
   if(folderBar.hidden)return;
   const folders=h.folders(),map=new Map(folders.map(f=>[f.id,f]));
   const groups=folderGroups(items,matching,order,colors);
   const path=levelsFor(folders,folder.value);
   const signature=JSON.stringify([path,groups.map(g=>[g.id,g.label,map.get(g.id)?.parentId])]);
   if(signature!==lastFolders){
    lastFolders=signature;lastActive=null;
    const offsets=[...stack.querySelectorAll('.folder-track')].map(row=>row.scrollLeft);
    stack.replaceChildren(top);
    path.forEach((parent,depth)=>{
     const children=groups.filter(g=>(map.get(g.id)?.parentId||'')===parent);
     if(!children.length)return;
     const row=depth?el('div','folder-track sub-track'):track;
     if(depth){row.tabIndex=0;row.setAttribute('aria-label',map.get(parent).title+' の子フォルダ');stack.append(row)}
     row.replaceChildren(...children.map(({id,label,hue})=>{
      const b=button('',()=>{folder.value=id;folder.onchange()});
      b.className='folder-chip';b.title=label;b.dataset.folder=id;
      handle(b,'ドラッグしてタブを移動');
      b.style.setProperty('--folder-hue',hue);
      b.append(el('span','',map.get(id)?.title||label),el('small'));
      return b;
     }),paletteButton);
     if(depth)track.append(paletteButton);
     row.scrollLeft=offsets[depth]||0;
    });
   }
   const counts=new Map(groups.map(g=>[g.id,g.count]));
   for(const b of stack.querySelectorAll('.folder-chip')){
    const id=b.dataset.folder;
    b.setAttribute('aria-pressed',String(id===folder.value));
    b.classList.toggle('ancestor',!!id&&id!==folder.value&&path.includes(id));
    b.lastChild.textContent=String(counts.get(id));
    if((id===folder.value||id&&path.includes(id))&&lastActive!==folder.value)requestAnimationFrame(()=>{
     if(!b.isConnected)return;
     const row=b.parentElement,box=b.getBoundingClientRect(),view=row.getBoundingClientRect();
     if(box.left<view.left)row.scrollLeft+=box.left-view.left-4;
     else if(box.right>view.right)row.scrollLeft+=box.right-view.right+4;
    });
   }
   lastActive=folder.value;
   requestAnimationFrame(arrows);
  }
  const status=el('p','start-status');status.setAttribute('role','status');
  const grid=el('div','start-grid'),more=el('button','secondary-small start-more','さらに表示');
  more.type='button';more.hidden=true;
  const summaryRow=el('div','start-results-row');
  summaryRow.append(status,sort);
  library.append(header,folderBar,summaryRow,grid,more);screen.append(sidebar,library);
  document.getElementById('app').append(screen);
  let currentTab='all',calendarMode=false;
  const taskTabs=el('div','task-source-tabs'),board=el('section','gt-board'),linked=el('section','gt-linked');
  const googleTab=button('Google Task 連携 ToDo',()=>switchSource(true));
  const localTab=button('TT_Note 単独 ToDo',()=>switchSource(false));
  taskTabs.setAttribute('role','group');taskTabs.setAttribute('aria-label','ToDoの種類');
  taskTabs.append(googleTab,localTab);taskTabs.hidden=board.hidden=linked.hidden=true;
  headingRow.after(taskTabs);header.after(board,linked);
  let googleView=TTStorage.getItem('taskSource')!=='local',tick=null,loading=false;
  const visibleGoogle=()=>currentTab==='todo'&&googleView&&!screen.hidden;
  function configureTasks(){
   const todo=currentTab==='todo',live=todo&&googleView;
   library.classList.toggle('google-tasks-view',live);
   taskTabs.hidden=!todo;board.hidden=!live;linked.hidden=true;
   googleTab.setAttribute('aria-pressed',String(googleView));
   localTab.setAttribute('aria-pressed',String(!googleView));
   typeCreate.hidden=currentTab==='all'||live;
   typeCreate.textContent=todo?'＋ 単独ToDo':'＋新規';
   if(todo)typeCreate.setAttribute('aria-label','単独ToDoを新規作成');
   if(!live)return;
   if(tick){tick();return}
   if(loading)return;
   loading=true;board.textContent='読み込み中…';
   import('./task-link.js?v=rc55').then(m=>{
    board.replaceChildren();tick=m.googleBoard(board,visibleGoogle);
   }).catch(()=>{loading=false;board.replaceChildren(button('再読み込み',configureTasks))});
  }
  function switchSource(value){
   if(googleView===value)return;
   googleView=value;TTStorage.setItem('taskSource',value?'google':'local');
   selecting=false;selected.clear();key='';limit=pageSize;
   configureTasks();refresh();
  }
  window.addEventListener('tt-google-moved',()=>{key='';switchSource(true)});
  function binding(n){
   try{return JSON.parse(TTStorage.getItem('googleAuto:'+n.id)||'null')?.listId||''}catch{return ''}
  }
  function renderLinked(){
   const notes=orderNotes(h.notes().filter(n=>noteKind(n)==='todo'&&binding(n)));
   linked.hidden=!notes.length;
   const signature=JSON.stringify(notes.map(n=>[n.id,n.title,n.updatedAt,binding(n)]));
   if(linked.dataset.key===signature)return;
   linked.dataset.key=signature;linked.replaceChildren();
   if(!notes.length)return;
   linked.append(el('h3','','この端末で連携設定したメモ'));
   for(const n of notes){
    const link=button(h.title(n),()=>run(link,()=>h.open(n.id)));
    linked.append(link);
   }
  }
  const calendarPanel=el('section','calendar-library');
  library.append(calendarPanel);calendarPanel.hidden=true;
  library.id='start-list-panel';library.setAttribute('role','tabpanel');
  tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Noteの種類');tabs.setAttribute('aria-orientation','vertical');
  const tabButtons=noteKinds.map(([id,label],i)=>{
   const b=button(label,()=>chooseTab(id));b.id='start-tab-'+id;b.dataset.kind=id;iconContent(b,id,label);b.setAttribute('role','tab');b.setAttribute('aria-controls',library.id);
   b.setAttribute('aria-selected',String(id==='all'));b.tabIndex=id==='all'?0:-1;
   b.onkeydown=e=>{if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();const j=e.key==='Home'?0:e.key==='End'?noteKinds.length-1:(i+(e.key==='ArrowUp'?-1:1)+noteKinds.length)%noteKinds.length;tabButtons[j].click();tabButtons[j].focus()}};
   tabs.append(b);return b;
  });
  library.setAttribute('aria-labelledby',tabButtons[0].id);
  function chooseTab(id){
   if(currentTab===id)return;
   remembered.set(currentTab,folder.value);
   folder.value=remembered.get(id)||'';
   lastActive=null;
   currentTab=id;calendarMode=id==='calendar';library.classList.toggle('calendar-mode',calendarMode);
   iconContent(heading,id,noteKinds.find(([name])=>name===id)[1]);
   library.setAttribute('aria-labelledby','start-tab-'+id);
   for(const b of tabButtons){b.setAttribute('aria-selected',String(b.dataset.kind===id));b.tabIndex=b.dataset.kind===id?0:-1}
   headingCreate.hidden=id!=='all';typeCreate.hidden=id==='all';typeCreate.setAttribute('aria-label','新規'+noteKinds.find(([name])=>name===id)[2]);
   search.placeholder=(id==='all'?'Note':noteKinds.find(([name])=>name===id)[2])+'名で検索';
   search.setAttribute('aria-label',search.placeholder);kind.hidden=id!=='all';kind.value='';search.value='';
   configureTasks();calendarPanel.hidden=!calendarMode;fields.open=false;pairMenu.open=false;globalCreate.open=false;headingCreate.open=false;
   selecting=false;selected.clear();limit=pageSize;key='';refresh();
  }
  function addLatest(target,n,latest){
   const k=latest.get(n.id);
   if(k)target.append(iconContent(el('span','start-badge category-recent recent-'+k),k,kindLabel(n)+'最新'));
  }
  function renderCalendars(){
   const latest=latestByKind(h.notes());let marked=false;
   const entries=[]
   for(const n of h.notes())for(const [i,p] of (n.pages||[]).entries()){
    const m=calendarPaper.exec(p.background?.asset?.name)
    if(m)entries.push({n,p,i,day:m[2],type:m[1]})
   }
   entries.sort((a,b)=>b.day.localeCompare(a.day)||b.n.updatedAt-a.n.updatedAt)
   const sig=JSON.stringify(entries.map(({n,p,i})=>[n.id,n.updatedAt,p.id,i]))
   if(key==='cal'+sig)return
   key='cal'+sig;stopPreviews();grid.replaceChildren();calendarPanel.replaceChildren()
   const views=el('div','cal-views')
   for(const [id,label] of [['W8','週間'],['M1','月間'],['T1','3日'],['D1','1日']]){
    const b=button('',()=>run(b,()=>h.planner(id)));b.classList.add('cal-view-card');b.setAttribute('aria-label',label+'を開く');
    const preview=plannerPreview(id),caption=el('strong','cal-view-caption',label+'（見本）');
    b.append(preview,caption);views.append(b);
    h.plannerPreview?.(id,preview).then(count=>{if(typeof count==='number')caption.textContent=label+(count<0?'':' ・ '+count+'件')}).catch(()=>{});
   }
   calendarPanel.append(views,el('h3','','カレンダーメモ　'+entries.length+'件'))
   if(!entries.length)calendarPanel.append(el('p','','手帳に書き込んだ日別メモや、作成したカレンダー用紙がここに並びます。'))
   const cards=el('div','start-grid')
   for(const {n,p,i,day,type} of entries){
    const b=button('',()=>run(b,()=>h.calendarPage(n.id,p.id)))
    b.className='start-card calendar-entry';if(!marked&&latest.get(n.id)==='calendar'){addLatest(b,n,latest);marked=true}
    const sample=(p.texts||[]).map(x=>x.text).filter(Boolean).join('　').slice(0,100)
    b.append(el('small','',day+'　'+(['W8','W9'].includes(type)?'旧用紙 ':'')+({M:'月',W:'週',D:'1日',T:'3日'}[type[0]])+'　'+(i+1)+'ページ'),iconContent(el('strong','start-card-title'),'calendar',h.title(n)),el('span','',sample||((p.strokes||[]).length?'手書きあり':'用紙を開く')))
    cards.append(b)
   }
   calendarPanel.append(cards)
  }
  const pageSize=24;
  let limit=pageSize,key='',observer=null,frame=0,working=false,opening=false,generation=0;
  const queue=[];
  function stopPreviews(){
   generation++;observer?.disconnect();observer=null;queue.length=0;
   cancelAnimationFrame(frame);frame=0;
  }
  async function run(button,action){
   if(opening)return;
   opening=true;button.disabled=true;
   try{await action();}
   catch(error){h.notify(error.message||'メモを開けませんでした');}
   finally{opening=false;button.disabled=false;if(selectionCommands.includes(button))refresh();}
  }
  function queuePreview(){
   if(screen.hidden||frame||working||!queue.length)return;
   frame=requestAnimationFrame(async()=>{
    frame=0;const {page,preview,version,meeting}=queue.shift()||{};
    if(screen.hidden||version!==generation||!preview?.isConnected){queuePreview();return;}
    working=true;
    try{
     const image=await h.preview(page,()=>!screen.hidden&&version===generation&&preview.isConnected,meeting);
     if(image&&!screen.hidden&&version===generation&&preview.isConnected){
      image.setAttribute('aria-hidden','true');preview.replaceChildren(image);
     }
    }catch{}
    finally{working=false;queuePreview();}
   });
  }
  function card(note,device,cloud,latest){
   const first=firstPage(note),meeting=noteKind(note)==='note'?meetingPreview(note,first):null;
   const page=meeting?.page||first,text=meeting?meeting.body:previewText(note,page);
   const visual=!!(page?.strokes?.length||page?.background||page?.objects?.length);
   const button=el('button','start-card'),name=h.title(note);
   button.type='button';button.setAttribute('aria-label',name+'を開く');
   const badges=el('div','start-card-badges');addLatest(badges,note,latest);
   if(currentTab==='note'||currentTab==='all'){button.dataset.note=note.id;handle(badges,'フォルダのタブへドラッグして移動')}
   if(note.id===device.id){
    badges.append(iconContent(el('span','start-badge device-recent'),'device',device.edited?'この端末で最後に編集':'この端末で前回開いた'));
    button.classList.add('device-recent');
   }
   if(note.id===cloud?.id){
    badges.append(iconContent(el('span','start-badge cloud-recent'),'cloud','クラウド最新'));
    button.classList.add('cloud-recent');
   }
   const preview=el('div','start-preview');
   const fallback=text||(visual?'手書き・資料のプレビュー':note.attachments?.length?'添付のあるメモ':'空のメモ');
   let content=preview;
   if(meeting){
    preview.classList.add('meeting-preview');content=el('div','meeting-sample');
    preview.append(el('span','meeting-summary',meeting.heading),content);
   }
   content.append(el('span','',fallback));
   const meta=el('span','start-card-meta',kindLabel(note)+'　·　'+h.date(note.updatedAt));
   const footer=el('span','note-card-footer'),recording=window.TTRecordings?.badge(note);footer.append(meta);folderBadge(footer,note,h.folderPath,colors,folder.value);
   if(recording){footer.append(recording);button.setAttribute('aria-label',name+'を開く（録音有）');}
   button.append(badges,preview,iconContent(el('strong','start-card-title'),noteKind(note),name),footer);
   button.classList.toggle('start-card-selected',selected.has(note.id));if(selecting){button.setAttribute('aria-pressed',String(selected.has(note.id)));badges.append(el('span','start-selection-mark',selected.has(note.id)?([...selected].indexOf(note.id)+1)+' 番目':'選択'));}button.onclick=()=>{if(selecting){selected.has(note.id)?selected.delete(note.id):selected.add(note.id);key='';refresh();}else run(button,()=>h.open(note.id));};
   if(visual){
    const item={page,preview:content,meeting:!!meeting,version:generation};
    if(observer){
     button.previewItem=item;observer.observe(button);
    }else queue.push(item);
   }
   return button;
  }
  function refresh(){
   if(screen.hidden)return;
   folderBar.hidden=!['all','note'].includes(currentTab);fallbackManage.hidden=!folderBar.hidden;
   if(calendarMode)return renderCalendars();
   if(visibleGoogle()){stopPreviews();grid.replaceChildren();key='';return renderLinked()}
   const query=search.value.trim().normalize('NFKC').toLocaleLowerCase('ja-JP'),device=h.device(),cloud=h.cloud();
   const folderValue=folder.value,folderItems=[['','すべてのフォルダ'],['__none__','未分類'],...(h.folders?.()||[]).map(f=>[f.id,h.folderPath?.(f.id)||f.title||'フォルダ'])];
   const manageFolders=el('optgroup'),visibleFolders=el('optgroup');manageFolders.label='フォルダの管理';visibleFolders.label='表示するフォルダ';
   fill(manageFolders,[[createFolderValue,'＋ 新しいフォルダを作成…']],'');fill(visibleFolders,folderItems,'');folder.replaceChildren(manageFolders,visibleFolders);
   selectedFolder=folderItems.some(([id])=>id===folderValue)?folderValue:'';folder.value=selectedFolder;folder.title=folderItems.find(([id])=>id===selectedFolder)[1];
   const all=h.notes().filter(n=>currentTab!=='todo'||!binding(n)),latest=latestByKind(all);for(const id of selected)if(!all.some(n=>n.id===id))selected.delete(id);const matching=filterNotes(all,query,{kind:currentTab==='all'?kind.value:currentTab,days:days.value});
   showFolders(folderItems,matching);
   const rows=orderNotes(folder.value?matching.filter(n=>(n.folderId||'__none__')===folder.value):matching,sort.value);
   selectionButton.textContent=selecting?'選択終了（'+selected.size+'件）':'選択';selectionButton.setAttribute('aria-pressed',String(selecting));mergeButton.disabled=selected.size<2||opening;selectedPair.disabled=selected.size!==2;selectedActions.hidden=!selecting;selectionCount.textContent=selected.size+'件を選択';for(const b of selectionCommands)b.disabled=!selected.size||opening;renameButton.disabled=selected.size!==1||opening;const targetFolder=destination.value;fill(destination,[['','未分類'],...(h.folders?.()||[]).map(f=>[f.id,h.folderPath?.(f.id)||f.title||'フォルダ'])],targetFolder);
   const shown=rows.slice(0,limit);
   const nextKey=JSON.stringify([[...latest],query,kind.value,days.value,folder.value,sort.value,selecting,[...selected],device,cloud,rows.length,folderItems,shown.map(n=>[n.id,n.updatedAt,n.folderId])]);
   if(nextKey===key)return;
   key=nextKey;stopPreviews();
   if(typeof IntersectionObserver==='function'){
    observer=new IntersectionObserver(entries=>{
     for(const entry of entries)if(entry.isIntersecting){
      observer?.unobserve(entry.target);queue.push(entry.target.previewItem);
     }
     queuePreview();
    },{root:screen,rootMargin:'120px'});
   }
   const cards=shown.map(n=>card(n,device,cloud,latest));
   grid.replaceChildren(...cards);
   status.textContent=rows.length?rows.length.toLocaleString('ja-JP')+'件の'+noteKinds.find(([id])=>id===currentTab)[2]:query?'該当するNoteが見つかりません。':'表示するNoteはありません。';
   more.hidden=shown.length>=rows.length;
   queuePreview();
  }
  search.oninput=()=>{limit=pageSize;refresh();};
  more.onclick=()=>{limit+=pageSize;refresh();};
  let listScroll=0;
  function open(){
   screen.hidden=false;document.body.classList.add('start-screen-open');
   if(visibleGoogle())configureTasks();refresh();screen.scrollTop=listScroll;heading.focus({preventScroll:true});
  }
  function close(){
   if(screen.hidden)return;
   listScroll=screen.scrollTop;stopPreviews();calendarPanel.replaceChildren();key='';grid.replaceChildren();screen.hidden=true;
   document.body.classList.remove('start-screen-open');
  }
  function quickOpen(){
   if(document.getElementById('note-switch-dialog'))return;
   const dialog=el('dialog','note-switch-dialog');dialog.id='note-switch-dialog';dialog.setAttribute('aria-labelledby','note-switch-heading');
   const head=el('div','dialog-head'),title=el('h2','','Note切替');title.id='note-switch-heading';
   const closeButton=button('閉じる',()=>dialog.close());head.append(title,closeButton);
   const body=el('div','dialog-body'),controls=el('div','note-switch-controls'),query=el('input','start-search');
   query.type='search';query.placeholder='Note名で検索';query.setAttribute('aria-label','Note名で検索');
   const category=el('select');category.setAttribute('aria-label','Noteの種類');fill(category,noteKinds.map(([id,label])=>[id,label]),currentTab);
   const allButton=button('一覧画面へ',()=>{dialog.close();h.returnToList()});
   controls.append(query,category,allButton);
   const rows=el('div','note-switch-rows');rows.setAttribute('aria-label','Noteを選択');
   const footer=el('div','note-switch-footer');
   const active=h.notes().find(n=>n.id===h.activeId?.());
   if(active&&noteKind(active)!=='calendar'){
    const label=el('label','','現在のNoteの種類'),choice=el('select');
    fill(choice,[['note','メモ'],['todo','ToDo'],['shopping','チェックリスト']],noteKind(active));label.append(choice);
    const apply=button('変更',()=>run(apply,async()=>{await h.classify([active.id],choice.value);render()}));footer.append(label,apply);
   }
   function render(){
    const all=h.notes(),latest=latestByKind(all);const matches=orderNotes(filterNotes(all,query.value,{kind:category.value}),sort.value);
    rows.replaceChildren();
    for(const n of matches){
     const row=button('',async()=>{if(opening)return;await run(row,async()=>{if(await h.open(n.id))dialog.close()})});
     row.className='note-switch-row';row.append(iconContent(el('strong',''),noteKind(n),h.title(n)),el('small','',h.date(n.updatedAt)));
     addLatest(row,n,latest);if(n.id===h.activeId?.()){row.classList.add('current');row.setAttribute('aria-current','true')}
     rows.append(row);
    }
    if(!matches.length)rows.append(el('p','start-status','該当するNoteはありません。'));
   }
   query.oninput=category.onchange=render;body.append(controls,rows,footer);dialog.append(head,body);document.body.append(dialog);
   dialog.addEventListener('close',()=>dialog.remove(),{once:true});render();dialog.showModal();closeButton.focus();
  }
  return {open,close,refresh,quickOpen,active:()=>!screen.hidden};
 }
 function folderBadge(footer,note,path,colors=new Map(),active){
  const id=note.folderId;
  if(!id)return;
  const full=path?.(id);
  if(!full)return;
  const badge=document.createElement('span');
  badge.textContent=full.split(' / ').pop();badge.title=full;
  badge.style.cssText='font:500 11px/1.55 sans-serif;padding:1px 7px;border-radius:5px;min-width:0;max-width:42%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:hsl('+folderHue(id,colors)+(active===id?' 66% 85%':' 64% 94%')+');color:hsl('+folderHue(id,colors)+' 53% 24%)';
  footer.append(badge);
 }
 function folderRemoval(items,id,stamp){
  const live=items.filter(x=>!x.deleted),f=live.find(x=>x.kind==='folder'&&x.id===id);
  if(!f)throw Error('フォルダが見つかりません');
  const parent=f.parentId||'',key=x=>x.title.normalize('NFKC').toLowerCase();
  const siblings=new Set(live.filter(x=>x.kind==='folder'&&x.id!==id&&(x.parentId||'')===parent).map(key));
  const changes=[];
  for(const n of live){
   if(n.kind==='folder'&&n.parentId===id){
    if(siblings.has(key(n)))throw Error('移動先に同名の「'+n.title+'」があります。先に名前を変更してください。');
    siblings.add(key(n));changes.push({...n,parentId:parent,updatedAt:stamp});
   }else if(n.kind!=='folder'&&n.folderId===id)changes.push({...n,folderId:parent,updatedAt:stamp});
  }
  return [...changes,{...f,deleted:true,updatedAt:stamp}];
 }
 function pageSubset(n,ids){
  const wanted=new Set(ids),pages=[],lists={};
  for(const [i,p] of n.pages.entries())if(wanted.has(p.id)){
   const copy=structuredClone(p);
   if(!i||!wanted.has(n.pages[i-1].id))detachPage(copy);
   pages.push(copy);
  }
  if(!pages.length||pages.length!==wanted.size)throw Error('ページを選び直してください');
  for(const k of ['todo','shopping']){
   const items=(n.lists?.[k]||[]).filter(t=>wanted.has(t.pageId||n.pages[0].id));
   const keep=new Set(items.map(t=>t.id));
   lists[k]=items.map(t=>({...t,pageId:t.pageId||n.pages[0].id,parentId:keep.has(t.parentId)?t.parentId:''}));
  }
  return {pages,lists};
 }
 function detachPage(p){
  if(!p)return;
  const body=p.texts?.find(t=>t.id==='tt-notes-body');
  if(body)body.pageBreakBefore='hard';
  p.listPageBreakBefore='hard';
 }
 function combinePages(dst,parts,index,uid){
  if(index<0||index>dst.pages.length||!Number.isInteger(index))throw Error('挿入位置を確認してください');
  if(dst.pages.length+parts.reduce((a,b)=>a+b.pages.length,0)>300)throw Error('1件につき300ページまでです');
  detachPage(dst.pages[index]);
  const added=[];
  dst.lists||={};
  for(const part of parts){
   const copy=duplicate(part,dst.id,dst.title,uid,0);
   added.push(...copy.pages);
   for(const k of ['todo','shopping']){
    const list=dst.lists[k]??=[];
    list.push(...copy.lists[k]);
    if(list.length>1000)throw Error('リストの項目が1000件を超えます');
   }
  }
  dst.pages.splice(index,0,...added);dst.pageIndex=index;
  const order=new Map(dst.pages.map((p,i)=>[p.id,i]));
  for(const list of Object.values(dst.lists))list.sort((a,b)=>(order.get(a.pageId)||0)-(order.get(b.pageId)||0));
  return added;
 }
 return {levelsFor,reorderTabs,folderGroups,pageSubset,combinePages,folderRemoval,meetingPreview,latestByKind,duplicate,init,filterNotes,folderBadge,noteKind,hasListContent,orderNotes,noteIcon};
})();
