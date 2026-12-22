'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {prepareSpans,checkSpanReview,windows}=require('../hybrid-spans');
const {groqJson}=require('../groq-client');
function source(){
 const doc={kind:'quran',id:'quran:4:86',en:'When you are greeted with a greeting, greet in return with what is better than it, or (at least) return it equally.'};
 const evidence=[{id:doc.id,kind:doc.kind,text:doc.en}],index={byId:new Map([[doc.id,doc]])};
 return {doc,evidence,index,wire:prepareSpans(evidence,index)};
}
test('model selects immutable span; citation is exact database text even without a model quote',()=>{
 const {doc,evidence,index,wire}=source();
 const raw={status:'answered',language:'roman',uncertainty:'none',statements:[{kind:'answer',text:'Behtar salam do ya barabar ka wapas karo.',support:[{source_id:doc.id,span:1}]}]};
 const checked=checkSpanReview(raw,evidence,wire,index,'roman');
 assert.equal(checked.citations[0].quote,doc.en);
 assert.equal(checked.statements[0].source_ids[0],doc.id);
 raw.statements[0].support[0].span=3;assert.equal(checkSpanReview(raw,evidence,wire,index,'roman'),null);
 raw.statements[0].support[0]={source_id:'quran:1:1',span:1};assert.equal(checkSpanReview(raw,evidence,wire,index,'roman'),null);
});
test('never bridge omitted source text or allow invalid generated excerpts',()=>{
 const {doc,index}=source();
 assert.equal(prepareSpans([{id:doc.id,text:'Invented words not in library'}],index).length,0);
 const s='one two three '.repeat(180);
 const parts=windows(s);assert.ok(parts.length>1&&parts.every(p=>p.length<=750&&s.includes(p)));
 const text='First fragment [later text omitted] second fragment';
 assert.deepEqual(windows(text),['First fragment','second fragment']);
});
test('plain JSON provider mode keeps local schema validation',async()=>{
 const schema={type:'object',additionalProperties:false,required:['text'],properties:{text:{type:'string'}}};
 const options={key:'fake',safeSchema:true,plainJson:true,instructions:'JSON only',input:{},schema,log:()=>{}};
 const fetcher=content=>async(_,req)=>{
 const wire=JSON.parse(req.body);assert.equal(wire.response_format,undefined);assert.ok(wire.messages[0].content.includes('Schema:'));
 return {ok:true,status:200,json:async()=>({choices:[{finish_reason:'stop',message:{content}}]})};
 };
 assert.deepEqual(await groqJson({...options,fetcher:fetcher('{"text":"ok"}')}),{text:'ok'});
 await assert.rejects(()=>groqJson({...options,fetcher:fetcher('{"wrong":"x"}')}),e=>e.failureKind==='parse');
});
