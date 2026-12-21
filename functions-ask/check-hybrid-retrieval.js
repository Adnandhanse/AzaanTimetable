'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {readCorpus}=require('./corpus-loader');
const {loadHybridIndex,searchHybrid}=require('./hybrid-retrieval');
const {packEvidence}=require('./hybrid-context');
const {languageOf}=require('./assistant-contract');
const fixture=require('./test/fixtures/hybrid-holdout.json');
const expectedSource=(doc,expected)=>!!doc&&expected.some(ref=>ref===doc.id||(/^tafsir:\d+:\d+$/.test(ref)&&doc.kind==='tafsir'&&doc.surah===Number(ref.split(':')[1])&&doc.ayahs?.includes(Number(ref.split(':')[2]))));
function percentile(nums,p){const a=[...nums].sort((x,y)=>x-y);return a[Math.min(a.length-1,Math.ceil(a.length*p)-1)]||0;}
function evaluate(index,question,plan,expected){
 const t=performance.now(),r=searchHybrid({index,question,plan,language:languageOf(question),limit:18});
 const terms=plan.flatMap(f=>f.queries||[]).join(' ').toLowerCase().split(/\s+/);
 const sent=packEvidence(r.evidence,terms,2900);
 return {candidate:r.evidence.some(e=>expectedSource(index.byId.get(e.id),expected)),
  sent:sent.some(e=>expectedSource(index.byId.get(e.id),expected)),ids:sent.map(e=>e.id),ms:Math.round(performance.now()-t)};
}
(async()=>{
 const t=performance.now(),docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz'));
 const corpusMs=Math.round(performance.now()-t),start=performance.now(),index=loadHybridIndex(docs);
 const indexMs=Math.round(performance.now()-start),rows=[];
 for(const c of fixture){
  if(!c.expected.some(id=>index.byId.has(id)||(/^tafsir:\d+:\d+$/.test(id)&&(index.byKind.get('tafsir')||[]).some(d=>expectedSource(d,[id])))))throw Error('QA reference missing '+c.id+' '+c.expected);
  const raw=evaluate(index,c.question,[],c.expected);
  // Independent human-authored search reformulations, not actual provider
  // results and NOT passed to production at request time.
  const merged=evaluate(index,c.question,[{kind:c.kind,queries:[c.translation],groups:[],boost:[]}],c.expected);
  rows.push({id:c.id,kind:c.kind,question:c.question,expected:c.expected,raw,merged});
  if(!merged.sent)console.log('MISS',c.id,c.question,merged.ids.join(','));
 }
 const summary={records:docs.length,questions:rows.length,rawSourceHit:rows.filter(r=>r.raw.sent).length,
  hybridCandidateHit:rows.filter(r=>r.merged.candidate).length,hybridSentSourceHit:rows.filter(r=>r.merged.sent).length,
  byKind:Object.fromEntries(['quran','hadith','dua','story','tafsir'].map(k=>[k,{total:rows.filter(r=>r.kind===k).length,sourceHit:rows.filter(r=>r.kind===k&&r.merged.sent).length}])),
  localSearchP50Ms:percentile(rows.map(r=>r.merged.ms),.5),localSearchP95Ms:percentile(rows.map(r=>r.merged.ms),.95),
  corpusLoadMs:corpusMs,indexLoadMs:indexMs,peakRssMiB:Math.ceil(process.resourceUsage().maxRSS/1024),liveProviderCalls:0};
 console.log('HYBRID_OFFLINE_SUMMARY',JSON.stringify(summary));fs.writeFileSync(process.env.HYBRID_QA_OUTPUT||'hybrid-offline-results.json',JSON.stringify({summary,rows},null,2));
 // Threshold measures the shortlist handed to the LLM, not final answer accuracy.
 // Never label this an actual LLM pass.
 if(!process.argv.includes('--report-only')){
  assert.ok(summary.hybridSentSourceHit>=90,'Too few relevant expected sources in final evidence');
  assert.ok(summary.localSearchP95Ms<1000,'Warm retrieval exceeds latency budget');
 }
})().catch(e=>{console.error(e);process.exitCode=1});
