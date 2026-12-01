import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=path.dirname(fileURLToPath(new URL('../server.mjs',import.meta.url)));
const dataDir=mkdtempSync(path.join(tmpdir(),'wsj-audit-api-'));
const port=39904;
const child=spawn(process.execPath,['server.mjs'],{
 cwd:root,
 env:{...process.env,NODE_ENV:'test',PORT:String(port),DATA_DIR:dataDir,
  APP_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),
  SESSION_SECRET:crypto.randomBytes(32).toString('hex'),
  CMT_ADMIN_EMAIL:'audit-test@example.invalid',
  CMT_ADMIN_PASSWORD:'AuditSyntheticPassword-2026!',
  REGISTRATION_OPEN_AT:'2020-01-01T00:00:00+02:00',
  REGISTRATION_CLOSE_AT:'2099-01-01T00:00:00+02:00',
  TURNSTILE_SITE_KEY:'',TURNSTILE_SECRET_KEY:''},
 stdio:'ignore'
});
async function request(route,payload){
 const response=await fetch('http://127.0.0.1:'+port+route,{
  method:payload===undefined?'GET':'POST',
  headers:{'Content-Type':'application/json'},
  body:payload===undefined?undefined:JSON.stringify(payload)});
 return {status:response.status,body:await response.json()};
}
async function ready(){
 for(let attempt=0;attempt<80;attempt++){
  try{if((await request('/api/schema')).status===200)return;}catch{}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw Error('Isolated test server did not start');
}
try{
 await ready();
 await test('security regression: youth troop/guardian and public payload checks',async()=>{
  const base={role:'Youth Participants',firstName:'Synthetic',surname:'Youth',
   dob:'2014-07-01',identificationNumber:'9001015009005',
   troop:'Cederberg',completedBy:'Parent / Legal Guardian',
   privacyAcknowledged:true,privacyVersion:'2026-12-v1'};
  assert.equal((await request('/api/drafts',{...base,completedBy:'Self'})).status,422);
  assert.equal((await request('/api/drafts',{...base,dob:'2027-02-30'})).status,422);
  assert.equal((await request('/api/drafts',{...base,privacyAcknowledged:false})).status,422);
  const created=await request('/api/drafts',base);
  assert.equal(created.status,201,JSON.stringify(created.body));
  assert.equal(created.body.values['form_only.troop_name'],'Cederberg');
  const auth={reference:created.body.reference,code:created.body.code};
  const altered=await request('/api/drafts/save',{...auth,values:{S:'9001015009006'},section:0});
  assert.equal(altered.status,422);
  const typed=await request('/api/drafts/save',{...auth,values:{Z:{nested:'invalid'}},section:0});
  assert.equal(typed.status,422);
  const foreign=await request('/api/drafts/save',{...auth,values:{'form_only.unknown':'no'},section:0});
  assert.equal(foreign.status,422);
  const unexpected=await request('/api/drafts/save',{...auth,values:{E:'CMT Patrol Assignment'},section:0});
  assert.equal(unexpected.status,422);
  const check=await request('/api/drafts/check',{...auth,values:{}});
  assert.equal(check.status,200);
  assert.ok(check.body.issues.some(issue=>/health|medical/i.test(issue)));
  assert.ok(check.body.issues.some(issue=>/Jamboree data sharing consent/i.test(issue)));
  const duplicate=await request('/api/drafts',base);
  assert.equal(duplicate.status,409);
 });
 await test('security regression: public query-string routes and admin boundary',async()=>{
  const landing=await fetch('http://127.0.0.1:'+port+'/register/?fbclid=synthetic');
  assert.equal(landing.status,200);
  assert.match(landing.headers.get('content-type')||'',/text\/html/);
  assert.equal((await request('/api/admin/list')).status,401);
  assert.equal((await request('/api/admin/roster')).status,401);
 });
}finally{
 child.kill();
 rmSync(dataDir,{recursive:true,force:true});
}
