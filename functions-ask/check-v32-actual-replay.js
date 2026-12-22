'use strict';
// Replays the 29 real provider search plans captured in the last GitHub run.
// It never sends the expected source IDs to search, and is not live LLM QA.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex,searchHybrid}=require('./hybrid-retrieval'),{packEvidence}=require('./hybrid-context'),{prepareSpans}=require('./hybrid-spans');
const fixture=require('./test/fixtures/hybrid-v32-real-plans.json');
(async()=>{
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=loadHybridIndex(docs);
 const rows=fixture.cases.map(c=>{
  const matches=id=>c.expected.some(ref=>ref===id||(/^tafsir:\d+:\d+$/.test(ref)&&index.byId.get(id)?.kind==='tafsir'&&index.byId.get(id).surah===+ref.split(':')[1]&&index.byId.get(id).ayahs?.includes(+ref.split(':')[2])));
  const found=searchHybrid({index,question:c.question,plan:c.plan,understood:c.understood,sourceHints:c.sourceHints,language:c.language,limit:c.plan.length||c.understood?18:14});
  const terms=c.plan.flatMap(f=>f.queries).join(' ').toLowerCase().split(/\s+/);
  const sent=packEvidence(found.evidence,terms,2700),wire=prepareSpans(sent,index);
  const spansVerified=wire.every(e=>e.spans.every(s=>[index.byId.get(e.id)?.en,index.byId.get(e.id)?.ur,index.byId.get(e.id)?.roman,index.byId.get(e.id)?.ar].some(x=>typeof x==='string'&&x.includes(s.text))));
  assert.ok(spansVerified,'Nonliteral span: '+c.id);
  // Regression for the actual first-prophet failure: selecting a record is
  // NOT enough when the relevant section and grading were clipped away.
  if(c.id==='R2'){
   const passage=wire.find(e=>e.id==='tafsir:ur:4:163:2');
   assert.ok(passage?.spans.some(s=>s.text.includes('سب سے پہلے نبی آدم')&&s.text.includes('ضعیف جداً')),'Actual Urdu passage must retain both claim and grading');
  }

  return {id:c.id,question:c.question,oldResult:c.oldResult,expected:c.expected,oldHit:c.oldSelected.some(matches),newHit:wire.some(e=>matches(e.id)),selected:wire.map(e=>e.id),spanCount:wire.reduce((n,e)=>n+e.spans.length,0)};
 });
 const summary={sourceRun:fixture.runId,questions:rows.length,oldExpectedSourceHits:rows.filter(r=>r.oldHit).length,newExpectedSourceHits:rows.filter(r=>r.newHit).length,actualLiveCalls:0};
 console.log('V32_ACTUAL_PLAN_REPLAY',JSON.stringify(summary));
 for(const row of rows)console.log(row.id,'OLD',row.oldHit,'NEW',row.newHit,row.selected.join(' '));
 fs.writeFileSync(process.env.V32_REPLAY_OUTPUT||'v32-actual-replay-results.json',JSON.stringify({summary,rows},null,2));
 assert.ok(summary.newExpectedSourceHits>=summary.oldExpectedSourceHits,'Actual plan replay regressed');
})().catch(e=>{console.error(e);process.exitCode=1;});
