import {migrateTravelGroups,saveTravelGroup,assignTravelGroup,travelGroups,participantGroups} from './v2/travel-groups.mjs';
import {migrateFlights,saveFlight,flightCatalogue,assignFlights,itinerary,polandFlightFields} from './v2/flights.mjs';
import {migrateFinance,postFinanceEntries,reverseFinanceEntry,financeStatement,submitPaymentClaim,reviewPaymentClaim,entryKinds} from './v2/finance.mjs';
import {migrateDocuments,setDocumentRequirement,uploadDocument,documentChecklist,reviewDocument,decryptDocument,documentTypes,maxDocumentBytes} from './v2/documents.mjs';
import {migrateParticipantAccess,issueInvitation,activateInvitation,loginParticipant,participantSession,logoutParticipant,revokeAccount,editableProfileFields,requestProfileChange} from './v2/participant-access.mjs';
import {automaticPatch,verifyMappings} from './v2/automatic-population.mjs';
import {reviewRow,selectedPatch,safeBulkCandidate} from './v2/review.mjs';
import {migrateParticipantLedger,listParticipantLedger,setParticipantStatus,stageImport,bulkParticipantStatus,eligiblePolandRows} from './v2/participant-ledger.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {sesSettingsFromEnv,validRecoveryEmail,sendSesEmail,recoveryMessage,resumeUrl} from './ses.mjs';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {polishDateTimeFromSouthAfrica} from './timezone.mjs';
import {columns,fieldMap,publicSchema,normalize,validatePublicSection,validateAll,assertSchema,validEmail,validCalendarDate,validIdentificationNumber,recordCompletion,options} from './rules.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
assertSchema();
verifyMappings(fieldMap);
const PORT=Number(process.env.PORT||3000);const HOST=process.env.HOST||'127.0.0.1';
const isProd=process.env.NODE_ENV!=='test';
const DATA_DIR=process.env.DATA_DIR||path.join(root,'data');fs.mkdirSync(DATA_DIR,{recursive:true,mode:0o700});
const db=new DatabaseSync(path.join(DATA_DIR,'wsj.sqlite'));
const roles=fieldMap.A.options.map(o=>o.label);
function patrols(){return JSON.parse(fs.readFileSync(path.join(root,'config','patrols.json'),'utf8'));}
function savePatrols(p){fs.writeFileSync(path.join(DATA_DIR,'patrols.json'),JSON.stringify(p,null,2));}
function activePatrols(){const f=path.join(DATA_DIR,'patrols.json');return fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):patrols();}
function activeTroops(){try{const stored=db.prepare("SELECT setting_value FROM portal_settings WHERE setting_key='troop_names'").get()?.setting_value;return stored?JSON.parse(stored):JSON.parse(fs.readFileSync(path.join(root,'config','troops.json'),'utf8'));}catch{return [];}}
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS registrations(id INTEGER PRIMARY KEY,reference TEXT UNIQUE NOT NULL, resume_hash TEXT NOT NULL, resume_expires TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Draft', encrypted_data TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, submitted_at TEXT);CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, registration_id INTEGER, action TEXT NOT NULL, timestamp TEXT NOT NULL, note TEXT);CREATE TABLE IF NOT EXISTS export_runs(id INTEGER PRIMARY KEY,created_at TEXT NOT NULL,record_count INTEGER NOT NULL,mode TEXT NOT NULL,note TEXT NOT NULL);CREATE TABLE IF NOT EXISTS cmt_users(id INTEGER PRIMARY KEY,email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,role TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL);CREATE TABLE IF NOT EXISTS cmt_sessions(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,token_hash TEXT UNIQUE NOT NULL,expires_at TEXT NOT NULL);CREATE TABLE IF NOT EXISTS field_overrides(column_id TEXT PRIMARY KEY, label TEXT NOT NULL); CREATE TABLE IF NOT EXISTS participant_identity(identity_hash TEXT PRIMARY KEY, registration_id INTEGER NOT NULL UNIQUE); CREATE TABLE IF NOT EXISTS expected_participants(identity_hash TEXT PRIMARY KEY, encrypted_entry TEXT NOT NULL, imported_at TEXT NOT NULL); CREATE TABLE IF NOT EXISTS portal_settings(setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS consent_records(id INTEGER PRIMARY KEY,registration_id INTEGER NOT NULL,created_at TEXT NOT NULL,encrypted_details TEXT NOT NULL); CREATE TABLE IF NOT EXISTS registration_numbers(number_hash TEXT PRIMARY KEY,registration_id INTEGER UNIQUE NOT NULL); CREATE TABLE IF NOT EXISTS deletion_audit(id INTEGER PRIMARY KEY,deleted_at TEXT NOT NULL,actor TEXT NOT NULL,record_count INTEGER NOT NULL,reason TEXT NOT NULL); CREATE TABLE IF NOT EXISTS export_batches(id INTEGER PRIMARY KEY,created_at TEXT NOT NULL,created_by TEXT NOT NULL,record_snapshot TEXT NOT NULL,sha256 TEXT NOT NULL,confirmed_at TEXT,confirmed_by TEXT); CREATE TABLE IF NOT EXISTS recovery_email(registration_id INTEGER PRIMARY KEY,encrypted_address TEXT NOT NULL,created_at TEXT NOT NULL,emailed_at TEXT); `);
db.exec('CREATE TABLE IF NOT EXISTS registration_amendments(id INTEGER PRIMARY KEY, registration_id INTEGER NOT NULL, created_at TEXT NOT NULL, previous_status TEXT NOT NULL, encrypted_previous TEXT NOT NULL)');
if(!db.prepare('PRAGMA table_info(audit)').all().some(column=>column.name==='actor_email'))db.exec('ALTER TABLE audit ADD COLUMN actor_email TEXT');
const secret=process.env.APP_ENCRYPTION_KEY||'';if(!/^[0-9a-fA-F]{64}$/.test(secret))throw Error('APP_ENCRYPTION_KEY must be 64 hexadecimal characters (32 bytes)');
const key=Buffer.from(secret,'hex');
const IDENTITY_KEY=crypto.createHmac('sha256',key).update('wsj-participant-identity-v1').digest();
const normalizedId=value=>String(value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const identityHash=value=>crypto.createHmac('sha256',IDENTITY_KEY).update(normalizedId(value)).digest('hex');
const normalizeJamboreeNumber=value=>String(value||'').trim().toUpperCase().replace(/\s+/g,'');
const validJamboreeNumber=value=>!value||/^[A-Z0-9][A-Z0-9\/-]{0,39}$/.test(normalizeJamboreeNumber(value));
const jamboreeHash=value=>crypto.createHmac('sha256',IDENTITY_KEY).update('jamboree:'+normalizeJamboreeNumber(value)).digest('hex');
function ensureJamboreeNumber(registrationId,number){
 const n=normalizeJamboreeNumber(number);
 if(!n)return true;
 const digest=jamboreeHash(n);
 const existing=db.prepare('SELECT registration_id FROM registration_numbers WHERE number_hash=?').get(digest);
 if(existing&&existing.registration_id!==registrationId)return false;
 db.prepare('INSERT OR IGNORE INTO registration_numbers(number_hash,registration_id) VALUES (?,?)').run(digest,registrationId);
 return true;
}

const openAt=null; // No opening-date restriction. The configured closing date still applies.
const closeAt=process.env.REGISTRATION_CLOSE_AT||(isProd?'2026-12-10T00:00:00+02:00':'');
for(const dt of [closeAt])if(dt&&!Number.isFinite(Date.parse(dt)))throw Error('Invalid registration deadline. Include a +02:00 SAST offset.');
function registrationOpen(){return !closeAt||Date.now()<Date.parse(closeAt);}
const privacyNoticePath=path.join(root,'public','privacy.html');
const privacyNoticeHtml=fs.readFileSync(privacyNoticePath,'utf8');
const privacyReady=privacyNoticeHtml.includes('Registration privacy notice')&&
 privacyNoticeHtml.includes('WOSM')&&
 !privacyNoticeHtml.includes('Draft version')&&
 !privacyNoticeHtml.includes('Required information before publication');
const turnstileSiteKey=process.env.TURNSTILE_SITE_KEY||'';
const turnstileSecret=process.env.TURNSTILE_SECRET_KEY||'';
if(Boolean(turnstileSiteKey)!==Boolean(turnstileSecret))throw Error('Set both Turnstile keys or neither');
const expectedTurnstileHostname=process.env.TURNSTILE_ALLOWED_HOSTNAME||'';
function clientIp(req){
 const peer=req.socket.remoteAddress||'unknown';
 const fromProxy=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer);
 const forwarded=String(req.headers['x-real-ip']||'');
 return fromProxy&&/^[0-9a-fA-F:.]{3,45}$/.test(forwarded)?forwarded:peer;
}
async function verifyTurnstile(req,data){
 if(!turnstileSecret)return !isProd;
 if(isProd&&!expectedTurnstileHostname)return false;
 const token=String(data?.turnstileToken||'');if(!token||token.length>2048)return false;
 try{
  const params=new URLSearchParams({secret:turnstileSecret,response:token,remoteip:clientIp(req)});
  const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:params,signal:AbortSignal.timeout(7000)});
  const result=await response.json();
  return result.success===true&&result.action==='registration'&&(!expectedTurnstileHostname||result.hostname===expectedTurnstileHostname);
 }catch{return false;}
}
const adminPassword=process.env.CMT_ADMIN_PASSWORD||process.env.ADMIN_PASSWORD||'';
if(adminPassword.length<14||(isProd&&/REPLACE|EXAMPLE|CHANGE.ME|PASSWORD123/i.test(adminPassword)))throw Error('CMT_ADMIN_PASSWORD must be a non-placeholder password of 14+ characters');
const bootstrapEmail=(process.env.CMT_ADMIN_EMAIL||'cmt-staging@example.invalid').toLowerCase();if(isProd && (bootstrapEmail.endsWith('@example.invalid')||bootstrapEmail==='change-me@example.org'))throw Error('CMT_ADMIN_EMAIL must be explicitly set for production');
function passwordHash(pw,salt=crypto.randomBytes(16).toString('hex')){return `${salt}:${crypto.scryptSync(pw,salt,64).toString('hex')}`;}
function passwordCheck(pw,encoded){try{const [salt,hex]=encoded.split(':');return safe(crypto.scryptSync(pw,salt,64).toString('hex'),hex);}catch{return false;}}
if(!db.prepare('SELECT id FROM cmt_users LIMIT 1').get())db.prepare('INSERT INTO cmt_users(email,password_hash,role,created_at) VALUES (?,?,?,?)').run(bootstrapEmail,passwordHash(adminPassword),'owner',new Date().toISOString());
const sessionSecret=process.env.SESSION_SECRET||'';if(sessionSecret.length<32||(isProd&&/REPLACE|EXAMPLE|CHANGE.ME/i.test(sessionSecret)))throw Error('SESSION_SECRET must contain 32+ non-placeholder characters');
const log=(id,action,note='',actor='public_or_system')=>db.prepare('INSERT INTO audit(registration_id,action,timestamp,note,actor_email) VALUES (?,?,?,?,?)').run(id,action,new Date().toISOString(),note,actor);
function seal(data){const iv=crypto.randomBytes(12);const cipher=crypto.createCipheriv('aes-256-gcm',key,iv);const enc=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),enc]).toString('base64');}
function unseal(data){const b=Buffer.from(data,'base64');const cipher=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));cipher.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([cipher.update(b.subarray(28)),cipher.final()]).toString());}
function safeRecoveryTarget(row){
 try{return unseal(row.encrypted_address).email;}catch{return null;}
}
function hash(t){return crypto.createHash('sha256').update(t).digest('hex');}
function safe(a,b){if(!a||!b)return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function securityHeaders(){return {'Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()','X-Frame-Options':'DENY',...(isProd?{'Strict-Transport-Security':'max-age=31536000'}:{})};}
function send(res,code,payload,headers={}){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...securityHeaders(),...headers});res.end(JSON.stringify(payload));}
function deny(res,code=403,message='Access denied'){send(res,code,{error:message});}
async function body(req){
 const chunks=[];let bytes=0;
 for await(const chunk of req){bytes+=chunk.length;if(bytes>180000){const error=new Error('Request too large');error.status=413;throw error;}chunks.push(chunk);}
 let result;try{result=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');}catch{const error=new Error('Malformed JSON');error.status=400;throw error;}
 if(!result||Array.isArray(result)||typeof result!=='object'){const error=new Error('JSON object required');error.status=400;throw error;}return result;
}
const allowedFormOnly=new Set(['completed_by','troop_name','mother_current_surname','father_surname','guardian_address_reuse','guardian_authority','guardian_language_other','emergency_reuse','emergency_address_reuse','native_language_other','previous_jamboree','nationality_changed','additional_nationalities','has_employer','regular_medication','healthcare_beliefs_explanation','mobility_needs_screen','disability_screen','language_french','language_spanish','language_arabic','consent','health_consent','privacy_notice_version','consent_name','consent_at','gdpr_consent','confirm_email_Z','confirm_email_BN','confirm_email_DU','jamboree_number','passport_pending','same_travel_passport','sa_passport_country','sa_passport_number','sa_passport_issue','sa_passport_expiry','sa_passport_pending','travel_v2','visa_unsure','visa_applied','visa_applied_date','visa_intended_date','visa_previous','fingerprint_date','visa_sticker_number','etias_status','visa_school_name','visa_school_address']);
const immutableFromPublic=new Set(['A','C','D','E','AB','BH','CY',...columns.slice(columns.indexOf('DD'),columns.indexOf('DN')+1),'form_only.completed_by','form_only.consent_at','form_only.jamboree_number']);
function cleanValues(input,original={}){
 if(!input||Array.isArray(input)||typeof input!=='object'||Object.keys(input).length>270){const error=new Error('Invalid answers');error.status=422;throw error;}
 const out=Object.create(null);
 for(const [field,value] of Object.entries(input)){
  if(field==='__proto__'||field==='constructor'||field==='prototype'||(!fieldMap[field]&&!field.startsWith('form_only.'))||(field.startsWith('form_only.')&&!allowedFormOnly.has(field.slice(10))) ){const error=new Error('Unrecognized field');error.status=422;throw error;}
  if(['form_only.passport_pending','form_only.sa_passport_pending'].includes(field)&&typeof value!=='boolean'){const error=new Error('Passport pending must be a checkbox value');error.status=422;throw error;}
  if(field==='form_only.same_travel_passport'&&!['Yes','No'].includes(value)){const error=new Error('Invalid passport choice');error.status=422;throw error;}
  const valid=typeof value==='string'&&value.length<=3000 || typeof value==='boolean'&&field.startsWith('form_only.');
  if(!valid){const error=new Error('Unsupported answer type or size');error.status=422;throw error;}
  if(immutableFromPublic.has(field)){const expected={C:'South Africa',D:'Scouts South Africa',AB:'No',BH:''};if(value!==original[field]&&value!==expected[field]){const error=new Error('Protected field cannot be changed');error.status=422;throw error;}continue;}
  out[field]=value;
 }
 return out;
}
function normalizePublicUpdate(original,input){
 const v=normalize({...original,...cleanValues(input,original)});
 for(const field of immutableFromPublic)if(Object.prototype.hasOwnProperty.call(original,field))v[field]=original[field];
 return v;
}
function getRow(ref){return db.prepare('SELECT * FROM registrations WHERE reference=?').get(ref);}
function validResumeCredential(row,code){return !!(row&&typeof code==='string'&&code.length<=256&&new Date(row.resume_expires)>=new Date()&&safe(row.resume_hash,hash(code)));}
function authorized(row,code){return !!(row&&['Draft','Needs correction'].includes(row.status)&&validResumeCredential(row,code));}
function snapshotAmendment(row){db.prepare('INSERT INTO registration_amendments(registration_id,created_at,previous_status,encrypted_previous) VALUES (?,?,?,?)').run(row.id,stamp(),row.status,row.encrypted_data);}
function reopenRegistration(row,actor,keepCredential){snapshotAmendment(row);const v=unseal(row.encrypted_data);v['form_only.consent']=false;v['form_only.health_consent']=false;v.B='';db.prepare("UPDATE registrations SET status='Needs correction',submitted_at=NULL,encrypted_data=?,resume_hash=?,resume_expires=?,updated_at=? WHERE id=?").run(seal(v),keepCredential?row.resume_hash:hash(crypto.randomBytes(32).toString('hex')),keepCredential?row.resume_expires:stamp(),stamp(),row.id);log(row.id,'amendment_started','Previous registration preserved encrypted',actor);return v;}
function stamp(){return new Date().toISOString();}
function openForPublic(res){if(registrationOpen())return true;deny(res,403,'The public registration window is not open. Contact CMT for assistance.');return false;}
function ensureIdentity(registrationId,id){
 const clean=normalizedId(id);if(!validIdentificationNumber(id)||!clean.length||clean.length>80)return false;
 const digest=identityHash(clean);const owner=db.prepare('SELECT registration_id FROM participant_identity WHERE identity_hash=?').get(digest);
 if(owner&&owner.registration_id!==registrationId)return false;
 db.prepare('DELETE FROM participant_identity WHERE registration_id=? AND identity_hash<>?').run(registrationId,digest);
 db.prepare('INSERT OR IGNORE INTO participant_identity(identity_hash,registration_id) VALUES (?,?)').run(digest,registrationId);return true;
}
for(const item of db.prepare('SELECT id,encrypted_data FROM registrations').all()){
 try{const data=unseal(item.encrypted_data);const id=data.S;if(id&&validIdentificationNumber(id)&&!ensureIdentity(item.id,id))console.error('Existing duplicate identity needs CMT reconciliation:',item.id);const jamboree=data['form_only.jamboree_number'];if(jamboree&&!ensureJamboreeNumber(item.id,jamboree))console.error('Existing duplicate Jamboree Number needs CMT reconciliation:',item.id);}catch(e){console.error('Unable to index existing participant identity:',item.id,e.message);}
}
function adminCookie(req){return (req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('wsj_admin='))?.slice(10)||'';}
function adminSession(req){const token=adminCookie(req);if(!token||token.length!==64)return null;const row=db.prepare('SELECT u.id,u.email,u.role,s.expires_at FROM cmt_sessions s JOIN cmt_users u ON s.user_id=u.id WHERE s.token_hash=? AND u.active=1').get(hash(token));return row&&row.expires_at>stamp()?row:null;}
function adminValid(req){return Boolean(adminSession(req));}
function adminRole(req,allowed){const user=adminSession(req);return user&&allowed.includes(user.role);}
const medicalColumns=new Set([...columns.slice(columns.indexOf('EC'),columns.indexOf('GO')+1),'Q',...columns.slice(columns.indexOf('AW'),columns.indexOf('BC')+1)]);
function redactRecord(data,privileged){const copy={...data};for(const k of Object.keys(copy))if(k.startsWith('extra.'))delete copy[k];if(privileged)return copy;for(const col of medicalColumns)delete copy[col];for(const k of Object.keys(copy))if(k.startsWith('form_only.')&&/healthcare|mobility|disability|medication/i.test(k))delete copy[k];return copy;}
const attempts=new Map();function throttle(req){const proxyLoopback=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);const forwarded=String(req.headers['x-real-ip']||'');const ip=proxyLoopback&&/^[0-9a-fA-F:.]+$/.test(forwarded)?forwarded:(req.socket.remoteAddress||'unknown');const now=Date.now();const old=attempts.get(ip)||{count:0,ts:now};if(now-old.ts>60000){old.count=0;old.ts=now;}old.count++;attempts.set(ip,old);if(attempts.size>10000){for(const [k,v] of attempts)if(now-v.ts>60000)attempts.delete(k);}return old.count>300;}
const endpointAttempts=new Map();
function actionLimited(req,action,max,period){
 const ip=clientIp(req).slice(0,80),key=action+'|'+ip;
 const now=Date.now(),entry=endpointAttempts.get(key)||{start:now,count:0};
 if(now-entry.start>period){entry.start=now;entry.count=0;}entry.count++;endpointAttempts.set(key,entry);
 if(endpointAttempts.size>10000)for(const [k,v] of endpointAttempts)if(now-v.start>3600000)endpointAttempts.delete(k);
 return entry.count>max;
}
function checkOrigin(req){const origin=req.headers.origin;if(!origin)return true;const host=req.headers.host;try{return new URL(origin).host===host;}catch{return false;}}
function credential(req,dat){return dat?.code || req.headers['x-resume-code'];}

