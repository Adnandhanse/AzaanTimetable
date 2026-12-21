'use strict';
const {test}=require('node:test'),a=require('node:assert/strict');
const {parseChecked,groqJson}=require('../groq-client');
const {reviewSchema,checkReview,languageOK}=require('../hybrid-review');
const schema={type:'object',additionalProperties:false,required:['text'],properties:{text:{type:'string'}}};
test('repair provider double-escaped quotes only, reject missing or foreign fields',()=>{
 const valid='{"text":"He said '+String.fromCharCode(92,92,34)+'hello'+String.fromCharCode(92,92,34)+'."}';
 a.equal(parseChecked(valid,schema).text,'He said "hello".');
 for(const s of ['{"text":42}','{"unexpected":"x"}','{"text":"incomplete','{"text":"x","other":true}'])a.throws(()=>parseChecked(s,schema),e=>e.failureKind==='parse');
});
test('hybrid uses JSON object mode with runtime schema and medium reasoning',async()=>{
 const v=await groqJson({key:'fake',safeSchema:true,reasoningEffort:'medium',instructions:'json only',input:{},schema,log:()=>{},fetcher:async(_,req)=>{
 const wire=JSON.parse(req.body);a.equal(wire.reasoning_effort,'medium');a.equal(wire.response_format.type,'json_object');a.ok(wire.messages[0].content.includes('Schema:'));
 return {ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{content:'{"text":"valid"}'}}]})};
 }});a.equal(v.text,'valid');
});
test('review requires precise supported quote, rejects false source and wrong script',()=>{
 const doc={kind:'quran',id:'quran:24:27',surah:24,number:27,en:'Seek permission before entering houses other than your own.'};
 const e=[{id:doc.id,text:doc.en}],index={byId:new Map([[doc.id,doc]])};
 const raw={status:'answered',language:'en',uncertainty:'none',statements:[{kind:'answer',text:'Quran 24:27 instructs seeking permission.',source_ids:[doc.id],support:[{source_id:doc.id,quote:doc.en}]}]};
 a.equal(checkReview(raw,e,index,'en').statements[0].text,'Quran instructs seeking permission.');
 raw.statements[0].support[0].quote='A made-up quote';a.equal(checkReview(raw,e,index,'en'),null);
 a.equal(languageOK('The Prophet received revelation at the age of forty.','roman'),false);
 a.equal(languageOK('Nabi ko 40 saal ki umar mein wahi mili.','roman'),true);
 a.ok(reviewSchema.properties.statements.items.required.includes('support'));
});
