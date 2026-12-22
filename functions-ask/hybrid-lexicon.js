'use strict';
// Language-level lexical equivalence only, not question/answer or verse
// mappings. Independent search is useful even if an LLM plan is incomplete.
const {normalize}=require('./core');
const {romanQuestion}=require('./question-language');
const groups=[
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
module.exports={lexicalVariants,canonicalPhrase};
