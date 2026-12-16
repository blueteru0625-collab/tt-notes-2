/* All-memo audio index. Blobs are fetched only for playback/download. */
window.TTRecordings=(()=>{
 const key=(noteId,assetId)=>JSON.stringify([noteId,assetId]);
 function badge(note){
  if(!Array.isArray(note?.attachments)||!note.attachments.some(asset=>asset?.kind==='audio'&&!asset.deletedAt))return null;
  const mark=document.createElement('span');mark.className='note-recording-badge';mark.title='保存済みの録音があります';
  const dot=document.createElement('span');dot.className='note-recording-dot';dot.textContent='●';dot.setAttribute('aria-hidden','true');
  const label=document.createElement('span');label.textContent='録音有';mark.append(dot,label);return mark;
 }
 function entries(notes,{query='',trash=false,noteId=''}={}){
  const search=query.trim().normalize('NFKC').toLocaleLowerCase();
  return notes.filter(n=>!n.deleted&&n.kind!=='folder'&&(!noteId||n.id===noteId)).flatMap(note=>(note.attachments||[])
   .filter(asset=>asset.kind==='audio'&&!!asset.deletedAt===trash)
   .map(asset=>({key:key(note.id,asset.id),note,asset})))
   .filter(({note,asset})=>!search||[note.title,asset.name,...(note.transcripts||[]).filter(t=>t.assetId===asset.id).map(t=>t.text)].join(' ').normalize('NFKC').toLocaleLowerCase().includes(search))
   .sort((a,b)=>(b.asset.createdAt||0)-(a.asset.createdAt||0)||a.key.localeCompare(b.key));
 }
 function changedNotes(notes,keys,operation,value,stamp=Date.now()){
  const chosen=new Set(keys);if(!['rename','delete','restore'].includes(operation))throw Error('対応していない操作です');
  const name=operation==='rename'?String(value||'').trim():'';if(operation==='rename'&&(!name||name.length>240))throw Error('録音名は1〜240文字で入力してください');
  const out=[];
  for(const note of notes){if(note.deleted||note.kind==='folder')continue;let changed=false;
   const attachments=(note.attachments||[]).map(asset=>{
    if(asset.kind!=='audio'||!chosen.has(key(note.id,asset.id)))return asset;
    if(operation==='rename'&&(asset.deletedAt||asset.name===name)||operation==='delete'&&asset.deletedAt||operation==='restore'&&!asset.deletedAt)return asset;
    const next={...asset};if(operation==='rename')next.name=name;else if(operation==='delete')next.deletedAt=stamp;else delete next.deletedAt;changed=true;return next;
   });
   if(changed)out.push({...note,attachments,updatedAt:Math.max(stamp,(note.updatedAt||0)+1)});
  }return out;
 }
 function install(h){
  const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(cls)node.className=cls;return node;};
  const button=(text,action)=>{const node=el('button',text,'secondary-small');node.type='button';node.onclick=action;return node;};
  const dialog=el('dialog',null,'recordings-library');dialog.id='recordings-library';dialog.setAttribute('aria-labelledby','recordings-library-title');
  const heading=el('div',null,'dialog-head'),title=el('h2','すべてのメモの録音');title.id='recordings-library-title';const close=button('閉じる',()=>dialog.close());heading.append(title,close);
  const body=el('div',null,'dialog-body'),help=el('p','録音名・メモ名・文字起こしを検索できます。削除した録音は「削除済み」から戻せます。','feedback');
  const controls=el('div',null,'recordings-filter'),search=el('input');search.type='search';search.placeholder='録音を検索';search.setAttribute('aria-label','録音を検索');
  const scope=el('select');scope.setAttribute('aria-label','メモで絞り込み');const state=el('select');state.setAttribute('aria-label','録音の表示');
  for(const [value,text] of [['active','録音一覧'],['trash','削除済み']]){const option=el('option',text);option.value=value;state.append(option);}
  controls.append(search,scope,state);
  const actions=el('div',null,'recordings-batch'),allLabel=el('label'),all=el('input');all.type='checkbox';allLabel.append(all,document.createTextNode('表示中を全選択'));
  const count=el('span'),remove=button('選択した録音を削除',()=>mutate([...selected],'delete')),restore=button('選択した録音を戻す',()=>mutate([...selected],'restore'));
  const refresh=button('一覧を更新',()=>{populateScope();render();});actions.append(allLabel,count,remove,restore,refresh);
  const status=el('p',null,'feedback');status.setAttribute('role','status');const list=el('div',null,'recordings-list');body.append(help,controls,actions,status,list);dialog.append(heading,body);document.body.append(dialog);
  const selected=new Set(),players=new Set();let visible=[],busy=false,generation=0;
  function cleanup(){generation++;for(const player of players){player.audio.pause();player.audio.removeAttribute('src');URL.revokeObjectURL(player.src);}players.clear();}
  function selection(){all.checked=visible.length>0&&visible.every(r=>selected.has(r.key));all.indeterminate=!all.checked&&visible.some(r=>selected.has(r.key));all.disabled=busy||!visible.length;count.textContent=visible.length+'件 / '+selected.size+'件選択';remove.hidden=state.value==='trash';restore.hidden=state.value!=='trash';remove.disabled=restore.disabled=busy||!selected.size;}
  function populateScope(){const previous=scope.value;scope.replaceChildren();const any=el('option','すべてのメモ');any.value='';scope.append(any);
   const notes=[...new Map(entries(h.notes(),{trash:state.value==='trash'}).map(row=>[row.note.id,row.note])).values()];
   for(const n of notes){const option=el('option',n.title||'無題のメモ');option.value=n.id;scope.append(option);}scope.value=notes.some(n=>n.id===previous)?previous:'';
  }
  async function mutate(keys,operation,value){
   if(busy||!keys.length)return;
   if(operation==='delete'&&!confirm(keys.length+'件の録音を削除済みに移しますか？文字起こしは残り、録音も後から戻せます。'))return;
   busy=true;selection();status.textContent='保存中…';
   try{await h.commit(keys,operation,value);selected.clear();render();status.textContent=operation==='delete'?'削除済みに移しました。':operation==='restore'?'録音を戻しました。':'録音名を保存しました。';}
   catch(error){status.textContent='保存できませんでした：'+error.message;}
   finally{busy=false;selection();}
  }
  async function play(row,card,trigger){
   const version=generation;trigger.disabled=true;status.textContent='音声を読み込んでいます…';
   try{const blob=await h.file(row.asset);if(version!==generation||!dialog.open)return;
    const audio=el('audio');audio.controls=true;audio.preload='metadata';audio.setAttribute('aria-label',row.asset.name+'の再生');const src=URL.createObjectURL(blob);audio.src=src;players.add({audio,src});
    audio.onplay=()=>{for(const p of players)if(p.audio!==audio)p.audio.pause();};audio.onerror=()=>{status.textContent='この端末では再生できません。「音声を保存」をお試しください。';};
    card.append(audio);trigger.hidden=true;status.textContent='';try{await audio.play();}catch{status.textContent='プレーヤーの▶で再生できます。';}
   }catch(error){if(version===generation)status.textContent=error.message;}finally{trigger.disabled=false;}
  }
  function render(){
   cleanup();visible=entries(h.notes(),{query:search.value,trash:state.value==='trash',noteId:scope.value});const available=new Set(visible.map(r=>r.key));for(const id of selected)if(!available.has(id))selected.delete(id);list.replaceChildren();
   if(!visible.length)list.append(el('p','該当する録音はありません。','recording-empty'));
   for(const row of visible){const {asset,note}=row,card=el('article',null,'recordings-card'),check=el('input');check.type='checkbox';check.checked=selected.has(row.key);check.setAttribute('aria-label',asset.name+'を選択');check.onchange=()=>{if(check.checked)selected.add(row.key);else selected.delete(row.key);selection();};
    const head=el('div',null,'recordings-card-head'),label=el('label'),name=el('strong',asset.name);label.append(check,name);head.append(label);card.append(head);
    const seconds=Math.floor((asset.durationMs||0)/1000),date=asset.createdAt?new Date(asset.createdAt).toLocaleString('ja-JP'):'';
    card.append(el('p',[note.title||'無題のメモ',date,seconds?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):'',(asset.size/1024/1024).toFixed(1)+' MB'].filter(Boolean).join(' · '),'recordings-meta'));
    const rowActions=el('div',null,'recordings-actions');
    const open=button('メモ・文字起こしを開く',async()=>{if(busy)return;try{if(await h.open(note.id,asset.id))dialog.close();}catch(error){status.textContent=error.message;}});
    if(!asset.deletedAt){const start=button('▶ 再生',()=>play(row,card,start));const rename=button('名前を編集',()=>{if(busy)return;rename.hidden=true;const edit=el('form',null,'recording-rename'),input=el('input');input.value=asset.name;input.maxLength=240;input.required=true;input.setAttribute('aria-label','録音名');const save=button('保存',()=>{});save.type='submit';const cancel=button('取消',()=>{edit.remove();rename.hidden=false;});edit.onsubmit=async e=>{e.preventDefault();await mutate([row.key],'rename',input.value);};edit.append(input,save,cancel);card.append(edit);input.focus();});
     const download=button('音声を保存',async()=>{download.disabled=true;try{h.saveFile(await h.file(asset),asset.name);}catch(error){status.textContent=error.message;}finally{download.disabled=false;}});
     rowActions.append(start,rename,download,open,button('削除',()=>mutate([row.key],'delete')));
    }else rowActions.append(button('元に戻す',()=>mutate([row.key],'restore')),open);
    card.append(rowActions);list.append(card);
   }selection();
  }
  all.onchange=()=>{for(const row of visible){if(all.checked)selected.add(row.key);else selected.delete(row.key);}for(const check of list.querySelectorAll('input[type=checkbox]'))check.checked=all.checked;selection();};
  search.oninput=()=>{if(!busy)render();};scope.onchange=()=>{selected.clear();render();};state.onchange=()=>{selected.clear();populateScope();render();};
  dialog.addEventListener('close',()=>{cleanup();selected.clear();});dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  const open=async()=>{if(dialog.open)return;try{await h.prepare();search.value='';state.value='active';selected.clear();populateScope();scope.value='';status.textContent='';render();dialog.showModal();}catch(error){h.notify(error.message);}};
  return {open,dialog};
 }
 return {install,entries,changedNotes,key,badge};
})();
