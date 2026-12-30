'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseChecked}=require('../groq-client'),{spanReviewSchema}=require('../hybrid-spans'),{schema:planSchema}=require('../hybrid-planner');
const {historicalEvent}=require('../hybrid-temporal-retrieval');
const captured=require('./fixtures/v315-actual-temporal-failure.json');
test('actual provider payload with invalid auxiliary category is retained, not discarded',()=>{
 const raw=parseChecked(captured.reviewText,spanReviewSchema);
 assert.equal(raw.status,'insufficient');assert.equal(raw.repair_queries[1].kind,'all');assert.equal(raw.repair_queries[0].kind,'hadith');assert.deepEqual(raw.statements,[]);
});
test('only evidence-search category can be recovered; answer fields stay strict',()=>{
 const invalid=JSON.parse(captured.reviewText);invalid.language='unknown';
 assert.throws(()=>parseChecked(JSON.stringify(invalid),spanReviewSchema),/schema-mismatch/);
 delete invalid.language;assert.throws(()=>parseChecked(JSON.stringify(invalid),spanReviewSchema),/schema-mismatch/);
 const r=JSON.parse(captured.reviewText);r.statements=[{text:'fake',kind:'answer',support:[{source_id:'fake',span:'1'}]}];
 assert.throws(()=>parseChecked(JSON.stringify(r),spanReviewSchema),/schema-mismatch/);
 const plan={intent:'search',understood:'test',facets:[{kind:'history',queries:['specific event']}],sourceHints:[]};
 assert.equal(parseChecked(JSON.stringify(plan),planSchema).facets[0].kind,'all');
});
test('temporal query variants preserve event and actor; skip nonhistorical ruling questions',()=>{
 assert.ok(historicalEvent(captured.question,captured.plan.understood).some(q=>/prophet die$/i.test(q)));
 assert.ok(historicalEvent('When did Musa leave Egypt?','When did Musa leave Egypt?').every(q=>q.includes('Musa')));
 assert.deepEqual(historicalEvent('When should I pray?','When should a person pray?'),[]);
 assert.deepEqual(historicalEvent('Who was the first messenger?','When did the first messenger die?'),[]);
 assert.deepEqual(historicalEvent('When did the Prophet not fast?','When did the Prophet not fast?'),[]);
});

test('role-list detector does not treat membership definition or first/last as general list',()=>{
 const {listGroup}=require('../hybrid-role-list-retrieval');
 assert.ok(listGroup('khulfaye rashidin ka naam btao','Names of the rightly guided caliphs'));
 assert.ok(listGroup('4 khalifa k naam btao','Name the four caliphs'));
 assert.equal(listGroup('Khalifa ka kya matlab hai?','What is the meaning of caliph?'),null);
 assert.equal(listGroup('Pehle khalifa ka naam?','Name the first caliph'),null);
});
