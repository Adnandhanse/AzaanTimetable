'use strict';
// Source provenance and explicit grading are database metadata, not a new
// religious answer. Apply them after exact-span validation and before caching.
// No question matching, generated facts, new citations, or extra provider calls.
const attribution=/\b(?:tafsir|tafseer|commentary|ibn kathir|ibn kath[eé]er)\b|تفسیر|ابن کثیر|तफ़सीर|तफसीर|इब्न कसीर|इब्न कथीर/iu;
const grading=[
 ['fabricated',/\b(?:fabricated|mawdu|mawdoo)\b|موضوع|मनगढ़ंत|गढ़ी हुई/iu],
 ['veryWeak',/\b(?:very weak|severely weak|extremely weak|(?:dha?eef|daif|zaeef|zaif) jiddan)\b|ضعیف\s*جد[اًّا]*|انتہائی\s*ضعیف|बहुत\s*कमज़ोर/iu],
 ['weak',/\b(?:weak|dha?eef|daif|zaeef|zaif)\b|ضعیف|ज़ईफ़|ज़ईफ/iu]
];
// A standalone "weak" could describe a person, faith or ability. Recognize
// only an explicit citation/grade annotation or an explicit report grading.
function commentaryGrade(quote){
 const text=String(quote||'');
 const annotations=[...text.matchAll(/\[([^\]\n]{1,180})\]|\(([^()\n]{1,100})\)/gu)].map(m=>m[1]||m[2])
  .filter(s=>/[:：]|^\s*(?:very weak|weak|fabricated|daif|dhaeef|zaif|zaeef|ضعیف|موضوع)\b|^\s*(?:ضعیف|موضوع)/iu.test(s));
 const explicit=text.match(/(?:this (?:hadith|narration|report) (?:is|was|has been graded)|(?:hadith|narration|report) (?:is|was) (?:graded|classified) as)\s+(?:very weak|severely weak|weak|fabricated)\b/giu)||[];
 const s=[...annotations,...explicit].join(' ');
 return grading.find(([,re])=>re.test(s))?.[0]||null;
}
const copy={
 roman:{prefix:'Tafseer Ibn Kathir ke hawale se: ', weak:'Diye gaye Tafseer ke hawale mein ek kamzor riwayat bhi hai; is riwayat ko sahih daleel na samjhein.', veryWeak:'Diye gaye Tafseer ke hawale mein ek bahut kamzor (zaeef) riwayat bhi hai; is riwayat ko sahih daleel na samjhein.', fabricated:'Diye gaye Tafseer ke hawale mein ek riwayat ko mawdoo bataya gaya hai; is riwayat ko sahih daleel na samjhein.'},
 en:{prefix:'In the cited Tafsir Ibn Kathir commentary: ',weak:'A cited commentary passage marks a report as weak; it is not authenticated proof.',veryWeak:'A cited commentary passage marks a report as very weak; it is not authenticated proof.',fabricated:'A cited commentary passage marks a report as fabricated; it is not authenticated proof.'},
 hi:{prefix:'उद्धृत तफ़सीर इब्न कसीर के अनुसार: ',weak:'उद्धृत तफ़सीर में एक रिवायत को कमज़ोर बताया गया है; उसे सहीह प्रमाण न मानें।',veryWeak:'उद्धृत तफ़सीर में एक रिवायत को बहुत कमज़ोर बताया गया है; उसे सहीह प्रमाण न मानें।',fabricated:'उद्धृत तफ़सीर में एक रिवायत को मनगढ़ंत बताया गया है; उसे सहीह प्रमाण न मानें।'},
 ur:{prefix:'مذکورہ تفسیر ابن کثیر کے مطابق: ',weak:'مذکورہ تفسیر میں ایک روایت کو ضعیف کہا گیا ہے؛ اسے صحیح دلیل نہ سمجھیں۔',veryWeak:'مذکورہ تفسیر میں ایک روایت کو بہت ضعیف کہا گیا ہے؛ اسے صحیح دلیل نہ سمجھیں۔',fabricated:'مذکورہ تفسیر میں ایک روایت کو موضوع کہا گیا ہے؛ اسے صحیح دلیل نہ سمجھیں۔'}
};
function qualifySources(result,trace){
 if(result?.status!=='answered'||!copy[result.language])return result;
 const t=copy[result.language],refs=new Map(result.references.map(r=>[r.id,r]));
 let changed=false;
 const statements=result.statements.map(st=>{
  const used=st.sourceIds.map(id=>refs.get(id)).filter(Boolean);
  const tafsir=used.filter(r=>r.kind==='tafsir');if(!tafsir.length)return st;
  let text=st.text;
  if(tafsir.length===used.length&&!attribution.test(text))text=t.prefix+text;
  // Don't imply that a weak report is the same thing as the commentator's
  // own conclusion. Report the grade of the cited passage, not a new verdict.
  const grades=[...new Set(tafsir.map(r=>commentaryGrade(r.quote)).filter(Boolean))];
  for(const g of grades)if(!text.includes(t[g]))text+=' '+t[g];
  if(text===st.text)return st;
  changed=true;
  trace?.record('source_qualification',{sourceIds:tafsir.map(r=>r.id),grades});
  return {...st,text};
 });
 return changed?{...result,statements,answer:{...result.answer,text:statements.map(s=>s.text).join('\n\n')}}:result;
}
module.exports={commentaryGrade,qualifySources};
