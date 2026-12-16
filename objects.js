window.SumiObjects=(()=>{
 let hooks,restoreButton;
 const removals=new Map();
 const removalKey=()=>hooks.current()?.id+":"+currentPage()?.id;
 const currentPage=()=>{const n=hooks.current();return n?.pages[n.pageIndex||0];};
 function init(h){
  hooks=h;
  restoreButton=document.createElement('button');
  restoreButton.className='secondary-small';
  restoreButton.textContent='資料を戻す';
  restoreButton.title='この起動中に外した資料を1件ずつ戻します';
  restoreButton.hidden=true;
  restoreButton.onclick=restoreMaterial;
  document.querySelector('.ink-toolbar').append(restoreButton);
 }
 function removeMaterial(kind,id){
  const p=currentPage(),n=hooks.current();
  if(!p)return;
  const index=kind==='background'?-1:(p.objects||[]).findIndex(o=>o.id===id);
  const value=kind==='background'?p.background:p.objects?.[index];
  if(!value)return;
  hooks.beforeEdit?.();
  const record=hooks.capture?.([kind==='background'?'background':'objects']);
  if(kind==='background')p.background=null;
  else p.objects.splice(index,1);
  record?.();
  const key=removalKey(),stack=removals.get(key)||[];
  stack.push({kind,index,value:structuredClone(value)});
  removals.set(key,stack.slice(-40));
  hooks.save(n);hooks.refresh();
 }
 function restoreMaterial(){
  const p=currentPage(),stack=removals.get(removalKey());
  if(!p||!stack?.length)return;
  const entry=stack.at(-1),isBackground=entry.kind==='background';
  if(isBackground&&p.background){alert('現在の背景資料を外してから戻してください。');return;}
  hooks.beforeEdit?.();
  stack.pop();
  if(!isBackground&&p.objects?.some(o=>o.id===entry.value.id)){hooks.refresh();return;}
  const record=hooks.capture?.([isBackground?'background':'objects']);
  if(isBackground)p.background=entry.value;
  else{
   p.objects||=[];
   p.objects.splice(Math.min(entry.index,p.objects.length),0,entry.value);
  }
  record?.();
  hooks.save(hooks.current());hooks.refresh();
 }
 function render(p){if(!restoreButton)return;restoreButton.hidden=!(removals.get(removalKey())||[]).length;const menu=document.getElementById('background-menu');if(menu){menu.querySelector('[data-action=change]').disabled=!p?.background;menu.querySelector('[data-action=delete]').disabled=!p?.background;}}
 return {init,render,removeMaterial,restoreMaterial};
})();
