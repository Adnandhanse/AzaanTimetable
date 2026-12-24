'use strict';
// Latest log proves a refusal and a valid alternate citation plus a typo.
// No latest actual provider artifact was supplied, so use the earlier
// recorded plan and controlled refusal/correction to test retrieval/wiring.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex,searchHybrid,evidenceFor}=require('./hybrid-retrieval');
const {packEvidence}=require('./hybrid-context'),{prepareSpans}=require('./hybrid-spans');
const {answerHybridConversation}=require('./hybrid-conversation');
const {referenceRulesOK}=require('./qa-resume');
const fixture=require('./test/fixtures/hybrid-v33-real-plans.json');
const tests=require('./test/fixtures/hybrid-live-holdout.json');
(async()=>{
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=loadHybridIndex(docs);
 const c=fixture.cases.find(c=>c.id==='R2'),p=c.plan;
 const alternatives=['tafsir:ur:4:163:2','tafsir:ur:3:33:1'];
 for(const plan of [{facets:[],understood:'',sourceHints:[]},p,{facets:[{kind:'all',queries:['first messenger']}],understood:'Who was the first prophet?',sourceHints:[]}]){
  const found=searchHybrid({index,question:c.question,language:c.language,plan:plan.facets,understood:plan.understood,sourceHints:plan.sourceHints,limit:18});
  const wire=prepareSpans(packEvidence(found.evidence,[],2700),index);
  assert.ok(alternatives.every(id=>wire.slice(0,4).some(e=>e.id===id)),'Independent direct commentary was lost');
  const passage=wire.find(e=>e.id===alternatives[0]);assert.ok(passage.spans.some(s=>s.text.includes('سب سے پہلے نبی آدم')&&s.text.includes('ضعیف جداً')));
  const commentary=wire.find(e=>e.id===alternatives[1]);assert.ok(commentary.spans.some(s=>s.text.includes('سب سے پہلے نبی')&&s.text.includes('آدم')&&s.text.includes('سب سے پہلا رسول')));
 }
 let reviews=0;const result=await answerHybridConversation({question:c.question,language:c.language,docs,index,key:'test',model:'test',preparedPlan:Promise.resolve({value:p}),deadlineMs:Date.now()+22000,call:async args=>{
  assert.equal(args.name,'islam_grounding_review');reviews++;
  if(reviews===1)return {status:'insufficient',language:'roman',uncertainty:'insufficient_evidence',statements:[],repair_queries:[]};
  const e=args.input.evidence.find(x=>x.id===alternatives[1]);assert.ok(e);
  const span=e.spans.find(s=>s.text.includes('سب سے پہلے نبی')&&s.text.includes('آدم')&&s.text.includes('سب سے پہلا رسول'));assert.ok(span);
  return {status:'answered',language:'roman',uncertainty:'none',statements:[{text:'Tafseer Ibn Kathir ki wazahat ke mutabiq, sabse pehle Nabi Adam alaihis salam hain aur Nuh alaihis salam pehle Rasool hain.',kind:'answer',support:[{source_id:e.id,span:span.span}]}],repair_queries:[]};
 }});
 assert.equal(reviews,2);assert.equal(result.status,'answered');assert.ok(result.references.some(r=>r.id===alternatives[1]));
 // The citation shown in the v3.6 log really contains the exact travel dua
 // and its Urdu meaning; do not accept the logged mistaken Urdu word.
 const u=tests.find(c=>c.id==='U16'),doc=index.byId.get('hadith:abudawud:2599');
 assert.ok(u.expected.includes(doc.id));assert.ok(doc.ur.includes('تابع کر دیا')&&doc.ur.includes('سبحان الذي سخر لنا هذا'));
 const ev=evidenceFor(doc,['سفر','سواری','دعا'],index.stop,'ur',true);assert.equal(ev.language,'ur');
 assert.ok(new RegExp(u.reject,'isu').test('اللہ نے سُخن (قابو) میں کر دی ہے۔'));
 assert.ok(!new RegExp(u.reject,'isu').test('اللہ نے سواری کو ہمارے تابع کر دیا۔'));
 const rows={previousRunContentFailures:2,roleSources:alternatives,controlledRefusalRepair:true,validTravelReference:doc.id,sourceTranslationAvailable:true,actualLiveCalls:0};
 console.log('V36_REGRESSION_CHECK',JSON.stringify(rows));
 fs.writeFileSync(process.env.V36_REGRESSION_OUTPUT||'v36-regression-results.json',JSON.stringify(rows,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
