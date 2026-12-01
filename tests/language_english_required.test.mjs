import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {visible,required,validateSection,publicSections,fieldMap} from '../rules.mjs';

const english=['AG','AH','AI','AJ'];
const index=publicSections.findIndex(s=>s.section.startsWith('05.'));
test('English proficiency is required regardless of selected native language',()=>{
 for(const language of ['Afrikaans','English','isiXhosa','isiZulu','Other']){
  const v={AF:language};
  for(const col of english){
   assert.equal(visible(col,v),true,language+' '+col+' must be visible');
   assert.equal(required(col,v),true,language+' '+col+' must be required');
  }
  const errors=validateSection(v,index);
  for(const col of english){
   assert.ok(errors.some(issue=>issue.includes(fieldMap[col].field)||issue.toLowerCase().includes('english')),col+' must fail if blank');
  }
 }
});
test('English proficiency fields retain Poland mapping and remain independent of native language',()=>{
 const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(app,/English proficiency <span class="req">Required for everyone/);
 assert.match(app,/\['AG','AH','AI','AJ'\]\.includes\(q\.column\)/);
 assert.match(app,/English <span class="req">Required/);
});
