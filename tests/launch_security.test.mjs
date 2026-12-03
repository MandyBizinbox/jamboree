import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=path.dirname(fileURLToPath(new URL('../server.mjs',import.meta.url)));
const dataDir=mkdtempSync(path.join(os.tmpdir(),'wsj-launch-'));
const port=39896;
const child=spawn(process.execPath,['server.mjs'],{
 cwd:root,
 env:{...process.env,NODE_ENV:'production',PORT:String(port),DATA_DIR:dataDir,
 APP_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),
 SESSION_SECRET:crypto.randomBytes(32).toString('hex'),
 CMT_ADMIN_EMAIL:'launch-test@example.test',CMT_ADMIN_PASSWORD:'LaunchTestSecurePassword2026',
 REGISTRATION_OPEN_AT:'2099-12-02T00:00:00+02:00',
 REGISTRATION_CLOSE_AT:'2099-12-10T00:00:00+02:00',
 TURNSTILE_SITE_KEY:'',TURNSTILE_SECRET_KEY:''},
 stdio:'ignore'
});
let cookie='';
async function call(route,payload){
 const r=await fetch('http://127.0.0.1:'+port+route,{method:payload===undefined?'GET':'POST',
 headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},
 body:payload===undefined?undefined:JSON.stringify(payload)});
 const c=r.headers.get('set-cookie');if(c?.startsWith('wsj_admin='))cookie=c.split(';')[0];
 return [r.status,await r.json()];
}
async function ready(){for(let n=0;n<60;n++){try{if((await call('/api/registration-status'))[0]===200)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Server did not start');}
try{
 await ready();
 await test('registration has no opening date while CMT remains protected',async()=>{
  const [st,window]=await call('/api/registration-status');assert.equal(st,200);assert.equal(window.open,true);assert.equal(window.opensAt,null);
  const [blocked]=await call('/api/drafts',{role:'Youth Participants'});assert.equal(blocked,403);
  const [unauthorized]=await call('/api/admin/roster');assert.equal(unauthorized,401);
  const [login]=await call('/api/admin/login',{email:'launch-test@example.test',password:'LaunchTestSecurePassword2026'});assert.equal(login,200);
  const [troops]=await call('/api/admin/troops',{troops:['Test Troop']});assert.equal(troops,200);
  const [imported,details]=await call('/api/admin/roster',{records:[{name:'Sample Scout',role:'Youth Participants',troop:'Test Troop'}]});
  assert.equal(imported,200);assert.equal(details.imported,1);
  const [list,records]=await call('/api/admin/roster');assert.equal(list,200);
  assert.equal(records.records[0].status,'Missing identifiers');
  assert.equal(records.records[0].matchMethod,'missing-identifiers');
  assert.equal(records.records[0].reference,null);
  assert.equal(records.records[0].maskedId,'Not supplied');
 });
}finally{child.kill();rmSync(dataDir,{recursive:true,force:true});}
