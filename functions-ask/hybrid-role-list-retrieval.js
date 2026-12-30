'use strict';
// Answer-shape retrieval for identity lists. Category equivalents are search
// vocabulary only. Never assign a person to a group from name co-occurrence,
// construct an answer, or map a question to a source ID. The normal review
// must establish each requested member from literal source evidence.
const {phraseMatches,rankTerms,explicitKind}=require('./hybrid-retrieval');
const {romanQuestion}=require('./question-language');
const {normalize}=require('./core');
const {windows}=require('./hybrid-spans');
const groups=[
 {term:/\b(?:caliphs?|caliphate|khalifa(?:h|s)?|khlifa|khulafa(?:ye)?|khulfaye|khilafat)\b|خلفاء|خلیفہ|خلافت|खलीफा|ख़लीफ़ा/iu,phrases:['caliphate of prophecy','caliphate after the Prophet','appointed as caliph'],role:/\bcaliph(?:s|ate)?\b/i},
 {term:/\b(?:companions?|sahaba|sahabah)\b|صحابہ|सहाबा/iu,phrases:['companions of the Prophet','companions of Allah’s Messenger','among the companions'],role:/\bcompanions?\b/i},
 {term:/\b(?:prophets|anbiya|messengers)\b|انبیاء|पैगंबरों/iu,phrases:['among the prophets','among the messengers','prophets and messengers'],role:/\b(?:prophets|messengers)\b/i}
];
function listGroup(question,understood=''){
 const q=romanQuestion(question),both=q+' '+understood;
 if(!/\b(?:names?|nam|naam|list|kaun kaun|kon kon|who were|who are)\b|نام|नाम/iu.test(q)||!/\b(?:name|names|list|who were|who are|naam|nam)\b|نام|नाम/iu.test(understood||q))return null;
 // Do not divert requests about the definition, one individual, negation or
 // an explicitly different subset into a group-membership answer.
 if(/\b(?:first|last|pehla|aakhri|not|never|except|besides|definition|meaning)\b/i.test(both)&&!/\b(?:first four|first 4)\b/i.test(both))return null;
 return groups.find(g=>g.term.test(both))||null;
}
function roleListEvidence({index,question,understood='',now=Date.now,maxMs=450}){
 const group=listGroup(question,understood);if(!group)return [];
 const constraint=explicitKind(question),end=now()+maxMs,found=new Map();
 for(const phrase of group.phrases){
  if(now()>=end)break;
  for(const r of phraseMatches(index,phrase,constraint,15))found.set(r.d.id,{d:r.d,phrase:phrase,exact:true});
  const r=rankTerms(index,phrase,constraint,24,{literal:true});
  for(const [i] of r.keyword.slice(0,18)){const d=index.docs[i];if(!found.has(d.id))found.set(d.id,{d,phrase,exact:false});}
 }
 const rows=[];for(const {d,phrase,exact} of found.values()){
  if(now()>=end+100)break;
  for(const text of windows(d.en||'').slice(0,80)){
   if(!group.role.test(text))continue;
   const norm=normalize(text),at=norm.indexOf(normalize(phrase));if(at<0)continue;
   // Prefer real enumeration grammar over a short mention of the group.
   // A sequence of possessives, list clauses or conjunctions may introduce
   // several members; this is a search score, never a membership verdict.
   const after=text.slice(Math.max(0,text.toLowerCase().indexOf(phrase.toLowerCase())));
   const enumeration=(after.match(/[,;]|\b(?:and|then|as)\b/gi)||[]).length;
   const named=new Set((after.match(/\b[A-Z][a-z]{2,}\b/g)||[]).filter(w=>!['The','Then','Allah','His','Prophet','Messenger','Kingdom','Calculate','Narrated','Said','For','This'].includes(w)));
   const roles=(text.match(new RegExp(group.role.source,'gi'))||[]).length;
   if(enumeration<3||named.size<3)continue;
   const score=(exact?2:0)+Math.min(5,named.size)+Math.min(5,enumeration)*.3+Math.min(4,roles)*.5;
   rows.push({score,e:{id:d.id,kind:d.kind,title:d.title,chapter:d.chapter||d.context||'',surah:d.surah,number:d.number,ayahs:d.ayahs,edition:d.edition,contentType:d.contentType,grades:d.grades||[],sources:d.sources||[],text,focusTerms:phrase.split(' '),language:'en',hybrid:true}});
  }
 }
 return rows.sort((a,b)=>b.score-a.score||a.e.id.localeCompare(b.e.id)).slice(0,1).map(x=>x.e);
}
module.exports={listGroup,roleListEvidence};
