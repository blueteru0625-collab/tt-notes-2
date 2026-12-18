/* Keyboard-emitting pens use the same events as a keyboard. Configurable per device. */
window.TTStylus=(()=>{
 const storageKey='tt_stylus_shortcuts_v1',defaults={single:'eraser',double:'select',triple:'undo'};
 const slots=[['single','シングルタップ','E'],['double','ダブルタップ','⌘Z'],['triple','トリプルタップ','⌘⇧Z']];
 const actions=[['eraser','消しゴム ON/OFF'],['select','選択 ON/OFF（なげなわ）'],['undo','元に戻す'],['redo','やり直す'],['none','割り当てなし']];
 let rememberedTool='pen';
 function observeTool(tool){if(['pen','pencil','marker'].includes(tool))rememberedTool=tool;}
 function keyboardHelp(){
  const device=window.navigator;
  if(!device||!(/iPad/.test(device.userAgent)||(device.platform==='MacIntel'&&device.maxTouchPoints>1)))return null;
  // A keyboard-emitting pen can activate iPadOS hardware-keyboard mode.
  // This is guidance, not a synthetic focus/blur loop that could move the caret.
  const details=document.createElement('details');details.className='ipad-keyboard-help';
  const summary=document.createElement('summary');summary.textContent='キーボードが出ないとき';
  const reason=document.createElement('p');reason.textContent='ボタン付きペンの接続中は、iPadが外部キーボードとして認識し、画面のキーボードを隠すことがあります。';
  const steps=document.createElement('p');steps.textContent='入力欄を指でタップし、画面下部のキーボードメニューから「キーボードを表示」を選んでください。';
  const fallback=document.createElement('p');fallback.textContent='表示されない場合は、iPadのBluetooth設定でペンを一時的に接続解除して確認してください。解除中はペンボタンの操作が使えません。';
  const link=document.createElement('a');link.href='https://support.apple.com/ja-jp/guide/ipad/ipaddd28d7ed/ipados';link.target='_blank';link.rel='noopener noreferrer';link.textContent='Appleの表示手順';
  details.append(summary,reason,steps,fallback,link);return details;
 }
 function normalize(value){const result={enabled:value?.enabled!==false};for(const [slot] of slots)result[slot]=actions.some(([a])=>a===value?.[slot])?value[slot]:defaults[slot];return result;}
 function physicalKey(e){return /^[ez]$/i.test(e.key||'')?e.key.toLowerCase():e.code==='KeyE'?'e':e.code==='KeyZ'?'z':e.keyCode===69?'e':e.keyCode===90?'z':null;}
 function shortcut(e){
  if(e.isComposing||e.altKey||e.ctrlKey)return null;
  if((e.keyCode===229||e.key==='Process')&&!['KeyE','KeyZ'].includes(e.code))return null;
  // Some keyboard-emitting pens/Safari layouts omit `key`. Physical codes are
  // usable on the non-editable paper; install() still excludes IME/text fields.
  const key=physicalKey(e);
  if(key==='e'&&!e.metaKey)return 'single';
  if(key==='z'&&e.metaKey)return e.shiftKey?'triple':'double';
  return null;
 }
 function install(h){
  let config;try{config=normalize(JSON.parse(window.TTStorage.getItem(storageKey)));}catch{config=normalize();}
  let composing=false,frame=0,testUntil=0,testCount=0;const pending=[],held=new Set(),observedDown=new Set(),testHeld=new Map();
  const section=document.createElement('section');section.id='stylus-settings';section.className='stylus-settings';
  const title=document.createElement('h3');title.textContent='ペンボタン';
  const label=document.createElement('label'),enable=document.createElement('input');enable.type='checkbox';enable.checked=config.enabled;label.append(enable,document.createTextNode('この端末でペンボタンを使う'));
  const help=document.createElement('p');help.textContent='ペンの専用アプリを E・⌘Z・⌘⇧Z に設定してください。ペン入力中だけ適用します。同じキーのキーボード操作にも適用されます。文字入力中は通常の取り消し・やり直しが使えます。';
  const status=document.createElement('p');status.className='feedback';status.setAttribute('role','status');
  const save=()=>{try{window.TTStorage.setItem(storageKey,JSON.stringify(config));status.textContent='この端末に保存しました。';}catch{status.textContent='現在の画面には反映しましたが、端末には保存できませんでした。';}};
  enable.onchange=()=>{cancelPending();config.enabled=enable.checked;save();};section.append(title,label,help);
  for(const [slot,name,key] of slots){const row=document.createElement('label');row.className='stylus-binding';const caption=document.createElement('span');caption.textContent=name+'（'+key+'）';const select=document.createElement('select');select.setAttribute('aria-label',name+'の機能');
   for(const [value,text] of actions){const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);}select.value=config[slot];select.onchange=()=>{cancelPending();config[slot]=select.value;save();};row.append(caption,select);section.append(row);
  }
  const testButton=document.createElement('button');testButton.type='button';testButton.className='secondary-small';testButton.textContent='ペンボタンの受信テスト（30秒）';
  testButton.onclick=()=>{cancelPending();held.clear();testHeld.clear();testUntil=Date.now()+30000;testCount=0;status.textContent='受信待ち：ペンのボタンを押してください。テスト中はメモを変更しません。信号が届くとここに回数を表示します。';testButton.focus?.();};
  section.append(testButton,status);const keyboard=keyboardHelp();if(keyboard)section.append(keyboard);h.mount.append(section);
  function run(action){
   observeTool(h.tool());
   if(action==='eraser'){
    const off=!h.selecting()&&['eraser','range','lasso'].includes(h.tool());h.setTool(off?rememberedTool:'eraser');h.notify(off?'消しゴム OFF':'消しゴム ON');
   }else if(action==='select'){
    const off=h.selecting();if(off)h.closeSelection();h.setTool(rememberedTool);if(!off)h.selectLasso();h.notify(off?'選択 OFF':'選択 ON（なげなわ）');
   }else if(action==='undo'||action==='redo'){if(h.selecting())h.closeSelection();h[action]();}
  }
  const editable=node=>!!node?.isContentEditable||!!node?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
  const allowed=()=>config.enabled&&!composing&&!document.hidden&&h.eligible()&&!editable(document.activeElement)&&!document.querySelector('dialog[open]');
  function cancelPending(){if(frame)cancelAnimationFrame(frame);frame=0;pending.length=0;}
  function drain(){
   if(frame)cancelAnimationFrame(frame);frame=0;
   while(pending.length){
    if(!allowed()||pending[0].context!==h.context?.()){cancelPending();return;}
    // Retain the press until the current stroke/gesture commits. Never require
    // a second press, cancel partial ink, or replay it in a different memo.
    if(h.busy()){frame=requestAnimationFrame(drain);return;}
    const next=pending.shift();run(next.action);status.textContent=next.name+'：実行済み';
   }
  }
  function testSignal(e){
   if(Date.now()>=testUntil||!section.getClientRects?.().length)return false;
   const physical=physicalKey(e),prior=testHeld.get(physical),released=e.type==='keyup';
   const slot=shortcut(e)||(released&&prior);if(!slot&&!['Meta','Shift','Process','Unidentified'].includes(e.key))return false;
   if(slot){e.preventDefault();e.stopImmediatePropagation();}
   const label=slot?slots.find(([id])=>id===slot)[1]:e.key==='Meta'?'Command':e.key==='Shift'?'Shift':'キー識別情報なし';
   // Count a command once, not once for each modifier or for both down/up.
   if(slot&&(released?!prior:!e.repeat||!prior))testCount++;
   if(released)testHeld.delete(physical);else if(slot)testHeld.set(physical,slot);
   status.textContent='受信 '+testCount+'回：'+(slot?'':'補助キー・未識別信号 ')+label+' / '+(released?'離した':'押した')+(e.repeat?'（押し続け信号）':'')+'。テスト中は操作しません。';return true;
  }
  function keydown(e,releaseOnly=false){
   // Remember even ignored presses. A later release after leaving a text
   // field, switching memos, or returning from another app is not a new tap.
   const physical=physicalKey(e),priorDown=observedDown.has(physical);if(physical&&!releaseOnly)observedDown.add(physical);
   if(testSignal(e))return;
   if(e.defaultPrevented||!allowed()||editable(e.target))return;
   const slot=shortcut(e),action=slot&&config[slot];if(!action||action==='none')return;
   e.preventDefault();e.stopImmediatePropagation();
   // A first event marked repeat is still a press if no matching key is held.
   // Suppress only repeats we actually handled, until the matching key-up.
   if(e.repeat&&(held.has(slot)||priorDown))return;held.add(slot);
   const name=slots.find(([id])=>id===slot)[1];
   pending.push({action,name,context:h.context?.()});
   status.textContent=name+'：受信済み（筆記・移動の終了待ち）';drain();
  }
  document.addEventListener('keydown',keydown,true);
  document.addEventListener('keyup',e=>{
   const physical=physicalKey(e),observed=observedDown.has(physical);observedDown.delete(physical);
   if(testSignal(e)){held.clear();return;}
   const candidates=physical==='e'?['single']:physical==='z'?['double','triple']:[];
   const handled=candidates.some(slot=>held.has(slot));for(const slot of candidates)held.delete(slot);
   // A release-only event occurs on some keyboard adapters. Do not execute a
   // second time when its key-down was already accepted.
   if(!observed&&!handled&&shortcut(e))keydown({...e,key:e.key,code:e.code,keyCode:e.keyCode,metaKey:e.metaKey,shiftKey:e.shiftKey,ctrlKey:e.ctrlKey,altKey:e.altKey,isComposing:e.isComposing,target:e.target,defaultPrevented:e.defaultPrevented,repeat:false,preventDefault:()=>e.preventDefault(),stopImmediatePropagation:()=>e.stopImmediatePropagation()},true);
   for(const slot of candidates)held.delete(slot);
  },true);
  // Pointer-up bubbles after the canvas/selection handler has saved its change.
  // The frame fallback also covers handlers that stop propagation and async paste.
  for(const type of ['pointerup','pointercancel','lostpointercapture','touchend','touchcancel'])document.addEventListener(type,drain,{passive:true});
  document.addEventListener('pointerdown',e=>{
   if(!e.target.closest?.('#paper,.flow-page')){cancelPending();return;}
   if(e.pointerType!=='pen'||!config.enabled||!h.eligible()||document.querySelector('dialog[open]'))return;
   const target=e.target.closest?.('#ink-canvas,#content-selection');if(!target)return;
   // Pen contact in pen mode must release stale toolbar/title field focus.
   // Otherwise E and Command-Z are still routed to that field instead of paper.
   composing=false;
   if(editable(document.activeElement)){target.tabIndex=-1;target.focus({preventScroll:true});}
  },true);
  document.addEventListener('compositionstart',()=>{cancelPending();composing=true;},true);
  document.addEventListener('compositionend',()=>{composing=false;},true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){held.clear();testUntil=0;cancelPending();}});
  window.addEventListener?.('blur',()=>{held.clear();cancelPending();});
  return {section};
 }
 return {install,observeTool,normalize,shortcut,keyboardHelp};
})();
