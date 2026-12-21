'use strict';
// Real Groq end-to-end: no human search reformulations, mocked provider, FAQ
// answers, previous model cache, or Firebase writes. Expected IDs/signals are
// test assertions only; never sent to the production search/answer pipeline.
const fs=require('node:fs'),path=require('node:path');
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex}=require('./hybrid-retrieval');
const {answerHybridConversation}=require('./hybrid-conversation');
const {DEFAULT_MODEL,groqJson}=require('./groq-client');
const {languageOf}=require('./assistant-contract');
const {languageOK}=require('./hybrid-review');
const cases=[...require('./test/fixtures/hybrid-live-holdout.json'),...require('./test/fixtures/hybrid-new-holdout.json')].map(c=>({...c,signal:new RegExp(c.signal,'isu'),rejectSignal:c.reject?new RegExp(c.reject,'isu'):null}));
cases.push(
 {id:'R1',kind:'seerah',question:'hamare nabi kon hai ?',expected:['quran:33:40'],signal:/muhammad|mohammad/i},
 {id:'R2',kind:'seerah',question:'sbse pehle nabi kon the ?',expected:['tafsir:ur:4:163:2'],signal:/adam/i},
 {id:'R3',kind:'seerah',question:'nabi saws ko nabuat kab mili ?',expected:['hadith:bukhari:3902','hadith:bukhari:3851','story:muhammad:muhammad_hira_mein_pehli_wahi'],signal:/40|forty|chalis|chaalis/i}
);
const sourceMatches=(d,expected)=>!!d&&expected.some(id=>id===d.id||(/^tafsir:\d+:\d+$/.test(id)&&d.kind==='tafsir'&&d.surah===Number(id.split(':')[1])&&d.ayahs?.includes(Number(id.split(':')[2]))));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const out=path.resolve(process.env.QA_OUTPUT||'live-question-results.json');
(async()=>{
 const key=process.env.ASK_GROQ_API_KEY||process.env.GROQ_KEY,preflight=process.argv.includes('--preflight');
 if(!key&&!preflight)throw Error('ASK_GROQ_API_KEY secret missing');
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=loadHybridIndex(docs);
 for(const c of cases)if(!c.expected.some(id=>index.byId.has(id)||(index.byKind.get('tafsir')||[]).some(d=>sourceMatches(d,[id]))))throw Error('Missing QA source '+c.id);
 if(preflight){console.log(JSON.stringify({preflight:true,questions:cases.length,actualProviderCalls:0}));return;}
 const results={revision:process.env.GITHUB_SHA||null,architecture:'conversation-v3.1-hybrid-evidence',model:DEFAULT_MODEL,recordCount:docs.length,
  startedAt:new Date().toISOString(),scope:'29 real questions; 23 regression questions from last live run and 6 additional questions not in earlier benchmarks; no FAQ or cached answers; no outside religious source',cases:[]};
 const save=()=>fs.writeFileSync(out,JSON.stringify(results,null,2)+'\n');
 const clean=x=>JSON.parse(JSON.stringify(x??null).split(key).join('[REDACTED]').replace(/gsk_[A-Za-z0-9_-]{20,}/g,'[REDACTED]'));
 save();let wait=0,failures=0;
 for(const c of cases){
  const row={id:c.id,question:c.question,language:languageOf(c.question),expected:c.expected,expectedSignal:c.signal.source,phases:[],trace:{}};
  if(failures>=3){row.result='NOT_RUN_PROVIDER_UNAVAILABLE';results.cases.push(row);save();continue;}
  if(wait)await delay(wait);
  const start=Date.now();let tokens=0,providerFailure=false;
  const trace={addSecret(){},record(stage,data){
   if(['hybrid_raw_search','hybrid_search_plan','hybrid_plan_fallback','evidence_selected','grounding_review','hybrid_done','generation_validation_failed','validation_rejected','citation_rejected','statement_rejected','validation_complete','groq_request','groq_response','groq_failure','hybrid_draft_failure','hybrid_repair_retrieval','hybrid_empty_initial_retrieval','answer_fallback','review_support_rejected','review_language_rejected','review_validation_failed'].includes(stage)){
    (row.trace[stage]??=[]).push(clean(data));
   }
  }};
  const call=async args=>{
   const p={name:args.name},t=Date.now();row.phases.push(p);
   try{const r=await groqJson({...args,trace,log:(event,f)=>{
    if(event==='groq-request-complete'){tokens+=f.totalTokens||0;p.tokens=f.totalTokens;p.status=f.status;}
    if(event==='groq-request-failed'){p.errorKind=f.kind;p.status=f.httpStatus;p.providerCode=f.providerCode;tokens+=Math.ceil((JSON.stringify(args.input).length+args.instructions.length+JSON.stringify(args.schema).length)/3)+args.maxTokens;}
   }});p.success=true;return r;
   }catch(e){p.success=false;p.errorKind=e.failureKind||e.name;p.status=e.status||null;throw e;}finally{p.latencyMs=Date.now()-t;}
  };
  try{
   const result=await answerHybridConversation({question:c.question,language:row.language,docs,index,key,model:DEFAULT_MODEL,call,deadlineMs:start+22000,trace});
   row.answer=clean(result.answer?.text||'');row.status=result.status;row.notices=result.notices;
   row.references=result.references.map(r=>({id:r.id,kind:r.kind,label:r.label,quote:r.quote,verified:r.verified}));
   row.checks={answered:result.status==='answered',reviewed:row.phases.some(p=>p.name==='islam_grounding_review'&&p.success),
    correctScript:languageOK(row.answer,row.language),
    expectedSource:row.references.some(r=>sourceMatches(index.byId.get(r.id),c.expected)),
    allReferencesExact:row.references.length>0&&row.references.every(r=>r.verified&&r.quote&&[index.byId.get(r.id)?.en,index.byId.get(r.id)?.ur,index.byId.get(r.id)?.roman,index.byId.get(r.id)?.ar].some(t=>typeof t==='string'&&t.includes(r.quote))),
    answerSignal:c.signal.test(row.answer),noKnownWrongAnswer:!(c.rejectSignal?.test(row.answer)),noNotices:!row.notices?.length,withinBudget:Date.now()-start<=22000};
   row.result=Object.values(row.checks).every(Boolean)?'AUTO_CHECK_PASS':'FAIL';
  }catch(e){row.result='ERROR';row.error={kind:e.failureKind||e.name,status:e.status||null,providerCode:e.providerCode||null,stage:row.phases.at(-1)?.name||null};providerFailure=['quota','provider-auth','network','provider'].includes(row.error.kind);}
  failures=providerFailure?failures+1:0;row.latencyMs=Date.now()-start;row.tokens=tokens;
  wait=Math.max(3500,Math.ceil(tokens/6000*60000)-row.latencyMs+2000);
  if(row.error?.kind==='quota')wait=Math.max(wait,65000);
  if(row.error?.kind==='provider-auth')failures=3;
  results.cases.push(row);save();console.log(JSON.stringify({id:row.id,q:row.question,result:row.result,answer:row.answer,refs:row.references?.map(r=>r.id),ms:row.latencyMs,checks:row.checks,error:row.error}));
 }
 results.finishedAt=new Date().toISOString();results.summary=Object.fromEntries(['AUTO_CHECK_PASS','FAIL','ERROR','NOT_RUN_PROVIDER_UNAVAILABLE'].map(k=>[k,results.cases.filter(r=>r.result===k).length]));
 results.summary.semanticManualReviewRequired=true;save();console.log('LIVE_HYBRID_SUMMARY',JSON.stringify(results.summary));
 if(results.summary.AUTO_CHECK_PASS!==cases.length)process.exitCode=1;
})().catch(e=>{console.error('Live evaluation blocked:',e.name,e.message);process.exitCode=1});
