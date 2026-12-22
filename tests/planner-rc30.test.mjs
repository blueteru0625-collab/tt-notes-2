import assert from 'node:assert/strict';
import {plannerTextFactors,withPlannerText} from '../planner-layout.mjs';
for(const [w,h] of [[1280,550],[393,620],[1024,760],[3200,2240],[1920,1080]]){
 const {x,y}=plannerTextFactors(w,h,3200,2240);
 assert(Math.abs(x*w/3200-y*h/2240)<1e-10);
 assert(x<=1&&y<=1);
}
const log=[],proto={save(){log.push('save')},restore(){log.push('restore')},translate(...p){log.push(p)},scale(...p){log.push(p)},fillText(...p){log.push(p)},strokeText(...p){log.push(p)},measureText(){return {width:40,actualBoundingBoxAscent:20}}};
const ctx=Object.create(proto);
withPlannerText(ctx,{x:.5,y:1},()=>{
 assert.equal(ctx.measureText('abc').width,20);
 assert.equal(ctx.measureText('abc').actualBoundingBoxAscent,20);
 ctx.fillText('abc',12,10,100);
 ctx.strokeText('abc',12,10);
});
assert.deepEqual(log,['save',[12,10],[.5,1],['abc',0,0,200],'restore','save',[12,10],[.5,1],['abc',0,0],'restore']);
assert.equal(ctx.fillText,proto.fillText);
assert.throws(()=>withPlannerText(ctx,{x:.5,y:1},()=>{throw Error('draw')}));
assert.equal(ctx.measureText,proto.measureText);
globalThis.window=globalThis;await import('../start.js');
const notes=[{id:'m',title:'memo',pages:[]},{id:'t',title:'todo',noteType:'todo',listView:'todo',pages:[]},{id:'s',title:'shop',noteType:'shopping',listView:'shopping',pages:[]},{id:'c',title:'week',pages:[{background:{asset:{name:'W7-2026-12-21.png'}}}]}];
assert.deepEqual(notes.map(TTStart.noteKind),['note','todo','shopping','calendar']);
assert.equal(TTStart.filterNotes(notes,'',{kind:'all'}).length,4);
for(const [i,kind] of ['note','todo','shopping','calendar'].entries())assert.deepEqual(TTStart.filterNotes(notes,'',{kind}),[notes[i]]);
assert.deepEqual(TTStart.filterNotes(notes,'week',{kind:'all'}),[notes[3]]);
console.log('PASS: independent viewport and glyph geometry, safe restoration, all four note types and all-note filtering.');

// The all-Note stream must use chronological order rather than type or device priority.
const timeline=notes.map((n,i)=>({...n,updatedAt:[100,400,200,300][i]}));
assert.deepEqual(TTStart.orderNotes(TTStart.filterNotes(timeline,'',{kind:'all'})).map(n=>n.id),['t','c','s','m']);
assert.deepEqual(TTStart.orderNotes(timeline,'updated-asc').map(n=>n.id),['m','s','c','t']);
assert.deepEqual(TTStart.orderNotes(timeline,'title-asc').map(n=>n.id),['m','s','t','c']);
assert.deepEqual(TTStart.orderNotes(timeline,'title-desc').map(n=>n.id),['c','t','s','m']);
assert.deepEqual(timeline.map(n=>n.id),['m','t','s','c']);
timeline[0].updatedAt=500;
assert.equal(TTStart.orderNotes(timeline)[0].id,'m');
console.log('PASS: global newest-first edit chronology, alternative sorting, stable input, edited Note moves to first place.');
