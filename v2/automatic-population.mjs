import {sourceMappings} from './participant-reconciliation.mjs';
import {validCalendarDate,validEmail,validIdentificationNumber} from '../rules.mjs';
const expected={youth:145,solidarity:145,adult:120};
export function verifyMappings(fieldMap){
 const report={};
 for(const [source,map] of Object.entries(sourceMappings)){
  const keys=Object.keys(map), targets=Object.values(map);
  const invalid=keys.filter(k=>! /^[A-Z]{1,3}$/.test(k)||(!Object.hasOwn(fieldMap,map[k])&&!/^extra\.[a-z][a-z0-9_]*$/.test(map[k])));
  const duplicates=targets.filter((v,i)=>targets.indexOf(v)!==i);
  report[source]={expected:expected[source],mapped:keys.length,invalid,duplicates:[...new Set(duplicates)]};
  if(keys.length!==expected[source]||invalid.length||duplicates.length)throw Error('Invalid mapping registry: '+source);
 }
 return report;
}
const empty=v=>v===undefined||v===null||(typeof v==='string'&&!v.trim());
const safeText=new Set(['I','T','V','X','N','Q','BI','BJ']);
const safeExtra=new Set(['extra.middle_name','extra.residential_suburb','extra.school','extra.grade_2027','extra.scout_group','extra.scout_district','extra.guide_company','extra.guide_district','extra.occupation','extra.employer','extra.postal_street','extra.postal_suburb','extra.postal_city','extra.postal_code']);
function dateValue(v){
 if(validCalendarDate(v))return v;
 const m=/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(v);
 if(!m)return null;
 const d=m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
 return validCalendarDate(d)?d:null;
}
export function automaticPatch(source,raw,existing,fieldMap,{draft=false}={}){
 const patch={},review=[];
 for(const [col,key] of Object.entries(sourceMappings[source]||{})){
  const original=raw[col];if(empty(original))continue;
  const meta=raw._source_metadata?.cellTypes?.[col];
  if(typeof original!=='string'||original.length>3000||meta?.formulaCached||['e','b'].includes(meta?.type)){review.push({column:col,key,reason:'source type requires verification'});continue;}
  const value=original.trim();
  if(!empty(existing[key])){if(String(existing[key]).trim()!==value)review.push({column:col,key,reason:'existing value protected'});continue;}
  let normalized=null;
  if(safeExtra.has(key)&&(!meta||meta.type!=='n'||key==='extra.grade_2027'))normalized=value;
  else if(draft&&meta?.type!=='n'){
   if(safeText.has(key))normalized=value;
   else if(['Z','BN'].includes(key)&&validEmail(value))normalized=value;
   else if(['AA','BO'].includes(key)){
    const p=value.replace(/[ ()-]/g,'');if(/^\+[1-9]\d{7,14}$/.test(p))normalized=p;
   }else if(['P','R','CJ'].includes(key)){
    const options=fieldMap[key]?.options||[];normalized=options.find(o=>o.label.toLowerCase()===value.toLowerCase())?.label??null;
   }else if(['M','BZ','CA'].includes(key))normalized=null; // identity and travel dates require explicit verification
  }
  if(normalized!==null&&normalized!=='')patch[key]=normalized;else review.push({column:col,key,reason:'manual verification required'});
 }
 return {patch,review};
}
