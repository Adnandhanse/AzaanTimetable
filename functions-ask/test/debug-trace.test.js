'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {debugRoute,cleanDebugHistory,createTrace,withTraceId,diagnosticReply}=require('../debug-trace');
const {assemble}=require('../export-rca');
const {geminiJson}=require('../gemini-client');
const {validateAnswer}=require('../conversational');
const {corpusIndex}=require('../assistant-retrieval');
const {createAssistantHandler}=require('../assistant-handler');
const {prepareCorpus}=require('../core');
const facts=require('../quick_answers.json'),stats=require('../database_stats.json');
const id='RCA-0123456789abcdef';
const env={ASK_AI_DEBUG_UID:'owner',ASK_AI_DEBUG_UNTIL_MS:'3000'};
const traceFixture=(opts={})=>{const lines=[];return {lines,trace:createTrace({id,emit:e=>lines.push(e),...opts})};};
const event=(lines,stage)=>assemble(lines,id).events.find(x=>x.stage===stage)?.data;
test('only the exact authenticated UID, explicit command and unexpired server setting enable tracing',()=>{
 const q=(uid,question,now=1000,e=env)=>debugRoute({uid,question,now,env:e});
 a.equal(q('owner','What is Islam?').kind,'normal');
 a.equal(q('owner','/debug-id').kind,'identity');
 a.equal(q('stranger','/rca question').kind,'denied');
 a.equal(q('owner','/rca question',3000).kind,'denied');
 a.equal(q('owner','/rca question',1000,{}).kind,'denied');
 a.equal(q('owner','/rca').kind,'empty');
 a.deepEqual(q('owner','/rca-fresh what is zakat?'),{kind:'trace',fresh:true,question:'what is zakat?'});
 a.deepEqual(q('owner','/rca what is zakat?'),{kind:'trace',fresh:false,question:'what is zakat?'});
});
test('diagnostic identity and trace notices never become LLM conversation context',()=>{
 const chat=[{role:'user',content:'/debug-id'},{role:'assistant',content:diagnosticReply('Your session UID: owner').answer.text},
  {role:'user',content:'/rca-fresh what is zakat?'},{role:'assistant',content:withTraceId({answer:{text:'Actual answer'},notices:[]},id).answer.text}];
 a.deepEqual(cleanDebugHistory(chat),[{role:'user',content:'what is zakat?'},{role:'assistant',content:'Actual answer'}]);
});
test('Gemini wire request and visible returned output are accurately traced; keys and thought text never appear',async()=>{
 const {lines,trace}=traceFixture();let wire;
 const key='fake-key-value-for-test';
 const output={status:'answered',language:'en'};
 const result=await geminiJson({key,trace,name:'islam_search_plan',instructions:'Search instructions',input:{question:'Test question'},schema:{type:'object'},maxTokens:100,
  log:()=>{},fetcher:async(url,options)=>{wire=JSON.parse(options.body);return {ok:true,status:200,json:async()=>({
   candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'DO NOT LOG HIDDEN REASONING'},{text:JSON.stringify(output)}]}}],
   usageMetadata:{promptTokenCount:20,candidatesTokenCount:5,totalTokenCount:25}})};}});
 a.deepEqual(result,output);
 a.deepEqual(event(lines,'gemini_request').body,wire);
 a.equal(event(lines,'gemini_response').returnedText,JSON.stringify(output));
 a.ok(!JSON.stringify(lines).includes(key));a.ok(!JSON.stringify(lines).includes('DO NOT LOG HIDDEN REASONING'));
});
test('incomplete output and HTTP quota failures are traceable without logging unsafe response body',async()=>{
 const {lines,trace}=traceFixture();const base={key:'secret-key-9999',trace,name:'islam_conversation_answer',instructions:'Fixture',input:{},schema:{},maxTokens:100,log:()=>{}};
 await a.rejects(geminiJson({...base,fetcher:async()=>({ok:true,status:200,json:async()=>({candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:'partial json'}]}}]})})}),e=>e.failureKind==='response');
 a.equal(event(lines,'gemini_response').finishReason,'MAX_TOKENS');
 a.equal(event(lines,'gemini_failure').kind,'response');
 const x=traceFixture();
 await a.rejects(geminiJson({...base,trace:x.trace,fetcher:async()=>({ok:false,status:429,json:()=>a.fail('Do not read HTTP error body')})}),e=>e.status===429);
 a.equal(event(x.lines,'gemini_failure').httpStatus,429);
});
test('trace chunks preserve exact Unicode, redact credentials, and flag incomplete export',()=>{
 const {lines,trace}=traceFixture({chunkChars:31});trace.addSecret('private-secret-value');
 trace.record('fixture',{text:'قرآن नमाज़ 😀 '.repeat(100),s:'private-secret-value'});
 trace.record('final_response',{status:'ok'});
 const wrapped=lines.map((e,i)=>i%2?{jsonPayload:e}:{textPayload:JSON.stringify(e)}).reverse();
 const full=assemble(wrapped,id);
 a.equal(full.complete,true);a.equal(full.events[0].data.text,'قرآن नमाज़ 😀 '.repeat(100));a.equal(full.events[0].data.s,'[REDACTED]');
 a.equal(assemble(wrapped.slice(0,-1),id).complete,false);
 const capped=traceFixture({maxBytes:20});capped.trace.record('oversize',{s:'x'.repeat(100)});
 a.equal(capped.lines[0].truncated,true);
});
const docs=prepareCorpus([{id:'quran:49:12',kind:'quran',surah:49,number:12,title:'Quran',en:'Do not backbite one another. Would any of you like to eat the flesh of his dead brother?',ur:'',ar:''}]);
test('citation and statement rejection trace identifies why the answer cannot pass validation',()=>{
 const {lines,trace}=traceFixture();
 const raw={status:'answered',language:'en',statements:[{kind:'answer',text:'Fixture answer.',source_ids:['quran:49:12']}],
  citations:[{source_id:'quran:49:12',quote:'This quotation does not exist in the library.'}],uncertainty:'none'};
 const r=validateAnswer(raw,{language:'en',index:corpusIndex(docs),exact:{requested:false},trace,allowedIds:new Set(['quran:49:12'])});
 a.equal(r.status,'insufficient');a.equal(event(lines,'citation_rejected').reason,'quote-not-in-original-source');
 a.equal(event(lines,'statement_rejected').reason,'statement-source-rejected-or-missing');
});
test('normal requests have no trace; local reviews do not call the provider; cache hit and fresh skip are recorded',async()=>{
 let calls=0,cacheReads=0;
 const {lines,trace}=traceFixture();
 const cached={status:'answered',answerMode:'conversation-v1',language:'en',answer:{text:'Saved answer'},references:[],notices:[]};
 const handler=createAssistantHandler({quickData:facts,stats,model:'gemini-3.5-flash-lite',documents:async()=>docs,reserve:async()=>({usage:{userUsed:1}}),key:()=>'',cache:{get:async()=>{cacheReads++;return cached;}},
  call:async()=>{calls++;return {status:'answered',language:'en',statements:[{kind:'answer',text:'Do not backbite.',source_ids:['quran:49:12']}],
   citations:[{source_id:'quran:49:12',quote:'Do not backbite one another.'}],uncertainty:'none'};},log:()=>{}});
 const req={uid:'owner',data:{question:'Islam ke pillars kya hai?',replyLanguage:'roman'}};
 a.equal((await handler(req)).status,'answered');a.equal(lines.length,0);a.equal(calls,0);
 await handler({...req,trace});a.equal(event(lines,'reviewed_lookup').matched,true);a.equal(calls,0);
 const r=await handler({uid:'owner',data:{question:'backbite',replyLanguage:'en'},trace});
 a.equal(r,cached);a.equal(cacheReads,1);a.equal(event(lines,'cache_lookup').outcome,'hit');
 const fresh=traceFixture();const f=await handler({uid:'owner',data:{question:'backbite',replyLanguage:'en'},trace:fresh.trace,fresh:true});
 a.equal(f.status,'answered');a.equal(calls,1);a.equal(cacheReads,1);a.equal(event(fresh.lines,'cache_lookup').reason,'fresh-request');
});
test('a fresh novel question traces both provider phases, selected evidence and final validation',async()=>{
 const {lines,trace}=traceFixture();
 const handler=createAssistantHandler({quickData:{facts:[]},stats,model:'gemini-3.5-flash-lite',documents:async()=>docs,
  reserve:async()=>({usage:{userUsed:1,globalUsed:2}}),usePlanner:true,key:()=> 'only-for-tests-secret',log:()=>{},
  call:args=>geminiJson({...args,log:()=>{},fetcher:async()=>{
   const raw=args.name==='islam_search_plan'?{searches:[{kind:'quran',groups:[['backbite']],boost:[]}]}:
     {status:'answered',language:'en',statements:[{kind:'answer',text:'Do not backbite.',source_ids:['quran:49:12']}],
     citations:[{source_id:'quran:49:12',quote:'Do not backbite one another.'}],uncertainty:'none'};
   return {ok:true,status:200,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(raw)}]}}]})};
  }})});
 const r=await handler({uid:'owner',data:{question:'backbite',replyLanguage:'en'},trace,fresh:true});
 a.equal(r.status,'answered');
 const events=assemble(lines,id).events;
 a.deepEqual(events.filter(x=>x.stage==='gemini_request').map(x=>x.data.phase),['plan','answer']);
 a.deepEqual(events.filter(x=>x.stage==='gemini_response').map(x=>x.data.phase),['plan','answer']);
 a.ok(events.some(x=>x.stage==='validated_search_plan'));a.ok(events.some(x=>x.stage==='evidence_selected'));
 a.ok(events.some(x=>x.stage==='validation_complete'));
 a.ok(!JSON.stringify(lines).includes('only-for-tests-secret'));
});
