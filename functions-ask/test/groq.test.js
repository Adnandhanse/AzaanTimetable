'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {groqJson,DEFAULT_MODEL,ENDPOINT}=require('../groq-client');
const {compactGroqEvidence,compactGroqHistory,estimatedTokens}=require('../groq-context');
const {createTrace}=require('../debug-trace');
const {createAssistantHandler}=require('../assistant-handler');
const {checkProvider}=require('../check-provider');
const {prepareCorpus}=require('../core');
const stats=require('../database_stats.json');
const basic={key:'gsk_fake_for_local_tests_1234567890',instructions:'Return verified JSON',input:{question:'Test'},schema:{type:'object',required:['ok'],additionalProperties:false,properties:{ok:{type:'boolean'}}},maxTokens:1000,log:()=>{}};
const mock=data=>({ok:true,status:200,json:async()=>data});
const answer=data=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify(data),reasoning:'HIDDEN_REASONS'}}],usage:{prompt_tokens:200,completion_tokens:50,total_tokens:250}});
test('Groq uses GPT-OSS, strict schema, low reasoning, no tools and captures only visible output',async()=>{
 const lines=[],trace=createTrace({emit:e=>lines.push(e)});let calls=0,wire;
 const result=await groqJson({...basic,trace,fetcher:async(url,req)=>{
  calls++;a.equal(url,ENDPOINT);a.equal(req.headers.Authorization,'Bearer '+basic.key);wire=JSON.parse(req.body);
  a.equal(wire.model,DEFAULT_MODEL);a.equal(wire.response_format.json_schema.strict,true);a.equal(wire.include_reasoning,false);
  a.equal(wire.reasoning_effort,'low');a.equal(wire.tools,undefined);a.equal(wire.reasoning_format,undefined);
  return mock(answer({ok:true}));
 }});
 a.deepEqual(result,{ok:true});a.equal(calls,1);
 const traceText=JSON.stringify(lines);
 a.ok(!traceText.includes(basic.key));a.ok(!traceText.includes('HIDDEN_REASONS'));
 a.ok(lines.some(e=>e.stage==='groq_request'));a.ok(lines.some(e=>e.stage==='groq_response'));
 const request=JSON.parse(lines.find(e=>e.stage==='groq_request').payload);
 a.deepEqual(request.body,wire);
});
test('Groq never retries auth, quota, server, timeout, refusal, truncation or malformed output',async()=>{
 for(const [fixture,kind] of [
  [()=>({ok:false,status:429}),'quota'],[()=>({ok:false,status:401}),'provider-auth'],
  [()=>({ok:false,status:503}),'provider'],[()=>{throw new DOMException('deadline','TimeoutError');},'timeout'],
  [()=>mock({choices:[{finish_reason:'length',message:{content:'{}'}}]}),'response'],
  [()=>mock({choices:[{finish_reason:'stop',message:{content:'{}',refusal:'refused'}}]}),'response'],
  [()=>mock({choices:[{finish_reason:'stop',message:{content:'not-json'}}]}),'parse']
 ]){
  let calls=0;
  await a.rejects(groqJson({...basic,fetcher:async()=>{calls++;return fixture();}}),e=>e.failureKind===kind);
  a.equal(calls,1);
 }
});
test('Groq compatibility smoke uses only selected model with no retry',async()=>{
 let attempts=0;
 await a.rejects(checkProvider({provider:'groq',key:basic.key,log:()=>{},sleep:()=>a.fail('retry'),check:async p=>{
  attempts++;a.equal(p.call,groqJson);a.equal(p.model,DEFAULT_MODEL);throw Object.assign(Error('quota'),{status:429});
 }}),e=>e.status===429);
 a.equal(attempts,1);
});
test('compaction keeps evidence order, relevant text and a bounded estimate, with multilingual history',()=>{
 const original=Array.from({length:10},(_,i)=>({id:'id'+i,kind:'hadith',title:'book',text:'unrelated '.repeat(300)+'IMPORTANT BACKBITING '+ 'context '.repeat(400)}));
 const reduced=compactGroqEvidence(original,['backbiting']);
 a.ok(reduced.length>=3&&reduced.length<=8);
 a.ok(estimatedTokens(reduced)<=2000);
 a.equal(reduced[0].id,'id0');a.ok(reduced.every(d=>d.text.includes('BACKBITING')));
 const history=Array.from({length:8},(_,i)=>({role:i%2?'assistant':'user',content:'نماز 😀'.repeat(300)}));
 a.equal(compactGroqHistory(history).length,4);a.ok(compactGroqHistory(history).every(m=>Array.from(m.content).length<=350));
});
test('novel questions require provider notice before cache/quota/provider, then plan and generate with exact source',async()=>{
 const docs=prepareCorpus([{id:'quran:49:12',kind:'quran',surah:49,number:12,title:'Quran',en:'Do not backbite one another. Would any of you like to eat the flesh of his dead brother?',ur:'',ar:''}]);
 let permitted=false,calls=[],quota=0,cache=0;
 const handler=createAssistantHandler({quickData:{facts:[]},stats,model:DEFAULT_MODEL,documents:async()=>docs,
  authorizeProvider:()=>{if(!permitted)throw Error('notice-required');},usePlanner:true,key:()=>basic.key,log:()=>{},
  cache:{get:async()=>{cache++;}},reserve:async(uid,n)=>{quota=n;return {};},
  call:args=>groqJson({...args,log:()=>{},fetcher:async(url,req)=>{
   a.equal(url,ENDPOINT);const body=JSON.parse(req.body),name=body.response_format.json_schema.name;calls.push(name);
   if(name==='islam_search_plan')return mock(answer({searches:[{kind:'quran',groups:[['backbite']],boost:[]}]}));
   const shown=JSON.parse(body.messages[1].content).evidence;
   a.ok(shown.some(e=>e.id==='quran:49:12'&&e.text.includes('Do not backbite one another.')));
   return mock(answer({status:'answered',language:'en',statements:[{kind:'answer',text:'Do not backbite.',source_ids:['quran:49:12']}],
    citations:[{source_id:'quran:49:12',quote:'Do not backbite one another.'}],uncertainty:'none'}));
  }})});
 const req={uid:'user',data:{question:'What is the Quran teaching about backbiting?',replyLanguage:'en'}};
 await a.rejects(handler(req),/notice-required/);a.equal(cache,0);a.equal(quota,0);a.equal(calls.length,0);
 permitted=true;const r=await handler(req);a.equal(r.status,'answered');a.equal(quota,2);
 a.deepEqual(calls,['islam_search_plan','islam_conversation_answer']);a.equal(r.references[0].verified,true);
});
