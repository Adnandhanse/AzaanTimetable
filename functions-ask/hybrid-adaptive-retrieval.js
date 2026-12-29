'use strict';
// Independent second-pass retrieval for ANY unanswered/partial question.
// Search questions and model-generated search phrases against the actual
// corpus. Rank literal passage windows, not entire long documents or guessed
// answers. Never use test question IDs, an answer table, or external data.
const {rankTerms,tokenize,explicitKind,phraseMatches}=require('./hybrid-retrieval');
const {lexicalVariants,translationVariants,canonicalPhrase}=require('./hybrid-lexicon');
const {romanQuestion}=require('./question-language');
const {windows}=require('./hybrid-spans');
const {estimatedTokens}=require('./groq-context');

const sourceKinds=new Set(['all','quran','hadith','tafsir','story','dua']);
function answerShape(question,understood=''){
 const q=String(question)+' '+String(understood);
 if(/\b(?:when|kab|date|which day|which year|tarikh|tareekh|what year|what time)\b|کب|کِب|تاریخ|कब|तारीख/iu.test(q))return 'time';
 return 'general';
}
function searchSpecs({question,understood='',facets=[],hints=[],repair=[]}){
 const constraint=explicitKind(question),seen=new Map(),out=[];
 const add=(text,kind,group,weight)=>{
  if(typeof text!=='string'||text.trim().length<3||text.length>350||/https?:|(?:quran|hadith):\d/i.test(text))return;
  text=text.trim();kind=constraint!=='all'?constraint:sourceKinds.has(kind)?kind:'all';
  const k=kind+'|'+text.toLowerCase();if(seen.has(k))return;
  seen.set(k,true);out.push({text,kind,group,weight});
 };
 // First collect independent missing facets; the original wording is never
 // discarded and hinted source categories never become hard constraints.
 for(const [i,r] of repair.slice(0,3).entries())add(r.query,r.kind,'repair-'+i,1.24);
 for(const [i,f] of facets.slice(0,4).entries()){
  for(const q of (f.queries||[]).slice(0,3))add(q,f.kind,'facet-'+i,1.12);
 }
 add(understood,'all','meaning',1.10);
 // Expand question TYPE into source-language formulations, not answers.
 // For temporal questions preserve the event and search for day/year/age
 // independently, without guessing a year, date or source identifier.
 if(answerShape(question,understood)==='time'){
  const bases=[understood,...facets.flatMap(f=>(f.queries||[]).slice(0,1))].filter(q=>typeof q==='string'&&q.length>3).slice(0,3);
  for(const base of bases){
   const event=base.replace(/^when\s+/i,'').replace(/\?$/,'').trim();
   if(!event)continue;
   add('on which day '+event,'all','time-day',1.15);
   add('in which year '+event,'all','time-year',1.10);
   // Inflection alternatives are vocabulary, not guessed facts.
   const inflection=event.replace(/\bdied\b/gi,'die').replace(/\bpassed away\b/gi,'die');
   if(inflection!==event)add('on which day '+inflection,'all','time-day',1.15);
  }
 }
 for(const [i,h] of hints.slice(0,4).entries())add(h.query,h.kind,'hint-'+i,.96);
 add(romanQuestion(question),'all','original',.94);
 for(const q of lexicalVariants(question))add(q,'all','original',1.04);
 for(const q of translationVariants(understood||question))add(q,'all','meaning',1.03);
 // Search reformulations in the broader collection on retry. A planner
 // preference for hadith must not hide an actual Quran/story/tafsir source.
 for(const spec of [...out]){
  const translated=canonicalPhrase(spec.text);
  if(translated!==spec.text)add(translated,spec.kind,spec.group,spec.weight*.95);
  if(spec.kind!=='all'&&constraint==='all')add(spec.text,'all',spec.group,spec.weight*.94);
 }
 return out.slice(0,20);
}
function passageRecord(d,text,language,terms){
 return {id:d.id,kind:d.kind,title:d.title,chapter:d.chapter||d.context||'',surah:d.surah,number:d.number,ayahs:d.ayahs,edition:d.edition,
  contentType:d.contentType||(d.kind==='story'?'editorial-retelling':'source-text'),grades:d.grades||[],sources:d.sources||[],text,focusTerms:terms,language,hybrid:true};
}
function termWeight(index,t){
 const info=index.header.terms[t];return info?Math.max(.15,Math.min(5,Math.log(1+(index.docs.length-info[1]+.5)/(info[1]+.5)))):0;
}
function timeSignal(text){
 // Calendar vocabulary and explicit age/year expressions; unrelated
 // numbers or just the word "day" are not enough to earn this bonus.
 return /\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Muharram|Safar|Rabi[’' ]|Ramadan|Shawwal|Rajab|Sha[’']?ban|Jumada|Hijri|A\.H\.|aged\s+\d+|(?:age of|at age)\s+\w+|\d{1,4}\s+(?:years? old|AH|Hijri)|(?:first|second|third|\d{1,2}(?:st|nd|rd|th))\s+day)\b|پیر کے دن|سوموار|منگل|بدھ|جمعرات|جمعہ|ہفتہ|اتوار|ہجری|ربیع الاول|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|हिजरी/iu.test(text)?1:0;
}
function bestWindow(doc,spec,index,language){
 if(!spec.terms.length)return null;
 const keys=['en','ur','roman','ar'].filter(k=>typeof doc[k]==='string'&&doc[k].trim());
 const weights=spec.weights,total=spec.total;if(!total)return null;
 let best=null;
 for(const key of keys){
  const body=doc[key];
  // The corpus may contain long commentary: cap work per candidate while
  // retaining the whole record in the immutable index for citations.
  for(const text of windows(body).slice(0,180)){
   if(text.length<16&&doc.kind!=='quran')continue;
   const toks=tokenize(text,index.stop),distinct=new Set(toks);
   const covered=spec.terms.filter(t=>distinct.has(t));
   if(!covered.length)continue;
   const coverage=covered.reduce((sum,t)=>sum+weights[t],0)/total;
   let proximity=0;
   if(covered.length>1){
    const hits=[];for(let i=0;i<toks.length;i++)if(weights[toks[i]])hits.push([i,toks[i]]);
    // Max weighted coverage in a local clause/window (not just repeated
    // query words scattered through an unrelated narration).
    let left=0;const counts=new Map();let subtotal=0;
    for(const [i,t] of hits){
     if(!counts.has(t))subtotal+=weights[t];
     counts.set(t,(counts.get(t)||0)+1);
     while(i-hits[left][0]>34){const old=hits[left++][1];counts.set(old,counts.get(old)-1);if(!counts.get(old)){counts.delete(old);subtotal-=weights[old];}}
     proximity=Math.max(proximity,subtotal/total);
    }
   }
   const native=(key==='en'&&['en','hi','roman'].includes(language)||key==='ur'&&language==='ur'||key==='roman'&&language==='roman')?.035:0;
   const specificity=Math.min(1,.55+.15*spec.terms.length);
   const score=(coverage*.72+proximity*.23+native+Math.min(covered.length,5)*.025)*specificity+(spec.shape==='time'&&covered.length>=2?.32*timeSignal(text):0);
   if(!best||score>best.score)best={score,coverage,passage:passageRecord(doc,text,key,spec.terms)};
  }
 }
 return best;
}
function selectEvidence(rows,specs,{pinned=[],linked=[],maxTokens=2700,limit=12}={}){
 const selected=[],ids=new Set(),content=new Set(),groups=new Set();
 let consumed=0;
 const add=p=>{
  if(!p||ids.has(p.id)||content.has(p.text)||selected.length>=limit)return false;
  const size=estimatedTokens(p);
  if(consumed+size>maxTokens)return false;
  ids.add(p.id);content.add(p.text);selected.push(p);consumed+=size;return true;
 };
 // Verified claim sources or high-confidence first-pass guard sources may be pinned. Reserve space for a
 // missing facet rather than filling the second pass with old evidence.
 for(const p of pinned.slice(0,4))add(p);
 // Keep independent exact source-language phrase matches alongside the
 // general ranking. These are real contiguous corpus words, never the
 // planner's proposed facts. Reserve a small number across distinct queries.
 const phrases=[...rows.values()].filter(r=>r.phrase).sort((a,b)=>b.phrase-a.phrase||b.score-a.score);
 const phraseGroups=new Map();
 for(const row of phrases){
  const group=row.phraseGroup;const count=phraseGroups.get(group)||0;
  if(count>=2||[...phraseGroups.values()].reduce((a,b)=>a+b,0)>=3)continue;
  if(add(row.passage)){phraseGroups.set(group,count+1);row.groups.forEach(g=>groups.add(g));}
 }
 // Strong overall local matches first; then represent each requested facet.
 const sorted=[...rows.values()].sort((a,b)=>b.score-a.score||a.passage.id.localeCompare(b.passage.id));
 for(const row of sorted.slice(0,2))if(add(row.passage))row.groups.forEach(g=>groups.add(g));
 // A story or commentary may identify a person in one verse and the
 // requested statement in the next. Retrieve the original linked verses,
 // retaining their own IDs and literal text, not a synthetic combined quote.
 for(const passage of linked)add(passage);
 for(const spec of specs){
  if(groups.has(spec.group))continue;
  const eligible=sorted.filter(r=>r.groups.has(spec.group));
  for(const row of eligible.slice(0,4))if(add(row.passage)){row.groups.forEach(g=>groups.add(g));break;}
 }
 for(const row of sorted)if(add(row.passage))row.groups.forEach(g=>groups.add(g));
 return selected;
}
function adaptiveRetrieve({index,question,understood='',facets=[],hints=[],repair=[],language='roman',pinned=[],now=Date.now,deadline=Infinity,maxSearchMs=1500}){
 const end=Math.min(deadline,now()+maxSearchMs);
 const rankEnd=Math.min(end,now()+Math.max(150,maxSearchMs*.55));
 const specs=searchSpecs({question,understood,facets,hints,repair});
 const candidates=new Map(),active=[];
 for(const spec of specs){
  if(now()>=rankEnd)break;
  // Planned source phrases are already in the source language. Do not
  // rewrite multilingual names/phrases into Hinglish before searching them.
  const found=rankTerms(index,spec.text,spec.kind,48,{literal:spec.group!=='original'});
  const terms=[...new Set(found.terms)].slice(0,24);
  if(!terms.length)continue;
  const weights=Object.fromEntries(terms.map(t=>[t,termWeight(index,t)])),total=Object.values(weights).reduce((a,b)=>a+b,0);
  const sw={...spec,terms,weights,total,shape:answerShape(question,understood)};active.push(sw);
  for(const [method,list] of [['keyword',found.keyword],['semantic',found.semantic]]){
   for(const [i,[position,raw]] of list.slice(0,method==='keyword'?36:12).entries()){
    if(method==='semantic'&&raw<.24)continue;
    const d=index.docs[position];if(!d)continue;
    let row=candidates.get(d.id);if(!row){row={d,ranks:new Map(),priority:0,phrase:0};candidates.set(d.id,row);}
    const prior=(method==='keyword'?1:.5)/(1+i*.13);
    row.ranks.set(sw,Math.max(row.ranks.get(sw)||0,prior));
    row.priority=Math.max(row.priority,prior*sw.weight);
   }
  }
  // Search literal phrases independently. High lexical rank alone can miss
  // a short source sentence surrounded by much longer commentary.
  if(now()<rankEnd&&spec.text.split(/\s+/).length>=3){
   for(const m of phraseMatches(index,spec.text,spec.kind,3)){
    let row=candidates.get(m.d.id);if(!row){row={d:m.d,ranks:new Map(),priority:0,phrase:0};candidates.set(m.d.id,row);}
    const score=spec.weight*Math.min(1.6,m.weight/5);
    if(score>row.phrase){row.phrase=score;row.phraseGroup=spec.text;row.phraseSpec=sw;}
    row.ranks.set(sw,Math.max(row.ranks.get(sw)||0,1.10));row.priority=Math.max(row.priority,1.10*sw.weight);
   }
  }
 }
 // Interleave the strongest document candidates for the independent
 // formulations, then rerank their source-language windows. Bounded search
 // and stable lexical fallback keep the provider request budget unchanged.
 const ranked=[...candidates.values()].sort((a,b)=>b.priority-a.priority||b.ranks.size-a.ranks.size||a.d.id.localeCompare(b.d.id));
 const queue=[],queued=new Set();
 const enqueue=r=>{if(r&&!queued.has(r.d.id)){queued.add(r.d.id);queue.push(r);}};
 // Give every independent hypothesis (including a missing facet) its top
 // candidates before a frequent generic topic fills the entire rerank pool.
 for(const row of ranked.filter(r=>r.phrase).sort((a,b)=>b.phrase-a.phrase).slice(0,18))enqueue(row);
 for(let i=0;i<8;i++)for(const spec of active){
  const group=ranked.filter(r=>r.ranks.has(spec)).sort((a,b)=>b.ranks.get(spec)-a.ranks.get(spec)||b.priority-a.priority);
  enqueue(group[i]);
 }
 for(const row of ranked)enqueue(row);
 queue.length=Math.min(queue.length,220);
 const scored=new Map();
 for(const row of queue){
  if(now()>=end)break;
  let best=null;const groupScores=new Map();
  const relevant=[...row.ranks].sort((a,b)=>b[1]*b[0].weight-a[1]*a[0].weight).slice(0,6);
  for(const [spec,prior] of relevant){
   const hit=bestWindow(row.d,spec,index,language);if(!hit||hit.coverage<.22)continue;
   const score=hit.score*spec.weight+.11*prior;
   groupScores.set(spec.group,Math.max(groupScores.get(spec.group)||0,score));
   if(!best||score>best.score)best={score,passage:hit.passage};
  }
  if(best){
   // The reserved phrase entry has to actually contain the query words in
   // its selected window; do not attach an unrelated excerpt.
   if(row.phrase&&row.phraseSpec){
    const phraseHit=bestWindow(row.d,row.phraseSpec,index,language);
    if(phraseHit&&phraseHit.coverage>=.72){
     best.phrase=row.phrase;best.phraseGroup=row.phraseGroup;
     best.passage=phraseHit.passage;
    }
   }
   best.groups=new Set([...groupScores].filter(([,s])=>s>=best.score*.60).map(([g])=>g));scored.set(row.d.id,best);}
 }
 const linked=[];
 const highest=[...scored.values()].sort((a,b)=>b.score-a.score).slice(0,2);
 if(['all','quran'].includes(explicitKind(question))){
  const parent=highest.find(r=>['story','tafsir'].includes(r.passage.kind));
  if(parent){
   const doc=index.byId.get(parent.passage.id);
   const refs=doc.kind==='story'?(doc.sources||[]).filter(x=>x.kind==='quran').map(x=>({surah:x.surah,start:x.start,end:x.end})):
    [{surah:doc.surah,start:Math.min(...(doc.ayahs||[])),end:Math.max(...(doc.ayahs||[]))}];
   // Only follow explicit internal cross-references; cap the source range
   // to avoid expanding an entire chapter or unrelated material.
   for(const ref of refs.slice(0,1)){
    if(!Number.isInteger(ref.surah)||!Number.isInteger(ref.start)||!Number.isInteger(ref.end)||ref.end<ref.start)continue;
    for(let a=ref.start;a<=Math.min(ref.end,ref.start+3);a++){
     if(now()>=end)break;
     const verse=index.byId.get('quran:'+ref.surah+':'+a);
     if(!verse)continue;
     const key=language==='ur'&&verse.ur?'ur':verse.en?'en':verse.roman?'roman':'ar';
     if(typeof verse[key]==='string')linked.push(passageRecord(verse,verse[key],key,[]));
    }
   }
  }
 }
 const evidence=selectEvidence(scored,active,{pinned,linked});
 return {evidence,diagnostics:{queryCount:active.length,candidates:candidates.size,passagesScored:scored.size,sourceIds:evidence.map(d=>d.id)}};
}
module.exports={adaptiveRetrieve,searchSpecs,bestWindow,selectEvidence};
