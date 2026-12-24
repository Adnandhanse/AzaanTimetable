'use strict';
// This pacer is for sequential LIVE QA only, never the customer request path.
// Reserve per HTTP request rather than sleeping after a complete question.
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function durationMs(value){
 if(!value)return 0;
 if(/^\d+(\.\d+)?$/.test(value))return Math.ceil(Number(value)*1000);
 let total=0,count=0;
 for(const m of value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/g)){
  total+=Number(m[1])*({ms:1,s:1000,m:60000,h:3600000}[m[2]]);count+=m[0].length;
 }
 return count===value.length?Math.ceil(total):0;
}
function estimateTokens(args){
 // Conservative estimate of JSON wire prompt + allowed completion.
 return Math.ceil(Buffer.byteLength(JSON.stringify(args.input)+args.instructions+JSON.stringify(args.schema),'utf8')/3)+args.maxTokens+100;
}
function createQaPacer({now=Date.now,delay=sleep,tpm=8000,rpm=10,maxRequests=95,maxTokens=185000}={}){
 const ledger=[];let requests=0,consumed=0,until=0,providerRemaining=null,providerReset=0,dailyRemaining=null,maxWait=120000,lastRateLimit=null;
 const stop=message=>Object.assign(Error(message),{failureKind:'quota',status:429,qaStop:true});
 async function wait(ms){if(ms>maxWait)throw stop('Provider retry window exceeds QA budget; retry after quota resets');if(ms>0)await delay(ms);}
 async function before(estimate){
  if(requests>=maxRequests||dailyRemaining===0||consumed+estimate>maxTokens)throw stop('QA daily request/token budget exhausted; wait for quota reset');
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
  if(status===429){
   const retry=durationMs(headers.get('retry-after'));
   // Only safe parsed rate-limit metadata; no body, keys or headers dump.
   lastRateLimit={status:429,remainingRequests:dailyRemaining,remainingTokens:remaining,
    tokenResetMs:reset,requestResetMs:durationMs(headers.get('x-ratelimit-reset-requests')),retryAfterMs:retry};
   until=Math.max(until,now()+Math.max(1000,retry,reset,retry||reset?0:61000)+1000);
  }
 }
 async function retry(error){
  if(error.failureKind!=='quota'||error.qaStop||dailyRemaining===0)return false;
  await wait(Math.max(0,until-now(),until?0:61000));return true;
 }
 return {before,observe,retry,canStartQuestion:()=>requests+3<=maxRequests&&(dailyRemaining===null||dailyRemaining>=3)&&consumed<maxTokens,stats:()=>({requests,tokens:consumed,dailyRemaining,tpm,rpm,lastRateLimit})};
}
module.exports={createQaPacer,estimateTokens,durationMs};
