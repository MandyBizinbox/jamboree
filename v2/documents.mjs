import crypto from 'node:crypto';
import {validCalendarDate} from '../rules.mjs';
export const maxDocumentBytes=5*1024*1024;
export const documentTypes=Object.freeze({passport:'Primary passport',secondary_passport:'Secondary passport',national_id:'National ID',birth_certificate:'Birth certificate',visa:'Schengen visa',parental_consent:'Parental consent',medical_aid:'Medical aid confirmation',insurance:'Travel insurance',payment_proof:'Proof of payment',code_of_conduct:'Code of Conduct',other:'Other document'});
const now=()=>new Date().toISOString();
const day=()=>now().slice(0,10);
const fail=message=>{throw Object.assign(Error(message),{status:422});};
export function migrateDocuments(db){
 db.exec(`
 CREATE TABLE IF NOT EXISTS v2_document_requirements(
 id INTEGER PRIMARY KEY, registration_id INTEGER NOT NULL REFERENCES registrations(id),
 kind TEXT NOT NULL, label TEXT NOT NULL, required INTEGER NOT NULL DEFAULT 1 CHECK(required IN (0,1)),
 expiry_required INTEGER NOT NULL DEFAULT 0 CHECK(expiry_required IN (0,1)),
 created_at TEXT NOT NULL, UNIQUE(registration_id,kind,label)
 );
 CREATE TABLE IF NOT EXISTS v2_documents(
 id INTEGER PRIMARY KEY, requirement_id INTEGER NOT NULL REFERENCES v2_document_requirements(id),
 registration_id INTEGER NOT NULL REFERENCES registrations(id),
 account_id INTEGER REFERENCES v2_access_accounts(id),
 encrypted_blob BLOB NOT NULL, byte_count INTEGER NOT NULL, media_type TEXT NOT NULL,
 uploaded_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Verified','Rejected','Superseded')),
 reviewed_at TEXT, reviewed_by TEXT, encrypted_review TEXT, expiry_date TEXT
 );
 CREATE INDEX IF NOT EXISTS v2_documents_requirement_idx ON v2_documents(requirement_id,id);
 `);
}
export function setDocumentRequirement(db,{registrationId,kind,label,required=true,expiryRequired=false}){
 if(!Number.isSafeInteger(registrationId)||!Object.hasOwn(documentTypes,kind)||typeof required!=='boolean'||typeof expiryRequired!=='boolean')fail('Invalid requirement');
 if(!db.prepare('SELECT id FROM registrations WHERE id=?').get(registrationId))fail('Participant not found');
 const name=kind==='other'?String(label||'').trim():documentTypes[kind];
 if(!name||name.length>100)fail('Provide a document label');
 db.prepare('INSERT INTO v2_document_requirements(registration_id,kind,label,required,expiry_required,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(registration_id,kind,label) DO UPDATE SET required=excluded.required,expiry_required=excluded.expiry_required').run(registrationId,kind,name,Number(required),Number(expiryRequired),now());
 return db.prepare('SELECT id FROM v2_document_requirements WHERE registration_id=? AND kind=? AND label=?').get(registrationId,kind,name).id;
}
export function detectDocument(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<12||bytes.length>maxDocumentBytes)fail('Document must be between 12 bytes and 5 MiB');
 if(bytes.subarray(0,5).toString()==='%PDF-'&&bytes.subarray(-1024).includes(Buffer.from('%%EOF')))return 'application/pdf';
 if(bytes.subarray(0,3).equals(Buffer.from([255,216,255]))&&bytes.subarray(-2).equals(Buffer.from([255,217])))return 'image/jpeg';
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.subarray(-12).equals(Buffer.from([0,0,0,0,73,69,78,68,174,66,96,130])))return 'image/png';
 fail('Only PDF, JPEG and PNG documents are accepted');
}
function documentKey(master){return crypto.createHmac('sha256',master).update('wsj-v2-document-vault').digest();}
function encrypt(bytes,key,registrationId,requirementId){
 const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',documentKey(key),iv);
 cipher.setAAD(Buffer.from(registrationId+':'+requirementId));
 const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),encrypted]);
}
export function decryptDocument(row,key){
 const b=Buffer.from(row.encrypted_blob),dec=crypto.createDecipheriv('aes-256-gcm',documentKey(key),b.subarray(0,12));
 dec.setAAD(Buffer.from(row.registration_id+':'+row.requirement_id));dec.setAuthTag(b.subarray(12,28));
 return Buffer.concat([dec.update(b.subarray(28)),dec.final()]);
}
export function uploadDocument(db,{registrationId,requirementId,accountId,bytes,key}){
 const mediaType=detectDocument(bytes);
 db.exec('BEGIN IMMEDIATE');
 try{
  const req=db.prepare('SELECT id FROM v2_document_requirements WHERE id=? AND registration_id=?').get(requirementId,registrationId);
  if(!req)fail('Document requirement not found');
  if(!db.prepare('SELECT id FROM v2_access_accounts WHERE id=? AND registration_id=? AND active=1').get(accountId,registrationId))fail('Access revoked');
  const count=db.prepare('SELECT COUNT(*) AS n FROM v2_documents WHERE requirement_id=?').get(requirementId).n;
  if(count>=10)fail('Document version limit reached; contact CMT');
  db.prepare("UPDATE v2_documents SET status='Superseded' WHERE requirement_id=? AND status='Pending'").run(requirementId);
  const id=Number(db.prepare('INSERT INTO v2_documents(requirement_id,registration_id,account_id,encrypted_blob,byte_count,media_type,uploaded_at) VALUES(?,?,?,?,?,?,?)').run(requirementId,registrationId,accountId,encrypt(bytes,key,registrationId,requirementId),bytes.length,mediaType,now()).lastInsertRowid);
  db.exec('COMMIT');return {id,status:'Pending'};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export function documentChecklist(db,registrationId,unseal){
 return db.prepare('SELECT * FROM v2_document_requirements WHERE registration_id=? ORDER BY kind,label').all(registrationId).map(r=>{
  const docs=db.prepare('SELECT id,status,uploaded_at,expiry_date,encrypted_review FROM v2_documents WHERE requirement_id=? AND registration_id=? ORDER BY id DESC').all(r.id,registrationId).map(d=>({id:d.id,status:d.status,uploadedAt:d.uploaded_at,expiry:d.expiry_date,reason:d.status==='Rejected'&&d.encrypted_review?unseal(d.encrypted_review).reason:null}));
  const verified=docs.find(d=>d.status==='Verified'&&(!d.expiry||d.expiry>=day())&&(!r.expiry_required||d.expiry));
  return {id:r.id,kind:r.kind,label:r.label,required:Boolean(r.required),expiryRequired:Boolean(r.expiry_required),status:verified?'Verified':docs.some(d=>d.status==='Pending')?'Pending review':docs.some(d=>d.status==='Verified')?'Expired':docs.some(d=>d.status==='Rejected')?'Rejected':'Missing',documents:docs};
 });
}
export function reviewDocument(db,{id,decision,expiry,reason,actor,seal}){
 if(!Number.isSafeInteger(id)||!['Verified','Rejected'].includes(decision)||!actor)fail('Invalid review');
 if(expiry!==undefined&&expiry!==null&&expiry!==''&&!validCalendarDate(expiry))fail('Invalid expiry date');
 if(decision==='Rejected'&&(typeof reason!=='string'||!reason.trim()||reason.length>500))fail('Rejection reason required');
 db.exec('BEGIN IMMEDIATE');
 try{
  const row=db.prepare("SELECT d.*,r.expiry_required FROM v2_documents d JOIN v2_document_requirements r ON r.id=d.requirement_id AND r.registration_id=d.registration_id WHERE d.id=? AND d.status='Pending'").get(id);
  if(!row)fail('Pending document not found');
  if(decision==='Verified'&&((row.expiry_required&&!expiry)||(expiry&&expiry<day())))fail('A valid future expiry date is required');
  if(decision==='Verified')db.prepare("UPDATE v2_documents SET status='Superseded' WHERE requirement_id=? AND status='Verified'").run(row.requirement_id);
  db.prepare('UPDATE v2_documents SET status=?,reviewed_at=?,reviewed_by=?,encrypted_review=?,expiry_date=? WHERE id=?').run(decision,now(),actor,seal({reason:decision==='Rejected'?reason.trim():''}),decision==='Verified'?(expiry||null):null,id);
  db.exec('COMMIT');return {id,registrationId:row.registration_id,status:decision};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
