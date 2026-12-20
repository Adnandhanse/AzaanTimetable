'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {createAssistantHandler}=require('../assistant-handler');
const {quickIntent}=require('../quick-answer');
const {queryGroups,retrieveEvidence}=require('../assistant-retrieval');
const {prepareCorpus}=require('../core');
const facts=require('../quick_answers.json'),stats=require('../database_stats.json');
const never=()=>a.fail('must not call provider, Firebase or full corpus for a reviewed fact');
test('reported consecutive questions get real database answers before provider authorization and quota',async()=>{
 const handler=createAssistantHandler({quickData:facts,stats,model:'openai/gpt-oss-120b',key:never,reserve:never,authorizeProvider:never,documents:never,call:never,log:()=>{}});
 const history=[];
 for(const [question,pattern,source] of [
  ['aap saws ki aakhri biwi ka kya naam tha ?',/Maimunah/,'tafsir:ar:33:28:13'],
  ['zohar ki namaz me kitni rakate hoti hai ?',/4 farz.*10/s,'hadith:bukhari:1089'],
  ['nabi kareem ki kitni biwiyan thi',/11.*9/s,'hadith:nasai:3197']
 ]){
  const result=await handler({uid:'test',data:{question,history,protocol:2}});
  a.equal(result.route,'reviewed');a.equal(result.language,'roman');a.match(result.answer.text,pattern);
  a.ok(result.references.every(x=>x.verified));a.ok(result.references.some(x=>x.id===source));
  for(const ref of result.references)if(ref.quote)a.ok([ref.source.ar,ref.source.ur,ref.source.en].some(v=>v?.includes(ref.quote)));
  history.push({role:'user',content:question},{role:'assistant',content:result.answer.text});
 }
});
test('recognized prayer names, spouse plural and honorifics expand lexical queries instead of matching unrelated concepts',()=>{
 a.ok(queryGroups('zohar kitni rakate').some(g=>g.includes('zuhr')&&g.includes('noon')));
 a.ok(queryGroups('nabi kareem ki kitni biwiyan thi').some(g=>g.includes('wives')));
 a.ok(queryGroups('nabi kareem ki kitni biwiyan thi').some(g=>g.includes('muhammad')));
 const real=prepareCorpus([{id:'hadith:fixture:zuhr',kind:'hadith',book:'bukhari',title:'fixture',en:"He narrated that he offered four rakahs of Zuhr prayer with the Prophet at Medina, and two on the journey."},{id:'hadith:fixture:night',kind:'hadith',book:'bukhari',title:'fixture',en:'He described the night prayer and narrated that he offered two rakahs of the night prayer before resting.'}]);
 const result=retrieveEvidence('zohar ki namaz me kitni rakate hain',[],real);
 a.equal(result.evidence[0].id,'hadith:fixture:zuhr');a.ok(!result.evidence.some(e=>e.id==='hadith:fixture:night'));
});
test('reviewed wording never overrides new qualifiers or earlier/later spouse distinction',()=>{
 for(const q of ['safar me zohar ki namaz ki kitni rakate','zohar qaza me kitni rakate','nabi kareem ki aakhri biwi kab wafat hui','ibrahim ki aakhri biwi ka naam','how many wives did Moses have','zuhr 8 farz kitne hain'])a.equal(quickIntent(q,facts),null,q);
 a.equal(quickIntent('nabi kareem ki pehli biwi ka naam kya tha',facts),'muhammad_first_wife');
 a.equal(quickIntent('muhammad ki wafat ke waqt kitni biwi thi',facts),'muhammad_wives_at_death');
});
