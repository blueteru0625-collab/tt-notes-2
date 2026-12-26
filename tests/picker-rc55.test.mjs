import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync('drive-sync.js','utf8'),ui=readFileSync('drive-ui.js','utf8');
const target=new Function(ui.slice(ui.indexOf(' function targetId('),ui.indexOf(' migrate.onclick='))+';return targetId')();
for(const path of ['/drive/u/0/folders/a_B-1/?usp=sharing','/drive/folders/a_B-1','/open?id=a_B-1'])assert.equal(target('https://drive.google.com'+path),'a_B-1');
assert.equal(target('https://invalid.example/drive/folders/a_B-1'),'');
let callback,disposed,stage,granted=true;
class Builder{
 setAppId(){return this}setDeveloperKey(){return this}setOAuthToken(){return this}addView(){return this}setTitle(){return this}
 setCallback(f){callback=f;return this}build(){return this}
 setVisible(on){if(on&&stage!=='stall')callback(stage)}
 dispose(){disposed=true}
}
const google={picker:{Action:{PICKED:'picked',CANCEL:'cancel'},PickerBuilder:Builder,ViewId:{FOLDERS:1},DocsView:class{setIncludeFolders(){return this}setSelectFolderEnabled(){return this}setMimeTypes(){return this}}}};
const win={gapi:{load:(n,o)=>{if(stage!=='load')o.callback()}}};
const pick=new Function('window','google','setTimeout','connected',`const S={getItem:()=>'123-app'},token='mock',fileGranted=true,folderType='folder';
${src.slice(src.indexOf(' function pickerWait'),src.indexOf(' async function copyRevision'))}
return pickFolder`)(win,google,f=>setTimeout(f,20),()=>granted);
stage='load';await assert.rejects(pick('test'),/タイムアウト/);
stage='stall';await assert.rejects(pick('test'),/タイムアウト/);assert.ok(disposed);
stage={action:'cancel'};assert.equal(await pick('test'),'');
stage={action:'picked',docs:[{id:'abc'}]};assert.equal(await pick('test'),'abc');
stage={action:'error'};await assert.rejects(pick('test'),/失敗/);
const controller=new AbortController();controller.abort();await assert.rejects(pick('test',()=>{},controller.signal),/中止/);
granted=false;await assert.rejects(pick('test'),/再接続/);
const elements={},q=k=>elements[k]??={classList:{add(){},remove(){}},scrollIntoView(){}};
const btn=new Function('q','D',ui.slice(ui.indexOf(' const migrate=q('),ui.indexOf(' function paint()'))+';return migrate')(q,{connected:()=>false});
await btn.onclick();assert.equal(btn.disabled,false);assert.match(q('[data-result]').textContent,/未接続/);
