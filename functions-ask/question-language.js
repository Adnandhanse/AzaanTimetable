'use strict';
// Exact known words only. Unknown words and negation remain intact; no fuzzy
// transliteration may erase a qualifier and turn a new ruling into a basic fact.
const words={
// Everyday financial/ethical language, mapped as words (not answers).
'खर्च':'kharch','ख़र्च':'kharch','खर्चा':'kharch','फिजूलखर्ची':'fizoolkharchi','फ़िज़ूलखर्ची':'fizoolkharchi','फिज़ूलखर्ची':'fizoolkharchi','अपव्यय':'fizoolkharchi','कंजूसी':'kanjoosi','कृपणता':'kanjoosi','मितव्ययिता':'moderation','संयम':'moderation','संतुलन':'moderation','बीच':'between','दरमियान':'between','मध्यम':'medium','इसराफ':'fizoolkharchi','اسراف':'fizoolkharchi','فضول خرچی':'fizoolkharchi','فضولخرچی':'fizoolkharchi','بخیلی':'kanjoosi','کنجوسی':'kanjoosi','خرچ':'kharch','درمیان':'between','اعتدال':'moderation',

'इंसान':'insan','इन्सान':'insan','मनुष्य':'insan','मानव':'insan','कोशिश':'koshish','कोशिशों':'koshish','प्रयास':'koshish','मेहनत':'mehnat','फल':'phal','प्रतिफल':'phal','पुरस्कार':'reward','परिणाम':'result','मिलने':'milne','मिलता':'milta','अपनी':'apni','उसकी':'uski',

'ज़ुहर':'zuhr','ज़ोहर':'zuhr','जोहर':'zuhr','जुहर':'zuhr','ज़ुह्र':'zuhr','जुह्र':'zuhr','दोपहर':'dopahar','अस्र':'asr','असर':'asr','मग़रिब':'maghrib','मगरिब':'maghrib','इशा':'isha','ईशा':'isha','रकअतें':'rakat','रकातों':'rakat','रकअतों':'rakat','रक़अत':'rakat','रक़अतें':'rakat','सुन्नतें':'sunnat','सुन्नतों':'sunnat','बीवियाँ':'biwi','बीवियां':'biwi','बीवियों':'biwi','पत्नियाँ':'biwi','पत्नियां':'biwi','पत्नियों':'biwi','करीम':'kareem','पाक':'paak','मुहम्मद':'muhammad','मोहम्मद':'muhammad','आप':'aap','कुल':'total','पहली':'pehli','पहला':'pehla','निकाह':'nikah','शादी':'shadi','किससे':'kisse','हुई':'hui','किया':'kiya','थीं':'thin',
'ظہر':'zuhr','زہر':'zuhr','دوپہر':'dopahar','عصر':'asr','مغرب':'maghrib','عشاء':'isha','عشا':'isha','رکعتوں':'rakat','سنتیں':'sunnat','بیویاں':'biwi','بیویوں':'biwi','ازواج':'biwi','کریم':'kareem','پاک':'paak','محمد':'muhammad','آپ':'aap','کل':'total','پہلی':'pehli','پہلا':'pehla','پہلے':'pehle','نکاح':'nikah','شادی':'shadi','کس':'kis','تھیں':'thin','ہوئی':'hui','کیے':'kiye',

'इस्लाम':'islam','पाँच':'5','पांच':'5','स्तंभ':'pillar','स्तम्भ':'pillar','अरकान':'pillar','दिन':'din','रोज़':'daily','रोज':'daily','नामों':'naam','नमाज़ें':'namaz','नमाजें':'namaz','होती':'hoti','होते':'hote','रात':'raat','कहते':'naam','बोलते':'naam','तहज्जुद':'tahajjud','नफ़्ल':'nafl','इशा':'isha',
'اسلام':'islam','پانچ':'5','ارکان':'pillar','ستون':'pillar','دن':'din','روز':'daily','نمازیں':'namaz','ہوتی':'hoti','ہوتے':'hote','رات':'raat','کہتے':'naam','تہجد':'tahajjud','نفل':'nafl','عشاء':'isha',
'आदम':'adam','इदरीस':'idris','नूह':'nuh','हूद':'hud','सालेह':'salih','लूत':'lut','इस्माइल':'ismail','इस्माईल':'ismail','इसहाक':'ishaq','याकूब':'yaqub','यूसुफ':'yusuf','अय्यूब':'ayyub','शुऐब':'shuayb','मूसा':'musa','हारून':'harun','दाऊद':'dawud','सुलेमान':'sulayman','इलयास':'ilyas','यूनुस':'yunus','ज़करिया':'zakariya','यहया':'yahya','मरयम':'maryam',
'वुजू':'wuzu','वुज़ू':'wuzu','हाथ':'haath','उठाना':'uthana','बाँधना':'baandhna','उंगली':'ungli','हिलाना':'hilana','रोजा':'roza','रोज़ा':'roza','दुआ':'dua','सोने':'sone','माता':'mother','माँ':'mother','पिता':'father','माँबाप':'parents','पड़ोसी':'padosi','सब्र':'sabr','किताब':'book',

'इसमें':'isme','उसमें':'usme','इसकी':'iski','उसकी':'uski','फजर':'fajr','रकअत':'rakat','फ़र्ज़':'farz','सुन्‍नत':'sunnat','तरीका':'tarika','तरीक़ा':'tareeqa','आखिरी':'aakhri','आख़िरी':'aakhri','आखरी':'aakhri','अंतिम':'last','नबी':'nabi','पैगंबर':'nabi','पैगम्बर':'nabi',
'नाम':'naam','कौन':'kaun','क्या':'kya','का':'ka','की':'ki','के':'ke','है':'hai','हैं':'hain','था':'tha','थी':'thi','बताओ':'batao','बताइए':'batao','मुझे':'mujhe',
'नमाज':'namaz','नमाज़':'namaz','फजर':'fajr','फ़ज्र':'fajr','फज्र':'fajr','फ़जर':'fajr','सुबह':'subah','में':'mein','कितनी':'kitni','कितने':'kitne','रकात':'rakat','रकाअत':'rakat','रकातें':'rakat','रकाते':'rakat','फर्ज':'farz','फ़र्ज़':'farz','सुन्नत':'sunnat',
'नहीं':'nahi','नही':'nahi','बाद':'baad','पहले':'pehle','कजा':'qaza','क़ज़ा':'qaza',
'कुरान':'quran','क़ुरान':'quran','कुरआन':'quran','क़ुरआन':'quran','आयत':'ayat','आयतें':'ayatein','सूरह':'surah','सूरते':'surahs',
'इब्राहिम':'ibrahim','इब्राहीम':'ibrahim','बीवी':'biwi','पत्नी':'biwi','हजरत':'hazrat','हज़रत':'hazrat','अलैहिस्सलाम':'alaihissalam','अलैहिस':'alaihis','सलाम':'salam',
'ईसा':'isa','याह्या':'yahya','यहया':'yahya','माँ':'maa','मां':'maa','पिता':'father','भाषा':'language','जुबान':'zaban','ज़बान':'zaban',
'آخری':'aakhri','آخِری':'aakhri','نبی':'nabi','پیغمبر':'nabi','نام':'naam','کیا':'kya','کون':'kaun','کا':'ka','کی':'ki','کے':'ke','ہے':'hai','ہیں':'hain','تھا':'tha','تھی':'thi','بتاؤ':'batao','بتائیں':'batao',
'فجر':'fajr','نماز':'namaz','میں':'mein','کتنی':'kitni','کتنے':'kitne','رکعت':'rakat','رکعات':'rakat','رکعتیں':'rakat','فرض':'farz','سنت':'sunnat','نہیں':'nahi','بعد':'baad','پہلے':'pehle','قضا':'qaza',
'قرآن':'quran','قران':'quran','آیات':'ayatein','ابراہیم':'ibrahim','بیوی':'biwi','حضرت':'hazrat','علیہ':'alaihis','السلام':'salam','عیسی':'isa','یحیی':'yahya','والد':'father','والدہ':'mother'
};
const normalizedWords=Object.fromEntries(Object.entries(words).map(([k,v])=>[k.normalize('NFKC'),v]));
function romanQuestion(text){
 return String(text).normalize('NFKC').replace(/[\u064B-\u065F\u0670]/g,'').replace(/[\p{L}\p{M}\p{N}]+/gu,w=>normalizedWords[w]||w)
  .replace(/\b(?:aap|ap)\s+(?:saws?|sawas|pbuh)\b|\b(?:nabi|nabee)\s+(?:e\s+)?(?:kareem|karim|paak|pak|akram)\b|\b(?:rasoo?lullah|rasoolallah|rasulallah|rasoo?l\s+ullah|rasoo?l\s+allah|messenger of allah)\b|\b(?:huzoor|huzur)\s+(?:paak|pak|akram)\b/gi,'muhammad nabi')
  .replace(/\b(?:hamare|humare|hamara|humara|hamari|our)\s+(?:nabi|nabee|prophet)\b|\b(?:nabi|nabee)\s+(?:saws?|sawas|pbuh)\b/gi,'muhammad nabi')
  .replace(/\b(?:sbse|sab se)\b/gi,'sabse')
  .replace(/\bkon\b/gi,'kaun')
  .replace(/\b(?:mohammad|mohammed|muhammed|muhamad)\b/gi,'muhammad')
  .replace(/\b(?:sallallahu\s+alaihi\s+wa\s+sallam|saws|sawas|pbuh)\b|ﷺ/gi,' ');
}
module.exports={romanQuestion};
