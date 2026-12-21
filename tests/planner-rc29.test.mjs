import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {plannerDisplaySize,plannerZoom,plannerAnchor} from '../planner-layout.mjs';
for(const [width,height] of [[1024,650],[1360,780],[393,620],[750,420],[1600,900]])for(const ratio of [1600/1120,800/1120]){
 const p={width,height,ratio};
 assert.deepEqual(plannerDisplaySize(p),{width,height});
 assert.deepEqual(plannerDisplaySize({...p,zoom:2}),{width:width*2,height:height*2});
 assert(plannerDisplaySize({...p,displayMode:'whole'}).height<=height);
 assert(plannerDisplaySize({...p,displayMode:'whole'}).width<=width);
}
assert.equal(plannerZoom(1,1.25),1.25);
assert.equal(plannerZoom(6,2),6);
assert.equal(plannerZoom(1,.1),.5);
assert.deepEqual(plannerAnchor({left:20,top:30,width:1000,height:500},620,280),{x:.6,y:.5});
await import('../writing-tools.js');
const W=globalThis.TTWritingTools;
const f={size:26,color:'#123456',bold:true,italic:false,underline:true,highlight:'#fff000'};
const saved=W.formatFields(f,'予定',.875);
assert.equal(saved.size,22.75);assert.equal(saved.runs[0].end,2);assert.deepEqual(W.readFormat(saved,.875),f);
const src=n=>readFileSync(new URL('../'+n,import.meta.url),'utf8');
assert.match(src('planner.mjs'),/getBoundingClientRect\(\);\s*const x=\(e.clientX-box.left\)\/box.width\*c.width\/2,y=\(e.clientY-box.top\)\/box.height/);
assert.match(src('planner.mjs'),/scroll.addEventListener\('wheel'/);
assert.match(src('planner.mjs'),/scroll.addEventListener\('touchmove'/);
assert.match(src('planner.mjs'),/dropdownSelect\(select,/);
assert.match(src('planner-edit.mjs'),/W.textToolbar/);
assert.match(src('app.js'),/ttApplyPlannerFormat/);
assert.match(src('body-editor.js'),/TTWritingTools.textToolbar/);
console.log('PASS: screen-filling viewport in portrait/landscape, zoom anchor and clamps, shared formatting persisted, responsive menu and gesture hooks.');
