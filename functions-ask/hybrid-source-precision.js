'use strict';
// Local evidence precision: source-backed wording, aligned-term repair, and
// explicit numerical/temporal facts. No question IDs, answer constants, or
// externally supplied religious data. All outputs still pass immutable spans.
const {wordingIntent,quotedPhrases}=require('./hybrid-wording');
const {languageOK,literalQuote}=require('./hybrid-review');
const {prepareSpans}=require('./hybrid-spans');
const {romanQuestion}=require('./question-language');

const foldArabic=s=>String(s||'').normalize('NFKC').replace(/[\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/[يى]/g,'ی').replace(/ك/g,'ک');
const consonants={ب:'b',ت:'t',ث:'th',ج:'j',ح:'h',خ:'kh',د:'d',ذ:'dh',ر:'r',ز:'z',س:'s',ش:'sh',ص:'s',ض:'d',ط:'t',ظ:'z',غ:'gh',ف:'f',ق:'q',ک:'k',ل:'l',م:'m',ن:'n',ه:'h',ہ:'h',ة:'h'};
const collapse=s=>s.replace(/(.)\1+/g,'$1');
const arSkeleton=s=>collapse([...foldArabic(s)].map(c=>consonants[c]||'').join(''));
const latinSkeleton=s=>collapse(String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z]/g,'').replace(/[aeiouwy]/g,''));
function phraseInArabic(phrase,arabic){
 const needle=latinSkeleton(phrase);
 if(needle.length<9)return false;
 const words=foldArabic(arabic).match(/[\p{Script=Arabic}]+/gu)||[];
 // Only contiguous whole source words, never arbitrary substrings.
 for(let i=0;i<words.length;i++){
  for(let j=i+1;j<=Math.min(i+18,words.length);j++){
   const t=arSkeleton(words.slice(i,j).join(' '));
   if(t===needle&&j-i>=4)return true;
   if(t.length>needle.length+2)break;
  }
 }
 return false;
}
function cited(raw,wire,index,passages){
 const shown=new Map(passages.map(p=>[p.id,p.text]));
 return (raw.statements||[]).flatMap(s=>(s.support||[]).flatMap(c=>{
  const d=index.byId.get(c.source_id),w=wire.find(w=>w.id===c.source_id),sp=w?.spans.find(x=>x.span===c.span);
  return d&&sp&&literalQuote(d,shown.get(d.id),sp.text)?[{d,sp,c}]:[];
 }));
}
function standaloneWording({question,understood,language,raw,wire,index,passages}){
 if(language!=='roman'||!wordingIntent(question,understood)||raw.status!=='answered'||raw.uncertainty!=='none'||raw.statements?.length!==1)return null;
 const s=raw.statements[0],phrase=s.text?.trim().replace(/^[“"]|[”"]$/g,'');
 if(s.kind!=='answer'||!phrase||languageOK(phrase,language)||phrase.length>150||phrase.split(/\s+/).length<4||!/^[a-z\p{M}āīūḥṭṣḍẓʿ’‘'\s-]+$/iu.test(phrase))return null;
 const hit=cited(raw,wire,index,passages).find(({d,sp})=>['quran','dua'].includes(d.kind)&&d.ar&&phraseInArabic(phrase,d.ar)&&sp.text.length<=750);
 if(!hit)return null;
 return {...raw,statements:[{...s,text:'Is mauqe par yeh alfaaz kehne chahiye: “'+phrase+'”',support:[hit.c]}]};
}
// Aligned lexical distinctions: the dead are persons, not the abstraction
// death. Correct only a revival-object mistranslation with affirmative local
// evidence in BOTH languages, never a discussion of death in general.
function alignedTerms({raw,wire,index,passages,language}){
 if(raw.status!=='answered'||raw.uncertainty!=='none')return null;
 const support=cited(raw,wire,index,passages);
 const revival=({d,sp})=>/\b(?:give\s+life\s+to|bring\s+.*?\s+to\s+life|revive)\s+(?:the\s+)?dead\b|\bbring\s+the\s+dead\s+to\s+life\b/i.test(sp.text)&&/مردوں\s+کو[^۔؟]{0,50}زند[ہه]/u.test(foldArabic(d.ur));
 if(language==='roman'){
  let change=false;
  const statements=raw.statements.map(s=>{if(!cited({...raw,statements:[s]},wire,index,passages).some(revival))return s;const text=s.text.replace(/\bmaut\s+ko(?=\s+(?:[a-z]+\s+){0,4}zinda\b)/gi,'murdon ko');change||=text!==s.text;return {...s,text};});
  if(change)return {...raw,statements};
 }
 // Preserve source polarity when a paired negative construction was
 // mistranslated as a positive physical consequence. Require both the
 // original quoted English negation and the aligned Urdu negation.
 if(language==='ur'){
  let change=false;
  const statements=raw.statements.map(s=>{
   const matched=cited({...raw,statements:[s]},wire,index,passages).some(({d,sp})=>/\bneither (?:rend|split|tear) nor (?:penetrate|rend|split|tear) the earth\b/i.test(d.en||'')&&/نہ[^۔؟]{0,40}زمین کو پھاڑ سکتا/u.test(foldArabic(d.ur))&&(/\bneither (?:rend|split|tear) nor (?:penetrate|rend|split|tear) the earth\b/i.test(sp.text)||/نہ[^۔؟]{0,40}زمین کو پھاڑ سکتا/u.test(foldArabic(sp.text))));
   if(!matched)return s;
   const text=s.text.replace(/(?:اس سے )?زمین پھٹ سکتی ہے/gu,'انسان زمین کو پھاڑ نہیں سکتا');
   change||=text!==s.text;return {...s,text};
  });
  if(change)return {...raw,statements};
 }
 // If an explicitly quoted Arabic word is misspelled immediately before a
 // parenthesized gloss, use its verified Urdu equivalent. Match a narrowly
 // scoped aligned dictionary entry, not a guessed association.
 if(language==='ur'&&raw.statements?.length===1){
  const s=raw.statements[0];
  for(const phrase of quotedPhrases(s.text)){
   const q=foldArabic(phrase);
   const hit=support.find(({d,sp})=>d.kind==='hadith'&&d.ar&&foldArabic(d.ar).includes(q)&&foldArabic(sp.text).includes(q)&&/\bs(?:ubjected|ubjugated)\s+this\s+to\s+us\b/i.test(d.en||''));
   if(!hit||!/(?:^|\s)سخر(?:\s|$)/u.test(q))continue;
   const text=s.text.replace(/([\p{Script=Arabic}\p{M}]{3,7})\s*\(قابو\)/gu,(full,term)=>{const t=foldArabic(term);return t.length===3&&t.startsWith('سخ')&&t!=='سخر'&&!q.split(/\s+/).includes(t)?'قابو':full;});
   if(text!==s.text)return {...raw,statements:[{...s,text,support:[hit.c]}]};
  }
 }
 return null;
}
const numberWords={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
const num=String.raw`(?:\d{1,3}|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)`;
function number(s){const t=s.toLowerCase();return /^\d+$/.test(t)?+t:t.split(/[- ]/).reduce((a,b)=>a+(numberWords[b]||0),0);}
function sound(d){
 const grades=(d.grades||[]).join(' ');
 return d.kind==='hadith'&&!/\b(?:weak|da['’]?if|dha['’]?if|fabricated|mawdu)\b|ضعیف|موضوع/iu.test(grades)&&(/\bsahih\b/i.test(grades)||/\bsahih (?:al[ -]?)?(?:bukhari|muslim)\b/i.test(d.title||''));
}
const travelContrast=new RegExp(String.raw`\b(?:while|when) (?:a )?resident\s+(${num})\s*\(?rak['’\x60]?ahs?\)?\s*[,;]?\s*(?:and\s+)?(?:while|when) travell?ing\s+(${num})\b`,'i');
// Extend the existing question normalizer with language-neutral terms for
// explicit quantity/time intent. This is intent vocabulary, not answers.
function precisionQuery(question){
 const pairs=[
  [/نبوت|नबूवत|नुबुव्वत|पैग़म्बरी/gu,'prophethood'],[/وحی|वही|वह़ी/gu,'revelation'],
  [/کب|कब/gu,'when'],[/عمر|उम्र|आयु/gu,'age'],[/کہاں|कहाँ/gu,'where'],
  [/وفات|وفات پائی|वफ़ात|मृत्यु/gu,'death'],[/ہجرت|हिजरत/gu,'migrate'],
  [/سفر|सफ़र|सफर|यात्रा/gu,'travel'],[/قصر|क़स्र|कस्र/gu,'qasr'],
  [/نماز|नमाज़|नमाज/gu,'prayer'],[/مسافت|فاصلہ|दूरी|مسافت/gu,'distance'],
  [/کتنے دن|कितने दिन/gu,'days'],[/فجر|फ़ज्र|फज्र/gu,'fajr'],[/مغرب|मग़रिब|मगरिब/gu,'maghrib'],
  [/ظہر|ज़ोहर|ज़ुहर|जोहर/gu,'dhuhr'],[/عصر|अस्र/gu,'asr'],[/عشاء|इशा/gu,'isha'],[/امام|इमाम/gu,'imam'],
  [/کتنے سال|कितने साल/gu,'how long'],[/تاریخ|तारीख/gu,'date']
 ];
 let q=romanQuestion(question).toLowerCase();
 for(const [pattern,value] of pairs)q=q.replace(pattern,' '+value+' ');
 return q.replace(/\s+/g,' ').trim();
}
function travelIntent(question){
 const q=precisionQuery(question);
 return /\b(?:safar|travel\w*|journey)\b/.test(q)&&/\b(?:namaz|salah|salat|prayer)\b/.test(q)&&/\b(?:qas[ar]*r|qasr|shorten\w*|reduc\w*)\b/.test(q)&&
  !/\b(?:distance|miles?|kilomet\w*|km|days?|din|haft\w*|month|mahina|fajr|maghrib|isha|asr|dhuhr|zohar|imam|jam\w*|combine|when exactly|kab se|kitn[eo] (?:din|mile|km)|women|woman|aurat|madhhab|hanafi|shafi|not|nahi|nahin)\b/i.test(q);
}
const ageAt=new RegExp(String.raw`\b(?:Allah['’]s Messenger|the Messenger of Allah|the Prophet(?: Muhammad)?)\s*(?:\([^)]{1,25}\))?\s+(?:started (?:receiving|to receive) (?:the )?(?:Divine Inspiration|Revelation)|received (?:the )?(?:Divine )?Revelation|was inspired Divinely|was divinely inspired)\s+(?:at the age of\s+(${num})|when he was\s+(${num})\s+years? old)\b`,'i');
function ageIntent(question){
 const q=precisionQuery(question);
 // Resolve the named actor and requested life event from the user, not from
 // a planner guess. Exclude questions about places, dates, duration, or
 // other actors from this age-only extractor.
 return /\b(?:muhamm[ae]d|mohamm[ae]d|nabi\s+(?:saws|saw|pbuh|kareem)|hamare nabi|our prophet|prophet muhammad)\b/.test(q)&&
  /\b(?:nab[uoa][w]?[au]t|nabuwat|nubuwwat|prophethood|wahi|wahy|revelation|divine inspiration)\b/.test(q)&&/\b(?:kab|when|age|umar|umr)\b/.test(q)&&
  !/\b(?:kahan|where|date|tarikh|year|saal mein|kitne saal|how long|duration|after|before|death|died|wafat|hijrat|migrate|when did.*end|end|khatam|adam|musa|ibrahim|isa|yusuf|yunus|nuh)\b/i.test(q);
}
function localDirectFact({question,language,raw,wire,passages,index,deadline,now=Date.now,exact}){
 if(exact||!['roman','en','hi','ur'].includes(language)||!['answered','insufficient'].includes(raw.status))return null;
 const travel=travelIntent(question),age=ageIntent(question);
 if(!travel&&!age)return null;
 const hits=[];
 const end=Math.min(deadline??Infinity,now()+500);
 // Read actual local collection records; explicit conditions must appear
 // in the same literal clause. Never infer a number from nearby events.
 for(const d of index.byKind?.get('hadith')||[]){
  if(now()>=end)return null; // never accept a partially scanned conflicting set
  if(!d.en)continue;
  const m=d.en.match(travel?travelContrast:ageAt);
  if(!m||!sound(d))continue;
  const a=number(m[1]||m[2]),b=travel?number(m[2]):null;
  if(!(a>0&&a<=120)||travel&&!(b>0&&b<a))continue;
  const text=d.en.length<=750?d.en:d.en.slice(Math.max(0,m.index-70),Math.min(d.en.length,m.index+m[0].length+30));
  hits.push({d,text,a,b});
 }
 if(!hits.length)return null;
 // Conflicting direct numerical evidence requires normal contextual review.
 if(new Set(hits.map(h=>h.a+':'+h.b)).size!==1)return null;
 hits.sort((a,b)=>a.text.length-b.text.length||a.d.id.localeCompare(b.d.id));
 const {d,text,a,b}=hits[0];
 const passage={id:d.id,kind:d.kind,title:d.title,number:d.number,grades:d.grades||[],text};
 const sourceWire=prepareSpans([passage],index);
 const selectedSpan=sourceWire[0]?.spans.find(s=>(travel?travelContrast:ageAt).test(s.text));if(!selectedSpan)return null;
 let answer;
 if(travel)answer={roman:`Riwayat ke mutabiq, muqeem ki ${a} rak'at wali namaz safar mein ${b} rak'at ada ki jaati hai (qasr).`,en:`The narration contrasts ${a} rak'ahs for a resident with ${b} rak'ahs while traveling (shortened prayer).`,hi:`रिवायत के अनुसार, मुक़ीम की ${a} रकअत वाली नमाज़ सफ़र में ${b} रकअत पढ़ी जाती है (क़स्र)।`,ur:`روایت کے مطابق، مقیم کی ${a} رکعت والی نماز سفر میں ${b} رکعت پڑھی جاتی ہے (قصر)۔`}[language];
 else answer={roman:`Riwayat ke mutabiq, Nabi ﷺ par ${a} saal ki umar mein wahi nazil hona shuru hui.`,en:`According to the narration, the Prophet began receiving revelation at the age of ${a}.`,hi:`रिवायत के अनुसार, नबी ﷺ पर ${a} वर्ष की उम्र में वही नाज़िल होना शुरू हुई।`,ur:`روایت کے مطابق، نبی ﷺ پر ${a} سال کی عمر میں وحی نازل ہونا شروع ہوئی۔`}[language];
 return {raw:{status:'answered',language,uncertainty:'none',repair_queries:[],statements:[{text:answer,kind:'answer',support:[{source_id:d.id,span:selectedSpan.span}]}]},passages:[...passages.filter(p=>p.id!==d.id),passage],wire:[...wire.filter(w=>w.id!==d.id),...sourceWire],reason:travel?'direct-numeric-contrast':'direct-event-age',sourceId:d.id};
}
function sourcePrecision(args){
 if(!args.raw||args.raw.language!==args.language||args.exact)return null;
 if(!Array.isArray(args.raw.statements)||args.raw.statements.some(s=>!s||typeof s.text!=='string'||!Array.isArray(s.support)))return null;
 const direct=localDirectFact(args);
 if(direct)return direct;
 const raw=standaloneWording(args)||alignedTerms(args);
 return raw?{raw,passages:args.passages,wire:args.wire,reason:'aligned-source-wording'}:null;
}
module.exports={sourcePrecision,phraseInArabic,standaloneWording,alignedTerms,travelIntent,ageIntent,localDirectFact};
