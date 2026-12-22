import assert from 'node:assert/strict';
import {snapshot,calendarCoverage,differentialSuggestion} from '../ics.mjs';
import {explicitCoverage,combinedCalendar,retainedDeltas} from '../calendar-sync.mjs';
import {period,paint} from '../outlook.mjs';
import {axisLayout,miniCalendar,plannerShiftPeriod} from '../planner-layout.mjs';
const D=86400000,J=32400000,ms=s=>Date.parse(s+'T00:00:00Z')-J;
const event=(id,dt,label,extras='')=>'BEGIN:VEVENT\nUID:'+id+'\nDTSTART:'+dt+'T090000\nSUMMARY:'+label+'\n'+extras+'END:VEVENT\n';
const ics=s=>snapshot('BEGIN:VCALENDAR\nVERSION:2.0\n'+s+'END:VCALENDAR');
// A finite old repeating master makes the legacy interval start in November.
// The file was exported for 22 Dec onwards; the 21 Dec base event must survive.
const base=ics(event('y','20261221','Yesterday')+event('old','20261222','Old')+event('z','20270122','After'));
const delta=ics(event('r','20261101','Repeat','RRULE:FREQ=WEEKLY;COUNT=15\n')+event('n','20261222','New')+event('last','20270121','Last'));
assert(calendarCoverage(delta.data).from<ms('2026-12-22'));
const {coverage,series}=differentialSuggestion(delta.data);
assert.equal(series,1);assert.deepEqual(coverage,explicitCoverage('2026-12-22','2027-01-21'));
assert.deepEqual(combinedCalendar(base,delta,coverage).view({first:ms('2026-12-21'),days:2},true).map(e=>e.title),['Yesterday','New']);
assert.equal(combinedCalendar(base,delta,coverage).view({first:ms('2027-01-22'),days:1},true)[0].title,'After');
assert.equal(differentialSuggestion(ics(event('r','20261101','Repeat','RRULE:FREQ=WEEKLY;COUNT=15\n')).data).coverage,null);
assert.throws(()=>explicitCoverage('2026-12-23','2026-12-22'));assert.throws(()=>explicitCoverage('2026-02-30','2026-03-02'));
const month=period({asset:{name:'M1-2026-12-01-nomemo-axis-h-fullmonth.png'}});
assert.equal(month.first,ms('2026-11-30'));assert.equal(month.days,35);assert.equal(month.first+34*D,ms('2027-01-03'));
const l=axisLayout(month);assert.equal(l.boxes.length,35);assert.equal(l.hit(l.boxes[34].x+2,l.boxes[34].y+2),34);
assert.equal(miniCalendar(month).cells.filter(c=>c.active).length,35);
const ctx={fillRect(){},fillText(){},scale(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},setLineDash(){},save(){},restore(){},rect(){},clip(){},measureText(t){return {width:t.length*7}}};
const hit=[];paint(ctx,month,[{j:0,a:540,b:600,title:'Nov 30'},{j:34,a:540,b:600,title:'Jan 3'}],hit);assert.equal(hit.length,2);
for(const a of ['v','h'])for(const work of ['', 'work-']){
 const v=period({asset:{name:'W7-2026-12-21-'+work+'nomemo-axis-'+a+'-two.png'}});
 const b=axisLayout(v).boxes;assert.equal(v.days,14);assert.equal(b.length,work?10:14);const second=b.find(x=>x.j===7);
 if(a==='v')assert(second.x>b[0].x);else {assert(second.y>b[0].y);assert(second.all.y>=second.y+25);assert(second.schedule.y>=second.all.y+second.all.h);}
 assert(b.every(r=>r.x>=0&&r.y>=0&&r.x+r.w<=1600&&r.y+r.h<=1120));
 const hits=[];paint(ctx,v,[{j:7,a:540,b:600,title:'next week'}],hits);assert(hits.length);
}
assert.equal(plannerShiftPeriod('W8','2026-12-21',1,true),'2027-01-04');
for(const axis of ['v','h'])for(const t of ['W7','T1','D1','M1']){
 const v=m=>period({asset:{name:t+'-2026-12-01-spread-axis-'+axis+(t==='M1'?'-fullmonth':'')+'-memo'+m+'.png'}});
 const a=axisLayout(v(20)).boxes[0].memo,b=axisLayout(v(60)).boxes[0].memo;
 assert(axis==='v'?b.w>a.w:b.h>a.h);
}
console.log('PASS: recurrence-safe differential suggestion, date protection, date correction validation, complete monthly weeks, two-week geometry, memo ratio.');
