'use strict';
// Actual captured search-plan and malformed optional query replay using the
// real library. A source-backed MOCK answer is used solely to verify the
// correction pipeline; no fresh provider output is claimed.
const assert=require('node:assert/strict');
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex}=require('./hybrid-retrieval');
const {answerHybridConversation}=require('./hybrid-conversation');
const {parseChecked}=require('./groq-client'),{spanReviewSchema}=require('./hybrid-spans');
const {cases,evaluateRow}=require('./qa-live-cases');
const fixture=require('./test/fixtures/v315-actual-temporal-failure.json');
(async()=>{
 const docs=await readCorpus(__dirname+'/corpus.ndjson.gz'),index=loadHybridIndex(docs),c=cases.find(c=>c.question===fixture.question);
 const phases=[],events=[];let reviewed=0;
 const result=await answerHybridConversation({question:fixture.question,language:fixture.language,docs,index,key:'offline-test',model:'mock',preparedPlan:Promise.resolve({value:fixture.plan}),trace:{record(stage,data){events.push({stage,data});}},call:async args=>{
  phases.push({name:args.name,success:true});assert.equal(args.name,'islam_grounding_review');
  const ref=args.input.evidence.find(e=>c.expected.includes(e.id)&&e.spans.some(s=>/Monday/.test(s.text)));
  assert.ok(ref,'Actual previous plan must receive the relevant passage before every review');
  if(++reviewed===1)return parseChecked(fixture.reviewText,spanReviewSchema);
  const span=ref.spans.find(s=>/Monday/.test(s.text));
  return {status:'answered',language:'roman',uncertainty:'insufficient_evidence',repair_queries:[],statements:[{kind:'answer',text:'Riwayat ke mutabiq Nabi ﷺ ka intikal Peer (Monday) ke din hua tha.',support:[{source_id:ref.id,span:span.span}]}]};
 }});
 const row={status:result.status,language:'roman',answer:result.answer.text,references:result.references,notices:result.notices,phases,latencyMs:0};
 const checks=evaluateRow(row,c,index);assert.ok(Object.values(checks).every(Boolean),JSON.stringify(checks));assert.equal(reviewed,2);
 assert.ok(events.some(e=>e.stage==='hybrid_temporal_evidence'));
 console.log(JSON.stringify({mode:'offline captured plan+invalid auxiliary JSON replay; simulated final review; actual local evidence',originalRun:fixture.runId,firstEvidence:events.find(e=>e.stage==='hybrid_temporal_evidence').data,refs:row.references.map(r=>r.id),checks,providerCallsSimulated:reviewed}));
 // Additional adverse/underspecified plans, without a guessed member list.
 // These are retrieval checks, not claimed live answers.
 const listCases=[
 ['khulfaye rashidin ka naam btao','What are the names of the Rightly Guided Caliphs?',['rightly guided caliphs','names of first four caliphs','الخلفاء الراشدون']],
 ['4 khalifa k naam btao','Name the four caliphs.',['first four successors of Prophet Muhammad','caliph names','خلفاء النبي']],
 ['char khlifa ke nam btao','Name the four caliphs.',['caliph names','four caliphs','successors of prophet Muhammad']]
 ];
 for(const [question,understood,queries] of listCases){
  const plan={intent:'search',understood,facets:queries.map(q=>({kind:'all',queries:[q]})),sourceHints:[]};
  let confirmed=false;
  await answerHybridConversation({question,language:'roman',docs,index,key:'offline-test',model:'mock',preparedPlan:Promise.resolve({value:plan}),call:async args=>{
   const source=args.input.evidence.find(e=>e.id==='hadith:abudawud:4646'&&e.spans.some(s=>/caliphate/i.test(s.text)&&/Abu Bakr/i.test(s.text)&&/Uthman/i.test(s.text)&&/\bAli\b/i.test(s.text)));
   assert.ok(source,'Role-list source must reach first review even without guessed names: '+question);confirmed=true;
   return {status:'out_of_scope',language:'roman',uncertainty:'none',statements:[],repair_queries:[]};
  }});assert.ok(confirmed);
 }
 console.log('ROLE_LIST_RETRIEVAL',listCases.length,'/ 3, first-pass source evidence; no live calls');

})().catch(e=>{console.error(e);process.exitCode=1;});
