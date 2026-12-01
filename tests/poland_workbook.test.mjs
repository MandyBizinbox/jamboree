import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {columns} from '../rules.mjs';

const root=path.dirname(fileURLToPath(new URL('../server.mjs',import.meta.url)));

test('Poland Excel output preserves original workbook and all 197 columns',()=>{
 const row=Object.fromEntries(columns.map(c=>[c,'']));
 row.A='Youth Participants';
 row.S='9001015009012';
 row.AA='+27721234567';
 row.Z='synthetic@example.test';
 row.AW='I do feel comfortable';
 row.AZ='I feel comfortable';
 const run=spawnSync('python3',['export_template.py'],{
  cwd:root,input:JSON.stringify({columns,rows:[row]}),
  maxBuffer:50*1024*1024
 });
 assert.equal(run.status,0,String(run.stderr));
 const dir=mkdtempSync(path.join(tmpdir(),'wsj-excel-fidelity-'));
 try{
  const output=path.join(dir,'synthetic.xlsx');
  writeFileSync(output,run.stdout);
  const verify=spawnSync('python3',['scripts/verify_poland_workbook.py',output],{
   cwd:root,encoding:'utf8',maxBuffer:5*1024*1024
  });
  assert.equal(verify.status,0,verify.stderr||verify.stdout);
  assert.match(verify.stdout,/197 mapped columns/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
