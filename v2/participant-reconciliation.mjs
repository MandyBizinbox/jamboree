// Canonical values use existing Poland column keys; additional fields use semantic keys.
// Pure functions: no database writes, no logging of personal information.
export const sourceMappings = Object.freeze({
 youth: Object.freeze({P:'G',Q:'F',R:'extra.middle_name',S:'I',T:'P',W:'S',X:'R',Y:'N',Z:'AA',AA:'extra.home_phone',AB:'Z',AC:'T',AD:'U',AE:'V',AF:'X',AK:'Q',AL:'AF',AO:'extra.school',AP:'extra.grade_2027',AS:'BJ',AT:'BI',AU:'BK',AV:'extra.guardian_id',AW:'BO',BA:'BN',DJ:'BY',DL:'BZ',DM:'CA',DI:'CB'}),
 solidarity: Object.freeze({P:'G',Q:'F',R:'extra.middle_name',S:'I',T:'P',U:'M',W:'S',X:'R',Y:'N',Z:'AA',AA:'extra.home_phone',AB:'Z',AC:'T',AD:'U',AE:'V',AF:'X',AK:'Q',AL:'AF',AO:'extra.school',AP:'extra.grade_2027',AS:'BJ',AT:'BI',AU:'BK',AV:'extra.guardian_id',AW:'BO',BB:'BN',DK:'BY',DM:'BZ',DN:'CA',DJ:'CB'}),
 adult: Object.freeze({R:'G',S:'F',T:'extra.middle_name',U:'I',V:'P',W:'M',X:'extra.reported_identity',Y:'R',Z:'N',AA:'AA',AB:'extra.business_phone',AD:'Z',AE:'T',AF:'U',AG:'V',AH:'X',AM:'Q',AN:'AF',AQ:'CJ',AR:'extra.occupation',AS:'extra.employer',DB:'BY',DD:'BZ',DE:'CA',DA:'CB'})
});
const blank = v => v === undefined || v === null || (typeof v === 'string' && !v.trim());
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
// Imported dates, phone numbers, option labels and identity values must be normalized
// and validated by the caller before invoking this function.
export function mapSourceRow(source,row) {
 const mapping=sourceMappings[source];
 if(!mapping) throw new Error('Unknown source');
 const candidates={}, unmapped={};
 for(const [column,value] of Object.entries(row)){
  if(blank(value)) continue;
  const key=mapping[column];
  if(key) candidates[key]=value; else unmapped[column]=value;
 }
 return {candidates,unmapped};
}
// No automatic overwrite, no inferred approval or payment, no inferred withdrawal.
// Caller must persist conflicts and provenance in encrypted storage.
export function reconcileCanonical(existing,candidates,{protectedFields=[]}={}) {
 const values={...existing}, changes=[], conflicts=[];
 const protectedSet=new Set(protectedFields);
 for(const [key,value] of Object.entries(candidates)){
  if(!/^(?:[A-Z]{1,2}|extra\.[a-z][a-z0-9_]*)$/.test(key) || blank(value)) continue;
  if(same(existing[key],value)) continue;
  if(blank(existing[key])&&!protectedSet.has(key)){
   values[key]=value; changes.push({key,value});
  } else conflicts.push({key,current:existing[key],proposed:value});
 }
 return {values,changes,conflicts};
}
export function matchParticipant(candidates,records){
 const identity=typeof candidates.S==='string'?candidates.S.trim().toUpperCase():'';
 if(!identity) return {status:'review',reason:'missing verified identity'};
 const matches=records.filter(r=>typeof r.S==='string'&&r.S.trim().toUpperCase()===identity);
 if(matches.length!==1) return {status:'review',reason:matches.length?'ambiguous identity':'no exact identity match'};
 return {status:'candidate',id:matches[0].id}; // approval required before attaching a source
}
