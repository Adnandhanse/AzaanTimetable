'use strict';
// Reproduce the latest real failure against the actual corpus. No API calls,
// no fake passing final answer: assert only the evidence received by the model
// and re-evaluate real captured answers under the corrected assertion rubric.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex}=require('./hybrid-retrieval');
const {answerHybridConversation}=require('./hybrid-conversation');
const {historicalEvent,temporalEvidence}=require('./hybrid-temporal-retrieval');
const {cases,evaluateRow}=require('./qa-live-cases');
const fixture=require('./test/fixtures/v316-actual-live-failures.json');
(async()=>{
 const docs=await readCorpus(__dirname+'/corpus.ndjson.gz'),index=loadHybridIndex(docs);
 const digest=createHash('sha256'); for(const d of docs)digest.update(JSON.stringify([d.id,d.en,d.ur,d.roman,d.ar])+'\n');
 assert.equal(digest.digest('hex'),fixture.corpusDigest,'Fixture must match real corpus');
 const c=cases.find(c=>c.question===fixture.question),originalReview=JSON.parse(fixture.reviewText);
 let reviews=0;const selected=[],events=[];
 const result=await answerHybridConversation({question:fixture.question,language:fixture.language,docs,index,key:'offline-test',model:'mock',preparedPlan:Promise.resolve({value:fixture.plan}),trace:{record(stage,data){events.push({stage,data});}},call:async args=>{
  assert.equal(args.name,'islam_grounding_review');reviews++;
  const ref=args.input.evidence.find(e=>c.expected.includes(e.id)&&e.spans.some(s=>/Prophet die\?/i.test(s.text)&&/died on Monday/i.test(s.text)));
  assert.ok(ref,'Current actual plan must send direct timing evidence, not unrelated birth or death passages');
  selected.push(ref.id);
  // Preserve the real failed provider response; it may still not answer.
  // No simulated successful review is counted as a real answer.
  return structuredClone(originalReview);
 }});
 assert.ok(reviews>=1);
 assert.ok(events.some(e=>e.stage==='hybrid_temporal_evidence'));
 for(const [question,understood] of [
  [fixture.question,'When did the death of Prophet Muhammad take place?'],
  [fixture.question,'When did the Prophet Muhammad pass away?'],
  [fixture.question,'When did the Prophet Muhammad die?'],
 ]) {
  const found=temporalEvidence({index,question,understood});
  assert.ok(found.some(x=>c.expected.includes(x.id)&&/died on Monday/i.test(x.text)),understood+' should find source timing');
 }
 // Independent generic normalization, preserving identity and qualifier
 // for unrelated historical events (no answer data or expected IDs).
 assert.ok(historicalEvent('Ibrahim ki hijrat kab hui?',"When did Ibrahim's migration occur?").some(s=>s==='Ibrahim migrated'));
 assert.ok(historicalEvent('Musa ki paidaish kab hui?',"When did Musa’s birth take place?").some(s=>s==='Musa was born'));
 assert.deepEqual(historicalEvent('namaz kab padhni chahiye?','When should one pray?'),[]);
 for(const row of fixture.actualRubricFailures){
  const c=cases.find(c=>c.id===row.id);
  const checks=evaluateRow(row,c,index);
  assert.ok(Object.values(checks).every(Boolean),row.id+' actual answer fails corrected rubric '+JSON.stringify(checks));
  assert.equal(evaluateRow({...row,answer:'Mujhe nahi pata.'},c,index).answerSignal,false);
  assert.equal(evaluateRow({...row,references:[]},c,index).allReferencesExact,false);
 }
 // Independently replay the three real failures from the subsequent
 // full 32-question run. The new evidence must be from that same corpus.
 const next=require('./test/fixtures/v317-actual-live-failures.json');
 assert.equal(next.corpusDigest,fixture.corpusDigest);
 const label=next.u10;
 let labelCalls=0;
 const labelResult=await answerHybridConversation({question:label.question,language:label.language,docs,index,key:'offline-test',model:'mock',preparedPlan:Promise.resolve({error:Object.assign(Error('captured truncated plan'),{failureKind:'response'})}),call:async args=>{
  assert.equal(args.name,'islam_grounding_review');
  assert.ok(args.input.evidence.some(e=>e.id==='quran:17:78'),'literal source must survive invalid planner response');
  return structuredClone(label.reviews[Math.min(labelCalls++,label.reviews.length-1)]);
 }});
 assert.equal(labelResult.status,'answered','captured second response should preserve supported term');
 assert.ok(/mashhood/i.test(labelResult.answer.text)&&/fajr/i.test(labelResult.answer.text)&&!/mashhoor/i.test(labelResult.answer.text));
 assert.ok(labelResult.references.some(r=>r.id==='quran:17:78'));
 // This is a captured answer with authentic alternate edition references,
 // not a new provider response. Independently recheck every quoted span.
 const ameen=cases.find(c=>c.id==='U12'),ameenChecks=evaluateRow(next.u12,ameen,index);
 assert.ok(Object.values(ameenChecks).every(Boolean),JSON.stringify(ameenChecks));
 assert.equal(evaluateRow({...next.u12,references:[{...next.u12.references[0],id:'hadith:bukhari:1'}]},ameen,index).allReferencesExact,false);
 const comparison=next.n03,compEvents=[];let comparisonCalls=0;
 const compResult=await answerHybridConversation({question:comparison.question,language:comparison.language,docs,index,key:'offline-test',model:'mock',preparedPlan:Promise.resolve({value:comparison.plan}),trace:{record(stage,data){compEvents.push({stage,data});}},call:async args=>{
  assert.equal(args.name,'islam_grounding_review');
  assert.ok(args.input.evidence.some(e=>e.id==='quran:25:67'&&e.spans.some(s=>/extravagant nor niggardly|اسراف.*بخیلی/u.test(s.text))),'direct comparison source must reach reviewer');
  comparisonCalls++;
  // Never invent a passing live answer: replay the real incorrect review.
  return structuredClone(comparison.review);
 }});
 assert.equal(compResult.status,'insufficient','old incomplete comparison must not be exposed as a verified answer');
 assert.equal(comparisonCalls,2,'a direct-evidence repair should be attempted');
 assert.ok(compEvents.some(e=>e.stage==='review_validation_failed'&&e.data.reason==='comparison-direct-evidence-omitted'));
 console.log(JSON.stringify({runId:next.runId,actualLabelRepair:labelResult.answer.text,verifiedAlternateReferenceIds:next.u12.references.map(r=>r.id),comparisonDirectEvidenceReplayed:true,rejectedActualIncompleteAnswer:true,liveReleaseVerified:false}));
 console.log(JSON.stringify({mode:'actual current Groq plan and failed response replay; real corpus; zero API calls; no fake final answer',runId:fixture.runId,correctedEvidence:selected,providerReplayStatus:result.status,actualRubricRechecks:fixture.actualRubricFailures.map(x=>x.id),independentTemporalVariants:3,liveReleaseVerified:false}));
})().catch(e=>{console.error(e);process.exitCode=1;});
