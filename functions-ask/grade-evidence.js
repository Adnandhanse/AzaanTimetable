'use strict';
const classes=[['sahih',/\b(?:sahih|saheeh|authentic)\b|صحیح|सहीह/iu],['hasan',/\bhasan\b|حسن|हसन/iu],['weak',/\b(?:daif|dhaif|zaif|zaeef|kamzor|weak)\b|ضعیف|ज़ईफ़/iu],['fabricated',/\b(?:fabricated|mawdu|mawdoo)\b|موضوع|गढ़ी/iu]];
function gradeClaims(text){
 // Mentioning the book title Sahih Muslim or weak faith is not grading a Hadith.
 if(!/\b(?:hadith|hadees|hadis|narration|riwayat|riwayah|graded|classified)\b|حدیث|روایت|हदीस|रिवायत/iu.test(text))return [];
 const cleaned=text.replace(/\bsahih\s+(?:al[- ]?)?(?:bukhari|muslim)\b/giu,'')
  // Negative authenticity wording is not a positive Sahih claim. Require
  // actual evidence of weakness rather than allowing ungrounded negation.
  .replace(/\b(?:not (?:sahih|saheeh|authentic)|(?:sahih|saheeh|authentic) (?:nahi|nahin|ni))\b/giu,'weak');
 return classes.filter(([,re])=>re.test(cleaned)).map(([name])=>name);
}
function supportsGrades(text,docs){
 const claimed=gradeClaims(text);if(!claimed.length)return true;
 const available=new Set();
 for(const d of docs){
  if(d?.kind==='tafsir'&&typeof d.citedQuote==='string'){
   // Commentary can report a grading of a narration. Only accept explicitly
   // attributed weak/fabricated qualifications in the exact cited passage,
   // never infer a Sahih grade from a collection title or another report.
   if(/\b(?:tafsir|tafseer|commentary|ibn kathir)\b|تفسیر|तफ़सीर|तफसीर/iu.test(text)){
    const q=d.citedQuote;
    if(/ضعیف|\b(?:weak|daif|daeef)\b/iu.test(q))available.add('weak');
    if(/موضوع|\b(?:fabricated|mawdu|mawdoo)\b/iu.test(q))available.add('fabricated');
   }
   continue;
  }
  if(d?.kind!=='hadith')continue;
  if(['bukhari','muslim'].includes(d.book))available.add('sahih');
  for(const grade of d.grades||[])for(const [name,re] of classes)if(re.test(grade))available.add(name);
 }
 return claimed.every(g=>available.has(g));
}
module.exports={gradeClaims,supportsGrades};
