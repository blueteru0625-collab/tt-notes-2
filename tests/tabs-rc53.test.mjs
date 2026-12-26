import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
globalThis.window=globalThis;
globalThis.document={createElement:()=>({style:{},setAttribute(){}})};
await import('../start.js');
for(const colors of [new Map(),new Map([['a',0]]),new Map([['a',218]])]){
 const [{hue}]=TTStart.folderGroups([['a','A']],[],[],colors);
 for(const active of ['a','']){
  TTStart.folderBadge({append(b){assert.ok(b.style.cssText.includes('background:hsl('+hue+(active?' 66% 85%)':' 64% 94%)')))}},{folderId:'a'},()=> 'A',colors,active);
 }
}
const src=readFileSync(new URL('../start.js',import.meta.url),'utf8');
assert.ok(src.includes('}),paletteButton);')&&!src.includes('folderBar.append(paletteButton)'));
for(const k of ['note','calendar','todo','shopping','cloud','device'])assert.ok(TTStart.noteIcon(k).innerHTML.includes('<svg'));
