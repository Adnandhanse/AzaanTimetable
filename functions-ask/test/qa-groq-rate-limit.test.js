'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {createQaPacer,durationMs}=require('../qa-groq-rate-limit');
const headers=o=>({get:k=>o[k]??null});
function rig(options={}){
 let t=100000;const waits=[];
 const p=createQaPacer({now:()=>t,delay:async ms=>{waits.push(ms);t+=ms;},...options});
 return {p,waits};
}
test('individual stage reservations honor rolling token budget',async()=>{
 const {p,waits}=rig();
 (await p.before(2000))(1659);(await p.before(4000))(3667);
 a.deepEqual(waits,[]);(await p.before(3300))(3100);
 a.deepEqual(waits,[61000]);a.equal(p.stats().requests,3);
});
test('provider rate headers and retry-after control pacing',async()=>{
 const {p,waits}=rig();
 (await p.before(2000))(1900);
 p.observe(headers({'x-ratelimit-remaining-tokens':'1000','x-ratelimit-reset-tokens':'7.5s'}),200);
 (await p.before(2000))(1900);
 a.deepEqual(waits,[8500]);
 p.observe(headers({'retry-after':'10','x-ratelimit-reset-tokens':'2s'}),429);
 a.equal(await p.retry({failureKind:'quota'}),true);a.equal(waits.at(-1),11000);
 a.equal(await p.retry({failureKind:'provider-auth'}),false);
});
test('stop when daily budget is exhausted and never retry long resets',async()=>{
 const {p}=rig({maxRequests:1});
 (await p.before(100))(100);
 await a.rejects(()=>p.before(100),e=>e.qaStop===true);
 const r=rig().p;
 r.observe(headers({'x-ratelimit-remaining-requests':'0','retry-after':'1h'}),429);
 a.equal(await r.retry({failureKind:'quota'}),false);
 await a.rejects(()=>r.before(100),e=>e.qaStop===true);
 const long=rig().p;long.observe(headers({'retry-after':'300'}),429);
 await a.rejects(()=>long.retry({failureKind:'quota'}),e=>e.qaStop===true);
 a.equal(durationMs('1m2.5s'),62500);
});
test('do not start a new QA question without capacity for review and repair',()=>{
 const {p}=rig();a.equal(p.canStartQuestion(),true);
 p.observe(headers({'x-ratelimit-remaining-requests':'2'}),200);
 a.equal(p.canStartQuestion(),false);
 p.observe(headers({'x-ratelimit-remaining-requests':'3'}),200);
 a.equal(p.canStartQuestion(),true);
});
test('429 rate-limit telemetry distinguishes request and token header values',()=>{
 const {p}=rig();
 p.observe(headers({'x-ratelimit-remaining-requests':'9','x-ratelimit-remaining-tokens':'1000','x-ratelimit-reset-tokens':'12s','x-ratelimit-reset-requests':'1h','retry-after':'20'}),429);
 a.deepEqual(p.stats().lastRateLimit,{status:429,remainingRequests:9,remainingTokens:1000,tokenResetMs:12000,requestResetMs:3600000,retryAfterMs:20000});
});
test('single-run mode waits for a known daily allowance reset, then verifies quota using the next response',async()=>{
 const {p,waits}=rig({allowDailyWait:true,maxWaitMs:7200000,maxTotalWaitMs:7200000});
 p.observe(headers({'x-ratelimit-remaining-requests':'2','x-ratelimit-reset-requests':'15m'}),200);
 a.equal(await p.prepareQuestion(),true);
 a.equal(waits.at(-1),901000);
 a.equal(p.stats().dailyRemaining,null);
 (await p.before(1000))(1000);
 p.observe(headers({'x-ratelimit-remaining-requests':'0','retry-after':'300','x-ratelimit-reset-requests':'5m'}),429);
 a.equal(await p.retry({failureKind:'quota'}),true);
 a.equal(waits.at(-1),301000);
 a.equal(p.stats().dailyRemaining,null);
});
test('wait budget bounds long quota pauses; reset duration supports days',async()=>{
 const {p,waits}=rig({allowDailyWait:true,maxWaitMs:7200000,maxTotalWaitMs:1500});
 p.observe(headers({'retry-after':'10'}),429);
 await a.rejects(()=>p.retry({failureKind:'quota'}),e=>e.qaStop===true);
 a.deepEqual(waits,[]);a.equal(durationMs('1d2h'),93600000);
});

test('test-run policy can wait through the observed nine-minute retry, but never a next-day quota',async()=>{
 const {p,waits}=rig({allowDailyWait:true,maxWaitMs:720000,maxTotalWaitMs:2700000});
 p.observe(headers({'retry-after':'541','x-ratelimit-remaining-requests':'20'}),429);
 a.equal(await p.retry({failureKind:'quota'}),true);a.equal(waits.at(-1),542000);
 p.observe(headers({'retry-after':'69120','x-ratelimit-remaining-requests':'0','x-ratelimit-reset-requests':'69120s'}),429);
 await a.rejects(()=>p.retry({failureKind:'quota'}),e=>e.qaStop===true);
});

test('local safety limit is not reported as a real provider HTTP 429',async()=>{
 const {p}=rig({maxRequests:1});
 (await p.before(100))(100);
 await a.rejects(()=>p.before(100),e=>e.qaStop&&e.failureKind==='qa-budget'&&e.status===undefined);
 const r=rig({maxTokens:25000}).p;
 (await r.before(2000))(2000);
 a.equal(await r.prepareQuestion(),false,'do not begin a question likely to exhaust local allowance');
});
