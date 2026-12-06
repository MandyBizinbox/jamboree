import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=path.dirname(fileURLToPath(new URL('../server.mjs',import.meta.url)));
const server=readFileSync(path.join(root,'server.mjs'),'utf8');
const app=readFileSync(path.join(root,'public/app.js'),'utf8');

test('registration and CMT both support the Jamboree Number field',()=>{
 assert.match(server,/form_only\.jamboree_number/);
 assert.match(app,/id="jamboree-number"/);
 assert.match(app,/id="jamboree-admin"/);
});
test('owner deletion is reference selected and demands typed confirmation',()=>{
 assert.match(server,/\/api\/admin\/registrations\/delete/);
 assert.match(server,/adminRole\(req,\['owner'\]\)/);
 assert.match(server,/input\.confirm!=='DELETE '\+refs\.length\+' REGISTRATIONS'/);
 assert.match(server,/deletion_audit/);
});
test('roster imports match only verified identity or Jamboree Number',()=>{
 assert.match(server,/jamboreeHash\(v\.jamboreeNumber\)/);
 assert.match(server,/matchMethod:conflict\?/);
 assert.match(app,/Matched by Jamboree Number/);
 assert.match(app,/id="rosterstatus"/);
 assert.doesNotMatch(app,/ID needed to match automatically/);
 assert.match(app,/parseRosterImport/);
});
test('CMT account management supports role, active flag and password reset',()=>{
 assert.match(server,/\/api\/admin\/users\/manage/);
 assert.match(server,/activeOwners<=1/);
 assert.match(app,/data-update-user/);
});
test('activity comfort radios preserve original Poland dropdown options',()=>{
 assert.match(app,/name="activity-\$\{q\.column\}"/);
 assert.match(app,/> Comfortable<\/label>/);
 assert.match(app,/> Not Comfortable<\/label>/);
 assert.match(app,/value="\$\{esc\(affirmative\)\}"/);
 assert.match(app,/value="\$\{esc\(negative\)\}"/);
});

test('CMT workspace provides separate navigable screens and registration filters',()=>{
 for(const screen of ['overview','registrations','roster','travel','export','settings'])assert.ok(app.includes('data-cmt-screen="'+screen+'"'));
 assert.match(app,/id="cmt-screen-nav"/);
 assert.match(app,/id="registration-search"/);
 assert.match(app,/id="registration-status"/);
 assert.match(app,/data-cmt-target="registrations"/);
 assert.match(app,/id="approvechosen"/);
 assert.match(app,/id="download-poland"/);
});

test('pending passports are explicit and do not export placeholder dates',()=>{assert.match(app,/id="passport-pending"/);assert.match(app,/1900-01-01/);assert.match(server,/passport_pending/);assert.match(server,/v\.BY='PENDING';v\.BZ='';v\.CA=''/);});

test('registration pages distinguish participant, guardian, emergency contact and citizenship holder',()=>{assert.match(app,/const participantSectionInstructions=/);assert.match(app,/Registration for:/);assert.doesNotMatch(app,/Traveller Details/);assert.match(app,/family member who holds EU\/EEA\/Swiss citizenship, NOT the participant/);assert.match(app,/const citizenshipHolderLabels=/);assert.match(app,/const label=registrationFieldLabel/);});

test('international identity and searchable country controls are supported',()=>{assert.match(app,/Participant National Identification Number/);assert.match(app,/data-choice-search/);assert.match(server,/validIdentificationNumber\(dat.identificationNumber\)/);assert.doesNotMatch(app,/pattern="\[0-9\]\{13\}"/);});

test('combined travel documents and explicit amendment access are supported',()=>{assert.match(app,/Participant Travel Documents & Visa Requirements/);assert.match(app,/form_only.same_travel_passport/);assert.match(app,/Continue My Registration/);assert.doesNotMatch(app,/id="amend-registration"/);assert.match(server,/registration_amendments/);assert.match(server,/\['Submitted','Approved','Exported'\]\.includes\(r.status\)&&validResumeCredential/);});

test('visa guidance is expandable and travel questions are conditional',()=>{assert.match(app,/function visaGuidance/);assert.match(app,/<details><summary>Who requires a Schengen visa/);assert.match(app,/form_only.travel_v2/);assert.match(server,/visa_intended_date/);});

test('visa requirement cannot be bypassed using the former unsure option',()=>{assert.doesNotMatch(app,/Unsure — request CMT assistance/);assert.match(app,/if\(!\['Yes','No'\]\.includes\(multiple\)\)return citizenship/);});
