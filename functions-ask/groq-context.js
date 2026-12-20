'use strict';
const {excerpt}=require('./core');
// Conservative *estimate*, not a provider tokenizer. Actual limits are enforced
// by Groq. Keep the already-ranked evidence diverse, preserve exact text
// anchors and trim the context *before* it is sent or checked for citations.
function estimatedTokens(value){
 let ascii=0,other=0;
 for(const char of JSON.stringify(value)){
  if(char.codePointAt(0)<128)ascii++;else other++;
 }
 return Math.ceil(ascii/3+other*1.5);
}
function compactGroqEvidence(evidence,terms=[]){
 const reduced=evidence.slice(0,8).map(d=>({id:d.id,kind:d.kind,title:d.title,
  contentType:d.contentType,grades:d.grades||[],text:d.reviewedAnchor?d.text:excerpt(d.text,terms,1100)}));
 // First reduce long windows for all sources; do not drop a facet just because
 // it ranked later. Then drop only the lowest-priority sources if necessary.
 let window=1100;
 while(estimatedTokens(reduced)>2000&&window>350){
  window-=150;
  for(let i=0;i<reduced.length;i++)if(!evidence[i].reviewedAnchor)reduced[i].text=excerpt(evidence[i].text,terms,window);
 }
 while(reduced.length>1&&estimatedTokens(reduced)>2000&&!evidence[reduced.length-1].reviewedAnchor)reduced.pop();
 return reduced;
}
function compactGroqHistory(history){
 return history.slice(-4).map(m=>({role:m.role,content:Array.from(m.content).slice(0,350).join('')}));
}
module.exports={compactGroqEvidence,compactGroqHistory,estimatedTokens};
