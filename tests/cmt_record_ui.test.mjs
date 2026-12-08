import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
test('CMT record layout separates details, workflow, recovery and travel',()=>{
 for(const key of ['details','workflow','recovery','allocations'])assert.ok(app.includes('data-record-panel="'+key+'"'));
 assert.match(app,/data-record-tab/);assert.match(app,/completion-relevant/);
 assert.match(app,/id="cmt-edit-registration"/);assert.match(app,/id="cmt-record-consent"/);
});
test('CMT editor keeps fields mounted across section navigation and preserves explicit save',()=>{
 assert.match(app,/data-edit-panel/);assert.match(app,/data-edit-tab/);
 assert.match(app,/getPatch/);assert.match(app,/Discard unsaved changes/);
 assert.match(app,/\/api\/admin\/edit-fields/);assert.match(app,/revision:r.revision/);
});
