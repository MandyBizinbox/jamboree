import test from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {validEmail,validCalendarDate,needsGuardian,visible,normalize,validateAll} from '../rules.mjs';

test('JAM-02: adversarial email input is bounded and cannot trigger quadratic work',()=>{
 const bad='a'.repeat(50000)+'@example.test';
 const start=performance.now();
 for(let i=0;i<50;i++)assert.equal(validEmail(bad),false);
 assert.ok(performance.now()-start<1500,'Long email should be rejected promptly');
 assert.equal(validEmail('valid.parent@example.org'),true);
 assert.equal(validEmail('invalid@@example.org'),false);
});
test('JAM-08: invalid dates cannot bypass role-based guardian requirements',()=>{
 assert.equal(validCalendarDate('2027-02-30'),false);
 assert.equal(validCalendarDate('2027-02-28'),true);
 assert.equal(validCalendarDate('2027-13-12'),false);
 const youth={A:'Youth Participants',M:'1980-01-01',BK:'Mother'};
 assert.equal(needsGuardian(youth),true);
 assert.equal(visible('BI',youth),true);
 const incorrectDate={A:'Youth Participants',M:'not-a-date',BK:'Mother'};
 assert.equal(visible('BI',incorrectDate),true);
});
test('JAM-09: normalizing never silently consents to international Jamboree sharing',()=>{
 const v=normalize({A:'Youth Participants',M:'2014-01-01'});
 assert.notEqual(v.B,'Yes');
 const issues=validateAll(v);
 assert.ok(issues.some(t=>t.includes('Jamboree data sharing consent')));
 assert.ok(issues.some(t=>t.includes('medical')));
});
