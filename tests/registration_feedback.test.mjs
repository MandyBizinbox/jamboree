import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSection,normalize,visible} from '../rules.mjs';

const identity={A:'Adult Patrol Leaders',M:'1988-05-06',S:'9001015009012',L:'BirthSurname',
 'form_only.mother_current_surname':'CurrentSurname','form_only.father_surname':'FatherSurname'};

test('identity collected once in S and requires three parent surname values',()=>{
 const idx=0;
 const empty=validateSection({...identity,L:'','form_only.mother_current_surname':'','form_only.father_surname':''},idx);
 assert.ok(empty.some(e=>e.includes('Birth Surname')));
 assert.ok(empty.some(e=>e.includes('Current Surname')));
 assert.ok(empty.some(e=>e.includes("Father's Surname")));
 assert.equal(normalize(identity).S,'9001015009012');
});

test('emails must be confirmed exactly, except for case and surrounding whitespace',()=>{
 const v={...identity,Z:'parent@example.test','form_only.confirm_email_Z':'not-matching@example.test'};
 const section=validateSection(v,1);
 assert.ok(section.some(e=>e.includes('Confirm Email Address')));
 v['form_only.confirm_email_Z']=' PARENT@example.test ';
 assert.equal(validateSection(v,1).some(e=>e.includes('Confirm Email Address')),false);
});

test('conditional Yes No branches still respect source values',()=>{
 assert.equal(visible('FQ',{FP:'No'}),false);
 assert.equal(visible('FQ',{FP:'Yes'}),true);
 assert.equal(visible('EF',{ED:'No'}),false);
 assert.equal(visible('EF',{ED:'Yes',EE:'Other'}),true);
});

test('invalid nationality gives a helpful field name rather than an Excel column code',()=>{
 const values={...identity,R:'South African'};
 const issues=validateSection(values,0);
 assert.ok(issues.some(msg=>msg.includes('Nationality: Please select a valid country')));
 assert.equal(issues.some(msg=>msg.includes('R: invalid selection')),false);
});
