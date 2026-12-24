'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {qualifySources,commentaryGrade}=require('../hybrid-source-qualification');
const {checkSpanReview}=require('../hybrid-spans');
const {validateAnswer}=require('../conversational');
const {languageOK}=require('../hybrid-review');
const {referenceRulesOK}=require('../qa-resume');
const fixture=require('./fixtures/v37-live-source-qualification.json');
test('replay actual v3.7 Groq answer and literal source quotes; qualification does not change evidence',()=>{
 for(const row of fixture.rows){
  const docs=row.references.map(r=>({id:r.id,kind:r.kind,surah:Number(r.id.split(':')[2]),ayahs:[Number(r.id.split(':')[3])],part:1,edition:'test-replay',title:r.label,number:Number(r.id.split(':').at(-1)),ur:r.quote}));
  const index={byId:new Map(docs.map(d=>[d.id,d]))};
  const evidence=docs.map(d=>({id:d.id,kind:d.kind,text:d.ur}));
  const wire=docs.map(d=>({...d,spans:[{span:row.raw.statements.flatMap(s=>s.support).find(p=>p.source_id===d.id).span,text:d.ur}]}));
  const checked=checkSpanReview(row.raw,evidence,wire,index,row.language);
  a.ok(checked,row.id);
  const result=validateAnswer(checked,{language:row.language,index,exact:{requested:false,requiresEvidence:true},allowedIds:new Set(docs.map(d=>d.id)),shownEvidence:new Map(evidence.map(d=>[d.id,d.text]))});
  const out=qualifySources(result);
  a.equal(out.status,'answered');a.deepEqual(out.references,result.references);
  a.ok(new RegExp(row.expectedSignal,'isu').test(out.answer.text),row.id);
  a.ok(languageOK(out.answer.text,row.language));
  if(row.id==='R2'){
   a.ok(referenceRulesOK({answer:out.answer.text,references:out.references},{referenceRules:[{ids:['tafsir:ur:4:163:2'],signal:'zaeef|weak|kamzor'}]}));
   a.match(out.answer.text,/bahut kamzor/);
  }else a.equal(out.answer.text,row.originalAnswer);
  a.deepEqual(qualifySources(out),out);
 }
});
test('detect explicitly graded report, not unrelated uses of weak words',()=>{
 a.equal(commentaryGrade('[صحیح ابن حبان:361:ضعیف جداً]'),'veryWeak');
 a.equal(commentaryGrade('[Report: weak]'),'weak');
 a.equal(commentaryGrade('[Report: fabricated]'),'fabricated');
 a.equal(commentaryGrade('Weak faith is mentioned in the commentary.'),null);
 a.equal(commentaryGrade('This hadith is very weak.'),'veryWeak');
 a.equal(commentaryGrade('He was physically weak.'),null);
});
test('qualification works in all four languages and does not change non-commentary answers',()=>{
 const texts={roman:'Iska yeh matlab hai.',en:'This is the meaning.',hi:'इसका यह अर्थ है।',ur:'اس کا یہ مطلب ہے۔'};
 for(const [language,text] of Object.entries(texts)){
  const r={language,status:'answered',statements:[{text,sourceIds:['t']}],answer:{text},references:[{kind:'tafsir',id:'t',quote:'[Report: weak]'}]};
  const out=qualifySources(r);
  a.notEqual(out.answer.text,text);a.ok(languageOK(out.answer.text,language));a.deepEqual(out.references,r.references);
  const other={...r,references:[{kind:'quran',id:'t',quote:'example'}]};
  a.deepEqual(qualifySources(other),other);
 }
});
