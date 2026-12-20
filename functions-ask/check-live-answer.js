'use strict';
// Runs only in the authenticated manual deploy workflow. This is an actual
// provider test, unlike the deterministic mocked and full-corpus checks.
const assert=require('node:assert/strict'),path=require('node:path');
const {readCorpus}=require('./corpus-loader');
const {answerConversation}=require('./conversational');
const {DEFAULT_MODEL,groqJson}=require('./groq-client');
(async()=>{
 const key=process.env.AI_KEY||process.env.GROQ_KEY;
 assert.ok(key,'Missing Groq key for live answer smoke test');
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz'));
 // Novel phrasing, not a reviewed direct-answer question. Test the entire
 // model-assisted retrieval + generation + app-owned reference pipeline.
 const phases=[];
 const call=async args=>{const value=await groqJson(args);phases.push(args.name);return value;};
 const result=await answerConversation({question:'kisi ki peeth piche burai karna quran me kaisa hai?',
  language:'roman',docs,key,model:DEFAULT_MODEL,call,usePlanner:true,deadlineMs:Date.now()+22000});
 assert.deepEqual(phases,['islam_search_plan','islam_conversation_answer'],'Both live Groq phases must succeed before deployment.');
 assert.equal(result.status,'answered','Live model did not produce a grounded answer; deployment stopped.');
 assert.ok(result.references.some(r=>r.id==='quran:49:12'&&r.verified),'Missing relevant Quran 49:12 source');
 assert.ok(/gheebat|ghibat|geebat|gibat|peeth|pith|burai|bura|bhai|gosht/i.test(result.answer.text),'Live answer does not directly address backbiting');
 assert.ok(result.references.every(r=>r.verified&&['quran','hadith','tafsir','story','dua'].includes(r.kind)));
 console.log('Live Groq GPT-OSS smoke test passed: novel Hinglish Quran question, verified app citation.');
})().catch(error=>{console.error('Live answer check failed:',error.failureKind||error.code||error.name,error.message);process.exitCode=1;});
