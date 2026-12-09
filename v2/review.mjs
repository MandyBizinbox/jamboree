import {mapSourceRow} from './participant-reconciliation.mjs';
const norm=v=>String(v??'').trim().toUpperCase().replace(/\s+/g,' ');
export function reviewRow(source,raw,records){
 const {candidates,unmapped}=mapSourceRow(source,raw);
 delete unmapped._source_metadata;
 const meta=raw._source_metadata?.cellTypes||{};
 const matches=records.filter(r=>{
  const v=r.values;
  return (norm(candidates.S)&&norm(candidates.S)===norm(v.S))||
    (norm(candidates.BY)&&norm(candidates.BY)===norm(v.BY))||
    (norm(candidates.F)&&norm(candidates.G)&&norm(candidates.F)===norm(v.F)&&norm(candidates.G)===norm(v.G));
 }).map(r=>({id:r.id,reference:r.reference,firstName:r.values.F,lastName:r.values.G,status:r.status}));
 const fields=Object.entries(candidates).map(([key,value])=>({key,value,columns:Object.keys(raw).filter(c=>mapSourceRow(source,{[c]:raw[c]}).candidates[key]!==undefined),requiresReview:true}));
 return {matches,fields,unmapped,cellTypes:meta};
}
export function selectedPatch(review,keys,existing,fieldMap){
 if(!Array.isArray(keys)||keys.length>250||new Set(keys).size!==keys.length)throw Error('Invalid field selection');
 const patch={};
 for(const key of keys){
  const field=review.fields.find(f=>f.key===key);
  if(!field||typeof field.value!=='string'||field.value.length>3000)throw Error('Invalid source field');
  if(!key.startsWith('extra.')&&!Object.hasOwn(fieldMap,key))throw Error('Unknown canonical field');
  // Identity, consent, role, dates, passport and enumerated values must use verified editing workflows.
  if(!key.startsWith('extra.')&&!['F','G','I','T','U','V','X'].includes(key))throw Error('Field requires verified editing');
  if(field.columns.some(c=>review.cellTypes[c]?.formulaCached||['n','e','b'].includes(review.cellTypes[c]?.type)))throw Error('Numeric, formula or error source requires manual verification');
  if(existing[key]!==undefined&&existing[key]!==null&&String(existing[key]).trim()!=='')throw Error('Existing value cannot be overwritten by import');
  patch[key]=field.value.trim();
 }
 return patch;
}

 // Bulk mode is deliberately narrower than individual review: exact textual national ID
 // AND both names, exactly one candidate, no cached formulas or numeric identifiers.
 // Only source linkage is automatic; canonical data changes need field review.
export function safeBulkCandidate(source,raw,records){
 const review=reviewRow(source,raw,records);
 const id=review.fields.find(f=>f.key==='S');
 const first=review.fields.find(f=>f.key==='F');
 const last=review.fields.find(f=>f.key==='G');
 if(!id||!first||!last||review.matches.length!==1)return null;
 if([id,first,last].some(f=>typeof f.value!=='string'||!f.value.trim()||f.columns.length!==1||f.columns.some(c=>review.cellTypes[c]?.formulaCached||['n','e','b'].includes(review.cellTypes[c]?.type))))return null;
 const target=records.find(r=>r.id===review.matches[0].id);
 if(!target||!norm(target.values.S)||norm(id.value)!==norm(target.values.S)||norm(first.value)!==norm(target.values.F)||norm(last.value)!==norm(target.values.G))return null;
 return {registrationId:target.id,reference:target.reference,firstName:target.values.F,lastName:target.values.G};
}
