'use strict';
// Run against the real rebuilt library before deploying the callable.
// No API key, Firebase database, network or mocked source text is required.
const a=require('node:assert/strict'),path=require('node:path');
const {readCorpus}=require('./corpus-loader');
const {createAssistantHandler}=require('./assistant-handler');
const {retrieveEvidence,corpusIndex,queryGroups}=require('./assistant-retrieval');
const {mergeEvidence}=require('./search-planner');
const {compactGroqEvidence}=require('./groq-context');
const quickData=require('./quick_answers.json'),stats=require('./database_stats.json');
const {quickIntent}=require('./quick-answer');
(async()=>{
 const docs=await readCorpus(path.join(__dirname,'corpus.ndjson.gz')),index=corpusIndex(docs);
 const never=()=>a.fail('Reviewed question must not consume Firebase quota, corpus IO or provider calls');
 const handler=createAssistantHandler({quickData,stats,model:'openai/gpt-oss-120b',documents:never,reserve:never,key:never,call:never,authorizeProvider:never,log:()=>{}});
 const cases=[
  ['aap saws ki aakhri biwi ka kya naam tha ?','roman','muhammad_last_wife',/Maimunah/i,'tafsir:ar:33:28:13'],
  ['zohar ki namaz me kitni rakate hoti hai ?','roman','zuhr_rakat',/4 farz/,'hadith:bukhari:1089'],
  ['nabi kareem ki kitni biwiyan thi','roman','muhammad_wife_count',/11.*9/s,'hadith:nasai:3197'],
  ['ज़ोहर की नमाज़ में कितनी रकअतें होती हैं?','hi','zuhr_rakat',/4 फ़र्ज़/,'hadith:bukhari:1089'],
  ['ظہر کی نماز میں کتنی رکعتیں ہوتی ہیں؟','ur','zuhr_rakat',/4 فرض/,'hadith:bukhari:1089'],
  ['How many rakahs in Dhuhr prayer?','en','zuhr_rakat',/4 obligatory/,'hadith:bukhari:1089'],
  ['نبی کریم کی آخری بیوی کا نام کیا تھا','ur','muhammad_last_wife',/میمونہ/,'tafsir:ar:33:28:13'],
  ['नबी करीम की कितनी बीवियाँ थीं','hi','muhammad_wife_count',/11.*9/s,'hadith:nasai:3197'],
  ['Who was the last wife of Prophet Muhammad?','en','muhammad_last_wife',/Maymunah/,'tafsir:ar:33:28:13'],
  ['asar ki namaz me kitni rakate hoti hai','roman','asr_rakat',/4 rakaat/,'hadith:abudawud:1964'],
  ['magrib me kitni rakate','roman','maghrib_rakat',/3 rakaat/,'hadith:muslim:3111'],
  ['esha me kitni rakate hai','roman','isha_rakat',/4 rakaat/,'hadith:muslim:1571']
 ];
 let history=[];
 for(const [question,language,id,pattern,source] of cases){
  a.equal(quickIntent(question,quickData),id,question);
  const r=await handler({uid:'test',data:{protocol:2,question,history,replyLanguage:language}});
  a.equal(r.status,'answered',question);a.equal(r.language,language);a.equal(r.route,'reviewed');a.match(r.answer.text,pattern);
  a.ok(r.references.some(x=>x.id===source&&x.verified),question);
  for(const ref of r.references){const doc=index.byId.get(ref.id);a.ok(doc,ref.id);
   if(ref.quote)a.ok([doc.en,doc.ur,doc.roman,doc.ar].some(v=>v?.includes(ref.quote)),ref.id);}
  if(history.length>=6)history=history.slice(-4);
  history.push({role:'user',content:question},{role:'assistant',content:r.answer.text});
  console.log('PASS',question,r.references.map(x=>x.id).join(','));
 }
 // Non-FAQ, expanded questions still need relevant source excerpts before LLM.
 const expanded=[
  ['aap saws ki aakhri biwi ka naam aur kahan nikah hua?','tafsir:ar:33:28:13'],
  ['nabi kareem ki kitni biwiyan thi aur unke naam bhi batao','tafsir:ar:33:28:5'],
  ['zohar ki namaz me kitni rakate hain aur unki daleel batao','hadith:bukhari:1089'],
  ['asr ki namaz mein kitni rakaat hain aur kyun','hadith:abudawud:1964']
 ];
 for(const [question,source] of expanded){
  a.equal(quickIntent(question,quickData),null,question);
  const {evidence}=retrieveEvidence(question,[],docs);
  a.ok(evidence.some(e=>e.id===source&&e.reviewedAnchor),question);
  // A low-quality plan must not overwrite real source anchors.
  const merged=mergeEvidence([{id:'irrelevant-model-search',kind:'hadith',text:'unrelated'}],evidence);
  const sent=compactGroqEvidence(merged,queryGroups(question).flat());
  const pinned=sent.find(e=>e.id===source);
  a.ok(pinned,question);a.equal(pinned.text,evidence.find(e=>e.id===source).text);
  console.log('PASS expanded retrieval',question,source);
 }
 for(const question of ['zohar ki qaza me kitni rakate hoti hai','safar me zuhr ki kitni rakate hain','nabi kareem ki aakhri biwi ka inteqal kab hua','ibrahim ki aakhri biwi ka naam','nabi kareem ki biwiyan nahi thi kya','zuhr farz rakaat 8 hoti hain kya'])a.equal(quickIntent(question,quickData),null,question);
 console.log('Reviewed coverage passed:',cases.length,'direct,',expanded.length,'expanded retrieval checks;',docs.length,'library records; no provider calls.');
})().catch(e=>{console.error(e);process.exitCode=1;});
