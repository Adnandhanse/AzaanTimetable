'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {retrieveEvidence}=require('../assistant-retrieval');
const {focusQuestion}=require('../question-focus');
const history=[{role:'user',content:'hamare aakhri nabi ka kya naam tha'}];
test('birth follow-up retains Muhammad as subject',()=>{
 assert.match(focusQuestion('wo kahn paida huwe',history).query,/muhammad/);
 assert.ok(retrieveEvidence('wo kahn paida huwe',history,[]).evidence.some(x=>x.id==='scholarly:qatar:prophet-biography'));
});
test('Roman honorific and father spelling retrieve historical source',()=>{
 assert.ok(retrieveEvidence('aap saws ke abba ka kya naam tha?',history,[]).evidence.some(x=>x.id==='scholarly:qatar:prophet-biography'));
});
