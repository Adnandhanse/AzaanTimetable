'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {localResponse}=require('../assistant-local');
const {requestData}=require('../assistant-contract');
const {answerConversation}=require('../conversational');
const {createAssistantHandler}=require('../assistant-handler');
const {validatePlan,plannedEvidence}=require('../search-planner');
const {corpusIndex}=require('../assistant-retrieval');
const {prepareCorpus}=require('../core');
const {reserveQuota}=require('../quota');
const facts=require('../quick_answers.json'),stats=require('../database_stats.json');
const fixture=prepareCorpus([
 {id:'hadith:fixture:1',kind:'hadith',book:'bukhari',number:1,title:'Fixture',en:'A believer should speak good words or remain silent. Refrain from insulting your neighbour.',grades:[]},
 {id:'quran:fixture:2',kind:'quran',surah:1,number:2,title:'Fixture',en:'Keep your promises, for promises will be questioned.'},
 {id:'scholarly:external',kind:'scholarly',en:'Keep your promises, for promises will be questioned.'}
]);
test('the screenshot failures and script variants answer directly with app-owned references',async()=>{
 const handler=createAssistantHandler({quickData:facts,stats,documents:()=>assert.fail('local answer need not load corpus'),reserve:()=>assert.fail('local answer need not use quota'),key:()=>assert.fail('local answer need not call Gemini')});
 const cases=[
 ['islam k pilars kya hai ?','roman','hadith:bukhari:8',/5.*Shahadah/],
 ['din me kitni namaze hoti hai','roman','hadith:bukhari:46',/5.*Fajr.*Isha/],
 ['raat ki namaz ko kya bolte hai ?','roman','quran:17:79',/Isha.*Tahajjud/],
 ['What are the five pillars of Islam?','en','hadith:bukhari:8',/five pillars/],
 ['दिन में कितनी नमाज़ें होती हैं','hi','hadith:bukhari:46',/5 फ़र्ज़/],
 ['رات کی نماز کو کیا کہتے ہیں','ur','quran:24:58',/عشاء.*تہجد/],
 ['اسلام کے پانچ ارکان کیا ہیں','ur','hadith:bukhari:8',/5 بنیادی ارکان/]
 ];
 let history=[];
 for(const [question,language,id,pattern] of cases){
  const result=await handler({uid:'fixture',data:{question,replyLanguage:language,history}});
  assert.equal(result.status,'answered',question);assert.match(result.answer.text,pattern);
  assert.ok(result.references.some(r=>r.id===id&&r.verified));assert.equal(result.language,language);
  history=[...history.slice(-2),{role:'user',content:question},{role:'assistant',content:result.answer.text}];
 }
 for(const question of ['raat ki namaz kitni rakaat hai','islam ke pillars ke alag alag daleel','safar me din ki namaze kaise padhe','tahajjud ki namaz kaise padhe'])
  assert.equal(localResponse({...requestData({question}),quickData:facts,stats}),null,question);
});
test('planner handles unknown wording, independent facets, strict source limits and matches actual body text',async()=>{
 const plan={searches:[{kind:'hadith',groups:[['speak','speech'],['silent','silence']],boost:['good words']},{kind:'quran',groups:[['promises','covenant']],boost:['keep']}]};
 const search=validatePlan(plan);const index=corpusIndex(fixture);
 assert.deepEqual(plannedEvidence(index,search,'zuban aur wada ka khayal').map(x=>x.id),['hadith:fixture:1','quran:fixture:2']);
 let calls=[],reservation;
 const handler=createAssistantHandler({quickData:{facts:[]},stats,documents:async()=>fixture,reserve:async(uid,count)=>{reservation=count;},key:()=>'',usePlanner:true,
 call:async req=>{
  calls.push(req.name);assert.equal(req.maxAttempts,1);
  if(req.name==='islam_search_plan')return plan;
  assert.ok(req.input.evidence.some(e=>e.id==='hadith:fixture:1'));
  assert.ok(req.input.evidence.some(e=>e.id==='quran:fixture:2'));
  return {status:'answered',language:'en',statements:[{text:'Speak good words or remain silent.',kind:'answer',source_ids:['hadith:fixture:1']},{text:'Keep your promises.',kind:'answer',source_ids:['quran:fixture:2']}],citations:[{source_id:'hadith:fixture:1',quote:'A believer should speak good words or remain silent.'},{source_id:'quran:fixture:2',quote:'Keep your promises, for promises will be questioned.'}],uncertainty:'none'};
 }});
 const r=await handler({uid:'fixture',data:{question:'zuban aur wada ka khayal',replyLanguage:'en'}});
 assert.equal(reservation,2);assert.deepEqual(calls,['islam_search_plan','islam_conversation_answer']);
 assert.equal(r.status,'answered');assert.equal(r.references.length,2);assert.ok(r.references.every(x=>x.kind!=='scholarly'));
});
test('missing model plan safely falls back to lexical search, no unbounded retries',async()=>{
 let calls=0;
 const r=await answerConversation({question:'promises',history:[],language:'en',docs:fixture,usePlanner:true,call:async req=>{
  calls++;if(req.name==='islam_search_plan')throw Object.assign(Error('fixture timeout'),{failureKind:'timeout'});
  return {status:'answered',language:'en',statements:[{text:'Keep promises.',kind:'answer',source_ids:['quran:fixture:2']}],citations:[{source_id:'quran:fixture:2',quote:'Keep your promises, for promises will be questioned.'}],uncertainty:'none'};
 }});
 assert.equal(calls,2);assert.equal(r.status,'answered');
});
test('two provider call reservations cannot exceed the global daily budget',async()=>{
 const store=new Map(),db={collection:()=>({doc:id=>id}),runTransaction:async fn=>fn({get:async id=>({data:()=>store.get(id)}),set:(id,v)=>store.set(id,v)})};
 const args={db,uid:'a',now:Date.UTC(2026,0,1),globalLimit:3,providerCalls:2,timestamp:x=>x,limited:()=>Error('limit')};
 assert.equal((await reserveQuota(args)).usage.globalUsed,2);
 await assert.rejects(reserveQuota({...args,uid:'b'}),/limit/);
 assert.equal((await reserveQuota({...args,uid:'b',providerCalls:1})).usage.globalUsed,3);
});
