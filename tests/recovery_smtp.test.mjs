import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateSmtpSettings,validRecoveryEmail,recoveryMessage} from '../smtp.mjs';

const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const server=readFileSync(new URL('../server.mjs',import.meta.url),'utf8');

test('role label shows Troop Scouter while preserving legacy Poland export value',()=>{
 assert.match(app,/Troop Scouter \/ Assistant Troop Scouters/);
 assert.match(app,/role==='Adult Patrol Leaders'/);
 assert.match(app,/roleOptions\(schema\.roles\)/);
});
test('registration entry fields clearly identify the participant',()=>{
 for(const label of ['Participant First Name','Participant Surname','Participant South African ID Number','Participant Date of Birth'])
  assert.ok(app.includes(label),label);
});
test('SMTP configuration validates TLS-enabled public host and sender',()=>{
 const good=validateSmtpSettings({host:'smtp.example.org',port:587,username:'registrations',password:'example-password',fromEmail:'registration@example.org',fromName:'WSJ Contingent'});
 assert.equal(good.port,587);
 assert.throws(()=>validateSmtpSettings({...good,host:'localhost'}));
 assert.throws(()=>validateSmtpSettings({...good,host:'127.0.0.1'}));
 assert.throws(()=>validateSmtpSettings({...good,port:25}));
 assert.throws(()=>validateSmtpSettings({...good,fromName:'bad\r\nFrom: hacker'}));
});
test('recovery email is strictly validated and contains only reference and private recovery code',()=>{
 assert.equal(validRecoveryEmail('parent@example.org'),true);
 assert.equal(validRecoveryEmail('invalid\ncc@example.org'),false);
 const content=recoveryMessage('WSJ-TESTREF','example-code','2099-01-01T00:00:00.000Z');
 assert.match(content,/WSJ-TESTREF/);
 assert.match(content,/example-code/);
 assert.doesNotMatch(content,/medical history|national identity number/i);
});
test('recovery code email route requires draft credentials, address confirmation and rate limiting',()=>{
 assert.match(server,/\/api\/drafts\/recovery-email/);
 assert.match(server,/authorized\(row,credential\(req,data\)\)/);
 assert.match(server,/address!==String\(data\.confirmEmail/);
 assert.match(server,/actionLimited\(req,'recovery_email'/);
 assert.match(server,/seal\(\{email:address\}\)/);
});
test('CMT SMTP management never returns the saved password or exposes settings to non-owners',()=>{
 assert.match(server,/\/api\/admin\/smtp/);
 assert.match(server,/adminRole\(req,\['owner'\]\)/);
 assert.match(server,/passwordConfigured:!!settings\.password/);
 assert.match(app,/SMTP & Recovery Email Settings/);
 assert.match(app,/Send SMTP Test/);
});
