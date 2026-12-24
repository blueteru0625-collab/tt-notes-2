import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const script=readFileSync(new URL('../import-documents.js',import.meta.url),'utf8');
const document={createElement(){
 const ctx={textBaseline:'alphabetic',fillText(){},fillRect(){}};
 return {getContext:()=>ctx,toBlob:done=>done({})};
}};
const window={};
const pdf={GlobalWorkerOptions:{},getDocument:()=>({destroy(){},promise:Promise.resolve({
 numPages:2,getPage:async()=>({
  getViewport:({scale})=>({width:960*scale,height:540*scale}),
  render({canvasContext}){assert.equal(canvasContext.textBaseline,'alphabetic');return {promise:Promise.resolve()}},
  getTextContent:async()=>({items:[{str:'表の見出し'}]}),cleanup(){}
 })
})})};
const run=new Function('document','window','pdf',script.replace("import('./vendor/pdf/pdf.min.mjs')","Promise.resolve(pdf)"));
run(document,window,pdf);
const pages=await window.SumiImport.convert({name:'sample.pdf',arrayBuffer:async()=>new ArrayBuffer(0)},()=>{});
assert.equal(pages.length,2);
for(const p of pages)assert.deepEqual([p.width,p.height,p.text.trim()],[1800,1013,'表の見出し']);
console.log('PASS: PDF baseline, page size and text extraction');
