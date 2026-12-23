'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {suiteDigest,resumeRows}=require('../qa-resume');
const cases=['a','b','c','d'].map(id=>({id,question:id,expected:['quran:1:1'],signal:/answer/}));
const meta={revision:'same',architecture:'v35',model:'model',recordCount:10,suiteDigest:suiteDigest(cases),corpusDigest:'abc',runId:'2'};
const row=(c,result)=>({id:c.id,question:c.question,expected:c.expected,expectedSignal:c.signal.source,result,answer:result==='AUTO_CHECK_PASS'?'answer':'wrong',status:'answered',references:[],phases:[],latencyMs:100});
const report={...meta,runId:'1',cases:cases.map((c,i)=>row(c,['AUTO_CHECK_PASS','FAIL','ERROR','NOT_RUN_BATCH_LIMIT'][i]))};
const check=(r,c)=>({content:c.signal.test(r.answer)});
test('resume retains actual passing AND failing answers; retries only unfinished/error rows',()=>{
 const r=resumeRows(report,meta,cases,check);assert.deepEqual([...r.keys()],['a','b']);assert.equal(r.get('b').result,'FAIL');assert.equal(r.get('a').originalRunId,'1');
});
test('resume rejects revision, model, architecture, corpus, or suite mismatch',()=>{
 for(const k of ['revision','model','architecture','recordCount','suiteDigest','corpusDigest'])assert.throws(()=>resumeRows({...report,[k]:'bad'},meta,cases,check),/mismatch/);
});
test('resume rejects duplicate, modified answers and same-run reports',()=>{
 assert.throws(()=>resumeRows({...report,cases:[...report.cases,report.cases[0]]},meta,cases,check),/duplicate/);
 assert.throws(()=>resumeRows({...report,cases:[{...report.cases[0],answer:'wrong'}]},meta,cases,check),/integrity/);
 assert.throws(()=>resumeRows({...report,runId:meta.runId},meta,cases,check),/different/);
});
test('suite digest changes when assertions change',()=>assert.notEqual(suiteDigest(cases),suiteDigest([{...cases[0],signal:/different/},...cases.slice(1)])));
