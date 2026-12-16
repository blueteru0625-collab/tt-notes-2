// Text-only DOM rendering: OCR and transcripts are untrusted plain text.
window.SumiRecognition=(()=>{
 const normalize=s=>String(s||'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,'');
 function ranges(text,query){
  const needle=normalize(query);if(!needle)return[];
  const parts=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter('ja',{granularity:'grapheme'}).segment(text),s=>({text:s.segment,index:s.index})):Array.from(text).reduce((a,c)=>{a.push({text:c,index:a.length?a.at(-1).index+a.at(-1).text.length:0});return a;},[]);
  let normalized='',map=[];
  for(const p of parts){const s=normalize(p.text);normalized+=s;for(let i=0;i<s.length;i++)map.push([p.index,p.index+p.text.length]);}
  const result=[];let pos=0;
  while((pos=normalized.indexOf(needle,pos))!==-1){const range=[map[pos][0],map[pos+needle.length-1][1]],last=result.at(-1);if(last&&range[0]<=last[1])last[1]=Math.max(last[1],range[1]);else result.push(range);pos+=needle.length;}
  return result;
 }
 function highlight(el,text,query){text=String(text||'');el.replaceChildren();let at=0;for(const [start,end] of ranges(text,query)){el.append(document.createTextNode(text.slice(at,start)));const mark=document.createElement('mark');mark.className='search-highlight';mark.textContent=text.slice(start,end);el.append(mark);at=end;}el.append(document.createTextNode(text.slice(at)));}
 function snippet(text,query){const found=ranges(String(text),query)[0];const start=Math.max(0,(found?.[0]||0)-24);return (start?'…':'')+String(text).slice(start,start+110);}
 function apiKey(value){
  const key=String(value||'').replace(/[\s\u200B-\u200D\uFEFF]/g,'');
  if(!key)return {key,error:'Gemini APIキーが空です。Google AI Studioでキー本体をコピーして貼り付けてください。'};
  if(!/^[A-Za-z0-9_.-]{8,2048}$/.test(key))return {key,error:'APIキーの形式が合いません。キーの名前・URL・省略表示ではなく、Google AI Studioのコピー操作でキー本体を取得してください。'};
  return {key,error:''};
 }

 const summaryFormats=[
  {id:'minutes',label:'議事録',description:'会議全体の要点、決定事項、対応事項、未決事項を整理します。'},
  {id:'regular-report',label:'定例報告',description:'部内会議や社長定例向け。各課・プロジェクトの進捗、課題、コメント・指示を整理し、宿題と対応事項を一覧にします。'},
  {id:'business-report',label:'業務報告',description:'報告の骨子、実施内容と結果、課題、今後の対応・担当・期限を整理します。'},
  {id:'discussion',label:'ディスカッション',description:'論点ごとの主な意見・根拠・提案、合意点、意見の相違、次に確認することを整理します。'},
 ];
 const transcriptLimit=300000;
 const speakerLimit=50;
 const validSpeaker=n=>Number.isInteger(n)&&n>=1&&n<=speakerLimit;
 const validTime=n=>Number.isFinite(n)&&n>=0&&n<=12*60*60;
 const defaultSpeaker=n=>n?'話者'+n:'話者未設定';
 const speakerLabel=(n,names)=>names[n]||defaultSpeaker(n);
 const transcriptText=(segments,names)=>segments.map(s=>(s.speaker?speakerLabel(s.speaker,names)+'：':'')+s.text).join('\n\n');

 function normalizeTranscript(t){
  const record={id:t.id,assetId:String(t.assetId||''),name:String(t.name||'録音'),text:String(t.text||'').slice(0,transcriptLimit),updatedAt:Number(t.updatedAt)||0,model:String(t.model||''),summary:String(t.summary||'').slice(0,50000),summarySource:String(t.summarySource||'').slice(0,transcriptLimit)};
  if(record.summary&&summaryFormats.some(format=>format.id===t.summaryFormat))record.summaryFormat=t.summaryFormat;
  if(!Array.isArray(t.segments)||!t.segments.length||t.segments.length>6000)return record;
  const segments=[];
  let length=0;
  for(const s of t.segments){
   if(!s||typeof s.text!=='string'||!s.text.trim())return record;
   const untimed=s.startSeconds===null&&s.endSeconds===null;
   if(!untimed&&(!validTime(s.startSeconds)||!validTime(s.endSeconds)||s.endSeconds<s.startSeconds))return record;
   length+=s.text.length;
   if(length>transcriptLimit)return record;
   segments.push({speaker:validSpeaker(s.speaker)?s.speaker:0,startSeconds:s.startSeconds,endSeconds:s.endSeconds,text:s.text});
  }
  const speakerNames={};
  for(let id=1;id<=speakerLimit;id++){
   const name=t.speakerNames?.[id];
   if(typeof name==='string'&&name.trim())speakerNames[id]=name.replace(/\s+/g,' ').trim().slice(0,60);
  }
  const text=transcriptText(segments,speakerNames);
  return text.length<=transcriptLimit?{...record,text,segments,speakerNames}:record;
 }

 function formatTime(seconds){
  const whole=Math.floor(seconds),hours=Math.floor(whole/3600),minutes=Math.floor(whole/60)%60;
  return (hours?hours+':'+String(minutes).padStart(2,'0'):String(minutes).padStart(2,'0'))+':'+String(whole%60).padStart(2,'0');
 }
 function transcriptButton(label){
  const button=document.createElement('button');
  button.type='button';button.className='secondary-small';button.textContent=label;
  return button;
 }
 function transcriptEditor(title,fields,save){
  const dialog=document.createElement('dialog');dialog.className='transcript-dialog';dialog.setAttribute('aria-label',title);
  const form=document.createElement('form');form.className='transcript-form';
  const heading=document.createElement('h3');heading.textContent=title;
  const feedback=document.createElement('p');feedback.className='feedback';feedback.setAttribute('role','alert');feedback.hidden=true;
  const actions=document.createElement('div');actions.className='action-row';
  const cancel=transcriptButton('キャンセル');cancel.onclick=()=>dialog.close();
  const apply=transcriptButton('保存');apply.type='submit';apply.className='primary-small';
  form.onsubmit=event=>{
   event.preventDefault();
   const error=save();
   if(error){feedback.textContent=error;feedback.hidden=false;}else dialog.close();
  };
  actions.append(cancel,apply);form.append(heading,...fields,feedback,actions);dialog.append(form);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
 }
 function transcriptField(label,control){
  const field=document.createElement('label');field.textContent=label;field.append(control);return field;
 }
 function transcriptView(t,query,onSave){
  const content=document.createElement('div');content.className='transcript-content';
  const controls=document.createElement('div');controls.className='transcript-controls';
  const hint=document.createElement('p');hint.className='feedback';
  hint.textContent='「修正」で本文と話者を編集できます。同じ話者の連続した発言はまとめて表示します。';
  const rename=transcriptButton('話者名を変更');controls.append(hint,rename);
  const list=document.createElement('ol');list.className='transcript-turns';list.setAttribute('aria-label','文字起こしの発言');content.append(controls,list);
  const speakerIds=()=>[...new Set([...t.segments.map(s=>s.speaker),...Object.keys(t.speakerNames).map(Number)])].filter(validSpeaker).sort((a,b)=>a-b);
  function commit(segments,speakerNames){
   const text=transcriptText(segments,speakerNames);
   if(text.length>transcriptLimit)return '文字起こしは合計30万文字まで保存できます。';
   return onSave({text,segments,speakerNames});
  }
  rename.onclick=()=>{
   const inputs=speakerIds().map(id=>{
    const input=document.createElement('input');input.type='text';input.maxLength=60;input.value=t.speakerNames[id]||'';input.placeholder=defaultSpeaker(id);
    return {id,input,field:transcriptField(defaultSpeaker(id),input)};
   });
   transcriptEditor('話者名を変更',inputs.map(item=>item.field),()=>{
    const names={};
    for(const {id,input} of inputs){const name=input.value.replace(/\s+/g,' ').trim();if(name)names[id]=name;}
    const error=commit(t.segments,names);
    if(!error)paintTurns();
    return error;
   });
  };
  function editTurns(start,end,title){
   const ids=speakerIds(),select=document.createElement('select');
   for(const id of [0,...ids]){
    const option=document.createElement('option');option.value=String(id);option.textContent=speakerLabel(id,t.speakerNames);select.append(option);
   }
   const newId=Array.from({length:speakerLimit},(_,i)=>i+1).find(id=>!ids.includes(id));
   if(newId){const option=document.createElement('option');option.value=String(newId);option.textContent='新しい話者を追加（'+defaultSpeaker(newId)+'）';select.append(option);}
   const area=document.createElement('textarea');area.maxLength=transcriptLimit;area.rows=5;
   const drafts=new Map(),fields=[];
   let index=start;
   const saveDraft=()=>drafts.set(index,{text:area.value,speaker:Number(select.value)});
   const loadDraft=()=>{
    const turn=drafts.get(index)||t.segments[index];
    select.value=String(turn.speaker);area.value=turn.text;
   };
   if(end-start>1){
    const pick=document.createElement('select');
    for(let i=start;i<end;i++){
     const turn=t.segments[i],option=document.createElement('option');
     const time=turn.startSeconds===null?'段落 '+(i+1):formatTime(turn.startSeconds);
     option.value=String(i);option.textContent=time+' · '+turn.text.replace(/\s+/g,' ').slice(0,40);
     pick.append(option);
    }
    pick.value=String(start);
    pick.onchange=()=>{saveDraft();index=Number(pick.value);loadDraft();};
    fields.push(transcriptField('修正する発言',pick));
   }
   loadDraft();
   fields.push(transcriptField('話者',select),transcriptField('本文',area));
   transcriptEditor(title,fields,()=>{
    saveDraft();
    const segments=t.segments.slice();
    for(const [i,{text,speaker}] of drafts){
     if(!text.trim())return '発言の本文を入力してください。';
     segments[i]={...segments[i],text:text.trim(),speaker};
    }
    const error=commit(segments,t.speakerNames);
    if(!error)paintTurns();
    return error;
   });
  }
  function paintTurns(){
   rename.hidden=!speakerIds().length;
   const items=[];
   for(let start=0;start<t.segments.length;){
    const turn=t.segments[start];
    let end=start+1;
    while(turn.speaker&&t.segments[end]?.speaker===turn.speaker)end++;
    const item=document.createElement('li'),body=document.createElement('p');
    body.className='transcript-turn-text';
    const startTime=turn.startSeconds===null?'':formatTime(turn.startSeconds);
    if(startTime){
     const time=document.createElement('span');time.className='transcript-time';time.textContent=startTime;
     item.append(time);
    }else item.className='transcript-turn-untimed';
    if(turn.speaker){
     const label=document.createElement('strong');label.className='transcript-speaker';
     highlight(label,speakerLabel(turn.speaker,t.speakerNames)+'：',query);body.append(label);
    }
    const speech=document.createElement('span');
    highlight(speech,t.segments.slice(start,end).map(s=>s.text).join(' '),query);body.append(speech);
    const title=startTime?startTime+'の発言を修正':'段落'+(start+1)+'を修正';
    const edit=transcriptButton('修正');edit.setAttribute('aria-label',title);
    const groupStart=start,groupEnd=end;
    edit.onclick=()=>editTurns(groupStart,groupEnd,title);
    item.append(body,edit);items.push(item);start=end;
   }
   const scroll=list.scrollTop;
   list.replaceChildren(...items);list.scrollTop=scroll;
  }
  paintTurns();
  return content;
 }
 return {normalize,ranges,highlight,snippet,apiKey,normalizeTranscript,transcriptView,summaryFormats};
})();
