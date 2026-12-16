/* TT_Notes_2: immutable commits. A revision is a Drive file ID, not a timestamp. */
(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.TTDriveCore=api;})(globalThis,()=>{
 'use strict';
 const schema=1;
 function parents(row){try{const p=JSON.parse(row.description||'{}').parents;return Array.isArray(p)?p.filter(x=>typeof x==='string'):[];}catch{return [];}}
 function heads(rows,type,id){
  const commits=rows.filter(r=>!r.trashed&&r.appProperties?.app==='ttn2'&&r.appProperties.type===type&&r.appProperties.key===id);
  const superseded=new Set(commits.flatMap(parents));
  return commits.filter(r=>!superseded.has(r.id)).sort((a,b)=>(a.createdTime||'').localeCompare(b.createdTime||'')||a.id.localeCompare(b.id));
 }
 function revision(rows){return rows.map(r=>r.id).sort().join('|')||0;}
 function validateNote(note){
  if(!note||typeof note!=='object'||typeof note.id!=='string'||!note.id||note.id.length>110||!Array.isArray(note.pages))throw Error('メモの形式を確認できません');
  if(!Number.isFinite(note.updatedAt))throw Error('メモの更新日時を確認できません');
  return note;
 }
 function envelope(type,key,value,base){return {format:'TT_Notes_2-commit',schema,type,key,parents:base.map(r=>r.id),value};}
 function validateEnvelope(value,row){
  if(value?.format!=='TT_Notes_2-commit'||value.schema!==schema||value.type!==row.appProperties.type||value.key!==row.appProperties.key||JSON.stringify(value.parents)!==JSON.stringify(parents(row)))throw Error('Driveの保存形式が一致しません。元データは上書きしていません');
  if(value.type==='note'&&validateNote(value.value).id!==value.key)throw Error('メモIDが一致しません');
  return value;
 }
 function createEngine(provider){
  async function read(type,key){await provider.refresh();const list=heads(provider.rows(),type,key);if(!list.length)return null;const last=list.at(-1);return {value:(await provider.load(last)).value,revision:revision(list),heads:list};}
  async function writeNote(note,expected){
   validateNote(note);await provider.refresh(true);const list=heads(provider.rows(),'note',note.id);
   // Every divergent head stays on Drive until an explicit resolution.
   if(list.length>1)return {blocked:true,heads:list};
   const remote=list.length?(await provider.load(list[0])).value:null;
   if(remote&&JSON.stringify(remote)===JSON.stringify(note))return {revision:revision(list)};
   if(revision(list)!==expected)return {conflict:true,payload:JSON.stringify(remote),revision:revision(list),missing:!remote};
   const row=await provider.append(envelope('note',note.id,note,list));
   // No mutable head/index is overwritten. A concurrent writer creates a
   // second branch; both commits survive even if either request is interrupted.
   return {revision:row.id};
  }
  async function keepBoth(id){
   await provider.refresh(true);const list=heads(provider.rows(),'note',id);if(list.length<2)return;
   const values=await Promise.all(list.map(r=>provider.load(r)));
   for(let i=0;i<list.length-1;i++){
    const source=values[i].value;
    // Deterministic copy ID makes retries and two simultaneous resolvers safe.
    const key='conflict-'+list[i].id;
    const existing=heads(provider.rows(),'note',key);
    if(!existing.length){const copy=structuredClone(source);copy.id=key;delete copy.voiceLink;copy.title=(source.title||'メモ')+'（同時編集・保存版）';copy.deleted=false;copy.updatedAt=Date.now();await provider.append(envelope('note',key,copy,[]));}
   }
   await provider.append(envelope('note',id,values.at(-1).value,list));
   // A commit arriving after this snapshot remains a head, and is shown again.
  }
  return {read,writeNote,keepBoth};
 }
 return {schema,parents,heads,revision,envelope,validateNote,validateEnvelope,createEngine};
});
