import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {axisLayout,drawAxis,miniCalendar,drawMiniCalendar} from '../planner-layout.mjs';
import {period,paint} from '../outlook.mjs';
globalThis.window=globalThis;
await import('../start.js');
const note=(p={})=>({id:'test',title:'普通のメモ',pages:[{texts:[]}],...p});
for(const mode of ['todo','shopping']){
 const legacy=note({listView:mode,body:'本文'});
 assert.equal(TTStart.noteKind(legacy),'note');
 assert.equal(TTStart.noteKind(note({listView:mode,lists:{[mode]:[{text:''}]}})),'note');
 assert.equal(TTStart.noteKind(note({listView:mode,lists:{[mode]:[{text:'買い物'}]}})),mode);
 assert.equal(TTStart.noteKind(note({listView:mode,noteType:'note',lists:{[mode]:[{text:'項目'}]}})),'note');
 assert.equal(TTStart.noteKind(note({listView:'',noteType:mode,body:'補足'})),mode);
 assert.equal(TTStart.noteKind(note({listView:mode,pages:[{texts:[{id:'tt-todo-extent',text:''},{id:'tt-notes-body',text:'本文'}]}]})),'note');
}
assert.equal(TTStart.noteKind(note({title:'2026-12-22 ToDoリスト',listView:'todo'})),'todo');
assert.equal(TTStart.noteKind(note({title:'2026-12-22 チェックリスト_iPad',listView:'shopping'})),'shopping');
assert.equal(TTStart.noteKind(note({title:'2026-12-22 ToDoリスト',body:'実際には普通の本文',listView:'todo'})),'note');
assert.equal(TTStart.noteKind(note({noteType:'note',pages:[{background:{asset:{name:'W7-2026-12-21.png'}}}]})),'calendar');
for(const onlyWork of ['', 'work-']){
 const view=period({asset:{name:'W7-2026-12-21-'+onlyWork+'nomemo-axis-v-two.png'}});
 const layout=axisLayout(view),bands=layout.boxes.filter(b=>b.kind==='bands');
 for(const b of bands){
  assert(b.columns[0].x-b.x>=74);
  assert(b.columns[2].x+b.columns[2].w<=b.x+b.w);
  assert.equal(layout.hit(b.x+10,b.y+15),b.j);
 }
 const words=[],rects=[];
 const ctx={fillRect(...r){rects.push(r)},fillText(...t){words.push(t)},scale(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},setLineDash(){},save(){},restore(){},rect(){},clip(){},measureText(t){return {width:t.length*7}}};
 drawAxis({getContext:()=>ctx},view);
 for(const heading of ['午前','午後','夜'])assert.equal(words.filter(([x])=>x.startsWith(heading)).length,2);
 assert(rects.some(r=>r[3]===2.5));
 const hits=[];paint(ctx,view,[{j:0,a:540,b:600,title:'sample A'},{j:7,a:840,b:900,title:'sample B'}],hits);assert.equal(hits.length,2);
 const [m1,m2]=[miniCalendar(view),miniCalendar(view,1)];assert.equal(m1.month,12);assert.equal(m2.month,1);assert.equal(m2.year,2027);
 assert(m2.cells.some(c=>!c.outside&&c.active&&c.date===1));
 words.length=0;drawMiniCalendar(ctx,view);assert(words.some(([s])=>s==='2026年 12月'));assert(words.some(([s])=>s==='2027年 1月'));
}
const source=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
assert.match(source('app.js'),/noteType:n.noteType/);
assert.match(source('app.js'),/noteType=shopping\?'shopping':'todo'/);
assert.match(source('planner.mjs'),/originView=\{t,raw,noMemo,weekdays,axis,memoPercent,two/);
assert.match(source('planner.mjs'),/\}=originView\);originView=null;show\(\)/);
assert.match(source('start.js'),/quickOpen/);
assert.match(source('start.js'),/plannerPreview\(id\)/);
console.log('PASS: separate Note type, legacy classification, explicit overrides, date gutter, shared band headers, next month highlight and drill-down return.');
