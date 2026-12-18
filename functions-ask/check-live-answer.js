'use strict';
// Runs only in the authenticated manual deploy workflow. This is an actual
// provider test, unlike the deterministic mocked and full-corpus checks.
const assert=require('node:assert/strict'),path=require('node:path');
const {readCorpus}=require('./corpus-loader');
const {answerConversation}=require('./conversational');
const {DEFAULT_MODEL}=require('./gemini-client');
(async()=>{
 const key=process.env.AI_KEY||process.env.GEMINI_KEY;
 assert.ok(key,'Missing Gemini key for live answer smoke test');
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz'));
 // Novel phrasing, not a reviewed direct-answer question. Test the entire
 // model-assisted retrieval + generation + app-owned reference pipeline.
 const result=await answerConversation({question:'What does the Quran say about backbiting another person?',
  language:'en',docs,key,model:process.env.ASK_GEMINI_MODEL||DEFAULT_MODEL,usePlanner:true,deadlineMs:Date.now()+22000});
 assert.equal(result.status,'answered','Live model did not produce a grounded answer; deployment stopped.');
 assert.ok(result.references.some(r=>r.id==='quran:49:12'&&r.verified),'Missing relevant Quran 49:12 source');
 assert.ok(/backbit|flesh|dead brother|speak ill/i.test(result.answer.text),'Live answer does not directly address backbiting');
 assert.ok(result.references.every(r=>r.verified&&['quran','hadith','tafsir','story','dua'].includes(r.kind)));
 console.log('Live Gemini smoke test passed: novel Quran question, verified app citation.');
})().catch(error=>{console.error('Live answer check failed:',error.failureKind||error.code||error.name,error.message);process.exitCode=1;});
