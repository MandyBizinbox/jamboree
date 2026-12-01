#!/usr/bin/env node
/**
 * Read-only production configuration check.
 * Run with environment already loaded by the service manager, or locally with
 * node --env-file=/path/to/private.env scripts/check_production_config.mjs
 * Do not copy or echo any secrets to obtain this report.
 */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const failures=[];
function check(label,ok){
 process.stdout.write((ok?'PASS':'FAIL')+' '+label+'\n');
 if(!ok)failures.push(label);
}
const env=process.env;
check('Production mode explicitly configured',env.NODE_ENV==='production');
check('Approved launch opening timestamp',env.REGISTRATION_OPEN_AT==='2026-12-02T00:00:00+02:00');
check('Approved 9 December 23:59 SAST closing boundary',env.REGISTRATION_CLOSE_AT==='2026-12-10T00:00:00+02:00');
check('Turnstile site key configured',Boolean(env.TURNSTILE_SITE_KEY&&env.TURNSTILE_SITE_KEY.length>=10));
check('Turnstile secret key configured',Boolean(env.TURNSTILE_SECRET_KEY&&env.TURNSTILE_SECRET_KEY.length>=10));
check('Turnstile verifies Scouts SA hostname',env.TURNSTILE_ALLOWED_HOSTNAME==='wsj26.scouts.org.za');
check('CMT privacy notice approval recorded',env.PRIVACY_NOTICE_APPROVED==='yes');
check('Poland GDPR agreement approval recorded',env.POLAND_GDPR_AGREEMENT_APPROVED==='yes');
check('Official Polish agreement URL provided',typeof env.POLAND_GDPR_AGREEMENT_URL==='string'&&/^https:\/\//.test(env.POLAND_GDPR_AGREEMENT_URL));
check('Real admin email set',typeof env.CMT_ADMIN_EMAIL==='string'&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env.CMT_ADMIN_EMAIL));
check('Strong admin secret configured',typeof env.CMT_ADMIN_PASSWORD==='string'&&env.CMT_ADMIN_PASSWORD.length>=14&&!/REPLACE|CHANGEME|PASSWORD123/i.test(env.CMT_ADMIN_PASSWORD));
check('Encryption key format valid',/^[a-fA-F0-9]{64}$/.test(env.APP_ENCRYPTION_KEY||''));
check('Session secret long enough',typeof env.SESSION_SECRET==='string'&&env.SESSION_SECRET.length>=32);
check('Data stored outside web application',Boolean(env.DATA_DIR&&path.isAbsolute(env.DATA_DIR)&&!env.DATA_DIR.startsWith(root+path.sep)));
check('Poland production export held pending independent verification',env.EXPORT_VERIFIED!=='yes');
const privacy=readFileSync(path.join(root,'public/privacy.html'),'utf8');
const hash=createHash('sha256').update(privacy).digest('hex');
check('Privacy notice content signed off for this exact revision',env.APPROVED_PRIVACY_NOTICE_SHA256===hash&&!privacy.includes('Draft version')&&!privacy.includes('Required information before publication'));
if(failures.length){
 console.error('BLOCKED: '+failures.length+' configuration/approval checks not passed. No secrets printed.');
 process.exitCode=1;
}else console.log('All configuration checks passed. Still run synthetic E2E, restore and John security review before launch.');
