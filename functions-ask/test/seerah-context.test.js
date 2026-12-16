'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {retrieveEvidence}=require('../assistant-retrieval');
const {focusQuestion}=require('../question-focus');
const history=[{role:'user',content:'hamare aakhri nabi ka kya naam tha'}];
test('birth follow-up retains Muhammad as subject',()=>{
 assert.match(focusQuestion('wo kahn paida huwe',history).query,/muhammad/);
 assert.equal(retrieveEvidence('wo kahn paida huwe',history,[]).evidence.length,0);
 assert.match(focusQuestion('pehli beti ka naam',history).query,/muhammad/);
});
test('Roman honorific and father spelling retain subject without external sources',()=>{
 assert.match(focusQuestion('aap saws ke abba ka kya naam tha?',history).query,/muhammad/);
 assert.equal(retrieveEvidence('aap saws ke abba ka kya naam tha?',history,[]).evidence.length,0);
});
