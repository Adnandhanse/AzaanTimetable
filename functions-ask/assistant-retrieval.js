'use strict';
const {normalize,excerpt}=require('./core');
const {romanQuestion}=require('./question-language');
const {focusQuestion}=require('./question-focus');
const {tokens}=require('./quick-answer');

const reviewed=require('./quick_answers.json').facts;
const indexes=new WeakMap();
const stop=new Set('a an the is are was were what who how many does do did can could please tell explain about me my i you your in on of to for and or it this that have has hain hai tha thi kya ka ki ke ko se mein me mujhe batao btao kitni kitne kitna isme usme alaisalam alaihis salam alaihissalam hazrat number reference exact give why where when teaching teachings teach say says said ruling hukm s not no should would we our us they their them he she his her had be been being am being must was were related regarding happened happen step steps by kaise kese karu karoon karein karna krna kab kb mili mila mile milti hoga hogi hua hui wo woh kahn kahan kahaan kaha huwe hue hamare aap ap saws sawas bare baare baarey mutalliq related bata dena samjhao pehle phele before after baad aur also or and k kaun hoti hote hota hotay bolte kehte kehtey wali wale walla jana jaati jati dinon'.split(' '));
const groups=[
 ['birth','born','paida','paidaish','janm','birthplace','پیدائش','پیدا','जन्म'],
 ['tafsir','tafseer','tafsیر','تفسیر','तफ़सीर','तफसीर','commentary'],
 ['namaz','namaaz','namaj','namaze','namazein','namazen','salah','salaah','salat','prayer','prayers','نماز','نمازیں','صلاة'],
 ['rakat','rakaat','rakatain','rakate','rakatein','rakaatein','rakah','rakahs','rakats','rak','رکعت','رکعات','ركعة','ركعات'],
 ['farz','fard','obligatory','فرض'],['sunnat','sunnah','supererogatory','voluntary','سنت'],
 ['biwi','biwiyan','biwiyaan','biwiyon','wife','wives','begum','spouse','spouses','بیوی','بیویاں','بیویوں','زوجة','زوجات','أزواج','أمهات المؤمنين'],['walida','mother','maa','ammi','والدہ'],['walid','father','baap','abba','abbu','pita','والد','ابا'],
 ['ibrahim','ibraheem','abraham','ابراہیم'],['isa','jesus','عیسی'],['musa','moses','موسی'],['nuh','noah','نوح'],
 ['adam','آدم'],['idris','ادریس'],['hud','ہود'],['salih','saleh','صالح'],['lut','lot','لوط'],
 ['ismail','ishmael','اسماعیل'],['ishaq','isaac','اسحاق'],['yaqub','jacob','یعقوب'],['ayyub','job','ایوب'],
 ['shuayb','shuaib','شعیب'],['harun','aaron','ہارون'],['dhulkifl','ذوالکفل'],['dawud','david','داود'],
 ['sulayman','solomon','سلیمان'],['ilyas','elijah','الیاس'],['alyasa','elisha','الیسع'],['zakariya','zechariah','zachariah','زکریا'],['yahya','john','یحیی'],
 ['yunus','jonah','یونس'],['yusuf','joseph','یوسف'],['maryam','mary','مریم'],['hajar','hagar','hajra','ہاجرہ'],
 ['sarah','sara','سارہ'],['muhammad','mohammad','محمد'],['fajr','fajar','fazr','فجر'],['zuhr','dhuhr','zohar','zohur','zuhur','duhr','zuhar','noon','ظهر','الظهر','ظہر'],['asr','asar','afternoon','عصر','العصر'],['maghrib','magrib','sunset','مغرب','المغرب'],
 ['wuzu','wazu','wudoo','wudu','wudhu','ablution','وضو'],['toot','tut','tootta','break','invalidate','invalidates','invalidated','nullify','ٹوٹ'],
 ['chhoona','chhuna','chhune','choone','touch','touched','touches','touching','contact','چھونا'],['haath','hath','hand','hands','ہاتھ'],
 ['uthana','uthane','uthate','raise','raising','raised','اٹھانا'],['baandhna','bandhna','baandhne','fold','folding','placed','باندھنا'],
 ['ungli','finger','forefinger','انگلی'],['harkat','hilana','hilane','move','moving','motion','حرکت'],
 ['roza','roze','fast','fasting','روزہ'],['dua','duaa','supplication','invocation','دعا'],
 ['nabuwwat','nabuwat','nabuat','nabuat','naboowat','prophethood','commissioned','appointed','divine inspiration','revelation','نبوت'],
 ['umar','umr','age','old','عمر'],
 ['quran','kuran','quraan','koran','قرآن'],['hadees','hadis','hadith','narration','حدیث'],
 ['tarika','tariqa','tariqah','tareeqa','tareqa','tarikaa','method','perform','procedure','طریقہ'],['qaza','missed','قضا'],
 ['hanafi','hanfi','حنفی'],['shafii','shafi','shafie','shafii','شافعی'],['maliki','مالکی'],['hanbali','حنبلی'],
 ['ikhtilaf','differences','difference','madhhab','schools','مسلک'],['nam','naam','name','نام'],
 ['kitni','kitne','kitna','count','many','کتنی'],['aakhri','akhri','akhiri','last','final','seal','khatam','آخری','آخر','آخرين'],
 ['nabi','nabee','prophet','prophets','apostle','messenger','anbiya','paigambar','نبی'],['patience','sabr','صبر'],['parents','parent','walidain','والدین'],
 ['kindness','kind','good','ihsan','neki','احسان'],['neighbour','neighbor','neighbours','neighbors','padosi','پڑوسی'],
 ['sleep','sleeping','bed','bedtime','sone','sona','سونے'],['prison','prisoners','prisonmates','imprisoned','jail','qaid','قید'],
 ['zakat','zakah','زکات','زکوۃ'],['charity','sadaqa','sadaqah','صدقة'],['qibla','direction','قبلہ'],
 ['gussa','gusse','ghussa','ghusse','anger','angry','rage','غصہ'],
 ['jhoot','jhut','jhooth','lie','lies','lying','falsehood','جھوٹ'],
 ['sach','truth','truthful','honesty','honest','سچ'],
 ['maaf','maafi','forgive','forgiveness','pardon','معاف'],
 ['rizq','rozi','provision','sustenance','livelihood','رزق'],
 ['huqooq','haqooq','rights','duties','respect','kindness','kind','dutiful','obedience','treatment','good','حقوق'],
 ['bachay','bachche','bache','children','child','بچے'],
 ['first','pehli','pehla','eldest','oldest','أول','اول'],['khalifa','khilfa','khulafa','caliph','caliphs','khilafat','khilafah','caliphate'],['beta','bete','son','sons','بیٹا'],['beti','betiyan','daughter','daughters','بیٹی'],
 ['salam','salaam','greeting','greetings','سلام'],
 ['khana','khaana','eating','eat','food','کھانا'],
 ['pillar','pillars','pilar','pilars','arkan','arkaan','sutoon','principles','ارکان','स्तंभ'],
 ['night','raat','رات','रात'],['tahajjud','tahajud','tehajjud','تہجد','तहज्जुद'],
 ['isha','esha','ishaa','عشاء','العشاء','इशा'],['day','daily','din','roz','rozana','دن','दिन'],
 ['faith','iman','eemaan','ईमान','ایمان'],['hajj','pilgrimage','حج','हज'],
 ['repentance','tauba','tawbah','toba','repent','توبہ','तौबा'],['death','maut','died','وفات','मौत'],
 ['marriage','nikah','nikaah','married','marry','شادی','निकाह'],
 ['inheritance','meeras','mirath','وراثت','विरासत'],
 ['control','restrain','restraining','suppress','repress','قابو']
].map(g=>[...new Set(g.map(normalize))]);
const dictionary=new Map(groups.flatMap(g=>g.map(t=>[t,g])));
function near(a,b){if(a.length<5||Math.abs(a.length-b.length)>1)return false;let i=0,j=0,n=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;}else{if(++n>1)return false;if(a.length>=b.length)i++;if(b.length>=a.length)j++;}}return n+(a.length-i)+(b.length-j)<=1;}
function queryGroups(question,history=[]){
 const focused=focusQuestion(question,history);
 const words=focused.query.split(' ').filter(w=>w.length>1&&!stop.has(w));
 const result=[];
 for(const w of words){
  let g=dictionary.get(w);
  if(!g&&/^[a-z]+$/.test(w)){
   const matches=[...new Set([...dictionary.keys()].filter(t=>near(w,t)).map(t=>dictionary.get(t)))];
   if(matches.length===1)g=matches[0];
  }
  g=g||[w];if(!result.some(r=>r===g||r[0]===g[0]))result.push(g);
 }
 // Request-format words need not appear verbatim in scripture. A person
 // asking for a method still needs the subject's relevant evidence.
 const content=result.filter(g=>!['tarika','nam','kitni'].includes(g[0]));
 return (content.length?content:result).slice(0,12);
}
function corpusIndex(docs){
 if(indexes.has(docs))return indexes.get(docs);
 const all=docs.filter(d=>['quran','hadith','tafsir','story','dua'].includes(d.kind));
 const byId=new Map(all.map(d=>[d.id,d]));
 // Construct once per warm instance, not once per question. Postings preserve
 // the old whole-word matching and frequency scoring without scanning every
 // multilingual document for each query term.
 const postings=new Map(),byKind=new Map();
 for(const doc of all){
  if(!byKind.has(doc.kind))byKind.set(doc.kind,[]);byKind.get(doc.kind).push(doc);
  for(const token of new Set(doc.normalized.trim().split(/\s+/u))){
   if(!postings.has(token))postings.set(token,[]);postings.get(token).push(doc);
  }
 }
 const index={all,byId,postings,byKind,stages:new WeakMap()};indexes.set(docs,index);return index;
}
function exactLookup(question,index){
 const q=romanQuestion(question).toLowerCase().replace(/[٠-٩۰-۹०-९]/g,c=>{const n=c.charCodeAt(0);return String(n-(n>=2406?2406:n>=1776?1776:1632));});
 const taf=q.match(/(?:tafsir|tafseer|تفسیر|तफसीर).*?(\d{1,3})\s*[:/]\s*(\d{1,3})/u);
 if(taf){const docs=(index.byKind.get('tafsir')||[]).filter(d=>d.surah===Number(taf[1])&&d.ayahs.includes(Number(taf[2])));return {requested:true,doc:docs[0],docs};}
 const verse=q.match(/(?:quran|قرآن|surah|سورہ|सूरह)\s*(?:[^\d\n]{0,25})?(\d{1,3})\s*[:/]\s*(\d{1,3})/u);
 if(verse){const id=`quran:${Number(verse[1])}:${Number(verse[2])}`;return {requested:true,doc:index.byId.get(id),id};}
 const books={bukhari:/(bukhari|bukhaari|buskhari|bukhri|بخاری|बुखारी|बुख़ारी)/u,muslim:/(muslim|مسلم|मुस्लिम)/u,abudawud:/(abu\s*daw[ou]+d|ابو داود)/u,tirmidhi:/(tirmidhi|ترمذی)/u,nasai:/(nasai|نسائی)/u,ibnmajah:/(ibn\s*majah|ابن ماجہ)/u,ahmed:/(?:musnad\s+ahmad|musnad\s+ahmed|مسند احمد)/u,darimi:/(?:darimi|دارمی)/u,malik:/(?:muwatta\s+malik|موطا مالک)/u};
 for(const [book,re] of Object.entries(books)){
  const m=q.match(re);if(!m)continue;
  const n=q.slice(m.index+m[0].length).match(/^[\s#:(-]*(?:(?:hadith|hadees|number|no|reference|حدیث|نمبر)\s*[#.:]?\s*){0,3}(\d{1,6})([a-z])?\b/u);
  if(n){const id=`hadith:${book}:${Number(n[1])}${n[2]||''}`;return {requested:true,doc:index.byId.get(id),id};}
 }
 return {requested:false,wantsExact:/(?:exact|precise|sahi|saheeh|حوالہ|حوالا|सटीक|हवाला).*(?:reference|hadith|hadees|حوال|حدیث|हदीस)|(?:exact reference|حوالہ|सटीक संदर्भ)/iu.test(question)};
}
function retrieveEvidence(question,history,docs,expand=true){
 const index=corpusIndex(docs),exact=exactLookup(question,index),terms=queryGroups(question,history),matches=[];
 const flatTerms=terms.flat();
  const ablution=terms.some(g=>g.includes('wuzu'))&&/tarika|tariqa|tareeqa|method|perform|kaise|how|طریق|तरी/iu.test(focusQuestion(question,history).query);
 const procedural=terms.some(g=>g.includes('prayer'))&&/tarika|tariqa|tareeqa|tareqa|method|perform|step|kaise|how.*(?:pray|salah)|طریق|तरी/iu.test(focusQuestion(question,history).query);
 if(exact.doc)for(const doc of (exact.docs||[exact.doc]))matches.push({doc,score:1e6,terms:flatTerms});
 if(!exact.requested){
  const frequencies=new Array(terms.length).fill(0);
  const domain=g=>g.includes('quran')||g.includes('hadith')||g.includes('dua')||g.includes('tafsir');
  const candidatesByDoc=new Map();
  for(let i=0;i<terms.length;i++){
   const g=terms[i],hits=new Set();
   for(const term of g)for(const doc of index.postings.get(term)||[])hits.add(doc);
   const kind=g.includes('quran')?'quran':g.includes('hadith')?'hadith':g.includes('dua')?'dua':g.includes('tafsir')?'tafsir':null;
   if(kind)for(const doc of index.byKind.get(kind)||[])hits.add(doc);
   frequencies[i]=hits.size;
   for(const doc of hits){if(!candidatesByDoc.has(doc))candidatesByDoc.set(doc,[]);candidatesByDoc.get(doc).push(i);}
  }
  const useful=terms.map((g,i)=>frequencies[i]&&!domain(g)?i:-1).filter(i=>i>=0);
  const strong=new Set(['adam','idris','hud','salih','lut','ismail','ishaq','yaqub','ayyub','shuayb','harun','dhulkifl','dawud','sulayman','ilyas','alyasa','zakariya','yahya','fajr','ibrahim','musa','isa','nuh','yunus','yusuf','nabuwwat','parents','biwi','zuhr','asr','maghrib','isha','haath','ungli','wuzu','roza','sleep','prison','zakat']);
  const required=useful.filter(i=>strong.has(terms[i][0]));
  const threshold=Math.min(2,useful.length);
  const broadSubject=terms.length===1&&terms[0].includes('prayer');
  const reviewedBoost=new Map();
  // Reuse the existing reviewed knowledge set as evidence anchors across
  // paraphrases, without turning the whole assistant into a fixed FAQ router.
  for(const fact of reviewed){
   const text=` ${normalize([fact.answer,...Object.values(fact.answers||{}),...(fact.questions||[])].join(' '))} `;
   const found=useful.filter(i=>terms[i].some(t=>text.includes(` ${t} `)));
   if(required.some(i=>!found.includes(i))||found.length<Math.max(2,threshold))continue;
   for(const hit of fact.hits||[])reviewedBoost.set(hit.id,Math.max(reviewedBoost.get(hit.id)||0,found.length*18));
  }
  if(threshold)for(const [doc,matched] of candidatesByDoc){
   if(matched.filter(i=>useful.includes(i)).length<threshold||required.some(i=>!matched.includes(i)))continue;
   const body=doc.kind==='hadith'?` ${normalize(doc.en||doc.ur||doc.roman||doc.ar||'')} `:'';
   // Bibliographic cross-references are not a standalone Hadith answer.
   if(doc.kind==='hadith'&&(doc.en||'').length<450&&/same (?:chain|hadith|meaning|words)|chain of transmitters|as (?:mentioned|narrated|reported) (?:above|before)/i.test(doc.en||''))continue;
   if(doc.kind==='hadith'&&(body.length<60||required.some(i=>!terms[i].some(t=>body.includes(` ${t} `)))))continue;
   let score=matched.reduce((n,i)=>n+(domain(terms[i])?.5:1+Math.log((index.all.length+1)/(frequencies[i]+1))),0);
   score+=reviewedBoost.get(doc.id)||0;
   const definition=/\b(?:kya|matlab|meaning|define|what)\b/i.test(question);
   if(definition&&doc.kind==='hadith') {
    if(/obligatory|enjoined|obligation|duty|consists|means|pillars|five.*(?:things|principles)/i.test(doc.en||''))score+=8;
    if(terms.some(g=>g.includes('zakat'))&&/rich.*poor|wealthy.*poor|poor.*rich/i.test(doc.en||''))score+=16;
   }
   if(broadSubject&&doc.kind==='hadith'&&/prayer|salat/i.test(doc.context||''))score+=3;
   if(procedural&&doc.kind==='hadith') {
    const stages=[/qibla/i,/takbir|allahu akbar/i,/recit/i,/bow|ruku/i,/prostrat|sujud/i,/sit|sitting/i];
    let covered=index.stages.get(doc);
    if(covered===undefined){covered=stages.filter(re=>re.test(doc.en||'')).length;index.stages.set(doc,covered);}
    if(covered>=3)score+=covered*6;
   }
   if(terms.some(g=>g.includes('dua'))&&doc.kind==='dua')score+=5;
   if(doc.kind==='dua'&&terms.some(g=>g.includes('sleep'))&&/sleep|bed/i.test(doc.chapter||''))score+=20;
   if(doc.kind==='dua'&&/before|pehle/i.test(question)&&/before/i.test(doc.chapter||''))score+=6;
   if(terms.some(g=>g.includes('parents'))) {
    if(/parents be sacrificed|parents.*ransom|father and mother.*sacrificed/i.test(doc.en||''))score-=25;
    if(/(?:kind|good|dutiful|obey|honou?r|treat)/i.test(doc.en||''))score+=4;
   }
   const asksGrade=/grade|authentic|sahih|saheeh|zaeef|daif|ضعیف|صحیح/iu.test(question);
   if(doc.kind==='hadith'&&!asksGrade){
    const gs=(doc.grades||[]).join(' ');
    if(['bukhari','muslim'].includes(doc.book))score+=4;
    else if(/daif|weak|fabricated|mawdu|ضعیف/iu.test(gs+' '+(doc.en||'')))score-=25;
   }
   if(ablution){if(doc.kind==='quran'&&doc.surah===5&&doc.number===6)score+=100; if(doc.kind==='hadith'&&/wash/i.test(doc.en||'')&&/face/i.test(doc.en||'')&&/feet/i.test(doc.en||''))score+=40;}
    if(terms.some(g=>g.includes('caliphate'))&&/abu bakr/i.test(doc.en||'')&&/umar/i.test(doc.en||'')&&/uthman/i.test(doc.en||'')&&/\bali\b/i.test(doc.en||''))score+=80;
    if(terms.some(g=>g.includes('caliphate'))&&/abu bakr/i.test(doc.en||'')&&/umar/i.test(doc.en||'')&&/uthman/i.test(doc.en||'')&&/\bali\b/i.test(doc.en||'')&&/khilafah|caliphate/i.test(doc.en||''))score+=400;
    if(doc.kind==='tafsir'&&!terms.some(g=>g.includes('tafsir')))score-=18;
   
   
   if(doc.kind==='story'&&terms.some(g=>g.includes(doc.storyId)))score+=3;
   if(terms.some(g=>g.includes('prophethood'))&&/\b(?:kab|kb|when|age|umar|umr)\b/i.test(question)&&doc.kind==='hadith'&&/(?:at (?:the )?age of|when he was|reached the age of)/i.test(doc.en||''))score+=45;
   const prophetAliases={ismail:'ishmael',ishaq:'isaac',yaqub:'jacob',ayyub:'job',harun:'aaron',dawud:'david',sulayman:'solomon',ilyas:'elijah',alyasa:'elisha',zakariya:'zechariah',yahya:'john',ibrahim:'abraham',musa:'moses',isa:'jesus',nuh:'noah',yunus:'jonah',yusuf:'joseph'};
   for(const i of required){const preferred=prophetAliases[terms[i][0]];
    if(preferred&&doc.normalized.includes(` ${preferred} `))score+=5;
   }
   matches.push({doc,score,terms:flatTerms});
  }
 }
 matches.sort((a,b)=>b.score-a.score||(exact.doc?.kind==='tafsir'?((a.doc.edition?.startsWith('en')?0:1)-(b.doc.edition?.startsWith('en')?0:1)||a.doc.part-b.doc.part):a.doc.normalized.length-b.doc.normalized.length));
 const counts=new Map();const shortlist=exact.requested?matches:matches.filter(x=>{const k=x.doc.kind,n=counts.get(k)||0;if(n>=80)return false;counts.set(k,n+1);return true;});
 const seen=new Set();const unique=shortlist.filter(x=>{const key=normalize(x.doc.en||x.doc.ur||x.doc.roman||x.doc.ar||'');if(seen.has(key))return false;seen.add(key);return true;});
 // Avoid letting near-identical narrations crowd every other relevant source
 // type out of the evidence window. Generation still decides what to cite.
 const hadithOnly=terms.some(g=>g.includes('hadith'))&&!terms.some(g=>g.includes('quran'))&&!/compare|comparison|muqabla/i.test(question);
 const tafsirOnly=terms.some(g=>g.includes('tafsir'));
 const candidates=(tafsirOnly||exact.doc?.kind==='tafsir')?unique.filter(x=>x.doc.kind==='tafsir'):hadithOnly?unique.filter(x=>x.doc.kind==='hadith'):procedural?unique.filter(x=>['hadith','dua'].includes(x.doc.kind)):unique;
 const anchors=[];
 // Reuse locally reviewed source anchors on novel/multi-part questions as well.
 // Anchors require all explicit subject/intent terms and never override exact
 // reference lookup or an explicitly requested source kind.
 const reviewedAnchors=[];
 if(!exact.requested){
  const wordSet=new Set(tokens(focusQuestion(question,history).query));
  const quranOnly=terms.some(g=>g.includes('quran'))&&!hadithOnly&&!tafsirOnly;
  for(const fact of reviewed){
   if(!fact.anchorTokens?.length||!fact.anchorTokens.every(t=>wordSet.has(t))||fact.anchorExclude?.some(t=>wordSet.has(t)))continue;
   for(const hit of fact.hits||[]){
    const doc=index.byId.get(hit.id);
    if(!doc||reviewedAnchors.some(x=>x.doc.id===doc.id)||hadithOnly&&doc.kind!=='hadith'||tafsirOnly&&doc.kind!=='tafsir'||quranOnly&&doc.kind!=='quran')continue;
    if(procedural&&!['hadith','dua'].includes(doc.kind))continue;
    reviewedAnchors.push({doc,score:1e7,terms:flatTerms,reviewedQuote:hit.reviewedQuote});
    if(reviewedAnchors.length>=4)break;
   }
   if(reviewedAnchors.length>=4)break;
  }
 }
 anchors.push(...reviewedAnchors);
 if(ablution){const verse=index.byId.get('quran:5:6');if(verse)anchors.push({doc:verse,score:1e6,terms:[]});}
 const selected=[...anchors,...candidates.filter(x=>!anchors.some(a=>a.doc.id===x.doc.id)).slice(0,Math.max(0,3-anchors.length))];
 for(const kind of (hadithOnly?[]:procedural?['hadith','dua']:['hadith','quran','story','dua','tafsir'])){
  if(selected.some(x=>x.doc.kind===kind))continue;
  const next=candidates.find(x=>x.doc.kind===kind);if(next&&selected.length<6)selected.push(next);
 }
 for(const next of candidates){if(selected.length===6)break;if(!selected.some(x=>x.doc.id===next.doc.id))selected.push(next);}
 const evidence=selected.map(({doc,terms,reviewedQuote})=>({id:doc.id,kind:doc.kind,title:doc.title,surah:doc.surah,number:doc.number,ayahs:doc.ayahs,edition:doc.edition,
  publisher:doc.publisher||'',contentType:doc.contentType||(doc.kind==='story'?'editorial-retelling':'source-text'),
  text:reviewedQuote||excerpt(doc.en||doc.ur||doc.roman||doc.ar,terms,procedural?2200:1200),...(reviewedQuote?{reviewedAnchor:true}:{}),grades:doc.grades||[],sources:doc.sources||[]}));
 // A conjunction between two recognized subjects can require different sources.
 // Search each facet independently, retaining the rest of the question as context.
 if(expand&&!exact.requested){
  const focused=focusQuestion(question,history).query;
  const pair=focused.match(/\b([a-z]+)\s+(?:aur|and|or)\s+([a-z]+)\b/u);
  if(pair&&dictionary.has(pair[1])&&dictionary.has(pair[2])&&dictionary.get(pair[1])!==dictionary.get(pair[2])){
   const variants=[pair[1],pair[2]].map(term=>focused.replace(pair[0],term));
   const facets=variants.map(q=>retrieveEvidence(q,[],docs,false).evidence);
   const merged=new Map();
   for(let i=0;i<3;i++)for(const facet of facets)if(facet[i])merged.set(facet[i].id,facet[i]);
   for(const item of evidence)if(!merged.has(item.id)&&merged.size<10)merged.set(item.id,item);
   return {index,evidence:[...merged.values()],exact};
  }
 }
 return {index,evidence,exact};
}
module.exports={retrieveEvidence,corpusIndex,exactLookup,queryGroups};
