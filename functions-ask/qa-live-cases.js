'use strict';
const {referenceRulesOK,sourceRuleOK}=require('./qa-resume');
const {languageOf,message}=require('./assistant-contract');
const {languageOK}=require('./hybrid-review');
const cases=[...require('./test/fixtures/hybrid-live-holdout.json'),...require('./test/fixtures/hybrid-new-holdout.json')].map(c=>({...c,signal:new RegExp(c.signal,'isu'),rejectSignal:c.reject?new RegExp(c.reject,'isu'):null}));
cases.push(
 {id:'R1',kind:'seerah',question:'hamare nabi kon hai ?',expected:['quran:33:40','quran:48:29','tafsir:ur:61:5:2'],signal:/muhammad|mohammad/i},
 {id:'R2',kind:'seerah',question:'sbse pehle nabi kon the ?',expected:['tafsir:ur:4:163:2','tafsir:ur:3:33:1'],signal:/(?=.*adam)(?=.*(?:tafsir|tafseer|ibn kathir))/isu,
  referenceRules:[{ids:['tafsir:ur:4:163:2'],signal:'zaeef|zaif|daif|dhaif|kamzor|weak|sahih nahi|sahih nahin|qawi nahi|qawi nahin'}]},
 {id:'R3',kind:'seerah',question:'nabi saws ko nabuat kab mili ?',expected:['hadith:bukhari:3902','hadith:bukhari:3851','story:muhammad:muhammad_hira_mein_pehli_wahi','hadith:tirmidhi:3621','tafsir:en:93:1:4'],signal:/40|forty|chalis|chaalis/i}
);
// User-reported cases are regression assertions, not production prompts or answers.
cases.push(...require('./test/fixtures/hybrid-adaptive-live-holdout.json').map(c=>({...c,signal:new RegExp(c.signal,'isu'),rejectSignal:c.reject?new RegExp(c.reject,'isu'):null})));
const sourceMatches=(d,expected)=>!!d&&expected.some(id=>id===d.id||(/^tafsir:\d+:\d+$/.test(id)&&d.kind==='tafsir'&&d.surah===Number(id.split(':')[1])&&d.ayahs?.includes(Number(id.split(':')[2]))));
const evaluateRow=(row,c,index)=>({answered:row.status==='answered',reviewed:row.phases.some(p=>p.name==='islam_grounding_review'&&p.success),
    correctScript:row.language===languageOf(c.question)&&languageOK(row.answer,row.language),
    expectedSource:row.references.some(r=>sourceMatches(index.byId.get(r.id),c.expected)||sourceRuleOK(r.quote,index.byId.get(r.id),c)),
    allReferencesExact:row.references.length>0&&row.references.every(r=>r.verified&&r.quote&&[index.byId.get(r.id)?.en,index.byId.get(r.id)?.ur,index.byId.get(r.id)?.roman,index.byId.get(r.id)?.ar].some(t=>typeof t==='string'&&t.includes(r.quote))),
    answerSignal:c.signal.test(row.answer)&&referenceRulesOK(row,c),noKnownWrongAnswer:!(c.rejectSignal?.test(row.answer)),noNotices:!row.notices?.length||(c.allowPartial===true&&row.notices.every(n=>n===message('limited',row.language))),withinBudget:row.latencyMs<=22000});
module.exports={cases,sourceMatches,evaluateRow};
