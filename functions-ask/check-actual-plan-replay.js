'use strict';
const fs=require('fs'),path=require('path');
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex,searchHybrid}=require('./hybrid-retrieval'),{packEvidence}=require('./hybrid-context');
const fixture=require('./test/fixtures/hybrid-actual-plan-replay.json');
(async()=>{
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=loadHybridIndex(docs),rows=[];
 for(const r of fixture.questions){
  const p=r.plan||{},t=performance.now(),found=searchHybrid({index,question:r.question,plan:p.facets||[],understood:p.understood||'',language:r.language,limit:18});
  const sent=packEvidence(found.evidence,[],2900);
  const matches=e=>r.expected.some(id=>id===e.id||(/^tafsir:\d+:\d+$/.test(id)&&index.byId.get(e.id)?.kind==='tafsir'&&index.byId.get(e.id).surah===Number(id.split(':')[1])&&index.byId.get(e.id).ayahs?.includes(Number(id.split(':')[2]))));
  rows.push({id:r.id,question:r.question,sourceHit:sent.some(matches),candidateHit:found.evidence.some(matches),sent:sent.map(e=>e.id),elapsedMs:Math.round(performance.now()-t)});
 }
 const summary={originalRun:fixture.originalRun,questions:rows.length,expectedSourceHits:rows.filter(r=>r.sourceHit).length,candidateHits:rows.filter(r=>r.candidateHit).length,liveCalls:0};
 fs.writeFileSync('actual-plan-replay-results.json',JSON.stringify({summary,rows},null,2));console.log('ACTUAL_PLAN_REPLAY_V31',JSON.stringify(summary));
})().catch(e=>{console.error(e);process.exitCode=1});
