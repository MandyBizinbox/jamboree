import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateSesSettings,safeSesSettings,validRecoveryEmail,recoveryMessage} from '../ses.mjs';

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
test('Amazon SES settings validate Region and IAM credentials, and redact sensitive fields',()=>{
 const valid=validateSesSettings({region:'af-south-1',accessKeyId:'AKIA1234567890123456',secretAccessKey:'synthetic-iam-secret-123456789012345678901',fromEmail:'registration@example.org',fromName:'WSJ Contingent'});
 assert.equal(valid.region,'af-south-1');
 assert.throws(()=>validateSesSettings({...valid,region:'http://localhost'}));
 assert.throws(()=>validateSesSettings({...valid,accessKeyId:'SES SMTP user'}));
 assert.throws(()=>validateSesSettings({...valid,secretAccessKey:'short'}));
 assert.throws(()=>validateSesSettings({...valid,fromName:'bad\r\nFrom: hacker'}));
 const safe=safeSesSettings(valid);assert.equal(safe.configured,true);
 assert.equal(JSON.stringify(safe).includes(valid.accessKeyId),false);
 assert.equal(JSON.stringify(safe).includes(valid.secretAccessKey),false);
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
 assert.match(server,/sendSesEmail\(settings,address/);
});
test('CMT Amazon SES management requires owner and does not return keys',()=>{
 assert.match(server,/\/api\/admin\/ses/);
 assert.match(server,/adminRole\(req,\['owner'\]\)/);
 assert.match(server,/safeSesSettings\(settings\)/);
 assert.match(app,/Amazon SES & Recovery Email Settings/);
 assert.match(app,/Send SES Test Email/);
});
