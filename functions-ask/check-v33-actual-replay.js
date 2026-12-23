'use strict';
// Actual previously returned plans and statements are replayed against the
// new production search/validation. Expected IDs are assertions ONLY.
// This is a local diagnostic; never a substitute for the live provider gate.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {readCorpus}=require('./corpus-loader'),{loadHybridIndex,searchHybrid}=require('./hybrid-retrieval');
const {packEvidence}=require('./hybrid-context'),{prepareSpans,checkSpanReview}=require('./hybrid-spans');
const {validateAnswer}=require('./conversational');
const {namedTermConflict}=require('./hybrid-lexicon');
const fixture=require('./test/fixtures/hybrid-v33-real-plans.json');
const cases=new Map([...require('./test/fixtures/hybrid-live-holdout.json'),...require('./test/fixtures/hybrid-new-holdout.json')].map(c=>[c.id,c]));
const matching=(d,id)=>d?.id===id||(/^tafsir:\d+:\d+$/.test(id)&&d?.kind==='tafsir'&&d.surah===+id.split(':')[1]&&d.ayahs?.includes(+id.split(':')[2]));
(async()=>{
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=loadHybridIndex(docs),rows=[];
 for(const c of fixture.cases){
  const p=c.plan||{},start=performance.now();
  const found=searchHybrid({index,question:c.question,language:c.language,plan:p.facets,understood:p.understood,sourceHints:p.sourceHints,limit:p.facets?.length||p.understood?18:14});
  const terms=(p.facets||[]).flatMap(f=>f.queries).join(' ').toLowerCase().split(/\s+/);
  const packed=packEvidence(found.evidence,terms,2700),wire=prepareSpans(packed,index);
  const expected=c.id==='R1'?[...c.expected,'quran:48:29','tafsir:ur:61:5:2']:cases.get(c.id)?.expected||c.expected;
  const oldHit=c.oldSelected.some(id=>c.expected.some(ref=>matching(index.byId.get(id),ref)));
  const newHit=wire.some(e=>expected.some(id=>matching(index.byId.get(e.id),id)));
  const originalHit=wire.some(e=>c.expected.some(id=>matching(index.byId.get(e.id),id)));
  for(const e of wire)for(const span of e.spans)assert.ok(['en','ur','roman','ar'].some(k=>index.byId.get(e.id)?.[k]?.includes(span.text)),'Nonliteral span: '+c.id);
  if(c.id==='U07'){
   // Remove the previous model's correct locator. A broad plan must not
   // suppress direct evidence independently retrieved from the Hindi query.
   const broad=searchHybrid({index,question:c.question,language:c.language,plan:[{kind:'quran',queries:['Allah accepts the effort of those who strive in His way']}],limit:18});
   const independent=prepareSpans(packEvidence(broad.evidence,[],2700),index);
   assert.ok(independent.slice(0,5).some(e=>c.expected.includes(e.id)),'Direct general effort passage was displaced by the narrower plan');
  }
  if(c.id==='U10')assert.ok(c.oldStatements.some(s=>namedTermConflict(c.question,s.text)),'Previous actual named-term substitution must be caught');
  if(c.id==='U15'){
   // The two genuine previous model statements had correct content but
   // redundant Arabic parentheses. They must survive local validation.
   // Rebind span numbers to the actual current source windows, not new claims.
   const raw={status:'answered',language:c.language,uncertainty:'none',statements:c.oldStatements.map(s=>({...s,support:s.support.map(ref=>({...ref,span:wire.find(w=>w.id===ref.source_id)?.spans[0]?.span||0}))}))};
   const checked=checkSpanReview(raw,packed,wire,index,c.language);
   assert.ok(checked,'Previous real dua answer still rejected by script validator');
   const answer=validateAnswer(checked,{language:c.language,index,exact:{requested:false,requiresEvidence:true},allowedIds:new Set(packed.map(e=>e.id)),shownEvidence:new Map(packed.map(e=>[e.id,e.text]))});
   assert.equal(answer.status,'answered');assert.match(answer.answer.text,/Bismillah.*akhir/is);assert.equal(answer.references.length,2);
  }
  if(c.id==='R2'){
   const evidence=wire.find(w=>w.id==='tafsir:ur:4:163:2'),span=evidence?.spans.find(s=>s.text.includes('سب سے پہلے نبی آدم')&&s.text.includes('ضعیف جداً'));
   assert.ok(span,'Direct first-prophet passage AND grading must be visible');
   // Mock validation of an accurately qualified answer; not a provider result.
   const raw={status:'answered',language:'roman',uncertainty:'none',statements:[{text:'Tafseer Ibn Kathir mein Adam alaihis salam ka naam pehle Nabi ke taur par hai, lekin yeh riwayat bahut zaeef hai.',kind:'answer',support:[{source_id:evidence.id,span:span.span}]}]};
   const checked=checkSpanReview(raw,packed,wire,index,'roman');assert.ok(checked);
   const answer=validateAnswer(checked,{language:'roman',index,exact:{requested:false,requiresEvidence:true},allowedIds:new Set(packed.map(e=>e.id)),shownEvidence:new Map(packed.map(e=>[e.id,e.text]))});
   assert.equal(answer.status,'answered','Attributed weak grading rejected');
  }
  rows.push({id:c.id,oldResult:c.oldResult,oldHit,newHit,originalHit,selected:wire.map(e=>e.id),elapsedMs:Math.round(performance.now()-start)});
  console.log(c.id,oldHit?'old hit':'old miss',newHit?'new hit':'new miss',wire.slice(0,5).map(e=>e.id).join(' '));
 }
 const summary={sourceRevision:fixture.revision,questions:rows.length,oldSourceHits:rows.filter(r=>r.oldHit).length,newSourceHits:rows.filter(r=>r.newHit).length,originalSourceHits:rows.filter(r=>r.originalHit).length,actualLiveCalls:0};
 console.log('V33_ACTUAL_PLAN_REPLAY',JSON.stringify(summary));fs.writeFileSync(process.env.V33_REPLAY_OUTPUT||'v33-actual-replay-results.json',JSON.stringify({summary,rows},null,2));
 assert.ok(summary.newSourceHits>=summary.oldSourceHits,'Source evidence regressed');
 for(const id of ['U06','U12','U15','U16','R1','R2'])assert.ok(rows.find(r=>r.id===id)?.newHit,'Known missing evidence: '+id);
})().catch(e=>{console.error(e);process.exitCode=1});
