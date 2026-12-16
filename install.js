(()=>{
 let deferred;
 const button=document.getElementById('install-app'),status=document.getElementById('install-state');
 const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const update=()=>{button.hidden=!deferred||standalone();status.textContent=standalone()?'ホーム画面からアプリとして起動しています。':'専用アイコンから、メモをすぐに開けます。';};
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferred=event;update();});
 window.addEventListener('appinstalled',()=>{deferred=null;button.hidden=true;status.textContent='TT_Notesをインストールしました。ホーム画面から開けます。';});
 button.onclick=async()=>{if(!deferred)return;const event=deferred;deferred=null;button.hidden=true;try{await event.prompt();const result=await event.userChoice;status.textContent=result.outcome==='accepted'?'インストールを受け付けました。ホーム画面をご確認ください。':'インストールを取り消しました。ブラウザのメニューからも追加できます。';}catch{status.textContent='ブラウザのメニューから「ホーム画面に追加」を選んでください。';}};
 update();
})();
