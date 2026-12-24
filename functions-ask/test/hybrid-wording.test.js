'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {wordingIntent,quotedPhrases,conditionTerms,ambiguousWordingSupport}=require('../hybrid-wording');
const actual=require('./fixtures/hybrid-v35-real-answers.json').cases[0];
test('extract inline utterance without splitting an apostrophe inside a word',()=>{
 assert.deepEqual(quotedPhrases("Say 'Sami'Allahu liman hamidah' after rising from ruku"),["Sami'Allahu liman hamidah"]);
 assert.deepEqual(quotedPhrases('Recall “peace be upon you”'),['peace be upon you']);
 assert.equal(wordingIntent('What should I say when entering the home?'),true);
 assert.equal(wordingIntent('How many prayers are there?'),false);
});
test('actual v3.5 rejected claim cites ambiguous repeated physical action',()=>{
 const {plan,oldRaw,oldWire,question}=actual;
 assert.ok(conditionTerms(plan.understood).length);
 assert.equal(ambiguousWordingSupport({question,understood:plan.understood,plan:plan.facets,hints:plan.sourceHints,raw:oldRaw,wire:oldWire})?.reason,'ambiguous-repeated-action-not-direct-speech');
 // If a source explicitly supports a different utterance the plan is not
 // an answer key; the guard must not blindly require a model hypothesis.
 const direct={...oldRaw,statements:[{text:'Sami Allahu liman hamidah',kind:'answer',support:[{source_id:'hadith:nasai:1494',span:1}]}]};
 assert.equal(ambiguousWordingSupport({question,understood:plan.understood,plan:plan.facets,hints:plan.sourceHints,raw:direct,wire:oldWire}),null);
});
test('general speech ambiguity guard applies to a different event',()=>{
 const question='What should I say when entering a house?',understood='What should be said when entering a house?',plan=[{queries:['Say "peace be upon you" when entering a house']}];
 const wire=[{id:'bad',spans:[{span:1,text:'When leaving the market he said goodbye; when entering a house he did the same.'}]},{id:'direct',spans:[{span:1,text:'When entering a house he said "peace be upon you".'}]}];
 const raw={statements:[{support:[{source_id:'bad',span:1}]}]};
 assert.equal(ambiguousWordingSupport({question,understood,plan,raw,wire})?.reason,'ambiguous-repeated-action-not-direct-speech');
 assert.equal(ambiguousWordingSupport({question:'What does this person do?',understood:'What does this person do?',plan,raw,wire}),null);
});