const cmtConsentKeys=new Set(['B','form_only.consent','form_only.health_consent','form_only.consent_name','form_only.privacy_notice_version','form_only.guardian_authority']);
const cmtEditProtected=new Set(['C','D','E','AB','BH','CY',...columns.slice(columns.indexOf('DD'),columns.indexOf('DN')+1),'form_only.jamboree_number',...cmtConsentKeys]);
const cmtBooleanFields=new Set(['form_only.passport_pending','form_only.sa_passport_pending']);
const cmtYesNoFields=new Set(['additional_nationalities','same_travel_passport','nationality_changed','has_employer','previous_jamboree','guardian_address_reuse','emergency_reuse','emergency_address_reuse','regular_medication','mobility_needs_screen','disability_screen','language_french','language_spanish','language_arabic','visa_applied','visa_previous'].map(k=>'form_only.'+k));
const cmtRevision=r=>hash(r.encrypted_data+'|'+r.status+'|'+r.updated_at);
function cmtEditableFields(raw){
 const report=recordCompletion(raw,true);
 return report.sections.flatMap(sec=>sec.fields.filter(f=>!cmtEditProtected.has(f.key)&&f.status!=='Not applicable'&&f.status!=='Restricted').map(f=>{
  const k=f.key;
  const choices=fieldMap[k]?options(k):cmtYesNoFields.has(k)?['Yes','No']:k==='form_only.troop_name'?activeTroops():k==='form_only.completed_by'?['Self','Parent / Legal Guardian','Authorised Representative']:k==='form_only.sa_passport_country'?options('CB'):k==='form_only.etias_status'?['Not applicable','To be checked','Not yet applied','Applied','Authorisation received']:null;
  return {key:k,label:f.label,section:sec.section,choices,boolean:cmtBooleanFields.has(k),value:raw[k]??(cmtBooleanFields.has(k)?false:''),status:f.status};
 }));
}
function preserveCmtAllocations(v,original){for(const k of ['E','CY',...travelColumns,'form_only.jamboree_number'])if(Object.hasOwn(original,k))v[k]=original[k];return v;}

