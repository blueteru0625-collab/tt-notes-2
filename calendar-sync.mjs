// The synchronized payload is parsed calendar data, not the raw ICS file.
// Maps, sets, and unlimited recurrence values survive the JSON transport.
export const calendarKey='current';
export function encodeCalendar(data){
 if(!(data?.events instanceof Map)||!(data.exceptions instanceof Set))throw Error('予定表データの形式が一致しません');
 return {schema:1,total:data.total,skipped:data.skipped,reasons:data.reasons||{},exceptions:[...data.exceptions],
  events:[...data.events].map(([key,e])=>[key,e.skip?{seq:e.seq,skip:true}:{...e,additional:[...e.additional],exclude:[...e.exclude],repeat:e.repeat?{...e.repeat,count:Number.isFinite(e.repeat.count)?e.repeat.count:null,until:Number.isFinite(e.repeat.until)?e.repeat.until:null}:null}])};
}
export function decodeCalendar(value){
 if(value?.schema!==1||!Array.isArray(value.events)||value.events.length>60000||!Array.isArray(value.exceptions)||!Number.isInteger(value.total)||value.total<0||value.total>60000||!Number.isInteger(value.skipped)||value.skipped<0||(value.total?value.skipped>=value.total:value.skipped!==0||value.events.length!==0))throw Error('同期された予定表の形式を確認できません');
 const events=new Map();
 for(const item of value.events){
  if(!Array.isArray(item)||item.length!==2||typeof item[0]!=='string'||!item[1]||typeof item[1]!=='object')throw Error('同期された予定に不正な項目があります');
  const [key,e]=item;
  if(e.skip){events.set(key,{seq:Number(e.seq)||0,skip:true});continue}
  if(!Number.isFinite(e.start)||!Number.isFinite(e.length)||e.length<=0||!Array.isArray(e.additional)||!Array.isArray(e.exclude)||!e.additional.every(Number.isFinite)||!e.exclude.every(Number.isFinite))throw Error('同期された予定の日時を確認できません');
  const repeat=e.repeat?{...e.repeat,count:e.repeat.count===null?Infinity:e.repeat.count,until:e.repeat.until===null?Infinity:e.repeat.until}:null;
  if(repeat&&(!(repeat.count>0)||!(repeat.interval>=1)||typeof repeat.until!=='number'))throw Error('同期された繰り返し予定を確認できません');
  events.set(key,{...e,additional:new Set(e.additional),exclude:new Set(e.exclude),repeat});
 }
 return {events,exceptions:new Set(value.exceptions),total:value.total,skipped:value.skipped,reasons:value.reasons||{}};
}
export function calendarPayload(record){
 if(!record||!Number.isFinite(record.updatedAt)||!record.mutationId)throw Error('予定の更新情報を確認できません');
 return {schema:1,mutationId:record.mutationId,updatedAt:record.updatedAt,stamp:record.stamp,titles:!!record.titles,deleted:!!record.deleted,fileName:record.fileName||'',...(record.coverage?{coverage:record.coverage,baseMutationId:record.baseMutationId}:{}),calendar:record.deleted?null:encodeCalendar(record.data)};
}
export function calendarRecord(value,revision,account){
 if(value?.schema!==1||typeof value.mutationId!=='string'||!Number.isFinite(value.updatedAt)||typeof value.stamp!=='string'||typeof value.deleted!=='boolean')throw Error('同期された予定表の更新情報を確認できません');
 return {mutationId:value.mutationId,updatedAt:value.updatedAt,stamp:value.stamp,titles:!!value.titles,deleted:value.deleted,data:value.deleted?null:decodeCalendar(value.calendar),revision,account,pending:false,fileName:typeof value.fileName==='string'?value.fileName:'',...(validCoverage(value.coverage)&&typeof value.baseMutationId==='string'?{coverage:value.coverage,baseMutationId:value.baseMutationId}:{})};
}
// Explicit edits win over a previous cloud revision. A stale offline update
// must not silently overwrite a newer calendar; return the cloud version.
export function calendarPublishDecision(local,remote,{seedOnly=false,baseRevision=''}={}){
 if(!remote)return 'publish';
 if(remote.value.mutationId===local.mutationId)return 'same';
 if(seedOnly)return 'cloud';
 if(remote.revision!==baseRevision&&remote.value.updatedAt>local.updatedAt)return 'stale';
 return 'publish';
}

const DAY=86400000,JST=9*3600000;
export function coverageForMonth(month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('差分の開始月を選択してください');
 const [y,m]=month.split('-').map(Number);
 if(y<1001||y>9997)throw Error('差分の開始月を確認してください');
 return {from:Date.UTC(y,m-1,1)-JST,to:Date.UTC(y,m+1,1)-JST};
}
export function validCoverage(v){
 if(!v||!Number.isFinite(v.from)||!Number.isFinite(v.to))return false;
 try{const r=coverageForMonth(new Date(v.from+JST).toISOString().slice(0,7));return r.from===v.from&&r.to===v.to}catch{return false}
}
export const activeCalendarDelta=(base,delta)=>!!(base?.data&&!base.deleted&&delta?.data&&!delta.deleted&&base.mutationId&&delta.baseMutationId===base.mutationId&&validCoverage(delta.coverage));
export function combinedCalendar(base,delta,coverage){
 if(!delta||!validCoverage(coverage))return base;
 return {data:base.data,total:base.total+delta.total,skipped:base.skipped+delta.skipped,reasons:base.reasons,
  view(v,titles,includePrivate=false){
   // Only evaluate the required source on each side of the boundary.
   const result=[];
   for(let j=0;j<v.days;){
    const first=v.first+j*DAY,inside=first>=coverage.from&&first<coverage.to;
    let end=j+1;
    while(end<v.days){const x=v.first+end*DAY;if((x>=coverage.from&&x<coverage.to)!==inside)break;end++}
    const source=inside?delta:base;
    for(const e of source.view({...v,first,days:end-j},titles,includePrivate))result.push({...e,j:e.j+j});
    j=end;
   }
   return result;
  }};
}
