import assert from 'node:assert/strict';
import {previewPlanner} from '../planner.mjs';
globalThis.window=globalThis;
await import('../start.js');
const notes=['note','todo','shopping','calendar'].flatMap((noteType,i)=>[1,2].map(updatedAt=>({id:i+'-'+updatedAt,noteType,updatedAt,pages:noteType==='calendar'?[{background:{asset:{name:'W7-2026-12-21.png'}}}]:[]})));
notes.push({deleted:true,id:'gone',updatedAt:20},{kind:'folder',id:'folder',updatedAt:10});
for(const order of [notes,notes.slice().reverse()])assert.deepEqual([...TTStart.latestByKind(order).keys()].sort(),['0-2','1-2','2-2','3-2']);
let images=0;
const ctx=new Proxy({measureText:()=>({width:16}),drawImage:()=>images++},{get:(o,k)=>o[k]??(()=>{})});
globalThis.document={createElement:()=>({getContext:()=>ctx})};
for(const t of ['W8','M1','T1','D1'])for(const settings of [{},{noMemo:true,two:true},{memoPercent:60,axis:'h'}]){
 globalThis.TTStorage={getItem:k=>k.startsWith('tt_view_mode_')?JSON.stringify(settings):null};
 const api={info:'local',events(v){assert.equal(v.t,t);if(t==='W8'&&settings.two)assert.equal(v.days,14);return []}};
 assert.equal(previewPlanner(t,document.createElement(),api),0);
}
assert(images>=12);
console.log('PASS: latest by category and 12 preview layouts');
