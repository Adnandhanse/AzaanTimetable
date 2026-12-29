'use strict';
// Extract whole, directly spoken wording from an existing English hadith
// span. This is deliberately narrow: no guessed terms, hardcoded answers,
// source IDs, or inference from the model's suggested answer.
const {wordingIntent,quotedPhrases,conditionTerms}=require('./hybrid-wording');
const {normalize}=require('./core');
const {prepareSpans}=require('./hybrid-spans');
const {canonicalPhrase}=require('./hybrid-lexicon');
const {romanQuestion}=require('./question-language');
const canon=s=>normalize(canonicalPhrase(romanQuestion(String(s).replace(/\b(?:get(?:ting|s)? up|stood up|stand(?:s|ing)? (?:up|upright)|lift(?:ing|ed|s)? (?:his|her|the) head)\b/gi,'rise')))).replace(/\b(?:rises?|rising|raised|raises?|rose)\b/g,'rise').replace(/\b(?:bowing|bows|bowed)\b/g,'bow');
const contextStop=new Set('a an the se ke ki ka ko par pe mein me hai tha aur jab ke waqt baad pehle mutabiq hadees hadis hadeeth hadith according to of in on for at by from with and or one they he she we you i his her their it when after before upon during if prayer salah namaz quran prophet messenger allah should would does do did is was were be being what which says said say recite recited reciting utter uttered head himself herself themselves regarding position muslim upright'.split(' '));
function eventTerms(text){return [...new Set(canon(text).split(' ').filter(w=>w.length>=2&&!contextStop.has(w)))].slice(0,8);}
function requestedCondition(question,understood){
 // Extract the user's own timing clause first. Planner wording is a fallback,
 // not an authority for changing the requested event.
 const q=String(question).trim();
 const r=q.match(/(?:^|\b(?:mutabiq|according to hadith)\s+)([^?!.]{3,95}?)\s+(?:par|pe|ke baad|se pehle|ke waqt)\s+(?:kya|kaun(?:si|sa)?)\b/i);
 const e=q.match(/\b(?:when|after|before|upon|during|if)\s+([^?!.;]{3,120})/i);
 const p=String(understood||'').match(/\b(?:when|after|before|upon|during|if)\s+([^?!.;]{3,120})/i);
 let terms=eventTerms(r?.[1]||e?.[1]||p?.[1]||'');
 if(terms.length<2&&!r&&!e)terms=conditionTerms(understood);
 // Never replace a recognizable original event with a model-invented one.
 const timing=/\b(?:before|se pehle)\b/i.test(q)?'before':/\b(?:after|ke baad)\b/i.test(q)?'after':null;
 return {terms,timing};
}
const compact=s=>normalize(String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'')).replace(/\bwa\b/g,'').replace(/\s+/g,'');
const contextMatch=(text,terms)=>{const t=new Set(canon(text).split(' '));return terms.length>=2&&terms.every(w=>t.has(w));};
const speechStart=/\b(?:said|says?|recited?|uttered|used to say|pronounced)\s*[:,]?\s*(["“'‘])/giu;
function directUtterances(text,terms,timing=null){
 const result=[];if(terms.length<2)return result;
 for(const m of String(text).matchAll(speechStart)){
  const start=m.index+m[0].length,before=text.slice(Math.max(0,m.index-180),m.index);
  // Require the requested situation in the same local context as the
  // explicit speech, not merely somewhere in a long narration.
  const recent=before.split(/(?=\b(?:whenever|when|every time|each time|after|before|upon|while|on [a-z]+ing)\b)/i).at(-1);
  if(!contextMatch(recent,terms))continue;
  if(timing&&!new RegExp('\\b'+timing+'\\b','i').test(recent))continue;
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
  if(wording.length<20||wording.length>240||!/[a-z]/i.test(wording)||/\b(?:when|while|if|then say|you should|the imam|he said|she said|narrated|reported|did the same|they said)\b/i.test(wording)||/["“”\n]/.test(wording))continue;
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
 !/["“”]|\b(?:imam|imaam|muqtadi|muqtadee|follower|congregant|congregation|jamaat|jamat|behind|alone|akele|akela|individually|sirf|only|instead|not|nahi|nahin|meaning|matlab|translation|after (?:he|she|the imam) (?:says|said))\b/iu.test(question);
}
function completeSpokenWording({question,understood,language,raw,wire,exact=false}){
 if(exact||!generalWordingQuestion(question,understood,language)||raw?.status!=='answered'||raw.uncertainty!=='none'||raw.statements?.length!==1)return null;
 const st=raw.statements[0];if(st.kind!=='answer')return null;
 const parts=quotedPhrases(st.text);if(parts.length!==1)return null;
 const partial=compact(parts[0]);if(partial.length<10)return null;
 const {terms,timing}=requestedCondition(question,understood);if(terms.length<2)return null;
 const hits=[];
 for(const e of wire){
  if(!sourceAllowed(e))continue;
  for(const span of e.spans||[]){
   for(const wording of directUtterances(span.text,terms,timing)){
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
// Recover the complete wording from the local corpus if a reviewer saw
// only a partial report. The added evidence is server-selected, and must
// pass exactly the same literal-span and answer validation as reviewed
// evidence. No additional model call, no special question or source ID.
function recoverSpokenWording({index,passages,wire,deadline,now=Date.now,...args}){
 const initial=completeSpokenWording({...args,wire});
 if(initial)return {...initial,passages,wire,recovered:false};
 if(args.exact||!generalWordingQuestion(args.question,args.understood,args.language)||args.raw?.status!=='answered'||args.raw.uncertainty!=='none'||args.raw.statements?.length!==1||args.raw.statements[0].kind!=='answer')return null;
 const parts=quotedPhrases(args.raw.statements[0].text);
 if(parts.length!==1||compact(parts[0]).length<10)return null;
 const {terms,timing}=requestedCondition(args.question,args.understood);
 if(terms.length<2)return null;
 // The longest distinctive word cheaply narrows the corpus. The actual
 // extension still requires the whole partial utterance in sequence and
 // a direct quotation in the same requested condition.
 const anchor=normalize(parts[0]).split(' ').filter(w=>w.length>=4&&/^[a-z]+$/i.test(w)).sort((a,b)=>b.length-a.length)[0];
 if(!anchor)return null;
 const end=Math.min(deadline??Infinity,now()+900);
 const candidates=[];
 for(const doc of index.byKind?.get('hadith')||[]){
  if(now()>=end)break;
  if(!doc.en||!sourceAllowed(doc)||!doc.en.toLowerCase().includes(anchor))continue;
  // Do not upgrade a report with an unverified grade to authoritative.
  // Require an explicitly sound/good grade or a canonical Sahih collection.
  const sound=(doc.grades||[]).some(g=>/\b(?:sahih|hasan)\b/i.test(g))||/\bsahih (?:al[ -]?)?(?:bukhari|muslim)\b/i.test(doc.title||'');
  if(!sound)continue;
  const partial=compact(parts[0]);
  if(!directUtterances(doc.en,terms,timing).some(w=>compact(w).indexOf(partial)>=12))continue;
  const {id,kind,title,number,grades,edition,contentType}=doc;
  const passage={id,kind,title,number,grades:grades||[],edition,contentType,text:doc.en};
  const localWire=prepareSpans([passage],index);
  const completion=completeSpokenWording({...args,wire:localWire});
  if(completion)candidates.push({completion,passage,localWire});
 }
 if(!candidates.length)return null;
 candidates.sort((a,b)=>a.completion.wording.length-b.completion.wording.length||a.passage.id.localeCompare(b.passage.id));
 const {completion,passage,localWire}=candidates[0];
 return {...completion,passages:[...passages.filter(e=>e.id!==passage.id),passage],wire:[...wire.filter(e=>e.id!==passage.id),...localWire],recovered:true};
}
module.exports={directUtterances,completeSpokenWording,recoverSpokenWording,requestedCondition,generalWordingQuestion,sourceAllowed};
