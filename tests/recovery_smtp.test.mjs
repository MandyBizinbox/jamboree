import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sesSettingsFromEnv,validRecoveryEmail,recoveryMessage} from '../ses.mjs';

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
test('SES API configuration reads John's private environment variables only',()=>{
 const env={SES_AWS_REGION:'af-south-1',SES_AWS_ACCESS_KEY:'AKIA1234567890123456',SES_AWS_SECRET_ACCESS_KEY:'synthetic-iam-secret-123456789012345678901',MAIL_FROM_ADDRESS:'registration@example.org',MAIL_FROM_NAME:'Scouts South Africa - WSJ26'};
 const settings=sesSettingsFromEnv(env);
 assert.equal(settings.region,'af-south-1');
 assert.equal(settings.fromEmail,'registration@example.org');
 assert.equal(settings.fromName,'Scouts South Africa - WSJ26');
 assert.equal(sesSettingsFromEnv({...env,SES_AWS_REGION:'http://bad'}),null);
 assert.equal(sesSettingsFromEnv({...env,SES_AWS_ACCESS_KEY:'SES SMTP user'}),null);
 assert.equal(sesSettingsFromEnv({...env,SES_AWS_SECRET_ACCESS_KEY:'short'}),null);
 assert.equal(sesSettingsFromEnv({...env,MAIL_FROM_ADDRESS:'not-an-email'}),null);
 assert.equal(sesSettingsFromEnv({...env,MAIL_FROM_NAME:'bad\\r\\nHeader: injected'}),null);
 assert.equal(sesSettingsFromEnv({...env,SES_AWS_REGION:undefined,AWS_REGION:'eu-west-1'}).region,'eu-west-1');
 assert.equal(sesSettingsFromEnv({}),null);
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
test('CMT has no backend AWS credential input or privileged SES configuration API',()=>{
 assert.doesNotMatch(app,/SES Email Settings|sesManager|ses-access|ses-secret/);
 assert.doesNotMatch(server,/\/api\/admin\/ses/);
 assert.match(server,/sesSettingsFromEnv\(\)/);
});
