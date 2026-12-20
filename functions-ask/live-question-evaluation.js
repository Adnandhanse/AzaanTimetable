'use strict';
// Integration evaluation: real Groq planning + generation, actual app corpus.
// No Firebase writes, local quick-answer route, cached answers, mocks or external sources.
const fs=require('node:fs'),path=require('node:path');
const {readCorpus}=require('./corpus-loader');
const {answerConversation}=require('./conversational');
const {DEFAULT_MODEL,groqJson}=require('./groq-client');
const {corpusIndex}=require('./assistant-retrieval');
const {languageOf}=require('./assistant-contract');
const cases=[
 ['Seerah','aap saws ki aakhri biwi ka kya naam tha ?',/Maimun|Maymun/i,['tafsir:ar:33:28:13']],
 ['Salah','zohar ki namaz me kitni rakate hoti hai ?',/4|four|chaar|char/i,['hadith:bukhari:1089','hadith:muslim:1699']],
 ['Seerah','nabi kareem ki kitni biwiyan thi',/11|eleven|gyarah|giyarah/i,['tafsir:ar:33:28:5','tafsir:ar:33:28:12','hadith:nasai:3197']],
 ['Salah','fajr ki farz namaz mein kitni rakaat hoti hain?',/\b2\b|two|do raka/i,[],/fajr|morning|dawn/i],
 ['Wudu','wazu karne ka tarika quran me kya bataya gaya hai?',/chehr|face|haath|hand/i,['quran:5:6']],
 ['Quran','kisi ki peeth piche burai karna quran me kaisa hai?',/gheebat|ghibat|geebat|gibat|peeth|pith|burai|gosht/i,['quran:49:12']],
 ['Quran','maa baap se kis tarah pesh aana chahiye quran ke mutabiq?',/maa|baap|walid|izzat|ehsan|ihsan/i,['quran:17:23','quran:17:24','quran:31:14','quran:4:36']],
 ['Fasting','ramzan me roza rakhna quran ke mutabiq kyun zaroori hai?',/taqwa|parhez|farz|piety/i,['quran:2:183','quran:2:185']],
 ['Fasting','bimar ya safar me roza na rakhne par kya hukm hai?',/qaza|baad|dusre|doosre|later|other days/i,['quran:2:184','quran:2:185']],
 ['Hadith','What did the Prophet compare the five daily prayers to?',/river|stream/i,['hadith:bukhari:528','hadith:muslim:1523','hadith:muslim:1522']],
 ['Hadith','gussa aane par asli taqatwar insan kaun hai hadees ke mutabiq?',/guss|qaabu|qabu|control|zabt/i,[],/anger|rage/i],
 ['Dua','ghar se nikalte waqt konsi dua padhi jati hai?',/bismillah|tawakk|bharos|trust|allah/i,['dua:10:16','dua:10:17']],
 ['Dua','sone se pehle ki dua aur uska matlab batao',/allah|naam|bismi/i,[],/sleep|bed/i],
 ['Tafseer','Tafseer Ibn Kathir 2:255 mein Allah ke baare mein kya samjhaya gaya hai?',/zinda|qayyum|qayoom|sleep|neend|ever living|hayy/i,[],null,d=>d.kind==='tafsir'&&d.surah===2&&d.ayahs?.includes(255)],
 ['Prophet stories','Yusuf alaihis salam ne jail mein do qaidi ko kya dawat di?',/allah|tawheed|tauheed|tawhid|ibadat/i,['story:yusuf:yusuf_qaid_mein_dawat','quran:12:39','quran:12:40']],
 ['Quran & dua','Yunus alaihis salam ne andhere mein kya dua mangi thi?',/subhan|zulm|zalim|ill[aā]|wrongdoer/i,['quran:21:87']],
 ['Seerah','Nabi Muhammad par sabse pehli wahi mein kya kaha gaya?',/iqra|padh|read|parh/i,[],/read|iqra|recite/i],
 ['Zakat','Quran mein zakat kin logon ko dene ka zikr hai?',/gareeb|garib|faqir|fakir|miskin|poor/i,['quran:9:60']],
 ['Hindi','कुरआन के अनुसार ईमान वालों के आपसी रिश्ते कैसे होने चाहिए?',/भाई|मेल|सुलह|भाईचारा/,['quran:49:10']],
 ['Urdu','قرآن کے مطابق اللہ کسی جان پر اس کی طاقت سے زیادہ بوجھ ڈالتا ہے؟',/طاقت|وسعت|بوجھ|استطاعت/,['quran:2:286']]
];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const envKey=()=>process.env.ASK_GROQ_API_KEY||process.env.GROQ_KEY;
const out=path.resolve(process.env.QA_OUTPUT||'live-question-results.json');
function sanitize(value,key){
 return JSON.parse(JSON.stringify(value??null).split(key).join('[REDACTED]').replace(/gsk_[A-Za-z0-9_-]{20,}/g,'[REDACTED]'));
}
(async()=>{
 const preflight=process.argv.includes('--preflight');
 const key=envKey();if(!key&&!preflight)throw Error('ASK_GROQ_API_KEY repository secret is missing');
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=corpusIndex(docs);
 for(const [,question,,ids] of cases)for(const id of ids)if(!index.byId.has(id))throw Error('Expected source not in library: '+id+' / '+question);
 if(preflight){console.log(JSON.stringify({preflight:true,questions:cases.length,records:docs.length,actualProviderCalls:0}));return;}
 const results={revision:process.env.GITHUB_SHA||null,model:DEFAULT_MODEL,startedAt:new Date().toISOString(),recordCount:docs.length,scope:'actual Groq; app corpus; direct answers bypassed; no Firebase deployment',cases:[]};
 const save=()=>fs.writeFileSync(out,JSON.stringify(results,null,2)+'\n');
 save();
 let nextDelay=0,consecutiveProviderFailures=0;
 for(let i=0;i<cases.length;i++){
  const [category,question,signal,ids,sourcePattern,sourceCheck]=cases[i];
  const language=languageOf(question,[],'auto');
  const row={number:i+1,category,question,language,expectedSourceIds:ids,expectedSignal:signal.source,expectedSourcePattern:sourcePattern?.source??null,phases:[],trace:{}};
  if(consecutiveProviderFailures>=3){
   row.result='NOT_RUN_PROVIDER_UNAVAILABLE';results.cases.push(row);save();continue;
  }
  if(nextDelay)await sleep(nextDelay);
  const start=Date.now();let tokens=0,providerIssue=false;
  const trace={
   addSecret(){},
   record(stage,data){
    if(['question_interpretation','validated_search_plan','search_plan_fallback','evidence_selected','validation_started','validation_complete','validation_rejected','citation_rejected','statement_rejected','answer_fallback','generation_failed','generation_validation_failed','groq_response','groq_failure'].includes(stage)){
     (row.trace[stage]??=[]).push(sanitize(data,key));
    }
   }
  };
  const call=async args=>{
   const phase={name:args.name,start:new Date().toISOString()};row.phases.push(phase);
   try{
    const value=await groqJson({...args,trace,log:(event,fields)=>{
     if(event==='groq-request-complete'){tokens+=fields.totalTokens||0;phase.tokens=fields.totalTokens;phase.httpStatus=fields.status;phase.durationMs=fields.durationMs;}
     else if(event==='groq-request-failed'){phase.errorKind=fields.kind;phase.httpStatus=fields.httpStatus;phase.durationMs=fields.durationMs;}
    }});phase.success=true;return value;
   }catch(e){phase.success=false;phase.errorKind=e.failureKind||e.name;phase.httpStatus=e.status||null;throw e;}
  };
  try{
   const r=await answerConversation({question,language,docs,key,model:DEFAULT_MODEL,call,usePlanner:true,deadlineMs:start+20000,trace});
   row.status=r.status;row.answer=sanitize(r.answer?.text??'',key);row.notices=r.notices||[];
   row.references=(r.references||[]).map(ref=>({id:ref.id,kind:ref.kind,label:ref.label,verified:ref.verified,quote:ref.quote}));
   const valid=row.references.length>0&&row.references.every(r=>r.verified&&index.byId.has(r.id));
   const correctSource=row.references.some(r=>{const d=index.byId.get(r.id);return ids.includes(r.id)||(sourceCheck&&d&&sourceCheck(d))||(sourcePattern&&d&&sourcePattern.test([d.en,d.chapter,d.roman,d.ur].join(' ')));});
   const generated=row.phases.some(p=>p.name==='islam_conversation_answer'&&p.success);
   const planned=row.phases.some(p=>p.name==='islam_search_plan'&&p.success)||row.trace.question_interpretation?.[0]?.exact?.requested;
   row.checks={generated:!!generated,planOrExact:!!planned,answered:r.status==='answered',hasVerifiedReferences:valid,expectedSource:!!correctSource,expectedAnswerSignal:signal.test(row.answer),noNotices:row.notices.length===0};
   row.result=Object.values(row.checks).every(Boolean)?'AUTO_CHECK_PASS':r.status!=='answered'||!valid||!generated?'FAIL':'NEEDS_REVIEW';
  }catch(e){
   row.result='ERROR';row.error={kind:e.failureKind||e.name,status:e.status||null};
   providerIssue=['quota','provider-auth','network','provider'].includes(row.error.kind); 
  }
  row.latencyMs=Date.now()-start;row.totalTokens=tokens;
  consecutiveProviderFailures=providerIssue?consecutiveProviderFailures+1:0;
  // Slow down only BETWEEN questions. Application latency and per-call timeout are not relaxed.
  // Conservative pacing for a shared free-tier key; 429s are recorded, not hidden/retried.
  nextDelay=process.env.QA_DELAY_MS!==undefined?Number(process.env.QA_DELAY_MS):Math.max(2500,Math.ceil(tokens/7000*60000)-row.latencyMs+1000);
  if(row.error?.kind==='quota')nextDelay=Math.max(nextDelay,65000);
  if(row.error?.kind==='provider-auth')consecutiveProviderFailures=3;
  results.cases.push(row);save();
  console.log(JSON.stringify({number:row.number,question,result:row.result,latencyMs:row.latencyMs,phases:row.phases,answer:row.answer,references:row.references?.map(r=>r.id),checks:row.checks,error:row.error}));
 }
 results.finishedAt=new Date().toISOString();
 results.summary=Object.fromEntries(['AUTO_CHECK_PASS','NEEDS_REVIEW','FAIL','ERROR','NOT_RUN_PROVIDER_UNAVAILABLE'].map(s=>[s,results.cases.filter(r=>r.result===s).length]));
 save();console.log('LIVE_EVAL_SUMMARY '+JSON.stringify(results.summary));
 // Don't label pattern checks as a full semantic/authenticity review.
 if(results.summary.AUTO_CHECK_PASS!==cases.length)process.exitCode=1;
})().catch(e=>{console.error('Live evaluation blocked:',e.name,e.message);process.exitCode=1;});
