'use strict';
// Prior real provider plans captured from an actual failed GitHub run.
// Replays retrieval only (no answer/model accuracy claim).
const path=require('node:path'),fs=require('node:fs');
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex,searchHybrid}=require('./hybrid-retrieval'),{packEvidence}=require('./hybrid-context');
const {languageOf}=require('./assistant-contract');
const fixture=require('./test/fixtures/live-plan-replay.json');
(async()=>{
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=loadHybridIndex(docs);
 const rows=fixture.cases.map(c=>{
  const plan=(c.plan||[]).map(f=>({kind:f.kind,queries:[f.groups.flat().join(' '),f.groups.map(x=>x[0]).join(' ')],groups:f.groups,boost:f.boost||[]}));
  const r=searchHybrid({index,question:c.question,plan,language:languageOf(c.question),limit:14});
  const e=packEvidence(r.evidence,plan.flatMap(f=>f.queries.join(' ').split(' ')),2200);
  return {id:c.number,question:c.question,expected:c.expectedSourceIds,selected:e.map(x=>x.id),
   sourceHit:e.some(x=>c.expectedSourceIds.includes(x.id))};
 });
 const summary={originalRun:fixture.originalRun,questions:rows.length,expectedSourceHits:rows.filter(r=>r.sourceHit).length,actualLiveCalls:0};
 console.log('ACTUAL_PLAN_REPLAY',JSON.stringify(summary));for(const x of rows.filter(r=>!r.sourceHit))console.log('REPLAY_MISS',x.id,x.question,x.selected);
 fs.writeFileSync(process.env.REPLAY_OUTPUT||'hybrid-replay-results.json',JSON.stringify({summary,rows},null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
