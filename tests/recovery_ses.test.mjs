import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sesSettingsFromEnv,validRecoveryEmail,recoveryMessage,resumeUrl} from '../ses.mjs';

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
test('SES API configuration reads private environment variables only',()=>{
 const env={SES_AWS_REGION:'af-south-1',SES_AWS_ACCESS_KEY:'AKIA1234567890123456',SES_AWS_SECRET_ACCESS_KEY:'synthetic-iam-secret-123456789012345678901',MAIL_FROM_ADDRESS:'registration@example.org',MAIL_FROM_NAME:'Scouts South Africa - WSJ26'};
 const settings=sesSettingsFromEnv(env);
 assert.equal(settings.region,'af-south-1');
 assert.equal(settings.fromEmail,'registration@example.org');
 assert.equal(settings.fromName,'Scouts South Africa - WSJ26');
 assert.equal(sesSettingsFromEnv({...env,SES_AWS_REGION:'http://bad'}),null);
 assert.equal(sesSettingsFromEnv({...env,SES_AWS_ACCESS_KEY:'SES SMTP user'}),null);
 assert.equal(sesSettingsFromEnv({...env,SES_AWS_SECRET_ACCESS_KEY:'short'}),null);
 assert.equal(sesSettingsFromEnv({...env,MAIL_FROM_ADDRESS:'not-an-email'}),null);
 assert.equal(sesSettingsFromEnv({...env,MAIL_FROM_NAME:'bad\r\nHeader: injected'}),null);
 assert.equal(sesSettingsFromEnv({...env,SES_AWS_REGION:undefined,AWS_REGION:'eu-west-1'}).region,'eu-west-1');
 assert.equal(sesSettingsFromEnv({}),null);
});
test('recovery email contains a private working resume link, not visible separate credentials',()=>{
 assert.equal(validRecoveryEmail('parent@example.org'),true);
 assert.equal(validRecoveryEmail('invalid\ncc@example.org'),false);
 const reference='WSJ-C7D9C40D3BA602',code='0Fn4hg4Sirghkc2nlUT5SmCLeZF-kPPFfFPHWmbLwWM';
 const link=resumeUrl(reference,code,'https://wsj26.scouts.org.za/register');
 assert.equal(link,'https://wsj26.scouts.org.za/register#resume='+reference+'.'+code);
 const content=recoveryMessage(reference,code,'2099-01-01T00:00:00.000Z','https://wsj26.scouts.org.za/register');
 assert.match(content,/Open your secure link to resume your registration:/);
 assert.ok(content.includes(link));
 assert.doesNotMatch(content,/Registration reference:|Private recovery code:|medical history|national identity number/i);
 assert.throws(()=>resumeUrl(reference,code,'http://example.org/register'));
 assert.throws(()=>resumeUrl(reference,code,'https://example.org/register?redirect=evil'));
});
test('new recovery screen emails private link without showing reference and code by default',()=>{
 const start=app.indexOf('function showRecovery(){'),end=app.indexOf('async function renderReview(){',start);
 const screen=app.slice(start,end);
 const initial=screen.slice(0,screen.indexOf("$('#email-recovery').onclick"));
 assert.match(initial,/Email your registration link/);
 assert.match(initial,/Email My Resume Link/);
 assert.doesNotMatch(initial,/\\$\\{esc\\(reference\\)\\}|\\$\\{esc\\(resumeCode\\)\\}/);
 assert.match(screen,/recovery-fallback/);
 assert.match(app,/const emailedResume=/);
 assert.match(app,/history\\.replaceState/);
 assert.match(app,/exec\\(emailedResume\\)/);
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
