'use strict';
// Resume only real completed answers from the identical commit and suite.
// Provider failures and unrun questions remain eligible; content failures
// cannot be silently replaced with another generation on the same commit.
const {createHash}=require('node:crypto');
const completed=new Set(['AUTO_CHECK_PASS','FAIL']);
const pending=new Set(['ERROR','NOT_RUN_PROVIDER_UNAVAILABLE','NOT_RUN_BATCH_LIMIT','NOT_RUN_CONTENT_BLOCKED']);
function suiteDigest(cases){
 return createHash('sha256').update(JSON.stringify(cases.map(c=>[c.id,c.question,c.expected,c.signal.source,c.signal.flags,c.rejectSignal?.source||null,c.rejectSignal?.flags||null,c.referenceRules||[],c.sourceRule||null,!!c.allowPartial]))).digest('hex');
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
// A priority list orders the same full suite; it never removes a case or
// changes its digest. Completed failures cannot be replaced by resume.
function prioritizeCases(cases,value=''){
 const ids=String(value).split(',').map(s=>s.trim().toUpperCase()).filter(Boolean);
 if(new Set(ids).size!==ids.length||ids.some(id=>!cases.some(c=>c.id===id)))throw Error('Invalid QA_PRIORITY_IDS');
 const rank=new Map(ids.map((id,i)=>[id,i]));
 return [...cases].sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
}
// QA may accept an independently verified equivalent passage, not just a
// list of example edition IDs. Every explicit source condition must hold.
function sourceRuleOK(quote,doc,c){
 const rule=c.sourceRule;
 if(!rule||doc?.kind!==rule.kind||typeof quote!=='string'||!rule.all?.length)return false;
 if((doc.grades||[]).some(g=>/\b(?:weak|da['’]?if|dha['’]?if|fabricated|mawdu)\b|ضعیف|موضوع/iu.test(String(g))))return false;
 return rule.all.every(p=>new RegExp(p,'isu').test(quote))&&!(rule.reject&&new RegExp(rule.reject,'isu').test(quote));
}
function referenceRulesOK(row,c){
 return (c.referenceRules||[]).every(r=>!row.references.some(ref=>r.ids.includes(ref.id))||new RegExp(r.signal,'isu').test(row.answer));
}
// Merge every validated same-commit checkpoint. A real content FAIL is
// sticky: a later passing generation cannot erase it. Duplicate answers are
// otherwise retained from the earliest completed run.
function mergeCheckpoints(reports,meta,cases,check){
 const retained=new Map(),priorRunIds=new Set();
 for(const report of reports){
  const rows=resumeRows(report,meta,cases,check);
  priorRunIds.add(String(report.runId));
  for(const id of report.priorRunIds||[])priorRunIds.add(String(id));
  for(const [id,row] of rows){
   if(!retained.has(id)||(retained.get(id).result==='AUTO_CHECK_PASS'&&row.result==='FAIL'))retained.set(id,row);
  }
 }
 return {retained,priorRunIds:[...priorRunIds]};
}
const transientError=e=>['quota','qa-budget','network','timeout'].includes(e?.kind)||
 (e?.kind==='provider'&&(e.status===408||e.status===429||e.status>=500));
function qaOutcome(rows,expectedCount){
 const completed=rows.filter(r=>r.result==='AUTO_CHECK_PASS').length;
 if(rows.length===expectedCount&&completed===expectedCount)return 'COMPLETE';
 if(rows.some(r=>r.result==='FAIL'||(r.result==='ERROR'&&!transientError(r.error))))return 'FAILED';
 return 'PAUSED';
}
// A green workflow can now represent an intentional, resumable PAUSE.
// Deployment requires one full report, with every answer revalidated.
function verifyCompleteReport(report,meta,cases,check){
 if(report.outcome!=='COMPLETE'||report.summary?.AUTO_CHECK_PASS!==cases.length||
    ['FAIL','ERROR','NOT_RUN_PROVIDER_UNAVAILABLE','NOT_RUN_BATCH_LIMIT','NOT_RUN_CONTENT_BLOCKED'].some(k=>report.summary?.[k]!==0)||
    report.cases?.length!==cases.length||report.summary?.semanticManualReviewRequired!==true)
   throw Error('Live QA report is incomplete');
 const rows=resumeRows(report,meta,cases,check);
 if(rows.size!==cases.length||[...rows.values()].some(r=>r.result!=='AUTO_CHECK_PASS'))throw Error('Not all real answers passed');
 return rows;
}
module.exports={suiteDigest,resumeRows,prioritizeCases,referenceRulesOK,sourceRuleOK,mergeCheckpoints,qaOutcome,verifyCompleteReport};
