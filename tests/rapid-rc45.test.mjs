import assert from 'node:assert/strict';
import {adapter,googleBoard} from '../task-link.js';
globalThis.window=globalThis;
Object.defineProperty(window,'navigator',{value:{onLine:true}});
const els=[];
class El{
 constructor(tag){this.tag=tag;this.children=[];this.value='';this.style={};els.push(this)}
 append(el){this.children.push(el);if(this.tag==='select'&&!this.value)this.value=el.value}
 get selectedOptions(){return this.children.filter(c=>c.value===this.value)}
 get text(){return this.textContent}
 replaceChildren(){this.children=[];this.value=''}
 setAttribute(){} after(){} focus(){}
}
Object.assign(window,{addEventListener(){},setInterval(){},TTStorage:{getItem(){},setItem(){}},document:{createElement:t=>new El(t),addEventListener(){}},TTDrive:{state:()=>({clientId:'test'})},google:{accounts:{oauth2:{initTokenClient:o=>({requestAccessToken(){o.callback({access_token:'test',scope:o.scope})}})}}}});
const sent=[],calls=[];
let fail=false;
window.fetch=async(url,o)=>{
 calls.push([url,o]);
 if(url.endsWith('/tasks')&&o.method==='POST'){
  if(fail)throw Error('offline');
  sent.push(JSON.parse(o.body).title);
 }
 return Response.json({items:url.includes('@me/lists?')?[{id:'l',title:'仕事'}]:[],title:'仕事',etag:'v1'});
};
const api=adapter(false,'test');
await api.manageList('create','新規');
await api.manageList('rename','変更','l','仕事');
await api.manageList('delete','','l','仕事');
assert.deepEqual(calls.map(x=>x[1].method),['POST','GET','PATCH','GET','DELETE']);
assert.equal(calls[4][1].headers['If-Match'],'v1');
await assert.rejects(api.manageList('delete','','l','旧名'));
googleBoard(new El('div'),()=>true);
const wait=()=>new Promise(r=>setTimeout(r,15));
els.find(e=>e.text==='Google Tasks に接続').onclick();await wait();
const entry=els.find(e=>e.enterKeyHint);
function enter(value,isComposing=false){entry.value=value;entry.onkeydown({key:'Enter',preventDefault(){},isComposing})}
enter('変換',true);enter('一');enter('二');enter('三');await wait();
assert.deepEqual(sent,['一','二','三']);
fail=true;enter('四');enter('五');await wait();
assert.match(els.find(e=>e.tag==='textarea').value,/四\n五/);
console.log('PASS list management, IME, rapid entry and recovery');
