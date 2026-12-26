import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../start.js',import.meta.url),'utf8');
for(const part of ['filterOptions.append(kind,days,folderToggle,folderPicker,fallbackManage)','filterRow.append(fields);','searchRow.append(search);','summaryRow.append(status,sort)','library.append(header,folderBar,summaryRow,grid,more)',"button('フォルダ設定',()=>colorDialog(folder.value))",'h.manageFolders(list.value)','fallbackManage.hidden=!folderBar.hidden'])assert.ok(src.includes(part),part);
