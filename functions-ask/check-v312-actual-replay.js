'use strict';
// Offline counterfactual replay of the actual prior Groq plan/review JSON.
// No test answers are fabricated and no requests are made to the provider.
// This is NOT a substitute for live evaluation, which remains a release gate.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex}=require('./hybrid-retrieval');
const {answerHybridConversation}=require('./hybrid-conversation'),{cases:allCases,evaluateRow}=require('./qa-live-cases');
const captured=require('./test/fixtures/v311-actual-answer-replay.json');
(async()=>{
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=loadHybridIndex(docs);
 const digest=createHash('sha256');for(const d of docs)digest.update(JSON.stringify([d.id,d.en,d.ur,d.roman,d.ar])+'\n');
 const corpusMatches=digest.digest('hex')===captured.corpusDigest;
 if(!corpusMatches)console.log('REPLAY_CORPUS_CHANGED: validating captured selected spans against the current library.');
 const cases=allCases.filter(c=>captured.cases.some(x=>x.id===c.id));
 assert.equal(cases.length,captured.cases.length);
 const results=[];
 for(const c of cases){
  const before=captured.cases.find(x=>x.id===c.id);
  assert.equal(before.question,c.question);
  let responseIndex=0,wireIndex=0;
  const phases=[],events=[],start=Date.now();
  const result=await answerHybridConversation({question:c.question,language:before.language,docs,index,key:'offline-replay',model:captured.model,
   preparedPlan:Promise.resolve({value:before.plan||{intent:'search',understood:'',facets:[],sourceHints:[]}}),
   deadlineMs:start+22000,trace:{record(stage,data){if(stage==='source_precision_applied'||stage==='source_wording_completed')events.push(data);}},
   call:async args=>{
    assert.equal(args.name,'islam_grounding_review','Replay must use actual captured review');
    if(args.input.evidence?.[0]?.spans){
     const current=args.input.evidence.map(x=>({id:x.id,spans:x.spans}));
     const original=before.wire[wireIndex++];
     // Retrieval can change on a later revision. Where an original selected
     // citation is still present, its exact text must be identical. A direct
     // source recovery can independently replace missing evidence.
     const selected=before.responses[responseIndex]?.statements?.flatMap(s=>s.support||[])||[];
     for(const part of selected){
      const orig=original?.find(x=>x.id===part.source_id)?.spans.find(x=>x.span===part.span);
      const curr=current.find(x=>x.id===part.source_id)?.spans.find(x=>x.span===part.span);
      if(curr&&orig) assert.equal(curr.text,orig.text,c.id+' selected source span changed');
     }
     if(JSON.stringify(current)!==JSON.stringify(original))events.push({diagnostic:'retrieval-order-or-evidence-changed'});
    }
    assert.ok(responseIndex<before.responses.length,c.id+' requested an uncaptured response');
    phases.push({name:args.name,success:true});
    return structuredClone(before.responses[responseIndex++]);
   }});
  const row={id:c.id,question:c.question,language:before.language,status:result.status,answer:result.answer.text,references:result.references,notices:result.notices,latencyMs:Date.now()-start,phases};
  const checks=evaluateRow(row,c,index),pass=Object.values(checks).every(Boolean);
  results.push({...row,priorResult:before.priorResult,result:pass?'REPLAY_PASS':'REPLAY_FAIL',checks,events,recordedResponsesUsed:responseIndex});
  console.log(JSON.stringify({id:c.id,prior:before.priorResult,pass,answer:row.answer,refs:row.references.map(x=>x.id),checks,ms:row.latencyMs,events}));
 }
 fs.writeFileSync('v312-actual-answer-replay-results.json',JSON.stringify({mode:'offline captured actual Groq responses; zero new API calls',originalRunId:captured.runId,corpusMatches,results},null,2)+'\n');
 assert.ok(results.every(r=>r.result==='REPLAY_PASS'),'Captured-answer replay has failures');
 console.log('CAPTURED_ANSWER_REPLAY_PASS',results.length,'/ 29; no live provider calls');
})().catch(e=>{console.error(e);process.exitCode=1;});
