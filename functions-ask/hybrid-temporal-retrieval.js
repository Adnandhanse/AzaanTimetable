'use strict';
// Independent answer-shape search for historical timing questions. No dates,
// answers, source identifiers or QA case mappings. Search for the event and
// *all* calendar cues; promote only literal source windows where both occur.
const {rankTerms,phraseMatches,tokenize,explicitKind}=require('./hybrid-retrieval');
const {normalize}=require('./core');
const {romanQuestion}=require('./question-language');
const {windows}=require('./hybrid-spans');
const timing=/\b(?:when|kab|date|which day|what day|which year|what year|what age|at what age|tarikh|tareekh|kis din|kis saal)\b|کب|تاریخ|कब|तारीख/iu;
const dateCue=/\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Muharram|Ramadan|Shawwal|Rajab|Sha['’]?ban|Jumada|Hijri|at the age of\s+\w+|\d{1,4}\s+(?:years? old|AH|CE|Hijri)|\b(?:first|second|third|\d{1,2}(?:st|nd|rd|th))\s+day|in (?:the )?year\s+\d{1,4}|\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December))\b|پیر کے دن|سوموار|منگل|بدھ|جمعرات|جمعہ|ہفتہ|اتوار|ہجری|ربیع الاول|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|हिजरी/iu;
const clean=s=>normalize(String(s).replace(/ﷺ|\(peace be upon him\)|\(pbuh\)|\(saws\)/gi,' '));
const boiler=new Set('the and of a an to on in from at by be been is was were did does when what which day date year time age kab hua tha how old know about allah'.split(' '));
function historicalEvent(question,understood=''){
 if(!timing.test(romanQuestion(question))||!timing.test(understood||question))return [];
 // Timing questions about a rule/condition are not the same as a historical
 // event. Keep those on the ordinary search path; keep explicit negation.
 const s=String(understood||question).trim();
 if(!/^(?:when (?:did|was|were|had|has)|(?:what|which) (?:date|day|year)|at what age)/i.test(s)||/\b(?:should|must|may|can|not|never|unless)\b/i.test(s))return [];
 let event=s.replace(/^(?:when (?:did|was|were|had|has)|(?:what|which) (?:date|day|year)(?: did| was| were)?|at what age(?: did| was| were)?)\s+/i,'').replace(/[?!.]+$/,'').trim();
 if(event.split(/\s+/).length<2||event.length>160)return [];
 // Normalize nominalized event questions and parenthetical transliteration
 // glosses. Dates inferred by the planner must never become evidence filters.
 // Only strip a short alias attached to a recognized event noun; preserve
 // parenthetical qualifiers everywhere else.
 const nounForms={
  death:['die','died','passed away'], demise:['die','died','passed away'],
  birth:['be born','was born'], migration:['migrate','migrated','emigrated'],
  marriage:['marry','married'], conversion:['convert','converted','embraced Islam'],
  ascension:['ascend','ascended'], arrival:['arrive','arrived'], departure:['depart','departed','left']
 };
 const nominal=event.match(/^(.+?)[’']s\s+(death|demise|birth|migration|marriage|conversion|ascension|arrival|departure)(?:\s*\([^()]{1,40}\))?\s*(?:occur|happen|take place|come about)?$/i)
   ||event.match(/^(?:the\s+)?(death|demise|birth|migration|marriage|conversion|ascension|arrival|departure)\s+of\s+(.+?)(?:\s+(?:occur|happen|take place|come about))?$/i);
 const nominalBases=[];
 if(nominal){
  const reversed=Object.hasOwn(nounForms,nominal[1].toLowerCase()),subject=(reversed?nominal[2]:nominal[1]).trim(),noun=(reversed?nominal[1]:nominal[2]).toLowerCase();
  if(subject&&!/\b(?:not|never|unless)\b/i.test(subject)){
   for(const form of nounForms[noun])nominalBases.push(subject+' '+form);
   event=nominalBases[0];
  }
 }
 // In Islamic source translations, the title "the Prophet" and "Messenger
 // of Allah" commonly stand for Prophet Muhammad. Retain the full named
 // query and add title variants, not variants that erase other persons.
 const generic=event.replace(/\b(?:the )?prophet muhammad\b|\bmuhammad the prophet\b/gi,'the Prophet');
 const bases=[event,generic,generic.replace(/\bthe prophet\b/gi,'the Messenger of Allah'),...nominalBases.flatMap(b=>[b,b.replace(/\b(?:the )?prophet muhammad\b|\bmuhammad the prophet\b/gi,'the Prophet')])];
 const expanded=[];
 for(const b of bases){
  expanded.push(b);
  // Inflection variants preserve the event. The source may say die, died,
  // passed away or death; no day or year is chosen by the code.
  if(/\b(?:die|died|pass away|passed away|death)\b/i.test(b)){
   expanded.push(b.replace(/\b(?:die|died|pass away|passed away|death)\b/gi,'die'),b.replace(/\b(?:die|died|pass away|passed away|death)\b/gi,'died'));
  }
 }
 return [...new Set(expanded)].slice(0,8);
}
function temporalEvidence({index,question,understood='',language='roman',now=Date.now,maxMs=750}){
 const bases=historicalEvent(question,understood);if(!bases.length)return [];
 const constraint=explicitKind(question),end=now()+maxMs,candidates=new Map();
 const put=(d,base,rank,phrase)=>{
  if(!d||constraint!=='all'&&d.kind!==constraint)return;
  const e=candidates.get(d.id)||{d,hits:[]};e.hits.push({base,rank,phrase});candidates.set(d.id,e);
 };
 for(const base of bases){
  if(now()>=end)break;
  for(const r of phraseMatches(index,base,constraint,16))put(r.d,base,0,true);
 }
 for(const base of bases){
  if(now()>=end)break;
  // All days, not a hypothesized day, are independent retrieval cues.
  for(const q of [base+' on which day',base+' Monday Tuesday Wednesday Thursday Friday Saturday Sunday',base+' at the age year']){
   if(now()>=end)break;
   const hits=rankTerms(index,q,constraint,100,{literal:true});
   hits.keyword.slice(0,55).forEach(([i],r)=>put(index.docs[i],base,r,false));
  }
 }
 // Keep the strongest literal candidates first, then lexical neighbors.
 const ordered=[...candidates.values()].sort((a,b)=>Math.max(...b.hits.map(h=>h.phrase?100:55-h.rank))-Math.max(...a.hits.map(h=>h.phrase?100:55-h.rank)));
 const rows=[];for(const row of ordered.slice(0,180)){
  if(now()>=end+220)break;let best;
  for(const key of ['en','ur','roman','ar']){
   if(!row.d[key])continue;
   for(const text of windows(row.d[key]).slice(0,140)){
    if(!dateCue.test(text))continue;
    const body=clean(text),toks=new Set(tokenize(text,index.stop));
    for(const hit of row.hits){
     const phrase=clean(hit.base),terms=[...new Set(tokenize(hit.base,index.stop).filter(t=>!boiler.has(t)))];if(terms.length<2)continue;
     const exact=(' '+body+' ').includes(' '+phrase+' ');
     const coverage=terms.filter(t=>toks.has(t)).length/terms.length;
     if(!exact&&coverage<.99)continue;
     // A date cue close to the event is stronger than one elsewhere in a
     // long story. Exact phrase matching is especially valuable.
     const cue=dateCue.exec(text),where=body.indexOf(phrase),cueAt=clean(text.slice(0,cue.index)).length;
     const local=where>=0&&(cueAt>=where&&cueAt-where<180||cueAt<where&&where-cueAt<35);
     const score=(exact?5:2)+(local?3:0)+coverage+Math.max(0,1-hit.rank/60)+(row.d.kind==='hadith'?0.3:0);
     if(!best||score>best.score)best={score,passage:{id:row.d.id,kind:row.d.kind,title:row.d.title,chapter:row.d.chapter||row.d.context||'',surah:row.d.surah,number:row.d.number,ayahs:row.d.ayahs,edition:row.d.edition,contentType:row.d.contentType,grades:row.d.grades||[],sources:row.d.sources||[],text,focusTerms:terms,language:key,hybrid:true}};
    }
   }
  }
  if(best)rows.push(best);
 }
 rows.sort((a,b)=>b.score-a.score||a.passage.id.localeCompare(b.passage.id));
 // First route must have a genuine local phrase/date match. Do not elevate
 // weak co-occurrences above general retrieval merely because of a date.
 return rows.filter(r=>r.score>=8).slice(0,1).map(r=>r.passage);
}
module.exports={historicalEvent,temporalEvidence,dateCue};
