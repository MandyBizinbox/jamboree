#!/usr/bin/env node
/**
 * Passive read-only post-deployment verification.
 * NEVER writes registration data, authenticates users, or submits a form.
 * Requires Node 22+ and network access to the Scouts SA deployment.
 */
const target=process.argv[2];
if(!target)throw Error('Usage: node scripts/verify_public_release.mjs https://wsj26.scouts.org.za');
const url=new URL(target);
if(url.protocol!=='https:')throw Error('Only HTTPS release URLs are permitted');
let failed=0;
function report(label,ok,detail=''){
 console.log((ok?'PASS ':'FAIL ')+label+(detail?' ('+detail+')':''));
 if(!ok)failed++;
}
async function get(route){
 const result=await fetch(new URL(route,url),{method:'GET',redirect:'manual',signal:AbortSignal.timeout(10000)});
 const ct=result.headers.get('content-type')||'';
 return {result,body:ct.includes('json')?await result.json():await result.text()};
}
try{
 const [landing,privacy,status,schema]=await Promise.all([
  get('/register/?fbclid=passive-test'),
  get('/privacy'),
  get('/api/registration-status'),
  get('/api/schema')
 ]);
 if(landing.result.status===401||landing.result.status===403){
  console.log('Temporary HTTP Basic Auth or access firewall appears enabled. Coordinate an authenticated inspection with John.');
  process.exit(2);
 }
 report('Registration page returns HTML',landing.result.ok&&typeof landing.body==='string'&&landing.body.includes('Registration'));
 report('Privacy notice route exists',privacy.result.ok&&typeof privacy.body==='string'&&privacy.body.includes('privacy notice'));
 report('Registration status endpoint exists',status.result.ok&&status.body?.closesAt==='2026-12-10T00:00:00+02:00');
 report('Expected public schema available',schema.result.ok&&Array.isArray(schema.body?.roles)&&Array.isArray(schema.body?.troops));
 report('Turnstile site key available',Boolean(schema.body?.turnstileSiteKey));
 report('HTTPS HSTS',Boolean(landing.result.headers.get('strict-transport-security')));
 report('No-referrer policy',landing.result.headers.get('referrer-policy')==='no-referrer');
 report('X-Content-Type-Options nosniff',landing.result.headers.get('x-content-type-options')==='nosniff');
 report('Privacy approval gate set',schema.body?.registrationPrivacyReady===true);
 console.log('NOTE: passive checks cannot verify admin permissions, backup restore, synthetic submission, Turnstile siteverify or security audit closure.');
 process.exitCode=failed?1:0;
}catch(error){
 console.error('Passive verification could not complete:',error.message);
 process.exitCode=1;
}
