import crypto from 'node:crypto';
import {isMinor} from '../rules.mjs';
const digest=v=>crypto.createHash('sha256').update(v).digest('hex');
const secret=()=>crypto.randomBytes(32).toString('hex');
const after=ms=>new Date(Date.now()+ms).toISOString();
const now=()=>new Date().toISOString();
export function migrateParticipantAccess(db){
 db.exec(`
 CREATE TABLE IF NOT EXISTS v2_access_accounts(
 id INTEGER PRIMARY KEY, registration_id INTEGER NOT NULL REFERENCES registrations(id),
 kind TEXT NOT NULL CHECK(kind IN ('participant','guardian')),
 label_encrypted TEXT NOT NULL, password_hash TEXT,
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), created_at TEXT NOT NULL,
 created_by TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS v2_access_invites(
 token_hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES v2_access_accounts(id),
 expires_at TEXT NOT NULL, used_at TEXT
 );
 CREATE TABLE IF NOT EXISTS v2_access_sessions(
 token_hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES v2_access_accounts(id),
 expires_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS v2_profile_requests(
 id INTEGER PRIMARY KEY, registration_id INTEGER NOT NULL REFERENCES registrations(id),
 account_id INTEGER NOT NULL REFERENCES v2_access_accounts(id),
 encrypted_patch TEXT NOT NULL, base_revision TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'Pending' CHECK(state IN ('Pending','Accepted','Rejected')),
 created_at TEXT NOT NULL
 );
 `);
}
export function issueInvitation(db,{registrationId,kind,label,actor,seal,unseal,confirmed}){
 if(confirmed!==true||!Number.isSafeInteger(registrationId)||registrationId<1||!['participant','guardian'].includes(kind)||typeof label!=='string'||!label.trim()||label.length>150||!actor)throw Error('Invalid invitation');
 const row=db.prepare('SELECT encrypted_data FROM registrations WHERE id=?').get(registrationId);
 if(!row)throw Error('Participant not found');
 const values=unseal(row.encrypted_data);
 if(kind==='participant'&&(values.A==='Youth Participants'||isMinor(values)!==false))throw Error('Guardian access required for youth or unverified age');
 const token=secret(),expires=after(48*3600000);
 db.exec('BEGIN IMMEDIATE');
 try{
  const id=Number(db.prepare('INSERT INTO v2_access_accounts(registration_id,kind,label_encrypted,created_at,created_by) VALUES(?,?,?,?,?)').run(registrationId,kind,seal({label:label.trim()}),now(),actor).lastInsertRowid);
  db.prepare('INSERT INTO v2_access_invites(token_hash,account_id,expires_at) VALUES(?,?,?)').run(digest(token),id,expires);
  db.exec('COMMIT');return {accountId:id,token,expires};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export function activateInvitation(db,{token,password,passwordHash}){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||typeof password!=='string'||password.length<14||password.length>128)throw Error('Invalid or expired invitation');
 db.exec('BEGIN IMMEDIATE');
 try{
  const invite=db.prepare('SELECT i.account_id FROM v2_access_invites i JOIN v2_access_accounts a ON a.id=i.account_id JOIN registrations r ON r.id=a.registration_id WHERE i.token_hash=? AND i.used_at IS NULL AND i.expires_at>? AND a.active=1 AND a.password_hash IS NULL').get(digest(token),now());
  if(!invite)throw Error('Invalid or expired invitation');
  db.prepare('UPDATE v2_access_accounts SET password_hash=? WHERE id=?').run(passwordHash(password),invite.account_id);
  db.prepare('UPDATE v2_access_invites SET used_at=? WHERE token_hash=?').run(now(),digest(token));
  db.exec('COMMIT');return {accountId:invite.account_id};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export function loginParticipant(db,{accountId,password,passwordCheck}){
 if(!Number.isSafeInteger(accountId)||accountId<1||typeof password!=='string'||password.length>128)throw Error('Invalid credentials');
 const a=db.prepare('SELECT a.* FROM v2_access_accounts a JOIN registrations r ON r.id=a.registration_id WHERE a.id=? AND a.active=1').get(accountId);
 if(!a?.password_hash||!passwordCheck(password,a.password_hash))throw Error('Invalid credentials');
 const token=secret(),expires=after(8*3600000);
 db.prepare('INSERT INTO v2_access_sessions(token_hash,account_id,expires_at) VALUES(?,?,?)').run(digest(token),a.id,expires);
 return {token,expires,accountId:a.id};
}
export function participantSession(db,token){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return null;
 return db.prepare('SELECT a.id AS accountId,a.registration_id AS registrationId,a.kind FROM v2_access_sessions s JOIN v2_access_accounts a ON a.id=s.account_id JOIN registrations r ON r.id=a.registration_id WHERE s.token_hash=? AND s.expires_at>? AND a.active=1').get(digest(token),now())||null;
}
export function logoutParticipant(db,token){
 if(typeof token==='string'&&/^[a-f0-9]{64}$/.test(token))db.prepare('DELETE FROM v2_access_sessions WHERE token_hash=?').run(digest(token));
}
export function revokeAccount(db,id){
 if(!Number.isSafeInteger(id)||id<1)throw Error('Invalid account');
 db.exec('BEGIN IMMEDIATE');
 try{
  const result=db.prepare('UPDATE v2_access_accounts SET active=0 WHERE id=?').run(id);
  db.prepare('DELETE FROM v2_access_sessions WHERE account_id=?').run(id);
  db.prepare('DELETE FROM v2_access_invites WHERE account_id=?').run(id);
  db.exec('COMMIT');return result.changes===1;
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export const editableProfileFields=Object.freeze(['I','T','U','V','W','X','Z','AA','extra.school','extra.grade_2027','extra.scout_group','extra.scout_district','extra.occupation','extra.employer']);
export function requestProfileChange(db,{session,patch,seal,unseal,validEmail}){
 if(!session||!patch||typeof patch!=='object'||Array.isArray(patch))throw Error('Invalid changes');
 const keys=Object.keys(patch);
 if(!keys.length||keys.length>editableProfileFields.length||keys.some(k=>!editableProfileFields.includes(k)||typeof patch[k]!=='string'||patch[k].length>300))throw Error('Invalid changes');
 if(patch.Z!==undefined&&!validEmail(patch.Z))throw Error('Invalid email');
 if(patch.AA!==undefined&&!/^\+[1-9]\d{7,14}$/.test(patch.AA))throw Error('Use international phone format');
 const row=db.prepare('SELECT encrypted_data FROM registrations WHERE id=?').get(session.registrationId);
 if(!row)throw Error('Participant not found');
 const existing=unseal(row.encrypted_data), changes=Object.fromEntries(keys.filter(k=>String(existing[k]??'')!==patch[k].trim()).map(k=>[k,patch[k].trim()]));
 if(!Object.keys(changes).length)throw Error('No changes');
 const pending=db.prepare("SELECT COUNT(*) AS n FROM v2_profile_requests WHERE registration_id=? AND state='Pending'").get(session.registrationId).n;
 if(pending>=10)throw Error('Existing changes await review');
 const id=Number(db.prepare('INSERT INTO v2_profile_requests(registration_id,account_id,encrypted_patch,base_revision,created_at) VALUES(?,?,?,?,?)').run(session.registrationId,session.accountId,seal(changes),digest(row.encrypted_data),now()).lastInsertRowid);
 return {id,state:'Pending'};
}
