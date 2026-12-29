'use strict';
const assert=require('node:assert/strict');
const {answerHybridConversation}=require('./hybrid-conversation');
const {languageOK}=require('./hybrid-review');
const rows=require('./test/fixtures/v311-language-replay.json');
// The first review is an actual captured provider response. The localization
// response is a test stub, NOT proof that the live LLM produced the correction.
const localized={U05:"Musibat aaye to kehna chahiye: Inna lillahi wa inna ilayhi raji'un (hum Allah ke hain aur usi ki taraf laut kar jayenge).",U20:'Luqman ne apne bete ko naseehat di ke Allah ke saath kisi ko shareek na karo, kyunki shirk bada zulm hai.'};
async function checkLanguageRegressions(docs,index){
 for(const c of rows){
  let calls=0;
  const result=await answerHybridConversation({question:c.question,language:c.language,docs,index,key:'test',model:'test',preparedPlan:Promise.resolve({value:c.plan}),deadlineMs:Date.now()+22000,call:async args=>{
   calls++;
   if(calls===1){
    assert.ok(args.input.evidence.some(e=>c.firstReview.statements[0].support.some(r=>r.source_id===e.id)));
    return c.firstReview;
   }
   assert.equal(calls,2,'localization must consume only the existing repair budget');
   assert.ok(args.schema.properties.texts);
   assert.deepEqual(args.input.evidence.map(e=>e.id),[c.firstReview.statements[0].support[0].source_id]);
   assert.ok(args.input.alignedSourceLanguages.some(e=>e.ar&&e.ur),'provide same-verse Arabic and Urdu');
   return {texts:[localized[c.id]]};
  }});
  assert.equal(calls,2);assert.equal(result.status,'answered');assert.ok(languageOK(result.answer.text,c.language));
  assert.ok(new RegExp(c.signal,'isu').test(result.answer.text));
  assert.ok(result.references.some(r=>c.expected.includes(r.id)));
  assert.ok(result.references.every(r=>[r.source.en,r.source.ur,r.source.ar,r.source.roman].some(t=>typeof t==='string'&&t.includes(r.quote))));
  assert.equal(result.notices.length,0);
  console.log(JSON.stringify({case:c.id,recordedProviderFailure:true,mockLocalizedResponse:true,actualProviderCalls:0,answer:result.answer.text,refs:result.references.map(r=>r.id),mockReviewCalls:calls}));
 }
}
module.exports={checkLanguageRegressions};
