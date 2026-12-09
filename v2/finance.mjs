import {validCalendarDate} from '../rules.mjs';
export const entryKinds=Object.freeze({fee:1,deposit_charge:1,instalment_charge:1,additional_charge:1,payment:-1,sponsorship:-1,subsidy:-1,refund:1,debit_adjustment:1,credit_adjustment:-1});
const now=()=>new Date().toISOString();
const fail=message=>{throw Object.assign(Error(message),{status:422});};
export function migrateFinance(db){
 db.exec(`
 CREATE TABLE IF NOT EXISTS v2_finance_entries(
 id INTEGER PRIMARY KEY, registration_id INTEGER NOT NULL REFERENCES registrations(id),
 kind TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(amount_cents<>0 AND ABS(amount_cents)<=1000000000),
 effective_date TEXT NOT NULL, due_date TEXT, encrypted_details TEXT NOT NULL,
 evidence_document_id INTEGER REFERENCES v2_documents(id), reversal_of INTEGER UNIQUE REFERENCES v2_finance_entries(id),
 request_key TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, actor TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS v2_finance_registration_idx ON v2_finance_entries(registration_id,id);
 CREATE UNIQUE INDEX IF NOT EXISTS v2_finance_evidence_once ON v2_finance_entries(evidence_document_id) WHERE evidence_document_id IS NOT NULL AND reversal_of IS NULL;
 CREATE TABLE IF NOT EXISTS v2_payment_claims(
 id INTEGER PRIMARY KEY, registration_id INTEGER NOT NULL REFERENCES registrations(id),
 account_id INTEGER NOT NULL REFERENCES v2_access_accounts(id),
 document_id INTEGER NOT NULL UNIQUE REFERENCES v2_documents(id),
 claimed_cents INTEGER NOT NULL CHECK(claimed_cents>0 AND claimed_cents<=1000000000),
 payment_date TEXT NOT NULL, encrypted_details TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'Pending' CHECK(state IN ('Pending','Accepted','Rejected')),
 entry_id INTEGER UNIQUE REFERENCES v2_finance_entries(id), encrypted_review TEXT,
 created_at TEXT NOT NULL, reviewed_at TEXT, reviewed_by TEXT
 );
 CREATE TRIGGER IF NOT EXISTS v2_finance_no_update BEFORE UPDATE ON v2_finance_entries BEGIN SELECT RAISE(ABORT,'Finance entries are immutable'); END;
 CREATE TRIGGER IF NOT EXISTS v2_finance_no_delete BEFORE DELETE ON v2_finance_entries BEGIN SELECT RAISE(ABORT,'Finance entries are immutable'); END;
 `);
}
function cents(value){
 if(typeof value!=='string'||!/^\d{1,8}(?:\.\d{1,2})?$/.test(value))fail('Use a positive ZAR amount with up to two decimal places');
 const [whole,fraction='']=value.split('.');
 const n=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 if(!Number.isSafeInteger(n)||n<=0||n>1000000000)fail('Amount out of range');
 return n;
}
function checkDate(v){if(typeof v!=='string'||!validCalendarDate(v))fail('Invalid transaction date');return v;}
function note(v,max=300){if(typeof v!=='string'||!v.trim()||v.length>max)fail('Description or reference required');return v.trim();}
function participantExists(db,id){if(!Number.isSafeInteger(id)||!db.prepare('SELECT id FROM registrations WHERE id=?').get(id))fail('Participant not found');}
function proof(db,id,registrationId,verified=false){
 if(!Number.isSafeInteger(id))fail('Select proof of payment');
 const row=db.prepare("SELECT d.id,d.status FROM v2_documents d JOIN v2_document_requirements q ON q.id=d.requirement_id AND q.registration_id=d.registration_id WHERE d.id=? AND d.registration_id=? AND q.kind='payment_proof'").get(id,registrationId);
 if(!row||(verified&&row.status!=='Verified')||(!verified&&!['Pending','Verified'].includes(row.status)))fail('Valid proof of payment required');
 return row;
}
function insertEntry(db,{registrationId,kind,amountCents,effectiveDate,dueDate,description,reference='',documentId=null,reversalOf=null,requestKey,actor,seal}){
 return Number(db.prepare('INSERT INTO v2_finance_entries(registration_id,kind,amount_cents,effective_date,due_date,encrypted_details,evidence_document_id,reversal_of,request_key,created_at,actor) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(registrationId,kind,amountCents,effectiveDate,dueDate||null,seal({description,reference}),documentId,reversalOf,requestKey,now(),actor).lastInsertRowid);
}
export function postFinanceEntries(db,{ids,kind,amount,effectiveDate,dueDate,description,reference='',requestKey,actor,seal,unseal}){
 if(!Array.isArray(ids)||!ids.length||ids.length>1000||new Set(ids).size!==ids.length||!Object.hasOwn(entryKinds,kind)||typeof requestKey!=='string'||!/^[a-f0-9-]{36}$/.test(requestKey)||!actor)fail('Invalid finance request');
 if(['payment','refund','debit_adjustment','credit_adjustment'].includes(kind)&&ids.length!==1)fail('Payments, refunds and adjustments must be posted individually');
 const amountCents=cents(amount)*entryKinds[kind],date=checkDate(effectiveDate),due=dueDate?checkDate(dueDate):null,desc=note(description);
 if(due&&amountCents<0)fail('Credits cannot have a due date');
 if(typeof reference!=='string'||reference.length>150)fail('Invalid reference');
 if(['payment','refund'].includes(kind)&&!reference.trim())fail('Bank transaction reference required');
 db.exec('BEGIN IMMEDIATE');
 try{
  const entries=[];
  for(const registrationId of ids){
   participantExists(db,registrationId);
   const key=requestKey+':'+registrationId;
   const prior=db.prepare('SELECT * FROM v2_finance_entries WHERE request_key=?').get(key);
   if(prior){const details=unseal(prior.encrypted_details);if(prior.kind!==kind||prior.amount_cents!==amountCents||prior.effective_date!==date||prior.due_date!==due||details.description!==desc||details.reference!==reference.trim())fail('Request key already used for another transaction');entries.push(prior.id);continue;}
   if(['payment','refund'].includes(kind)){
    const priorTransfers=db.prepare('SELECT encrypted_details FROM v2_finance_entries WHERE registration_id=? AND kind=?').all(registrationId,kind);
    if(priorTransfers.some(p=>unseal(p.encrypted_details).reference.trim().toUpperCase()===reference.trim().toUpperCase()))fail('Bank transaction reference already recorded');
   }
   entries.push(insertEntry(db,{registrationId,kind,amountCents,effectiveDate:date,dueDate:due,description:desc,reference:reference.trim(),requestKey:key,actor,seal}));
  }
  db.exec('COMMIT');return {entries};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export function reverseFinanceEntry(db,{id,reason,actor,seal}){
 if(!Number.isSafeInteger(id)||!actor)fail('Invalid reversal');
 const description=note(reason);
 db.exec('BEGIN IMMEDIATE');
 try{
  const row=db.prepare('SELECT * FROM v2_finance_entries WHERE id=?').get(id);
  if(!row||row.reversal_of||db.prepare('SELECT id FROM v2_finance_entries WHERE reversal_of=?').get(id))fail('Entry cannot be reversed');
  const reversalId=insertEntry(db,{registrationId:row.registration_id,kind:'reversal',amountCents:-row.amount_cents,effectiveDate:now().slice(0,10),description,reversalOf:id,requestKey:'reverse:'+id,actor,seal});
  db.exec('COMMIT');return {id:reversalId,registrationId:row.registration_id};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export function financeStatement(db,registrationId,unseal){
 participantExists(db,registrationId);
 const entries=db.prepare('SELECT id,kind,amount_cents,effective_date,due_date,encrypted_details,evidence_document_id,reversal_of,created_at FROM v2_finance_entries WHERE registration_id=? ORDER BY effective_date,id').all(registrationId).map(r=>({id:r.id,kind:r.kind,amountCents:r.amount_cents,effectiveDate:r.effective_date,dueDate:r.due_date,...unseal(r.encrypted_details),documentId:r.evidence_document_id,reversalOf:r.reversal_of,createdAt:r.created_at}));
 const reversed=new Set(entries.filter(e=>e.reversalOf).map(e=>e.reversalOf));
 let charges=0,credits=0,payments=0,refunds=0;
 for(const e of entries){if(e.reversalOf||reversed.has(e.id))continue;if(e.amountCents>0)charges+=e.amountCents;else credits-=e.amountCents;if(e.kind==='payment')payments-=e.amountCents;if(e.kind==='refund')refunds+=e.amountCents;}
 const claims=db.prepare('SELECT id,document_id,claimed_cents,payment_date,state,entry_id,created_at,encrypted_review FROM v2_payment_claims WHERE registration_id=? ORDER BY id DESC').all(registrationId).map(r=>({id:r.id,documentId:r.document_id,amountCents:r.claimed_cents,paymentDate:r.payment_date,state:r.state,entryId:r.entry_id,createdAt:r.created_at,reason:r.encrypted_review?unseal(r.encrypted_review).reason:null}));
 return {currency:'ZAR',chargesCents:charges,creditsCents:credits,paymentsCents:payments,refundsCents:refunds,balanceCents:charges-credits,entries,claims};
}
export function submitPaymentClaim(db,{session,documentId,amount,paymentDate,reference,seal}){
 if(!session)fail('Login required');
 const value=cents(amount),date=checkDate(paymentDate),ref=note(reference,150);
 db.exec('BEGIN IMMEDIATE');
 try{
  proof(db,documentId,session.registrationId);
  if(!db.prepare('SELECT id FROM v2_access_accounts WHERE id=? AND registration_id=? AND active=1').get(session.accountId,session.registrationId))fail('Account revoked');
  if(db.prepare('SELECT id FROM v2_payment_claims WHERE document_id=?').get(documentId))fail('Proof already submitted');
  const id=Number(db.prepare('INSERT INTO v2_payment_claims(registration_id,account_id,document_id,claimed_cents,payment_date,encrypted_details,created_at) VALUES(?,?,?,?,?,?,?)').run(session.registrationId,session.accountId,documentId,value,date,seal({reference:ref}),now()).lastInsertRowid);
  db.exec('COMMIT');return {id,state:'Pending'};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export function reviewPaymentClaim(db,{id,decision,reason,bankReference,actor,seal,unseal}){
 if(!Number.isSafeInteger(id)||!['Accepted','Rejected'].includes(decision)||!actor)fail('Invalid review');
 db.exec('BEGIN IMMEDIATE');
 try{
  const row=db.prepare("SELECT * FROM v2_payment_claims WHERE id=? AND state='Pending'").get(id);
  if(!row)fail('Pending payment claim not found');
  let entryId=null,reviewReason='';
  if(decision==='Accepted'){
   proof(db,row.document_id,row.registration_id,true);
   const reference=note(bankReference,150);
   // Reject reused bank references for the same participant, even across manual entries.
   const payments=db.prepare("SELECT encrypted_details FROM v2_finance_entries WHERE registration_id=? AND kind='payment'").all(row.registration_id);
   if(payments.some(p=>unseal(p.encrypted_details).reference.toUpperCase()===reference.toUpperCase()))fail('Bank reference already recorded');
   entryId=insertEntry(db,{registrationId:row.registration_id,kind:'payment',amountCents:-row.claimed_cents,effectiveDate:row.payment_date,description:'Verified payment claim #'+row.id,reference,documentId:row.document_id,requestKey:'claim:'+row.id,actor,seal});
  }else reviewReason=note(reason,500);
  db.prepare('UPDATE v2_payment_claims SET state=?,entry_id=?,encrypted_review=?,reviewed_at=?,reviewed_by=? WHERE id=?').run(decision,entryId,seal({reason:reviewReason}),now(),actor,id);
  db.exec('COMMIT');return {id,registrationId:row.registration_id,state:decision,entryId};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
