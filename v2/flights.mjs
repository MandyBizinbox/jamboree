import {validCalendarDate} from '../rules.mjs';
const fail=m=>{throw Object.assign(Error(m),{status:422});};
const now=()=>new Date().toISOString();
export function migrateFlights(db){
 db.exec(`
 CREATE TABLE IF NOT EXISTS v2_flights(id INTEGER PRIMARY KEY,direction TEXT NOT NULL CHECK(direction IN ('outbound','return')),label TEXT NOT NULL,capacity INTEGER NOT NULL CHECK(capacity>=1),state TEXT NOT NULL CHECK(state IN ('Planning','Confirmed','Cancelled')),encrypted_details TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS v2_flight_assignments(registration_id INTEGER NOT NULL REFERENCES registrations(id),direction TEXT NOT NULL CHECK(direction IN ('outbound','return')),flight_id INTEGER NOT NULL REFERENCES v2_flights(id),booking_state TEXT NOT NULL CHECK(booking_state IN ('Reserved','Ticketed')),encrypted_booking TEXT NOT NULL,updated_at TEXT NOT NULL,PRIMARY KEY(registration_id,direction));
 CREATE INDEX IF NOT EXISTS v2_flight_manifest ON v2_flight_assignments(flight_id);
 CREATE TABLE IF NOT EXISTS v2_flight_events(id INTEGER PRIMARY KEY,registration_id INTEGER,flight_id INTEGER,action TEXT NOT NULL,actor TEXT NOT NULL,created_at TEXT NOT NULL);
 `);
}
const clean=(v,max=100)=>{if(typeof v!=='string'||!v.trim()||v.length>max)fail('Invalid flight detail');return v.trim();};
const optional=(v,max=100)=>v===undefined||v===''?'':clean(v,max);
function localDateTime(date,time,zone){
 if(!validCalendarDate(date)||typeof time!=='string'||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(time))fail('Invalid local flight date or time');
 try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{fail('Invalid airport time zone');}
 if(typeof zone!=='string'||!zone.includes('/'))fail('Use an IANA time zone');
 // Resolve local clock readings, rejecting nonexistent and ambiguous DST times.
 const target=date+'T'+time,base=Date.parse(target+'Z');
 const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const matches=[];
 for(let offset=-14*60;offset<=14*60;offset+=15){
  const instant=base+offset*60000;
  const p=Object.fromEntries(formatter.formatToParts(new Date(instant)).map(x=>[x.type,x.value]));
  if(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute===target)matches.push(instant);
 }
 if(matches.length!==1)fail('Ambiguous or nonexistent local airport time');
 return matches[0];
}
export function validateFlight(input){
 if(!['outbound','return'].includes(input.direction)||!['Planning','Confirmed','Cancelled'].includes(input.state)||!Number.isSafeInteger(input.capacity)||input.capacity<1||input.capacity>5000)fail('Invalid flight direction, status or capacity');
 if(!Array.isArray(input.segments)||!input.segments.length||input.segments.length>8)fail('Enter 1 to 8 flight segments');
 const segments=input.segments.map(s=>{
  const from=clean(s.from,3).toUpperCase(),to=clean(s.to,3).toUpperCase();
  if(!/^[A-Z]{3}$/.test(from)||!/^[A-Z]{3}$/.test(to)||from===to)fail('Use distinct three-letter airport codes');
  const number=clean(s.number,20).toUpperCase(),airline=clean(s.airline,100);
  if(!/^[A-Z0-9][A-Z0-9 -]{1,19}$/.test(number))fail('Invalid flight number');
  const departureZone=clean(s.departureZone,80),arrivalZone=clean(s.arrivalZone,80);
  const dep=localDateTime(s.departureDate,s.departureTime,departureZone),arr=localDateTime(s.arrivalDate,s.arrivalTime,arrivalZone);
  if(arr<=dep)fail('Arrival must follow departure');
  return {from,to,number,airline,departureDate:s.departureDate,departureTime:s.departureTime,departureZone,arrivalDate:s.arrivalDate,arrivalTime:s.arrivalTime,arrivalZone,departureUtc:new Date(dep).toISOString(),arrivalUtc:new Date(arr).toISOString()};
 });
 for(let i=1;i<segments.length;i++)if(segments[i-1].to!==segments[i].from||segments[i-1].arrivalUtc>=segments[i].departureUtc)fail('Connecting segments must share an airport and follow chronological order');
 const edge=input.direction==='outbound'?segments.at(-1):segments[0];
 if((input.direction==='outbound'?edge.to:edge.from)!=='GDN')fail('Poland flight endpoint must be GDN (Lech Walesa Airport); other arrival arrangements use existing travel controls');
 const firstSchengen=input.direction==='outbound'?clean(input.firstSchengen,100):'';
 return {direction:input.direction,label:clean(input.label),capacity:input.capacity,state:input.state,details:{segments,firstSchengen,notes:optional(input.notes,1000)}};
}
export function saveFlight(db,input,{seal,actor}){
 const f=validateFlight(input);
 db.exec('BEGIN IMMEDIATE');
 try{
  let id;
  if(input.id!==undefined&&input.id!==null){
   const old=db.prepare('SELECT * FROM v2_flights WHERE id=?').get(input.id);
   if(!old||old.revision!==input.revision||old.direction!==f.direction)fail('Flight changed or direction cannot be edited');
   const used=db.prepare('SELECT COUNT(*) AS n FROM v2_flight_assignments WHERE flight_id=?').get(old.id).n;
   if(f.capacity<used||f.state==='Cancelled'&&used)fail('Reassign passengers before reducing capacity or cancelling');
   db.prepare('UPDATE v2_flights SET label=?,capacity=?,state=?,encrypted_details=?,revision=revision+1,updated_at=? WHERE id=?').run(f.label,f.capacity,f.state,seal(f.details),now(),old.id);id=old.id;
  }else{id=Number(db.prepare('INSERT INTO v2_flights(direction,label,capacity,state,encrypted_details,updated_at) VALUES(?,?,?,?,?,?)').run(f.direction,f.label,f.capacity,f.state,seal(f.details),now()).lastInsertRowid);}
  db.prepare('INSERT INTO v2_flight_events(flight_id,action,actor,created_at) VALUES(?,?,?,?)').run(id,'catalogue_saved',actor,now());
  db.exec('COMMIT');return {id};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export function flightCatalogue(db,unseal){
 return db.prepare('SELECT f.*, (SELECT COUNT(*) FROM v2_flight_assignments a WHERE a.flight_id=f.id) AS assigned FROM v2_flights f ORDER BY direction,id').all().map(f=>({id:f.id,direction:f.direction,label:f.label,capacity:f.capacity,state:f.state,revision:f.revision,assigned:f.assigned,...unseal(f.encrypted_details)}));
}
export function assignFlights(db,{ids,direction,flightId,bookingState='Reserved',bookingReference='',actor,seal}){
 if(!Array.isArray(ids)||!ids.length||ids.length>1000||new Set(ids).size!==ids.length||ids.some(id=>!Number.isSafeInteger(id)||id<1)||!['outbound','return'].includes(direction)||!['Reserved','Ticketed'].includes(bookingState))fail('Invalid assignment');
 if(bookingReference&&ids.length!==1)fail('Booking references are entered individually');
 const booking=optional(bookingReference,100);
 db.exec('BEGIN IMMEDIATE');
 try{
  for(const id of ids)if(!db.prepare('SELECT id FROM registrations WHERE id=?').get(id))fail('Participant not found');
  if(flightId!==null){
   const f=db.prepare('SELECT * FROM v2_flights WHERE id=?').get(flightId);
   if(!f||f.direction!==direction||f.state==='Cancelled'||bookingState==='Ticketed'&&f.state!=='Confirmed')fail('Flight not available for requested assignment');
   const assigned=db.prepare('SELECT registration_id FROM v2_flight_assignments WHERE flight_id=?').all(flightId).map(x=>x.registration_id);
   if(new Set([...assigned,...ids]).size>f.capacity)fail('Flight capacity exceeded');
  }
  for(const id of ids){
   if(flightId===null)db.prepare('DELETE FROM v2_flight_assignments WHERE registration_id=? AND direction=?').run(id,direction);
   else db.prepare('INSERT INTO v2_flight_assignments(registration_id,direction,flight_id,booking_state,encrypted_booking,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(registration_id,direction) DO UPDATE SET flight_id=excluded.flight_id,booking_state=excluded.booking_state,encrypted_booking=excluded.encrypted_booking,updated_at=excluded.updated_at').run(id,direction,flightId,bookingState,seal({reference:booking}),now());
   db.prepare('INSERT INTO v2_flight_events(registration_id,flight_id,action,actor,created_at) VALUES(?,?,?,?,?)').run(id,flightId,direction+(flightId===null?'_cleared':'_assigned'),actor,now());
  }
  db.exec('COMMIT');return {updated:ids.length};
 }catch(e){db.exec('ROLLBACK');throw e;}
}
export function itinerary(db,id,unseal){
 return db.prepare('SELECT a.*,f.label,f.state,f.revision,f.encrypted_details FROM v2_flight_assignments a JOIN v2_flights f ON f.id=a.flight_id WHERE a.registration_id=? ORDER BY a.direction').all(id).map(a=>({direction:a.direction,flightId:a.flight_id,label:a.label,state:a.state,bookingState:a.booking_state,bookingReference:unseal(a.encrypted_booking).reference,revision:a.revision,updatedAt:a.updated_at,...unseal(a.encrypted_details)}));
}
export function polandFlightFields(trips){
 const patch={};
 for(const t of trips){if(t.state!=='Confirmed')continue;
 if(t.direction==='outbound'){const s=t.segments.at(-1);Object.assign(patch,{CY:t.firstSchengen,DD:'Lech Walesa Airport',DE:s.arrivalDate,DF:s.arrivalTime,DG:'Flight',DH:s.number});}
 else{const s=t.segments[0];Object.assign(patch,{DJ:'Lech Walesa Airport',DK:s.departureDate,DL:s.departureTime,DM:'Flight',DN:s.number});}}
 return patch;
}
