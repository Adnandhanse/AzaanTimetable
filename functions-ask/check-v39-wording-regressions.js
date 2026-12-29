'use strict';
// Offline regression for the actual incomplete answer in the latest log.
// The provider's latest planning trace wasn't supplied. Replay the earlier
// captured plan and an independently constructed partial-wording plan instead.
const assert=require('node:assert/strict'),path=require('node:path');
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex}=require('./hybrid-retrieval');
const {answerHybridConversation}=require('./hybrid-conversation');
const {recoverSpokenWording}=require('./hybrid-speech-completeness');
const {prepareSpans,checkSpanReview}=require('./hybrid-spans');
const {validateAnswer}=require('./conversational');
const fixture=require('./test/fixtures/v39-partial-wording-replay.json');
const prior=require('./test/fixtures/hybrid-v35-real-answers.json').cases[0].plan;
const {sourceRuleOK}=require('./qa-resume');
const holdout=require('./test/fixtures/hybrid-live-holdout.json').find(x=>x.id==='U01');
const {checkLanguageRegressions}=require('./check-v311-language-regressions');
const alternate={intent:'search',understood:'What should be recited when rising from bowing in prayer?',facets:[{kind:'hadith',queries:['what to say on rising from bowing','Rabbana wa lakal hamd after bowing'],groups:[],boost:[]}],sourceHints:[{kind:'hadith',query:'When the Prophet raised his head from bowing he said Rabbana wa lakal-hamd',locator:''}]};
(async()=>{
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=loadHybridIndex(docs);
 // Exact text and references from the 29-Dec CI log. The separate trace
 // was not supplied. Force only those two passages so this tests actual
 // recovery from outside the original evidence, rather than assuming the
 // correct narration was already shown to the reviewer.
 const refs=['hadith:ibnmajah:1239','hadith:nasai:1061'];
 const passages=refs.map(id=>{const d=index.byId.get(id);assert.ok(d);return {id,kind:d.kind,title:d.title,grades:d.grades,text:d.en};});
 const wire=prepareSpans(passages,index);
 const raw={status:'answered',language:'roman',uncertainty:'none',repair_queries:[],statements:[{kind:'answer',text:"Ruku se uthne par 'Rabbana wa lakal-hamd' (Our Lord, and to You be the praise) padhna chahiye.",support:refs.map(source_id=>({source_id,span:1}))}]};
 assert.ok(checkSpanReview(raw,passages,wire,index,'roman'),'the old exact-span check alone accepts the incomplete answer');
 const recoverStart=Date.now();
 const fixed=recoverSpokenWording({question:fixture.question,understood:'What should be recited after getting up from ruku?',language:'roman',raw,wire,passages,index,deadline:recoverStart+3000});
 assert.ok(fixed?.recovered,'complete source must be recovered from the actual app corpus');
 const checked=checkSpanReview(fixed.raw,fixed.passages,fixed.wire,index,'roman');assert.ok(checked);
 const recovered=validateAnswer(checked,{language:'roman',index,exact:{requested:false,requiresEvidence:true},allowedIds:new Set(fixed.passages.map(d=>d.id)),shownEvidence:new Map(fixed.passages.map(d=>[d.id,d.text]))});
 assert.equal(recovered.status,'answered');
 assert.ok(new RegExp(holdout.signal,'isu').test(recovered.answer.text));
 assert.ok(recovered.references.some(r=>holdout.expected.includes(r.id)||sourceRuleOK(r.quote,index.byId.get(r.id),holdout)));
 assert.ok(recovered.references.every(r=>index.byId.get(r.id).en.includes(r.quote)));
 console.log(JSON.stringify({offlineReplay:true,actualProviderCalls:0,case:'29-Dec actual partial answer and refs',answer:recovered.answer.text,refs:recovered.references.map(r=>r.id),recoveryMs:Date.now()-recoverStart}));
 for(const plan of [prior,alternate]){
  let calls=0;
  const result=await answerHybridConversation({question:fixture.question,language:'roman',docs,index,key:'test',model:'test',preparedPlan:Promise.resolve({value:plan}),deadlineMs:Date.now()+22000,call:async args=>{
   calls++;assert.equal(calls,1,'source completeness recovery should not need another provider call');
   // Reuse same actual partial text, choose an available immutable source
   // span; previous real plan and alternate plan need not retrieve same IDs.
   const matched=args.input.evidence.flatMap(e=>e.spans.filter(s=>/rabbana/i.test(s.text)).map(s=>({source_id:e.id,span:s.span})));
   assert.ok(matched.length,'direct evidence available');
   const support=matched.find(x=>fixture.refs.includes(x.source_id))||matched.find(x=>holdout.expected.includes(x.source_id))||matched[0];
   return {status:'answered',language:'roman',uncertainty:'none',repair_queries:[],statements:[{kind:'answer',text:fixture.answer,support:[support]}]};
  }});
  assert.equal(result.status,'answered');assert.equal(calls,1);
  assert.ok(new RegExp(holdout.signal,'isu').test(result.answer.text),result.answer.text);
  assert.ok(result.references.some(r=>holdout.expected.includes(r.id)||sourceRuleOK(r.quote,index.byId.get(r.id),holdout)),JSON.stringify(result.references.map(r=>r.id)));
  assert.ok(result.references.every(r=>[r.source.en,r.source.ur,r.source.ar,r.source.roman].some(t=>typeof t==='string'&&t.includes(r.quote))));
  console.log(JSON.stringify({offlineReplay:true,actualProviderCalls:0,answer:result.answer.text,refs:result.references.map(r=>r.id),recordedOrAlternativePlan:plan===prior?'recorded':'alternative',mockReviewCalls:calls}));
 }
 await checkLanguageRegressions(docs,index);
})().catch(e=>{console.error(e);process.exitCode=1;});
