'use strict';
// General library search: no question IDs, fixed answer table, or topic-to-
// verse mapping. BM25 + local corpus-trained latent semantic similarity.
// The build index contains existing app data only.
const fs=require('node:fs'),path=require('node:path'),{gunzipSync}=require('node:zlib');
const {createHash}=require('node:crypto');
const {normalize,excerpt}=require('./core');
const {romanQuestion}=require('./question-language');
const {lexicalVariants,canonicalPhrase,translationVariants,ordinalIdentityPhrases,comparisonConcepts,comparisonDirectText}=require('./hybrid-lexicon');
const {exactLookup,queryGroups}=require('./assistant-retrieval');
const {wordingIntent,plannedWording,conditionTerms,sourceWordingScore}=require('./hybrid-wording');
const {directUtterances,sourceAllowed,requestedCondition}=require('./hybrid-speech-completeness');
const VERSION='ic-hybrid-v2';
const cache=new WeakMap();
const kinds=new Set(['quran','hadith','tafsir','story','dua']);
// Source names, search instructions and question boilerplate are NOT content
// terms. Filtering them in every reformulation prevents unrelated passages
// containing Quran/book/narration from dominating the results.
const queryStop=new Set(('quran quraan koran kuran hadith hadees hadis hadeeth narration narrated tafsir tafseer reference references verse verses ayat ayah surah sahih authentic authenticity source sources literature islam islamic teaching teachings teach teaches teaching explain explanation explanation mentioned mention mentions discuss discussing regarding related according about pertaining passage passages detail details user ask asks question questions answer answers identify correct action information know meaning context wording words quote quoted book books prophetical scripture scriptural translation translations bukhari tirmidhi nasai ibn majah mutabiq baare bare talqeen zikr kaha kehta bataya batate bayan bataye karo chahiye karna sabse kon kaun kitni kitne kitna mutalliq alaihis alayhis salam sallallahu saws pbuh hazrat کریم قرآن حدیث تفسیر آیت آیات سورہ مطابق حوالہ بتائیں سوال कुरआन कुरान हदीस बताइए अनुसार').split(' '));
function queryText(q,literal=false){return foldLatin(literal?String(q):romanQuestion(q)).replace(/\b(?:quran|quraan|koran|kuran|hadith|hadees|hadis|tafseer|tafsir)\s*\d{1,4}(?::\d{1,3})?\b/gi,' ');}
function queryTokens(q,stop,literal=false){
 const normalized=tokenize(queryText(q,literal),stop);
 // Keep the original Urdu/Arabic script too: a romanized query must not
 // silently erase the matching words from Urdu-only source records.
 const extra=/[\u0600-\u06ff]/u.test(q)?[...new Set(tokenize(q,stop))].filter(t=>!normalized.includes(t)):[];
 return [...normalized,...extra].filter(w=>!queryStop.has(w));
}
function stem(w){
 if(!/^[a-z]+$/.test(w))return w;
 if(w.length>5&&w.endsWith('ness'))w=w.slice(0,-4);
 if(w.length>4&&w.endsWith('our'))w=w.slice(0,-3)+'or';
 if(w.length>6&&w.endsWith('ours'))w=w.slice(0,-4)+'ors';
 if(w.length>6&&w.endsWith('ly'))w=w.slice(0,-2);
 if(w.length>4&&w.endsWith('ies'))return w.slice(0,-3)+'y';
 if(w.length>6&&w.endsWith('ing')||w.length>5&&w.endsWith('ed')){
  let r=w.slice(0,w.endsWith('ing')?-3:-2);
  if(r.length>3&&r.at(-1)===r.at(-2)&&!/[lsz]/.test(r.at(-1)))r=r.slice(0,-1);
  return r;
 }
 if(w.length>4&&w.endsWith('s')&&!/(ss|us|is)$/.test(w))return w.slice(0,-1);
 return w;
}
const foldLatin=s=>String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/\bqur[’‘'ʼʾʻ\s-]+an\b/gi,'quran');
const tokenize=(s,stop)=>normalize(foldLatin(s)).split(' ').filter(w=>w.length>=2&&w.length<=48&&!stop.has(w)&&!/^\p{N}+$/u.test(w)).map(stem);
function loadHybridIndex(docs,{file=path.join(__dirname,'hybrid-index.bin.gz'),manifest=require('./corpus_manifest.json')}={}){
 if(cache.has(docs))return cache.get(docs);
 const raw=gunzipSync(fs.readFileSync(file),{maxOutputLength:160*1024*1024});
 if(raw.subarray(0,6).toString()!=='ICHS1\0')throw Error('hybrid-index-format');
 const hsize=raw.readUInt32LE(6);
 if(hsize<100||hsize>40*1024*1024)throw Error('hybrid-header-size');
 const h=JSON.parse(raw.toString('utf8',10,10+hsize));
 const actualIdSha=createHash('sha256').update(docs.map(d=>d.id).join('\n')+'\n').digest('hex');
 if(h.version!==VERSION||h.corpusSha!==manifest.sha256||h.idSha!==actualIdSha||h.count!==docs.length||h.dim<1||h.dim>128)
  throw Error('hybrid-index-corpus-mismatch');
 let offset=10+hsize;
 const lengthOffset=offset;offset+=h.count*2;
 const docVectors=new Int8Array(raw.buffer,raw.byteOffset+offset,h.count*h.dim);offset+=h.count*h.dim;
 const termVectors=new Int8Array(raw.buffer,raw.byteOffset+offset,h.semanticRows*h.dim);offset+=h.semanticRows*h.dim;
 const scaleOffset=offset;offset+=h.semanticRows*4;
 if(offset+h.postingsBytes!==raw.length)throw Error('hybrid-index-size');
 const post=raw.subarray(offset);
 const byId=new Map(),byKind=new Map(),position=new Map();
 docs.forEach((d,i)=>{position.set(d.id,i);if(!kinds.has(d.kind))throw Error('hybrid-source-kind');byId.set(d.id,d);if(!byKind.has(d.kind))byKind.set(d.kind,[]);byKind.get(d.kind).push(d);});
 const index={docs,byId,byKind,position,header:h,stop:new Set(h.stop),docVectors,termVectors,
  docLength:i=>raw.readUInt16LE(lengthOffset+i*2),termScale:i=>raw.readFloatLE(scaleOffset+i*4),post};
 cache.set(docs,index);return index;
}
function readVarint(buf,pos){let n=0,shift=0,b;do{if(pos>=buf.length||shift>28)throw Error('hybrid-posting-corrupt');b=buf[pos++];n+=(b&127)*2**shift;shift+=7;}while(b&128);return [n,pos];}
function termMeta(index,w){return Object.hasOwn(index.header.terms,w)?index.header.terms[w]:null;}
function topScores(scores,limit,filter){const hits=[];for(let i=0;i<scores.length;i++)if(scores[i]>0&&filter(i))hits.push([i,scores[i]]);hits.sort((a,b)=>b[1]-a[1]||a[0]-b[0]);return hits.slice(0,limit);}
function rankTerms(index,query,kind='all',limit=48,{literal=false}={}){
 const {header:h,stop,docs}=index;
 const words=[];
 for(const w of queryTokens(query,stop,literal)){
  if(termMeta(index,w))words.push(w);
  // Arabic conjunctions/articles are attached to words in the library. A
  // search written without the clitic still needs to find that passage.
  if(/^[\u0600-\u06ff]{3,}$/u.test(w)){
   for(const variant of ['و'+w,'ف'+w,'ال'+w,'وال'+w,'بال'+w])if(termMeta(index,variant))words.push(variant);
  }
 }
 const qfreq=new Map();for(const w of words)qfreq.set(w,(qfreq.get(w)||0)+1);
 if(!qfreq.size)return {keyword:[],semantic:[],terms:[]};
 const bm=new Float32Array(h.count),vec=new Float32Array(h.dim),coverage=new Float32Array(h.count);
 const accepts=i=>kind==='all'||docs[i].kind===kind;
 // Raw BM25. Each unique word contributes at most once plus a small TF boost.
 // Do NOT require every query token to appear: natural questions rarely do.
 for(const [w,tf] of qfreq){
  const [start,df,row]=termMeta(index,w),weight=1+Math.log(tf);
  const idf=Math.log(1+(h.count-df+.5)/(df+.5));
  if(idf>.015){
   let pos=start,id=0;
   for(let j=0;j<df;j++){
    let v;[v,pos]=readVarint(index.post,pos);id+=v;[v,pos]=readVarint(index.post,pos);
    if(id>=h.count)throw Error('hybrid-doc-id');
    if(!accepts(id))continue;
    const norm=.60+.40*index.docLength(id)/Math.max(1,h.avgLength);
    bm[id]+=weight*idf*Math.min(v,3)*2.2/(Math.min(v,3)+1.2*norm);coverage[id]+=1;
   }
  }
  if(row>=0){const s=index.termScale(row)*weight;for(let k=0;k<h.dim;k++)vec[k]+=s*index.termVectors[row*h.dim+k];}
 }
 for(let i=0;i<bm.length;i++)if(bm[i]>0)bm[i]*=(.35+.65*Math.min(1,coverage[i]/Math.max(1,qfreq.size)));
 const keyword=topScores(bm,limit,accepts);
 const norm=Math.hypot(...vec);
 if(!norm)return {keyword,semantic:[],terms:[...qfreq.keys()]};
 for(let k=0;k<h.dim;k++)vec[k]/=norm;
 const cos=new Float32Array(h.count);
 for(let i=0;i<h.count;i++){
  if(!accepts(i))continue;
  let sum=0;const off=i*h.dim;for(let k=0;k<h.dim;k++)sum+=vec[k]*index.docVectors[off+k];
  const sim=sum/127;
  // Weak correlations alone must not populate a completely irrelevant search.
  if(sim>.13)cos[i]=sim;
 }
 return {keyword,semantic:topScores(cos,limit,accepts),terms:[...qfreq.keys()]};
}
function explicitKind(question){
 // Only constrain an explicit source request. A mere word such as "dua" in
 // a question about a prophet does not exclude Quran or Hadith.
 const q=normalize(romanQuestion(question));
 const taf=/\b(?:tafsir|tafseer|tafsیر|ibn kathir|commentary)\b|تفسیر|तफस/u.test(q);
 const h=/\b(?:hadith|hadees|hadis|bukhari|sahih(?: al)? muslim|tirmidhi|narration)\b|حدیث|हद/u.test(q);
 if(/\bhisn(?: al)? muslim\b|حصن مسلم/u.test(q))return 'dua';
 const c=/\b(?:quran|quraan|kuran|koran|qur an)\b|قرآن|कुरआन/u.test(q);
 if(taf&&!h)return 'tafsir';if(h&&!c&&!taf)return 'hadith';if(c&&!h&&!taf)return 'quran';
 return 'all';
}
function resolveExact(question,index){
 const original=exactLookup(question,index),kind=explicitKind(question),q=normalize(foldLatin(romanQuestion(question)));
 if(kind==='tafsir'&&original.requested&&original.doc?.kind==='quran'){
  const d=original.doc,docs=(index.byKind.get('tafsir')||[]).filter(x=>x.surah===d.surah&&x.ayahs?.includes(d.number));
  return {requested:true,doc:docs[0],docs};
 }
 if(original.requested)return original;
 // Named Surah + verse ordinal is ordinary bibliographic lookup. The names
 // come from the actual app dataset, not from a list of questions or answers.
 if(!['quran','tafsir'].includes(kind)&&!/(?:^| )surah(?: |$)/.test(q))return original;
 const match=q.match(/(?:ayat|ayah|verse) (\d{1,3})\b|\b(\d{1,3}) (?:ayat|ayah|verse)\b|\b(first|second|third|pehli|pehla|pehle|dusri|doosri|teesri) (?:ayat|ayah|verse)\b/);
 if(!match)return original;
 const ordinal={first:1,pehli:1,pehla:1,pehle:1,second:2,dusri:2,doosri:2,third:3,teesri:3};
 const verse=Number(match[1]||match[2]||ordinal[match[3]]);
 const compact=x=>normalize(foldLatin(x)).replace(/^al /,'').replace(/[^a-z]/g,'').replace(/([aeiou])\1+/g,'$1').replace(/h$/,'');
 const names=[];
 for(const d of index.byKind.get('quran')||[])if(d.number===1)names.push({surah:d.surah,name:compact(d.title)});
 const words=q.split(' '),variants=new Set();
 for(let i=0;i<words.length;i++)for(let n=1;n<=3&&i+n<=words.length;n++)variants.add(compact(words.slice(i,i+n).join(' ')));
 const found=names.filter(n=>n.name.length>=3&&variants.has(n.name));
 if(found.length!==1)return original;
 const surah=found[0].surah;
 if(kind==='tafsir'){
  const docs=(index.byKind.get('tafsir')||[]).filter(d=>d.surah===surah&&d.ayahs?.includes(verse));
  return {requested:true,doc:docs[0],docs};
 }
 const id='quran:'+surah+':'+verse;return {requested:true,doc:index.byId.get(id),id};
}
function evidenceFor(doc,queryTerms,stop,language,preferNative=false,comparison=[]){
 const keys=['en','ur','roman','ar'].filter(k=>typeof doc[k]==='string'&&doc[k].trim());
 let best=keys[0],bestScore=-Infinity;
 const terms=new Set(queryTerms);
 for(const key of keys){
  const overlap=new Set(tokenize(doc[key],stop));
  let score=[...terms].filter(t=>overlap.has(t)).length;
  if(key==='en')score+=.8;
  if(key==='ur'&&language==='ur')score+=.7;
  if(key==='roman'&&language==='roman')score+=.7;
  if(score>bestScore){best=key;bestScore=score;}
 }
 // If the English translation explicitly contains both compared concepts,
 // preserve that unambiguous span for Hindi/Roman answer generation; do not
 // let an additional Urdu lexical match change the source language needlessly.
 if(language!=='ur'&&doc.en&&comparisonDirectText(doc.en,comparison))best='en';
 if(preferNative&&language==='ur'&&typeof doc.ur==='string'&&doc.ur.trim()&&doc.ur.length<=1800)best='ur';
 const body=doc[best]||'';
 const max=doc.kind==='tafsir'?1200:doc.kind==='quran'?1600:1200;
 return {id:doc.id,kind:doc.kind,title:doc.title,chapter:doc.chapter||doc.context||'',surah:doc.surah,number:doc.number,ayahs:doc.ayahs,edition:doc.edition,
  contentType:doc.contentType||(doc.kind==='story'?'editorial-retelling':'source-text'),grades:doc.grades||[],sources:doc.sources||[],
  text:excerpt(body,queryTerms.slice(0,25),max),focusTerms:queryTerms.slice(0,25),language:best,hybrid:true};
}
function fuse(index,queries,kind){
 const map=new Map(),terms=new Set();
 for(const spec of queries){
  const result=rankTerms(index,spec.text,kind);
  result.terms.forEach(t=>terms.add(t));
  // Reciprocal rank fusion makes lexical relevance and latent similarity
  // complementary rather than comparing incompatible raw score scales.
  for(const [rows,weight] of [[result.keyword,1],[result.semantic,.25]]){
   for(let r=0;r<rows.length;r++){
    const [id,score]=rows[r],v=map.get(id)||{id,score:0,lex:0,sem:0};
    v.score+=spec.weight*weight/(8+r+1);
    if(rows===result.keyword)v.lex=Math.max(v.lex,score);else v.sem=Math.max(v.sem,score);
    map.set(id,v);
   }
  }
 }
 return {ranked:[...map.values()].sort((a,b)=>b.score-a.score||a.id-b.id),terms:[...terms]};
}
// Exact phrase retrieval complements the bag-of-words/LSA search. Find
// candidates via the rarest indexed word, then match a real contiguous phrase
// in the source body. A long commentary cannot win simply by repeating tokens.
// Uses a bounded number of postings/records, no full-library scan or network.
function phraseMatches(index,text,kind,limit=3){
 const cleanHonorifics=x=>x.replace(/(?:صلى|صلی) الله (?:عليه|علیه) وسلم|ﷺ/gu,' ').replace(/\s+/g,' ').trim();
 const norm=x=>cleanHonorifics(normalize(foldLatin(x)));
 const q=norm(text).replace(/^(?:who (?:was|is)|what (?:is|was)|which (?:is|was)|the user (?:asks|wants) (?:about|to know)) (?:the )?/, '');
 const words=q.split(' ');if(words.length<2||words.length>19)return [];
 const candidates=[q];
 // Full phrases first; remove only interrogative wrappers or a trailing
 // detail request. Never drop negation or alter a citation.
 const trimmed=q.replace(/ (?:according to (?:the )?(?:quran|hadith)|in (?:the )?(?:quran|hadith)|what should (?:the )?\w+ do)$/,'');
 if(trimmed!==q)candidates.push(trimmed);
 // When a literal translation has multiple clauses, consider the phrase
 // following a semicolon/comma separately, retaining every independent query.
 for(const part of String(text).split(/[;,]/))if(part!==text&&norm(part).split(' ').length>=3)candidates.push(norm(part));
 const rows=[];
 for(const phrase of [...new Set(candidates)].slice(0,3)){
  const ps=phrase.split(' ');if(ps.length<2)continue;
  const tokens=[...new Set(tokenize(phrase,index.stop))].filter(t=>!queryStop.has(t)&&termMeta(index,t));
  if(!tokens.length||(tokens.length===1&&(ps.length<4||termMeta(index,tokens[0])[1]>2200)))continue;
  const useful=tokens.sort((a,b)=>termMeta(index,a)[1]-termMeta(index,b)[1]);
  const [start,df]=termMeta(index,useful[0]);if(df>6500)continue;
  const needle=' '+phrase+' ';let pos=start,id=0;
  for(let j=0;j<df;j++){
   let n;[n,pos]=readVarint(index.post,pos);id+=n;[n,pos]=readVarint(index.post,pos);
   const d=index.docs[id];if(!d||(kind!=='all'&&d.kind!==kind))continue;
   // Cheap prefilter from the existing normalized app record; check original
   // body too so chapter/collection metadata cannot become a phrase hit.
   const base=d.normalized||'';
   // The corpus's pre-normalized text usually needs no work. Fold
   // diacritics/honorifics only for a candidate that actually contains
   // them; avoid repeatedly normalizing large multilingual passages.
   if(!(' '+base+' ').includes(needle)){
    if(!/[a-z]/.test(phrase)||!/[\u00c0-\u024f]|صلی الله علیه وسلم|صلى الله عليه وسلم/u.test(base))continue;
    if(!(' '+cleanHonorifics(foldLatin(base))+' ').includes(needle))continue;
   }
   const key=['en','ur','roman','ar'].find(k=>typeof d[k]==='string'&&(' '+norm(d[k])+' ').includes(needle));
   if(!key)continue;
   const priority=d.kind==='quran'?1.15:d.kind==='hadith'?1.05:d.kind==='dua'?1:0.88;
   const body=d[key],exactAt=body.indexOf(phrase);
   // Commentary with an explicit nearby attribution/grade is especially
   // useful for questions about historical reports. Keep its qualification
   // rather than offering only the shorter unqualified parallel passage.
   const context=exactAt>=0?body.slice(Math.max(0,exactAt-150),exactAt+phrase.length+350):'';
   const grading=d.kind==='tafsir'&&/ضعیف|موضوع|\b(?:weak|fabricated) (?:hadith|report|narration)\b/iu.test(context)?2.5:0;
   const weight=grading+priority*(2+Math.min(7,ps.length)*.4+Math.min(4,useful.length)*.8)/(1+Math.log1p((body.length||0)/600)*.12);
   rows.push({d,phrase,terms:[phrase,...ps],weight});
  }
 }
 return rows.sort((a,b)=>b.weight-a.weight||a.d.id.localeCompare(b.d.id)).slice(0,limit);
}
function directPhrases(index,{question,plan,sourceHints,understood,constraint,language}){
 const specs=[],seen=new Set();const add=(q,kind,w)=>{
  if(!q||q.length>180)return;
  kind=constraint==='all'?(kinds.has(kind)?kind:'all'):constraint;
  for(const variant of [q,canonicalPhrase(q)]){
   const k=kind+'|'+variant;if(seen.has(k))continue;seen.add(k);specs.push({q:variant,kind,w});
  }
 };
 // Original question's translation and independently translated phrases have
 // priority over a speculative answer/locator produced by the search planner.
 for(const q of translationVariants(question))add(q,constraint,1.55);
 for(const q of lexicalVariants(question))add(q,constraint,1.45);
 for(const f of plan.slice(0,3))for(const q of (f.queries||[]).slice(0,2))add(q,f.kind,1.05);
 for(const h of sourceHints.slice(0,3))add(h.query,h.kind,.9);
 for(const q of translationVariants(understood||''))add(q,constraint,1.1);
 const ranked=[];
 for(const spec of specs.slice(0,12)){
  for(const r of phraseMatches(index,spec.q,spec.kind))ranked.push({...r,weight:r.weight*spec.w});
 }
 // Distinct phrases and records; avoid packing many duplicate versions of
 // the same report into the limited context.
 ranked.sort((a,b)=>b.weight-a.weight);
 const ids=new Set(),keys=new Map(),results=[];
 for(const r of ranked){
  if(ids.has(r.d.id)||(keys.get(r.phrase)||0)>=2)continue;ids.add(r.d.id);keys.set(r.phrase,(keys.get(r.phrase)||0)+1);results.push(r);
  if(results.length>=3)break;
 }
 return results;
}
function searchHybrid({index,question,history=[],plan=[],understood='',sourceHints=[],language='roman',limit=12}){
 // Duplicate provider hints must not crowd out independent evidence routes.
 sourceHints=[...new Map(sourceHints.map(h=>[JSON.stringify([h.kind,h.locator||'',h.query||'']),h])).values()];
 const exact=resolveExact(question,index);
 if(exact.requested){
  return {index,exact,evidence:(exact.docs||[exact.doc]).filter(Boolean).slice(0,limit).map(d=>evidenceFor(d,tokenize(question,index.stop),index.stop,language)),diagnostics:{mode:'exact'}};
 }
 const constraint=explicitKind(question);
 const raw=romanQuestion(question).replace(constraint==='quran'?/\b(?:quran|quraan|kuran|koran)\b/gi:constraint==='hadith'?/\b(?:hadith|hadees|hadis)\b/gi:/$^/,' ');
 const allFacets=[];
 // The unconstrained original query is always an independent signal. The
 // planner cannot erase terms or replace the question with an invented answer.
 const variantGroups=queryGroups(question,history).filter(g=>!g.some(t=>['quran','hadith','tafsir'].includes(t)));
 const synonyms=variantGroups.flatMap(g=>g.filter(t=>/^[a-z ]+$/.test(t)).slice(0,7).concat(g.filter(t=>/[\u0600-\u06ff]/u.test(t)).slice(0,3))).slice(0,70);
 const originalQueries=[{text:raw,weight:1}];
 if(synonyms.length)originalQueries.push({text:synonyms.join(' '),weight:.55});
 if(understood)originalQueries.push({text:understood,weight:1.5});
 for(const q of translationVariants(question).slice(0,2))originalQueries.push({text:q,weight:1.5});
 const literalQueries=(language==='en'?[]:lexicalVariants(question)).map(text=>({text,weight:1.3}));
 const lexical=literalQueries.length?fuse(index,literalQueries,constraint):null;
 const original=fuse(index,originalQueries,constraint);
 if(original.ranked.length)allFacets.push({...original,planned:false});
 if(lexical?.ranked.length)allFacets.push({...lexical,planned:true});
 for(const f of plan.slice(0,3)){
  const kind=constraint==='all'?f.kind:constraint;
  const queries=[];
  for(const q of f.queries||[])if(typeof q==='string'&&q.trim()){
   queries.push({text:q,weight:1.15});
   const canonical=canonicalPhrase(q);if(canonical!==q)queries.push({text:canonical,weight:1.1});
  }
  const synonyms=(f.groups||[]).flat();if(synonyms.length)queries.push({text:synonyms.join(' '),weight:.40});
  if(f.boost?.length)queries.push({text:(f.groups||[]).flat().concat(f.boost).join(' '),weight:.25});
  if(!queries.length)continue;
  const found=fuse(index,queries.slice(0,6),kinds.has(kind)?kind:'all');
  if(found.ranked.length)allFacets.push({...found,planned:true});
  // A model's suggested collection is a search preference, not a hard
  // exclusion unless the user explicitly named the collection.
  if(constraint==='all'&&kind!=='all'&&queries.length){
   const broad=fuse(index,queries.slice(0,2),'all');
   if(broad.ranked.length)allFacets.push({...broad,planned:false});
  }
 }
 // Merge independent facets fairly. Keep top documents from the semantic/
 // lexical planner before the raw query's weak Hinglish lexical matches.
 // An all-source query also needs candidates from each relevant collection;
 // small Quran/story/dua libraries otherwise lose to long commentary/hadith.
 if(constraint==='all'){
  const pool=plan.flatMap(f=>(f.queries||[]).slice(0,1).map(q=>({text:q,weight:1.15}))).slice(0,2);if(!pool.length)pool.push({text:understood||raw,weight:1});
  for(const kind of ['quran','story','dua','hadith','tafsir']){
   const kindQueries=kind==='dua'?[...pool,...literalQueries].slice(0,4):pool;
   const ranked=fuse(index,kindQueries,kind);
   if(ranked.ranked.length)allFacets.push({...ranked,planned:false,collection:true});
  }
 }
 const ordered=allFacets.sort((a,b)=>Number(b.planned)-Number(a.planned)||Number(!!a.collection)-Number(!!b.collection));
 const merged=new Map(),bodySeen=new Set(),counts=new Map();
 const preferNative=language==='ur'&&wordingIntent(question,understood);
 const ordinalEvidenceIds=[];
 const comparison=comparisonConcepts(question);
 const add=(d,terms)=>{
  if(!d||merged.size>=limit||merged.has(index.position.get(d.id))||(constraint!=='all'&&d.kind!==constraint))return;
  const docId=index.byId.get(d.id);if(!docId)return;
  const body=d.en||d.ur||d.roman||d.ar||'';
  if(!body.trim()||bodySeen.has(body))return;
  merged.set(index.position.get(d.id),evidenceFor(d,preferNative?[...terms,...queryTokens(question,index.stop)]:terms,index.stop,language,preferNative,comparison));bodySeen.add(body);counts.set(d.kind,(counts.get(d.kind)||0)+1);
 };
 // Hints are an untrusted search route. Read only existing app passages; the
 // model cannot inject an answer or make an absent source a reference.
 // Reserve independent exact role phrases in the source language. The
 // first/last identity must not be replaced by a similar role or one weak
 // report when the corpus contains additional relevant commentary.
 for(const phrase of ordinalIdentityPhrases(question,understood)){
  const groups=constraint==='all'?['tafsir','hadith','quran','story','dua']:[constraint];
  for(const kind of groups){
   const exactHits=phraseMatches(index,phrase,kind,6);
   // A commentary section whose title directly names the requested role
   // should be available before a separately reported narration. Preserve
   // the narration and its grading as independent evidence too.
   if(kind==='tafsir'){
    const heading=r=>['en','ur','roman','ar'].some(k=>typeof r.d[k]==='string'&&(' '+normalize(r.d[k].split('\n')[0])+' ').startsWith(' '+normalize(phrase)+' '));
    exactHits.sort((a,b)=>Number(heading(b))-Number(heading(a))||b.weight-a.weight);
   }
   const hits=exactHits.slice(0,kind==='tafsir'?2:1);
   for(const r of hits){if(ordinalEvidenceIds.length>=4)break;const before=merged.size;add(r.d,r.terms);if(merged.size>before)ordinalEvidenceIds.push(r.d.id);}
   if(ordinalEvidenceIds.length>=4)break;
  }
  if(ordinalEvidenceIds.length>=4)break;
 }
 // Retrieve utterances separately from the surrounding natural-language
 // instruction in the plan. Re-rank only REAL corpus records that contain
 // the utterance AND the requested situation, never the suggested answer.
 if(wordingIntent(question,understood)){
  const phrases=plannedWording(plan,sourceHints),condition=conditionTerms(understood),hits=new Map();
  if(phrases.length&&condition.length){
   for(const phrase of phrases){
    for(const r of phraseMatches(index,phrase,constraint,16)){
     const body=r.d.en||r.d.ur||r.d.roman||r.d.ar||'';
     const score=sourceWordingScore(body,phrases,condition);
     if(score>0&&(!hits.has(r.d.id)||hits.get(r.d.id).score<score))hits.set(r.d.id,{...r,score});
    }
   }
   for(const r of [...hits.values()].sort((a,b)=>b.score-a.score||b.weight-a.weight).slice(0,3))add(r.d,[...r.terms,...condition]);
  }
 }
 // Independently preserve direct utterances tied to the requested situation,
 // even if the planner omitted the actual quoted words.
 if(constraint==='hadith'&&wordingIntent(question,understood)){
  const {terms:condition,timing}=requestedCondition(question,understood),candidates=new Map();
  if(condition.length>=2){
   for(const facet of ordered)for(const [rank,row] of facet.ranked.slice(0,16).entries()){
    const d=index.docs[row.id];if(!d?.en||!sourceAllowed(d))continue;
    const spoken=directUtterances(d.en,condition,timing);
    const maxWords=Math.max(0,...spoken.map(s=>s.split(/\s+/).length));
    if(maxWords<7)continue;
    const score=10-rank*.35+Math.min(maxWords,16)*.15;
    if(!candidates.has(d.id)||candidates.get(d.id).score<score)candidates.set(d.id,{d,score,terms:[...condition,...facet.terms]});
   }
   for(const r of [...candidates.values()].sort((a,b)=>b.score-a.score).slice(0,2))add(r.d,r.terms);
  }
 }
 for(const r of directPhrases(index,{question,plan,sourceHints,understood,constraint,language}))add(r.d,r.terms);
 // Hindi has limited native Quran coverage in the index. Reserve a small
 // independent literal translation route so generic semantic neighbors or
 // an over-specific model plan cannot crowd out the direct Urdu passage.
 if(language==='hi'&&constraint==='quran'){
  const translated=literalQueries.find(q=>/[\u0600-\u06ff]/u.test(q.text)&&q.text.split(' ').length>=2);
  if(translated){const ranked=rankTerms(index,translated.text,'quran',8);for(const [i] of ranked.keyword.slice(0,2))add(index.docs[i],ranked.terms);}
 }
 if(lexical?.ranked.length){
  for(const i of [0,1]){const row=lexical.ranked[i];if(row)add(index.docs[row.id],lexical.terms);}
 }
 // A request for the wording of a supplication should consider the small
 // dedicated dua collection rather than letting long hadith crowd it out.
 if(constraint==='all'&&/\b(?:dua|duaa|duas|supplication|invocation)\b|دعا|दुआ/iu.test(question)){
  const directDua=fuse(index,[{text:question,weight:1.4},...literalQueries], 'dua');
  if(directDua.ranked.length)add(index.docs[directDua.ranked[0].id],directDua.terms);
 }
 // Cross-language hypotheses also search Urdu-only commentary. Limit this
 // route to one verified record and keep original source constraints.
 if(constraint==='all'&&language!=='en'){
  const alternate=sourceHints.concat(plan.flatMap(f=>(f.queries||[]).map(query=>({query}))))
   .flatMap(h=>lexicalVariants(h.query||'')).find(q=>/[\u0600-\u06ff]/u.test(q)&&q.split(' ').length>=3);
  if(alternate){
   const ranked=rankTerms(index,alternate,'tafsir',16);
   const row=ranked.keyword.slice(0,6).find(([i])=>index.docs[i].ur&&!index.docs[i].en);
   if(row)add(index.docs[row[0]],[alternate,...ranked.terms]);
  }
 }
 for(const hint of sourceHints.slice(0,4)){
  if(constraint!=='all'&&hint.kind!=='all'&&hint.kind!==constraint)continue;
  const terms=queryTokens(hint.query||understood||raw,index.stop);
  const m=hint.locator?.match(/^tafsir:(\d+):(\d+)$/);
  const candidates=m?(index.byKind.get('tafsir')||[]).filter(d=>d.surah===+m[1]&&d.ayahs?.includes(+m[2])).slice(0,2):[index.byId.get(hint.locator)];
  for(const d of candidates)add(d,terms);
  if(hint.query){
   const kind=constraint!=='all'?constraint:hint.kind;
   const found=fuse(index,[{text:hint.query,weight:1}],kind||'all');
   // Only the top 1-2 lexical/semantic findings from the hypothesis are added
   // before independent raw and planned evidence, preventing hint takeover.
   for(const row of found.ranked.slice(0,1))add(index.docs[row.id],found.terms);
   if(found.ranked.length)ordered.unshift({...found,planned:true});
  }
 }

 for(let r=0;r<30&&merged.size<limit;r++){
  for(const facet of ordered){
   const row=facet.ranked[r];if(!row||merged.has(row.id)||merged.size>=limit)continue;
   const d=index.docs[row.id],body=d.en||d.ur||d.roman||d.ar||'';
   if(!body.trim()||bodySeen.has(body))continue;
   if(d.kind==='hadith'&&body.length<450&&/same (?:chain|hadith|meaning|words)|as (?:mentioned|narrated|reported) (?:above|before)/i.test(body))continue;
   // An LSA-only neighbor can be useful, but weak similarity is not evidence.
   if(!row.lex&&row.sem<.32)continue;
   const c=counts.get(d.kind)||0;
   if(constraint==='all'&&c>=Math.ceil(limit*.8)&&ordered.length>1)continue;
   merged.set(row.id,evidenceFor(d,preferNative?[...facet.terms,...queryTokens(question,index.stop)]:facet.terms,index.stop,language,preferNative,comparison));bodySeen.add(body);counts.set(d.kind,c+1);
  }
 }
 return {index,exact,evidence:[...merged.values()],diagnostics:{mode:'hybrid',facets:ordered.length,keywordAndSemantic:true,ordinalEvidenceIds}};
}
module.exports={VERSION,loadHybridIndex,searchHybrid,rankTerms,tokenize,stem,explicitKind,resolveExact,evidenceFor,phraseMatches};
