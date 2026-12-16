/* Explicit link actions share the same safe URL and rich-run model as auto links. */
window.TTLinks=(()=>{
 const C=window.SumiCanvas;
 function dialog({text='',href='',linked=false,apply,remove}){
  const d=document.createElement('dialog');d.className='text-link-dialog';d.setAttribute('aria-label','ハイパーリンク');
  const title=document.createElement('h3');title.textContent='ハイパーリンク';const caption=document.createElement('label');caption.textContent='表示する文字';const label=document.createElement('input');label.value=text;label.setAttribute('aria-label','リンクの表示文字');caption.append(label);
  const urlLabel=document.createElement('label');urlLabel.textContent='WEBアドレス';const address=document.createElement('input');address.type='url';address.value=href;address.placeholder='https://example.com';address.setAttribute('aria-label','WEBアドレス');urlLabel.append(address);
  const message=document.createElement('p');message.setAttribute('role','status');const actions=document.createElement('div');actions.className='dialog-actions';
  const button=(name,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=fn;actions.append(b);return b;};
  button('キャンセル',()=>d.close());const unlink=button('リンクを解除',async()=>{try{await remove();d.close();}catch(e){message.textContent=e.message;}});unlink.hidden=!linked;
  button('適用',async()=>{const href=C.safeLink(address.value);if(!href){message.textContent='http:// または https:// のWEBアドレスを入力してください';return;}try{await apply(href,label.value||address.value);d.close();}catch(e){message.textContent=e.message;}});
  d.append(title,caption,urlLabel,message,actions);document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();address.focus();return d;
 }
 return {dialog};
})();
