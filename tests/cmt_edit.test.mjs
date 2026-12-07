import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const server=readFileSync(new URL('../server.mjs',import.meta.url),'utf8');
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
test('CMT field editing requires owner role, revision check, identity protection and encrypted history',()=>{
 const route=server.slice(server.indexOf("req.url==='/api/admin/edit-fields'"),server.indexOf("req.url==='/api/admin/record-consent'"));
 assert.match(route,/adminRole\(req,\['owner'\]\)/);
 assert.match(route,/dat.revision!==cmtRevision/);
 assert.match(route,/ensureIdentity/);assert.match(route,/snapshotAmendment/);
 assert.match(route,/submitted_at=NULL/);assert.match(route,/cmt_fields_edited/);
 assert.match(app,/id="cmt-edit-registration"/);
});
test('CMT documented consent is separate from ordinary field edits and requires affirmative evidence',()=>{
 const route=server.slice(server.indexOf("req.url==='/api/admin/record-consent'"),server.indexOf("req.url==='/api/admin/record'"));
 assert.match(route,/adminRole\(req,\['owner'\]\)/);
 assert.match(route,/dat.confirm!==true/);assert.match(route,/dat.evidence.trim/);
 assert.match(route,/validateAll\(v\)/);assert.match(route,/INSERT INTO consent_records/);
 assert.match(server,/cmtConsentKeys=new Set/);
 assert.match(app,/Record Consent & Submit for Review/);
});
