'use strict';
// Language-level lexical equivalence only, not question/answer or verse
// mappings. Independent search is useful even if an LLM plan is incomplete.
const {normalize}=require('./core');
const {romanQuestion}=require('./question-language');
const groups=[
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
function namedTermConflict(question,answer){
 const q=String(question).toLowerCase(),m=q.match(/\bko\s+([a-z]{4,24})\s+(?:kaha|kehte|bola|bolte)\b|\b(?:called|termed)\s+["']?([a-z]{4,24})\b/);
 const term=m?.[1]||m?.[2];if(!term||!dict.has(term))return false;
 const equivalent=w=>w===term||dict.get(w)?.en===dict.get(term)?.en;
 const words=String(answer).toLowerCase().match(/[a-z]+/g)||[];
 if(words.includes(term))return false;
 // Only a near spelling of the explicitly requested term is suspicious;
 // a correct translation which never uses that term is still fine.
 return words.some(w=>!equivalent(w)&&w.length===term.length&&[...w].filter((c,i)=>c!==term[i]).length===1);
}
module.exports={lexicalVariants,canonicalPhrase,translationVariants,namedTermConflict};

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
