// Calendar snapshots only. Never dereference URLs or retain ATTACH or attendees.
const D=86400000,J=32400000,week=['SU','MO','TU','WE','TH','FR','SA']
function offset(s){
 const m=/^([+-])(\d\d):?(\d\d)$/.exec(s)
 if(!m||+m[2]>23||+m[3]>59)throw Error('offset')
 return (m[1]==='-'?-1:1)*(+m[2]*60+ +m[3])*60000
}
function clockReader(blocks){
 const fixed=new Map(),formats=new Map()
 for(const [block] of blocks.matchAll(/^BEGIN:VTIMEZONE$[\s\S]*?^END:VTIMEZONE$/gim)){
  const id=/^TZID:(.+)$/im.exec(block)?.[1].trim()
  const values=new Set([...block.matchAll(/^TZOFFSETTO:([+-]\d\d:?\d\d)$/gim)].map(m=>m[1]))
  if(id&&values.size===1)fixed.set(id,[...values][0])
 }
 const names=new Map(Object.entries({'Pacific Standard Time':'America/Los_Angeles','Mountain Standard Time':'America/Denver','Eastern Standard Time':'America/New_York','Central Standard Time':'America/Chicago','GMT Standard Time':'Europe/London','W. Europe Standard Time':'Europe/Berlin','Romance Standard Time':'Europe/Paris','China Standard Time':'Asia/Shanghai','Singapore Standard Time':'Asia/Singapore','Korea Standard Time':'Asia/Seoul','India Standard Time':'Asia/Kolkata','Taipei Standard Time':'Asia/Taipei','AUS Eastern Standard Time':'Australia/Sydney'}))
 return function time(value,param=''){
 const m=/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(?:\.\d+)?(Z|[+-]\d\d:?\d\d)?)?$/i.exec(value.trim())
 if(!m)throw Error()
 const zone=/(?:^|;)TZID\s*=\s*"?([^";]+)/i.exec(param)?.[1].trim().replaceAll('\\,',',')
 const t=Date.UTC(+m[1],m[2]-1,+m[3],+m[4]||0,+m[5]||0,+m[6]||0)
 if(new Date(t).getUTCDate()!=m[3]||+m[2]>12||+m[2]<1||+m[4]>23||+m[5]>59||+m[6]>59)throw Error()
 if(!m[4])return t-J
 if(m[7])return /^Z$/i.test(m[7])?t:t-offset(m[7])
 if(!zone||/^(Tokyo Standard Time(?: \d+)?|.*Asia\/Tokyo|Japan|JST|Osaka, Sapporo, Tokyo|東京 \(標準時\))$/i.test(zone))return t-J
 if(/^(?:Etc\/)?(?:UTC|GMT)$/i.test(zone))return t
 if(/^(?:\(UTC\+09:00\)|\(GMT\+09:00\)|大阪、札幌、東京|大阪, 札幌, 東京|東京標準時|Tokyo Standard Time$)/i.test(zone))return t-J
 if(fixed.has(zone))return t-offset(fixed.get(zone))
 const explicit=/^(?:\(?(?:UTC|GMT))?([+-]\d\d:?\d\d)(?:\)|$)/i.exec(zone)
 if(explicit)return t-offset(explicit[1])
 try{
  if(!formats.has(zone))formats.set(zone,new Intl.DateTimeFormat('en-GB',{timeZone:names.get(zone)||zone.replace(/^\//,''),year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric',hourCycle:'h23'}))
  let instant=t
  for(let i=0;i<3;i++){
   const a=Object.fromEntries(formats.get(zone).formatToParts(instant).map(p=>[p.type,+p.value]))
   const delta=t-Date.UTC(a.year,a.month-1,a.day,a.hour,a.minute,a.second)
   if(!delta)return instant
   instant+=delta
  }
 }catch{}
 throw Error('zone')
 }
}
function duration(s){
 const m=/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s)
 if(!m)throw Error()
 return (+m[1]||0)*7*D+(+m[2]||0)*D+(+m[3]||0)*3600000+(+m[4]||0)*60000+(+m[5]||0)*1000
}
function monthRule(q){
 const nums=(key,max,negative=false)=>{
  if(!q[key])return []
  const list=q[key].split(',').map(Number)
  if(list.some(x=>!Number.isInteger(x)||!x||Math.abs(x)>max||!negative&&x<0))throw Error()
  return list
 }
 const byday=(q.BYDAY?q.BYDAY.split(','):[]).map(s=>{
  const m=/^([+-]?[1-5])?(SU|MO|TU|WE|TH|FR|SA)$/.exec(s)
  if(!m)throw Error()
  return [week.indexOf(m[2]),Number(m[1]||0)]
 })
 const yearly=q.FREQ==='YEARLY'
 if(yearly&&!q.BYMONTH&&(byday.length||q.BYMONTHDAY))throw Error()
 return {yearly,byday,months:nums('BYMONTH',12),dates:nums('BYMONTHDAY',31,true),positions:nums('BYSETPOS',366,true)}
}
function* monthDates(e,r,first,last){
 const d=new Date(e.start+J),year=d.getUTCFullYear(),month=d.getUTCMonth(),m=r.month
 const startIndex=year*12+month,step=r.interval*(m.yearly?12:1)
 const near=new Date(first-e.length+J)
 const skip=r.count===Infinity?Math.max(0,Math.floor((near.getUTCFullYear()*12+near.getUTCMonth()-startIndex)/step)-1):0
 let count=0
 for(let i=skip;i<120000;i++){
  const idx=startIndex+i*step,y=Math.floor(idx/12),mo=idx%12
  if(Date.UTC(y,m.yearly?0:mo,1)-J>=last||Date.UTC(y,0,1)-J>r.until)return
  const list=[]
  for(const k of m.yearly&&m.months.length?[...new Set(m.months)].sort((a,b)=>a-b).map(x=>x-1):[mo]){
   if(m.months.length&&!m.months.includes(k+1))continue
   const len=new Date(Date.UTC(y,k+1,0)).getUTCDate()
   for(let n=1;n<=len;n++){
    if(!m.dates.length&&!m.byday.length&&n!==d.getUTCDate())continue
    if(m.dates.length&&!m.dates.includes(n)&&!m.dates.includes(n-len-1))continue
    const date=Date.UTC(y,k,n)
    if(m.byday.length&&!m.byday.some(([w,num])=>new Date(date).getUTCDay()===w&&(!num||num===Math.ceil(n/7)||num===-Math.ceil((len-n+1)/7))))continue
    list.push(date+(e.start+J)%D-J)
   }
  }
  for(const [index,start] of list.entries()){
   if(m.positions.length&&!m.positions.includes(index+1)&&!m.positions.includes(index-list.length))continue
   if(start<e.start)continue
   if(start>=last||start>r.until||++count>r.count)return
   yield start
  }
 }
}
export function snapshot(raw,{allowEmpty=false,includeCancelled=false}={}){
 const blocks=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\n[ \t]/g,'')
 if(!/^BEGIN:VCALENDAR/im.test(blocks)||!/^END:VCALENDAR/im.test(blocks))throw Error('予定表形式を確認してください')
 const time=clockReader(blocks)
 const events=new Map(),exceptions=new Set()
 let skipped=0,total=0;const reasons={}
 for(const block of blocks.matchAll(/^BEGIN:VEVENT\n([\s\S]*?)^END:VEVENT/gim)){
  let reason="日時・形式"
  if(++total>60000)throw Error('期間を短くして保存してください')
  const p=new Map(),exclude=new Set(),additional=new Set()
  try{
   let nested=0
   for(const line of block[1].split('\n')){
    if(/^BEGIN:/i.test(line)){nested++;continue}
    if(/^END:/i.test(line)){nested=Math.max(0,nested-1);continue}
    if(nested)continue
    const i=/^(?:DTSTART|DTEND|RECURRENCE-ID|EXDATE|RDATE)[:;]/i.test(line)?line.search(/:(?=\s*\d{8}(?:T|,|$|\s))/i):line.indexOf(':');if(i<0)continue
    const head=line.slice(0,i),k=head.split(';')[0].toUpperCase(),val=line.slice(i+1)
    reason='例外日・追加日'
    if(k==='EXDATE')for(const x of val.split(','))exclude.add(time(x,head))
    if(k==='RDATE')for(const x of val.split(','))additional.add(time(x,head))
    if(k==='EXRULE')throw Error()
    if(['UID','SEQUENCE','STATUS','X-MICROSOFT-CDO-ALLDAYEVENT','TRANSP','CLASS','LOCATION','DESCRIPTION','SUMMARY','X-MICROSOFT-CDO-BUSYSTATUS','RRULE','DURATION'].includes(k))p.set(k,val)
    if(['DTSTART','DTEND','RECURRENCE-ID'].includes(k))p.set(k,[val,head])
   }
   reason='繰り返し元の日時'
   const id=p.get('UID')||'#'+total,rec=p.get('RECURRENCE-ID'),rid=rec?time(...rec):'',key=JSON.stringify([id,rid])

   const seq=+p.get('SEQUENCE')||0
   if(events.get(key)?.seq>seq)continue
   const statusCancelled=/^CANCELLED$/i.test(p.get('STATUS')||''),subjectCancelled=/^\s*(?:(?:cancelled|canceled|キャンセル(?:済み)?|中止|取消(?:し)?)[：:]|[【\[]\s*(?:cancelled|canceled|キャンセル(?:済み)?|中止|取消(?:し)?)\s*[】\]])/i.test(p.get('SUMMARY')||''),cancelled=statusCancelled||subjectCancelled;
   if(cancelled&&(!includeCancelled||!p.has('DTSTART')&&!rec)){
    if(rec)exceptions.add(key);
    let start;try{start=p.has('DTSTART')?time(...p.get('DTSTART')):rec?rid:undefined}catch{}
    let length=(p.get('DTSTART')||rec)?.[0]?.trim().length===8?D:1;try{if(Number.isFinite(start)&&p.has('DTEND'))length=Math.max(1,time(...p.get('DTEND'))-start);else if(p.has('DURATION'))length=Math.max(1,duration(p.get('DURATION')))}catch{}
    events.set(key,{seq,skip:true,cancelled:true,series:p.has('RRULE'),...(Number.isFinite(start)?{start,length}:{})});continue
   }
   if(cancelled&&!p.has('DTSTART')&&rec)p.set('DTSTART',rec);
   reason=p.has('DTSTART')?'開始日時':'開始日時なし'
   const start=time(...p.get('DTSTART')),all=p.get('DTSTART')[0].trim().length===8||/^TRUE$/i.test(p.get('X-MICROSOFT-CDO-ALLDAYEVENT'))
   reason='終了日時'
   let length=p.has('DTEND')?time(...p.get('DTEND'))-start:p.has('DURATION')?duration(p.get('DURATION')):all?D:1800000
   if(length===0)length=60000
   reason='予定の長さ'
   if(!(length>0&&length<=366*D))throw Error()
   const field=k=>(p.get(k)||'').replace(/\\[nN]/g,'\n').replace(/\\([,;\\])/g,'$1')
   const detail={subject:field('SUMMARY'),place:field('LOCATION'),body:field('DESCRIPTION'),private:!/^(PUBLIC|NORMAL)$/i.test(p.get('CLASS')||'PUBLIC')}
   const title=/^PUBLIC$/i.test(p.get('CLASS')||'PUBLIC')?(p.get('SUMMARY')||'').slice(0,160).replace(/\\[nN]/g,' ').replace(/\\([,;\\])/g,'$1'):''
   const rule=p.get('RRULE')
   let repeat=null
   if(rule){
    reason='繰り返し'
    const q=Object.fromEntries(rule.toUpperCase().split(';').map(x=>x.split('=')))
    const month=['MONTHLY','YEARLY'].includes(q.FREQ)?monthRule(q):null
    if(!month&&!['WEEKLY','DAILY'].includes(q.FREQ)||Object.keys(q).some(k=>!['FREQ','UNTIL','COUNT','INTERVAL','BYDAY','WKST',...(month?['BYMONTH','BYMONTHDAY','BYSETPOS']:[])].includes(k)))throw Error()
    const interval=Number(q.INTERVAL||1),wk=week.indexOf(q.WKST||'MO'),days=month?null:q.BYDAY?.split(',').map(x=>week.indexOf(x)),count=Number(q.COUNT||Infinity)
    if(!Number.isInteger(interval)||interval<1||wk<0||days?.includes(-1)||!(count>0))throw Error()
    repeat={month,weekly:q.FREQ==='WEEKLY',interval,wk,days,count,until:q.UNTIL?time(q.UNTIL)+(q.UNTIL.length===8?D-1:0):Infinity}
   }
   if(rec)exceptions.add(key)
   events.set(key,{additional,seq,id,detail,rec:!!rec,start,length,exclude,title,all,repeat,cancelled})
  }catch(err){if(err.message==='zone')reason='タイムゾーン';skipped++;reasons[reason]=(reasons[reason]||0)+1}
 }
 if((!total&&(!allowEmpty||/^BEGIN:VEVENT/im.test(blocks)))||(total>0&&skipped===total))throw Error('対応する予定がありません。日本時間・UTCの予定を選択してください')
 return restoreCalendar({reasons,total,skipped,events,exceptions})
}
export function restoreCalendar(data){
 const {total,skipped,events,exceptions}=data
 return {reasons:data.reasons,data,total,skipped,view(v,titles,includePrivate=false){
  const items=[],last=v.first+v.days*D
  let budget=250000
  for(const e of events.values()){
   if(e.skip||e.start>=last&&!e.additional?.size)continue
   const r=e.repeat,weekday=new Date(e.start+J).getUTCDay()
   const starts=new Set(e.additional)
   if(r?.month){
    for(const x of monthDates(e,r,v.first,last))starts.add(x)
   }else{
   let n=0
   const begin=r&&r.count===Infinity?Math.max(0,Math.floor((v.first-e.start-e.length)/D)):0
   for(let k=begin;k===0||r;k++){
    const start=e.start+k*D
    if(start>=last||r&&(start>r.until||n>=r.count))break
    if(--budget<0||items.length>2000)throw Error('予定が多すぎます。期間を短くしてください')
    if(r){
     const w=(weekday+k)%7
     if(r.weekly?Math.floor((k+(weekday-r.wk+7)%7)/7)%r.interval||!(r.days||[weekday]).includes(w):k%r.interval||r.days&&!r.days.includes(w))continue
    }
    n++
    if(start+e.length>v.first)starts.add(start)
   }
   }
   for(const start of starts){
    if(start>=last||start+e.length<=v.first||e.exclude.has(start)||!e.rec&&exceptions.has(JSON.stringify([e.id,start])))continue
    for(let j=Math.max(0,Math.floor((start-v.first)/D));j<v.days&&v.first+j*D<start+e.length;j++){
     const base=v.first+j*D
     if(items.length>=2000)throw Error('予定が多すぎます。期間を短くしてください')
     let title='予定あり'
     if(titles&&(!e.detail?.private||includePrivate)){
      const subject=(e.detail?.subject||e.title||'').trim()
      const place=e.detail?.place?.trim()
      title=subject&&subject!=='予定あり'?subject:place?'場所：'+place:'予定あり'
     }
     if(e.cancelled)title='【取消】'+title;
     items.push({detail:e.detail,cancelled:!!e.cancelled,start,end:start+e.length,j,a:Math.max(0,(start-base)/60000),b:Math.min(1440,(start+e.length-base)/60000),all:e.all,title:title.slice(0,300)})
    }
   }
  }
  return items.sort((a,b)=>a.j-b.j||a.a-b.a)
 }}
}
// Keep only calendar fields we use. In particular, discard folded attachments as they arrive.
export async function loadSnapshot(file,progress=()=>{},options={}){
 if(!/\.ics$/i.test(file.name)||file.size>128*1024*1024)throw Error('128MB以下のICSを選択してください')
 if(!file.slice)return snapshot(await file.text(),options)
 const prefix=new Uint8Array(await file.slice(0,4).arrayBuffer())
 const decoder=new TextDecoder(prefix[0]===255&&prefix[1]===254?'utf-16le':prefix[0]===254&&prefix[1]===255?'utf-16be':'utf-8')
 const lines=[]
 let cap=4096;let buf='',drop=false,keep=false,size=0
 function line(s){
  if(/^[ \t]/.test(s)){
   if(keep&&lines.at(-1).length<cap)lines[lines.length-1]+=s.slice(1,1+cap-lines.at(-1).length)
   else return
  }else{
   keep=/^(?:BEGIN|END|TZID|TZOFFSETTO|UID|SEQUENCE|STATUS|X-MICROSOFT-CDO-ALLDAYEVENT|TRANSP|CLASS|LOCATION|DESCRIPTION|SUMMARY|X-MICROSOFT-CDO-BUSYSTATUS|RRULE|DURATION|DTSTART|DTEND|RECURRENCE-ID|EXDATE|RDATE|EXRULE)[:;]/i.test(s)
   if(!keep)return
   cap=/^DESCRIPTION[:;]/i.test(s)?2048:4096
   lines.push(s.slice(0,cap))
  }
  size+=Math.min(s.length,4096)
  if(size>96*1024*1024||lines.length>700000)throw Error('予定の件数が多いため期間を短くしてください')
 }
 const chunk=512*1024
 for(let offset=0;offset<file.size;offset+=chunk){
  let part=decoder.decode(await file.slice(offset,offset+chunk).arrayBuffer(),{stream:true})
  if(drop){const pos=part.indexOf('\n');if(pos<0)continue;part=part.slice(pos+1);drop=false}
  const rows=(buf+part).split('\n');buf=rows.pop()
  for(const row of rows)line(row.replace(/\r$/,''))
  if(buf.length>32768){drop=true;buf='';keep=false}
  progress(Math.min(100,Math.floor((offset+chunk)*100/file.size)))
 }
 line((buf+decoder.decode()).trimEnd())
 return snapshot(lines.join('\n'),options)
}

