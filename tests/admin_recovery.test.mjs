import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
const dir=mkdtempSync(path.join(tmpdir(),'wsj-admin-recovery-'));
const port=39919;
const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,NODE_ENV:'test',PORT:String(port),DATA_DIR:dir,APP_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),SESSION_SECRET:crypto.randomBytes(32).toString('hex'),CMT_ADMIN_EMAIL:'recovery@example.test',CMT_ADMIN_PASSWORD:'RecoveryTestPassword123!',TURNSTILE_SITE_KEY:'',TURNSTILE_SECRET_KEY:'',REGISTRATION_CLOSE_AT:'2099-01-01T00:00:00+02:00',PUBLIC_REGISTRATION_URL:'https://wsj26.scouts.org.za/register',SES_AWS_ACCESS_KEY:''},stdio:'ignore'});
let cookie='';
async function request(route,data,auth=cookie){
 const res=await fetch('http://127.0.0.1:'+port+route,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(auth?{Cookie:auth}:{})},body:data===undefined?undefined:JSON.stringify(data)});
 return {status:res.status,body:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]};
}
try{
 for(let i=0;i<80;i++){try{if((await request('/api/schema')).status===200)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 await test('owner recovery rotates credentials for draft and submitted registrations; rejects other users',async()=>{
  const created=await request('/api/drafts',{role:'International Service Team',firstName:'Synthetic',surname:'Recovery',dob:'1988-04-12',identificationNumber:'9001015009007',completedBy:'Self',privacyAcknowledged:true,privacyVersion:'2026-12-v1'});
  assert.equal(created.status,201,JSON.stringify(created.body));
  const {reference,code}=created.body;
  const payload={reference,mode:'link',confirm:true};
  assert.equal((await request('/api/admin/recovery',payload)).status,401);
  const login=await request('/api/admin/login',{email:'recovery@example.test',password:'RecoveryTestPassword123!'});
  assert.equal(login.status,200);cookie=login.cookie;
  assert.equal((await request('/api/admin/recovery',{...payload,confirm:false})).status,422);
  assert.equal((await request('/api/admin/recovery',{...payload,mode:'email'})).status,422);
  const before=await request('/api/drafts/resume',{reference,code});
  assert.equal(before.status,200);
  const issued=await request('/api/admin/recovery',payload);
  assert.equal(issued.status,200,JSON.stringify(issued.body));
  const link=new URL(issued.body.link);
  assert.equal(link.origin,'https://wsj26.scouts.org.za');
  const next=new URLSearchParams(link.hash.slice(1)).get('resume').split('.')[1];
  assert.notEqual(next,code);
  assert.equal((await request('/api/drafts/resume',{reference,code})).status,401);
  const resumed=await request('/api/drafts/resume',{reference,code:next});
  assert.equal(resumed.status,200);assert.equal(resumed.body.status,'Draft');assert.deepEqual(resumed.body.values,before.body.values);
  const db=new DatabaseSync(path.join(dir,'wsj.sqlite'));
  try{
   const audit=db.prepare("SELECT * FROM audit WHERE action='admin_recovery_rotated'").get();
   assert.equal(audit.actor_email,'recovery@example.test');assert.ok(!JSON.stringify(audit).includes(next));
   db.prepare("UPDATE registrations SET status='Submitted' WHERE reference=?").run(reference);
   const submittedLink=await request('/api/admin/recovery',payload);assert.equal(submittedLink.status,200);assert.equal(db.prepare('SELECT status FROM registrations WHERE reference=?').get(reference).status,'Submitted');const submittedCode=new URLSearchParams(new URL(submittedLink.body.link).hash.slice(1)).get('resume').split('.')[1];assert.equal((await request('/api/drafts/resume',{reference,code:next})).status,401);const reopened=await request('/api/drafts/resume',{reference,code:submittedCode});assert.equal(reopened.status,200);assert.equal(reopened.body.status,'Needs correction');assert.equal(db.prepare('SELECT COUNT(*) AS n FROM registration_amendments').get().n,1);
  }finally{db.close();}
 });
}finally{child.kill();rmSync(dir,{recursive:true,force:true});}
