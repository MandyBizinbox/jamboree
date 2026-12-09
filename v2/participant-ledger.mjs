// Same SQLite database and registration ID; no copy of canonical Poland values.
// Imported people without a registration remain encrypted in staging until promoted.
export const selectionStatuses=Object.freeze(['Pending','Approved','Waiting list','Declined']);
export const attendanceStatuses=Object.freeze(['Unconfirmed','Confirmed','Withdrawn','Cancelled']);
export function migrateParticipantLedger(db){
 db.exec(`
 CREATE TABLE IF NOT EXISTS v2_participant_status(
 registration_id INTEGER PRIMARY KEY REFERENCES registrations(id) ON DELETE CASCADE,
 selection TEXT NOT NULL DEFAULT 'Pending' CHECK(selection IN ('Pending','Approved','Waiting list','Declined')),
 attendance TEXT NOT NULL DEFAULT 'Unconfirmed' CHECK(attendance IN ('Unconfirmed','Confirmed','Withdrawn','Cancelled')),
 updated_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS v2_import_batches(
 id INTEGER PRIMARY KEY, source TEXT NOT NULL CHECK(source IN ('youth','solidarity','adult')),
 digest TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL,
 UNIQUE(source,digest)
 );
 CREATE TABLE IF NOT EXISTS v2_import_rows(
 id INTEGER PRIMARY KEY, batch_id INTEGER NOT NULL REFERENCES v2_import_batches(id),
 row_number INTEGER NOT NULL CHECK(row_number>1), encrypted_source TEXT NOT NULL,
 registration_id INTEGER REFERENCES registrations(id) ON DELETE SET NULL,
 state TEXT NOT NULL DEFAULT 'Pending' CHECK(state IN ('Pending','Linked','Ignored')),
 UNIQUE(batch_id,row_number)
 );
 CREATE TABLE IF NOT EXISTS v2_status_events(
 id INTEGER PRIMARY KEY, registration_id INTEGER NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
 previous_selection TEXT NOT NULL, previous_attendance TEXT NOT NULL,
 selection TEXT NOT NULL, attendance TEXT NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL
 );
 `);
}
export function listParticipantLedger(db,unseal){
 return db.prepare(`SELECT r.id,r.reference,r.status AS poland_status,r.encrypted_data,
 COALESCE(s.selection,'Pending') AS selection,
 COALESCE(s.attendance,'Unconfirmed') AS attendance
 FROM registrations r LEFT JOIN v2_participant_status s ON s.registration_id=r.id
 ORDER BY r.id`).all().map(r=>{
 const v=unseal(r.encrypted_data);
 return {id:r.id,reference:r.reference,polandStatus:r.poland_status,selection:r.selection,attendance:r.attendance,
 firstName:v.F||'',lastName:v.G||'',role:v.A||'',patrol:v.E||'',jamboreeNumber:v['form_only.jamboree_number']||'',eligible:r.selection==='Approved'&&r.attendance==='Confirmed'&&r.poland_status==='Approved'};
 });
}
export function setParticipantStatus(db,{registrationId,selection,attendance,actor,now=new Date().toISOString()}){
 if(!Number.isSafeInteger(registrationId)||registrationId<1||!actor) throw new Error('Invalid status request');
 if(!selectionStatuses.includes(selection)||!attendanceStatuses.includes(attendance)) throw new Error('Invalid status');
 if(attendance==='Confirmed'&&selection!=='Approved') throw new Error('Confirmed attendance requires approved selection');
 db.exec('BEGIN IMMEDIATE');
 try{
  if(!db.prepare('SELECT id FROM registrations WHERE id=?').get(registrationId)) throw new Error('Registration not found');
  const prev=db.prepare('SELECT selection,attendance FROM v2_participant_status WHERE registration_id=?').get(registrationId)||{selection:'Pending',attendance:'Unconfirmed'};
  if(prev.selection!==selection||prev.attendance!==attendance){
   db.prepare(`INSERT INTO v2_participant_status(registration_id,selection,attendance,updated_at) VALUES(?,?,?,?)
   ON CONFLICT(registration_id) DO UPDATE SET selection=excluded.selection,attendance=excluded.attendance,updated_at=excluded.updated_at`).run(registrationId,selection,attendance,now);
   db.prepare('INSERT INTO v2_status_events(registration_id,previous_selection,previous_attendance,selection,attendance,actor,created_at) VALUES(?,?,?,?,?,?,?)').run(registrationId,prev.selection,prev.attendance,selection,attendance,actor,now);
  }
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e;}
 return {registrationId,selection,attendance};
}
// The caller authenticates the CMT owner, parses XLSX with explicit type handling,
// verifies the workbook layout and computes SHA-256 over its original bytes.
export function stageImport(db,seal,{source,digest,rows,actor,now=new Date().toISOString()}){
 if(!['youth','solidarity','adult'].includes(source)||!/^[a-f0-9]{64}$/.test(digest)||!actor||!Array.isArray(rows)||rows.length>10000) throw new Error('Invalid import');
 db.exec('BEGIN IMMEDIATE');
 try{
  const prior=db.prepare('SELECT id FROM v2_import_batches WHERE source=? AND digest=?').get(source,digest);
  if(prior){db.exec('COMMIT');return {id:prior.id,repeated:true};}
  const id=Number(db.prepare('INSERT INTO v2_import_batches(source,digest,created_at,created_by) VALUES(?,?,?,?)').run(source,digest,now,actor).lastInsertRowid);
  const insert=db.prepare('INSERT INTO v2_import_rows(batch_id,row_number,encrypted_source) VALUES(?,?,?)');
  for(const row of rows){
   if(!Number.isSafeInteger(row.rowNumber)||row.rowNumber<2||!row.values||typeof row.values!=='object'||Array.isArray(row.values)) throw new Error('Invalid import row');
   insert.run(id,row.rowNumber,seal(row.values));
  }
  db.exec('COMMIT');return {id,repeated:false,count:rows.length};
 }catch(e){db.exec('ROLLBACK');throw e;}
}

