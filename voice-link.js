window.installVoiceLink=function(h){
 const box=document.createElement('section');
 box.id='tt-voice-dock';box.hidden=true;
 box.innerHTML='<div class="vtools"><strong>TT_VoiceNote AI</strong><span></span><button data-rec>● 録音開始</button><button data-save>会議・録音・文字起こしを反映</button><button data-master>定例を共有</button><button data-mini>折りたたむ</button><button data-close>閉じる</button></div><div role="status"></div>';
 document.body.append(box);
 const q=s=>box.querySelector(s),rec=q('[data-rec]'),save=q('[data-save]'),mini=q('[data-mini]'),status=q('[role=status]');
 let frame,bridge,target,opening=false,working=false,original,accepted,recorded=false;
 const msg=t=>status.textContent=t;
 function compact(on){box.classList.toggle('vmini',on);mini.textContent=on?'録音画面へ':'折りたたむ'}
 function data(n){
  const prev=n.voiceLink?.meeting||{},d=n.meetingDetails||h.meeting(n)||{};
  return {name:d.name||(n.title||'会議').slice(0,100),date:d.date||'',start:d.start||'',end:d.end||'',room:d.room||'',
    attendees:d.attendees||[],groups:prev.groups||[],info:prev.info||'',policy:prev.policy||'',folder:prev.folder||''};
 }
 function paint(){
  rec.textContent=bridge?.recording()?'■ 録音停止':'● 録音開始';
  rec.disabled=save.disabled=!bridge||working||opening;
  q('span').textContent=target?.title||'';
 }
 async function open(){
  if(target){document.querySelector('dialog[open]')?.close();compact(false);return}
  const n=h.current();if(!n||n.deleted||n.kind==='folder')return;const modal=document.querySelector('dialog[open]');if(modal)modal.close();
  target=n;opening=true;box.hidden=false;compact(false);paint();msg('音声メモを開いています…');
  try{
   await h.flush();original=JSON.stringify(data(n));
   const id=n.voiceLink?.id||'notes_'+n.id;
   frame=document.createElement('iframe');frame.title='TT_VoiceNote AI';frame.allow='microphone';
   bridge=await new Promise((resolve,reject)=>{
    function finish(){clearTimeout(timer);window.removeEventListener('tt-voice-ready',ready)}
    function ready(e){if(e.detail!==frame.contentWindow)return;finish();resolve(frame.contentWindow.voiceBridge)}
    const timer=setTimeout(()=>{finish();reject(Error('読み込みが完了しません。通信状態を確認し、閉じて開き直してください'))},30000);
    window.addEventListener('tt-voice-ready',ready);frame.src='./voice/index.html?notes';box.append(frame);
   });
   await bridge.open(id,data(n),n.voiceLink?.meeting);
   accepted=id;msg('録音中も「折りたたむ」でノートを編集できます。終了時は「反映」を押してください。');
  }catch(e){bridge=null;msg(e.message)}finally{opening=false;paint()}
 }
 window.addEventListener('tt-voice-saved',e=>{
   if(!frame||e.detail?.source!==frame.contentWindow||e.detail.id!==accepted||!bridge||working||bridge.busy())return;
   if(JSON.stringify(data(target))===original)void apply(true);
 });
 async function apply(auto=false){
  const n=target;
  if(!bridge||working||!n||opening)return;
  working=true;paint();
  try{
   const v=await bridge.result();
   if(auto&&(v.id!==accepted||JSON.stringify(data(n))!==original))return;
   if(v.id!==accepted&&!confirm('選択した音声メモ「'+v.meeting.name+'」を「'+n.title+'」に関連付けますか？ 以前の録音は残ります。'))return;
   if(JSON.stringify(data(n))!==original&&!confirm('録音画面を開いた後にノート側の会議情報が変わりました。音声側の情報を反映しますか？'))return;
   const check=()=>{if(h.get(n.id)!==n||n.deleted)throw Error('元のノートが変更されたため反映を停止しました。音声はVoiceNoteに残ります')};
   check();const before=JSON.stringify(data(n));
   const mapping={...n.voiceLink?.assets},added=[];
   let first='';
   for(const p of v.parts){
    let a=n.attachments?.find(x=>x.id===mapping[p.recordingId]);
    if(!a){
     msg('録音をノートに保存中…');
     const blob=await bridge.audio(v.id,p);
     if(!blob?.size)throw Error('音声を取得できません。VoiceNoteのDrive接続をご確認ください');
     a=await window.SumiMedia.storeFile(blob,p.filename||'VoiceNote.webm','audio',n.id);
     a.durationMs=Math.round(p.durationSec*1000);mapping[p.recordingId]=a.id;added.push(a);
    }
    first||=a.id;
   }
   check();
   if(before!==JSON.stringify(data(n))||bridge.busy()||(await bridge.result()).revision!==v.revision)throw Error('反映中に内容が変わりました。再度反映してください');
   const d=v.meeting;
   if(d.name.length>100||d.room.length>200||d.attendees.length>300||d.attendees.some(x=>x.length>200))throw Error('会議名は100文字、場所と各氏名は200文字、出席者は300名以内で反映できます');
   const details=window.TTMeetings.normalizeDetails({...n.meetingDetails,...d});
   if(!details)throw Error('会議名を入力してください');
   const transcripts=n.transcripts||[];
   let next;
   if(v.text||v.summary){
    const text=v.text||v.summary;
    if(!transcripts.some(t=>t.assetId===first&&t.text===text&&t.summary===v.summary)){
     next=window.SumiRecognition.normalizeTranscript({id:crypto.randomUUID(),assetId:first,name:d.name+'（VoiceNote）',model:'VoiceNote AI',updatedAt:Date.now(),text,summary:v.summary,summarySource:text});
     if(next.text!==text||next.summary!==v.summary||transcripts.length>=1000)throw Error('文字数または件数が上限を超えています。VoiceNoteの原文を保存してください');
    }
   }
   n.voiceLink={id:v.id,meeting:structuredClone(d),assets:mapping};
   n.meetingDetails=details;(n.attachments||=[]).push(...added);
   if(next)(n.transcripts||=[]).push(next);
   await h.save(n);accepted=v.id;original=JSON.stringify(data(n));msg('「'+n.title+'」に反映しました。録音▼から確認できます。');
  }catch(e){compact(false);msg(e.message)}finally{working=false;paint()}
 }
 rec.onclick=async()=>{if(!bridge)return;working=true;paint();try{if(!bridge.recording())compact(false);await bridge.record()}catch(e){msg(e.message)}finally{working=false;paint()}};
 q('[data-master]').onclick=()=>{
  if(!bridge||working||opening||bridge.busy()){msg('録音や読み込みが終わってからお試しください');return}
  if(!confirm('双方の定例会議名と出席候補を追加します。同名の会議は候補を合わせ、既存の登録は残します。'))return;
  try{
   const local=h.templates(),incoming=[];
   for(const p of bridge.presets()){
    if(!p.name)continue;
    const t=local.find(t=>t.name===p.name);
    if(!t||p.attendees.some(x=>!t.attendees.includes(x)))incoming.push({name:p.name,id:t?.id||crypto.randomUUID(),attendees:p.attendees,rooms:[]});
   }
   bridge.mergePresets(local);if(incoming.length)h.importTemplates(incoming);
   msg('定例会議名と出席候補を両アプリに追加しました');
  }catch(e){msg(e.message)}
 };
 save.onclick=()=>apply(false);mini.onclick=()=>compact(!box.classList.contains('vmini'));
 q('[data-close]').onclick=()=>{
  if(working||opening||bridge?.busy()){compact(false);msg('録音や処理が終わるまでお待ちください');return}
  if(bridge&&!confirm('ノートに未反映の内容はVoiceNote側に残ります。閉じますか？'))return;
  frame?.remove();frame=target=bridge=accepted=null;box.hidden=true;recorded=false;
 };
 setInterval(()=>{if(!bridge)return;const on=bridge.recording();if(on!==recorded){recorded=on;paint();if(!on&&!working)msg('文字起こしや会議情報の編集後は「反映」を押してください。')}},500);
 window.addEventListener('beforeunload',e=>{if(working||bridge?.busy()){e.preventDefault();e.returnValue=''}});
 return {open,active:()=>target?.id};
};
