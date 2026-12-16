'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {retrieveEvidence}=require('../assistant-retrieval');
const {answerConversation}=require('../conversational');
const {createAssistantHandler}=require('../assistant-handler');
const mk=(id,en)=>({id,kind:'story',title:'Fixture',storyId:'muhammad',chapter:'Fixture',en,normalized:' '+en.toLowerCase()+' ',grades:[]});
const docs=[mk('story:father','Muhammad father family biography'),mk('story:mother','Muhammad mother family biography')];
test('compound family question retrieves independent evidence for both facets',()=>{
 const r=retrieveEvidence('Muhammad father aur mother ka naam',[],docs);
 assert.ok(r.evidence.some(e=>e.id==='story:father'));assert.ok(r.evidence.some(e=>e.id==='story:mother'));
});
test('provider quota is not disguised as missing evidence',async()=>{
 await assert.rejects(answerConversation({question:'Muhammad father',language:'en',docs,call:async()=>{throw Object.assign(Error('quota'),{status:429,failureKind:'quota'});}}),e=>e.status===429);
});
test('partial generated responses are not cached',async()=>{
 let writes=0;
 const handler=createAssistantHandler({quickData:{facts:[]},stats:{},documents:async()=>docs,reserve:async()=>{},key:()=>'',cache:{get:async()=>null,put:async()=>writes++},ram:{get:()=>null,put:()=>writes++},call:async()=>({status:'answered',language:'en',statements:[{text:'Partial fixture answer.',kind:'answer',source_ids:['story:father']}],citations:[{source_id:'story:father',quote:'Muhammad father family biography'}],uncertainty:'insufficient_evidence'})});
 const result=await handler({uid:'fixture',data:{question:'Muhammad father',replyLanguage:'en'}});assert.equal(result.status,'answered');assert.ok(result.notices.length);assert.equal(writes,0);
});
