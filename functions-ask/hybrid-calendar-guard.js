'use strict';
// A numeric calendar assertion must be present in a cited span, not merely
// in model memory. This guard covers explicit numeric date/era forms; it is
// not a replacement for semantic review or a full calendar parser.
const aliases=[
 ['hijri','hijri','ah','a h','ہجری','हिजरी'],
 ['gregorian','ce','ad','c e','a d','eesvi','isvi','gregorian','عیسوی','ईस्वी'],
 ['muharram','muharram','moharram','محرم','मुहर्रम'],
 ['safar','safar','صفر','सफ़र','सफर'],
 ['rabi1','rabi al awwal','rabi ul awwal','rabi al awal','rabi ul awal','rabi awwal','rabiulawwal','ربیع الاول','ربیع اول','रबीउल अव्वल','रबी उल अव्वल'],
 ['rabi2','rabi al thani','rabi ul sani','rabi al akhir','rabi us sani','ربیع الثانی','ربیع الآخر','रबी उस सानी'],
 ['rajab','rajab','رجب','रजब'],['shaban','shaban','sha ban','شعبان','शाबान'],['ramadan','ramadan','ramzan','رمضان','रमज़ान','रमजान'],
 ['shawwal','shawwal','شوال','शव्वाल'],['dhulhijjah','dhul hijjah','zul hijjah','dhu al hijjah','ذو الحجہ','ذی الحجہ','ज़ुल हिज्जा'],
 ['january','january','जनवरी','جنوری'],['february','february','फ़रवरी','फरवरी','فروری'],['march','march','मार्च','مارچ'],['april','april','अप्रैल','اپریل'],['may','may','मई','مئی'],['june','june','जून','جون'],['july','july','जुलाई','جولائی'],['august','august','अगस्त','اگست'],['september','september','सितंबर','ستمبر'],['october','october','अक्टूबर','اکتوبر'],['november','november','नवंबर','نومبر'],['december','december','दिसंबर','دسمبر']
];
function fold(s){return String(s||'').normalize('NFKC').toLowerCase()
 .replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-0x6f0)).replace(/[०-९]/g,c=>String(c.charCodeAt(0)-0x966))
 .replace(/([a-z])['’‘ʿ]/g,'$1').replace(/[āáâ]/g,'a').replace(/[īíî]/g,'i').replace(/[ūúû]/g,'u')
 .replace(/(\d)(?:st|nd|rd|th)\b/g,'$1').replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();}
function calendarClaims(text){
 const value=' '+fold(text)+' ',out=new Set();
 for(const [key,...words] of aliases){
  for(const word of words){
   const term=fold(word);if(!term)continue;
   const re=new RegExp('(?: (\\d{1,4}) '+term+' | '+term+' (\\d{1,4}) )','gu');
   for(const m of value.matchAll(re))out.add(key+':'+Number(m[1]||m[2]));
  }
 }
 return [...out];
}
function unsupportedCalendarClaim(raw,wire){
 if(!Array.isArray(raw?.statements))return null;
 for(const st of raw.statements){
  const claims=calendarClaims(st?.text);
  if(!claims.length)continue;
  const cited=(st.support||[]).flatMap(ref=>wire.find(d=>d.id===ref.source_id)?.spans.filter(s=>s.span===ref.span).map(s=>s.text)||[]);
  const supported=new Set(cited.flatMap(calendarClaims));
  const missing=claims.filter(c=>!supported.has(c));
  if(missing.length)return {reason:'unsupported-calendar-detail',missing};
 }
 return null;
}
module.exports={calendarClaims,unsupportedCalendarClaim};
