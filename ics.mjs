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
  if(++total>60000)throw Error('期間を短くして保存してください')
  const p=new Map(),exclude=new Set()
  try{
   for(const line of block[1].split('\n')){
    if(/^BEGIN:/i.test(line))break
    const i=line.indexOf(':');if(i<0)continue
    const head=line.slice(0,i),k=head.split(';')[0].toUpperCase(),val=line.slice(i+1)
    if(k==='EXDATE')for(const x of val.split(','))exclude.add(time(x,head))
    if(k==='RDATE'||k==='EXRULE')throw Error()
    if(['UID','SEQUENCE','STATUS','TRANSP','CLASS','LOCATION','DESCRIPTION','SUMMARY','X-MICROSOFT-CDO-BUSYSTATUS','RRULE','DURATION'].includes(k))p.set(k,val)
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
   const field=k=>(p.get(k)||'').replace(/\\[nN]/g,'\n').replace(/\\([,;\\])/g,'$1')
   const detail={subject:field('SUMMARY'),place:field('LOCATION'),body:field('DESCRIPTION'),private:!/^(PUBLIC|NORMAL)$/i.test(p.get('CLASS')||'PUBLIC')}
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
   events.set(key,{seq,id,detail,rec:!!rec,start,length,exclude,title,all,repeat})
  }catch{skipped++}
 }
 if(!total||skipped===total)throw Error('対応する予定がありません。日本時間・UTCの予定を選択してください')
 return restoreCalendar({total,skipped,events,exceptions})
}
export function restoreCalendar(data){
 const {total,skipped,events,exceptions}=data
 return {data,total,skipped,view(v,titles){
  const items=[],last=v.first+v.days*D
  let budget=250000
  for(const e of events.values()){
   if(e.skip||e.start>=last)continue
   const r=e.repeat,weekday=new Date(e.start+J).getUTCDay()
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
    if(start+e.length<=v.first||e.exclude.has(start)||!e.rec&&exceptions.has(JSON.stringify([e.id,start])))continue
    for(let j=Math.max(0,Math.floor((start-v.first)/D));j<v.days&&v.first+j*D<start+e.length;j++){
     const base=v.first+j*D
     items.push({detail:e.detail,start,end:start+e.length,j,a:Math.max(0,(start-base)/60000),b:Math.min(1440,(start+e.length-base)/60000),all:e.all,title:titles&&e.title||'予定あり'})
    }
   }
  }
  return items.sort((a,b)=>a.j-b.j||a.a-b.a)
 }}
}
// Keep only calendar fields we use. In particular, discard folded attachments as they arrive.
export async function loadSnapshot(file,progress=()=>{}){
 if(!/\.ics$/i.test(file.name)||file.size>128*1024*1024)throw Error('128MB以下のICSを選択してください')
 if(!file.slice)return snapshot(await file.text())
 const prefix=new Uint8Array(await file.slice(0,4).arrayBuffer())
 const decoder=new TextDecoder(prefix[0]===255&&prefix[1]===254?'utf-16le':prefix[0]===254&&prefix[1]===255?'utf-16be':'utf-8')
 const lines=[]
 let cap=4096;let buf='',drop=false,keep=false,size=0
 function line(s){
  if(/^[ \t]/.test(s)){
   if(keep&&lines.at(-1).length<cap)lines[lines.length-1]+=s.slice(1,1+cap-lines.at(-1).length)
   else return
  }else{
   keep=/^(?:BEGIN|END|UID|SEQUENCE|STATUS|TRANSP|CLASS|LOCATION|DESCRIPTION|SUMMARY|X-MICROSOFT-CDO-BUSYSTATUS|RRULE|DURATION|DTSTART|DTEND|RECURRENCE-ID|EXDATE|RDATE|EXRULE)[:;]/i.test(s)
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
 return snapshot(lines.join('\n'))
}
