'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {ordinalIdentityPhrases}=require('../hybrid-lexicon');
test('literal role phrases preserve the distinction between prophet and messenger',()=>{
 const n=ordinalIdentityPhrases('sbse pehle nabi kon the ?'),r=ordinalIdentityPhrases('duniya ke pehle rasool kon the ?');
 assert.ok(n.includes('سب سے پہلے نبی'));assert.ok(r.includes('سب سے پہلے رسول'));assert.ok(!n.includes('سب سے پہلے رسول'));
 assert.deepEqual(ordinalIdentityPhrases('kitni namaz hoti hai ?'),[]);
 assert.ok(ordinalIdentityPhrases('Who was the last prophet?').some(s=>s.includes('آخری')&&s.includes('نبی')));
});
