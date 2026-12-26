import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const s=readFileSync(new URL('../drive-sync.js',import.meta.url),'utf8');
const setup=new Function('json','api',`
const connected=()=>true,query=(path,opts)=>({path,...opts}),API='api/',UPLOAD='upload/';
const fields='id',refreshing=null,write=async()=>{},refresh=async()=>{};
${s.slice(s.indexOf(' const fileScope='),s.indexOf(' window.TTDrive='))}
fileGranted=true;return {migrate,alias,sameFile,folder:()=>destination}`);
const source={id:'original',size:'4',name:'sample',sha256Checksum:'abcd',createdTime:'old',appProperties:{app:'ttn2',key:'x',type:'asset'}};
for(const mode of ['ok','resume','corrupt','shared','changed','badcopy']){
 let marker=false,uploads=0,count=0;
 const copied={...source,id:'copy',appProperties:{...source.appProperties,sourceTime:'old',sourceId:'original'}};
 const dest=mode==='resume'?[copied]:mode==='corrupt'?[{...copied,sha256Checksum:'wrong'}]:[];
 const m=setup(async (url,o)=>{
  if(url.path==='files/target')return {name:'TT_Notes_2',mimeType:'application/vnd.google-apps.folder',ownedByMe:true,shared:mode==='shared',capabilities:{canAddChildren:true}};
  if(o?.method==='POST'){assert.equal(JSON.parse(o.body).appProperties.folder,'target');marker=true;return {id:'marker'}}
  if(url.q.includes('ttn2-location'))return {files:[]};
  if(url.spaces==='drive')return {files:dest};
  return {files:mode==='changed'&&count++?[source,source]:[source]};
 },async(url,o)=>{
  if(o?.method==='POST')return new Response('',{headers:{location:'https://www.googleapis.com/upload/session'}});
  if(o?.method==='PUT'){uploads++;dest.push(copied);return Response.json(mode==='badcopy'?{...copied,size:'2'}:copied)}
  return new Response('1234');
 });
 assert.equal(m.alias(copied).id,'original');assert.equal(m.alias(copied).driveId,'copy');
 if(['ok','resume'].includes(mode)){
  await m.migrate('target',()=>{});assert.equal(m.folder(),'target');assert.ok(marker);assert.equal(uploads,mode==='ok'?1:0);
 }else{await assert.rejects(m.migrate('target',()=>{}));assert.equal(m.folder(),'');assert.equal(marker,false)}
}
console.log('PASS migration mocks');