// Infer the replacement interval from dates present in the ICS, not from an arbitrary export window.
export function calendarCoverage(data){
 let from=Infinity,to=-Infinity,budget=500000,unbounded=0;
 const add=(start,length=1)=>{if(!Number.isFinite(start)||!Number.isFinite(length)||length<=0)return;from=Math.min(from,Math.floor((start+J)/D)*D-J);to=Math.max(to,Math.floor((start+length-1+J)/D)*D-J+D)};
 for(const e of data.events.values()){
  if(e.skip){if(Number.isFinite(e.start))add(e.start,Math.max(1,e.length||1));continue}
  for(const a of e.additional||[])add(a,e.length);
  for(const x of e.exclude||[])add(x,e.length);
  const r=e.repeat;
  if(!r){add(e.start,e.length);continue}
  if(!Number.isFinite(r.count)&&!Number.isFinite(r.until)){unbounded++;continue}
  if(r.month){
   for(const x of monthDates(e,r,e.start,Math.min(Date.UTC(9999,11,31),Number.isFinite(r.until)?r.until+1:Date.UTC(9999,11,31)))){
    if(--budget<0)throw Error('繰り返し予定が多すぎて差分期間を判定できません');add(x,e.length)
   }
  }else{
   const weekday=new Date(e.start+J).getUTCDay();let n=0;
   for(let k=0;n<r.count;k++){
    if(--budget<0)throw Error('繰り返し予定が多すぎて差分期間を判定できません');
    const start=e.start+k*D;if(start>r.until)break;
    const w=(weekday+k)%7;
    if(r.weekly?Math.floor((k+(weekday-r.wk+7)%7)/7)%r.interval||!(r.days||[weekday]).includes(w):k%r.interval||r.days&&!r.days.includes(w))continue;
    n++;add(start,e.length);
   }
  }
 }
 if(!Number.isFinite(from)||!Number.isFinite(to))throw Error(unbounded?'終了日がない繰り返し予定だけでは差分期間を判定できません。日付範囲があるICSを選択してください':'日付のある予定がないため差分期間を判定できません。ベース更新または日付のあるICSをご利用ください');
 return {from,to,unbounded};
}

// An exported recurring series can retain its original DTSTART, RRULE and
// EXDATE from years outside the export window. They are not export boundaries.
// Use dated individual instances as the suggestion; if none exist, require an
// explicit date range. Never silently infer a destructive range from a rule.
export function differentialSuggestion(data){
 let from=Infinity,to=-Infinity,series=0,undated=0;
 for(const e of data.events.values()){
  if(e.repeat||e.series){series++;continue}
  if(!Number.isFinite(e.start)){undated++;continue}
  const start=e.start,length=Math.max(1,e.length||1);
  from=Math.min(from,Math.floor((start+J)/D)*D-J);
  to=Math.max(to,Math.floor((start+length-1+J)/D)*D-J+D);
 }
 return {coverage:Number.isFinite(from)&&Number.isFinite(to)?{from,to}:null,series,undated};
}
