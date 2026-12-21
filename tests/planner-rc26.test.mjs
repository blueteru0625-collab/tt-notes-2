import assert from 'node:assert/strict';
import {snapshot,calendarCoverage,restoreCalendar} from '../ics.mjs';
import {combinedCalendar,retainedDeltas,calendarPayload,calendarRecord} from '../calendar-sync.mjs';
import {period,paint} from '../outlook.mjs';
import {axisLayout,drawAxis} from '../planner-layout.mjs';
const D=86400000,J=32400000,ms=s=>Date.parse(s+'T00:00:00Z')-J;
const e=(uid,date,title,extra='',end=date+'T100000')=>'BEGIN:VEVENT\nUID:'+uid+'\nDTSTART:'+date+'T090000\nDTEND:'+end+'\nSUMMARY:'+title+'\n'+extra+'END:VEVENT\n';
const ics=events=>'BEGIN:VCALENDAR\nVERSION:2.0\n'+events+'END:VCALENDAR';
const src=ics(e('a','20261201','Live')+e('b','20261203','Canceled event','STATUS:CANCELLED\n')+e('c','20261205','Canceled: Meeting')+e('d','20261206','【取消】会議'));
const off=snapshot(src),on=snapshot(src,{includeCancelled:true}),v={first:ms('2026-12-01'),days:8};
assert.equal(off.view(v,true,true).length,1);
assert.equal(on.view(v,true,true).length,4);
assert(on.view(v,true,true).filter(x=>x.cancelled).every(x=>x.title.startsWith('【取消】')));
assert.deepEqual(calendarCoverage(off.data),{from:ms('2026-12-01'),to:ms('2026-12-07'),unbounded:0});
assert.deepEqual(calendarCoverage(snapshot(ics(e('day','20261221','single'))).data),{from:ms('2026-12-21'),to:ms('2026-12-22'),unbounded:0});
const all=snapshot(ics('BEGIN:VEVENT\nUID:all\nDTSTART;VALUE=DATE:20261231\nDTEND;VALUE=DATE:20270102\nSUMMARY:holiday\nEND:VEVENT\n'));
assert.deepEqual(calendarCoverage(all.data),{from:ms('2026-12-31'),to:ms('2027-01-02'),unbounded:0});
assert.throws(()=>calendarCoverage(snapshot(ics(''),{allowEmpty:true}).data));
assert.throws(()=>calendarCoverage(snapshot(ics(e('r','20261201','repeat','RRULE:FREQ=DAILY\n'))).data));
assert.deepEqual(calendarCoverage(snapshot(ics(e('r','20261201','repeat','RRULE:FREQ=DAILY;COUNT=4\n'))).data),{from:ms('2026-12-01'),to:ms('2026-12-05'),unbounded:0});
const base=snapshot(ics(e('x','20261202','base 2')+e('y','20261205','base 5')+e('z','20261208','base 8')));
const d1=snapshot(ics(e('a','20261201','updated 1')+e('b','20261203','updated 3')));
const d2=snapshot(ics(e('c','20261205','updated 5')));
const cover1=calendarCoverage(d1.data),cover2=calendarCoverage(d2.data);
const rec1={data:d1.data,coverage:cover1,fileName:'first.ics',stamp:'first'};
const history=retainedDeltas(rec1,cover2);
const record={data:d2.data,history,coverage:cover2,baseMutationId:'BASE',mutationId:'DELTA',updatedAt:2,stamp:'now',deleted:false,fileName:'second.ics',includeCancelled:true};
const round=calendarRecord(JSON.parse(JSON.stringify(calendarPayload(record))),'rev','account');
assert(round.includeCancelled);assert.equal(round.history[0].fileName,'first.ics');
const combo=combinedCalendar(base,restoreCalendar(round.data),round.coverage,round.history.map(x=>({source:restoreCalendar(x.data),coverage:x.coverage})));
assert.deepEqual(combo.view(v,true,true).map(x=>x.title),['updated 1','updated 3','updated 5','base 8']);
assert.equal(retainedDeltas({...rec1,coverage:{from:ms('2026-12-01'),to:ms('2026-12-09')}},cover2).length,2);
const ctx={fillRect(){},fillText(){},scale(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},setLineDash(){},save(){},restore(){},rect(){},clip(){},measureText(t){return {width:t.length*8}}};
for(const t of ['W7','W1','T1','D1','M1'])for(const axis of ['v','h'])for(const memo of ['spread','nomemo'])for(const work of (t.startsWith('W')?['','work-']:[''])){
 const p=period({asset:{name:t+'-2026-12-21-'+work+memo+'-axis-'+axis+'.png'}});
 assert(p);assert.equal(p.axis,axis);assert.equal(p.noMemo,memo==='nomemo');
 const l=axisLayout(p);assert.equal(l.boxes.length,p.days);
 for(const b of l.boxes){assert.equal(l.hit(b.x+b.w/2,b.y+b.h/2),b.j);assert.equal(!!b.memo,memo==='spread');assert(b.x>=0&&b.y>=0&&b.x+b.w<=1600.00001&&b.y+b.h<=1120.00001)}
 if(t.startsWith('W')&&axis==='h'&&!work){assert.equal(l.boxes[5].x,l.boxes[6].x);assert(l.boxes[5].y<l.boxes[6].y)}
 const canvas={getContext:()=>ctx};drawAxis(canvas,p);assert.equal(canvas.width,3200);
 const hits=[];paint(ctx,p,[{j:0,a:540,b:600,title:'Test',all:false}],hits);assert(hits.length>0);
}
console.log('PASS: cancelled events, date bounds, empty/unbounded protection, multi-delta persistence, all axis and memo layouts.');
