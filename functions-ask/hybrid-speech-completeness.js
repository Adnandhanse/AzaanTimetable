'use strict';
// Extract whole, directly spoken wording from an existing English hadith
// span. This is deliberately narrow: no guessed terms, hardcoded answers,
// source IDs, or inference from the model's suggested answer.
const {wordingIntent,quotedPhrases,conditionTerms}=require('./hybrid-wording');
const {normalize}=require('./core');
const {canonicalPhrase}=require('./hybrid-lexicon');
const {romanQuestion}=require('./question-language');
const canon=s=>normalize(canonicalPhrase(romanQuestion(s))).replace(/\b(?:rises?|rising|raised|raises?)\b/g,'rise').replace(/\b(?:bowing|bows|bowed)\b/g,'bow');
const compact=s=>normalize(String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'')).replace(/\bwa\b/g,'').replace(/\s+/g,'');
const contextMatch=(text,terms)=>{const t=new Set(canon(text).split(' '));return terms.length>=2&&terms.every(w=>t.has(w));};
const speechStart=/\b(?:said|says?|recited?|uttered|used to say|pronounced)\s*[:,]?\s*(["“'‘])/giu;
function directUtterances(text,terms){
 const result=[];if(terms.length<2)return result;
 for(const m of String(text).matchAll(speechStart)){
  const start=m.index+m[0].length,before=text.slice(Math.max(0,m.index-180),m.index);
  // Require the requested situation in the same local context as the
  // explicit speech, not merely somewhere in a long narration.
  const recent=before.split(/(?=\b(?:whenever|when|every time|each time|after|before|upon|while|on [a-z]+ing)\b)/i).at(-1);
  if(!contextMatch(recent,terms))continue;
  const rest=text.slice(start,start+450);let end=-1;
  // Parentheses in English editions often begin a translation. Preserve
  // literal original-language transliteration before that explanation.
  const paren=rest.indexOf(' (');
  if(paren>=15&&paren<260)end=paren;
  const close=m[1]==='“'?'”':m[1]==='‘'?'’':m[1];
  if(m[1]==='"'||m[1]==='“'){
   const i=rest.indexOf(close);if(i>=0&&(end<0||i<end))end=i;
  }else{
   // A transliteration's apostrophe (including Sami’ Allahu) is not a quote
   // terminator. A punctuation-delimited close or translation is required.
   const closing=rest.search(m[1]==='‘'?/’(?=[.,;!?"”]|\s*(?:$|\)|\n))/u:/'(?=[.,;!?"”]|\s*(?:$|\)|\n))/u);
   if(closing>=0&&(end<0||closing<end))end=closing;
  }
  if(end<0)continue;
  const wording=rest.slice(0,end).trim().replace(/[\s,;]+$/u,'');
  if(wording.length<20||wording.length>240||!/[a-z]/i.test(wording)||/\b(?:when|while|he said|she said|narrated|reported|did the same|they said)\b/i.test(wording)||/["“”\n]/.test(wording))continue;
  const words=normalize(wording).split(' ');if(words.length<5||words.length>42)continue;
  if(!result.includes(wording))result.push(wording);
 }
 return result;
}
function sourceAllowed(e){
 return e.kind==='hadith'&&!(e.grades||[]).some(g=>/\b(?:weak|da['’]?if|dha['’]?if|daeef|zaeef|fabricated|mawdu)\b|ضعیف|موضوع/iu.test(String(g)));
}
function generalWordingQuestion(question,understood,language){
 // Keep roles, explicit quotations, negation and follow-up answers with
 // the model. A source-only extension is safe only for a general situation.
 return ['roman','en'].includes(language)&&wordingIntent(question,understood)&&
 !/["“”]|\b(?:imam|muqtadi|follower|congregant|alone|individually|sirf|only|instead|not|nahi|nahin|meaning|matlab|translation|after (?:he|she|the imam) (?:says|said))\b/iu.test(question+' '+understood);
}
function completeSpokenWording({question,understood,language,raw,wire,exact=false}){
 if(exact||!generalWordingQuestion(question,understood,language)||raw?.status!=='answered'||raw.uncertainty!=='none'||raw.statements?.length!==1)return null;
 const st=raw.statements[0];if(st.kind!=='answer')return null;
 const parts=quotedPhrases(st.text);if(parts.length!==1)return null;
 const partial=compact(parts[0]);if(partial.length<10)return null;
 const terms=conditionTerms(understood);if(terms.length<2)return null;
 const hits=[];
 for(const e of wire){
  if(!sourceAllowed(e))continue;
  for(const span of e.spans||[]){
   for(const wording of directUtterances(span.text,terms)){
    const full=compact(wording),at=full.indexOf(partial);
    // The model uttered only a later portion. Do not expand a complete
    // answer simply because another narration has a longer optional ending.
    if(at<12||full.length<=partial.length+12)continue;
    const prefix=full.slice(0,at);
    if(compact(st.text).includes(prefix))continue;
    const leading=compact(wording.split(/\s+/).slice(0,3).join(' '));
    if(leading.length>=10&&compact(st.text).includes(leading))continue;
    // Require at least three actual preceding words within the original
    // source text, rather than an optional adjacent connective.
    let prefixWords=0;
    const tokens=wording.split(/\s+/);
    while(prefixWords<tokens.length&&compact(tokens.slice(0,prefixWords+1).join(' ')).length<=at)prefixWords++;
    if(prefixWords<3)continue;
    hits.push({e,span,wording});
   }
  }
 }
 if(!hits.length)return null;
 hits.sort((a,b)=>a.wording.length-b.wording.length);
 const {e,span,wording}=hits[0];
 // Return the exact direct quotation with its source ID, then the existing
 // immutable-span validator independently checks it before it reaches users.
 const heading=language==='roman'?'Is mauqe par hadith mein yeh alfaaz aaye hain: ':'The hadith records these words for this occasion: ';
 return {raw:{...raw,statements:[{...st,text:heading+'“'+wording+'”',support:[{source_id:e.id,span:span.span}]}]},sourceId:e.id,wording};
}
module.exports={directUtterances,completeSpokenWording,generalWordingQuestion,sourceAllowed};
