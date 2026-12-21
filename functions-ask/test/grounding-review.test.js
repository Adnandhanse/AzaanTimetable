'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {sourceExcerpt,normalizeReviewed}=require('../grounding-review');
const {answerConversation}=require('../conversational');
const {normalize}=require('../core');
const {DEFAULT_MODEL}=require('../groq-client');
const text='Wash your faces and hands up to the elbows, wipe your heads, and wash your feet up to the ankles.';
const doc={id:'quran:5:6',kind:'quran',surah:5,number:6,title:'Quran',en:text,ur:'',ar:'',grades:[],normalized:' '+normalize(text+' Quran')+' '};
const draft=(text,ids=[doc.id])=>({status:'answered',language:'en',uncertainty:'none',statements:[{kind:'answer',text,source_ids:ids}]});
test('server citation is literal app passage, never a model quotation',()=>{
 const index={byId:new Map([[doc.id,doc]])};const r=normalizeReviewed(draft('Corrected claim'),[{id:doc.id,text:'[earlier text omitted] '+text+' [later text omitted] [later text omitted]'}],index);
 assert.equal(r.citations[0].quote,text);
 assert.equal(sourceExcerpt(doc,'fabricated passage'),null);
 assert.deepEqual(normalizeReviewed(draft('Invented source',['other']),[{id:doc.id,text}],index).citations,[]);
});
test('review phase contract: only reviewed draft can reach the user (mock provider)',async()=>{
 const phases=[];const result=await answerConversation({question:'Explain Quran 5:6',language:'en',docs:[doc],key:'test',model:DEFAULT_MODEL,groundingReview:true,call:async ({name})=>{
 phases.push(name);return name==='islam_conversation_answer'?draft('Wash wrists and knees.'):draft('Wash your face and arms up to the elbows, wipe the head, and wash feet up to the ankles.');
 }});
 assert.deepEqual(phases,['islam_conversation_answer','islam_grounding_review']);
 assert.equal(result.status,'answered');assert.match(result.answer.text,/elbows.*ankles/);assert.doesNotMatch(result.answer.text,/wrists|knees/);
 assert.equal(result.references[0].quote,text);
});
