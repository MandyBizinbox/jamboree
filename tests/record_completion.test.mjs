
import test from 'node:test';
import assert from 'node:assert/strict';
import {recordCompletion} from '../rules.mjs';
const fields=(v,privileged=true)=>recordCompletion(v,privileged).sections.flatMap(s=>s.fields);
const get=(v,key,privileged=true)=>fields(v,privileged).find(x=>x.key===key);
test('CMT completeness includes unanswered required and optional fields and preserves false values',()=>{
 const v={A:'International Service Team',F:'Test',M:'1990-01-01',ED:'No','form_only.regular_medication':'No','form_only.consent':false};
 assert.equal(get(v,'F').status,'Completed');
 assert.equal(get(v,'G').status,'Missing required');
 assert.equal(get(v,'U').status,'Optional unanswered');
 assert.equal(get(v,'BI').status,'Not applicable');
 assert.equal(get(v,'form_only.regular_medication').value,'No');
 assert.equal(get(v,'form_only.consent').status,'Invalid');
 assert.ok(recordCompletion(v,true).issues.length);
});
test('CMT completion does not disclose restricted health answers or validation issues',()=>{
 const v={A:'International Service Team',M:'1990-01-01',FP:'Yes',FQ:'Private condition','form_only.regular_medication':'Yes'};
 const report=recordCompletion(v,false);
 assert.equal(get(v,'FQ',false).status,'Restricted');
 assert.equal(get(v,'FQ',false).value,null);
 assert.equal(get(v,'form_only.regular_medication',false).value,null);
 assert.equal(report.issues.length,0);
 assert.ok(!JSON.stringify(report).includes('Private condition'));
});
test('CMT completion marks pending and conditional travel answers correctly',()=>{
 const v={A:'International Service Team',M:'1990-01-01',CC:'No, I do not need a visa','form_only.travel_v2':'Yes','form_only.additional_nationalities':'No','form_only.passport_pending':true};
 assert.equal(get(v,'form_only.passport_pending').status,'Pending');
 assert.equal(get(v,'BY').status,'Not applicable');
 assert.equal(get(v,'CL').status,'Not applicable');
 assert.equal(get(v,'form_only.sa_passport_number').status,'Not applicable');
});
