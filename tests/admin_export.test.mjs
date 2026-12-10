import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtempSync,rmSync} from 'node:fs';import os from 'node:os';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(new URL('../server.mjs',import.meta.url)));
const dir=mkdtempSync(path.join(os.tmpdir(),'wsj-admin-'));const port=39891;
const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,NODE_ENV:'test',PORT:String(port),APP_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),SESSION_SECRET:crypto.randomBytes(32).toString('hex'),CMT_ADMIN_EMAIL:'owner@example.test',CMT_ADMIN_PASSWORD:'SecureAdminPassword123!',DATA_DIR:dir},stdio:['ignore','ignore','inherit']});
let cookie='';
async function call(url,dat){const res=await fetch(`http://127.0.0.1:${port}${url}`,{method:dat===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:dat===undefined?undefined:JSON.stringify(dat)});const set=res.headers.get('set-cookie');if(set?.startsWith('wsj_admin='))cookie=set.split(';')[0];return [res.status,res.headers.get('content-type')?.includes('json')?await res.json():Buffer.from(await res.arrayBuffer())];}
async function ready(){for(let n=0;n<80;n++){try{const [status]=await call('/api/schema');if(status===200)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('server failed');}
try{await ready();await test('named CMT login, protected export, configuration and preserved workbook',async()=>{
 let [n]=await call('/api/admin/list');assert.equal(n,401);
 let [l,login]=await call('/api/admin/login',{email:'owner@example.test',password:'SecureAdminPassword123!'});assert.equal(l,200);assert.equal(login.role,'owner');
 let [sesSettingsCode]=await call('/api/admin/ses');assert.equal(sesSettingsCode,404);
  let [p]=await call('/api/admin/troops',{troops:['Example Troop']});assert.equal(p,200);
 let [rosterUpload,recorded]=await call('/api/admin/roster',{records:[{name:'Synthetic Participant',identificationNumber:'9001015009004',role:'Youth Participants',troop:'Example Troop'}]});assert.equal(rosterUpload,200);assert.equal(recorded.imported,1);
 let [rosterBefore,before]=await call('/api/admin/roster');assert.equal(rosterBefore,200);assert.equal(before.records[0].status,'Outstanding');
 let [newstatus,created]=await call('/api/drafts',{role:'Youth Participants',dob:'2014-12-03',firstName:'Synthetic',surname:'Participant',troop:'Example Troop',identificationNumber:'9001015009004',completedBy:'Parent / Legal Guardian',privacyAcknowledged:true,privacyVersion:'2026-12-v1'});assert.equal(newstatus,201);
 let [rosterAfter,after]=await call('/api/admin/roster');assert.equal(rosterAfter,200);assert.equal(after.records[0].status,'Draft');
 let [check,c]=await call('/api/drafts/check',{reference:created.reference,code:created.code,values:{}});assert.equal(check,200);assert.ok(c.issues.length>10);
 let [up]=await call('/api/admin/update',{reference:created.reference,values:{E:'Example Troop',CY:'Poland',DD:'Lech Walesa Airport',DE:'2027-07-30'}});assert.equal(up,200);
 let [record,details]=await call('/api/admin/record',{reference:created.reference});assert.equal(record,200);assert.equal(details.values.CY,'Poland');
 let [numSaved]=await call('/api/admin/update',{reference:created.reference,values:{'form_only.jamboree_number':'TEST-WSJ-220'}});assert.equal(numSaved,200);
 let [lookupStatus,lookup]=await call('/api/admin/roster',{records:[{name:'Synthetic With Jamboree Number',jamboreeNumber:'TEST-WSJ-220',role:'Youth Participants',troop:'Example Troop'}]});assert.equal(lookupStatus,200);assert.equal(lookup.imported,1);
 let [matchesStatus,matches]=await call('/api/admin/roster');assert.equal(matchesStatus,200);assert.ok(matches.records.some(r=>r.jamboreeNumber==='TEST-WSJ-220'&&r.reference===created.reference));
 // Verify every reconciliation outcome against real indexed draft records.
 let [secondStatus,second]=await call('/api/drafts',{role:'Youth Participants',dob:'2014-12-03',firstName:'Second',surname:'Synthetic',troop:'Example Troop',identificationNumber:'9001015009005',completedBy:'Parent / Legal Guardian',privacyAcknowledged:true,privacyVersion:'2026-12-v1',jamboreeNumber:'TEST-WSJ-221'});assert.equal(secondStatus,201);
 let [extraImport]=await call('/api/admin/roster',{records:[
 {name:'Both identifiers',identificationNumber:'9001015009004',jamboreeNumber:'TEST-WSJ-220'},
 {name:'Conflict example',identificationNumber:'9001015009005',jamboreeNumber:'TEST-WSJ-220'},
 {name:'Number only',jamboreeNumber:'TEST-WSJ-221'},
 {name:'Unmatched example',jamboreeNumber:'TEST-WSJ-999'},
 {name:'Missing identifiers example'}
 ]});assert.equal(extraImport,200);
 let [reconStatus,recon]=await call('/api/admin/roster');assert.equal(reconStatus,200);
 const byName=name=>recon.records.find(r=>r.name===name);
 assert.equal(byName('Both identifiers').matchMethod,'both');
 assert.equal(byName('Both identifiers').reference,created.reference);
 assert.equal(byName('Conflict example').status,'Conflict');
 assert.equal(byName('Conflict example').reference,null);
 assert.equal(byName('Number only').matchMethod,'jamboree-number');
 assert.equal(byName('Number only').reference,second.reference);
 assert.equal(byName('Unmatched example').status,'Outstanding');
 assert.equal(byName('Missing identifiers example').status,'Missing identifiers');
 const replacement=[{name:'Final participant',identificationNumber:'9001015009004',jamboreeNumber:'TEST-WSJ-220'},{name:'Outstanding final participant',jamboreeNumber:'TEST-WSJ-999'}];
 const [duplicateCode]=await call('/api/admin/roster',{mode:'replace',preview:true,records:[...replacement,{name:'Duplicate number',identificationNumber:'9001015009005',jamboreeNumber:'TEST-WSJ-220'}]});assert.equal(duplicateCode,422);
 const conflictRecords=[{name:'Conflict',identificationNumber:'9001015009005',jamboreeNumber:'TEST-WSJ-220'}];
 const [conflictCode,conflictPreview]=await call('/api/admin/roster',{mode:'replace',preview:true,records:conflictRecords});assert.equal(conflictCode,200);assert.equal(conflictPreview.summary.conflict,1);
 const [blockedConflict]=await call('/api/admin/roster',{mode:'replace',records:conflictRecords,token:conflictPreview.token,confirmation:'REPLACE ROSTER'});assert.equal(blockedConflict,422);
 const [previewCode,preview]=await call('/api/admin/roster',{mode:'replace',preview:true,records:replacement});assert.equal(previewCode,200);assert.equal(preview.summary.both,1);assert.equal(preview.summary.outstanding,1);assert.ok(preview.outside.some(r=>r.reference===second.reference));
 const [,beforeReplace]=await call('/api/admin/roster');assert.equal(beforeReplace.records.length,recon.records.length);
 const [unconfirmed]=await call('/api/admin/roster',{mode:'replace',records:replacement});assert.equal(unconfirmed,409);
 const [replaced]=await call('/api/admin/roster',{mode:'replace',records:replacement,token:preview.token,confirmation:'REPLACE ROSTER'});assert.equal(replaced,200);
 const [,afterReplace]=await call('/api/admin/roster');assert.equal(afterReplace.records.length,2);assert.ok(afterReplace.records.some(r=>r.reference===created.reference));
 const [preservedCode]=await call('/api/admin/record',{reference:second.reference});assert.equal(preservedCode,200);
 let [travelSave]=await call('/api/admin/travel',{values:{CY:'Germany',DE:'2027-07-30',DF:'12:00'}});assert.equal(travelSave,200);
 let [travelGet,travelConfig]=await call('/api/admin/travel');assert.equal(travelGet,200);assert.equal(travelConfig.values.CY,'Germany');
 let [invalidTravel]=await call('/api/admin/travel',{values:{DF:'99:00'}});assert.equal(invalidTravel,422);
 let [individual,individualData]=await call('/api/admin/record',{reference:created.reference});assert.equal(individual,200);assert.equal(individualData.values.CY,'Poland');assert.equal(individualData.travelDefaults.CY,'Germany');
 const batch=[created.reference,second.reference];
 let [patrolAssigned]=await call('/api/admin/allocations',{mode:'patrol',references:batch,values:{E:'P-TEST-7'},confirm:true});assert.equal(patrolAssigned,200);
 let [flightAssigned]=await call('/api/admin/allocations',{mode:'arrival',references:[created.reference],values:{DH:'TEST123',DG:'Flight',DE:'2027-07-30',DF:'13:00'},confirm:true});assert.equal(flightAssigned,200);
 let [departAssigned]=await call('/api/admin/allocations',{mode:'departure',references:[second.reference],values:{DN:'TEST456',DM:'Flight'},confirm:true});assert.equal(departAssigned,200);
 let [crossRejected]=await call('/api/admin/allocations',{mode:'arrival',references:batch,values:{E:'WRONG'},confirm:true});assert.equal(crossRejected,422);
 let [invalidBatch]=await call('/api/admin/allocations',{mode:'arrival',references:[created.reference,'WSJ-NOTFOUND123'],values:{DH:'WRONG'},confirm:true});assert.equal(invalidBatch,409);
 const [,firstAllocation]=await call('/api/admin/record',{reference:created.reference});
 const [,secondAllocation]=await call('/api/admin/record',{reference:second.reference});
 assert.equal(firstAllocation.values.E,'P-TEST-7');assert.equal(secondAllocation.values.E,'P-TEST-7');
 assert.equal(firstAllocation.values.DH,'TEST123');assert.ok(!secondAllocation.values.DH);assert.equal(secondAllocation.values.DN,'TEST456');assert.ok(!firstAllocation.values.DN);
 assert.equal(firstAllocation.status,'Draft');assert.equal(secondAllocation.status,'Draft');
 // Legacy pending cleanup: typed placeholder only, with no checkbox selected.
 const [legacySave]=await call('/api/drafts/save',{reference:created.reference,code:created.code,values:{BY:' pending ',BZ:'1900-01-01',CA:'1900-01-01'},advance:false,section:0});assert.equal(legacySave,200);
 const [actualSave]=await call('/api/drafts/save',{reference:second.reference,code:second.code,values:{BY:'A12345678'},advance:false,section:0});assert.equal(actualSave,200);
 const [scanCode,scan]=await call('/api/admin/passports/cleanup-pending',{mode:'preview'});assert.equal(scanCode,200);assert.equal(scan.count,1);assert.equal(scan.records[0].reference,created.reference);
 assert.equal((await call('/api/admin/passports/cleanup-pending',{mode:'apply',confirm:true,token:'stale'}))[0],409);
 const [cleanupCode,cleanup]=await call('/api/admin/passports/cleanup-pending',{mode:'apply',confirm:true,token:scan.token});assert.equal(cleanupCode,200);assert.equal(cleanup.updated,1);
 const [,cleaned]=await call('/api/admin/record',{reference:created.reference});assert.equal(cleaned.values['form_only.passport_pending'],true);assert.equal(cleaned.values.BY,'PENDING');assert.equal(cleaned.status,'Draft');assert.equal(cleaned.values.E,'P-TEST-7');
 const [,untouched]=await call('/api/admin/record',{reference:second.reference});assert.equal(untouched.values.BY,'A12345678');assert.ok(!untouched.values['form_only.passport_pending']);
 const [,repeatScan]=await call('/api/admin/passports/cleanup-pending',{mode:'preview'});assert.equal(repeatScan.count,0);
 let [draftApproval,draftResult]=await call('/api/admin/registrations/approve',{references:[created.reference,second.reference],confirm:true});assert.equal(draftApproval,200);assert.equal(draftResult.approved.length,0);assert.equal(draftResult.skipped.length,2);
 let [mapStatus,map]=await call('/api/admin/export/mapping');assert.equal(mapStatus,200);assert.equal(map.fields.length,197);
 let [f,ff]=await call('/api/admin/form-fields',{column:'S',label:'Identification Number'});assert.equal(f,200);assert.equal(ff.saved,true);
 let [sch,sc]=await call('/api/schema');assert.equal(sch,200);assert.equal(sc.sections.find(x=>x.section.startsWith('02.')).questions.find(x=>x.column==='S').label,'Identification Number');
 let [blocked]=await call('/api/admin/export/preview',{});assert.equal(blocked,422);
 let [users,u]=await call('/api/admin/users',{email:'reviewer@example.test',password:'ReviewPersonPass123!',role:'reviewer'});assert.equal(users,201);
 let [lg]=await call('/api/admin/logout',{});assert.equal(lg,200);
 let [forbidden]=await call('/api/admin/record',{reference:created.reference});assert.equal(forbidden,401);
 });}finally{child.kill();rmSync(dir,{recursive:true,force:true});}
