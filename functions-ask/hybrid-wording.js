'use strict';
// Generic safeguards for requests for spoken wording. Planner phrases are
// untrusted retrieval hypotheses, never an answer, and no source IDs occur here.
const {normalize}=require('./core');
const {romanQuestion}=require('./question-language');
const {canonicalPhrase}=require('./hybrid-lexicon');
function wordingIntent(question,understood=''){
 const q=String(question),p=String(understood);
 return /\b(?:kya|kaun(?:si|sa)?)\s+(?:[a-z]+\s+){0,2}(?:padh\w*|parh\w*|keh\w*|kah\w*|bol\w*|dua)\b|(?:क्या|कौन सी)\s*(?:\S+\s+){0,2}(?:पढ़|पढ|कह|बोल|दुआ)|(?:کیا|کون سی)\s*(?:\S+\s+){0,2}(?:پڑھ|کہ|بول|دعا)/iu.test(q)||
  /\bwhat\b[^?.]{0,100}\b(?:recit\w*|utter\w*|say|said|spoken words|supplication|wording)\b|\b(?:which|what)\s+(?:dua|supplication|prayer|words)\b/iu.test(q+' '+p);
}
function quotedPhrases(text){
 const result=[];
 // A single quote inside a transliterated word (Sami'Allahu, for example)
 // is not a closing delimiter. The source has no need for special IDs.
 const rx=/(?<![\p{L}\p{N}])["“]([^"”\n]{3,140})["”]|(?<![\p{L}\p{N}])['‘]((?:[\p{L}\p{M}\p{N}\s,.;:\-]|['’`](?=[\p{L}])){3,140})['’](?![\p{L}\p{N}])/gu;
 for(const m of String(text).matchAll(rx)){
  const phrase=(m[1]||m[2]).trim();
  if(normalize(phrase).split(' ').length>=2&&normalize(phrase).split(' ').length<=14&&!result.includes(phrase))result.push(phrase);
 }
 return result.slice(0,3);
}
function plannedWording(plan=[],hints=[]){
 return [...new Set([...plan.flatMap(f=>f.queries||[]),...hints.map(h=>h.query||'')].flatMap(quotedPhrases))].slice(0,4);
}
const stop=new Set('a an the of to in on for at by from with and or one they he she we you i his her their it when after before upon during if prayer salah namaz quran hadith prophet messenger allah should would does do did is was were be being what which according says said say recite recited reciting utter uttered head himself herself themselves regarding'.split(' '));
const canon=s=>normalize(canonicalPhrase(romanQuestion(s))).replace(/\b(?:rises?|rising|raised|raises?|rising)\b/g,'rise').replace(/\b(?:bowing|bows|bowed)\b/g,'bow');
function conditionTerms(understood){
 const q=String(understood||'');
 // The planner's faithful reformulation provides the language-independent
 // condition, not its suggested answer. Require actual content terms.
 const m=q.match(/\b(?:when|after|before|upon|during|if)\s+([^?!.;]{3,120})/i);
 if(!m)return [];
 return [...new Set(canon(m[1]).split(' ').filter(w=>w.length>=2&&!stop.has(w)))].slice(0,8);
}
function termCount(text,terms){
 const s=new Set(canon(text).split(' '));return terms.filter(w=>s.has(w)).length;
}
const fold=s=>normalize(String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,''));
function phrasePresent(text,phrase){
 const body=fold(text),needle=fold(phrase);
 if(!needle)return false;
 if((' '+body+' ').includes(' '+needle+' '))return true;
 // Preserve words in order while permitting apostrophe/hyphen boundaries
 // and merged vs split transliterations in existing translations.
 return needle.replace(/ /g,'').length>=10&&body.replace(/ /g,'').includes(needle.replace(/ /g,''));
}
function sourceWordingScore(text,phrases,terms){
 if(!terms.length||!phrases.length)return 0;
 const body=fold(text);
 let hits=0,context=0;
 for(const phrase of phrases){
  if(!phrasePresent(text,phrase))continue;
  const q=fold(phrase),at=(' '+body+' ').indexOf(' '+q+' ');
  let near=0;
  if(at>=0)near=termCount(body.slice(Math.max(0,at-220),at+q.length+120),terms);
  else{
   // For joined/split transliteration, use overlapping short windows.
   // Never award co-occurrence from a distant unrelated episode.
   for(let start=0;start<body.length;start+=160){
    const window=body.slice(start,start+360);
    if(phrasePresent(window,phrase))near=Math.max(near,termCount(window,terms));
   }
  }
  if(near>=Math.min(2,terms.length)){hits++;context=Math.max(context,near);}
 }
 if(!hits||!context)return 0;
 return hits*3+context*2+(context===terms.length?2:0);
}
const repeat=/\b(?:did (?:the same|like it|likewise|similarly)|did it again|again did(?: it| like it| the same)|acted (?:likewise|similarly)|repeated (?:it|the action)|same manner)\b/i;
const speech=/\b(?:said|says?|recited?|reciting|uttered|pronounced|words|supplicated|invoked)\b/i;
function uncertainRepeatedAction(text,terms){
 if(!terms.length||!repeat.test(text))return false;
 // Separate consecutive situations so "said X before bowing ... did
 // likewise after rising" cannot license X for the second situation.
 const clauses=String(text).split(/(?=\b(?:whenever|when|after|before|upon|during|on rising|on bowing|on entering|on leaving)\b)/i);
 const condition=clauses.filter(c=>termCount(c,terms)>=Math.min(2,terms.length));
 return condition.some(c=>repeat.test(c)&&!speech.test(c))&&!condition.some(c=>speech.test(c)&&!repeat.test(c));
}
function ambiguousWordingSupport({question,understood,plan,hints,raw,wire}){
 if(!wordingIntent(question,understood))return null;
 const phrases=plannedWording(plan,hints),terms=conditionTerms(understood);
 if(!phrases.length||!terms.length)return null;
 const alternatives=wire.filter(e=>e.spans.some(s=>sourceWordingScore(s.text,phrases,terms)>0&&!uncertainRepeatedAction(s.text,terms)));
 if(!alternatives.length)return null;
 const byId=new Map(wire.map(e=>[e.id,e]));
 for(const st of raw?.statements||[]){
  const supports=(st.support||[]).map(r=>byId.get(r.source_id)?.spans.find(s=>s.span===r.span)?.text).filter(Boolean);
  if(supports.length&&supports.every(s=>uncertainRepeatedAction(s,terms))){
   return {reason:'ambiguous-repeated-action-not-direct-speech',alternativeIds:alternatives.slice(0,4).map(e=>e.id)};
  }
 }
 return null;
}
module.exports={wordingIntent,quotedPhrases,plannedWording,conditionTerms,sourceWordingScore,ambiguousWordingSupport,uncertainRepeatedAction,phrasePresent};
