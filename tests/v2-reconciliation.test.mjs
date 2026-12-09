import test from 'node:test';
import assert from 'node:assert/strict';
import {mapSourceRow,reconcileCanonical,matchParticipant} from '../v2/participant-reconciliation.mjs';
test('all three sources map passport number to canonical Poland field',()=>{
 for(const [source,col] of [['youth','DJ'],['solidarity','DK'],['adult','DB']])
  assert.equal(mapSourceRow(source,{[col]:'TEST'}).candidates.BY,'TEST');
});
test('submitted values never silently overwritten',()=>{
 const result=reconcileCanonical({BY:'CURRENT'},{BY:'LEGACY',I:'Preferred'});
 assert.equal(result.values.BY,'CURRENT');
 assert.equal(result.values.I,'Preferred');
 assert.equal(result.conflicts.length,1);
});
test('protected empty field requires review',()=>{
 assert.equal(reconcileCanonical({},{BY:'TEST'},{protectedFields:['BY']}).conflicts.length,1);
});
test('unknown headers are retained, not interpreted as attendance',()=>{
 assert.deepEqual(mapSourceRow('youth',{I:'unknown'}).unmapped,{I:'unknown'});
});
test('identity matching never automatically attaches or creates a participant',()=>{
 assert.equal(matchParticipant({S:'TEST'},[{id:1,S:'TEST'},{id:2,S:'TEST'}]).status,'review');
 assert.deepEqual(matchParticipant({S:'TEST'},[{id:1,S:'TEST'}]),{status:'candidate',id:1});
 assert.equal(matchParticipant({},[]).status,'review');
});
test('repeated reconciliation is idempotent for identical values',()=>{
 const first=reconcileCanonical({},{F:'Example'});
 assert.deepEqual(reconcileCanonical(first.values,{F:'Example'}).changes,[]);
});
