'use strict';
const {onCall,HttpsError} = require('firebase-functions/v2/https');
const {defineSecret} = require('firebase-functions/params');
const {initializeApp} = require('firebase-admin/app');
const {getFirestore,Timestamp} = require('firebase-admin/firestore');
const {reserveQuota} = require('./quota');
const path = require('node:path');
const {runAsk} = require('./core');
const {DEFAULT_MODEL,groqJson}=require('./groq-client');
const provider='groq'; // No Gemini fallback, even if stale environment values exist.
const {createAnswerCache} = require('./answer-cache');
const {createSharedAnswerCache,optionalCache} = require('./shared-answer-cache');
const answers=createAnswerCache();
const stats=require('./database_stats.json');
const quickData=require('./quick_answers.json');
const {quickIntent}=require('./quick-answer');
const {localAnswer}=require('./local-route');
const {createCorpusLoader} = require('./corpus-loader');
const {classifyFailure} = require('./failure');
const {createAssistantHandler,privateCache}=require('./assistant-handler');
const {debugRoute,diagnosticReply,withTraceId,createTrace}=require('./debug-trace');
initializeApp();
const apiKey=defineSecret('ASK_GROQ_API_KEY');
const documents=createCorpusLoader(path.join(__dirname,'corpus.ndjson.gz'));
// Atomic shared counters bound provider calls across instances. Store no
// questions, audio or answers. This collection MUST be closed to client writes.
async function reserve(uid,providerCalls=1) {
  const limit=(name,fallback) => Math.max(1,Math.min(5000,Number(process.env[name]) || fallback));
  const reservation=await reserveQuota({db:getFirestore(),uid,providerCalls,timestamp:Timestamp.fromMillis,
    userLimit:limit('ASK_USER_DAILY_LIMIT',5),globalLimit:Math.min(90,limit('ASK_GLOBAL_DAILY_LIMIT',90)),
    limited:reason=>new HttpsError('resource-exhausted',reason==='cooldown'?'Please wait 5 seconds before another AI search.':reason==='user'?'Daily personal AI limit reached.':'Daily project AI budget reached.',{supportCode:reason==='cooldown'?'AI-COOLDOWN':reason==='user'?'AI-USER-LIMIT':'AI-PROJECT-LIMIT'})});
  console.info('ask-quota-reserved',reservation.usage);
  return reservation;
}
exports.askIslamConnect=onCall({region:'us-central1',secrets:[apiKey],timeoutSeconds:30,
  memory:'2GiB',maxInstances:2,concurrency:1},async request=>{
  if (!request.auth) {console.warn('ask-ai-rejected',{kind:'authentication'});throw new HttpsError('unauthenticated','Enable anonymous sign-in for Ask Islam Connect.');}
  if (process.env.ASK_AI_ENABLED === 'false') throw new HttpsError('unavailable','AI is temporarily disabled. Use Library search.');
  let data=request.data;
  if (!data || typeof data.question!=='string' || data.question.trim().length<3 || data.question.length>500 ||
      !['all','quran','hadith','story'].includes(data.kind||'all')) throw new HttpsError('invalid-argument','Enter a question of 3–500 characters.');
  let stage = 'quota',reservation,trace,debug;
  const refund=async()=>{if(reservation)await optionalCache(()=>reservation.refund());};
  try {
    if(data.protocol!==2)throw new HttpsError('failed-precondition','Update the app to use Ask Islam Connect.');
    if(data.protocol===2){
      debug=debugRoute({uid:request.auth.uid,question:data.question,env:process.env});
      if(debug.kind==='identity')return diagnosticReply('Your session UID: '+request.auth.uid);
      if(debug.kind==='denied')return diagnosticReply('RCA access is not enabled for this session, or has expired.');
      if(debug.kind==='empty')return diagnosticReply('Type /rca followed by a test question.');
      if(debug.kind==='trace'){
        trace=createTrace();
        trace.record('app_request',{question:debug.question,command:debug.fresh?'/rca-fresh':'/rca',
          requestedLanguage:data.replyLanguage||'auto',kind:data.kind||'all',protocol:data.protocol,
          revision:process.env.K_REVISION||null,fresh:debug.fresh});
        data={...data,question:debug.question};
      }
      let cached;
      const store=()=>cached??=(privateCache({db:getFirestore(),secret:apiKey.value(),timestamp:Timestamp.fromMillis}));
      const handler=createAssistantHandler({quickData,stats,model:DEFAULT_MODEL,call:groqJson,usePlanner:true,groundingReview:true,hybrid:true,
        authorizeProvider:()=>{if(data.providerNotice!=='groq-v1'&&debug.kind!=='trace')throw new HttpsError('failed-precondition','Update the app to accept the Groq AI notice.',{supportCode:'AI-PROVIDER-NOTICE'});},
        key:()=>{stage='provider';return apiKey.value();},ram:answers,cache:{get:k=>store().get(k),put:(k,v)=>store().put(k,v)},
        reserve:async (uid,providerCalls)=>{stage='quota';return reserve(uid,providerCalls);},
        documents:async()=>{
          stage='corpus';let timer;
          try{const loaded=await Promise.race([documents(),new Promise((_,reject)=>{
            timer=setTimeout(()=>reject(Object.assign(Error('corpus-read-timeout'),{failureKind:'corpus'})),10000);
          })]);stage='provider';return loaded;}catch(error){error.failureKind='corpus';throw error;}finally{clearTimeout(timer);}
        }});
      const response=await handler({uid:request.auth.uid,data,trace,fresh:debug.fresh===true});
      if(!trace)return response;
      const decorated=withTraceId(response,trace.id);
      trace.record('final_response',{status:decorated.status,route:decorated.route||'conversation-or-cache',
        language:decorated.language,answer:decorated.answer,statements:decorated.statements,notices:decorated.notices,
        references:(decorated.references||[]).map(r=>({id:r.id,label:r.label,kind:r.kind,verified:r.verified,quote:r.quote}))});
      return decorated;
    }
    const direct=localAnswer({question:data.question,kind:data.kind,quickData,stats,allowGuides:data.acceptGuides===true});
    console.info('ask-route',{release:'language-story-v5',revision:process.env.K_REVISION||'local',kind:data.kind,
      basicId:quickIntent(data.question,quickData),direct:!!direct,
      script:/[\u0900-\u097f]/.test(data.question)?'hindi':/[\u0600-\u06ff]/.test(data.question)?'arabic-script':'latin',
      questionHash:require('node:crypto').createHash('sha256').update(data.question.trim()).digest('hex').slice(0,16)});
    if(direct)return direct;
    const model=DEFAULT_MODEL;
    const cacheKey=answers.key(`${model}:${stats.corpusSha256}:${stats.quickAnswerSha256}:v5:guides=${data.acceptGuides===true}`,data.kind,data.question);
    const cached=answers.get(cacheKey);
    if(cached){console.info('ask-cache-hit',{layer:'memory'});return cached;}
    const shared=createSharedAnswerCache({db:getFirestore(),secret:apiKey.value(),
      version:`${model}:${stats.corpusSha256}:${stats.quickAnswerSha256}:v5:guides=${data.acceptGuides===true}`,
      timestamp:Timestamp.fromMillis});
    const saved=await optionalCache(()=>shared.get(cacheKey));
    if(saved){console.info('ask-cache-hit',{layer:'shared'});answers.put(cacheKey,saved);return saved;}
    reservation=await reserve(request.auth.uid);
    stage = 'corpus';
    const docs = async()=>{stage='corpus';const loaded=await documents();stage='provider';return loaded;};
    stage = 'provider';
    const result=await runAsk({question:data.question.trim(),kind:data.kind,docs,key:apiKey.value(),
      model,call:groqJson,stats,quickData,allowGuides:data.acceptGuides===true});
    if(result.status!=='answered')await refund();
    answers.put(cacheKey,result);
    await optionalCache(()=>shared.put(cacheKey,result));
    return result;
  } catch (e) {
    await refund();
    if (e instanceof HttpsError) {
      console.warn('ask-ai-rejected',{kind:e.code==='resource-exhausted'?'quota':'request',code:e.code,supportCode:e.details?.supportCode||null});
      if(trace){
       const support=e.details?.supportCode||e.code;
       trace.record('request_failed',{stage,code:e.code,supportCode:support});
       const response=diagnosticReply('Request failed at '+stage+' ('+support+'). Inspect the trace for details.',trace.id);
       trace.record('final_response',{status:'debug-error',answer:response.answer,notices:response.notices});
       return response;
      }
      throw e;
    }
    if(e.code==='invalid-argument'){
      if(trace){
       trace.record('request_failed',{stage:'request_validation',code:'invalid-argument'});
       const response=diagnosticReply('Invalid question or conversation history.',trace.id);
       trace.record('final_response',{status:'debug-error',answer:response.answer,notices:response.notices});return response;
      }
      throw new HttpsError('invalid-argument','Enter a valid question and recent conversation.');
    }
    const failure = classifyFailure(e, stage);
    console.error('ask-ai-failed', {provider,stage, supportCode: failure.supportCode,
      type:e.name,kind:e.failureKind||'server',status:e.status||null,revision:process.env.K_REVISION||'local'});
    if(trace){
     trace.record('request_failed',{stage,supportCode:failure.supportCode,code:failure.code,
      kind:e.failureKind||'server',httpStatus:e.status||null,type:e.name});
     const response=diagnosticReply('Request failed at '+stage+' ('+failure.supportCode+'). Inspect the trace for details.',trace.id);
     trace.record('final_response',{status:'debug-error',answer:response.answer,notices:response.notices});return response;
    }
    throw new HttpsError(failure.code,
      failure.supportCode === 'AI-LIMIT' ? 'AI usage limit reached. Please try later.' :
      'AI search could not complete. Share the support code with the platform admin.',
      {supportCode:failure.supportCode});
  }
});
