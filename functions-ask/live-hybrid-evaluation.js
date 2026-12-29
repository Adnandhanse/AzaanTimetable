'use strict';
// Real Groq end-to-end: no human search reformulations, mocked provider, FAQ
// answers, previous model cache, or Firebase writes. Expected IDs/signals are
// test assertions only; never sent to the production search/answer pipeline.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {suiteDigest,mergeCheckpoints,prioritizeCases,referenceRulesOK,sourceRuleOK,qaOutcome,verifyCompleteReport}=require('./qa-resume');
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex}=require('./hybrid-retrieval');
const {answerHybridConversation}=require('./hybrid-conversation');
const {DEFAULT_MODEL,groqJson}=require('./groq-client');
const {languageOf}=require('./assistant-contract');
const {languageOK}=require('./hybrid-review');
const cases=[...require('./test/fixtures/hybrid-live-holdout.json'),...require('./test/fixtures/hybrid-new-holdout.json')].map(c=>({...c,signal:new RegExp(c.signal,'isu'),rejectSignal:c.reject?new RegExp(c.reject,'isu'):null}));
cases.push(
 {id:'R1',kind:'seerah',question:'hamare nabi kon hai ?',expected:['quran:33:40','quran:48:29','tafsir:ur:61:5:2'],signal:/muhammad|mohammad/i},
 {id:'R2',kind:'seerah',question:'sbse pehle nabi kon the ?',expected:['tafsir:ur:4:163:2','tafsir:ur:3:33:1'],signal:/(?=.*adam)(?=.*(?:tafsir|tafseer|ibn kathir))/isu,
  referenceRules:[{ids:['tafsir:ur:4:163:2'],signal:'zaeef|zaif|daif|dhaif|kamzor|weak|sahih nahi|sahih nahin|qawi nahi|qawi nahin'}]},
 {id:'R3',kind:'seerah',question:'nabi saws ko nabuat kab mili ?',expected:['hadith:bukhari:3902','hadith:bukhari:3851','story:muhammad:muhammad_hira_mein_pehli_wahi','hadith:tirmidhi:3621','tafsir:en:93:1:4'],signal:/40|forty|chalis|chaalis/i}
);
const sourceMatches=(d,expected)=>!!d&&expected.some(id=>id===d.id||(/^tafsir:\d+:\d+$/.test(id)&&d.kind==='tafsir'&&d.surah===Number(id.split(':')[1])&&d.ayahs?.includes(Number(id.split(':')[2]))));
const {createQaPacer,estimateTokens}=require('./qa-groq-rate-limit');
const out=path.resolve(process.env.QA_OUTPUT||'live-question-results.json');
function loadReports(dir){
 if(!dir||!fs.existsSync(dir))return [];
 return fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()&&/^\d+$/.test(e.name))
  .sort((a,b)=>BigInt(a.name)<BigInt(b.name)?-1:BigInt(a.name)>BigInt(b.name)?1:0)
  .flatMap(e=>{
   const filename=path.join(dir,e.name,'live-question-results.json');
   if(!fs.existsSync(filename))return [];
   const report=JSON.parse(fs.readFileSync(filename,'utf8'));
   if(String(report.runId)!==e.name)throw Error('Checkpoint artifact run ID mismatch: '+e.name);
   return [report];
  });
}
function boundedEnv(name,defaultMs){
 const value=Number(process.env[name]||defaultMs);
 if(!Number.isSafeInteger(value)||value<0||value>7200000)throw Error('Invalid '+name);
 return value;
}
(async()=>{
 const key=process.env.ASK_GROQ_API_KEY||process.env.GROQ_KEY,preflight=process.argv.includes('--preflight'),verifyOnly=process.argv.includes('--verify-release');
 if(!key&&!preflight&&!verifyOnly)throw Error('ASK_GROQ_API_KEY secret missing');
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=loadHybridIndex(docs);
 for(const c of cases)if(!c.expected.some(id=>index.byId.has(id)||(index.byKind.get('tafsir')||[]).some(d=>sourceMatches(d,[id]))))throw Error('Missing QA source '+c.id);
 if(preflight){console.log(JSON.stringify({preflight:true,questions:cases.length,actualProviderCalls:0}));return;}
 const hash=createHash('sha256');for(const d of docs)hash.update(JSON.stringify([d.id,d.en,d.ur,d.roman,d.ar])+'\n');
 const results={revision:process.env.GITHUB_SHA||null,runId:process.env.GITHUB_RUN_ID||null,architecture:'conversation-v3.11-source-locked-language-repair',model:DEFAULT_MODEL,recordCount:docs.length,
  suiteDigest:suiteDigest(cases),corpusDigest:hash.digest('hex'),
  startedAt:new Date().toISOString(),scope:'29 real questions; 23 regression questions from last live run and 6 additional questions not in earlier benchmarks; no FAQ or cached answers; no outside religious source',cases:[]};
 const save=()=>{fs.writeFileSync(out+'.tmp',JSON.stringify(results,null,2)+'\n');fs.renameSync(out+'.tmp',out);};
 const evaluateRow=(row,c)=>({answered:row.status==='answered',reviewed:row.phases.some(p=>p.name==='islam_grounding_review'&&p.success),
    correctScript:row.language===languageOf(c.question)&&languageOK(row.answer,row.language),
    expectedSource:row.references.some(r=>sourceMatches(index.byId.get(r.id),c.expected)||sourceRuleOK(r.quote,index.byId.get(r.id),c)),
    allReferencesExact:row.references.length>0&&row.references.every(r=>r.verified&&r.quote&&[index.byId.get(r.id)?.en,index.byId.get(r.id)?.ur,index.byId.get(r.id)?.roman,index.byId.get(r.id)?.ar].some(t=>typeof t==='string'&&t.includes(r.quote))),
    answerSignal:c.signal.test(row.answer)&&referenceRulesOK(row,c),noKnownWrongAnswer:!(c.rejectSignal?.test(row.answer)),noNotices:!row.notices?.length,withinBudget:row.latencyMs<=22000});
 if(verifyOnly){
  const reports=loadReports(process.env.QA_RELEASE_DIR);
  // Do not accept multiple partial green reports as a deployment-ready run.
  for(const report of reports.reverse()){
   if(report.outcome!=='COMPLETE')continue;
   try{
    verifyCompleteReport(report,results,cases,evaluateRow);
    console.log(JSON.stringify({event:'QA_RELEASE_VERIFIED',runId:report.runId,revision:report.revision,questions:cases.length,actualProviderCalls:0}));
    return;
   }catch(e){console.error('Rejected release checkpoint '+report.runId+': '+e.message);}
  }
  throw Error('Deployment blocked: no complete, revalidated 29-question QA report on this exact commit');
 }
 const maxQuestions=Number(process.env.QA_MAX_QUESTIONS||cases.length);
 if(!Number.isInteger(maxQuestions)||maxQuestions<1||maxQuestions>cases.length)throw Error('Invalid QA_MAX_QUESTIONS');
 const reports=process.env.QA_RESUME_FILE?[JSON.parse(fs.readFileSync(process.env.QA_RESUME_FILE,'utf8'))]:loadReports(process.env.QA_RESUME_DIR);
 const {retained,priorRunIds}=mergeCheckpoints(reports,results,cases,evaluateRow);
 results.priorRunIds=priorRunIds;
 console.log(JSON.stringify({event:'QA_CHECKPOINTS_RESTORED',runs:priorRunIds,completed:retained.size,remaining:cases.length-retained.size}));
 results.cases=[...retained.values()]; // preserve even if the resumed process stops early
 const storeRow=row=>{results.cases=results.cases.filter(r=>r.id!==row.id);results.cases.push(row);save();};
 let attempted=0;
 const orderedCases=prioritizeCases(cases,process.env.QA_PRIORITY_IDS||'');
 results.executionOrder=orderedCases.map(c=>c.id);
 const clean=x=>JSON.parse(JSON.stringify(x??null).split(key).join('[REDACTED]').replace(/gsk_[A-Za-z0-9_-]{20,}/g,'[REDACTED]'));
 save();const pacer=createQaPacer({allowDailyWait:process.env.QA_WAIT_FOR_QUOTA==='true',
  maxWaitMs:boundedEnv('QA_MAX_PROVIDER_WAIT_MS',120000),
  maxTotalWaitMs:boundedEnv('QA_TOTAL_WAIT_BUDGET_MS',7200000),delay:async ms=>{
  console.log(JSON.stringify({event:'QA_RATE_PACING',waitMs:ms,providerBudget:pacer.stats()}));
  await new Promise(r=>setTimeout(r,ms));
 }});let failures=0,stopped=false;
 for(const c of orderedCases){
  const row={id:c.id,question:c.question,language:languageOf(c.question),expected:c.expected,expectedSignal:c.signal.source,phases:[],trace:{}};
  if(retained.has(c.id)){console.log(JSON.stringify({id:c.id,result:retained.get(c.id).result,resumed:true,originalRunId:retained.get(c.id).originalRunId}));continue;}
  if(attempted>=maxQuestions){row.result='NOT_RUN_BATCH_LIMIT';storeRow(row);continue;}
  if(!stopped&&failures<3){
   try{if(!await pacer.prepareQuestion()){stopped=true;results.pauseReason='Provider or local QA budget exhausted';}}
   catch(e){if(!e.qaStop)throw e;stopped=true;results.pauseReason=e.message;}
  }
  if(stopped||failures>=3){row.result='NOT_RUN_PROVIDER_UNAVAILABLE';storeRow(row);continue;}
  attempted++;row.originalRunId=results.runId;
  const wallStart=Date.now();let pacedMs=0,tokens=0,providerFailure=false;
  const now=()=>Date.now()-pacedMs,start=now();
  async function paced(fn){const t=Date.now();try{return await fn();}finally{pacedMs+=Date.now()-t;}}
  const trace={addSecret(){},record(stage,data){
   if(['hybrid_raw_search','hybrid_search_plan','hybrid_plan_fallback','evidence_selected','grounding_review','hybrid_done','generation_validation_failed','validation_rejected','citation_rejected','statement_rejected','validation_complete','groq_request','groq_response','groq_failure','hybrid_draft_failure','hybrid_repair_retrieval','hybrid_review_wire','hybrid_empty_initial_retrieval','answer_fallback','review_support_rejected','review_language_rejected','review_validation_failed','source_qualification','source_wording_completed','hybrid_language_repair','hybrid_language_repair_failed'].includes(stage)){
    (row.trace[stage]??=[]).push(clean(data));
   }
  }};
  const call=async args=>{
   for(let attempt=1;attempt<=2;attempt++){
    const finish=await paced(()=>pacer.before(estimateTokens(args)));
    const p={name:args.name,attempt},t=Date.now();row.phases.push(p);
    let usage=null;
    try{
     const r=await groqJson({...args,
      fetcher:async(url,opts)=>{const response=await fetch(url,opts);pacer.observe(response.headers,response.status);if(response.status===429)console.log(JSON.stringify({event:'QA_PROVIDER_429',providerBudget:pacer.stats()}));return response;},
      trace:{...trace,record(stage,data){if(stage==='groq_response')usage=data?.usage?.totalTokens;trace.record(stage,data);}},
      log:(event,f)=>{
       if(event==='groq-request-complete'){p.status=f.status;usage=f.totalTokens||usage;}
       if(event==='groq-request-failed'){p.errorKind=f.kind;p.status=f.httpStatus;p.providerCode=f.providerCode;}
      }});p.success=true;return r;
    }catch(e){p.success=false;p.errorKind=e.failureKind||e.name;p.status=e.status||null;
     if(attempt===2&&e.failureKind==='quota')e.qaStop=true;
     if(attempt===2||e.failureKind!=='quota')throw e;
     p.retryPending=true;
    }finally{p.latencyMs=Date.now()-t;p.tokens=usage;finish(usage);tokens+=usage||estimateTokens(args);}
    if(!await paced(()=>pacer.retry({failureKind:p.errorKind})))throw Object.assign(Error('Provider quota exhausted'),{failureKind:'quota',status:429,providerCode:p.providerCode,qaStop:true});
   }
  };
  try{
   const result=await answerHybridConversation({question:c.question,language:row.language,docs,index,key,model:DEFAULT_MODEL,call,deadlineMs:start+22000,now,trace});
   row.answer=clean(result.answer?.text||'');row.status=result.status;row.notices=result.notices;
   row.references=result.references.map(r=>({id:r.id,kind:r.kind,label:r.label,quote:r.quote,verified:r.verified}));
   row.latencyMs=now()-start;row.checks=evaluateRow(row,c);
   row.result=Object.values(row.checks).every(Boolean)?'AUTO_CHECK_PASS':'FAIL';
  }catch(e){row.result='ERROR';row.error={kind:e.failureKind||e.name,status:e.status||null,providerCode:e.providerCode||null,stage:row.phases.at(-1)?.name||null};providerFailure=['quota','provider-auth','network','provider'].includes(row.error.kind);if(e.qaStop){stopped=true;results.pauseReason=e.message;}}
  failures=providerFailure?failures+1:0;row.latencyMs??=now()-start;row.wallLatencyMs=Date.now()-wallStart;row.pacingWaitMs=pacedMs;row.tokens=tokens;row.providerBudget=pacer.stats();
  if(row.error?.kind==='provider-auth')failures=3;
  // Keep every content failure sticky, but diagnose the remaining questions in
  // the same run. Provider budgets still stop calls; release still requires
  // every question to pass on this exact revision.
  if(row.result==='FAIL')console.log('QA_CONTENT_FAILURE: retain failure and continue diagnostics; deployment remains blocked.');
  storeRow(row);console.log(JSON.stringify({id:row.id,q:row.question,result:row.result,answer:row.answer,refs:row.references?.map(r=>r.id),ms:row.latencyMs,wallMs:row.wallLatencyMs,qaPacingMs:row.pacingWaitMs,checks:row.checks,error:row.error,...(row.error?{providerBudget:row.providerBudget}: {})}));
 }
 results.providerBudget=pacer.stats();results.latencyNote='Active processing time excludes deliberate QA quota waits; wallLatencyMs includes them. Neither is a production network latency guarantee.';results.finishedAt=new Date().toISOString();results.summary=Object.fromEntries(['AUTO_CHECK_PASS','FAIL','ERROR','NOT_RUN_PROVIDER_UNAVAILABLE','NOT_RUN_BATCH_LIMIT','NOT_RUN_CONTENT_BLOCKED'].map(k=>[k,results.cases.filter(r=>r.result===k).length]));
 results.cases.sort((a,b)=>cases.findIndex(c=>c.id===a.id)-cases.findIndex(c=>c.id===b.id));results.summary.semanticManualReviewRequired=true;
 results.outcome=qaOutcome(results.cases,cases.length);save();
 console.log('LIVE_HYBRID_SUMMARY',JSON.stringify(results.summary));
 console.log('LIVE_HYBRID_OUTCOME',results.outcome);
 const passed=results.summary.AUTO_CHECK_PASS;
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
  '## Live QA: '+results.outcome+'\n\n'+passed+'/'+cases.length+' questions passed automated checks.\n\n'+
  (results.outcome==='COMPLETE'?'Review the actual answers and references before deployment.':
   results.outcome==='PAUSED'?'Checkpoint saved. Deployment BLOCKED. Run this workflow on the same commit again; checkpoints are restored automatically.':
   'Content or configuration failure: deployment BLOCKED. Review the complete report. If provider limits left questions unrun, resume the same commit to collect remaining diagnostics; failed answers are never replaced.')+'\n');
 if(results.outcome==='PAUSED')console.log('QA PAUSED: checkpoint saved; no deployment allowed. No need to enter a run ID next time.');
 if(results.outcome==='FAILED'){console.log('QA FAILED: inspect actual content/configuration errors; deployment remains blocked.');process.exitCode=1;}

})().catch(e=>{console.error('Live evaluation blocked:',e.name,e.message);process.exitCode=1});
