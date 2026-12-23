'use strict';
// Resume only real completed answers from the identical commit and suite.
// Provider failures and unrun questions remain eligible; content failures
// cannot be silently replaced with another generation on the same commit.
const {createHash}=require('node:crypto');
const completed=new Set(['AUTO_CHECK_PASS','FAIL']);
const pending=new Set(['ERROR','NOT_RUN_PROVIDER_UNAVAILABLE','NOT_RUN_BATCH_LIMIT']);
function suiteDigest(cases){
 return createHash('sha256').update(JSON.stringify(cases.map(c=>[c.id,c.question,c.expected,c.signal.source,c.signal.flags,c.rejectSignal?.source||null,c.rejectSignal?.flags||null]))).digest('hex');
}
function resumeRows(report,meta,cases,check){
 if(!report||!meta.revision||!meta.runId||!report.runId||String(meta.runId)===String(report.runId))throw Error('Resume requires a different completed GitHub run');
 for(const k of ['revision','architecture','model','recordCount','suiteDigest','corpusDigest'])if(!meta[k]||report[k]!==meta[k])throw Error('Resume mismatch: '+k);
 if(!Array.isArray(report.cases))throw Error('Invalid resume report');
 const lookup=new Map(cases.map(c=>[c.id,c])),seen=new Set(),rows=new Map();
 for(const r of report.cases){
  const c=lookup.get(r.id);
  if(!c||seen.has(r.id)||r.question!==c.question||JSON.stringify(r.expected)!==JSON.stringify(c.expected)||r.expectedSignal!==c.signal.source)throw Error('Invalid or duplicate resume question: '+r.id);
  seen.add(r.id);
  if(completed.has(r.result)){
   if(typeof r.answer!=='string'||!Array.isArray(r.references)||!Array.isArray(r.phases)||!Number.isFinite(r.latencyMs)||r.latencyMs<0||!r.status)throw Error('Incomplete actual answer record: '+r.id);
   const checks=check(r,c),result=Object.values(checks).every(Boolean)?'AUTO_CHECK_PASS':'FAIL';
   if(result!==r.result)throw Error('Resume answer failed integrity recheck: '+r.id);
   rows.set(r.id,{...r,checks,originalRunId:r.originalRunId||report.runId});
  }else if(!pending.has(r.result))throw Error('Unknown resume result: '+r.result);
 }
 return rows;
}
module.exports={suiteDigest,resumeRows};
