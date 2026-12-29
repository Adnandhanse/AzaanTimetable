'use strict';
// Replay the exact failed final answer from the user's latest log. Raw
// provider JSON for this run was not supplied; reconstruct its support
// selection from the real app source, and use the previously captured plan.
// This is an offline regression, NOT a new Groq answer or live QA pass.
const assert=require('node:assert/strict');
const {readCorpus}=require('./corpus-loader');
const {loadHybridIndex}=require('./hybrid-retrieval');
const {answerHybridConversation}=require('./hybrid-conversation');
const {evaluateRow,cases}=require('./qa-live-cases');
const previous=require('./test/fixtures/v311-actual-answer-replay.json').cases.find(c=>c.id==='U10');
const failed='Qur’an ki tilawat ko mashhoor (mashhood) jo kaha gaya hai, woh fajr ki namaz (subah ki namaz) ke waqt ki tilawat hai.';
(async()=>{
 const docs=await readCorpus(__dirname+'/corpus.ndjson.gz'),index=loadHybridIndex(docs),events=[],phases=[];
 const result=await answerHybridConversation({question:previous.question,language:'roman',docs,index,key:'offline-regression',model:'mock',preparedPlan:Promise.resolve({value:previous.plan}),trace:{record(stage,data){events.push({stage,data});}},call:async args=>{
  assert.equal(args.name,'islam_grounding_review');phases.push({name:args.name,success:true});
  assert.equal(phases.length,1,'Source-backed alias should not spend another call');
  const source=args.input.evidence.find(e=>e.id==='quran:17:78'),span=source?.spans.find(s=>/witnessed/i.test(s.text));
  assert.ok(span,'Current corpus must have real selected evidence');
  return {status:'answered',language:'roman',uncertainty:'none',repair_queries:[],statements:[{kind:'answer',text:failed,support:[{source_id:source.id,span:span.span}]}]};
 }});
 const row={status:result.status,answer:result.answer.text,language:'roman',references:result.references,notices:result.notices,phases,latencyMs:0};
 const checks=evaluateRow(row,cases.find(c=>c.id==='U10'),index);
 assert.ok(events.some(e=>e.stage==='named_term_alias_repaired'));
 assert.ok(Object.values(checks).every(Boolean),JSON.stringify(checks));
 console.log(JSON.stringify({mode:'offline replay of actual final text with reconstructed support selection',original:failed,answer:row.answer,refs:row.references.map(r=>r.id),checks,simulatedReviewCalls:phases.length}));
})().catch(e=>{console.error(e);process.exitCode=1;});
