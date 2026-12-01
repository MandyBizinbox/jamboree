import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalize,validateAll} from '../rules.mjs';

const html=readFileSync(new URL('../public/privacy.html',import.meta.url),'utf8');
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const server=readFileSync(new URL('../server.mjs',import.meta.url),'utf8');

test('final sharing-consent checkbox is enabled and never preselected by default',()=>{
 assert.match(app,/id="gdpr-consent"/);
 assert.doesNotMatch(app,/id="gdpr-consent"[^\n]*disabled/);
 assert.match(app,/being shared with the Polish Jamboree organizers and authorized WOSM members/);
 assert.match(app,/values\.B=\$\('#gdpr-consent'\)\.checked\?'Yes':'No'/);
});
test('published privacy notice supports sharing consent without a fictitious agreement URL',()=>{
 assert.match(html,/WOSM/);
 assert.doesNotMatch(html,/Draft version/);
 assert.doesNotMatch(server,/if\(isProd&&!privacyReady\)return deny\(res,503,'Official consent documents are not yet approved\.'/);
 assert.match(server,/internationalSharingConsent:v\.B/);
});
test('user must explicitly consent to international sharing and all other separate consents',()=>{
 const v=normalize({A:'Adult Patrol Leaders',M:'1988-01-01',S:'9001015009009'});
 assert.notEqual(v.B,'Yes');
 assert.ok(validateAll(v).some(x=>x.includes('Jamboree data sharing consent')));
});
