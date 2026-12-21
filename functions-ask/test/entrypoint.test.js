'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const localRequire=require('node:module').createRequire(path.join(__dirname,'../index.js'));
function entry(provider,env={},traceSink){
 const module={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../index.js'),'utf8'),{
  module,exports:module.exports,__dirname:path.join(__dirname,'..'),process:{env:{ASK_AI_PROVIDER:provider,...env}},console,
  require:name=>{
   if(name==='firebase-functions/v2/https')return {onCall:(options,handler)=>({options,handler}),HttpsError:class extends Error{constructor(code,message){super(message);this.code=code;}}};
   if(name==='firebase-functions/params')return {defineSecret:name=>({name,value:()=>{throw Error('direct answer must not access provider key');}})};
   if(name==='firebase-admin/app')return {initializeApp:()=>{}};
   if(name==='firebase-admin/firestore')return {getFirestore:()=>{throw Error('direct answer must not access database');},Timestamp:{fromMillis:n=>n}};
   if(name==='./debug-trace'&&traceSink){
    const actual=localRequire(name);
    return {...actual,createTrace:()=>actual.createTrace({emit:e=>traceSink.push(e),id:'RCA-0123456789abcdef'})};
   }
   return localRequire(name);
  }
 });return module.exports.askIslamConnect;
}
test('actual callable stays on Groq and computes library metadata before quota/database/provider access',async()=>{
 for(const provider of ['gemini','openai','groq']){
  const f=entry(provider);assert.equal(f.options.secrets[0].name,'ASK_GROQ_API_KEY');
  for(const question of ['quran me total kitni surah hai','How many surahs are there in the Quran?']){
   const result=await f.handler({auth:{uid:'test-only'},data:{protocol:2,question,kind:'all'}});
   assert.match(result.answer.text,/114/);assert.equal(result.route,'metadata');
  }
 }
});
test('new conversation protocol computes Quran metadata before secrets or database access',async()=>{
 const f=entry('gemini');
 const r=await f.handler({auth:{uid:'test-only'},data:{protocol:2,question:'कुरान में कितनी सूरह हैं?',kind:'all',history:[]}});
 assert.equal(r.answerMode,'conversation-v1');assert.equal(r.language,'hi');assert.ok(r.answer.text.includes('114'));assert.equal(r.route,'metadata');
});
test('deployment stays on Groq even if a stale provider environment value exists',()=>assert.equal(entry('other').options.secrets[0].name,'ASK_GROQ_API_KEY'));

test('callable permits only its own identity command and server-allowlisted trace requests',async()=>{
 const logs=[],f=entry('gemini',{ASK_AI_DEBUG_UID:'owner',ASK_AI_DEBUG_UNTIL_MS:String(Date.now()+60000)},logs);
 const ask=(uid,question)=>f.handler({auth:{uid},data:{protocol:2,question,kind:'all',replyLanguage:'roman'}});
 const own=await ask('owner','/debug-id');assert.match(own.answer.text,/Your session UID: owner/);
 const denied=await ask('stranger','/rca Quran me total kitni surah hai?');assert.match(denied.answer.text,/not enabled/);assert.equal(logs.length,0);
 const ordinary=await ask('owner','Quran me total kitni surah hai?');assert.equal(ordinary.status,'answered');assert.equal(logs.length,0);
 const debug=await ask('owner','/rca Quran me total kitni surah hai?');assert.equal(debug.status,'answered');
 assert.equal(debug.traceId,'RCA-0123456789abcdef');assert.match(debug.answer.text,/RCA Trace ID/);
 assert.ok(logs.some(e=>e.stage==='app_request'));assert.ok(logs.some(e=>e.stage==='final_response'));
 assert.equal(logs.some(e=>e.stage==='groq_request'),false);
 const expired=entry('gemini',{ASK_AI_DEBUG_UID:'owner',ASK_AI_DEBUG_UNTIL_MS:'1'},logs);
 const count=logs.length;const r=await expired.handler({auth:{uid:'owner'},data:{protocol:2,question:'/rca test question'}});
 assert.match(r.answer.text,/expired/);assert.equal(logs.length,count);
});
test('old APK cannot cause any external Groq request without updated notice',async()=>{
 const f=entry('groq');
 for(const question of ['What does Quran say about backbiting another person?','aakhri nabi ka kya naam tha']){
  await assert.rejects(f.handler({auth:{uid:'test-only'},data:{protocol:2,question,kind:'all'}}),e=>e.code==='failed-precondition'&&/accept the Groq/.test(e.message));
 }
});
