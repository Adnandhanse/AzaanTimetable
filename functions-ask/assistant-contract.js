'use strict';
const {romanQuestion}=require('./question-language');
const LANGUAGES=['roman','hi','ur','en'];
function languageOf(text,history=[],requested='auto'){
 if(LANGUAGES.includes(requested))return requested;
 const q=String(text).toLowerCase();
 if(/(?:in english|english (?:mein|me)|angrezi|अंग्रेज़ी|अंग्रेजी|انگریزی)/u.test(q))return 'en';
 if(/(?:roman (?:urdu|hindi)|رومن|रोमन)/u.test(q))return 'roman';
 if(/(?:in urdu|urdu (?:mein|me)|اردو میں|उर्दू में)/u.test(q))return 'ur';
 if(/(?:in hindi|hindi (?:mein|me)|हिंदी में|ہندی میں)/u.test(q))return 'hi';
 if(/[\u0900-\u097f]/.test(text))return 'hi';
 if(/[\u0600-\u06ff]/.test(text))return 'ur';
 const romanWords=q.match(/\b(kya|kia|kitn\w*|hai|hain|hota|hoti|hote|tha|thi|thee|ka|ki|ke|ko|se|mein|mai|me|m|mujhe|mjhe|hume|hme|aap|ap|tum|tm|hum|hm|bata\w*|bta\w*|isme\w*|usme\w*|iska|iski|uska|uski|unka|unki|unke|kaise|kese|kyun|kyu|kab|kb|kahan|kahaan|kaha|mili|mila|mile|milti|milega|hue|huwe|hui|hua|ho|hoga|hogi|karna|krna|kare|kru|karu|chahiye|chahie|chahoye|nahi|ni|nahin|nhi|aur|pehle|pahle|baad|btado|btao)\b/g)||[];
 const englishWords=q.match(/\b(what|how|who|which|why|where|when|the|is|are|does|can|in|tell|please|explain|you|your|many)\b/g)||[];
 if(englishWords.length>=2&&romanWords.length<2)return 'en';
 if(romanWords.length)return 'roman';
 if(englishWords.length)return 'en';
 const previous=history.filter(x=>x.role==='user').at(-1);
 return previous?languageOf(previous.content,[], 'auto'):'roman';
}
function requestData(data){
 if(!data||typeof data.question!=='string'||data.question.trim().length<3||data.question.length>500)
  throw Object.assign(Error('invalid-question'),{code:'invalid-argument'});
 const history=data.history??[];
 if(!Array.isArray(history)||history.length>8)throw Object.assign(Error('invalid-history'),{code:'invalid-argument'});
 let total=0;
 const clean=history.map(m=>{
  if(!m||!['user','assistant'].includes(m.role)||typeof m.content!=='string'||m.content.length>2000)
   throw Object.assign(Error('invalid-history'),{code:'invalid-argument'});
  total+=m.content.length;return {role:m.role,content:m.content.trim()};
 });
 if(total>10000)throw Object.assign(Error('history-too-long'),{code:'invalid-argument'});
 const requested=data.replyLanguage??'auto';
 if(!['auto',...LANGUAGES].includes(requested))throw Object.assign(Error('invalid-language'),{code:'invalid-argument'});
 return {question:data.question.trim(),history:clean,language:languageOf(data.question,clean,requested)};
}
const MESSAGES={
 scope:{roman:'Main Islam Connect ki Islamic library se Quran, Hadith, Tafseer, Duas aur Prophet Stories ke sawalon mein madad kar sakta hoon.',en:'I can help with questions about the Quran, Hadith, Tafseer, Duas and Prophet Stories in the Islam Connect library.',hi:'मैं इस्लाम कनेक्ट की लाइब्रेरी में मौजूद कुरआन, हदीस, तफ़सीर, दुआ और नबियों की कहानियों से जुड़े सवालों में मदद कर सकता हूँ।',ur:'میں اسلام کنیکٹ کی لائبریری میں موجود قرآن، حدیث، تفسیر، دعاؤں اور انبیاء کے قصوں کے سوالات میں مدد کر سکتا ہوں۔'},
 clarify:{roman:'Aap kis namaz, shakhs ya mauzoo ke baare mein pooch rahe hain? Thodi tafseel bata dein.',en:'Which prayer, person or topic do you mean? Please give a little more detail.',hi:'आप किस नमाज़, व्यक्ति या विषय के बारे में पूछ रहे हैं? थोड़ा स्पष्ट करें।',ur:'آپ کس نماز، شخصیت یا موضوع کے بارے میں پوچھ رہے ہیں؟ تھوڑی وضاحت کریں۔'},

 reference:{roman:'Is exact reference ko available source data se verify nahi kar saka. Ise confirmed hawala nahi keh raha.',en:'I could not verify that exact reference in the available source data.',hi:'उपलब्ध स्रोतों से यह सटीक हवाला सत्यापित नहीं हो सका। इसे पक्का संदर्भ नहीं कहूँगा।',ur:'دستیاب مصادر سے اس خاص حوالے کی تصدیق نہیں ہو سکی۔ اسے مصدقہ حوالہ نہیں کہوں گا۔'},
 partial:{roman:'Kuch references verify nahi hue; sirf tasdeeq-shuda hawale neeche hain.',en:'Some references could not be verified; only checked references are listed below.',hi:'कुछ संदर्भ सत्यापित नहीं हो सके; नीचे केवल जाँचे गए संदर्भ हैं।',ur:'بعض حوالوں کی تصدیق نہیں ہو سکی؛ نیچے صرف جانچے گئے حوالے ہیں۔'},
 uncited:{roman:'Is jawab ka exact hawala available sources se verify nahi ho saka.',en:'An exact source for this answer could not be verified from the available data.',hi:'उपलब्ध स्रोतों से इस जवाब का सटीक हवाला सत्यापित नहीं हो सका।',ur:'دستیاب مصادر سے اس جواب کے خاص حوالے کی تصدیق نہیں ہو سکی۔'},
 language:{roman:'Sahi source mila, lekin jawab aapki language mein taiyar nahi ho saka. Dobara koshish karein.',en:'A relevant source was found, but the answer could not be prepared in your requested language. Please try again.',hi:'संबंधित स्रोत मिला, लेकिन उत्तर आपकी भाषा में तैयार नहीं हो सका। फिर से कोशिश करें।',ur:'متعلقہ ماخذ مل گیا، لیکن آپ کی زبان میں جواب تیار نہیں ہو سکا۔ دوبارہ کوشش کریں۔'},
 limited:{roman:'Is tafseel ke liye mere paas kaafi verified evidence nahi hai. Thoda specific sawal poochhein.',en:'I do not have enough verified evidence for that detail. Please make the question more specific.',hi:'इस विवरण के लिए पर्याप्त सत्यापित प्रमाण उपलब्ध नहीं हैं। कृपया सवाल थोड़ा स्पष्ट करें।',ur:'اس تفصیل کے لیے کافی مصدقہ شواہد دستیاب نہیں۔ براہ کرم سوال ذرا واضح کریں۔'}
};
function message(key,language){return MESSAGES[key][language]||MESSAGES[key].en;}
function scriptMatches(text,language){
 if(!/\p{L}/u.test(text))return true;
 if(language==='hi')return /[\u0900-\u097f]/.test(text);
 if(language==='ur')return /[\u0600-\u06ff]/.test(text);
 // Honourifics such as ﷺ are allowed, but whole Hindi/Urdu sentences are not.
 return !/[\u0900-\u097f\u0620-\u06ff]/.test(text);
}
module.exports={LANGUAGES,requestData,languageOf,message,scriptMatches};