export function bulkParticipantStatus(db,{ids,selection,attendance,actor,now=new Date().toISOString()}){
 if(!Array.isArray(ids)||!ids.length||ids.length>1000||new Set(ids).size!==ids.length||ids.some(id=>!Number.isSafeInteger(id)||id<1)||!actor)throw Error('Invalid participant selection');
 if(selection!==undefined&&!selectionStatuses.includes(selection))throw Error('Invalid selection');
 if(attendance!==undefined&&!attendanceStatuses.includes(attendance))throw Error('Invalid attendance');
 if(selection===undefined&&attendance===undefined)throw Error('Choose a status');
 db.exec('BEGIN IMMEDIATE');
 try{
  const changes=[];
  for(const id of ids){
   if(!db.prepare('SELECT id FROM registrations WHERE id=?').get(id))throw Error('Participant not found');
   const prev=db.prepare('SELECT selection,attendance FROM v2_participant_status WHERE registration_id=?').get(id)||{selection:'Pending',attendance:'Unconfirmed'};
   const next={selection:selection??prev.selection,attendance:attendance??prev.attendance};
   if(next.attendance==='Confirmed'&&next.selection!=='Approved')throw Error('Confirmed attendance requires approved selection');
   if(next.selection===prev.selection&&next.attendance===prev.attendance)continue;
   db.prepare('INSERT INTO v2_participant_status(registration_id,selection,attendance,updated_at) VALUES(?,?,?,?) ON CONFLICT(registration_id) DO UPDATE SET selection=excluded.selection,attendance=excluded.attendance,updated_at=excluded.updated_at').run(id,next.selection,next.attendance,now);
   db.prepare('INSERT INTO v2_status_events(registration_id,previous_selection,previous_attendance,selection,attendance,actor,created_at) VALUES(?,?,?,?,?,?,?)').run(id,prev.selection,prev.attendance,next.selection,next.attendance,actor,now);
   changes.push(id);
  }
  db.exec('COMMIT');return {changed:changes.length,ids:changes};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export function eligiblePolandRows(db){
 return db.prepare("SELECT r.id,r.updated_at,r.encrypted_data,s.updated_at AS participation_updated_at FROM registrations r JOIN v2_participant_status s ON s.registration_id=r.id WHERE r.status='Approved' AND s.selection='Approved' AND s.attendance='Confirmed' ORDER BY r.id").all();
}
