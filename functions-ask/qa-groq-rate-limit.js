'use strict';
// This pacer is for sequential LIVE QA only, never the customer request path.
// Reserve per HTTP request rather than sleeping after a complete question.
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function durationMs(value){
 if(!value)return 0;
 if(/^\d+(\.\d+)?$/.test(value))return Math.ceil(Number(value)*1000);
 let total=0,count=0;
 for(const m of value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h|d)/g)){
  total+=Number(m[1])*({ms:1,s:1000,m:60000,h:3600000,d:86400000}[m[2]]);count+=m[0].length;
 }
 return count===value.length?Math.ceil(total):0;
}
function estimateTokens(args){
 // Conservative estimate of JSON wire prompt + allowed completion.
 return Math.ceil(Buffer.byteLength(JSON.stringify(args.input)+args.instructions+JSON.stringify(args.schema),'utf8')/3)+args.maxTokens+100;
}
function createQaPacer({now=Date.now,delay=sleep,tpm=8000,rpm=10,maxRequests=95,maxTokens=185000,maxWaitMs=120000,maxTotalWaitMs=Infinity,allowDailyWait=false}={}){
 const ledger=[];let requests=0,consumed=0,until=0,providerRemaining=null,providerReset=0,dailyRemaining=null,dailyReset=0,lastRateLimit=null,totalWaitMs=0;
 const stop=(message,kind='qa-budget')=>Object.assign(Error(message),{failureKind:kind,...(kind==='quota'?{status:429}:{}),qaStop:true});
 async function wait(ms){
  if(ms>maxWaitMs||totalWaitMs+ms>maxTotalWaitMs)throw stop('Provider retry window exceeds QA wait budget; checkpoint saved for resume');
  if(ms>0){totalWaitMs+=ms;await delay(ms);}
 }
 async function waitForDailyCapacity(minimum){
  if(dailyRemaining===null||dailyRemaining>=minimum)return true;
  if(!allowDailyWait||dailyReset<=0)return false;
  await wait(Math.max(0,dailyReset-now()));
  // Request allowance is re-read from the next provider response. Never
  // guess a new allowance or discard the local request/token safety budgets.
  dailyRemaining=null;dailyReset=0;return true;
 }
 async function before(estimate){
  if(requests>=maxRequests||consumed+estimate>maxTokens)
   throw stop('Local QA safety budget exhausted; resume remaining questions from this checkpoint (not a provider HTTP error)');
  if(!await waitForDailyCapacity(1))throw stop('Provider request allowance exhausted; wait for quota reset','quota');
  const reserve=Math.min(tpm,Math.max(1,estimate));
  while(true){
   const t=now();while(ledger.length&&t-ledger[0].at>=61000)ledger.shift();
   let next=until;
   if(providerReset>t&&providerRemaining!==null&&reserve>providerRemaining)next=Math.max(next,providerReset);
   if(ledger.length>=rpm||ledger.reduce((s,e)=>s+e.tokens,0)+reserve>tpm)next=Math.max(next,(ledger[0]?.at??t)+61000);
   if(next<=t)break;await wait(next-t);
  }
  requests++;if(dailyRemaining!==null)dailyRemaining=Math.max(0,dailyRemaining-1);
  const entry={at:now(),tokens:reserve};ledger.push(entry);
  return actual=>{entry.tokens=Number.isFinite(actual)&&actual>0?actual:reserve;consumed+=entry.tokens;};
 }
 function observe(headers,status){
  if(!headers?.get)return;
  const num=k=>{const h=headers.get(k);return h!==null&&h!==''&&Number.isFinite(Number(h))?Math.max(0,Number(h)):null;};
  const cap=num('x-ratelimit-limit-tokens');if(cap>0)tpm=Math.min(tpm,cap);
  const remaining=num('x-ratelimit-remaining-tokens');
  const reset=durationMs(headers.get('x-ratelimit-reset-tokens'));
  if(remaining!==null&&reset>0){providerRemaining=remaining;providerReset=now()+reset+1000;}
  const daily=num('x-ratelimit-remaining-requests');if(daily!==null)dailyRemaining=daily;
  const requestReset=durationMs(headers.get('x-ratelimit-reset-requests'));
  if(requestReset>0)dailyReset=now()+requestReset+1000;
  if(status===429){
   const rawRetry=headers.get('retry-after');const retry=durationMs(rawRetry)||Math.max(0,(Date.parse(rawRetry)||0)-now());
   // Only safe parsed rate-limit metadata; no body, keys or headers dump.
   lastRateLimit={status:429,remainingRequests:dailyRemaining,remainingTokens:remaining,
    tokenResetMs:reset,requestResetMs:requestReset,retryAfterMs:retry};
   until=Math.max(until,now()+Math.max(1000,retry,reset,dailyRemaining===0?requestReset:0,retry||reset||(dailyRemaining===0&&requestReset)?0:61000)+1000);
  }
 }
 async function retry(error){
  if(error.failureKind!=='quota'||error.qaStop)return false;
  if(dailyRemaining===0){
   if(!allowDailyWait||!(dailyReset>0||until>now()))return false;
   await wait(Math.max(0,dailyReset-now(),until-now()));
   dailyRemaining=null;dailyReset=0;return true;
  }
  await wait(Math.max(0,until-now(),until?0:61000));return true;
 }
 const localCapacity=()=>requests+3<=maxRequests&&consumed+Math.min(maxTokens,tpm*3)<=maxTokens;
 return {before,observe,retry,canStartQuestion:()=>localCapacity()&&(dailyRemaining===null||dailyRemaining>=3),
  prepareQuestion:async()=>localCapacity()&&await waitForDailyCapacity(3),
  stats:()=>({requests,tokens:consumed,dailyRemaining,tpm,rpm,lastRateLimit,totalWaitMs,
   requestResetAt:dailyReset?new Date(dailyReset).toISOString():null,
   retryAt:until>now()?new Date(until).toISOString():null})};
}
module.exports={createQaPacer,estimateTokens,durationMs};
