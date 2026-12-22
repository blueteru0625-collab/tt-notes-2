import assert from 'node:assert/strict';
import {plannerShiftPeriod,plannerSnapStep} from '../planner-layout.mjs';
import {inspectEvent} from '../outlook.mjs';
import {readFileSync} from 'node:fs';
assert.equal(plannerShiftPeriod('W8','2026-12-28',1),'2027-01-04');
assert.equal(plannerShiftPeriod('W8','2026-12-28',-1),'2026-12-21');
assert.equal(plannerShiftPeriod('M1','2026-12-01',1),'2027-01-01');
assert.equal(plannerShiftPeriod('M1','2027-01-01',-1),'2026-12-01');
assert.equal(plannerShiftPeriod('T1','2026-12-30',1),'2027-01-02');
assert.equal(plannerShiftPeriod('D1','2028-02-28',1),'2028-02-29');
assert.equal(plannerShiftPeriod('D1','1001-01-01',-1),null);
assert.equal(plannerShiftPeriod('D1','9998-12-31',1),null);
for(const size of [393,760,1360]){
 assert.equal(plannerSnapStep(size,size),0);
 assert.equal(plannerSnapStep(size*1.1,size),0);
 assert.equal(plannerSnapStep(size*.95,size),0);
 assert.equal(plannerSnapStep(size*1.25,size),1);
 assert.equal(plannerSnapStep(size*.75,size),-1);
 assert.equal(plannerSnapStep(2*size,size),1);
 assert.equal(plannerSnapStep(0,size),-1);
}
// Reproduce the browser focusing a control after showModal and an initially scrolled detail.
class Mock {
 constructor(tag){this.tag=tag;this.children=[];this.style={};this.scrollTop=0;this.textContent='';this.attrs={};}
 append(...els){for(const e of els){this.children.push(e);e.parent=this;}}
 setAttribute(k,v){this.attrs[k]=v;}
 showModal(){this.scrollTop=900;}
 focus(opts){this.focusOpts=opts;}
 close(){this.onclose?.();}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
}
globalThis.document={body:new Mock('body'),createElement:tag=>new Mock(tag)};
const view={first:Date.UTC(2026,11,21)-32400000};
const event={j:0,a:540,b:600,title:'予定あり',detail:{private:true,subject:'テスト予定',body:'長い説明'.repeat(300)}};
inspectEvent(view,event);
const dialog=document.body.children[0],header=dialog.children[0],content=dialog.children[1];
assert.equal(dialog.scrollTop,0);
assert.equal(header.tag,'header');assert.match(header.style.cssText,/position:sticky/);
assert.equal(header.children[1].textContent,'閉じる');
assert.equal(header.children[1].focusOpts.preventScroll,true);
dialog.scrollTop=450;content.children[0].onclick();
assert.equal(content.children[0].textContent,'テスト予定');assert.equal(dialog.scrollTop,0);
header.children[1].onclick();assert.equal(document.body.children.length,0);
const src=n=>readFileSync(new URL('../'+n,import.meta.url),'utf8');
assert.match(src('planner.mjs'),/class="page-track"/);
assert.match(src('planner.mjs'),/data-neighbor="-1"/);
assert.match(src('planner.mjs'),/data-neighbor="1"/);
assert.match(src('planner.mjs'),/plannerSnapStep\(from,span\)/);
assert.match(src('planner.mjs'),/plannerShiftPeriod\(t,iso\(pair\[0\]\),direction,two\)/);
assert.match(src('planner.mjs'),/previewScratch.width=previewScratch.height=1/);
assert.match(src('planner.mjs'),/bridge.diary\?\./);
assert.match(src('start.js'),/iconContent\(b,id,label\)/);
assert.match(src('start.js'),/iconContent\(el\('strong','start-card-title'\),noteKind\(note\),name\)/);
console.log('PASS: adjacent periods across months, year and leap day, two-way continuous page snap, private reveal and initial detail top, type icon hooks.');
