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
test('priority execution keeps every case; invalid or duplicate IDs rejected and digest stays canonical',()=>{
 const {prioritizeCases}=require('../qa-resume'),suite=cases.map(c=>({...c,id:c.id.toUpperCase()}));
 assert.deepEqual(prioritizeCases(suite,'D,B').map(c=>c.id),['D','B','A','C']);
 assert.deepEqual(suite.map(c=>c.id),['A','B','C','D']);
 assert.throws(()=>prioritizeCases(suite,'Z'),/Invalid QA_PRIORITY_IDS/);
 assert.throws(()=>prioritizeCases(suite,'B,B'),/Invalid QA_PRIORITY_IDS/);
});
test('source-dependent caveats cannot be omitted merely by citing a second source',()=>{
 const {referenceRulesOK}=require('../qa-resume'),c={referenceRules:[{ids:['weak'],signal:'weak|zaeef'}]};
 assert.ok(referenceRulesOK({answer:'Attributed commentary',references:[{id:'commentary'}]},c));
 assert.equal(referenceRulesOK({answer:'Attributed commentary',references:[{id:'commentary'},{id:'weak'}]},c),false);
 assert.ok(referenceRulesOK({answer:'Attributed weak narration',references:[{id:'weak'}]},c));
 assert.notEqual(suiteDigest(cases),suiteDigest([{...cases[0],...c},...cases.slice(1)]));
});
test('automatic recovery merges partial batches, preserving FAIL and never discarding completed answers',()=>{
 const {mergeCheckpoints}=require('../qa-resume');
 const first={...meta,runId:'10',cases:[row(cases[0],'AUTO_CHECK_PASS'),row(cases[1],'FAIL')]};
 const next={...meta,runId:'11',cases:[row(cases[1],'AUTO_CHECK_PASS'),row(cases[2],'AUTO_CHECK_PASS')]};
 const merged=mergeCheckpoints([first,next],meta,cases,check);
 assert.deepEqual([...merged.retained.keys()],['a','b','c']);
 assert.equal(merged.retained.get('b').result,'FAIL');
 assert.deepEqual(merged.priorRunIds,['10','11']);
 assert.throws(()=>mergeCheckpoints([{...first,revision:'other'}],meta,cases,check),/mismatch/);
});
test('intentional partial batch pauses; provider auth and content failures still fail',()=>{
 const {qaOutcome}=require('../qa-resume');
 const pass={result:'AUTO_CHECK_PASS'};
 assert.equal(qaOutcome([pass,pass],2),'COMPLETE');
 assert.equal(qaOutcome([pass,{result:'NOT_RUN_BATCH_LIMIT'}],2),'PAUSED');
 assert.equal(qaOutcome([pass,{result:'ERROR',error:{kind:'quota'}}],2),'PAUSED');
 assert.equal(qaOutcome([pass,{result:'ERROR',error:{kind:'qa-budget'}}],2),'PAUSED');
 assert.equal(qaOutcome([pass,{result:'ERROR',error:{kind:'provider-auth'}}],2),'FAILED');
 assert.equal(qaOutcome([pass,{result:'FAIL'}],2),'FAILED');
 assert.equal(qaOutcome([pass,{result:'ERROR',error:{kind:'provider',status:400}}],2),'FAILED');
 assert.equal(qaOutcome([pass,{result:'ERROR',error:{kind:'provider',status:503}}],2),'PAUSED');
});
test('release gate rejects partial green run and spoofed completion; rechecks every row',()=>{
 const {verifyCompleteReport}=require('../qa-resume');
 const summary={AUTO_CHECK_PASS:4,FAIL:0,ERROR:0,NOT_RUN_PROVIDER_UNAVAILABLE:0,NOT_RUN_BATCH_LIMIT:0,NOT_RUN_CONTENT_BLOCKED:0,semanticManualReviewRequired:true};
 const good={...meta,runId:'10',outcome:'COMPLETE',summary,cases:cases.map(c=>row(c,'AUTO_CHECK_PASS'))};
 assert.equal(verifyCompleteReport(good,meta,cases,check).size,4);
 assert.throws(()=>verifyCompleteReport({...good,outcome:'PAUSED'},meta,cases,check),/incomplete/);
 assert.throws(()=>verifyCompleteReport({...good,cases:good.cases.slice(0,2)},meta,cases,check),/incomplete/);
 assert.throws(()=>verifyCompleteReport({...good,cases:[...good.cases.slice(0,3),row(cases[3],'FAIL')]},meta,cases,check),/Not all/);
 assert.throws(()=>verifyCompleteReport({...good,cases:[...good.cases.slice(0,3),{...good.cases[3],answer:'wrong'}]},meta,cases,check),/integrity/);
 assert.throws(()=>verifyCompleteReport({...good,revision:'stale'},meta,cases,check),/mismatch/);
});
test('equivalent exact source must establish the event and both requested wordings, not just a related report',()=>{
 const {sourceRuleOK}=require('../qa-resume');
 const c=require('./fixtures/hybrid-live-holdout.json').find(x=>x.id==='U01');
 const d={kind:'hadith',grades:['Sahih']};
 const full='When he raised his head from bowing, he would say “Sami Allahu liman hamidah, Rabbana wa lakal-hamd.”';
 assert.equal(sourceRuleOK(full,d,c),true);
 assert.equal(sourceRuleOK('When he raised his head from bowing, he said Rabbana wa lakal-hamd.',d,c),false);
 assert.equal(sourceRuleOK('He said Sami Allahu liman hamidah and then Rabbana wa lakal-hamd.',d,c),false);
 assert.equal(sourceRuleOK(full,{...d,grades:['Daif']},c),false);
 assert.equal(sourceRuleOK(full+' (Eclipse prayer)',d,c),false);
});
