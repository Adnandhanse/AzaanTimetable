'use strict';
// Language-level lexical equivalence only, not question/answer or verse
// mappings. Independent search is useful even if an LLM plan is incomplete.
const {normalize}=require('./core');
const {romanQuestion}=require('./question-language');
const groups=[
 ['kharch kharchna spend spending spends expenditure expenses खर्च خرچ','spend spending expenditure','خرچ'],
 ['fizoolkharchi fizoolkharch fuzoolkharchi israaf israf extravagance extravagant wasteful wastefully waste spendthrift फिजूलखर्ची اسراف','extravagant wasteful spendthrift','اسراف'],
 ['kanjoosi kanjusi kanjoos bukhl bakheeli stinginess stingy miserly niggardly miser miserliness कंजूसी بخیلی کنجوسی','niggardly stingy miserly','بخیلی'],
 ['between darmiyan darmian बीच درمیان','between','درمیان'],
 ['moderate moderation medium balanced balance temperate معتدل اعتدال','medium moderate balance','معتدل'],

 ['aakhri akhri akhree last final aakhirii آخری آخِری अंतिम आखिरी','last final','آخری'],
 ['insan insaan human mankind person man men انسان آدمی मनुष्य','man human','انسان'],
 ['koshish koshis koshishon mehnat strive strives striving effort efforts endeavour endeavor کوشش محنت کوششوں','strive effort','کوشش'],
 ['phal pratiphal reward recompense repay recompensed ajr badla sila fruit फल بدلہ اجر صلہ','reward recompense','اجر'],

 ['musibat museebat musibaton affliction calamity adversity misfortune hardship trial مصیبت مصائب मुसीबत','afflicted calamity','مصیبت'],
 ['kareeb qareeb nazdeek near close proximity قریب نزدیک करीब','near close','قریب'],
 ['banda bandon banday servants servant slaves slave بندے بندوں बन्दे','servants slaves','بندے'],
 ['dua duaa duain duas invocation supplication prayer دعا دعاؤں دعائیں दुआ','invocation supplication','دعا'],
 ['sunna sunne sunta suntahe listen hear hearing heard hears سنے سننا सुनना','hear respond','سننا'],
 ['kehne kehna kahen kahe kahna kaho bolna bolne recite say utter words کہنا کہے کہیں कहना','recite utter','کہنا'],
 ['tilawat tilavat qirat qiraat recitation recite تلاوت قرات तिलावत','recitation recite','تلاوت'],
 ['mashhood mashhud mash-hud witnessed witness attested مشہود مشهود','witnessed witness','مشہود'],
 ['safar journey travel travelling traveling سفر सफर','travel journey','سفر'],
 ['sawari sawar savaari mount ride transport vehicle carriage conveyance سواری سوار सवारी','transport mount','سواری'],
 ['khana khaana meal food eating eat کھانا खाना','meal eating','کھانا'],
 ['bhool bhul bhoolna forget forgotten भूल بھول','forget forgot','بھول'],
 ['pehla pehli pehle first earliest sabse سبسے پہلے پہلا पहली पहला','first earliest','سب سے پہلے'],
 ['nabi nabee prophet prophets anbiya paigambar نبی انبیاء पैगंबर','prophet','نبی'],
 ['intikal intiqal inteqal wafat wafaath wafaat death died demise deceased passed وفات انتقال मृत्यु इंतकाल वफ़ात','died death','وفات'],
 ['khalifa khalifah khilafa khilafat khilafah khulafa khulafaa khulfaye khulafaye caliph caliphs caliphate خليفة خلفاء خلیفہ خلافت खलीफा ख़लीफ़ा','caliph caliphate','خلافت خلیفہ'],
 ['rashidin rashideen rashidun rashidoon raashideen rashideen راشدین راشدون الراشدين राशिदीन','rightly guided','راشدین'],
 ['ummat ummah community nation people امت उम्मत','community people','امت'],
 ['sahabi sahabah sahaba companion companions صحابی صحابہ صحابه सहाबी सहाबा','companions companion','صحابہ'],
 ['hijrat hijrah migration migrated migrate ہجرت هجرت हिजरत','migration migrated','ہجرت'],
 ['jang battle expedition war جنگ जंग','battle expedition','جنگ'],
 ['tarikh tareekh date dates تاریخ तारीख़ तारीख','date time','تاریخ'],

 ['rasool rasul messenger apostle رسول','messenger','رسول'],
 ['adam آدم आदम','Adam','آدم'],
 ['maaf maghfirat forgive forgiveness pardon معاف مغفرت माफ','pardon forgive','معاف'],
 ['darguzar overlook remit درگزر','overlook pardon','درگزر'],
 ['salam salaam greet greeted greeting سلام सलाम','greeting greet','سلام'],
 ['gussa gusse ghussa ghusse anger rage angry غصہ غصے गुस्सा','anger angry','غصہ'],
 ['qasr qasar shorten shortening قصر','shorten shortening','قصر'],
 ['shuru shuroo beginning start before شروع शुरुआत','beginning start','شروع'],
 ['akhir aakhir end ending آخر','end ending','آخر'],
 ['ameen aameen amin amen aamin آمین آمین अमीन','Amin Amen Ameen','آمین'],
 ['imam imaam leader imām امام इमाम','imam','امام'],
 ['ruku rukoo bow bowing رکوع','bowing bow','رکوع'],
 ['uthne uthna rise rising raised اٹھنے اٹھنا','rise raised','اٹھنا'],
 ['namaz namaaz salah salat prayer نماز नमाज','prayer','نماز'],
 ['muhammad mohammed mohammad محمد मुहम्मद','Muhammad','محمد']
];
const dict=new Map(groups.flatMap(([keys,en,ur])=>keys.split(' ').map(k=>[normalize(k),{en,ur}])));
function lexicalVariants(text){
 const words=normalize(romanQuestion(text)).split(' '),raw=normalize(text).split(' ');
 const english=[],urdu=[];let mapped=0;
 for(const w of words){const v=dict.get(w);if(v){english.push(v.en);urdu.push(v.ur);mapped++;}else if(/^[a-z]{3,}$/.test(w))english.push(w);}
 for(const w of raw){const v=dict.get(w);if(v&&!urdu.includes(v.ur))urdu.push(v.ur);}
 if(!mapped)return [];
 const distinct=a=>[...new Set(a)].join(' ');
 return [distinct(english),distinct(urdu)].filter(s=>s.trim().length>2);
}
// Rephrase transliterations inside entire planned phrases (not just a bag
// of synonyms), preserving repeated terms and the surrounding condition.
function canonicalPhrase(text){
 return String(text).replace(/[\p{L}]+/gu,w=>{
  const v=dict.get(normalize(w));
  if(!v||!/[a-z]/i.test(w))return w;
  return v.en.split(' ')[0];
 });
}
// English translation equivalences: language paraphrases, never verse IDs or
// canned answers. Keep both original and alternative meaning. These apply
// to every search, regardless of subject, and preserve the user's qualifiers.
const translationRules=[
 [/\b(?:extravagance|wastefulness)\b/gi,'extravagant'],
 [/\b(?:stinginess|miserliness|miserly|stingy)\b/gi,'niggardly'],
 [/\b(?:spending|expenditure)\b/gi,'spend'],

 [/\bmindful of\b|\bbeing mindful of\b/gi,'fear'],
 [/\bto the best of (?:one['’]?s|your|their|his|her|our) ability\b|\bas far as (?:one|you|they) (?:are able|can)\b/gi,'as much as you can'],
 [/\b(?:as much as (?:one|they) (?:can|are able)|to the extent (?:one|you) (?:can|are able))\b/gi,'as much as you can'],
 [/\b(?:be conscious of|be mindful of)\b/gi,'fear'],
 [/\b(?:god-consciousness|mindfulness of god|piety)\b/gi,'taqwa'],
 [/\b(?:neighbor|neighbour)\b/gi,'neighbour'],
 [/\b(?:forgive and overlook|pardon and forgive)\b/gi,'forgive and pardon'],
 [/\b(?:burial|funeral prayer)\b/gi,'funeral'],
 [/\b(?:called|described as)\b/gi,'named']
];
function translationVariants(text){
 const original=String(text); let rewritten=original;const phrases=[];
 for(const [rule,sub] of translationRules){
  if(rewritten.search(rule)<0)continue;
  rewritten=rewritten.replace(rule,sub);if(sub.includes(' '))phrases.push(sub);
 }
 // Preserve the relationship between the action and its capacity qualifier.
 // Pronouns often replace the named object in translated scripture.
 const clause=rewritten.match(/\b(fear|remember|obey|worship|serve|trust) (?:Allah|God) (as much as you can)\b/i);
 if(clause)phrases.unshift(clause[0],clause[1]+' Him '+clause[2]);
 return [...new Set([...(rewritten===original?[]:[rewritten]),...phrases])];
}
// Check the named term itself, even if the model also supplied its correct
// spelling. A correct parenthetical alias must not hide a conflicting token.
function namedTerm(question){
 const q=String(question).toLowerCase(),m=q.match(/\bko\s+["']?([a-z]{4,24})["']?\s+(?:kaha|kehte|bola|bolte)\b|\b(?:called|termed)\s+["']?([a-z]{4,24})\b/);
 const term=m?.[1]||m?.[2],meaning=dict.get(term);
 return meaning?{term,meaning}:null;
}
function equivalentTerm(w,{term,meaning}){
 return w===term||dict.get(w)?.en===meaning.en;
}
function oneEdit(a,b){
 if(a===b||Math.abs(a.length-b.length)>1)return false;
 if(a.length===b.length)return [...a].filter((c,i)=>c!==b[i]).length===1;
 if(a.length>b.length)[a,b]=[b,a];
 let i=0;while(i<a.length&&a[i]===b[i])i++;
 return a.slice(i)===b.slice(i+1);
}
// Common connective words are not labels, even when they happen to be
// one letter away from a religious term (e.g. nabi / nahi).
const nonLabels=new Set('nahi nahin nahiin hain hai nahiye kaha kahein kahen kaise kaun kaunsa kaunsi kehte bola bolte this that these those then them there their were where with which what when from into have has had your ours also only'.split(' '));
function nearTerm(w,info){
 if(equivalentTerm(w,info)||w.length<4||nonLabels.has(w))return false;
 // Compare transliteration variants as well as the requested spelling,
 // not unrelated English translations or ordinary words in the glossary.
 const translated=new Set(normalize(info.meaning.en).split(' '));
 const variants=[info.term,...[...dict.keys()].filter(k=>/^[a-z]{4,24}$/.test(k)&&!translated.has(k)&&equivalentTerm(k,info))];
 return variants.some(v=>oneEdit(w,v));
}
function namedTermConflict(question,answer){
 const info=namedTerm(question);if(!info)return false;
 return (String(answer).toLowerCase().match(/[a-z]+/g)||[]).some(w=>nearTerm(w,info));
}
// The only automatic rewrite permitted is a near-miss immediately followed
// by its explicit, equivalent parenthetical alias (a redundant label). The
// selected numbered source must independently contain that concept. Do not
// edit standalone words, guess new facts, change references, or silently
// rewrite quotations. Other conflicts go through the bounded review path.
function repairNamedTermAlias(question,raw,wire){
 const info=namedTerm(question);if(!info||!Array.isArray(raw?.statements)||!Array.isArray(wire))return raw;
 let changed=false;
 const statements=raw.statements.map(st=>{
  if(typeof st?.text!=='string'||!Array.isArray(st.support))return st;
  const spans=st.support.flatMap(p=>{
   const e=wire.find(e=>e.id===p?.source_id),span=e?.spans.find(s=>s.span===p?.span);
   return span?[span.text]:[];
  });
  const aliases=[info.term,...info.meaning.en.split(' '),info.meaning.ur].map(normalize).filter(Boolean);
  const supported=spans.some(s=>aliases.some(a=>(' '+normalize(s)+' ').includes(' '+a+' ')));
  if(!supported)return st;
  // Repair unquoted labels first. Actual quoted speech is never rewritten.
  let next=st.text.replace(/(?<![\p{L}"'“‘])([a-z]{4,24})\s*\(([a-z]{4,24})\)(?![\p{L}"'”’])/giu,(all,wrong,right,offset)=>{
   const before=st.text.slice(0,offset);
   if((before.match(/["“”]/g)||[]).length%2||/\b(?:not|no|nahi|nahin)\s*$/i.test(before))return all;
   return nearTerm(wrong.toLowerCase(),info)&&equivalentTerm(right.toLowerCase(),info)?right:all;
  });
  // An isolated quoted *label* followed by a separate equivalent gloss
  // is not quoted speech. Keep the gloss rather than claiming to quote the
  // misspelled label. Only do this in a naming construction and when the
  // cited span explicitly contains the gloss.
  next=next.replace(/(['‘’“"])([a-z]{4,24})(['‘’”"])\s*\(([a-z]{4,24})\)/giu,(all,open,wrong,close,right,offset)=>{
   const prefix=next.slice(0,offset),suffix=next.slice(offset+all.length);
   const paired=(open==="'"&&close==="'")||(open==='‘'&&close==='’')||(open==='“'&&close==='”')||(open==='"'&&close==='"');
   if(!paired||/\b(?:said|says|recited|uttered|speech|farmaya|kaha ke|kaha ki)\b/i.test(prefix)||/\b(?:not|no|nahi|nahin)\s*$/i.test(prefix))return all;
   const naming=/^\s*(?:kaha|kehte|bola|bolte|called|termed|named)\b/i.test(suffix)||/\b(?:called|termed|named)\s*$/i.test(prefix);
   const gloss=normalize(right);
   if(!naming||!nearTerm(wrong.toLowerCase(),info)||!equivalentTerm(right.toLowerCase(),info)||!spans.some(s=>(' '+normalize(s)+' ').includes(' '+gloss+' ')))return all;
   return right.toLowerCase()===info.term?right:info.term+' ('+right+')';
  });
  if(next===st.text)return st;
  changed=true;return {...st,text:next};
 });
 return changed?{...raw,statements}:raw;
}
// Comparisons: retain both independently mapped concepts instead of letting
// an LLM's separate topic searches replace a requested relationship.
// Only activate when two unambiguous lexical concepts surround an explicit
// conjunction AND comparison marker; never infer a relationship from names.
function comparisonConcepts(question){
 const q=romanQuestion(question).toLowerCase();
 if(!/\b(?:between|beech|darmiya[nm]|difference|farq|versus|vs|contrast|balance|compare)\b|درمیان|بیچ|فرق|موازنہ|अंतर|तुलना/iu.test(q))return [];
 const tokens=q.match(/[\p{L}\p{M}]+/gu)||[];
 const mapped=w=>dict.get(normalize(w));
 const generic=new Set(['between','medium moderate balance']);
 for(let i=1;i<tokens.length-1;i++){
  if(!/^(?:and|or|aur|ya|vs|versus|और|या|اور|یا)$/iu.test(tokens[i]))continue;
  const left=tokens.slice(Math.max(0,i-3),i).reverse().map(mapped).find(v=>v&&!generic.has(v.en));
  const right=tokens.slice(i+1,i+4).map(mapped).find(v=>v&&!generic.has(v.en));
  if(!left||!right||left.en===right.en)continue;
  const aliases=v=>[...new Set([...v.en.split(' '),...v.ur.split(' '),...[...dict.entries()].filter(([,d])=>d.en===v.en).map(([k])=>k)].map(normalize))].filter(x=>x.length>=3);
  const a=aliases(left),b=aliases(right);
  if(a.some(x=>b.includes(x)))continue;
  return [a,b];
 }
 return [];
}
function comparisonDirectText(text,groups){
 if(groups.length!==2)return false;
 const body=' '+normalize(text)+' ';
 return groups.every(g=>g.some(w=>body.includes(' '+w+' ')))&&/\b(?:neither|nor|between|contrast|difference|unlike|whereas|compared|more than|less than|rather than)\b|درمیان|بلکہ|نہ تو/iu.test(text);
}
function comparisonConflict(question,raw,wire){
 const groups=comparisonConcepts(question);
 if(groups.length!==2||!Array.isArray(raw?.statements)||!raw.statements.length)return null;
 // A passage is direct only if it actually contains both concepts AND
 // comparison/contrast wording; mere distant co-occurrence isn't enough.
 const direct=[];
 for(const record of wire||[])for(const span of record.spans||[]){
  if(!comparisonDirectText(span.text,groups))continue;
  direct.push({source_id:record.id,span:span.span});
 }
 if(!direct.length)return null;
 const supports=raw.statements.flatMap(s=>s.support||[]);
 if(supports.some(s=>direct.some(d=>s.source_id===d.source_id&&s.span===d.span)))return null;
 return {reason:'comparison-direct-evidence-omitted',alternativeIds:[...new Set(direct.map(d=>d.source_id))].slice(0,4)};
}
module.exports={lexicalVariants,canonicalPhrase,translationVariants,namedTermConflict,repairNamedTermAlias,comparisonConcepts,comparisonDirectText,comparisonConflict};

// Ordinal identity questions need role-specific literal evidence, including
// commentary where relevant, separate from hypothetical person names.
function ordinalIdentityPhrases(question,understood=''){
 const input=String(question)+' '+String(understood);
 const q=romanQuestion(input);
 const identity=/\b(?:who|kaun|kon|koun|which person|which prophet|kis shakhs)\b|कौन|किस व्यक्ति|کون|کس شخص/iu.test(q);
 const ordinal=/\b(?:first|earliest|last|final|pehl[aei]|sabse|aakhri|akhri)\b|पहले|पहला|पहली|आखिरी|अंतिम|پہلے|پہلا|پہلی|آخری/iu.test(q);
 if(!identity||!ordinal)return [];
 return [...new Set([...lexicalVariants(question),...lexicalVariants(understood)])].filter(p=>/[\u0600-\u06ff]/u.test(p)&&p.split(' ').length>=2&&p.split(' ').length<=8).slice(0,3);
}
module.exports.ordinalIdentityPhrases=ordinalIdentityPhrases;
