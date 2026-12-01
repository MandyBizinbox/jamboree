import test from 'node:test';
import assert from 'node:assert/strict';
import {visible,required,normalize,validateSection,publicSections} from '../rules.mjs';
import {readFileSync} from 'node:fs';

const dependent=['CN','CO','CP','CQ','CR','CS','CT'];
const requiredDetails=['CO','CQ','CR','CS','CT'];
const visaIndex=publicSections.findIndex(section=>section.section.startsWith('09.'));
assert.notEqual(visaIndex,-1,'Visa section must be present');

test('EU/EEA/Swiss family-member No hides and unrequires entire employer/education block',()=>{
 for(const answer of ['No','',undefined]){
  const values={CM:answer,CL:'I am a student','form_only.has_employer':'Yes'};
  for(const column of dependent){
   assert.equal(visible(column,values),false,column+' must be hidden');
   assert.equal(required(column,values),false,column+' must not be required');
  }
 }
});

test('EU/EEA/Swiss family-member Yes shows employer/education details with designated required fields',()=>{
 const values={CM:'Yes',CL:'I am not a student','form_only.has_employer':'No'};
 for(const column of dependent)assert.equal(visible(column,values),true,column+' must be visible');
 for(const column of requiredDetails)assert.equal(required(column,values),true,column+' must be required');
 for(const column of ['CN','CP'])assert.equal(required(column,values),false,column+' must remain optional');
});

test('switching answer to No strips stale family details before persistence and export',()=>{
 const source={A:'Adult Patrol Leaders',CM:'No',CL:'I am a student',CU:'Other',CV:'Relationship',...Object.fromEntries(dependent.map(col=>[col,'EXAMPLE VALUE']))};
 const cleaned=normalize(source);
 for(const column of [...dependent,'CU','CV'])assert.equal(cleaned[column],undefined,column+' must be cleared');
 const errors=validateSection(cleaned,visaIndex);
 assert.equal(errors.some(msg=>/Employer|Educational institution|address 1|Postcode|State/.test(msg)),false);
});

test('Yes enforces the designated family fields on the server',()=>{
 const source={CM:'Yes',CL:'I am not a student','form_only.has_employer':'No'};
 const errors=validateSection(source,visaIndex);
 for(const col of requiredDetails){
  assert.ok(errors.some(error=>error.toLowerCase().includes(String(col==='CT'?'country':col==='CQ'?'city':col==='CR'?'postcode':col==='CS'?'state':'address 1').toLowerCase())),col+' missing required error');
 }
});

test('browser rule mirrors server visibility and clears dependent answers on No',()=>{
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(js,/\['CN','CO','CP','CQ','CR','CS','CT'\]\.includes\(c\)\)return v\.CM==='Yes'/);
 assert.match(js,/key==='CM'&&values\.CM!=='Yes'/);
});
