import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');

test('National identification number is collected once and accepts international IDs',()=>{
 assert.match(js,/<label for="identity">Participant National Identification Number<\/label>/);
 assert.doesNotMatch(js,/pattern="\[0-9\]\{13\}"/);
 assert.match(js,/id="identity" type="text" maxlength="80"/);
 assert.match(js,/if\(c==='S'\)return ''/);
 assert.doesNotMatch(js,/Participant ID \/ Passport Number/);
});
test('all three public phone fields use country-dial-prefix selection',()=>{
 assert.match(js,/phoneColumns=new Set\(\['AA','BO','DV'\]\)/);
 assert.match(js,/data-prefix=/);
 assert.match(js,/data-local=/);
});
test('all participant, guardian and emergency emails have confirmation inputs',()=>{
 assert.match(js,/emailColumns=new Set\(\['Z','BN','DU'\]\)/);
 assert.match(js,/Confirm Email Address/);
});
test('all yes no controls use radios with original Yes and No values',()=>{
 assert.match(js,/list\.includes\('Yes'\)&&list\.includes\('No'\)/);
 assert.match(js,/type="radio" name="answer-/);
 assert.match(js,/renderSection\(false\)/);
});
test('additional parent surnames are required without internal mapping text',()=>{
 assert.match(js,/form_only\.mother_current_surname/);
 assert.match(js,/form_only\.father_surname/);
 assert.doesNotMatch(js,/These additional surname details are kept with the registration/);
});
