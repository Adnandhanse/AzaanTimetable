'use strict';
// Independent source retrieval QA; all expected IDs stay in test code.
const p=__dirname,{readCorpus}=require(p+'/corpus-loader'),{loadHybridIndex,searchHybrid}=require(p+'/hybrid-retrieval'),{adaptiveRetrieve}=require(p+'/hybrid-adaptive-retrieval'),{packEvidence}=require(p+'/hybrid-context');
const assert=require('node:assert/strict'),{languageOf}=require('./assistant-contract'),{prepareSpans}=require('./hybrid-spans');
const cases=[
['nabi ka intikal kab hua tha ?', 'When did the Prophet Muhammad die?', ['when the Prophet died','day of the death of the Messenger of Allah','Prophet passed away'], ['hadith:bukhari:1387','hadith:muslim:944','hadith:nasai:1831']],
['khulfaye rashidin ka naam btao','Names of the rightly guided caliphs',['rightly guided caliphs','caliphate of prophecy','names of the caliphs after the Prophet'],['hadith:abudawud:4646']],
['4 khalifa k naam btao','Who were the four rightly guided caliphs?',['caliphate of prophecy','successors of the Messenger','caliphate after the Prophet'],['hadith:abudawud:4646']],
['Quran mein Hazrat Maryam ke paas rizq kahaan se aata tha?','Where did Maryam receive her provision from?',['Maryam provision','whenever Zakariya entered the sanctuary','where does this come from Maryam'],['quran:3:37']],
['Which people did the Prophet call the best in connection with learning scripture?','Who are the best people in terms of Quran learning?',['the best of you are those who learn the Quran','learn the Quran and teach it'],['hadith:bukhari:5027','hadith:bukhari:5028']],
['What did the Prophet say about the man who urinated in the mosque?','What did the Prophet instruct about the man who urinated in the mosque?',['bedouin urinated in the mosque','pour water over the urine','do not interrupt him'],['hadith:bukhari:220','hadith:bukhari:221','hadith:muslim:661','hadith:muslim:662','hadith:muslim:663']],
['Yaqub alaihissalam ki aankhon ko kya hua tha?', 'What happened to Jacob’s eyesight?', ['Jacob eyesight grief Joseph','Yaqub sorrow lost sight'], ['quran:12:84']],
['Quran ke mutabiq cheenti ne apni qaum ko kya kaha?', 'What did the ant tell the other ants?', ['ant said to the ants Solomon','valley of the ants'], ['quran:27:18']],
['What did Moses pray after helping the two women?', 'What did Moses pray after watering their flocks?', ['Moses watered flocks for them prayed','Moses turned to shade supplication'], ['quran:28:24']],
['उधार के लेनदेन को लिखने के बारे में कुरआन क्या कहता है?', 'What does the Quran say about recording debt transactions?', ['contract debt fixed period write down','recording debt transaction'], ['quran:2:282']],
['قرآن میں تجسس اور غیبت سے متعلق کیا حکم ہے؟', 'What does the Quran say about spying and backbiting?', ['spy backbite one another','suspicion spying backbiting'], ['quran:49:12']],
['maa baap budhe ho jaye to Quran kya kehta hai?', 'What does Quran say about treating elderly parents?', ['parents attain old age','dutiful parents old age'], ['quran:17:23']],
['Which body parts are mentioned in the Quran for ablution?', 'Which body parts are washed for ablution?', ['ablution prayer wash body parts','when you intend to offer prayer wash'], ['quran:5:6']],
['Zakariya AS ne budhape ke baare mein Allah se kya kaha?', 'What did Zachariya say in prayer about old age?', ['Zachariya old age invocation','Zakariya prayer old age'], ['quran:19:4']],
['Kisi aur ke ghar jane se pehle Quran kya kehta hai?', 'What does the Quran say before entering other people’s houses?', ['enter houses other than your own','entering other homes'], ['quran:24:27']],
];
(async()=>{const docs=await readCorpus(p+'/corpus.ndjson.gz'),idx=loadHybridIndex(docs);
let passed=0;const results=[];
for(const [q,understood,queries,want] of cases){
 const language=languageOf(q);
 const facets=[{kind:'all',queries}];const start=Date.now();
 const r=searchHybrid({index:idx,question:q,understood,plan:facets,language,limit:18});const packed=packEvidence(r.evidence,[],2700);
 const t=Date.now(),a=adaptiveRetrieve({index:idx,question:q,understood,facets,language,maxSearchMs:1500});
 const wire=prepareSpans(packEvidence(a.evidence,[],2700),idx),hit=wire.filter(x=>want.includes(x.id));
 const passedCase=hit.length>0||packed.some(x=>want.includes(x.id));if(passedCase)passed++;
 const row={q,pass:passedCase,primary:packed.filter(x=>want.includes(x.id)).map(x=>x.id),adaptive:hit.map(x=>x.id),ms:Date.now()-t,expected:want};
 results.push(row);console.log(JSON.stringify(row));
}
// Exercise production orchestration with a deliberately unhelpful first
// model response. Both mock responses are TEST data, not production answers.
// This validates retry without repair_queries and actual source validation.
const {answerHybridConversation}=require('./hybrid-conversation'),{evaluateRow,cases:liveCases}=require('./qa-live-cases');
const mockAnswers=['Nabi ﷺ ka intikal Peer (Monday) ke din hua tha.','Khulafa-e-Rashidin Abu Bakr, Umar, Uthman aur Ali the.','Chaar khalifa Abu Bakr, Umar, Uthman aur Ali the.'];
const retryResults=[];
for(let i=0;i<3;i++){
 const [question,understood,queries,expected]=cases[i];
 const c=liveCases.find(x=>x.question===question),phases=[],events=[];
 const result=await answerHybridConversation({question,language:'roman',docs,index:idx,key:'offline-test-only',model:'mock',trace:{record(stage){events.push(stage);}},
  call:async args=>{
   phases.push({name:args.name,success:true});
   if(args.name==='islam_search_plan')return {intent:'search',understood,facets:[{kind:'all',queries}],sourceHints:[]};
   if(phases.length===2)return {status:'insufficient',language:'roman',uncertainty:'insufficient_evidence',statements:[],repair_queries:[]};
   const ref=args.input.evidence.find(x=>expected.includes(x.id));
   assert.ok(ref,'Independent retry did not retrieve a source for '+question);
   const span=ref.spans.find(s=>i===0?/Monday/i.test(s.text):/Abu Bakr/.test(s.text)&&/Uthman/.test(s.text));
   assert.ok(span,'Expected fact missing from literal span');
   return {status:'answered',language:'roman',uncertainty:i===0?'insufficient_evidence':'none',repair_queries:[],statements:[{kind:'answer',text:mockAnswers[i],support:[{source_id:ref.id,span:span.span}]}]};
  }});
 assert.equal(phases.length,3);assert.ok(events.includes('hybrid_adaptive_retrieval'));
 const row={status:result.status,language:'roman',answer:result.answer.text,references:result.references,notices:result.notices,phases,latencyMs:0};
 const checks=evaluateRow(row,c,idx);assert.ok(Object.values(checks).every(Boolean),JSON.stringify({question,checks}));
 retryResults.push({question,mode:'mock provider; actual corpus and production retry/validation',answer:row.answer,refs:row.references.map(r=>r.id),checks,providerCallsSimulated:phases.length});
}
console.log('BOUNDED_RETRY_INTEGRATION_PASS',retryResults.length,'/ 3 (mock provider; actual corpus)');
require('node:fs').writeFileSync('v313-adaptive-retrieval-results.json',JSON.stringify({mode:'offline actual-library retrieval; supplied search paraphrases, no new provider answers',recordCount:docs.length,passed,total:cases.length,results,retryResults},null,2)+'\n');
console.log('ADAPTIVE_RETRIEVAL',passed,'/',cases.length);
assert.equal(passed,cases.length,'Missing expected sources from combined retrieval');
})().catch(e=>{console.error(e);process.exitCode=1;});
