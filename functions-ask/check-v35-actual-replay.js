'use strict';
// Replay genuine failed v3.5 plan and model output. No live provider claims:
// one synthetic correction tests repair wiring after the real bad answer.
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex,searchHybrid}=require('./hybrid-retrieval');
const {answerHybridConversation}=require('./hybrid-conversation');
const {packEvidence}=require('./hybrid-context'),{prepareSpans}=require('./hybrid-spans');
const {ambiguousWordingSupport}=require('./hybrid-wording');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const fixture=require('./test/fixtures/hybrid-v35-real-answers.json');
const tests=require('./test/fixtures/hybrid-live-holdout.json');
(async()=>{
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=loadHybridIndex(docs),rows=[];
 for(const c of fixture.cases){
  const {plan:p}=c,expected=tests.find(t=>t.id===c.id).expected;
  const f=searchHybrid({index,question:c.question,language:c.language,plan:p.facets,understood:p.understood,sourceHints:p.sourceHints,limit:18});
  const wire=prepareSpans(packEvidence(f.evidence,[],2700),index);
  assert.ok(wire.some(e=>expected.includes(e.id)),'No direct source: '+c.id);
  for(const e of wire)for(const span of e.spans)assert.ok(['en','ur','roman','ar'].some(k=>index.byId.get(e.id)?.[k]?.includes(span.text)));
  rows.push({id:c.id,oldResult:c.oldResult,oldRefs:c.oldRaw.statements.flatMap(s=>s.support.map(r=>r.source_id)),newEvidence:wire.map(e=>e.id)});
  if(c.id==='U01'){
   assert.ok(expected.includes(wire[0]?.id),'Direct passage must outrank ambiguous repeated-action source');
   assert.ok(ambiguousWordingSupport({question:c.question,understood:p.understood,plan:p.facets,hints:p.sourceHints,raw:c.oldRaw,wire:c.oldWire}));
   assert.ok(ambiguousWordingSupport({question:c.question,understood:p.understood,plan:p.facets,hints:p.sourceHints,raw:c.oldRaw,wire}));
   let reviews=0;const events=[];
   const result=await answerHybridConversation({question:c.question,language:c.language,docs,index,key:'test',model:'test',preparedPlan:Promise.resolve({value:p}),deadlineMs:Date.now()+22000,trace:{record(s,d){events.push({s,d});}},call:async args=>{
    assert.equal(args.name,'islam_grounding_review');reviews++;
    if(reviews===1)return c.oldRaw; // actual failed provider response
    const e=args.input.evidence.find(x=>x.id==='hadith:ibnmajah:878');
    assert.ok(e?.spans.some(s=>s.text.includes('liman hamidah')));
    // A controlled correction for the local integration test; NOT live LLM.
    return {status:'answered',language:'roman',uncertainty:'none',statements:[{text:'Ruku se uthne par Sami Allahu liman hamidah, Allahumma Rabbana lakal-hamd padhna chahiye.',kind:'answer',support:[{source_id:e.id,span:e.spans.find(s=>s.text.includes('liman hamidah')).span}]}],repair_queries:[]};
   }});
   assert.equal(reviews,2);assert.equal(result.status,'answered');assert.ok(result.references.some(r=>r.id==='hadith:ibnmajah:878'));
   assert.ok(events.some(e=>e.s==='review_validation_failed'&&e.d.reason==='ambiguous-repeated-action-not-direct-speech'));
   rows.at(-1).actualWrongResponseBlocked=true;rows.at(-1).simulatedRepairAccepted=true;
  }
  if(c.id==='U04'){
   assert.ok(c.oldRaw.statements[0].support.some(r=>expected.includes(r.source_id)),'Valid alternate sources must not be marked wrong');
   rows.at(-1).verifiedAlternateSourceAssertion=true;
  }
 }
 console.log('V35_ACTUAL_REPLAY',JSON.stringify({sourceRevision:fixture.revision,sourceRun:fixture.runId,questions:rows.length,actualLiveCalls:0,actualWrongResponseBlocked:true,simulatedRepairAccepted:true,validAlternateSourceAssertion:true}));
 fs.writeFileSync(process.env.V35_REPLAY_OUTPUT||'v35-actual-replay-results.json',JSON.stringify({sourceRevision:fixture.revision,sourceRun:fixture.runId,rows},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
