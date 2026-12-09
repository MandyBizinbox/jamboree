import {validCalendarDate} from '../rules.mjs';
const now=()=>new Date().toISOString();
const fail=m=>{throw Object.assign(Error(m),{status:422});};
export const scopes=['general','outbound','return'];
export function migrateTravelGroups(db){
 db.exec(`
 CREATE TABLE IF NOT EXISTS v2_travel_groups(id INTEGER PRIMARY KEY,scope TEXT NOT NULL CHECK(scope IN ('general','outbound','return')),label TEXT NOT NULL,capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 5000),state TEXT NOT NULL CHECK(state IN ('Planning','Confirmed','Archived')),revision INTEGER NOT NULL DEFAULT 1,encrypted_details TEXT NOT NULL,updated_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS v2_travel_members(registration_id INTEGER NOT NULL REFERENCES registrations(id),scope TEXT NOT NULL,group_id INTEGER NOT NULL REFERENCES v2_travel_groups(id),member_role TEXT NOT NULL CHECK(member_role IN ('Member','Leader','Deputy')),updated_at TEXT NOT NULL,PRIMARY KEY(registration_id,scope));
 CREATE INDEX IF NOT EXISTS v2_travel_members_group ON v2_travel_members(group_id);
 CREATE TABLE IF NOT EXISTS v2_travel_events(id INTEGER PRIMARY KEY,registration_id INTEGER,group_id INTEGER,action TEXT NOT NULL,actor TEXT NOT NULL,created_at TEXT NOT NULL);
 `);
}
function str(v,max,required=false){if(typeof v!=='string'||v.length>max||(required&&!v.trim()))fail('Invalid group detail');return v.trim();}
function date(v){if(v&&!validCalendarDate(v))fail('Invalid group date');return v||'';}
export function saveTravelGroup(db,d,{seal,actor}){
 if(!scopes.includes(d.scope)||!['Planning','Confirmed','Archived'].includes(d.state)||!Number.isSafeInteger(d.capacity)||d.capacity<1||d.capacity>5000||!actor)fail('Invalid travel group');
 const label=str(d.label,100,true),start=date(d.startDate),end=date(d.endDate);
 if(start&&end&&start>end)fail('End date precedes start date');
 const details={startDate:start,endDate:end,meetingPoint:str(d.meetingPoint??'',300),meetingTime:str(d.meetingTime??'',100),instructions:str(d.instructions??'',2000)};
 db.exec('BEGIN IMMEDIATE');
 try{
 let id;
 if(d.id!=null){const old=db.prepare('SELECT * FROM v2_travel_groups WHERE id=?').get(d.id);
 if(!old||old.revision!==d.revision||old.scope!==d.scope)fail('Group changed or scope cannot be modified');
 const n=db.prepare('SELECT COUNT(*) AS n FROM v2_travel_members WHERE group_id=?').get(d.id).n;
 if(n>d.capacity||d.state==='Archived'&&n)fail('Remove or reassign members before archiving or reducing capacity');
 db.prepare('UPDATE v2_travel_groups SET label=?,capacity=?,state=?,encrypted_details=?,revision=revision+1,updated_at=? WHERE id=?').run(label,d.capacity,d.state,seal(details),now(),d.id);id=d.id;
 }else{id=Number(db.prepare('INSERT INTO v2_travel_groups(scope,label,capacity,state,encrypted_details,updated_at) VALUES(?,?,?,?,?,?)').run(d.scope,label,d.capacity,d.state,seal(details),now()).lastInsertRowid);}
 db.prepare('INSERT INTO v2_travel_events(group_id,action,actor,created_at) VALUES(?,?,?,?)').run(id,'group_saved',actor,now());
 db.exec('COMMIT');return {id};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export function assignTravelGroup(db,{ids,scope,groupId,memberRole,actor,unseal}){
 if(!Array.isArray(ids)||!ids.length||ids.length>1000||new Set(ids).size!==ids.length||ids.some(i=>!Number.isSafeInteger(i)||i<1)||!scopes.includes(scope)||!['Member','Leader','Deputy'].includes(memberRole)||!actor)fail('Invalid membership request');
 if(memberRole!=='Member'&&ids.length!==1)fail('Designate leaders individually');
 db.exec('BEGIN IMMEDIATE');
 try{
 for(const id of ids){const row=db.prepare('SELECT encrypted_data FROM registrations WHERE id=?').get(id);if(!row)fail('Participant not found');if(groupId!==null&&memberRole!=='Member'){const v=unseal(row.encrypted_data);if(!v.A||/youth/i.test(v.A)||!validCalendarDate(v.M)||v.M>new Date(new Date().setUTCFullYear(new Date().getUTCFullYear()-18)).toISOString().slice(0,10))fail('Leader must be a verified adult participant');}}
 if(groupId!==null){const group=db.prepare('SELECT * FROM v2_travel_groups WHERE id=?').get(groupId);if(!group||group.scope!==scope||group.state==='Archived')fail('Group unavailable');
 const members=db.prepare('SELECT registration_id FROM v2_travel_members WHERE group_id=?').all(groupId).map(r=>r.registration_id);
 if(new Set([...members,...ids]).size>group.capacity)fail('Group capacity exceeded');
 if(memberRole==='Leader'&&db.prepare("SELECT registration_id FROM v2_travel_members WHERE group_id=? AND member_role='Leader' AND registration_id<>?").get(groupId,ids[0]))fail('Group already has a leader; change the existing role first');
 }
 for(const id of ids){const old=db.prepare('SELECT group_id,member_role FROM v2_travel_members WHERE registration_id=? AND scope=?').get(id,scope);
 if(groupId===null)db.prepare('DELETE FROM v2_travel_members WHERE registration_id=? AND scope=?').run(id,scope);
 else db.prepare('INSERT INTO v2_travel_members(registration_id,scope,group_id,member_role,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(registration_id,scope) DO UPDATE SET group_id=excluded.group_id,member_role=excluded.member_role,updated_at=excluded.updated_at').run(id,scope,groupId,memberRole,now());
 db.prepare('INSERT INTO v2_travel_events(registration_id,group_id,action,actor,created_at) VALUES(?,?,?,?,?)').run(id,groupId??old?.group_id??null,scope+':'+(old?.group_id??'none')+':'+(old?.member_role??'none')+'->'+(groupId??'none')+':'+memberRole,actor,now());}
 db.exec('COMMIT');return {updated:ids.length};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export function travelGroups(db,unseal){return db.prepare('SELECT g.*,(SELECT COUNT(*) FROM v2_travel_members m WHERE m.group_id=g.id) AS assigned FROM v2_travel_groups g ORDER BY scope,label,id').all().map(g=>({id:g.id,scope:g.scope,label:g.label,capacity:g.capacity,state:g.state,revision:g.revision,assigned:g.assigned,...unseal(g.encrypted_details)}));}
export function participantGroups(db,id,unseal){return db.prepare('SELECT g.*,m.member_role FROM v2_travel_members m JOIN v2_travel_groups g ON g.id=m.group_id WHERE m.registration_id=? ORDER BY g.scope').all(id).map(g=>{const leaders=db.prepare("SELECT r.encrypted_data,m.member_role FROM v2_travel_members m JOIN registrations r ON r.id=m.registration_id WHERE m.group_id=? AND m.member_role IN ('Leader','Deputy') ORDER BY m.member_role DESC").all(g.id).map(r=>{const v=unseal(r.encrypted_data);return {name:[v.F,v.G].filter(Boolean).join(' '),role:r.member_role};});return {id:g.id,scope:g.scope,label:g.label,state:g.state,memberRole:g.member_role,leaders,...unseal(g.encrypted_details)};});}
