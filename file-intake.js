window.TTFileIntake=(()=>{
 const inbox='tt-notes-incoming',el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};let hooks;
 function open(files=[],receipt=null){
  const dialog=el('dialog'),title=el('h2','PDF・画像の取り込み'),body=el('div'),mode=el('select'),target=el('select'),message=el('p'),input=el('input'),next=el('button','ファイルを選んで取り込む'),cancel=el('button','閉じる');dialog.className='file-tools-dialog intake-dialog';body.className='dialog-body';mode.setAttribute('aria-label','取り込み方法');target.setAttribute('aria-label','取り込み先のメモ');input.type='file';input.multiple=true;input.accept='.pdf,application/pdf,image/*';input.hidden=true;
  for(const [value,text] of [['new-background','新規メモの背景資料'],['new-objects','新規メモの図挿入'],['existing-background','既存メモの背景資料'],['existing-objects','既存メモの図挿入']]){const o=el('option',text);o.value=value;mode.append(o);}
  if(!receipt)mode.add(new Option('ページを振り分けて新規Noteを作成','group'),0);
  const notes=hooks.allNotes().sort((a,b)=>b.updatedAt-a.updatedAt);for(const n of notes){const o=el('option',n.title||'無題');o.value=n.id;target.append(o);}if(hooks.current())target.value=hooks.current().id;
  const refresh=()=>{target.hidden=!mode.value.startsWith('existing');next.textContent=files.length?'選択した'+files.length+'ファイルを取り込む':'ファイルを選んで取り込む';next.disabled=mode.value.startsWith('existing')&&!notes.length;};mode.onchange=refresh;refresh();
  const importFiles=async selected=>{next.disabled=true;try{if(!selected.length)throw Error('PDF・画像を選択してください');if(mode.value==='group'){mode.disabled=cancel.disabled=true;dialog.oncancel=e=>e.preventDefault();message.textContent='プレビュー準備中…';try{await previewGroups(selected,'',message);dialog.close();return}finally{mode.disabled=cancel.disabled=false;dialog.oncancel=null}}
   if(mode.value.startsWith('new'))await hooks.createNew();else if(!await hooks.selectNote(target.value))throw Error('メモを開けませんでした');if(!hooks.current())throw Error('取り込み先のメモを開けませんでした');dialog.close();await window.SumiMedia.importFiles(selected,mode.value.endsWith('objects')?'objects':'background',async()=>{if(receipt){const cache=await caches.open(inbox),meta=await cache.match(receipt),paths=meta?(await meta.json()).files.map(x=>x.path):[];await Promise.all(paths.map(p=>cache.delete(p)));await cache.delete(receipt);}});}catch(e){message.textContent=e.message;next.disabled=false;}};
  next.onclick=()=>files.length?importFiles(files):input.click();input.onchange=()=>{const selected=[...input.files];input.value='';if(selected.length)importFiles(selected);};cancel.onclick=()=>dialog.close();const help=el('p','Android：ホーム画面に追加したTT_Notesを共有先に選べます。iPhone・iPad：PDFを「ファイル」に保存し、ここから選択してください。');help.className='feedback';body.append(mode,target,help,message,next,cancel,input);dialog.append(title,body);dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
 }
 const root=new URL('./__shared_inbox/',location.href).href;
 async function removeReceipt(receipt){
  const cache=await caches.open(inbox),meta=await cache.match(receipt);
  if(meta)for(const f of (await meta.json()).files)await cache.delete(f.path);
  await cache.delete(receipt);
 }
 function receive(text='',files=[],receipt=null){
  const d=el('dialog'),body=el('div'),input=el('textarea'),feedback=el('p'),names=el('p');
  d.className='file-tools-dialog intake-dialog';body.className='dialog-body';
  input.value=text;input.rows=6;input.placeholder='テキスト・URLを貼り付け';input.style.cssText='width:100%;box-sizing:border-box;font-size:16px';
  function button(label,fn){const b=el('button',label);b.type='button';b.onclick=fn;body.append(b);return b}
  function refresh(){names.textContent=files.map(f=>f.name).join('、');names.style.overflowWrap='anywhere'}
  const picker=el('input');picker.type='file';picker.multiple=true;picker.accept='image/*';picker.hidden=true;
  picker.onchange=()=>{files=[...picker.files];refresh()};
  const addImages=arr=>{files=arr;refresh()};
  input.onpaste=e=>{const imgs=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));if(imgs.length){e.preventDefault();addImages(imgs)}};
  body.append(input,names,picker);refresh();
  if(!receipt){
   button('クリップボードから貼り付け',async()=>{
    try{
     if(!navigator.clipboard.read){input.value=await navigator.clipboard.readText();return}
     const items=await navigator.clipboard.read(),images=[],texts=[];
     for(const item of items){
      const type=item.types.find(t=>t.startsWith('image/'));
      if(type)images.push(new File([await item.getType(type)],'貼付画像.'+type.split('/')[1],{type}));
      else if(item.types.includes('text/plain'))texts.push(await (await item.getType('text/plain')).text());
     }
     if(images.length)addImages(images);
     if(texts.length)input.value=texts.join('\n');
     if(!texts.length&&!images.length)throw Error();
    }catch{feedback.textContent='入力欄を長押ししてペーストするか、写真を選択してください。';input.focus()}
   });
   button('写真を選択',()=>picker.click());
  }
  body.append(feedback);
  const save=button('新規メモに取り込む',async()=>{
   const value=input.value;
   if(!value.trim()&&!files.length){feedback.textContent='文字または画像を指定してください。';return}
   if(value.length>500000){feedback.textContent='本文は50万文字以内にしてください。';return}
   save.disabled=true;
   try{
    const n=await hooks.createNew('note',value);
    if(!n||hooks.current()?.id!==n.id)throw Error('新規メモを開けませんでした。');
    d.close();
    if(files.length)await window.SumiMedia.importFiles(files,'objects',async()=>{if(receipt)await removeReceipt(receipt)});
    else if(receipt)await removeReceipt(receipt);
   }catch(e){save.disabled=false;feedback.textContent=e.message;if(!d.open)hooks.notify(e.message)}
  });
  button('閉じる',()=>d.close());
  if(receipt)button('受信データを破棄',async()=>{if(confirm('未取り込みの共有データを破棄しますか？')){await removeReceipt(receipt);d.close()}});
  else if(window.caches)button('未取り込みの共有を開く',async()=>{
   const cache=await caches.open(inbox),first=(await cache.keys()).find(k=>k.url.startsWith(root)&&!k.url.slice(root.length).includes('/'));
   if(first){d.close();load(first.url).catch(e=>hooks.notify(e.message))}else feedback.textContent='未取り込みの共有はありません。';
  });
  d.append(el('h2','共有・貼り付け'),body);document.body.append(d);d.onclose=()=>d.remove();d.showModal();input.setSelectionRange(0,0);input.scrollTop=0;
 }
 async function load(receipt){
  const cache=await caches.open(inbox),meta=await cache.match(receipt);
  if(!meta)throw Error('この共有は取り込み済みか、端末に残っていません。');
  const record=await meta.json(),files=[];
  for(const f of record.files){
   const stored=await cache.match(f.path);if(!stored)throw Error('画像を読み込めませんでした。');
   files.push(new File([await stored.blob()],f.name,{type:f.type}));
  }
  receive(record.text||'',files,receipt);
 }
 async function resume(){
  const u=new URL(location.href),id=u.searchParams.get('shared'),error=u.searchParams.has('share-error');
  if(!id&&!error&&u.hash!=='#receive')return;
  history.replaceState(history.state,'',u.pathname);
  if(error)return hooks.notify('共有を受け取れませんでした。文字または画像を20枚以内で共有してください。');
  if(id&&/^[a-z0-9-]{1,100}$/i.test(id))return load(root+id);
  receive();
 }
 function groupPages(rows){
  const groups=[];
  for(const r of rows){
   if(r.mode==='skip')continue;
   if(r.mode==='new'||!groups.length)groups.push({first:r,title:r.title,folder:r.folder,pages:[]});
   groups.at(-1).pages.push(r.page);
  }
  return groups;
 }
 async function previewGroups(files,initial,status,oneNote=false){
  const rows=[],urls=[];
  for(const f of files){
   if(f.size>32*1024*1024)throw Error('1ファイル32MB以内で選んでください。');
   const pages=await SumiImport.convert(f,s=>status.textContent=s,{oneNote});
   if(rows.length+pages.length>60)throw Error('60ページ以内に分けてください。');
   for(const [i,page] of pages.entries()){
    const num=rows.length+1;
    rows.push({page:{...page,num},mode:num===1?'new':'join',folder:initial,title:page.heading||f.name.replace(/\.[^.]+$/,'').slice(0,125)+(num===1?'':' p.'+(i+1))});
   }
  }
  if(!rows.length)throw Error('ページがありません');
  const d=el('dialog'),head=el('header'),grid=el('div'),foot=el('footer'),info=el('span'),all=el('select'),save=el('button','取り込む'),cancel=el('button','閉じる');
  d.className='page-import';grid.className='pi-grid';save.className='primary-small';
  const folders=hooks.folders().map(f=>[hooks.folderPath(f.id),f.id]).sort((a,b)=>a[0].localeCompare(b[0],'ja'));
  function destinations(s){s.add(new Option('未分類',''));for(const [name,id] of folders)s.add(new Option(name,id));s.value=initial;s.setAttribute('aria-label','保存先フォルダ')}
  destinations(all);
  const action=(label,fn)=>{const b=el('button',label);b.className='secondary-small';b.onclick=fn;return b};
  const set=mode=>{rows.forEach((r,i)=>{r.select.value=r.mode=i?mode:'new'});update()};
  head.append(el('strong','ページを振り分け'),action('すべて1つにまとめる',()=>set('join')),action('1ページずつ分ける',()=>set('new')),all,action('全件に適用',()=>{for(const r of rows)r.dest.value=r.folder=all.value;update()}));
  for(const r of rows){
   const card=el('article'),image=el('img'),select=el('select'),name=el('input'),dest=el('select'),tag=el('b'),meta=el('div');
   const url=URL.createObjectURL(r.page.blob);urls.push(url);
   image.loading='lazy';image.src=url;image.alt='ページ '+r.page.num;
   const zoom=action('',()=>{
    const box=el('dialog'),full=el('img');box.className='pi-large';full.src=url;full.alt=image.alt;
    box.append(action('閉じる',()=>box.close()),full);box.onclose=()=>box.remove();document.body.append(box);box.showModal();
   });zoom.append(image);zoom.className='pi-zoom';zoom.title='拡大表示';
   select.add(new Option('ここから新しいNote','new'));
   if(r.page.num>1)select.add(new Option('前のNoteにまとめる','join'));
   select.add(new Option('取り込まない','skip'));select.value=r.mode;
   select.setAttribute('aria-label',image.alt+'の取り込み方法');
   destinations(dest);name.value=r.title;name.maxLength=140;name.setAttribute('aria-label','Note名');
   name.oninput=()=>r.title=name.value;dest.onchange=()=>r.folder=dest.value;
   select.onchange=()=>{r.mode=select.value;update()};
   Object.assign(r,{select,dest,tag,card,meta,name});
   if(oneNote)meta.append(el('small',r.page.heading?'タイトル候補（変更可）':'タイトル未検出・ファイル名を使用'));
   meta.append(name,dest);card.append(tag,zoom,select,meta);grid.append(card);
  }
  function update(){
   const groups=groupPages(rows);let index=0;
   for(const r of rows){
    const skip=r.mode==='skip',first=groups[index]?.first===r;
    if(first)index++;
    r.meta.hidden=!first;r.card.classList.toggle('pi-skip',skip);
    r.tag.textContent='P.'+r.page.num+'　'+(skip?'除外':'Note '+index+(first?' ・ '+groups[index-1].pages.length+'ページ':' に続ける'));
   }
   info.textContent=rows.filter(r=>r.mode!=='skip').length+'ページ → '+groups.length+'件のNote';save.disabled=!groups.length;
  }
  cancel.className='secondary-small';cancel.onclick=()=>d.close();
  d.onclose=()=>{urls.forEach(u=>URL.revokeObjectURL(u));d.remove()};
  d.oncancel=e=>{if(cancel.disabled)e.preventDefault()};
  save.onclick=async()=>{
   const groups=groupPages(rows);
   if(groups.some(g=>!g.title.trim())){info.textContent='Note名を入力してください';return}
   head.inert=grid.inert=cancel.disabled=save.disabled=true;info.textContent='保存中…';
   try{await hooks.importPageGroups(groups);d.close();hooks.notify(groups.length+'件のNoteを作成しました')}
   catch(e){info.textContent=e.message;head.inert=grid.inert=cancel.disabled=save.disabled=false}
  };
  foot.append(info,cancel,save);d.append(head,el('p','画像を押すと拡大。Noteごとに名前と保存先を指定できます。選んだページを背景として保存し、元ファイルは添付しません。'),grid,foot);
  document.body.append(d);update();d.showModal();
 }
 function oneNote(){
  const d=el('dialog'),form=el('form');
  d.className='folder-dialog';
  const help=el('p','OneNoteの「ファイル」→「エクスポート」でページまたはセクションを保存し、1ファイルずつ選択してください。');
  const file=el('input');file.type='file';file.accept='.pdf,.docx';
  const folder=el('select'),label=el('label','保存先');
  folder.add(new Option('未分類',''));
  for(const f of hooks.folders().sort((a,b)=>hooks.folderPath(a.id).localeCompare(hooks.folderPath(b.id),'ja')))folder.add(new Option(hooks.folderPath(f.id),f.id));
  label.append(folder);
  const msg=el('p'),go=el('button','新規メモに取り込む'),cancel=el('button','閉じる');
  msg.setAttribute('role','status');go.className='primary-small';go.disabled=true;cancel.type='button';cancel.className='secondary-small';cancel.onclick=()=>d.close();
  const titleLabel=el('label','Note名（変更可）'),title=el('input');title.maxLength=140;titleLabel.append(title);titleLabel.hidden=true;
  let word=null;
  file.onchange=()=>{word=null;titleLabel.hidden=true;titleLabel.style.display='none';go.textContent='新規メモに取り込む';go.disabled=!file.files.length;msg.textContent=''};
  form.append(el('h2','OneNoteから取り込む'),help,el('p','PDF ｜ 手書きや図を含む見た目を維持。次の画面でページを選んで書き込めます（60ページまで）。'),el('p','Word（.docx）｜ 編集できる本文のみ。手書き・画像・書式・表の配置は取り込みません。'),el('p','各32MBまで。先頭ページのタイトルを自動判別します。読み取れない場合はファイル名を使います。通常のメモと同じ同期設定が適用されます。'),file,label,titleLabel,msg,go,cancel);titleLabel.style.display="none";
  d.append(form);document.body.append(d);d.onclose=()=>d.remove();d.oncancel=e=>{if(file.disabled)e.preventDefault()};d.showModal();
  form.onsubmit=async e=>{
   e.preventDefault();const f=file.files[0];if(!f||file.disabled)return;
   try{
    file.disabled=folder.disabled=go.disabled=cancel.disabled=true;
    if(!/\.(pdf|docx)$/i.test(f.name)||!f.size||f.size>32*1024*1024)throw Error('32MB以内のPDFかWord（.docx）を選んでください。');
    const pdf=/\.pdf$/i.test(f.name);
    msg.textContent='読み込み中…';
    if(pdf&&!(await f.slice(0,1024).text()).includes('%PDF-'))throw Error('PDFを確認してください。');
    if(pdf){await previewGroups([f],folder.value,msg,true);d.close();return}
    if(!word){
     word=await window.SumiImport.oneNoteWord(f);
     title.value=word.heading||f.name.slice(0,-5).slice(0,140);
     titleLabel.hidden=false;titleLabel.style.display='grid';title.focus();
     msg.textContent=word.heading?'タイトル候補をご確認ください。':'タイトルを判別できないためファイル名を使用します。';
     go.textContent='この名前で取り込む';return;
    }
    if(!title.value.trim())throw Error('Note名を入力してください。');
    const n=await hooks.createNew('note',word.body,{title:title.value.trim(),folderId:folder.value});
    if(!n||hooks.current()!==n)throw Error('取り込み先を開けませんでした。メモ一覧をご確認ください。');
    d.close();
    hooks.notify('OneNoteの本文を取り込みました');
   }catch(e){if(d.open)msg.textContent=e.message;else hooks.notify(e.message)}
   finally{file.disabled=folder.disabled=go.disabled=cancel.disabled=false}
  };
 }
 function init(h){hooks=h;for(const parent of [document.querySelector('.start-actions'),document.querySelector('#note-actions .workspace-menu-panel')])if(parent){const b=el('button','PDF・画像を取り込む');b.type='button';b.className='secondary-small';b.onclick=()=>{document.getElementById('note-actions').open=false;open();};const share=el('button','共有・貼り付け');share.className='secondary-small';share.type='button';share.onclick=()=>{document.getElementById('note-actions').open=false;receive()};const one=el('button','OneNote取込');one.type='button';one.className='secondary-small';one.onclick=()=>{document.getElementById('note-actions').open=false;oneNote()};if(parent.classList.contains('start-actions')){
    const menu=el('details'),trigger=el('summary','取り込み・共有'),options=el('div');
    menu.className='intake-menu';trigger.append(el('span','▾'));
    options.append(b,one,share);menu.append(trigger,options);parent.append(menu);
    options.onclick=()=>menu.open=false;
    menu.ontoggle=()=>{if(menu.open)parent.querySelector('.start-global-new').open=false};
   }else parent.append(b,one,share);}window.addEventListener('hashchange',()=>resume().catch(e=>h.notify(e.message)));resume().catch(e=>h.notify(e.message));}
 return {init,open,groupPages};
})();
