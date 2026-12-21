// Separate, read-only Drive import. Never reuse or replace the appData sync token.
const limit=128*1024*1024,api='https://www.googleapis.com/drive/v3/';
function authorizeDriveICS(task){
 const clientId=globalThis.TTDrive?.state()?.clientId||globalThis.TTStorage?.getItem('drive_client');
 if(!clientId)return Promise.reject(Error('先にメモ一覧の「Drive設定」でGoogle OAuthクライアントIDを設定してください。ファイルアプリ経由でも読み込めます。'));
 if(!navigator.onLine||globalThis.SumiOffline?.localOnly)return Promise.reject(Error('通信停止を解除してオンラインにしてください。'));
 if(!globalThis.google?.accounts?.oauth2)return Promise.reject(Error('Google認証を読み込み中です。少し待って再度お試しください。'));
 return new Promise((resolve,reject)=>{
  const client=google.accounts.oauth2.initTokenClient({
   client_id:clientId,scope:'https://www.googleapis.com/auth/drive.readonly',include_granted_scopes:false,
   callback:result=>{if(result.error||!result.access_token){reject(Error('Google Driveの読み取り認証が完了しませんでした。'));return}task(result.access_token).then(resolve,reject)},
   error_callback:()=>reject(Error('Google認証画面を開けないか、閉じられました。ファイルアプリからも選択できます。'))
  });
  client.requestAccessToken({prompt:'select_account'});
 });
}
export function chooseDriveICS(){return authorizeDriveICS(selectFile)}
export function readDriveICS(id){
 if(typeof id!=='string'||!id||id.length>256)return Promise.reject(Error('前回のDriveファイルを確認できません'));
 return authorizeDriveICS(async token=>{
  const path='files/'+encodeURIComponent(id),meta=await driveGet(token,path,{fields:'id,name,size,trashed',supportsAllDrives:'true'}),file=await meta.json();
  if(file.trashed||Number(file.size)>limit)throw Error('前回のファイルを読み込めません。再選択してください');
  return downloadICS(token,file);
 })
}
async function driveGet(token,path,params){
 if(globalThis.SumiOffline?.localOnly)throw Error('通信停止中です。');
 const res=await fetch(api+path+'?'+new URLSearchParams(params),{headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error'});
 if(!res.ok)throw Error('Google Driveから取得できません（HTTP '+res.status+'）。認証・権限を確認してください。');
 return res;
}
async function downloadICS(token,f){
 const response=await driveGet(token,'files/'+encodeURIComponent(f.id),{alt:'media',supportsAllDrives:'true'});
 if(Number(response.headers.get('Content-Length'))>limit)throw Error('ICSは128MBまでです。');
 const blob=await response.blob();if(blob.size>limit)throw Error('ICSは128MBまでです。');
 const file=new File([blob],/\.ics$/i.test(f.name)?f.name:f.name+'.ics',{type:'text/calendar'});
 Object.defineProperty(file,'ttDriveId',{value:f.id});
 return file;
}
async function selectFile(token){
 const headers={Authorization:'Bearer '+token};
 async function get(path,params){
  if(globalThis.SumiOffline?.localOnly)throw Error('通信停止中です。');
  const res=await fetch(api+path+'?'+new URLSearchParams(params),{headers,cache:'no-store',redirect:'error'});
  if(!res.ok)throw Error('Google Driveから取得できません（HTTP '+res.status+'）。認証・権限を確認してください。');
  return res;
 }
 const dlg=document.createElement('dialog');
 dlg.style.cssText='width:min(560px,94vw);max-height:83dvh;overflow:auto;border:1px solid #bdd0df;border-radius:12px;padding:16px;color:#213a55;background:white';
 dlg.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><strong>Google DriveのICSを選択</strong><button type="button">閉じる</button></div><p role="status">検索中…</p><input type="search" placeholder="ファイル名で絞り込み" aria-label="ファイル名で絞り込み" style="width:100%;box-sizing:border-box;padding:8px"><div data-files style="display:grid;gap:5px;margin-top:10px"></div>';
 const status=dlg.querySelector('[role=status]'),list=dlg.querySelector('[data-files]'),search=dlg.querySelector('input'),rows=[];
 let settled=false,busy=false;
 document.body.append(dlg);dlg.showModal();
 return new Promise((resolve,reject)=>{
  function finish(value,error){if(settled)return;settled=true;token='';delete headers.Authorization;dlg.close();dlg.remove();error?reject(error):resolve(value)}
  dlg.querySelector('button').onclick=()=>{if(!busy)finish(null)};
  dlg.oncancel=e=>{e.preventDefault();if(!busy)finish(null)};
  function paint(){
   if(settled)return;
   list.replaceChildren();
   for(const f of rows.filter(f=>f.name.toLowerCase().includes(search.value.trim().toLowerCase()))){
    const b=document.createElement('button');b.type='button';b.style.cssText='padding:10px;text-align:left;border:1px solid #c9d8e3;background:white;border-radius:6px;color:inherit;white-space:normal;overflow-wrap:anywhere';
    b.textContent=f.name+(f.modifiedTime?' ／ '+new Date(f.modifiedTime).toLocaleDateString('ja-JP'):'');
    b.disabled=busy||Number(f.size)>limit;
    b.onclick=async()=>{if(busy)return;busy=true;paint();status.textContent='取り込み中…';try{
      finish(await downloadICS(token,f));
     }catch(e){busy=false;status.textContent=e.message;paint()}};
    list.append(b)
   }
  }
  search.oninput=paint;
  (async()=>{
   let pageToken='';
   do{
    const params={q:"trashed = false and (name contains '.ics' or mimeType = 'text/calendar' or mimeType = 'application/octet-stream' or mimeType = 'application/ics' or mimeType = 'text/plain')",spaces:'drive',fields:'nextPageToken,files(id,name,size,modifiedTime,mimeType)',pageSize:'100',orderBy:'modifiedTime desc',includeItemsFromAllDrives:'true',supportsAllDrives:'true',...(pageToken?{pageToken}:{})};
    const data=await (await get('files',params)).json();if(settled)return;
    rows.push(...(data.files||[]).filter(f=>/\.ics$/i.test(f.name)||f.mimeType==='text/calendar'||f.mimeType==='application/ics'));pageToken=data.nextPageToken||'';paint();
   }while(pageToken&&!settled);
   if(!settled)status.textContent=rows.length?rows.length+'件（読み取りのみ）':'ICSファイルが見つかりませんでした。';
  })().catch(e=>{if(!settled)status.textContent=e.message});
 });
}
