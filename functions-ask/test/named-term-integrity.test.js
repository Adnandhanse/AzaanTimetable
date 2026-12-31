'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {namedTermConflict,repairNamedTermAlias}=require('../hybrid-lexicon');
const question='Quran mein kaunsi namaz ki tilawat ko mashhood kaha gaya hai?';
const text='Qur’an ki tilawat ko mashhoor (mashhood) jo kaha gaya hai, woh fajr ki namaz (subah ki namaz) ke waqt ki tilawat hai.';
const support=[{source_id:'test:1',span:1}];
const raw=t=>({statements:[{text:t,kind:'answer',support}]});
const wire=[{id:'test:1',spans:[{span:1,text:'The recitation in the early dawn is ever witnessed.'}]}];
test('the actual mixed spelling failure is detected even with the correct word present',()=>{
 assert.ok(namedTermConflict(question,text));
 assert.ok(namedTermConflict(question,'Fajr ki tilawat mashhud (mashhur) hai.'));
 assert.equal(namedTermConflict(question,'Fajr ki tilawat mashhood ya mashhud hai.'),false);
 assert.equal(namedTermConflict(question,'The morning recitation is witnessed.'),false);
});
test('repair only a redundant near-miss label with literal selected evidence, preserving support',()=>{
 const input=raw(text),out=repairNamedTermAlias(question,input,wire);
 assert.notEqual(input,out);assert.equal(input.statements[0].text,text);
 assert.equal(out.statements[0].text,text.replace('mashhoor (mashhood)','mashhood'));
 assert.deepEqual(out.statements[0].support,support);
 assert.equal(namedTermConflict(question,out.statements[0].text),false);
 assert.equal(repairNamedTermAlias(question,input,[{id:'test:1',spans:[{span:1,text:'A different fact.'}]}]),input);
 assert.equal(repairNamedTermAlias(question,input,[{id:'test:1',spans:[{span:2,text:'witnessed'}]}]),input);
});
test('unconfirmed standalone errors and quoted speech are not automatically rewritten',()=>{
 for(const t of ['Fajr ko mashhoor kaha gaya.','He said "mashhoor (mashhood)".','He said “mashhoor (mashhood)”.','This is not mashhoor (mashhood).']){
  const input=raw(t);assert.equal(repairNamedTermAlias(question,input,wire),input);
  assert.ok(namedTermConflict(question,t));
 }
});
test('the rule works for unrelated named concepts; it does not contain a question or scripture ID map',()=>{
 const q='What is called caliphate?';const t='This is called caliphata (caliphate).';
 const input=raw(t),other=[{id:'test:1',spans:[{span:1,text:'The caliphate is mentioned in this text.'}]}];
 assert.ok(namedTermConflict(q,t));
 assert.equal(repairNamedTermAlias(q,input,other).statements[0].text,'This is called caliphate.');
 assert.equal(namedTermConflict('What is the name of this prayer ?',text),false);
});

test('ordinary grammar near a named term is not a spelling conflict',()=>{assert.equal(namedTermConflict('Kis shakhs ko nabi kaha gaya?', 'Nabi ka matlab yeh nahi hai.'),false);});
test('a separate quoted label with independently supported gloss can be corrected, but not actual dialogue',()=>{
 const input=raw("Fajr ki tilawat ko 'mashhoor' (witnessed) kaha gaya hai.");
 const fixed=repairNamedTermAlias(question,input,wire);
 assert.equal(fixed.statements[0].text,'Fajr ki tilawat ko mashhood (witnessed) kaha gaya hai.');
 for(const t of ["He said 'mashhoor' (witnessed).","Fajr ki tilawat ko 'mashhoor' (famous) kaha gaya hai.","Fajr ki tilawat ko 'mashhoor' kaha gaya hai."]){
  const candidate=raw(t);assert.equal(repairNamedTermAlias(question,candidate,wire),candidate);
 }
 assert.equal(repairNamedTermAlias(question,input,[{id:'test:1',spans:[{span:1,text:'He was famous.'}]}]),input);
});

test('comparison guard uses real direct evidence for different lexical concepts, never source IDs',()=>{
 const {comparisonConflict}=require('../hybrid-lexicon');
 const q='What is the difference between anger and forgiveness?';
 const spans=[{id:'test:2',spans:[{span:1,text:'There is a difference between anger and forgiveness.'}]}];
 assert.equal(comparisonConflict(q,raw('General advice.'),spans).reason,'comparison-direct-evidence-omitted');
 const cited={statements:[{text:'Different concepts.',support:[{source_id:'test:2',span:1}]}]};
 assert.equal(comparisonConflict(q,cited,spans),null);
 assert.equal(comparisonConflict('What is anger?',raw('General advice.'),spans),null);
 assert.equal(comparisonConflict(q,raw('General advice.'),[{id:'test:2',spans:[{span:1,text:'Anger and forgiveness are mentioned.'}]}]),null);
});