function cacheFile(res,name){const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};const ext=path.extname(name);const p=path.join(root,'public',name);if(!fs.existsSync(p)){res.writeHead(404);return res.end('Not found');}res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; style-src 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; form-action 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; upgrade-insecure-requests",'X-Content-Type-Options':'nosniff',...securityHeaders()});fs.createReadStream(p).pipe(res);}
const travelColumns=['CY','DD','DE','DF','DG','DH','DJ','DK','DL','DM','DN'];
function travelDefaults(){return JSON.parse(db.prepare("SELECT setting_value FROM portal_settings WHERE setting_key='contingent_travel'").get()?.setting_value||'{}');}
function travelValues(raw){const defaults=travelDefaults();return Object.fromEntries(travelColumns.map(c=>[c,String(raw[c]||defaults[c]||'')]));}
function validTravel(c,v){return typeof v==='string'&&v.length<200&&(!v||(['DE','DK'].includes(c)?validCalendarDate(v):['DF','DL'].includes(c)?/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(v):true));}
async function exportXlsx(records){
 migrateFlights(db);
 const rows=records.map(r=>{const raw=unseal(r.encrypted_data);const v={...normalize(raw)};if(raw.CY!==undefined)v.CY=raw.CY;
 Object.assign(v,travelValues(raw));const flightPatch=r.id?polandFlightFields(itinerary(db,r.id,unseal)):{};Object.assign(v,flightPatch);v.E=String(raw.E||'');
 if(raw['form_only.passport_pending']===true){v.BY='PENDING';v.BZ='';v.CA='';}
 if(v.AF==='Other'&&raw['form_only.native_language_other'])v.AF=raw['form_only.native_language_other'];
 if(v.BP==='Other'&&raw['form_only.guardian_language_other'])v.BP=raw['form_only.guardian_language_other'];
 for(const c of columns.slice(columns.indexOf('DB'),columns.indexOf('DN')+1))if(!travelColumns.includes(c)&&raw[c]!==undefined)v[c]=raw[c];
 for(const [datecol,timecol] of [['DE','DF'],['DK','DL']]){if(Object.hasOwn(flightPatch,datecol))continue;const converted=polishDateTimeFromSouthAfrica(v[datecol],v[timecol]);if(converted){v[datecol]=converted.date;v[timecol]=converted.time;}}
 const out={};for(const col of columns){let value=v[col]??'';const f=fieldMap[col];if(f.options?.length){const selected=f.options.find(o=>o.label===value);if(selected)value=process.env.EXPORT_DROPDOWN_MODE==='uuid'?selected.export_key:selected.label;}
 out[col]=String(value);}
 return out;});
 const request=JSON.stringify({rows,columns});
 return await new Promise((resolve,reject)=>{const proc=spawn('python3',[path.join(root,'export_template.py')],{cwd:root,stdio:['pipe','pipe','pipe']});
 let output=[],stderr='',total=0;proc.stdout.on('data',c=>{total+=c.length;if(total>100*1024*1024){proc.kill();reject(Error('Export exceeds size limit'));}else output.push(c);});
 proc.stderr.on('data',c=>stderr+=String(c).slice(0,2000));proc.on('error',reject);proc.on('close',code=>code===0?resolve(Buffer.concat(output)):reject(Error('Export generation failed: '+stderr.slice(0,1000))));proc.stdin.end(request);
 });
}
let v2ImportBusy=false;
async function parseV2Workbook(req,source){
 const max=5*1024*1024;const chunks=[];let bytes=0;
 for await(const chunk of req){bytes+=chunk.length;if(bytes>max){const e=Error('Workbook exceeds 5 MiB');e.status=413;throw e;}chunks.push(chunk);}
 const raw=Buffer.concat(chunks);
 if(!raw.length){const e=Error('Empty workbook');e.status=422;throw e;}
 return await new Promise((resolve,reject)=>{
  const proc=spawn('python3',[path.join(root,'v2','parse_workbook.py'),source],{cwd:root,stdio:['pipe','pipe','pipe']});
  let size=0;const out=[];let done=false;
  const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);error?reject(error):resolve(value);};
  const bad=()=>Object.assign(Error('Invalid XLSX, unsupported workbook layout or parsing limits exceeded'),{status:422});
  const timer=setTimeout(()=>{proc.kill('SIGKILL');finish(bad());},15000);
  proc.stdout.on('data',c=>{size+=c.length;if(size>32*1024*1024){proc.kill('SIGKILL');finish(bad());}else if(!done)out.push(c);});
  proc.stderr.resume();proc.on('error',()=>finish(Object.assign(Error('Workbook parser unavailable'),{status:503})));
  proc.stdin.on('error',()=>finish(bad()));
  proc.on('close',code=>{if(code!==0)return finish(bad());try{const parsed=JSON.parse(Buffer.concat(out).toString('utf8'));if(parsed.source!==source||!Array.isArray(parsed.rows)||parsed.summary?.digest!==crypto.createHash('sha256').update(raw).digest('hex'))throw bad();finish(null,parsed);}catch{finish(bad());}});
  proc.stdin.end(raw);
 });
}
async function readDocumentBytes(req){
 const chunks=[];let total=0;
 for await(const c of req){total+=c.length;if(total>maxDocumentBytes)throw Object.assign(Error('Document exceeds 5 MiB'),{status:413});chunks.push(c);}
 return Buffer.concat(chunks);
}
function sendPrivateDocument(res,row){
 const bytes=decryptDocument(row,key);
 const ext={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png'}[row.media_type];
 if(!ext)throw Error('Unsupported document format');
 res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="WSJ-document-'+row.id+'.'+ext+'"','Content-Length':bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",...securityHeaders()});return res.end(bytes);
}
async function main(req,res){try{
 const pathname=new URL(req.url||'/', 'http://localhost').pathname.replace(/\/+$/,'')||'/';
 if(['GET','HEAD'].includes(req.method) && ['/', '/register','/cmt','/cmt/form-builder'].includes(pathname))return cacheFile(res,'index.html');
 if(req.method==='GET'&&pathname==='/cmt/v2/imports'){if(!adminRole(req,['owner']))return deny(res,403,'Owner login required. Sign in at /cmt.');return cacheFile(res,'v2-imports.html');}
 if(req.method==='GET'&&pathname==='/v2-imports.js')return cacheFile(res,'v2-imports.js');
 if(req.method==='GET'&&pathname==='/cmt/v2/review'){if(!adminRole(req,['owner']))return deny(res,403,'Owner login required. Sign in at /cmt.');return cacheFile(res,'v2-review.html');}
 if(req.method==='GET'&&pathname==='/v2-review.js')return cacheFile(res,'v2-review.js');
 if(req.method==='GET'&&pathname==='/cmt/v2/ledger'){if(!adminRole(req,['owner']))return deny(res,403,'Owner login required. Sign in at /cmt.');return cacheFile(res,'v2-ledger.html');}
 if(req.method==='GET'&&pathname==='/v2-ledger.js')return cacheFile(res,'v2-ledger.js');
 if(req.method==='GET'&&pathname==='/participant')return cacheFile(res,'v2-participant.html');
 if(req.method==='GET'&&pathname==='/v2-participant.js')return cacheFile(res,'v2-participant.js');
 if(req.method==='GET'&&pathname==='/cmt/v2/access'){if(!adminRole(req,['owner']))return deny(res,403,'Owner login required. Sign in at /cmt.');return cacheFile(res,'v2-access.html');}
 if(req.method==='GET'&&pathname==='/v2-access.js')return cacheFile(res,'v2-access.js');
 if(req.method==='GET'&&pathname==='/cmt/v2/documents'){if(!adminRole(req,['owner']))return deny(res,403,'Owner login required. Sign in at /cmt.');return cacheFile(res,'v2-documents.html');}
 if(req.method==='GET'&&pathname==='/v2-documents.js')return cacheFile(res,'v2-documents.js');
 if(req.method==='GET'&&pathname==='/cmt/v2/finance'){if(!adminRole(req,['owner']))return deny(res,403,'Owner login required. Sign in at /cmt.');return cacheFile(res,'v2-finance.html');}
 if(req.method==='GET'&&pathname==='/v2-finance.js')return cacheFile(res,'v2-finance.js');
 if(req.method==='GET'&&pathname==='/cmt/v2/flights'){if(!adminRole(req,['owner']))return deny(res,403,'Owner login required. Sign in at /cmt.');return cacheFile(res,'v2-flights.html');}
 if(req.method==='GET'&&pathname==='/v2-flights.js')return cacheFile(res,'v2-flights.js');
 if(req.method==='GET'&&pathname==='/cmt/v2/travel-groups'){if(!adminRole(req,['owner']))return deny(res,403,'Owner login required. Sign in at /cmt.');return cacheFile(res,'v2-travel-groups.html');}
 if(req.method==='GET'&&pathname==='/v2-travel-groups.js')return cacheFile(res,'v2-travel-groups.js');

 if(['GET','HEAD'].includes(req.method)&&pathname==='/privacy')return cacheFile(res,'privacy.html');
 if(['GET','HEAD'].includes(req.method) && ['/app.js','/app.css'].includes(pathname))return cacheFile(res,pathname.slice(1));
 if(!req.url.startsWith('/api/'))return deny(res,404,'Not found');
 if(throttle(req))return deny(res,429,'Too many requests; retry shortly');
 if(req.method!=='GET'&&!checkOrigin(req))return deny(res,403,'Request origin mismatch');
 if(req.method==='GET'&&req.url==='/api/countries')return send(res,200,{countries:fieldMap.Y.options.map(x=>x.label)});
 if(req.method==='GET'&&req.url==='/api/registration-status')return send(res,200,{open:registrationOpen(),opensAt:openAt,closesAt:closeAt,turnstileEnabled:!!turnstileSecret});
 if(req.method==='GET'&&req.url==='/api/schema'){const override=Object.fromEntries(db.prepare('SELECT column_id,label FROM field_overrides').all().map(x=>[x.column_id,x.label]));const sections=publicSchema.map(sec=>({...sec,questions:sec.questions.map(q=>({...q,label:override[q.column]||q.label,adminLabel:override[q.column]||null}))}));return send(res,200,{sections,roles,patrols:activePatrols(),minorReferenceDate:process.env.MINOR_REFERENCE_DATE||null,troops:activeTroops(),registrationPrivacyReady:privacyReady,gdprAgreementUrl:'',turnstileSiteKey,registrationOpen:registrationOpen(),registrationOpensAt:openAt,registrationClosesAt:closeAt});}
 if(req.method==='POST'&&req.url==='/api/drafts'){
  if(!openForPublic(res))return;
  const dat=await body(req);
  if(!await verifyTurnstile(req,dat))return deny(res,403,'Security verification failed; retry.');
  if(dat.privacyAcknowledged!==true||dat.privacyVersion!=='2026-12-v1')return deny(res,422,'Read and acknowledge the registration privacy notice before starting.');
  if(typeof dat.role!=='string'||typeof dat.firstName!=='string'||typeof dat.surname!=='string'||typeof dat.dob!=='string'||typeof dat.identificationNumber!=='string'||typeof dat.completedBy!=='string'||(dat.troop!==undefined&&typeof dat.troop!=='string')||!dat.firstName.trim()||!dat.surname.trim()||dat.firstName.length>150||dat.surname.length>150||dat.identificationNumber.length>80||dat.role.length>80||dat.completedBy.length>50||(dat.troop||'').length>100)return deny(res,422,'Provide valid participant details in the correct format.');
  if(!validCalendarDate(dat.dob)||dat.dob>'2027-07-30'||dat.dob<'1900-01-01')return deny(res,422,'Enter a valid participant date of birth.');
  if(typeof dat.jamboreeNumber!=='string'&&dat.jamboreeNumber!==undefined)return deny(res,422,'Invalid Jamboree Number');
  if(!validJamboreeNumber(dat.jamboreeNumber))return deny(res,422,'Jamboree Number may contain up to 40 letters, digits, hyphens or slashes.');
  if(dat.role==='Youth Participants'&&dat.completedBy!=='Parent / Legal Guardian')return deny(res,422,'Only parents or legal guardians may complete youth registration.');
  if(dat.role==='Youth Participants'&&(!dat.troop||!activeTroops().includes(dat.troop)))return deny(res,422,'Please select an approved troop. Contact CMT if your troop is not listed.');
  if(!validIdentificationNumber(dat.identificationNumber))return deny(res,422,'Enter a valid participant identification number (letters, numbers, spaces, hyphens, dots or slashes).');const values={A:dat.role||'',M:dat.dob||'',F:dat.firstName.trim(),G:dat.surname.trim(),Y:'South Africa',CB:'South Africa',BV:'South Africa',EB:'South Africa',BM:'South African',DT:'South African',AA:'+27',S:dat.identificationNumber.trim(),'form_only.completed_by':dat.completedBy||'','form_only.privacy_notice_version':dat.privacyVersion,'form_only.jamboree_number':normalizeJamboreeNumber(dat.jamboreeNumber),'form_only.troop_name':dat.role==='Youth Participants'?dat.troop||'':''};if(!fieldMap.A.options.some(o=>o.label===values.A))return deny(res,422,'Choose a valid registration role');values.E='';
  if(actionLimited(req,'create',30,3600000))return deny(res,429,'Too many new registrations from this connection. Please contact CMT for assistance.');
  const reference=`WSJ-${crypto.randomBytes(7).toString('hex').toUpperCase()}`;const code=crypto.randomBytes(32).toString('base64url');const now=stamp();const expiry=new Date(Date.now()+30*86400000).toISOString();
  if(db.prepare('SELECT registration_id FROM participant_identity WHERE identity_hash=?').get(identityHash(values.S)))return deny(res,409,'A registration may already exist for this participant. Use recovery details or contact CMT.');
  const r=db.prepare('INSERT INTO registrations(reference,resume_hash,resume_expires,status,encrypted_data,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(reference,hash(code),expiry,'Draft',seal(values),now,now);
  if(!ensureIdentity(r.lastInsertRowid,values.S)||!ensureJamboreeNumber(r.lastInsertRowid,values['form_only.jamboree_number'])){db.prepare('DELETE FROM participant_identity WHERE registration_id=?').run(r.lastInsertRowid);db.prepare('DELETE FROM registrations WHERE id=?').run(r.lastInsertRowid);return deny(res,409,'This participant ID or Jamboree Number is already registered. Contact CMT.');}
  log(r.lastInsertRowid,'created');
  return send(res,201,{reference,code,expires:expiry,values});
 }
 if(req.method==='POST'&&req.url==='/api/drafts/recovery-email'){
  if(actionLimited(req,'recovery_email',6,3600000))return deny(res,429,'Too many recovery email attempts. Please try later.');
  const data=await body(req);
  const row=getRow(data.reference);
  if(!authorized(row,credential(req,data)))return deny(res,401,'Invalid or expired recovery credentials');
  if(row.status!=='Draft'&&row.status!=='Needs correction')return deny(res,409,'Recovery details can only be emailed for an editable registration');
  const address=String(data.email||'').trim().toLowerCase();
  if(!validRecoveryEmail(address)||address!==String(data.confirmEmail||'').trim().toLowerCase())return deny(res,422,'Recovery email addresses must be valid and match');
  const existing=db.prepare('SELECT encrypted_address,emailed_at FROM recovery_email WHERE registration_id=?').get(row.id);
  if(existing){
   const previous=safeRecoveryTarget(existing);
   if(previous!==address)return deny(res,409,'This draft already has a recovery email. Contact CMT to change it.');
   if(existing.emailed_at)return deny(res,409,'Recovery details have already been sent to this email. Keep your saved recovery code safe.');
  }
  const settings=sesSettingsFromEnv();
  if(!settings)return deny(res,503,'Recovery email is not configured on this server. Copy your recovery details and continue.');
  // The recovery code is already known to this authenticated draft creator; it is never stored as plaintext.
  // Only the exact address they bind on this one-time screen may receive it.
  try{await sendSesEmail(settings,address,'Your World Scout Jamboree registration recovery details',recoveryMessage(row.reference,data.code,row.resume_expires,/^https:\/\/[a-z0-9.-]+\/[a-z0-9/_-]+$/i.test(process.env.PUBLIC_REGISTRATION_URL||'')?process.env.PUBLIC_REGISTRATION_URL:'https://wsj26.scouts.org.za/register'));}
  catch(e){log(row.id,'recovery_email_failed','SES delivery rejected');return deny(res,502,'Amazon SES did not accept the email. Copy your recovery details and try again.');}
  db.prepare('INSERT INTO recovery_email(registration_id,encrypted_address,created_at,emailed_at) VALUES (?,?,?,?) ON CONFLICT(registration_id) DO UPDATE SET emailed_at=excluded.emailed_at').run(row.id,seal({email:address}),stamp(),stamp());
  log(row.id,'recovery_email_sent','Recipient stored encrypted');
  return send(res,200,{sent:true});
 }
 if(req.method==='POST'&&req.url==='/api/drafts/resume'){
  if(actionLimited(req,'resume',10,900000))return deny(res,429,'Too many recovery attempts; retry later.');
  const dat=await body(req);if(!await verifyTurnstile(req,dat))return deny(res,403,'Security verification failed; retry.');const r=getRow(dat.reference);const code=credential(req,dat);if(r&&['Submitted','Approved','Exported'].includes(r.status)&&validResumeCredential(r,code)){db.exec('BEGIN IMMEDIATE');try{const v=reopenRegistration(r,'',true);db.exec('COMMIT');return send(res,200,{reference:r.reference,status:'Needs correction',values:v,expires:r.resume_expires});}catch(e){db.exec('ROLLBACK');throw e;}}if(!authorized(r,code))return deny(res,401,'Invalid or expired link. For an existing submitted registration, request a secure amendment link from CMT.');
  return send(res,200,{reference:r.reference,status:r.status,values:unseal(r.encrypted_data),expires:r.resume_expires});
 }
 if(req.method==='POST'&&req.url==='/api/drafts/save'){
  if(actionLimited(req,'save',60,900000))return deny(res,429,'Too many draft changes. Please wait before continuing.');
  const dat=await body(req);const r=getRow(dat.reference);if(!authorized(r,credential(req,dat)))return deny(res,401,'Invalid or expired draft credential');
  if(!registrationOpen()&&r.status!=='Needs correction')return deny(res,403,'Public registration is closed; request CMT authorisation for corrections.');
  const original=unseal(r.encrypted_data);const v=normalizePublicUpdate(original,dat.values||{});if(!fieldMap.A.options.some(o=>o.label===v.A))return deny(res,422,'Missing role');
  if(normalizedId(v.S)!==normalizedId(original.S))return deny(res,422,'Participant ID is locked after registration creation; contact CMT to correct it.');
  if(v.A!==original.A)return deny(res,422,'Registration role cannot be changed after creation; contact CMT.');
  if(v['form_only.troop_name']!==original['form_only.troop_name']&&(v.A!=='Youth Participants'||!activeTroops().includes(v['form_only.troop_name'])))return deny(res,422,'Select an approved troop for the youth participant.');
  if(v.A==='Youth Participants'&&v['form_only.completed_by']!=='Parent / Legal Guardian')return deny(res,422,'Youth registration must be completed by a parent or legal guardian.');
  if(!ensureIdentity(r.id,v.S))return deny(res,409,'Participant identity is already registered. Contact CMT.');
  if(dat.advance){const errors=validatePublicSection(v,dat.section);if(errors.length)return send(res,422,{errors});}
  db.prepare('UPDATE registrations SET encrypted_data=?,updated_at=? WHERE id=?').run(seal(v),stamp(),r.id);if(v['form_only.troop_name']!==original['form_only.troop_name'])log(r.id,'troop_changed','Participant corrected troop');if(dat.advance)log(r.id,'section_completed',String(dat.section??''));
  return send(res,200,{saved:true,values:v});
 }
 if(req.method==='POST'&&req.url==='/api/drafts/check'){if(actionLimited(req,'check',40,900000))return deny(res,429,'Too many validation attempts. Retry later.');const dat=await body(req);const r=getRow(dat.reference);if(!authorized(r,credential(req,dat)))return deny(res,401,'Invalid draft credentials');const original=unseal(r.encrypted_data);const v=normalizePublicUpdate(original,dat.values||{});return send(res,200,{issues:validateAll(v),sectionCount:publicSchema.length});}
 if(req.method==='POST'&&req.url==='/api/drafts/submit'){
  if(actionLimited(req,'submit',15,3600000))return deny(res,429,'Too many submission attempts; retry later.');
  const dat=await body(req);if(!await verifyTurnstile(req,dat))return deny(res,403,'Security verification failed; retry.');const r=getRow(dat.reference);if(!authorized(r,credential(req,dat)))return deny(res,401,'Invalid or expired credential');
  if(!registrationOpen()&&r.status!=='Needs correction')return deny(res,403,'Public registration has closed; only CMT-authorised corrections remain available.');
  if(isProd&&!privacyReady)return deny(res,503,'Registration privacy notice has not been published.');
  const original=unseal(r.encrypted_data);const v=normalizePublicUpdate(original,dat.values||{});
  if(normalizedId(v.S)!==normalizedId(original.S))return deny(res,422,'Participant identity cannot change after creation. Contact CMT.');
  if(v.A!==original.A)return deny(res,422,'Registration role cannot be changed after creation; contact CMT.');
  if(v['form_only.troop_name']!==original['form_only.troop_name']&&(v.A!=='Youth Participants'||!activeTroops().includes(v['form_only.troop_name'])))return deny(res,422,'Select an approved troop for the youth participant.');
  if(v.A==='Youth Participants'&&v['form_only.completed_by']!=='Parent / Legal Guardian')return deny(res,422,'Youth registration must be completed by a parent or legal guardian.');
  if(!ensureIdentity(r.id,v.S))return deny(res,409,'Participant identity is already registered. Contact CMT.');
  const errors=validateAll(v);if(errors.length)return send(res,422,{errors});
  v['form_only.consent_at']=stamp();
  db.prepare('INSERT INTO consent_records(registration_id,created_at,encrypted_details) VALUES (?,?,?)').run(r.id,v['form_only.consent_at'],seal({name:v['form_only.consent_name'],role:v.A,guardian:v['form_only.completed_by'],privacyNoticeVersion:v['form_only.privacy_notice_version'],healthConsent:v['form_only.health_consent'],registrationConsent:v['form_only.consent'],internationalSharingConsent:v.B,disclosureNoticeVersion:v['form_only.privacy_notice_version']}));
  db.prepare("UPDATE registrations SET encrypted_data=?,status='Submitted',resume_hash=?,resume_expires=?,submitted_at=?,updated_at=? WHERE id=?").run(seal(v),r.resume_hash,new Date(Date.now()+30*86400000).toISOString(),stamp(),stamp(),r.id);log(r.id,'submitted');
  return send(res,200,{submitted:true,reference:r.reference});
 }
 if(req.url.startsWith('/api/v2/participant/')){
  migrateParticipantAccess(db);
  const token=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('wsj_participant='))?.slice('wsj_participant='.length)||'';
  const cookie=(value,age)=>'wsj_participant='+value+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(isProd?'; Secure':'');
  if(req.method==='POST'&&req.url==='/api/v2/participant/activate'){
   if(actionLimited(req,'v2_activate',8,900000))return deny(res,429,'Too many attempts');
   const d=await body(req);
   try{return send(res,200,activateInvitation(db,{token:d.token,password:d.password,passwordHash}));}catch{return deny(res,422,'Invalid or expired invitation, or password does not meet requirements');}
  }
  if(req.method==='POST'&&req.url==='/api/v2/participant/login'){
   if(actionLimited(req,'v2_login',8,900000))return deny(res,429,'Too many attempts');
   const d=await body(req);
   try{const result=loginParticipant(db,{accountId:d.accountId,password:d.password,passwordCheck});logoutParticipant(db,token);return send(res,200,{ok:true},{'Set-Cookie':cookie(result.token,28800)});}catch{return deny(res,401,'Invalid credentials');}
  }
  if(req.method==='POST'&&req.url==='/api/v2/participant/logout'){logoutParticipant(db,token);return send(res,200,{ok:true},{'Set-Cookie':cookie('',0)});}
  const session=participantSession(db,token);
  if(!session)return deny(res,401,'Participant login required');
  if(req.method==='GET'&&req.url==='/api/v2/participant/travel-groups'){
   migrateTravelGroups(db);return send(res,200,{groups:participantGroups(db,session.registrationId,unseal).filter(g=>g.state==='Confirmed')});
  }
  if(req.method==='GET'&&req.url==='/api/v2/participant/flights'){
   migrateFlights(db);return send(res,200,{trips:itinerary(db,session.registrationId,unseal).filter(t=>t.state==='Confirmed')});
  }
  if(req.url==='/api/v2/participant/finance'&&['GET','POST'].includes(req.method)){
   migrateDocuments(db);migrateFinance(db);
   if(req.method==='GET')return send(res,200,financeStatement(db,session.registrationId,unseal));
   if(actionLimited(req,'v2_payment_claim',10,3600000))return deny(res,429,'Too many claims');
   const d=await body(req);
   const current=participantSession(db,token);
   if(!current||current.accountId!==session.accountId)return deny(res,401,'Session expired');
   const result=submitPaymentClaim(db,{session:current,documentId:d.documentId,amount:d.amount,paymentDate:d.paymentDate,reference:d.reference,seal});
   log(session.registrationId,'v2_payment_claim_submitted',String(result.id),'participant_account:'+session.accountId);
   return send(res,201,result);
  }
  if(req.method==='GET'&&req.url==='/api/v2/participant/documents'){
   migrateDocuments(db);return send(res,200,{requirements:documentChecklist(db,session.registrationId,unseal)});
  }
  if(req.method==='POST'&&/^\/api\/v2\/participant\/documents\/[1-9][0-9]{0,9}$/.test(req.url)){
   if(actionLimited(req,'v2_document_upload',20,3600000))return deny(res,429,'Too many uploads');
   if(req.headers['content-type']!=='application/octet-stream')return deny(res,415,'Binary document required');
   migrateDocuments(db);
   const requirementId=Number(req.url.split('/').pop());
   const bytes=await readDocumentBytes(req);
   const current=participantSession(db,token);
   if(!current||current.accountId!==session.accountId)return deny(res,401,'Session expired');
   const result=uploadDocument(db,{registrationId:session.registrationId,requirementId,accountId:session.accountId,bytes,key});
   log(session.registrationId,'v2_document_uploaded',String(result.id),'participant_account:'+session.accountId);
   return send(res,201,result);
  }
  if(req.method==='GET'&&/^\/api\/v2\/participant\/documents\/[1-9][0-9]{0,9}\/download$/.test(req.url)){
   migrateDocuments(db);const id=Number(req.url.split('/').at(-2));
   const row=db.prepare('SELECT * FROM v2_documents WHERE id=? AND registration_id=?').get(id,session.registrationId);
   if(!row)return deny(res,404,'Document not found');
   log(session.registrationId,'v2_document_downloaded',String(id),'participant_account:'+session.accountId);
   return sendPrivateDocument(res,row);
  }
  if(req.method==='GET'&&req.url==='/api/v2/participant/profile'){
   const row=db.prepare('SELECT * FROM registrations WHERE id=?').get(session.registrationId);
   const v=unseal(row.encrypted_data);migrateParticipantLedger(db);
   const status=db.prepare('SELECT selection,attendance FROM v2_participant_status WHERE registration_id=?').get(row.id)||{selection:'Pending',attendance:'Unconfirmed'};
   const pending=db.prepare('SELECT id,state,created_at FROM v2_profile_requests WHERE account_id=? AND registration_id=? ORDER BY id DESC LIMIT 30').all(session.accountId,row.id);
   return send(res,200,{reference:row.reference,firstName:v.F,lastName:v.G,role:v.A,polandStatus:row.status,...status,profile:Object.fromEntries(editableProfileFields.map(k=>[k,String(v[k]??'')])),requests:pending});
  }
  if(req.method==='POST'&&req.url==='/api/v2/participant/profile'){
   if(actionLimited(req,'v2_profile',20,3600000))return deny(res,429,'Too many requests');
   const d=await body(req);
   try{const result=requestProfileChange(db,{session,patch:d.patch,seal,unseal,validEmail});log(session.registrationId,'v2_profile_requested',String(result.id),'participant_account:'+session.accountId);return send(res,201,result);}catch{return deny(res,422,'Invalid changes or existing requests await review');}
  }
  return deny(res,404,'Unknown participant endpoint');
 }
 if(req.method==='POST'&&req.url==='/api/admin/login'){
  if(actionLimited(req,'admin_login',8,900000))return deny(res,429,'Too many login attempts; retry later.');
  const dat=await body(req);const email=String(dat.email||'').trim().toLowerCase();const user=db.prepare('SELECT * FROM cmt_users WHERE email=? AND active=1').get(email);if(!user||!passwordCheck(String(dat.password||''),user.password_hash)){log(null,'cmt_login_failed','');return deny(res,401,'Invalid credentials');}
  const token=crypto.randomBytes(32).toString('hex'),expire=new Date(Date.now()+8*3600000).toISOString();db.prepare('INSERT INTO cmt_sessions(user_id,token_hash,expires_at) VALUES (?,?,?)').run(user.id,hash(token),expire);log(null,'cmt_login',email,email);return send(res,200,{ok:true,role:user.role,email:user.email},{'Set-Cookie':`wsj_admin=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${isProd?'; Secure':''}`});
 }
 if(req.method==='POST'&&req.url==='/api/admin/logout'){const token=adminCookie(req);if(token)db.prepare('DELETE FROM cmt_sessions WHERE token_hash=?').run(hash(token));return send(res,200,{ok:true},{'Set-Cookie':`wsj_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${isProd?'; Secure':''}`});}
 if(req.url.startsWith('/api/admin/')&&!adminValid(req))return deny(res,401,'CMT administrator login required');
 if(req.url.startsWith('/api/admin/v2/travel-groups')){
  if(!adminRole(req,['owner']))return deny(res);migrateParticipantLedger(db);migrateTravelGroups(db);
  const actor=adminSession(req).email;
  if(req.method==='GET'&&req.url==='/api/admin/v2/travel-groups'){
   return send(res,200,{groups:travelGroups(db,unseal),participants:listParticipantLedger(db,unseal).map(p=>({...p,groups:participantGroups(db,p.id,unseal)}))});
  }
  if(req.method==='POST'&&req.url==='/api/admin/v2/travel-groups/save'){
   const d=await body(req);if(d.confirm!==true)return deny(res,422,'Confirm group details');
   return send(res,200,saveTravelGroup(db,d,{seal,actor}));
  }
  if(req.method==='POST'&&req.url==='/api/admin/v2/travel-groups/assign'){
   const d=await body(req);if(d.confirm!==true)return deny(res,422,'Confirm group assignment');
   return send(res,200,assignTravelGroup(db,{ids:d.ids,scope:d.scope,groupId:d.groupId,memberRole:d.memberRole,actor,unseal}));
  }
  if(req.method==='GET'&&/^\/api\/admin\/v2\/travel-groups\/[1-9][0-9]{0,9}\/manifest$/.test(req.url)){
   const id=Number(req.url.split('/').at(-2));if(!db.prepare('SELECT id FROM v2_travel_groups WHERE id=?').get(id))return deny(res,404,'Group not found');
   const rows=listParticipantLedger(db,unseal).flatMap(p=>participantGroups(db,p.id,unseal).filter(g=>g.id===id).map(g=>[p.firstName,p.lastName,p.jamboreeNumber,p.role,p.patrol,p.attendance,g.memberRole]));
   const cell=v=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,"' if(req.url.startsWith('/api/admin/v2/flights')){").replace(/"/g,'""')+'"';
   const csv=[['First name','Surname','Jamboree number','Role','Patrol','Attendance','Group role'],...rows].map(row=>row.map(cell).join(',')).join('\r\n');
   log(null,'v2_travel_manifest_downloaded',String(id),actor);
   res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="WSJ-travel-group-'+id+'.csv"','Cache-Control':'no-store',...securityHeaders()});return res.end(csv);
  }
  return deny(res,404,'Unknown travel group endpoint');
 }
 if(req.url.startsWith('/api/admin/v2/flights')){
  if(!adminRole(req,['owner']))return deny(res);migrateParticipantLedger(db);migrateFlights(db);
  const actor=adminSession(req).email;
  if(req.method==='GET'&&req.url==='/api/admin/v2/flights'){
   const participants=listParticipantLedger(db,unseal).map(p=>({...p,trips:itinerary(db,p.id,unseal)}));
   return send(res,200,{flights:flightCatalogue(db,unseal),participants});
  }
  if(req.method==='POST'&&req.url==='/api/admin/v2/flights/save'){
   const d=await body(req);if(d.confirm!==true)return deny(res,422,'Confirm flight details');
   const result=saveFlight(db,d,{seal,actor});log(null,'v2_flight_saved',String(result.id),actor);return send(res,200,result);
  }
  if(req.method==='POST'&&req.url==='/api/admin/v2/flights/assign'){
   const d=await body(req);if(d.confirm!==true)return deny(res,422,'Confirm flight assignment');
   const result=assignFlights(db,{ids:d.ids,direction:d.direction,flightId:d.flightId,bookingState:d.bookingState,bookingReference:d.bookingReference,actor,seal});
   return send(res,200,result);
  }
  if(req.method==='GET'&&/^\/api\/admin\/v2\/flights\/[1-9][0-9]{0,9}\/manifest$/.test(req.url)){
   const id=Number(req.url.split('/').at(-2)),flight=flightCatalogue(db,unseal).find(f=>f.id===id);
   if(!flight)return deny(res,404,'Flight not found');
   const rows=listParticipantLedger(db,unseal).flatMap(p=>itinerary(db,p.id,unseal).filter(t=>t.flightId===id).map(t=>[p.firstName,p.lastName,p.jamboreeNumber,p.role,p.patrol,p.attendance,t.bookingState,t.bookingReference]));
   const csvCell=v=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,"' if(req.url.startsWith('/api/admin/v2/finance')){").replace(/"/g,'""')+'"';
   const csv=[['First name','Surname','Jamboree number','Role','Patrol','Attendance','Booking status','Booking reference'],...rows].map(r=>r.map(csvCell).join(',')).join('\r\n');
   log(null,'v2_flight_manifest_downloaded',String(id),actor);
   res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="WSJ-flight-'+id+'-manifest.csv"','Cache-Control':'no-store',...securityHeaders()});return res.end(csv);
  }
  return deny(res,404,'Unknown flight endpoint');
 }
 if(req.url.startsWith('/api/admin/v2/finance')){
  if(!adminRole(req,['owner']))return deny(res);migrateParticipantLedger(db);migrateParticipantAccess(db);migrateDocuments(db);migrateFinance(db);
  const actor=adminSession(req).email;
  if(req.method==='GET'&&req.url==='/api/admin/v2/finance'){
   const claims=db.prepare("SELECT c.id,c.registration_id,c.document_id,c.claimed_cents,c.payment_date,c.encrypted_details,r.reference,d.status AS document_status FROM v2_payment_claims c JOIN registrations r ON r.id=c.registration_id JOIN v2_documents d ON d.id=c.document_id AND d.registration_id=c.registration_id WHERE c.state='Pending' ORDER BY c.id LIMIT 500").all().map(c=>({id:c.id,registrationId:c.registration_id,documentId:c.document_id,amountCents:c.claimed_cents,paymentDate:c.payment_date,reference:c.reference,documentStatus:c.document_status,bankReference:unseal(c.encrypted_details).reference}));
   const participants=listParticipantLedger(db,unseal).map(p=>{const f=financeStatement(db,p.id,unseal);return {...p,chargesCents:f.chargesCents,creditsCents:f.creditsCents,balanceCents:f.balanceCents};});
   return send(res,200,{currency:'ZAR',kinds:entryKinds,participants,claims});
  }
  if(req.method==='POST'&&req.url==='/api/admin/v2/finance/statement'){
   const d=await body(req);return send(res,200,financeStatement(db,d.registrationId,unseal));
  }
  if(req.method==='POST'&&req.url==='/api/admin/v2/finance/entries'){
   const d=await body(req);if(d.confirm!==true)return deny(res,422,'Confirm transaction posting');
   const result=postFinanceEntries(db,{ids:d.ids,kind:d.kind,amount:d.amount,effectiveDate:d.effectiveDate,dueDate:d.dueDate,description:d.description,reference:d.reference,requestKey:d.requestKey,actor,seal,unseal});
   log(null,'v2_finance_posted',result.entries.join(','),actor);return send(res,201,result);
  }
  if(req.method==='POST'&&req.url==='/api/admin/v2/finance/reverse'){
   const d=await body(req);if(d.confirm!==true)return deny(res,422,'Confirm reversal');
   const result=reverseFinanceEntry(db,{id:d.id,reason:d.reason,actor,seal});log(result.registrationId,'v2_finance_reversed',String(result.id),actor);return send(res,201,result);
  }
  if(req.method==='POST'&&req.url==='/api/admin/v2/finance/claims'){
   const d=await body(req);if(d.confirm!==true)return deny(res,422,'Confirm payment review');
   const result=reviewPaymentClaim(db,{id:d.id,decision:d.decision,reason:d.reason,bankReference:d.bankReference,actor,seal,unseal});
   log(result.registrationId,'v2_payment_claim_reviewed',String(result.id)+':'+result.state,actor);return send(res,200,result);
  }
  return deny(res,404,'Unknown finance endpoint');
 }
 if(req.url.startsWith('/api/admin/v2/documents')){
  if(!adminRole(req,['owner']))return deny(res);migrateParticipantAccess(db);migrateDocuments(db);
  const actor=adminSession(req).email;
  if(req.method==='GET'&&req.url==='/api/admin/v2/documents'){
   const pending=db.prepare("SELECT d.id,d.registration_id,d.uploaded_at,d.media_type,d.byte_count,q.label,q.kind,q.expiry_required,r.reference FROM v2_documents d JOIN v2_document_requirements q ON q.id=d.requirement_id AND q.registration_id=d.registration_id JOIN registrations r ON r.id=d.registration_id WHERE d.status='Pending' ORDER BY d.id LIMIT 500").all();
   return send(res,200,{types:documentTypes,pending});
  }
  if(req.method==='POST'&&req.url==='/api/admin/v2/documents/checklist'){
   const d=await body(req);if(!Number.isSafeInteger(d.registrationId))return deny(res,422,'Invalid participant');
   return send(res,200,{requirements:documentChecklist(db,d.registrationId,unseal)});
  }
  if(req.method==='POST'&&req.url==='/api/admin/v2/documents/requirements'){
   const d=await body(req);
   if(d.confirm!==true||!Array.isArray(d.ids)||!d.ids.length||d.ids.length>1000||new Set(d.ids).size!==d.ids.length)return deny(res,422,'Confirm participant selection');
   db.exec('BEGIN IMMEDIATE');
   try{
    for(const id of d.ids){setDocumentRequirement(db,{registrationId:id,kind:d.kind,label:d.label,required:d.required,expiryRequired:d.expiryRequired});log(id,'v2_document_requirement_changed',String(d.kind),actor);}
    db.exec('COMMIT');return send(res,200,{updated:d.ids.length});
   }catch(e){db.exec('ROLLBACK');return deny(res,422,'Invalid document requirement; no changes saved');}
  }
  if(req.method==='POST'&&req.url==='/api/admin/v2/documents/review'){
   const d=await body(req);if(d.confirm!==true)return deny(res,422,'Confirm review');
   const result=reviewDocument(db,{id:d.id,decision:d.decision,expiry:d.expiry,reason:d.reason,actor,seal});
   log(result.registrationId,'v2_document_reviewed',String(result.id)+':'+result.status,actor);
   return send(res,200,result);
  }
  if(req.method==='GET'&&/^\/api\/admin\/v2\/documents\/[1-9][0-9]{0,9}\/download$/.test(req.url)){
   const id=Number(req.url.split('/').at(-2));const row=db.prepare('SELECT * FROM v2_documents WHERE id=?').get(id);
   if(!row)return deny(res,404,'Document not found');
   log(row.registration_id,'v2_document_downloaded',String(id),actor);return sendPrivateDocument(res,row);
  }
  return deny(res,404,'Unknown document endpoint');
 }
 if(req.url==='/api/admin/v2/profile-requests'&&['GET','POST'].includes(req.method)){
  if(!adminRole(req,['owner']))return deny(res);migrateParticipantAccess(db);
  if(req.method==='GET'){
   const rows=db.prepare("SELECT q.*,r.reference,r.encrypted_data,r.status,a.label_encrypted,a.kind,a.active FROM v2_profile_requests q JOIN registrations r ON r.id=q.registration_id JOIN v2_access_accounts a ON a.id=q.account_id AND a.registration_id=q.registration_id WHERE q.state='Pending' ORDER BY q.id LIMIT 500").all();
   return send(res,200,{requests:rows.map(q=>{const values=unseal(q.encrypted_data),patch=unseal(q.encrypted_patch);return {id:q.id,reference:q.reference,name:[values.F,values.G].filter(Boolean).join(' '),label:unseal(q.label_encrypted).label,kind:q.kind,active:Boolean(q.active),status:q.status,createdAt:q.created_at,stale:hash(q.encrypted_data)!==q.base_revision,patch,current:Object.fromEntries(Object.keys(patch).map(k=>[k,values[k]??'']))};})});
  }
  const d=await body(req);if(!Number.isSafeInteger(d.id)||!['accept','reject'].includes(d.action)||d.confirm!==true)return deny(res,422,'Explicit review confirmation required');
  db.exec('BEGIN IMMEDIATE');
  try{
   const q=db.prepare("SELECT q.*,a.active FROM v2_profile_requests q JOIN v2_access_accounts a ON a.id=q.account_id AND a.registration_id=q.registration_id WHERE q.id=? AND q.state='Pending'").get(d.id);
   if(!q)throw Error('Request not found');
   const row=db.prepare('SELECT * FROM registrations WHERE id=?').get(q.registration_id);
   if(!row)throw Error('Participant missing');
   if(d.action==='accept'){
    if(!q.active||hash(row.encrypted_data)!==q.base_revision)throw Error('Stale or revoked request');
    const patch=unseal(q.encrypted_patch);
    if(!Object.keys(patch).length||Object.entries(patch).some(([k,v])=>!editableProfileFields.includes(k)||typeof v!=='string'||v.length>300))throw Error('Invalid stored patch');
    let values=unseal(row.encrypted_data);
    if(row.status!=='Draft'&&row.status!=='Needs correction'&&Object.keys(patch).some(k=>!k.startsWith('extra.')))values=reopenRegistration(row,adminSession(req).email,false);
    db.prepare('UPDATE registrations SET encrypted_data=?,updated_at=? WHERE id=?').run(seal({...values,...patch}),stamp(),row.id);
   }
   const state=d.action==='accept'?'Accepted':'Rejected';
   db.prepare('UPDATE v2_profile_requests SET state=? WHERE id=?').run(state,q.id);
   log(row.id,'v2_profile_'+state.toLowerCase(),String(q.id),adminSession(req).email);
   db.exec('COMMIT');return send(res,200,{state});
  }catch(e){db.exec('ROLLBACK');return deny(res,409,'Request cannot be resolved. Refresh the queue; stale or revoked requests must be rejected and resubmitted.');}
 }
 if(req.url==='/api/admin/v2/access'&&['GET','POST'].includes(req.method)){
  if(!adminRole(req,['owner']))return deny(res);migrateParticipantAccess(db);
  if(req.method==='GET'){
   const accounts=db.prepare('SELECT a.id,a.registration_id,a.kind,a.active,a.created_at,a.label_encrypted,a.password_hash IS NOT NULL AS activated,r.reference FROM v2_access_accounts a JOIN registrations r ON r.id=a.registration_id ORDER BY a.id DESC').all().map(a=>({id:a.id,registrationId:a.registration_id,kind:a.kind,active:a.active,createdAt:a.created_at,activated:a.activated,reference:a.reference,label:unseal(a.label_encrypted).label}));
   return send(res,200,{accounts});
  }
  const d=await body(req),actor=adminSession(req).email;
  try{
   if(d.action==='revoke'){if(d.confirm!==true)return deny(res,422,'Confirmation required');const revoked=revokeAccount(db,d.accountId);log(null,'v2_access_revoked',String(d.accountId),actor);return send(res,200,{revoked});}
   if(d.action!=='invite')return deny(res,422,'Invalid action');
   const result=issueInvitation(db,{registrationId:d.registrationId,kind:d.kind,label:d.label,actor,seal,unseal,confirmed:d.confirm});
   log(d.registrationId,'v2_access_invited',String(result.accountId),actor);
   return send(res,201,result);
  }catch{return deny(res,422,'Invalid account or invitation; verify identity and guardian authority first');}
 }
 if(req.method==='GET'&&req.url==='/api/admin/v2/imports'){
  if(!adminRole(req,['owner']))return deny(res);
  migrateParticipantLedger(db);
  const batches=db.prepare(`SELECT b.id,b.source,b.created_at,b.created_by,COUNT(r.id) AS row_count,
  SUM(CASE WHEN r.state='Pending' THEN 1 ELSE 0 END) AS pending_count
  FROM v2_import_batches b LEFT JOIN v2_import_rows r ON r.batch_id=b.id GROUP BY b.id ORDER BY b.id DESC LIMIT 100`).all();
  return send(res,200,{batches});
 }
 if(req.method==='POST'&&/^\/api\/admin\/v2\/imports\/(youth|adult|solidarity)$/.test(req.url)){
  if(!adminRole(req,['owner']))return deny(res);
  if(req.headers['content-type']!=='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')return deny(res,415,'Upload an XLSX workbook');
  if(v2ImportBusy)return deny(res,409,'Another workbook import is in progress');
  v2ImportBusy=true;
  try{
   const source=req.url.split('/').pop();
   const parsed=await parseV2Workbook(req,source);
   migrateParticipantLedger(db);
   const result=stageImport(db,seal,{source,digest:parsed.summary.digest,rows:parsed.rows,actor:adminSession(req).email});
   return send(res,result.repeated?200:201,{...result,summary:parsed.summary,stagedOnly:true});
  }finally{v2ImportBusy=false;}
 }

 if(req.method==='POST'&&req.url==='/api/admin/v2/review/bulk'){
  if(!adminRole(req,['owner']))return deny(res);
  const d=await body(req);migrateParticipantLedger(db);
  if(!['preview','apply'].includes(d.mode))return deny(res,422,'Invalid mode');
  const build=()=>{
   const records=db.prepare('SELECT id,reference,status,encrypted_data FROM registrations').all().map(r=>({...r,values:unseal(r.encrypted_data)}));
   const pending=db.prepare("SELECT r.id,r.row_number,r.encrypted_source,b.source FROM v2_import_rows r JOIN v2_import_batches b ON b.id=r.batch_id WHERE r.state='Pending' ORDER BY r.id LIMIT 500").all();
   return pending.flatMap(r=>{const m=safeBulkCandidate(r.source,unseal(r.encrypted_source),records);if(!m)return [];const target=records.find(t=>t.id===m.registrationId);const proposal=automaticPatch(r.source,unseal(r.encrypted_source),target.values,fieldMap,{draft:target.status==='Draft'});return [{rowId:r.id,source:r.source,rowNumber:r.row_number,...m,patchKeys:Object.keys(proposal.patch),reviewCount:proposal.review.length,revision:crypto.createHash('sha256').update(target.encrypted_data).digest('hex')}];});
  };
  const signature=rows=>crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  if(d.mode==='preview'){const rows=build();return send(res,200,{rows,signature:signature(rows)});}
  if(d.confirm!==true||typeof d.signature!=='string')return deny(res,422,'Confirm the preview');
  db.exec('BEGIN IMMEDIATE');
  try{
   const rows=build();
   if(signature(rows)!==d.signature){db.exec('ROLLBACK');return deny(res,409,'Candidates changed; refresh preview');}
   for(const r of rows){
    const target=db.prepare('SELECT * FROM registrations WHERE id=?').get(r.registrationId);
    const sourceRow=db.prepare('SELECT encrypted_source FROM v2_import_rows WHERE id=?').get(r.rowId);
    const values=unseal(target.encrypted_data);
    const proposal=automaticPatch(r.source,unseal(sourceRow.encrypted_source),values,fieldMap,{draft:target.status==='Draft'});
    if(Object.keys(proposal.patch).length)db.prepare('UPDATE registrations SET encrypted_data=?,updated_at=? WHERE id=?').run(seal({...values,...proposal.patch}),stamp(),target.id);
    db.prepare("UPDATE v2_import_rows SET state='Linked',registration_id=? WHERE id=? AND state='Pending'").run(r.registrationId,r.rowId);
    log(r.registrationId,'v2_import_bulk_link',String(r.rowId)+'; populated '+Object.keys(proposal.patch).join(',')+'; review '+proposal.review.length,adminSession(req).email);
   }
   db.exec('COMMIT');return send(res,200,{linked:rows.length});
  }catch(e){db.exec('ROLLBACK');return deny(res,422,'Bulk reconciliation failed; no changes made');}
 }
 if(req.method==='GET'&&req.url==='/api/admin/v2/review/queue'){
  if(!adminRole(req,['owner']))return deny(res);
  migrateParticipantLedger(db);
  const pending=db.prepare("SELECT r.id,r.row_number,r.encrypted_source,b.source FROM v2_import_rows r JOIN v2_import_batches b ON b.id=r.batch_id WHERE r.state='Pending' ORDER BY r.id LIMIT 500").all();
  return send(res,200,{rows:pending.map(r=>{const raw=unseal(r.encrypted_source);const v=reviewRow(r.source,raw,[]);return {id:r.id,source:r.source,rowNumber:r.row_number,firstName:v.fields.find(f=>f.key==='F')?.value||'',lastName:v.fields.find(f=>f.key==='G')?.value||''};})});
 }
 if(req.method==='POST'&&req.url==='/api/admin/v2/review/detail'){
  if(!adminRole(req,['owner']))return deny(res);
  const d=await body(req);migrateParticipantLedger(db);
  const row=db.prepare("SELECT r.*,b.source FROM v2_import_rows r JOIN v2_import_batches b ON b.id=r.batch_id WHERE r.id=? AND r.state='Pending'").get(Number(d.rowId));
  if(!row)return deny(res,404,'Pending row not found');
  const records=db.prepare('SELECT id,reference,status,encrypted_data FROM registrations').all().map(r=>({...r,values:unseal(r.encrypted_data)}));
  const review=reviewRow(row.source,unseal(row.encrypted_source),records);
  log(null,'v2_import_review_view',String(row.id),adminSession(req).email);
  return send(res,200,{id:row.id,source:row.source,...review,records:review.matches.map(m=>{const r=records.find(x=>x.id===m.id);return {...m,values:Object.fromEntries(review.fields.filter(f=>Object.hasOwn(r.values,f.key)).map(f=>[f.key,r.values[f.key]]))};})});
 }
 if(req.method==='POST'&&req.url==='/api/admin/v2/review/resolve'){
  if(!adminRole(req,['owner']))return deny(res);
  const d=await body(req);migrateParticipantLedger(db);
  if(!Number.isSafeInteger(d.rowId)||!['link','create','ignore'].includes(d.action)||d.confirm!==true)return deny(res,422,'Explicit review confirmation required');
  const actor=adminSession(req).email,now=stamp();
  db.exec('BEGIN IMMEDIATE');
  try{
   const row=db.prepare("SELECT r.*,b.source FROM v2_import_rows r JOIN v2_import_batches b ON b.id=r.batch_id WHERE r.id=? AND r.state='Pending'").get(d.rowId);
   if(!row)throw Error('Pending row not found');
   if(d.action==='ignore'){
    if(typeof d.reason!=='string'||!d.reason.trim()||d.reason.length>300)throw Error('Reason required');
    db.prepare("UPDATE v2_import_rows SET state='Ignored' WHERE id=?").run(row.id);
    db.prepare('UPDATE v2_import_rows SET encrypted_source=? WHERE id=?').run(seal({...unseal(row.encrypted_source),_review_reason:d.reason.trim()}),row.id);
    log(null,'v2_import_ignored',String(row.id),actor);
    db.exec('COMMIT');return send(res,200,{state:'Ignored'});
   }
   const records=db.prepare('SELECT id,reference,status,encrypted_data FROM registrations').all().map(r=>({...r,values:unseal(r.encrypted_data)}));
   const review=reviewRow(row.source,unseal(row.encrypted_source),records);
   let id;
   if(d.action==='link'){
    const target=records.find(r=>r.id===d.registrationId);
    if(!target||!review.matches.some(m=>m.id===target.id))throw Error('Select a suggested candidate');
    const patch=selectedPatch(review,d.keys||[],target.values,fieldMap);
    // Submitted Poland answers stay immutable; supplementary data may be added.
    if(target.status!=='Draft'&&Object.keys(patch).some(k=>!k.startsWith('extra.')))throw Error('Submitted Poland fields must use the existing correction workflow');
    if(Object.keys(patch).length){
     db.prepare('UPDATE registrations SET encrypted_data=?,updated_at=? WHERE id=?').run(seal({...target.values,...patch}),now,target.id);
    }
    id=target.id;
   }else{
    if(review.matches.length)throw Error('Possible duplicate: review existing candidates first');
    const {firstName,lastName,identificationNumber,dob,role}=d;
    if(![firstName,lastName].every(v=>typeof v==='string'&&v.trim()&&v.length<=150)||!validIdentificationNumber(identificationNumber)||!validCalendarDate(dob)||dob<'1900-01-01'||dob>'2027-07-30'||!roles.includes(role))throw Error('Verified name, ID, birth date and role required');
    if(db.prepare('SELECT registration_id FROM participant_identity WHERE identity_hash=?').get(identityHash(identificationNumber)))throw Error('Identity already registered');
    const values={A:role,F:firstName.trim(),G:lastName.trim(),S:identificationNumber.trim(),M:dob};
    const patch=selectedPatch(review,d.keys||[],values,fieldMap);
    const reference='WSJ-'+crypto.randomBytes(7).toString('hex').toUpperCase();
    const result=db.prepare('INSERT INTO registrations(reference,resume_hash,resume_expires,status,encrypted_data,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(reference,hash(crypto.randomBytes(32).toString('hex')),now,'Draft',seal({...values,...patch}),now,now);
    id=Number(result.lastInsertRowid);
    if(!ensureIdentity(id,values.S))throw Error('Identity conflict');
   }
   db.prepare("UPDATE v2_import_rows SET state='Linked',registration_id=? WHERE id=?").run(id,row.id);
   log(id,'v2_import_'+d.action,String(row.id),actor);
   db.exec('COMMIT');return send(res,200,{state:'Linked',registrationId:id});
  }catch(e){db.exec('ROLLBACK');return deny(res,422,'Unable to resolve row. Check duplicate candidates, required identity fields and selected values.');}
 }
 if(req.url==='/api/admin/v2/ledger'&&req.method==='GET'){
  if(!adminRole(req,['owner']))return deny(res);
  migrateParticipantLedger(db);
  return send(res,200,{participants:listParticipantLedger(db,unseal)});
 }
 if(req.url==='/api/admin/v2/status/bulk'&&req.method==='POST'){
  if(!adminRole(req,['owner']))return deny(res);
  const d=await body(req);if(d.confirm!==true)return deny(res,422,'Explicit confirmation required');
  migrateParticipantLedger(db);
  try{return send(res,200,bulkParticipantStatus(db,{ids:d.ids,selection:d.selection,attendance:d.attendance,actor:adminSession(req).email}));}
  catch(e){return deny(res,422,'Bulk decision rejected; no records changed. Check selection and attendance compatibility.');}
 }
 if(req.url==='/api/admin/v2/status'&&req.method==='POST'){
  if(!adminRole(req,['owner']))return deny(res);
  const d=await body(req);
  migrateParticipantLedger(db);
  if(!Number.isSafeInteger(d.registrationId)||!['Pending','Approved','Waiting list','Declined'].includes(d.selection)||!['Unconfirmed','Confirmed','Withdrawn','Cancelled'].includes(d.attendance)||(d.attendance==='Confirmed'&&d.selection!=='Approved'))return deny(res,422,'Invalid status combination');
  if(!db.prepare('SELECT id FROM registrations WHERE id=?').get(d.registrationId))return deny(res,404,'Registration not found');
  return send(res,200,setParticipantStatus(db,{registrationId:d.registrationId,selection:d.selection,attendance:d.attendance,actor:adminSession(req).email}));
 }

 if(req.method==='GET'&&req.url==='/api/admin/form-fields')return send(res,200,{fields:publicSchema.flatMap(s=>s.questions.map(q=>({section:s.section,column:q.column,label:q.label,original:fieldMap[q.column]?.field,kind:fieldMap[q.column]?.type})))});
 if(req.method==='POST'&&req.url==='/api/admin/form-fields'){if(!adminRole(req,['owner']))return deny(res);const dat=await body(req);if(!fieldMap[dat.column]||typeof dat.label!=='string'||!dat.label.trim()||dat.label.length>150)return deny(res,422,'Invalid field or label');db.prepare('INSERT INTO field_overrides(column_id,label) VALUES(?,?) ON CONFLICT(column_id) DO UPDATE SET label=excluded.label').run(dat.column,dat.label.trim());log(null,'label_updated',dat.column,adminSession(req)?.email||'');return send(res,200,{saved:true});}
 if(req.method==='GET'&&req.url==='/api/admin/me')return send(res,200,{user:adminSession(req)});
 if(req.method==='GET'&&req.url==='/api/admin/users'){if(!adminRole(req,['owner']))return deny(res);return send(res,200,{users:db.prepare('SELECT id,email,role,active,created_at FROM cmt_users ORDER BY id').all()});}
 if(req.method==='POST'&&req.url==='/api/admin/users'){if(!adminRole(req,['owner']))return deny(res);const d=await body(req);const email=String(d.email||'').trim().toLowerCase();if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||!['owner','reviewer','medical','exporter'].includes(d.role)||String(d.password||'').length<14)return deny(res,422,'Valid email, role and password of 14+ characters required');try{db.prepare('INSERT INTO cmt_users(email,password_hash,role,created_at) VALUES (?,?,?,?)').run(email,passwordHash(d.password),d.role,stamp());log(null,'cmt_user_created',email,adminSession(req)?.email||'');return send(res,201,{created:true});}catch{return deny(res,409,'Email already exists');}}
 if(req.method==='POST'&&req.url==='/api/admin/users/manage'){
  if(!adminRole(req,['owner']))return deny(res);
  const input=await body(req),target=Number(input.id);
  if(!Number.isSafeInteger(target)||target<1)return deny(res,422,'Valid CMT user ID required');
  const user=db.prepare('SELECT id,email,role,active FROM cmt_users WHERE id=?').get(target);
  if(!user)return deny(res,404,'CMT user not found');
  const session=adminSession(req);
  const role=input.role===undefined?user.role:input.role;
  const active=input.active===undefined?Boolean(user.active):input.active;
  if(!['owner','reviewer','medical','exporter'].includes(role)||typeof active!=='boolean')return deny(res,422,'Invalid account role or status');
  if(user.id===session.id&&(role!=='owner'||!active))return deny(res,422,'You cannot remove your own owner access');
  if(role===user.role&&active===Boolean(user.active)&&!input.password)return send(res,200,{updated:false,unchanged:true});
  const activeOwners=db.prepare("SELECT count(*) AS n FROM cmt_users WHERE role='owner' AND active=1").get().n;
  if(user.role==='owner'&&user.active&&(!active||role!=='owner')&&activeOwners<=1)return deny(res,422,'The last active owner cannot be removed');
  if(input.password!==undefined&&(typeof input.password!=='string'||input.password.length<14||input.password.length>256))return deny(res,422,'New password must be 14 to 256 characters');
  db.exec('BEGIN IMMEDIATE');
  try{
   if(input.password)db.prepare('UPDATE cmt_users SET password_hash=?,role=?,active=? WHERE id=?').run(passwordHash(input.password),role,active?1:0,user.id);
   else db.prepare('UPDATE cmt_users SET role=?,active=? WHERE id=?').run(role,active?1:0,user.id);
   db.prepare('DELETE FROM cmt_sessions WHERE user_id=?').run(user.id);
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  log(null,'cmt_user_updated',user.email+':role='+role+':active='+active,session.email);
  return send(res,200,{updated:true});
 }
 if(req.method==='POST'&&req.url==='/api/admin/registrations/delete'){
  if(!adminRole(req,['owner']))return deny(res);
  const input=await body(req);
  const refs=input.references;
  if(!Array.isArray(refs)||refs.length<1||refs.length>200||!refs.every(r=>typeof r==='string'&&/^WSJ-[A-F0-9]{14}$/.test(r))||new Set(refs).size!==refs.length)return deny(res,422,'Select 1 to 200 unique registration references.');
  if(input.confirm!=='DELETE '+refs.length+' REGISTRATIONS'||input.reason!=='test-data-cleanup')return deny(res,422,'Explicit deletion confirmation and reason required.');
  const placeholders=refs.map(()=>'?').join(',');
  const rows=db.prepare('SELECT id,reference,status FROM registrations WHERE reference IN ('+placeholders+')').all(...refs);
  if(rows.length!==refs.length)return deny(res,409,'Some selected registration references no longer exist. Refresh the list.');
  const admin=adminSession(req);
  db.exec('BEGIN IMMEDIATE');
  try{
   for(const row of rows){
    db.prepare('DELETE FROM registration_numbers WHERE registration_id=?').run(row.id);
    db.prepare('DELETE FROM participant_identity WHERE registration_id=?').run(row.id);
    db.prepare('DELETE FROM consent_records WHERE registration_id=?').run(row.id);
    db.prepare('DELETE FROM registration_amendments WHERE registration_id=?').run(row.id);
    db.prepare('DELETE FROM recovery_email WHERE registration_id=?').run(row.id);
    db.prepare('DELETE FROM audit WHERE registration_id=?').run(row.id);
    db.prepare('DELETE FROM registrations WHERE id=?').run(row.id);
   }
   db.prepare('INSERT INTO deletion_audit(deleted_at,actor,record_count,reason) VALUES (?,?,?,?)').run(stamp(),admin.email,rows.length,'owner-confirmed-test-data-cleanup');
   db.exec('COMMIT');
  }catch(err){db.exec('ROLLBACK');throw err;}
  log(null,'registrations_deleted',String(rows.length),admin.email);
  return send(res,200,{deleted:rows.length,warning:'Deleted records and consent evidence cannot be recovered except from a protected backup.'});
 }
 if(req.method==='GET'&&req.url==='/api/admin/troops')return send(res,200,{troops:activeTroops()});
 if(req.method==='POST'&&req.url==='/api/admin/troops'){
  if(!adminRole(req,['owner','reviewer']))return deny(res);
  const d=await body(req);if(!Array.isArray(d.troops)||d.troops.length>100||d.troops.some(x=>typeof x!=='string'||!x.trim()||x.length>100))return deny(res,422,'Supply up to 100 approved troop names.');
  const names=[...new Set(d.troops.map(x=>x.trim()))];db.prepare("INSERT INTO portal_settings(setting_key,setting_value) VALUES ('troop_names',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value").run(JSON.stringify(names));log(null,'troop_list_updated',String(names.length),adminSession(req)?.email||'');return send(res,200,{troops:names});
 }

 if(req.method==='GET'&&req.url==='/api/admin/roster'){
  if(!adminRole(req,['owner','reviewer']))return deny(res);
  const indexed=new Map(db.prepare('SELECT number_hash,registration_id FROM registration_numbers').all().map(x=>[x.number_hash,x.registration_id]));
  const registry=new Map(db.prepare('SELECT id,reference,status FROM registrations').all().map(x=>[x.id,x]));
  const identities=new Map(db.prepare('SELECT identity_hash,registration_id FROM participant_identity').all().map(x=>[x.identity_hash,x.registration_id]));
  const records=db.prepare('SELECT identity_hash,encrypted_entry,imported_at FROM expected_participants ORDER BY imported_at,identity_hash').all();
  return send(res,200,{records:records.map(row=>{
   const v=unseal(row.encrypted_entry);
   const id=v.identificationHash?identities.get(v.identificationHash):identities.get(row.identity_hash);
   const num=v.jamboreeNumber?indexed.get(jamboreeHash(v.jamboreeNumber)):null;
   const conflict=Boolean(id&&num&&id!==num);
   const match=conflict?null:registry.get(id||num);
   const hasIdentifier=Boolean(v.identificationHash||v.jamboreeNumber||(v.maskedId&&v.maskedId!=='Not supplied'));
   return {name:v.name,role:v.role,troop:v.troop,jamboreeNumber:v.jamboreeNumber||'',maskedId:v.maskedId||'Not supplied',status:conflict?'Conflict':match?.status||(hasIdentifier?'Outstanding':'Missing identifiers'),reference:match?.reference||null,matchMethod:conflict?'conflict':match?(id&&num?'both':id?'identity':'jamboree-number'):hasIdentifier?'unmatched':'missing-identifiers'};
  })});
 }
 if(req.method==='POST'&&req.url==='/api/admin/roster'){
  if(!adminRole(req,['owner','reviewer']))return deny(res);
  const d=await body(req);
  if(!Array.isArray(d.records)||d.records.length<1||d.records.length>500)return deny(res,422,'Import between 1 and 500 expected participants per batch.');
  const mode=d.mode||'append';if(!['append','replace'].includes(mode))return deny(res,422,'Invalid roster import mode');
  if(mode==='replace'&&!adminRole(req,['owner']))return deny(res);
  const entries=[],seen=new Set(),seenNumbers=new Set();
  for(const item of d.records){
   if(!item||typeof item!=='object'||Array.isArray(item))return deny(res,422,'Invalid roster row');
   const id=normalizedId(item.identificationNumber),name=String(item.name||'').trim(),roleInput=String(item.role||'Youth Participants').trim(),role=roleInput==='Troop Scouter / Assistant Troop Scouters'?'Adult Patrol Leaders':roleInput,troop=String(item.troop||'').trim();
   const number=normalizeJamboreeNumber(item.jamboreeNumber);
   if((String(item.identificationNumber||'').trim()&&!validIdentificationNumber(String(item.identificationNumber)))||!validJamboreeNumber(number)||name.length<2||name.length>150||troop.length>100||!roles.includes(role))return deny(res,422,'Each roster row needs a participant name, valid role, and optional national ID and Jamboree Number.');
   const digest=id?identityHash(id):number?jamboreeHash(number):crypto.createHmac('sha256',IDENTITY_KEY).update('name-only:'+name.toUpperCase().replace(/\s+/g,' ')+':'+role+':'+troop).digest('hex');
   if(seen.has(digest)||(mode==='replace'&&number&&seenNumbers.has(number)))return deny(res,422,'Duplicate roster identity or number within this import.');seen.add(digest);if(number)seenNumbers.add(number);
   entries.push({digest,name,role,troop,jamboreeNumber:number,identificationHash:id?identityHash(id):'',maskedId:id?'***'+id.slice(-4):'Not supplied',matchMethod:id?'identity':number?'jamboree-number':'name-only'});
  }
  const identities=new Map(db.prepare('SELECT identity_hash,registration_id FROM participant_identity').all().map(x=>[x.identity_hash,x.registration_id]));
  const numbers=new Map(db.prepare('SELECT number_hash,registration_id FROM registration_numbers').all().map(x=>[x.number_hash,x.registration_id]));
  const registry=db.prepare('SELECT id,reference,status FROM registrations ORDER BY id').all();
  const byId=new Map(registry.map(x=>[x.id,x]));
  const claims=new Map();
  for(const e of entries){
   const id=identities.get(e.identificationHash),num=e.jamboreeNumber?numbers.get(jamboreeHash(e.jamboreeNumber)):null;
   for(const key of new Set([id,num].filter(Boolean)))claims.set(key,(claims.get(key)||0)+1);
  }
  const matched=new Set(), candidates=new Set(), summary={total:entries.length,both:0,identity:0,jamboreeNumber:0,outstanding:0,missingIdentifiers:0,conflict:0};
  const rows=entries.map(e=>{
   const id=identities.get(e.identificationHash),num=e.jamboreeNumber?numbers.get(jamboreeHash(e.jamboreeNumber)):null;
   if(id)candidates.add(id);if(num)candidates.add(num);
   const conflict=Boolean(id&&num&&id!==num)||Boolean([id,num].some(key=>key&&claims.get(key)>1));
   const method=conflict?'conflict':id&&num?'both':id?'identity':num?'jamboreeNumber':e.identificationHash||e.jamboreeNumber?'outstanding':'missingIdentifiers';
   summary[method]++;
   const registration=conflict?null:byId.get(id||num);
   if(registration)matched.add(registration.id);
   return {name:e.name,jamboreeNumber:e.jamboreeNumber,method,status:registration?.status||method,reference:registration?.reference||null};
  });
  const outside=registry.filter(x=>!candidates.has(x.id)).map(({reference,status})=>({reference,status}));
  const old=db.prepare('SELECT identity_hash,imported_at FROM expected_participants ORDER BY identity_hash').all();
  const token=crypto.createHmac('sha256',IDENTITY_KEY).update(JSON.stringify({mode,entries,rows,outside,old})).digest('hex');
  if(d.preview===true)return send(res,200,{summary,rows,outside,previousCount:old.length,token});
  if(mode==='replace'&&(d.confirmation!=='REPLACE ROSTER'||d.token!==token))return deny(res,409,'Preview the current roster and confirm replacement again.');
  if(mode==='replace'&&(summary.conflict||summary.missingIdentifiers))return deny(res,422,'Resolve conflicting matches or missing identifiers before replacing the roster.');
  db.exec('BEGIN IMMEDIATE');
  try{
   if(mode==='replace')db.prepare('DELETE FROM expected_participants').run();
   for(const e of entries)db.prepare('INSERT INTO expected_participants(identity_hash,encrypted_entry,imported_at) VALUES (?,?,?) ON CONFLICT(identity_hash) DO UPDATE SET encrypted_entry=excluded.encrypted_entry,imported_at=excluded.imported_at').run(e.digest,seal({name:e.name,role:e.role,troop:e.troop,jamboreeNumber:e.jamboreeNumber,identificationHash:e.identificationHash,maskedId:e.maskedId,matchMethod:e.matchMethod}),stamp());
   db.exec('COMMIT');
  }catch(err){db.exec('ROLLBACK');throw err;}
  log(null,mode==='replace'?'roster_replaced':'roster_batch_imported',String(entries.length),adminSession(req)?.email||'');
  return send(res,200,{imported:entries.length});
 }
 if(req.method==='GET'&&req.url==='/api/admin/patrols')return send(res,200,{patrols:activePatrols()});
 if(req.method==='POST'&&req.url==='/api/admin/patrols'){if(!adminRole(req,['owner','reviewer']))return deny(res);const dat=await body(req);if(!roles.includes(dat.role)||!Array.isArray(dat.names)||dat.names.length>100||!dat.names.every(x=>typeof x==='string'&&x.trim().length>0&&x.length<100))return deny(res,422,'Invalid role or patrol list');const p=activePatrols();p[dat.role]=[...new Set(dat.names.map(x=>x.trim()))];savePatrols(p);log(null,'patrols_updated',dat.role,adminSession(req)?.email||'');return send(res,200,{patrols:p});}
 if(req.method==='GET'&&req.url==='/api/admin/list'){
  const rows=db.prepare('SELECT id,reference,status,encrypted_data,created_at,updated_at,submitted_at FROM registrations ORDER BY id DESC').all();
  return send(res,200,{records:rows.map(r=>{const v=unseal(r.encrypted_data);return {reference:r.reference,status:r.status,name:[v.F,v.G].filter(Boolean).join(' '),jamboreeNumber:v['form_only.jamboree_number']||'',role:v.A,troop:v['form_only.troop_name']||'',patrol:v.E||'',allocation:travelValues(v),passportPending:v['form_only.passport_pending']===true||v['form_only.sa_passport_pending']===true,travelPassportChoice:v['form_only.same_travel_passport']||'',polandPassportCountry:v.CB||'',saPassportCountry:v['form_only.same_travel_passport']==='No'?v['form_only.sa_passport_country']||'':v.CB||'',visa:v['form_only.visa_unsure']===true?'CMT review required':v.CC||'',created:r.created_at,updated:r.updated_at,missing:validateAll(normalize(v)).length};})});
 }
 if(req.url==='/api/admin/allocations'&&req.method==='POST'){
  const actor=adminSession(req);if(actor?.role!=='owner')return deny(res);
  const dat=await body(req),refs=dat.references,mode=dat.mode,patch=dat.values;
  const allowed={patrol:['E'],arrival:['CY','DD','DE','DF','DG','DH'],departure:['DJ','DK','DL','DM','DN']};
  if(!Object.hasOwn(allowed,mode)||!Array.isArray(refs)||!refs.length||refs.length>500||new Set(refs).size!==refs.length||refs.some(x=>typeof x!=='string'||!/^WSJ-[A-Z0-9-]{6,80}$/.test(x))||dat.confirm!==true||!patch||typeof patch!=='object'||Array.isArray(patch)||!Object.keys(patch).length)return deny(res,422,'Select a batch, choose allocation fields and confirm.');
  for(const [k,v] of Object.entries(patch)){
   if(!allowed[mode].includes(k)||typeof v!=='string'||v.length>=200||(k!=='E'&&(!validTravel(k,v)||(fieldMap[k]?.options?.length&&v&&!fieldMap[k].options.some(o=>o.label===v)))))return deny(res,422,'Invalid allocation field: '+k);
  }
  if(mode==='patrol'&&!patch.E?.trim()&&dat.clear!==true)return deny(res,422,'Enter a Patrol ID or explicitly clear the allocation.');
  const updated=[],unchanged=[];
  db.exec('BEGIN IMMEDIATE');
  try{
   const rows=refs.map(getRow);if(rows.some(r=>!r)){db.exec('ROLLBACK');return deny(res,409,'One or more registrations no longer exist. Reload the list.');}
   for(const r of rows){
    const raw=unseal(r.encrypted_data),next={...raw,...patch};
    if(Object.keys(patch).every(k=>String(raw[k]||'')===patch[k])){unchanged.push(r.reference);continue;}
    db.prepare('UPDATE registrations SET encrypted_data=?,updated_at=? WHERE id=?').run(seal(next),stamp(),r.id);
    log(r.id,'bulk_'+mode+'_allocation',Object.keys(patch).join(','),actor.email);updated.push(r.reference);
   }
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return send(res,200,{updated,unchanged});
 }
 if(req.url==='/api/admin/travel'&&req.method==='GET'){
  if(!adminRole(req,['owner','reviewer','exporter']))return deny(res);
  return send(res,200,{values:travelDefaults(),fields:travelColumns.map(c=>({column:c,label:fieldMap[c]?.label||c,options:(fieldMap[c]?.options||[]).map(o=>o.label)}))});
 }
 if(req.url==='/api/admin/travel'&&req.method==='POST'){
  if(!adminRole(req,['owner']))return deny(res);
  const dat=await body(req),v=dat.values;
  if(!v||Array.isArray(v)||typeof v!=='object'||Object.keys(v).some(c=>!travelColumns.includes(c)||!validTravel(c,v[c])))return deny(res,422,'Invalid travel configuration');
  const next={...travelDefaults(),...v};
  db.exec('BEGIN IMMEDIATE');
  try{
   db.prepare("INSERT INTO portal_settings(setting_key,setting_value) VALUES ('contingent_travel',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value").run(JSON.stringify(next));
   db.prepare("UPDATE registrations SET updated_at=? WHERE status='Approved'").run(stamp());
   log(null,'contingent_travel_updated',Object.keys(v).join(','),adminSession(req).email);db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return send(res,200,{values:next});
 }
 if(req.method==='POST'&&req.url==='/api/admin/edit-fields'){
  if(!adminRole(req,['owner']))return deny(res);
  const dat=await body(req),r=getRow(dat.reference);if(!r)return deny(res,404,'Record not found');
  if(dat.revision!==cmtRevision(r))return deny(res,409,'Registration changed. Reload the record before editing.');
  const original=unseal(r.encrypted_data),allowed=new Map(cmtEditableFields(original).map(f=>[f.key,f]));
  if(!dat.values||Array.isArray(dat.values)||typeof dat.values!=='object'||Object.keys(dat.values).length>270)return deny(res,422,'Invalid field changes');
  const patch={};for(const [k,val] of Object.entries(dat.values)){
   const f=allowed.get(k);if(!f)return deny(res,422,'Field is not editable: '+k);
   if(f.boolean?typeof val!=='boolean':typeof val!=='string'||val.length>3000)return deny(res,422,'Invalid answer for '+f.label);
   if(f.choices&&val!==''&&!f.choices.includes(val)&&val!==original[k])return deny(res,422,'Select an approved option for '+f.label);
   if(val!==original[k])patch[k]=val;
  }
  if(!Object.keys(patch).length)return send(res,200,{updated:false});
  const v=preserveCmtAllocations(normalize({...original,...patch}),original);
  if(!validIdentificationNumber(v.S))return deny(res,422,'Enter a valid participant identification number');
  if(!options('A').includes(v.A))return deny(res,422,'Choose a valid registration role');
  if(v.A==='Youth Participants'&&v['form_only.completed_by']!=='Parent / Legal Guardian')return deny(res,422,'Youth registration must be completed by a parent or legal guardian.');
  if(v.A==='Youth Participants'&&v['form_only.troop_name']!==original['form_only.troop_name']&&!activeTroops().includes(v['form_only.troop_name']))return deny(res,422,'Select an approved troop.');
  if(v.A!=='Youth Participants')v['form_only.troop_name']='';
  const status=r.status==='Draft'?'Draft':'Needs correction';
  v['form_only.consent']=false;v['form_only.health_consent']=false;v['form_only.gdpr_consent']=false;v.B='';delete v['form_only.consent_at'];
  if(Object.hasOwn(patch,'form_only.completed_by')||Object.hasOwn(patch,'A')||Object.hasOwn(patch,'M'))v['form_only.guardian_authority']=false;
  db.exec('BEGIN IMMEDIATE');try{
   if(!ensureIdentity(r.id,v.S)){db.exec('ROLLBACK');return deny(res,409,'Participant identity is already registered.');}
   snapshotAmendment(r);
   db.prepare('UPDATE registrations SET encrypted_data=?,status=?,submitted_at=NULL,updated_at=? WHERE id=?').run(seal(v),status,stamp(),r.id);
   log(r.id,'cmt_fields_edited',Object.keys(patch).join(','),adminSession(req).email);db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return send(res,200,{updated:true,status});
 }
 if(req.method==='POST'&&req.url==='/api/admin/record-consent'){
  if(!adminRole(req,['owner']))return deny(res);
  const dat=await body(req),r=getRow(dat.reference);if(!r)return deny(res,404,'Record not found');
  if(dat.revision!==cmtRevision(r))return deny(res,409,'Registration changed. Reload the record.');
  if(!['Draft','Needs correction'].includes(r.status))return deny(res,422,'Reopen the registration before recording fresh consent.');
  if(dat.confirm!==true||dat.registrationConsent!==true||dat.healthConsent!==true||dat.sharingConsent!==true||dat.privacyAcknowledged!==true||typeof dat.name!=='string'||dat.name.trim().length<3||dat.name.length>150||typeof dat.evidence!=='string'||dat.evidence.trim().length<5||dat.evidence.length>1000||!validCalendarDate(dat.consentDate)||dat.consentDate>new Date().toISOString().slice(0,10))return deny(res,422,'Document the actual consent received, including date, evidence reference, name and all separate decisions.');
  const original=unseal(r.encrypted_data),v=preserveCmtAllocations(normalize(original),original);
  v['form_only.consent']=true;v['form_only.health_consent']=true;v['form_only.gdpr_consent']=true;v.B='Yes';v['form_only.consent_name']=dat.name.trim();v['form_only.privacy_notice_version']='2026-12-v1';
  if(v.A==='Youth Participants'&&dat.guardianAuthority!==true)return deny(res,422,'Document confirmation of legal guardian authority.');
  if(dat.guardianAuthority===true)v['form_only.guardian_authority']=true;
  const errors=validateAll(v);if(errors.length)return send(res,422,{errors});
  if(v.A==='Youth Participants'&&!activeTroops().includes(v['form_only.troop_name']))return deny(res,422,'Select an approved troop.');
  const now=stamp();v['form_only.consent_at']=now;
  db.exec('BEGIN IMMEDIATE');try{
   snapshotAmendment(r);
   db.prepare('INSERT INTO consent_records(registration_id,created_at,encrypted_details) VALUES (?,?,?)').run(r.id,now,seal({name:v['form_only.consent_name'],role:v.A,guardian:v['form_only.completed_by'],privacyNoticeVersion:'2026-12-v1',healthConsent:true,registrationConsent:true,internationalSharingConsent:'Yes',guardianAuthority:dat.guardianAuthority===true,source:'documented CMT capture',consentDate:dat.consentDate,evidence:dat.evidence.trim(),recordedBy:adminSession(req).email}));
   db.prepare("UPDATE registrations SET encrypted_data=?,status='Submitted',submitted_at=?,updated_at=? WHERE id=?").run(seal(v),now,now,r.id);
   log(r.id,'cmt_documented_consent_submitted','Consent evidence recorded encrypted',adminSession(req).email);db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return send(res,200,{submitted:true});
 }
 if(req.method==='POST'&&req.url==='/api/admin/record'){
  const dat=await body(req);const row=getRow(dat.reference);if(!row)return deny(res,404,'Record not found');log(row.id,'record_view','',adminSession(req)?.email||'');return send(res,200,{reference:row.reference,status:row.status,travelDefaults:travelDefaults(),amendments:adminRole(req,['owner'])?db.prepare('SELECT created_at,previous_status FROM registration_amendments WHERE registration_id=? ORDER BY id DESC').all(row.id):[],revision:adminRole(req,['owner'])?cmtRevision(row):null,editableFields:adminRole(req,['owner'])?cmtEditableFields(unseal(row.encrypted_data)):[],completion:recordCompletion(unseal(row.encrypted_data),adminRole(req,['owner','medical'])),values:redactRecord(unseal(row.encrypted_data),adminRole(req,['owner','medical']))});
 }
 if(req.method==='POST'&&req.url==='/api/admin/update') {if(!adminRole(req,['owner','reviewer']))return deny(res);const dat=await body(req);const r=getRow(dat.reference);if(!r)return deny(res,404,'Record not found');const travel=columns.slice(columns.indexOf('DD'),columns.indexOf('DN')+1);const allowed=['E','CY',...travel];const patch=Object.fromEntries(Object.entries(dat.values||{}).filter(([k,v])=>allowed.includes(k)&&typeof v==='string'&&v.length<200));const original=unseal(r.encrypted_data);
  if(Object.keys(dat.values||{}).some(c=>travelColumns.includes(c)&&!validTravel(c,dat.values[c])))return deny(res,422,'Invalid individual travel value');
  if(Object.prototype.hasOwnProperty.call(dat.values||{},'form_only.jamboree_number')){
   if(typeof dat.values['form_only.jamboree_number']!=='string'||!validJamboreeNumber(dat.values['form_only.jamboree_number']))return deny(res,422,'Invalid Jamboree Number');
   patch['form_only.jamboree_number']=normalizeJamboreeNumber(dat.values['form_only.jamboree_number']);
  }
  const v={...original,...patch};
  db.exec('BEGIN IMMEDIATE');
  try{
   if(Object.prototype.hasOwnProperty.call(patch,'form_only.jamboree_number')){
    const updated=patch['form_only.jamboree_number'];
    const collision=updated?db.prepare('SELECT registration_id FROM registration_numbers WHERE number_hash=?').get(jamboreeHash(updated)):null;
    if(collision&&collision.registration_id!==r.id){db.exec('ROLLBACK');return deny(res,409,'This Jamboree Number belongs to another participant');}
    db.prepare('DELETE FROM registration_numbers WHERE registration_id=?').run(r.id);
    if(updated)db.prepare('INSERT INTO registration_numbers(number_hash,registration_id) VALUES (?,?)').run(jamboreeHash(updated),r.id);
   }
   db.prepare('UPDATE registrations SET encrypted_data=?,updated_at=? WHERE id=?').run(seal(v),stamp(),r.id);
   db.exec('COMMIT');
  }catch(err){db.exec('ROLLBACK');throw err;}
  log(r.id,'admin_updated',Object.keys(patch).join(','),adminSession(req)?.email||'');
  return send(res,200,{updated:true});}
 if(req.method==='POST'&&req.url==='/api/admin/recovery'){
  const actor=adminSession(req);if(actor?.role!=='owner')return deny(res);
  if(actionLimited(req,'admin_recovery',20,3600000))return deny(res,429,'Too many recovery actions. Try later.');
  const dat=await body(req);
  if(typeof dat.reference!=='string'||!['email','link'].includes(dat.mode)||dat.confirm!==true)return deny(res,422,'Confirm participant verification and recovery action');
  const r=getRow(dat.reference);if(!r)return deny(res,404,'Record not found');
  if(!['Draft','Needs correction','Submitted','Approved','Exported'].includes(r.status))return deny(res,409,'Registration is not eligible for recovery');
  const code=crypto.randomBytes(32).toString('base64url'),expiry=new Date(Date.now()+30*86400000).toISOString();
  const base=/^https:\/\/[a-z0-9.-]+\/[a-z0-9/_-]+$/i.test(process.env.PUBLIC_REGISTRATION_URL||'')?process.env.PUBLIC_REGISTRATION_URL:'https://wsj26.scouts.org.za/register';
  const link=resumeUrl(r.reference,code,base);
  const existing=db.prepare('SELECT encrypted_address FROM recovery_email WHERE registration_id=?').get(r.id);
  const address=existing?safeRecoveryTarget(existing):null;
  const settings=dat.mode==='email'?sesSettingsFromEnv():null;
  if(dat.mode==='email'&&!validRecoveryEmail(address))return deny(res,422,'No saved recovery email. Verify the participant and use a private replacement link.');
  if(dat.mode==='email'&&!settings)return deny(res,503,'Recovery email is not configured. Existing credentials unchanged.');
  // Rotate before delivery, so a received link is immediately usable. Roll back on
  // SES rejection only if no intervening credential/status change occurred.
  db.exec('BEGIN IMMEDIATE');
  try{
   const changed=db.prepare("UPDATE registrations SET resume_hash=?,resume_expires=?,updated_at=? WHERE id=? AND resume_hash=? AND status=?").run(hash(code),expiry,stamp(),r.id,r.resume_hash,r.status);
   if(changed.changes!==1){db.exec('ROLLBACK');return deny(res,409,'Registration changed; reload before retrying');}
   log(r.id,'admin_recovery_rotated',dat.mode,actor.email);db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  if(dat.mode==='email'){
   try{await sendSesEmail(settings,address,'Your World Scout Jamboree registration recovery details',recoveryMessage(r.reference,code,expiry,base));}
   catch{
    db.exec('BEGIN IMMEDIATE');
    try{
     const restored=db.prepare("UPDATE registrations SET resume_hash=?,resume_expires=? WHERE id=? AND resume_hash=? AND status=?").run(r.resume_hash,r.resume_expires,r.id,hash(code),r.status);
     log(r.id,'admin_recovery_email_failed',restored.changes===1?'Previous credentials restored':'Registration changed; credentials not restored',actor.email);db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e;}
    return deny(res,502,'SES did not confirm delivery. Reload the record before retrying.');
   }
   db.prepare('UPDATE recovery_email SET emailed_at=? WHERE registration_id=?').run(stamp(),r.id);
   log(r.id,'admin_recovery_email_sent','SES accepted message',actor.email);
   if(!validResumeCredential(getRow(r.reference),code))return deny(res,409,'Email accepted but registration changed. Reload before retrying.');
   return send(res,200,{reference:r.reference,expires:expiry,emailed:true});
  }
  return send(res,200,{reference:r.reference,expires:expiry,link});
 }
 if(req.method==='POST'&&req.url==='/api/admin/correction-code'){if(!adminRole(req,['owner']))return deny(res);const dat=await body(req);const r=getRow(dat.reference);if(!r||r.status!=='Needs correction')return deny(res,422,'Record must have Needs correction status');const code=crypto.randomBytes(32).toString('base64url');const expiry=new Date(Date.now()+14*86400000).toISOString();db.prepare('UPDATE registrations SET resume_hash=?,resume_expires=?,updated_at=? WHERE id=?').run(hash(code),expiry,stamp(),r.id);log(r.id,'correction_code_issued','',adminSession(req)?.email||'');return send(res,200,{reference:r.reference,code,expires:expiry,warning:'Share code securely with participant. Shown once only.'});}
 if(req.method==='POST'&&req.url==='/api/admin/registrations/approve'){
  const actor=adminSession(req);if(actor?.role!=='owner')return deny(res);
  const dat=await body(req),refs=dat.references;
  if(!Array.isArray(refs)||!refs.length||refs.length>500||refs.some(r=>typeof r!=='string'||!/^WSJ-[A-Z0-9-]{6,80}$/.test(r))||new Set(refs).size!==refs.length||dat.confirm!==true)return deny(res,422,'Select unique registrations and confirm approval');
  const approved=[],skipped=[];
  db.exec('BEGIN IMMEDIATE');
  try{
   for(const reference of refs){
    const r=getRow(reference);
    if(!r){skipped.push({reference,reason:'Registration not found'});continue;}
    if(r.status!=='Submitted'||!r.submitted_at){skipped.push({reference,reason:'Only finally submitted registrations can be bulk approved'});continue;}
    const errors=validateAll(normalize(unseal(r.encrypted_data)));
    if(errors.length){skipped.push({reference,reason:'Registration has validation errors',errors});continue;}
    db.prepare("UPDATE registrations SET status='Approved',resume_hash=?,resume_expires=?,updated_at=? WHERE id=?") .run(r.resume_hash,r.resume_expires,stamp(),r.id);
    log(r.id,'status_Approved','Bulk approval',actor.email);approved.push(reference);
   }
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return send(res,200,{approved,skipped});
 }
 if(req.method==='POST'&&req.url==='/api/admin/status'){if(!adminRole(req,['owner']))return deny(res);const dat=await body(req);const r=getRow(dat.reference);if(!r)return deny(res,404,'Record not found');const allowed={Draft:['Needs correction'],Submitted:['Needs correction','Approved'], 'Needs correction':['Approved','Submitted'],Approved:['Exported','Needs correction'],Exported:['Needs correction']};if(!(allowed[r.status]||[]).includes(dat.status))return deny(res,422,'Invalid status transition');if(dat.status==='Approved'||dat.status==='Submitted'){const v=unseal(r.encrypted_data);if(!r.submitted_at)return deny(res,422,'A participant must complete final submission and consent before approval.');const errors=validateAll(normalize(v));if(errors.length)return send(res,422,{errors});}db.exec('BEGIN IMMEDIATE');try{if(dat.status==='Needs correction'&&r.status!=='Draft'){reopenRegistration(r,adminSession(req)?.email||'',false);}else{db.prepare('UPDATE registrations SET status=?,resume_hash=?,resume_expires=?,updated_at=? WHERE id=?').run(dat.status,dat.status==='Approved'?r.resume_hash:hash(crypto.randomBytes(32).toString('hex')),dat.status==='Approved'?r.resume_expires:stamp(),stamp(),r.id);}log(r.id,'status_'+dat.status,'',adminSession(req)?.email||'');db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}return send(res,200,{status:dat.status});}
 if(req.method==='GET'&&req.url==='/api/admin/audit'){if(!adminRole(req,['owner']))return deny(res);const rows=db.prepare('SELECT registration_id,action,timestamp,note,actor_email FROM audit ORDER BY id DESC LIMIT 100').all();return send(res,200,{events:rows});}
 if(req.method==='GET'&&req.url==='/api/admin/export/mapping'){
  if(!adminRole(req,['owner','exporter']))return deny(res);
  const mapping=columns.map((col,index)=>({
   position:index+1,column:col,sourceQuestion:fieldMap[col]?.field||'',
   section:fieldMap[col]?.section||'',type:fieldMap[col]?.type||'',
   availableOptions:(fieldMap[col]?.options||[]).map(opt=>({label:opt.label,exportKey:opt.export_key})),
   exportMode:process.env.EXPORT_DROPDOWN_MODE==='uuid'?'uuid':'label'
  }));
  return send(res,200,{template:'Template 26th WSJ Data.xlsx',sheet:'Import Data',columns:197,
   exportVerified:process.env.EXPORT_VERIFIED==='yes',fields:mapping,
   warning:'Jamboree Number is a local matching field and has no distinct Poland column. Importer acceptance of dropdown keys must be confirmed by Poland.'});
 }
 if(req.method==='GET'&&req.url==='/api/admin/export/check')return send(res,200,{columns:197,template:'Template 26th WSJ Data.xlsx',mappingMode:process.env.EXPORT_DROPDOWN_MODE||'unconfirmed',productionReady:process.env.EXPORT_VERIFIED==='yes',warning:'Poland importer UUID-vs-label semantics and health/accessibility column values require authority verification.',lastBatch:db.prepare('SELECT id,created_at,confirmed_at FROM export_batches ORDER BY id DESC LIMIT 1').get()||null});
 if(req.method==='POST'&&req.url==='/api/admin/export/preview'){
  if(!adminRole(req,['owner','exporter']))return deny(res);
  const dat=await body(req);
  const allowed=['Draft','Submitted','Needs correction','Approved','Exported'];
  const statuses=dat.statuses===undefined?['Submitted','Approved','Exported']:dat.statuses;
  if(!Array.isArray(statuses)||!statuses.length||statuses.length>allowed.length||statuses.some(x=>!allowed.includes(x))||new Set(statuses).size!==statuses.length)return deny(res,422,'Select at least one valid registration status');
  const rows=db.prepare('SELECT id,encrypted_data FROM registrations WHERE status IN ('+statuses.map(()=>'?').join(',')+') ORDER BY id').all(...statuses);
  if(!rows.length)return deny(res,422,'No registrations match the selected statuses');
  const buffer=await exportXlsx(rows);
  db.prepare('INSERT INTO export_runs(created_at,record_count,mode,note) VALUES (?,?,?,?)').run(stamp(),rows.length,process.env.EXPORT_DROPDOWN_MODE||'label','Registration Excel download: '+statuses.join(', '));
  log(null,'export_download',String(rows.length),adminSession(req)?.email||'');
  res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename=WSJ-Poland-Registrations.xlsx','Cache-Control':'no-store'});return res.end(buffer);
 }
 if(req.method==='POST'&&req.url==='/api/admin/export'){
  if(!adminRole(req,['owner','exporter']))return deny(res);
  await body(req);
  if(process.env.EXPORT_VERIFIED!=='yes')return deny(res,409,'Production export awaits confirmation of Poland importer dropdown value format.');
  migrateParticipantLedger(db);
  const rows=eligiblePolandRows(db);
  if(!rows.length)return deny(res,422,'No Poland-approved registrations with confirmed attendance available');
  migrateFlights(db);
  const snapshot=JSON.stringify(rows.map(r=>({id:r.id,updated:r.updated_at,participationUpdated:r.participation_updated_at,flightRevision:hash(JSON.stringify(itinerary(db,r.id,unseal)))})));
  const buffer=await exportXlsx(rows);
  const sha=crypto.createHash('sha256').update(buffer).digest('hex');
  
  const actor=adminSession(req)?.email||'';
  const batch=db.prepare('INSERT INTO export_batches(created_at,created_by,record_snapshot,sha256) VALUES (?,?,?,?)').run(stamp(),actor,snapshot,sha);
  db.prepare('INSERT INTO export_runs(created_at,record_count,mode,note) VALUES (?,?,?,?)').run(stamp(),rows.length,process.env.EXPORT_DROPDOWN_MODE||'label','Prepared batch #'+batch.lastInsertRowid+'; awaiting confirmed delivery');
  log(null,'export_prepared','Batch '+batch.lastInsertRowid+', '+rows.length+' records',actor);
  res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="WSJ-Poland-Import-Batch-'+batch.lastInsertRowid+'.xlsx"','Cache-Control':'no-store','X-Export-Batch-Id':String(batch.lastInsertRowid),'X-Export-SHA256':sha});
  return res.end(buffer);
 }
 if(req.method==='POST'&&req.url==='/api/admin/export/confirm'){
  if(!adminRole(req,['owner','exporter']))return deny(res);
  const dat=await body(req);
  const batchId=Number(dat.batchId);
  if(!Number.isSafeInteger(batchId)||batchId<1||dat.confirm!=='CONFIRM SENT TO POLAND')return deny(res,422,'Enter batch ID and exact delivery confirmation.');
  const batch=db.prepare('SELECT * FROM export_batches WHERE id=?').get(batchId);
  if(!batch)return deny(res,404,'Export batch not found');
  if(batch.confirmed_at)return deny(res,409,'Export batch already confirmed');
  migrateParticipantLedger(db);
  migrateFlights(db);
  const snapshot=JSON.parse(batch.record_snapshot);
  if(!Array.isArray(snapshot)||!snapshot.length)return deny(res,422,'Empty export batch');
  db.exec('BEGIN IMMEDIATE');
  try{
   for(const row of snapshot){
    const current=db.prepare('SELECT r.status,r.updated_at,s.selection,s.attendance,s.updated_at AS participation_updated_at FROM registrations r LEFT JOIN v2_participant_status s ON s.registration_id=r.id WHERE r.id=?').get(row.id);
    if(!current||current.status!=='Approved'||current.updated_at!==row.updated||current.selection!=='Approved'||current.attendance!=='Confirmed'||current.participation_updated_at!==row.participationUpdated||row.flightRevision!==hash(JSON.stringify(itinerary(db,row.id,unseal)))){
     db.exec('ROLLBACK');
     return deny(res,409,'A participant changed after the export was generated. Prepare a fresh batch.');
    }
   }
   const now=stamp(),actor=adminSession(req)?.email||'';
   for(const row of snapshot)db.prepare("UPDATE registrations SET status='Exported',updated_at=? WHERE id=?").run(now,row.id);
   db.prepare('UPDATE export_batches SET confirmed_at=?,confirmed_by=? WHERE id=?').run(now,actor,batchId);
   db.exec('COMMIT');
   log(null,'export_confirmed','Batch '+batchId+', '+snapshot.length+' participants',actor);
   return send(res,200,{confirmed:true,batchId,participants:snapshot.length,sha256:batch.sha256});
  }catch(e){try{db.exec('ROLLBACK');}catch{}throw e;}
 }

 return deny(res,404,'Unknown API endpoint');
 }catch(e){if(e.status)return send(res,e.status,{error:e.message});console.error(e);return send(res,500,{error:'Unexpected server error'});}}
http.createServer(main).listen(PORT,HOST,()=>console.log(`WSJ self-hosted listening on ${HOST}:${PORT}`));
