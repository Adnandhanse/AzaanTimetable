'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {sanitizeReplyScript,languageOK}=require('../hybrid-review');
const {supportsGrades}=require('../grade-evidence');
const {translationVariants,namedTermConflict}=require('../hybrid-lexicon');
test('remove redundant original-script parentheses following quoted transliteration, retain requested Roman explanation',()=>{
 const text='Safar mein "Subhanallah" (سُبْحَانَ اللَّهِ) kahen.';
 const result=sanitizeReplyScript(text,'roman',[]);
 assert.equal(result,'Safar mein "Subhanallah" kahen.');
 assert.ok(languageOK(result,'roman'));
 assert.equal(sanitizeReplyScript('اردو میں مکمل جواب','roman',[]),'اردو میں مکمل جواب');
 assert.equal(languageOK('اردو میں مکمل جواب','roman'),false);
 assert.equal(sanitizeReplyScript('اردو میں (عربی) جواب','ur',[]),'اردو میں (عربی) جواب');
});
test('commentary grading must be explicit in selected quote, and be attributed to commentary',()=>{
 const d={kind:'tafsir',ur:'ضعیف جداً',citedQuote:'ضعیف جداً'};
 assert.ok(supportsGrades('Tafseer Ibn Kathir mein is riwayat ko zaeef bataya gaya hai.',[d]));
 assert.equal(supportsGrades('Yeh riwayat zaeef hai.',[d]),false);
 assert.equal(supportsGrades('Tafseer Ibn Kathir mein riwayat sahih hai.',[d]),false);
 assert.equal(supportsGrades('Tafseer Ibn Kathir mein riwayat zaeef hai.',[{...d,citedQuote:'A different passage.'}]),false);
});
test('translation equivalences preserve the requested condition instead of introducing an unrelated topic',()=>{
 assert.ok(translationVariants('be mindful of Allah to the best of your ability').some(q=>q.includes('fear')&&q.includes('as much as you can')));
 assert.equal(translationVariants('How does a person visit a friend?').length,0);
});

test('named-term guard catches a near spelling but permits an equivalent or a translation',()=>{
 const q='Quran mein kaunsi namaz ki tilawat ko mashhood kaha gaya hai?';
 assert.equal(namedTermConflict(q,'Fajr ko mashhoor (ever witnessed) kaha gaya hai.'),true);
 assert.equal(namedTermConflict(q,'Fajr ko mashhud kaha gaya hai.'),false);
 assert.equal(namedTermConflict(q,'Fajr ki tilawat ke gawah hote hain.'),false);
});
test('negative authenticity phrasing requires actual negative grade, not Sahih metadata',()=>{
 const d={kind:'tafsir',citedQuote:'ضعیف جداً'};
 assert.equal(supportsGrades('Tafseer Ibn Kathir mein yeh riwayat sahih nahi batayi gayi.',[d]),true);
 assert.equal(supportsGrades('Yeh hadees sahih nahi hai.',[{kind:'hadith',book:'bukhari'}]),false);
});
