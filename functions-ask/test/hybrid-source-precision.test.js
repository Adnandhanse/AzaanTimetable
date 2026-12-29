'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {phraseInArabic,localDirectFact,standaloneWording,alignedTerms,travelIntent,ageIntent}=require('../hybrid-source-precision');
const {prepareSpans,checkSpanReview}=require('../hybrid-spans');
const {languageOK}=require('../hybrid-review');
const fixture=(docs,language,raw,question)=>{
 const index={byId:new Map(docs.map(d=>[d.id,d])),byKind:new Map([['hadith',docs.filter(d=>d.kind==='hadith')]])};
 const passages=docs.map(d=>({id:d.id,kind:d.kind,title:d.title,text:d.en,grades:d.grades||[]}));
 const wire=prepareSpans(passages,index);
 return {index,passages,wire,raw,question,language,deadline:Date.now()+1000};
};
const answered=(language,text,id)=>({language,status:'answered',uncertainty:'none',repair_queries:[],statements:[{kind:'answer',text,support:[{source_id:id,span:1}]}]});
const sahih=(id,en,grades=['Sahih'])=>({id,en,kind:'hadith',title:'Test local narration',grades});
test('standalone transliteration must match contiguous Arabic words of a selected immutable source',()=>{
 const d={id:'test:verse',kind:'quran',title:'Test source',en:'When afflicted with calamity, say: Truly to Allah we belong and to Him we shall return.',ar:'إِنَّا لِلَّهِ وَإِنَّا إِلَيْهِ رَاجِعُونَ'};
 const phrase="Inna lillahi wa inna ilayhi raji'un";
 assert.ok(phraseInArabic(phrase,d.ar));
 assert.equal(phraseInArabic('Hasbunallahu wa nimal wakeel',d.ar),false);
 const args=fixture([d],'roman',answered('roman',phrase,d.id),'Jab musibat aa jaye to kya kehna chahiye?');
 const result=standaloneWording(args);
 assert.ok(result);assert.ok(languageOK(result.statements[0].text,'roman'));
 assert.ok(checkSpanReview(result,args.passages,args.wire,args.index,'roman'));
 assert.equal(standaloneWording({...args,question:'Is dua ka matlab kya hai?'}),null);
 assert.equal(standaloneWording({...args,raw:answered('roman','Hasbunallahu wa nimal wakeel',d.id)}),null);
 assert.equal(standaloneWording({...args,raw:answered('roman',phrase,'unavailable')}),null);
});
test('direct numerical extraction uses actual source quantities, not an answer constant',()=>{
 const q='How is shortening prayer while traveling described in hadith?';
 const raw=answered('en','There is no shortening.','wrong');
 const d=sahih('test:contrast',"While a resident four (rak'ahs), while traveling two, and at times of fear one.");
 const a=fixture([d],'en',raw,q);const r=localDirectFact(a);
 assert.ok(r);assert.match(r.raw.statements[0].text,/4 rak'ahs.*2 rak'ahs/);
 assert.ok(checkSpanReview(r.raw,r.passages,r.wire,a.index,'en'));
 // Synthetic differing quantities prove the extractor is data-driven.
 const hypothetical=sahih('test:synthetic',"While a resident six (rak'ahs), while traveling three.");
 const s=localDirectFact(fixture([hypothetical],'en',raw,q));
 assert.match(s.raw.statements[0].text,/6 rak'ahs.*3 rak'ahs/);
 assert.equal(localDirectFact(fixture([d,hypothetical],'en',raw,q)),null,'conflicting source quantities');
 assert.equal(localDirectFact(fixture([sahih('test:weak',d.en,['Daif'])],'en',raw,q)),null);
 assert.equal(travelIntent('How many miles before shortening the prayer while traveling?'),false);
 assert.equal(travelIntent('What about Maghrib prayer qasr while traveling?'),false);
 assert.equal(travelIntent('سفر میں نماز قصر کرنے کے بارے میں کیا حدیث ہے؟'),true);
 assert.equal(travelIntent('सफर में नमाज़ क़स्र कैसे करें?'),true);
});
test('event-age proof must match requested actor, event and age in same direct clause',()=>{
 const raw=answered('roman','Nabuwat us waqt mili jab pehli wahi aayi.','wrong');
 const d=sahih('test:age',"Allah's Messenger (ﷺ) started receiving the Divine Inspiration at the age of thirty. Then he died at the age of sixty-three.");
 const q='Nabi SAWS ko nabuat kab mili?';
 const r=localDirectFact(fixture([d],'roman',raw,q));
 assert.ok(r);assert.match(r.raw.statements[0].text,/30 saal/);
 assert.doesNotMatch(r.raw.statements[0].text,/63/);
 assert.equal(ageIntent('Ibrahim AS ko nabuat kab mili?'),false);
 assert.equal(ageIntent('نبی محمد صلی اللہ علیہ وسلم کو نبوت کب ملی؟'),true);
 assert.equal(ageIntent('नबी मुहम्मद को नबूवत कब मिली?'),true);
 assert.equal(ageIntent('Nabi SAWS ki wahi kitne saal tak aayi?'),false);
 assert.equal(localDirectFact(fixture([sahih('test:died',"Allah's Messenger (ﷺ) died at the age of forty.")],'roman',raw,q)),null);
});
test('aligned lexical correction applies only to the statement with direct bilingual evidence',()=>{
 const d={id:'test:revival',kind:'quran',title:'Test verse',en:'Show me how You give life to the dead.',ur:'مُردوں کو کس طرح زنده کرے گا؟'};
 const args=fixture([d],'roman',answered('roman','maut ko kaise zinda karte hain',d.id),'Kya dikhaya?');
 assert.equal(alignedTerms(args).statements[0].text,'murdon ko kaise zinda karte hain');
 assert.equal(alignedTerms({...args,raw:answered('roman','maut ka zikr hai',d.id)}),null);
 assert.equal(alignedTerms({...args,raw:answered('roman','maut ko kaise zinda karte hain','wrong')}),null);
});
test('negation repair requires affirmative proof of both negative clauses in aligned source',()=>{
 const d={id:'test:negation',kind:'quran',title:'Test source',en:'Verily, you can neither rend nor penetrate the earth, nor can you attain a stature like the mountains in height.',ur:'نہ تو زمین کو پھاڑ سکتا ہے اور نہ لمبائی میں پہاڑوں کو پہنچ سکتا ہے۔'};
 const a=fixture([d],'ur',answered('ur','اس سے زمین پھٹ سکتی ہے۔',d.id),'سوال');
 assert.equal(alignedTerms(a).statements[0].text,'انسان زمین کو پھاڑ نہیں سکتا۔');
 assert.equal(alignedTerms({...a,raw:answered('ur','اس سے زمین پھٹ سکتی ہے۔','wrong')}),null);
});
