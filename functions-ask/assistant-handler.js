'use strict';
const {createHash,createHmac,timingSafeEqual}=require('node:crypto');
const {requestData,languageOf}=require('./assistant-contract');
const {localResponse}=require('./assistant-local');
const {countIntent}=require('./database-facts');
const {answerConversation}=require('./conversational');
const {exactLookup}=require('./assistant-retrieval');
const {planSearch}=require('./search-planner');
const {planHybrid}=require('./hybrid-planner');
const {answerHybridConversation}=require('./hybrid-conversation');
const {geminiJson}=require('./gemini-client');
const {optionalCache}=require('./shared-answer-cache');
const {cleanDebugHistory}=require('./debug-trace');
const VERSION='conversation-v3.11-source-locked-language-repair';

function cacheKey({uid,question,language,model,version}){
 return createHash('sha256').update(JSON.stringify([VERSION,uid,question.normalize('NFKC').trim().replace(/\s+/g,' '),language,model,version])).digest('hex');
}
function signature(secret,key,json,expires){return createHmac('sha256',secret).update(JSON.stringify([VERSION,key,expires,json])).digest('hex');}
// User-scoped cache: generated/personalised answers are never shared between users.
function privateCache({db,secret,now=Date.now,timestamp=n=>n}){
 const ref=key=>db.collection('_askAiAnswerCache').doc(key);
 return {
  async get(key){const snap=await ref(key).get();if(!snap.exists)return null;const d=snap.data();
   if(d.version!==VERSION||!Number.isSafeInteger(d.expires)||d.expires<=now()||typeof d.json!=='string'||Buffer.byteLength(d.json)>262144||!/^[a-f0-9]{64}$/.test(d.signature||''))return null;
   if(!timingSafeEqual(Buffer.from(signature(secret,key,d.json,d.expires),'hex'),Buffer.from(d.signature,'hex')))return null;
   try{const value=JSON.parse(d.json);return value.answerMode==='conversation-v1'&&value.status==='answered'?value:null;}catch{return null;}},
  async put(key,value){if(value.status!=='answered')return;const json=JSON.stringify(value);if(Buffer.byteLength(json)>262144)return;
   const expires=now()+86400000;await ref(key).set({version:VERSION,json,expires,expireAt:timestamp(expires),signature:signature(secret,key,json,expires)});}
 };
}
function createAssistantHandler({quickData,stats,documents,reserve,cache,ram,model,key,call,usePlanner=!call,groundingReview=false,hybrid=false,authorizeProvider=()=>{},log=(event,fields)=>console.info(event,fields),now=Date.now}){
 return async({uid,data,trace,fresh=false})=>{
  const request=requestData(data),started=now();
  request.history=cleanDebugHistory(request.history);
  request.language=languageOf(request.question,request.history,data.replyLanguage??'auto');
  trace?.record('request_validated',{question:request.question,language:request.language,history:request.history,
   model,release:VERSION,corpusSha256:stats.corpusSha256});
  const providerCall=call||geminiJson;
  const tracedCall=trace?(args=>providerCall({...args,trace})):providerCall;
  const direct=hybrid?(countIntent(request.question)?localResponse({...request,quickData:{facts:[]},stats}):null):localResponse({...request,quickData,stats});
  trace?.record('reviewed_lookup',{matched:!!direct,route:direct?.route||null,references:direct?.references?.map(r=>r.id)||[]});
  if(direct && (!hybrid||direct.route==='metadata') && (direct.route==='metadata'||(direct.references?.length&&direct.references.every(r=>['quran','hadith','tafsir','story','dua'].includes(r.kind))))){log('ask-answer-complete',{route:direct.route,language:request.language,durationMs:now()-started});return direct;}
  // Old clients must not send any content to a new provider without notice.
  await authorizeProvider();
  // Never cache contextual conversations. Stateless caching includes UID and script.
  const ck=cacheKey({uid,question:request.question,language:request.language,model,version:stats.corpusSha256+':'+stats.quickAnswerSha256});
  if(!fresh&&!request.history.length){
   const memory=ram?.get(ck);
   if(memory){trace?.record('cache_lookup',{outcome:'hit',layer:'memory'});return memory;}
   const saved=await optionalCache(()=>cache?.get(ck),400);
   trace?.record('cache_lookup',{outcome:saved?'hit':'miss',layer:'shared'});
   if(saved)return saved;
  }else trace?.record('cache_lookup',{outcome:'skipped',reason:fresh?'fresh-request':'conversation-history'});
  let reservation;
  try{
   const needsPlan=usePlanner&&!exactLookup(request.question,{byId:new Map(),byKind:new Map()}).requested;
   const providerCallBudget=(needsPlan?2:1)+((groundingReview||hybrid)?1:0);
   trace?.record('route_selected',{route:'conversation',needsPlan,providerCallBudget});
   trace?.record('quota_reservation',{state:'requested',providerCallBudget});
   reservation=await reserve(uid,providerCallBudget);
   trace?.record('quota_reservation',{state:'reserved',usage:reservation?.usage||null});
   const providerKey=key();
   trace?.addSecret(providerKey);
   // Search planning only needs the question, so overlap it with cold corpus IO.
   // Settle errors immediately; a slow corpus load must not create an unhandled rejection.
   const preparedPlan=needsPlan?(hybrid?planHybrid:planSearch)({...request,call:tracedCall,key:providerKey,model,timeoutMs:6500})
    .then(value=>({value}),error=>({error})):undefined;
   const corpusStarted=now();const docs=await documents();
   trace?.record('corpus_ready',{documents:docs.length,durationMs:now()-corpusStarted});
   log('ask-library-ready',{durationMs:now()-corpusStarted,documents:docs.length});
   const result=await (hybrid?answerHybridConversation:answerConversation)({...request,docs,key:providerKey,model,call:tracedCall,now,usePlanner:needsPlan,preparedPlan,deadlineMs:started+((hybrid||groundingReview)?22000:20000),trace,groundingReview});
   // Count all attempts, including provider failures.
   if(!fresh&&!request.history.length&&result.status==='answered'&&!result.notices?.length&&result.references?.length&&result.references.every(r=>r.verified===true)){
    ram?.put(ck,result);await optionalCache(()=>cache?.put(ck,result),250);
    trace?.record('cache_write',{attempted:true});
   }
   return result;
  }catch(error){
   // Do not refund attempted requests.
   throw error;
  }
 };
}
module.exports={createAssistantHandler,privateCache,cacheKey,VERSION};
