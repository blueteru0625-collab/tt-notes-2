window.TTWideToolbar=(()=>{
 let installed=false,enabled=false,wanted=false,button,row,modeTools,groups=[],hooks;
 const $=id=>document.getElementById(id);
 function install(h){
  if(installed)return;installed=true;hooks=h;try{wanted=window.TTStorage.getItem('tt_notes_wide_toolbar')==='true';}catch{}
  row=document.createElement('div');row.id='wide-toolbar-row';row.setAttribute('role','group');row.setAttribute('aria-label','横画面のツールバー');row.hidden=true;$('input-dock').append(row);
  for(const [selector,label] of [['.input-mode-switch','入力'],['#input-mode-finish','入力完了'],['#content-object-tools','選択'],['.pen-controls-row','入力モードの道具'],['#phone-objects','オブジェクト'],['.history-actions','戻る・進む']]){
   const node=document.querySelector(selector);if(!node)continue;const mark=document.createElement('span');mark.hidden=true;node.before(mark);
   const group=document.createElement('div');group.className='wide-toolbar-group';group.setAttribute('aria-label',label);row.append(group);groups.push({node,mark,group});
   if(selector==='.pen-controls-row'){modeTools=group;group.id='wide-mode-tools';}
  }
  button=document.createElement('button');button.type='button';button.id='wide-toolbar-toggle';button.className='secondary-small';button.textContent='横画面表示';button.title='入力モードの道具を区切り付きで横に並べる';button.onclick=()=>set(!enabled);
  const phone=$('phone-display'),modes=document.createElement('div');modes.className='bottom-display-modes';phone.before(modes);modes.append(phone,button);
  matchMedia('(min-width:760px)').addEventListener('change',apply);apply();
 }
 function refresh(){
  if(!installed)return;const mode=hooks?.mode?.()||'pen',bar=mode==='todo'?$('list-format-controls'):$('sheet-text-controls')||$('body-idle-controls'),line=document.querySelector('.line-edit-menu');row.dataset.mode=mode;
  for(const {node,group} of groups)group.hidden=!!node.hidden;
  if(enabled){
   if(bar?.classList.contains('body-format-row')&&bar.parentElement!==modeTools)modeTools.append(bar);
   if(mode==='todo'&&line&&bar&&line.parentElement!==bar)$('list-normal-page')?.before(line);
  }else{
   if(bar?.parentElement===modeTools)document.querySelector('.ink-toolbar').after(bar);
   if(line?.parentElement===modeTools){const home=mode==='todo'?$('input-dock'):$('body-format-menus');home?.append(line);}
  }
 }
 function apply(){if(installed)arrange(wanted&&matchMedia('(min-width:760px)').matches);}
 function arrange(on){
  enabled=on;document.body.classList.toggle('wide-toolbar',on);row.hidden=!on;
  for(const {node,mark,group} of groups)if(on)group.append(node);else mark.after(node);
  refresh();button.setAttribute('aria-pressed',String(on));hooks?.refresh();
 }
 function set(on,persist=true){if(!installed)return;if(persist){wanted=!!on;try{window.TTStorage.setItem('tt_notes_wide_toolbar',String(wanted));}catch{}}arrange(!!on&&matchMedia('(min-width:760px)').matches);}
 return {install,set,restore:apply,refresh,active:()=>enabled};
})();
