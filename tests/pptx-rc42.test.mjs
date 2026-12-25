import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../import-documents.js',import.meta.url),'utf8');
const w={};
new Function('window',source.replace('return {convert,oneNoteWord,oneNoteText};','return {slidePainter};'))(w);
function el(localName,attrs={},...children){
 return {localName,children,getAttribute:key=>attrs[key]??null,getElementsByTagNameNS:(ns,key)=>children.flatMap(c=>[...(c.localName===key?[c]:[]),...c.getElementsByTagNameNS(ns,key)])};
}
const run=t=>el('r',{},Object.assign(el('t'),{textContent:t}));
const tc=(attrs,str)=>el('tc',attrs,el('txBody',{},el('bodyPr'),el('p',{},run(str))),el('tcPr'));
const table=el('tbl',{},el('tblGrid',{},el('gridCol',{w:1}),el('gridCol',{w:2})),
 el('tr',{h:1},tc({gridSpan:2},'見出し'),tc({hMerge:1},'')),
 el('tr',{h:1},tc({},'左'),tc({},'右')));
const tr=el('xfrm',{},el('off'),el('ext',{cx:3810000,cy:1270000}));
const labels=[],widths=[];
const ctx=new Proxy({measureText:()=>({width:10}),fillText:t=>labels.push(t),fillRect:(x,y,w)=>widths.push(w)},{get:(o,k)=>o[k]??(()=>{})});
await w.SumiImport.slidePainter(ctx,{})(el('spTree',{},el('graphicFrame',{},tr,table)),{});
assert.deepEqual(labels,['見出し','左','右']);
assert.deepEqual(widths,[300,100,200]);
console.log('PASS PowerPoint table and merged header');
