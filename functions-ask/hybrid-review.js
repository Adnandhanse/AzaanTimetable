'use strict';
const {schema:baseSchema}=require('./grounding-review');
const {scriptMatches}=require('./assistant-contract');
// Every final claim must name a precise supporting extract. Exact quotes are
// validated against both the transmitted passage and the app-owned source.
const statement=baseSchema.properties.statements.items;
const reviewSchema={...baseSchema,properties:{...baseSchema.properties,statements:{type:'array',items:{
 ...statement,required:[...statement.required,'support'],properties:{...statement.properties,support:{type:'array',items:{type:'object',additionalProperties:false,required:['source_id','quote'],properties:{source_id:{type:'string'},quote:{type:'string'}}}}}
}}}};
const romanWords=/\b(?:hai|hain|tha|thi|ko|ki|ke|ka|se|mein|liye|jaye|kare|karna|karte|karti|karo|karen|kariye|kahen|kahein|kehna|kaho|padhein|parhein|padhna|waqt|shuru|agar|bhool|jayein|hota|hoti|aur|nahi|nahin|chahiye|saal|umar|apna|apne|apni|hamare|humare|unka|unke|unhein|unhe|farmaya)\b/gi;
// Roman/English replies may include a redundant Arabic-script rendering of
// a preceding transliteration. Remove this parenthetical ONLY if the
// Arabic text itself is a literal extract in one of the cited app records,
// or it is a redundant rendering immediately after a quoted Latin utterance.
// Do not strip normal Urdu/Hindi sentences or invent a transliteration.
function sanitizeReplyScript(text,lang,docs=[]){
 if(!['roman','en'].includes(lang))return text;
 const arabicOnly=/^[\u0600-\u06ff\s]+$/u;
 const fold=v=>String(v||'').normalize('NFKC').replace(/[\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g,'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/ٱ/g,'ا').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 return text.replace(/\s*\(([^()]{3,240})\)/gu,(full,inside,at)=>{
  const before=text.slice(0,at).trimEnd();if(!arabicOnly.test(inside)||!/[a-z]["'”’]?$/i.test(before))return full;
  const q=fold(inside);if(q.length<4)return full;
  const literal=docs.some(d=>[d?.ar,d?.ur].some(v=>typeof v==='string'&&(' '+fold(v)+' ').includes(' '+q+' ')));
  const repeatedUtterance=/(?:["“][a-z][a-z\s'’‘āīūḥṭṣḍẓʿ-]{2,150}["”]|['‘][a-z][a-z\s’āīūḥṭṣḍẓʿ-]{2,150}['’])$/iu.test(before);
  return literal||repeatedUtterance?'':full;
 });
}
function languageOK(text,lang){
 return scriptMatches(text,lang)&&(lang!=='roman'||(String(text).match(romanWords)||[]).length>=1);
}
function normalizeText(s){return String(s||'').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g,' ').trim();}
function originalMatch(value,needle){
 // Keep an offset map while folding typography and whitespace, so the
 // quote returned to the app remains a literal contiguous database substring.
 let folded='',starts=[],ends=[];
 for(let i=0;i<value.length;i++){
  let c=value[i].replace(/[‘’]/g,"'").replace(/[“”]/g,'"');
  if(/\s/.test(c)){
   if(!folded||folded.endsWith(' ')){if(folded.endsWith(' '))ends[ends.length-1]=i+1;continue;}
   c=' ';
  }
  folded+=c;starts.push(i);ends.push(i+1);
 }
 const at=folded.indexOf(needle);return at<0?null:value.slice(starts[at],ends[at+needle.length-1]);
}
function literalQuote(doc,shown,quote){
 if(typeof quote!=='string'||quote.length<4||quote.length>800||/\[(?:earlier|later) text omitted\]/.test(quote))return null;
 const q=normalizeText(quote),texts=[doc.en,doc.ur,doc.roman,doc.ar].filter(x=>typeof x==='string');
 if(!q||!normalizeText(shown).includes(q))return null;
 if(q.length<16&&!(doc.kind==='quran'&&texts.some(t=>normalizeText(t)===q)))return null;
 for(const t of texts){const hit=originalMatch(t,q);if(hit&&hit.length<=1000&&normalizeText(shown).includes(normalizeText(hit)))return hit;}
 return null;
}
function inlineReferences(text,docs,language){
 const match=(s,a,b)=>docs.some(d=>d.surah===+a&&(d.kind==='quran'?d.number===+b:d.kind==='tafsir'&&d.ayahs?.includes(+b)));
 return String(text).replace(/\b(?:(Qur['’]?an|Quran|verse|ayah|ayat|surah)\s+)?(\d{1,3}):(\d{1,3})\b/gi,(m,p,a,b)=>{
  if(!match(m,a,b))return m;
  return p||({en:'the cited verse',roman:'is ayat',hi:'इस आयत',ur:'اس آیت'}[language]||'the verse');
 });
}
function checkReview(raw,evidence,index,language,trace){
 if(!raw||raw.language!==language||!Array.isArray(raw.statements)||raw.statements.length>4)return null;
 const shown=new Map(evidence.map(e=>[e.id,e.text])),citations=new Map(),statements=[];
 for(const st of raw.statements){
  if(!st||typeof st.text!=='string'||!Array.isArray(st.source_ids)||!Array.isArray(st.support)||!st.source_ids.length||st.source_ids.length>5)return null;
  const ids=[...new Set(st.source_ids)];
  const docs=ids.map(id=>index.byId.get(id));
  if(docs.some(d=>!d||!shown.has(d.id)))return null;
  for(const id of ids){
   const part=st.support.find(p=>p?.source_id===id);
   const q=part&&literalQuote(index.byId.get(id),shown.get(id),part.quote);
   if(!q){trace?.record('review_support_rejected',{sourceId:id});return null;}
   citations.set(id,{source_id:id,quote:q});
  }
  if(st.support.some(p=>!ids.includes(p.source_id)))return null;
  const text=inlineReferences(sanitizeReplyScript(st.text,language,docs),docs,language);
  if(!languageOK(text,language)){trace?.record('review_language_rejected',{language});return null;}
  statements.push({text,kind:st.kind,source_ids:ids});
 }
 if(citations.size>5)return null;
 return {...raw,statements,citations:[...citations.values()]};
}
module.exports={reviewSchema,checkReview,languageOK,inlineReferences,literalQuote,sanitizeReplyScript};
