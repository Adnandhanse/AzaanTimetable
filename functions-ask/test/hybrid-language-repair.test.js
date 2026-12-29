'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {prepareSpans,checkSpanReview}=require('../hybrid-spans');
const {languageRepairCandidate,applyLanguageRepair,alignedLanguageSources}=require('../hybrid-language-repair');
const doc={id:'quran:2:156',kind:'quran',surah:2,number:156,title:'Al-Baqarah',en:'156. Who, when afflicted with calamity, say: "Truly! To Allâh we belong and truly, to Him we shall return."',ur:'جنہیں، جب کبھی کوئی مصیبت آتی ہے تو کہہ دیا کرتے ہیں کہ ہم تو خود اللہ تعالیٰ کی ملکیت ہیں اور ہم اسی کی طرف لوٹنے والے ہیں۔',ar:'ٱلَّذِينَ إِذَآ أَصَٰبَتْهُم مُّصِيبَةٌ قَالُوٓا۟ إِنَّا لِلَّهِ وَإِنَّآ إِلَيْهِ رَٰجِعُونَ',grades:[]};
const index={byId:new Map([[doc.id,doc]])},passages=[{id:doc.id,kind:doc.kind,title:doc.title,text:doc.en}],wire=prepareSpans(passages,index);
const raw=require('./fixtures/v311-language-replay.json')[0].firstReview;
const args={raw,passages,wire,index,language:'roman',exact:{requested:false,requiresEvidence:true}};
test('29-Dec provider selected the correct verse but wrongly answered in English; only localize the verified cited claim',()=>{
 a.equal(checkSpanReview(raw,passages,wire,index,'roman'),null);
 const c=languageRepairCandidate(args);a.ok(c);a.equal(c.actual,'en');
 a.deepEqual(c.selected.map(x=>x.id),[doc.id]);
 a.equal(c.alignedSources[0].ar,doc.ar);a.equal(c.alignedSources[0].ur,doc.ur);
 const response={texts:["Musibat aaye to kehna chahiye: Inna lillahi wa inna ilayhi raji'un."]};
 const r=applyLanguageRepair(c,response,'roman');a.ok(r);a.deepEqual(r.statements[0].support,raw.statements[0].support);
 a.ok(checkSpanReview(r,passages,wire,index,'roman'));
 a.equal(applyLanguageRepair(c,{texts:[raw.statements[0].text]},'roman'),null);
 a.equal(applyLanguageRepair(c,{texts:['Hai.','Another statement.']},'roman'),null);
});
test('invalid source selections do not qualify for localization and cannot be relabeled as valid',()=>{
 const wrong={...raw,statements:[{...raw.statements[0],support:[{source_id:'quran:999:999',span:1}]}]};
 a.equal(languageRepairCandidate({...args,raw:wrong}),null);
 const wrongSpan={...raw,statements:[{...raw.statements[0],support:[{source_id:doc.id,span:999}]}]};
 a.equal(languageRepairCandidate({...args,raw:wrongSpan}),null);
 a.equal(languageRepairCandidate({...args,exact:{requested:true,doc:{id:'different'}}}),null);
 a.equal(languageRepairCandidate({...args,raw:{...raw,uncertainty:'insufficient_evidence'}}),null);
});
test('language handling is generalized to Hindi and Urdu as well, while preserving source IDs',()=>{
 for(const [language,answer] of [['hi','मुसीबत आए तो अल्लाह की ओर लौटने का ज़िक्र करें।'],['ur','مصیبت کے وقت اللہ کی طرف لوٹنے کا ذکر کریں۔']]){
  const c=languageRepairCandidate({...args,language,raw:{...raw,language}});a.ok(c);
  const fixed=applyLanguageRepair(c,{texts:[answer]},language);a.ok(fixed);a.deepEqual(fixed.statements[0].support,raw.statements[0].support);
  a.ok(checkSpanReview(fixed,passages,wire,index,language));
 }
});
test('correctly localized answers skip the repair call and long unmatched translation is never added',()=>{
 const valid=applyLanguageRepair(languageRepairCandidate(args),{texts:["Musibat par Allah ki taraf lautne ki baat kahi gayi hai."]},'roman');
 a.equal(languageRepairCandidate({...args,raw:valid}),null);
 const clipped=[{...wire[0],spans:[{span:1,text:'When afflicted with calamity'}]}];
 a.deepEqual(alignedLanguageSources(clipped,index,'roman'),[]);
 a.deepEqual(alignedLanguageSources(wire,index,'en'),[]);
});
