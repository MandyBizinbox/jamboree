import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const server=readFileSync(new URL('../server.mjs',import.meta.url),'utf8');
test('participant details expose youth troop correction and retain protected identity and role',()=>{
 assert.match(app,/id="edit-troop" data-col="form_only.troop_name"/);
 assert.match(app,/schema\.troops/);
 const immutable=server.match(/const immutableFromPublic=new Set\(([^\n]+)\)/)[1];
 assert.ok(!immutable.includes("'form_only.troop_name'"));
 assert.ok(immutable.includes("'A'"));
 assert.ok(immutable.includes("'form_only.jamboree_number'"));
 assert.match(server,/normalizedId\(v.S\)!==normalizedId\(original.S\)/);
 for(const [start,end] of [['/api/drafts/save','/api/drafts/check'],['/api/drafts/submit','/api/admin/login'],['/api/admin/edit-fields','/api/admin/record-consent'],['/api/admin/record-consent','/api/admin/record']]){
  const from=server.indexOf("req.url==='"+start+"'"),to=server.indexOf("req.url==='"+end+"'",from+1);
  assert.ok(from>=0&&to>from,'Route boundaries: '+start);
  const route=server.slice(from,to);
  assert.match(route,/!activeTroops\(\).includes\(v\['form_only.troop_name'\]\)/,'Troop validation: '+start);
 }
 assert.match(server,/troop_changed/);
});
