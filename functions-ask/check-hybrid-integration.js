'use strict';
// Full-corpus integration contract with deliberately mocked provider outputs.
// NOT a live model-quality test; the live workflow separately calls Groq.
const assert=require('node:assert/strict'),path=require('node:path');
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex}=require('./hybrid-retrieval');
const {answerHybridConversation}=require('./hybrid-conversation'),{createAssistantHandler}=require('./assistant-handler');
const {DEFAULT_MODEL}=require('./groq-client');
const valid=(text,ids,input)=>({status:'answered',language:'en',uncertainty:'none',repair_queries:[],statements:[{kind:'answer',text,support:ids.map(id=>({source_id:id,span:input?.evidence.find(e=>e.id===id)?.spans[0]?.span||999}))}]});

(async()=>{
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=loadHybridIndex(docs);
 const seen=[],phases=[];
 const question='What does the Quran say about entering other people’s houses without permission?';
 const call=async args=>{
  phases.push(args.name);
  if(args.name==='islam_search_plan')return {intent:'search',facets:[{kind:'quran',queries:['enter houses other than your own ask permission greet inhabitants'],groups:[],boost:[]}]};
  seen.push(args.input.evidence.map(e=>e.id));
  assert.equal(args.input.draft,undefined);return valid('Seek permission and greet the inhabitants before entering houses other than your own.',['quran:24:27'],args.input);
 };
 const h=createAssistantHandler({quickData:require('./quick_answers.json'),stats:require('./database_stats.json'),documents:async()=>docs,
  reserve:async(_,n)=>{assert.equal(n,3);return {};},key:()=> 'test',call,model:DEFAULT_MODEL,usePlanner:true,hybrid:true,groundingReview:true,log:()=>{}});
 const answer=await h({uid:'test',data:{protocol:2,question,replyLanguage:'en'}});
 assert.deepEqual(phases,['islam_search_plan','islam_grounding_review']);
 assert.ok(seen.every(ids=>ids.includes('quran:24:27')));
 assert.equal(answer.status,'answered');assert.match(answer.answer.text,/Seek permission/);
 assert.doesNotMatch(answer.answer.text,/without permission/);assert.ok(answer.references.every(r=>r.verified&&index.byId.has(r.id)));
 // A bad/empty first plan can be recovered through new evidence queries
 // from the first grounded review without a fourth provider call or a fixed question mapping.
 const repairedPhases=[];
 const repair=await answerHybridConversation({question:'Quran mein anaaj ya cheez tolne mein beimani kaise dekhi jati hai?',language:'en',docs,index,key:'test',model:DEFAULT_MODEL,
  call:async({name,input})=>{
   repairedPhases.push(name);
   if(name==='islam_search_plan')return {intent:'search',understood:'',facets:[]};
   if(repairedPhases.length===2)return {status:'insufficient',language:'en',uncertainty:'insufficient_evidence',statements:[],repair_queries:[{kind:'quran',query:'give full measure weight cheating weighing goods'}]};
   assert.ok(input.evidence.some(e=>['quran:83:1','quran:83:2','quran:83:3','quran:17:35'].includes(e.id)));
   const ref=input.evidence.find(e=>['quran:83:1','quran:83:2','quran:83:3','quran:17:35'].includes(e.id));
   return valid('Give full measure and weight honestly.',[ref.id],input);
  }});
 assert.equal(repair.status,'answered');assert.deepEqual(repairedPhases,['islam_search_plan','islam_grounding_review','islam_grounding_review']);
 // Explicit exact-reference queries don't substitute other source IDs.
 const exact=await answerHybridConversation({question:'Explain Quran 24:27',language:'en',docs,index,key:'test',model:DEFAULT_MODEL,
  call:async({name,input})=>{assert.notEqual(name,'islam_search_plan');assert.ok(input.evidence.every(e=>e.id==='quran:24:27'));return valid('Seek permission before entering houses other than your own.',['quran:24:27'],input);}});
 assert.equal(exact.status,'answered');
 let attempts=0;
 const corrected=await answerHybridConversation({question:'Explain Quran 24:27',language:'en',docs,index,key:'test',model:DEFAULT_MODEL,
  call:async({input})=>++attempts===1?valid('Invalid span.',['quran:24:27']):valid('Seek permission first.',['quran:24:27'],input)});
 assert.equal(attempts,2);assert.equal(corrected.status,'answered');
 const missing=await answerHybridConversation({question:'Quran 999:999',language:'en',docs,index,key:'test',model:DEFAULT_MODEL,call:()=>assert.fail('Invalid reference must not reach provider')});
 assert.equal(missing.status,'insufficient');
 // An unrelated source outside the retrieved evidence cannot be displayed.
 const bad=await answerHybridConversation({question:'Explain Quran 24:27',language:'en',docs,index,key:'test',model:DEFAULT_MODEL,call:async()=>valid('Wrong reference.',['quran:1:1'])});
 assert.equal(bad.status,'insufficient');assert.equal(bad.references.length,0);
 // Search hints are database lookup, not assertions. Invalid and out-of-kind
 // hints do not become evidence and an explicit reference retains precedence.
 const hinted=require('./hybrid-retrieval').searchHybrid({index,question:'What is the Quran teaching about a difficult situation?',sourceHints:[
 {kind:'quran',locator:'quran:94:6',query:'hardship ease'},
 {kind:'hadith',locator:'hadith:bukhari:1',query:'intentions'},
 {kind:'quran',locator:'quran:999:999',query:''}],limit:16});
 assert.ok(hinted.evidence.some(e=>e.id==='quran:94:6'));assert.ok(hinted.evidence.every(e=>e.kind==='quran'&&index.byId.has(e.id)));
 const wrongQuote=await answerHybridConversation({question:'Explain Quran 24:27',language:'en',docs,index,key:'test',model:DEFAULT_MODEL,call:async()=>valid('An invented detail.',['quran:24:27'])});
 assert.equal(wrongQuote.status,'insufficient');
 console.log('HYBRID INTEGRATION CHECKS PASS: actual corpus + production wiring + mocked provider; independent review, exact lookup, invalid reference rejection.');
})().catch(e=>{console.error(e);process.exitCode=1});
