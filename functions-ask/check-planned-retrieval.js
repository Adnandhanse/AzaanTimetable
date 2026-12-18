'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {readCorpus}=require('./corpus-loader'),{corpusIndex}=require('./assistant-retrieval');
const {plannedEvidence,validatePlan}=require('./search-planner');
(async()=>{
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=corpusIndex(docs);
 const cases=[
  {question:'kisi ki peeth piche burai karna quran me',searches:[{kind:'quran',groups:[['backbiting','backbite','backbites'],['brother','flesh']],boost:['dead']}],check:e=>e.some(x=>x.id==='quran:49:12')},
  {question:'what did the prophet compare daily prayers to?',searches:[{kind:'hadith',groups:[['five prayers','five times'],['river','bath','bathing']],boost:['dirt','evil deeds']}],check:e=>e.some(x=>/river/i.test(x.text)&&/five/i.test(x.text))},
  {question:'dua ghar se nikalte waqt',searches:[{kind:'dua',groups:[['leaving','leaves','going out'],['home','house']],boost:['trust','allah']}],check:e=>e.some(x=>x.kind==='dua'&&/trust|reliance|allah/i.test(x.text))},
  {question:'Yusuf ke jail ke waqie',searches:[{kind:'story',groups:[['yusuf','joseph'],['prison','prisoners','jail']],boost:['dreams']}],check:e=>e.some(x=>x.kind==='story'&&/prison/i.test(x.text))},
  {question:'Ayatul Kursi ki tafseer',searches:[{kind:'tafsir',groups:[['throne','kursi'],['ever living','ever-living','sustainer','slumber']],boost:['sleep','heavens']}],check:e=>e.some(x=>x.kind==='tafsir'&&x.surah===2&&x.ayahs.includes(255))}
 ];
 for(const c of cases){
  const t=Date.now(),e=plannedEvidence(index,validatePlan({searches:c.searches}),c.question);
  console.log(JSON.stringify({question:c.question,ids:e.map(x=>x.id),ms:Date.now()-t}));
  assert.ok(c.check(e),c.question);
 }
 console.log('Full corpus model-plan retrieval checks:',cases.length,'peak RSS MiB:',Math.ceil(process.resourceUsage().maxRSS/1024));
})().catch(e=>{console.error(e);process.exitCode=1;});
