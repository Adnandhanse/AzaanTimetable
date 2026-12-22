'use strict';
const {excerpt}=require('./core');
const {estimatedTokens}=require('./groq-context');
// Keep each retrieved facet represented with a context budget. Prefer complete
// short Quran/dua passages over arbitrary fixed character clipping.
function packEvidence(evidence,terms=[],maxTokens=2900){
 const reduced=evidence.slice(0,15).map(d=>({id:d.id,kind:d.kind,title:d.title,chapter:d.chapter,
  surah:d.surah,number:d.number,ayahs:d.ayahs,edition:d.edition,contentType:d.contentType,grades:d.grades||[],text:d.text}));
 // Long windows are already centered at actual search terms. Shrink in place
 // without repeatedly moving the anchor of earlier excerpts.
 let window=1100;
 while(estimatedTokens(reduced)>maxTokens&&window>=600){
  for(let i=0;i<reduced.length;i++){
   if(reduced[i].text.length<=window)continue;
   const original=evidence[i].text.replace(/^\[earlier text omitted\]\s*/,'').replace(/\s*\[later text omitted\]$/,'');
   // Preserve the source-specific multilingual match instead of re-centering
   // an Urdu-only passage around unrelated global English terms.
   let clipped=excerpt(original,[...new Set([...(evidence[i].focusTerms||[]),...terms])].slice(0,25),window);
   if(evidence[i].text.startsWith('[earlier text omitted]')&&!clipped.startsWith('[earlier text omitted]'))clipped='[earlier text omitted] '+clipped;
   if(evidence[i].text.endsWith('[later text omitted]')&&!clipped.endsWith('[later text omitted]'))clipped+=' [later text omitted]';
   reduced[i].text=clipped;
  }
  window-=150;
 }
 while(reduced.length>2&&estimatedTokens(reduced)>maxTokens)reduced.pop();
 return reduced;
}
module.exports={packEvidence};
