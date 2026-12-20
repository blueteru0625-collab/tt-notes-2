// Calendar snapshots only. Never dereference URLs or retain DESCRIPTION, ATTACH or attendees.
const D=86400000,J=32400000,week=['SU','MO','TU','WE','TH','FR','SA']
function time(value,param=''){
 const m=/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(value)
 if(!m)throw Error()
 const zone=/TZID="?([^";]+)/i.exec(param)?.[1]
 if(zone&&!m[7]&&!/^(Tokyo Standard Time|Asia\/Tokyo|Japan|JST|UTC|Etc\/UTC|Osaka, Sapporo, Tokyo)$/i.test(zone))throw Error()
 const t=Date.UTC(+m[1],m[2]-1,+m[3],+m[4]||0,+m[5]||0,+m[6]||0)
 if(new Date(t).getUTCDate()!=m[3]||+m[2]>12||+m[2]<1||+m[4]>23||+m[5]>59||+m[6]>59)throw Error()
 return t-(m[7]||/^(Etc\/)?UTC$/i.test(zone)?0:J)
}
function duration(s){
 const m=/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s)
 if(!m)throw Error()
 return (+m[1]||0)*7*D+(+m[2]||0)*D+(+m[3]||0)*3600000+(+m[4]||0)*60000+(+m[5]||0)*1000
}
export function snapshot(raw){
 const blocks=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/\n[ \t]/g,'')
 if(!/^BEGIN:VCALENDAR/im.test(blocks)||!/^END:VCALENDAR/im.test(blocks))throw Error('予定表形式を確認してください')
 const events=new Map(),exceptions=new Set()
 let skipped=0,total=0
 for(const block of blocks.matchAll(/^BEGIN:VEVENT\n([\s\S]*?)^END:VEVENT/gim)){
  if(++total>5000)throw Error('期間を短くして保存してください')
  const p=new Map(),exclude=new Set()
  try{
   for(const line of block[1].split('\n')){
    if(/^BEGIN:/i.test(line))break
    const i=line.indexOf(':');if(i<0)continue
    const head=line.slice(0,i),k=head.split(';')[0].toUpperCase(),val=line.slice(i+1)
    if(k==='EXDATE')for(const x of val.split(','))exclude.add(time(x,head))
    if(k==='RDATE'||k==='EXRULE')throw Error()
    if(['UID','SEQUENCE','STATUS','TRANSP','CLASS','SUMMARY','X-MICROSOFT-CDO-BUSYSTATUS','RRULE','DURATION'].includes(k))p.set(k,val)
    if(['DTSTART','DTEND','RECURRENCE-ID'].includes(k))p.set(k,[val,head])
   }
   const id=p.get('UID')||'#'+total,rec=p.get('RECURRENCE-ID'),rid=rec?time(...rec):'',key=JSON.stringify([id,rid])
   if(rec)exceptions.add(key)
   const seq=+p.get('SEQUENCE')||0
   if(events.get(key)?.seq>seq)continue
   if(p.get('STATUS')==='CANCELLED'||p.get('TRANSP')==='TRANSPARENT'||p.get('X-MICROSOFT-CDO-BUSYSTATUS')==='FREE'){events.set(key,{seq,skip:true});continue}
   const start=time(...p.get('DTSTART')),all=p.get('DTSTART')[0].length===8
   const length=p.has('DTEND')?time(...p.get('DTEND'))-start:p.has('DURATION')?duration(p.get('DURATION')):all?D:1800000
   if(!(length>0&&length<=366*D))throw Error()
   const title=/^PUBLIC$/i.test(p.get('CLASS')||'PUBLIC')?(p.get('SUMMARY')||'').slice(0,160).replace(/\\[nN]/g,' ').replace(/\\([,;\\])/g,'$1'):''
   const rule=p.get('RRULE')
   let repeat=null
   if(rule){
    const q=Object.fromEntries(rule.split(';').map(x=>x.split('=')))
    if(!['WEEKLY','DAILY'].includes(q.FREQ)||Object.keys(q).some(k=>!['FREQ','UNTIL','COUNT','INTERVAL','BYDAY','WKST'].includes(k)))throw Error()
    const interval=Number(q.INTERVAL||1),wk=week.indexOf(q.WKST||'MO'),days=q.BYDAY?.split(',').map(x=>week.indexOf(x)),count=Number(q.COUNT||Infinity)
    if(!Number.isInteger(interval)||interval<1||wk<0||days?.includes(-1)||!(count>0))throw Error()
    repeat={weekly:q.FREQ==='WEEKLY',interval,wk,days,count,until:q.UNTIL?time(q.UNTIL)+(q.UNTIL.length===8?D-1:0):Infinity}
   }
   events.set(key,{seq,id,rec:!!rec,start,length,exclude,title,all,repeat})
  }catch{skipped++}
 }
 if(!total||skipped===total)throw Error('対応する予定がありません。日本時間・UTCの予定を選択してください')
 return {skipped,view(v,titles){
  const items=[],last=v.first+v.days*D
  let budget=250000
  for(const e of events.values()){
   if(e.skip||e.start>=last)continue
   const r=e.repeat,weekday=new Date(e.start+J).getUTCDay()
   let n=0
   for(let k=0;k===0||r;k++){
    const start=e.start+k*D
    if(start>=last||r&&(start>r.until||n>=r.count))break
    if(--budget<0||items.length>2000)throw Error('予定が多すぎます。期間を短くしてください')
    if(r){
     const w=(weekday+k)%7
     if(r.weekly?Math.floor((k+(weekday-r.wk+7)%7)/7)%r.interval||!(r.days||[weekday]).includes(w):k%r.interval||r.days&&!r.days.includes(w))continue
    }
    n++
    if(start+e.length<=v.first||e.exclude.has(start)||!e.rec&&exceptions.has(JSON.stringify([e.id,start])))continue
    for(let j=Math.max(0,Math.floor((start-v.first)/D));j<v.days&&v.first+j*D<start+e.length;j++){
     const base=v.first+j*D
     items.push({j,a:Math.max(0,(start-base)/60000),b:Math.min(1440,(start+e.length-base)/60000),all:e.all,title:titles&&e.title||'予定あり'})
    }
   }
  }
  return items.sort((a,b)=>a.j-b.j||a.a-b.a)
 }}
}
