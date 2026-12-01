import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const dir=mkdtempSync(path.join(tmpdir(),'wsj-privacy-gate-'));
const root=path.dirname(fileURLToPath(new URL('../server.mjs',import.meta.url)));
const port=39905;
const child=spawn(process.execPath,['server.mjs'],{
 cwd:root,stdio:'ignore',
 env:{...process.env,NODE_ENV:'production',PORT:String(port),DATA_DIR:dir,
 APP_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),
 SESSION_SECRET:crypto.randomBytes(32).toString('hex'),
 CMT_ADMIN_EMAIL:'privacy-audit@example.test',
 CMT_ADMIN_PASSWORD:'SyntheticLongUniquePassword#2026',
 REGISTRATION_OPEN_AT:'2020-01-01T00:00:00+02:00',
 REGISTRATION_CLOSE_AT:'2099-12-10T00:00:00+02:00',
 PRIVACY_NOTICE_APPROVED:'yes',POLAND_GDPR_AGREEMENT_APPROVED:'yes',
 POLAND_GDPR_AGREEMENT_URL:'https://example.test/agreement',
 APPROVED_PRIVACY_NOTICE_SHA256:'0'.repeat(64),
 TURNSTILE_SITE_KEY:'',TURNSTILE_SECRET_KEY:''
 }
});
async function ready(){
 for(let n=0;n<80;n++){
  try{const r=await fetch('http://127.0.0.1:'+port+'/api/schema');if(r.ok)return;}catch{}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw Error('test server could not start');
}
try{
 await ready();
 await test('published privacy notice is available, while real creation still needs Turnstile',async()=>{
  const schema=await (await fetch('http://127.0.0.1:'+port+'/api/schema')).json();
  assert.equal(schema.registrationPrivacyReady,true);
  const response=await fetch('http://127.0.0.1:'+port+'/api/drafts',{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({role:'Adult Patrol Leaders',firstName:'Example',
    surname:'Adult',dob:'1980-01-01',identificationNumber:'EXAMPLEID12345',
    completedBy:'Self',privacyAcknowledged:true,
    privacyVersion:'2026-12-v1'})
  });
  assert.equal(response.status,403);
  const policy=await fetch('http://127.0.0.1:'+port+'/privacy');
  assert.equal(policy.status,200);
  assert.match(await policy.text(),/Registration privacy notice/i);
 });
}finally{child.kill();rmSync(dir,{recursive:true,force:true});}
