'use strict';
// The model selects numbered evidence spans instead of retyping quotations.
// All span text is owned by the server and must be a literal excerpt of the
// original app record and of the exact evidence that was sent to the model.
const {reviewSchema,checkReview,literalQuote}=require('./hybrid-review');
const old=reviewSchema.properties.statements.items;
const spanStatement={...old,required:['text','kind','support'],properties:{text:old.properties.text,kind:old.properties.kind,
 support:{type:'array',items:{type:'object',additionalProperties:false,required:['source_id','span'],properties:{source_id:{type:'string'},span:{type:'integer'}}}}}};
const spanReviewSchema={...reviewSchema,required:[...reviewSchema.required,'repair_queries'],properties:{...reviewSchema.properties,
 statements:{type:'array',items:spanStatement},
 repair_queries:{type:'array',items:{type:'object',additionalProperties:false,required:['kind','query'],properties:{kind:{type:'string',enum:['all','quran','hadith','tafsir','story','dua']},query:{type:'string'}}}}}};
function windows(text){
 const out=[];
 for(const raw of String(text).split(/\[(?:earlier|later) text omitted\]/)){
  const s=raw.trim();if(!s)continue;
  // Short Quran verses and duas stay intact. Long excerpts are overlapping
  // contiguous windows so a claim's qualifier is less likely to be cut off.
  if(s.length<=750){out.push(s);continue;}
  let start=0;
  while(start<s.length){
   let end=Math.min(s.length,start+700);
   if(end<s.length){const space=s.lastIndexOf(' ',end);if(space>start+500)end=space;}
   out.push(s.slice(start,end).trim());if(end===s.length)break;
   let next=s.indexOf(' ',end-180);if(next<0||next>=end)next=end-120;
   start=Math.max(start+1,next+1);
  }
 }
 return out;
}
function prepareSpans(evidence,index){
 return evidence.flatMap(e=>{
  const doc=index.byId.get(e.id);if(!doc)return [];
  const spans=windows(e.text).flatMap(text=>{
   const quote=literalQuote(doc,e.text,text);return quote?[quote]:[];
  }).map((text,i)=>({span:i+1,text}));
  if(!spans.length)return [];
  const {text,...rest}=e;
  return [{...rest,spans}];
 });
}
function checkSpanReview(raw,evidence,wire,index,language,trace){
 if(!raw||raw.language!==language||!Array.isArray(raw.statements)||!raw.statements.length||raw.statements.length>4)return null;
 const lookup=new Map(wire.map(e=>[e.id,e]));
 const statements=[];
 for(const st of raw.statements){
  if(!st||typeof st.text!=='string'||!Array.isArray(st.support)||!st.support.length||st.support.length>5)return null;
  const ids=[],support=[];
  for(const choice of st.support){
   const e=lookup.get(choice?.source_id);
   const span=Number.isSafeInteger(choice?.span)&&e?.spans.find(x=>x.span===choice.span);
   if(!span||ids.includes(e.id)){trace?.record('review_support_rejected',{sourceId:choice?.source_id,reason:'invalid-span-selection'});return null;}
   ids.push(e.id);support.push({source_id:e.id,quote:span.text});
  }
  statements.push({...st,source_ids:ids,support});
 }
 // A citation is shared across statements in the app's protocol. If the
 // same record was cited with different spans, only accept a contiguous
 // quote that includes both (within existing citation bounds).
 const citations=new Map();
 for(const st of statements)for(const part of st.support){
  const prev=citations.get(part.source_id);
  if(!prev||prev===part.quote){citations.set(part.source_id,part.quote);continue;}
  const shown=evidence.find(e=>e.id===part.source_id)?.text||'';
  const a=shown.indexOf(prev),b=shown.indexOf(part.quote);
  if(a<0||b<0)return null;
  const range=shown.slice(Math.min(a,b),Math.max(a+prev.length,b+part.quote.length));
  const joined=literalQuote(index.byId.get(part.source_id),shown,range);
  if(!joined)return null;citations.set(part.source_id,joined);
 }
 for(const st of statements)for(const part of st.support)part.quote=citations.get(part.source_id);
 return checkReview({...raw,statements},evidence,index,language,trace);
}
module.exports={spanReviewSchema,prepareSpans,checkSpanReview,windows};
