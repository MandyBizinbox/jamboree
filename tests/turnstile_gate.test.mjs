import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=path.dirname(fileURLToPath(new URL('../server.mjs',import.meta.url)));
const dataDir=mkdtempSync(path.join(os.tmpdir(),'wsj-turnstile-'));
const port=39897;
const child=spawn(process.execPath,['server.mjs'],{
 cwd:root,
 env:{...process.env,NODE_ENV:'production',PORT:String(port),DATA_DIR:dataDir,
 APP_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),
 SESSION_SECRET:crypto.randomBytes(32).toString('hex'),
 CMT_ADMIN_EMAIL:'security-test@example.test',CMT_ADMIN_PASSWORD:'SecurityTestPassword2026!',
 REGISTRATION_OPEN_AT:'2020-01-01T00:00:00+02:00',
 REGISTRATION_CLOSE_AT:'2099-12-10T00:00:00+02:00',
 PRIVACY_NOTICE_APPROVED:'yes',POLAND_GDPR_AGREEMENT_APPROVED:'yes',POLAND_GDPR_AGREEMENT_URL:'https://example.test/agreement',TURNSTILE_SITE_KEY:'',TURNSTILE_SECRET_KEY:''},
 stdio:'ignore'
});
async function api(route,payload){
 const r=await fetch('http://127.0.0.1:'+port+route,{
 method:payload===undefined?'GET':'POST',
 headers:{'Content-Type':'application/json'},
 body:payload===undefined?undefined:JSON.stringify(payload)});
 return [r.status,await r.json()];
}
async function ready(){for(let n=0;n<60;n++){try{if((await api('/api/schema'))[0]===200)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Server did not start');}
try{
 await ready();
 await test('production registration cannot accept a draft while official privacy text is unapproved',async()=>{
  const [status,window]=await api('/api/registration-status');
  assert.equal(status,200);assert.equal(window.open,true);assert.equal(window.turnstileEnabled,false);
  const [code]=await api('/api/drafts',{role:'Adult Patrol Leaders',firstName:'Sample',surname:'Adult',
   dob:'1980-12-03',identificationNumber:'SYNTHSECURITY0001',completedBy:'Self'});
  assert.equal(code,503);
 });
}finally{child.kill();rmSync(dataDir,{recursive:true,force:true});}
