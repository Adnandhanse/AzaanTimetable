'use strict';
// Run from any cwd. Build ONLY from the existing reviewed repository assets.
const fs = require('node:fs');
const path = require('node:path');
const {createGzip} = require('node:zlib');
const {Readable} = require('node:stream');
const {pipeline} = require('node:stream/promises');
const {normalize} = require('./core');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const load = name => JSON.parse(fs.readFileSync(path.join(root, 'assets', name), 'utf8'));
const docs = [];
const english = load('quran/quran_en.json');
const urdu = new Map(load('quran/quran_ur.json').map(s => [Number(s.id), s]));
for (const s of english) {
  const uv = new Map((urdu.get(Number(s.id))?.verses || []).map(v => [Number(v.id), v.translation]));
  for (const v of s.verses) docs.push({id: `quran:${s.id}:${v.id}`, kind: 'quran',
    surah: Number(s.id), number: Number(v.id), title: s.transliteration,
    en: v.translation || '', ur: uv.get(Number(v.id)) || '', ar: v.text || '', grades: []});
}
for (const book of ['bukhari','muslim','abudawud','tirmidhi','nasai','ibnmajah']) {
  const en = load(`hadith/eng_${book}.json`), ur = load(`hadith/urd_${book}.json`), ar = load(`hadith/ara_${book}.json`);
  const map = data => new Map(data.hadiths.map(h => [Number(h.hadithnumber), h]));
  const em = map(en), um = map(ur), am = map(ar);
  for (const number of new Set([...em.keys(), ...um.keys()])) {
    const e = em.get(number), u = um.get(number), a = am.get(number);
    if (![e,u,a].some(h => (h?.text || '').trim())) continue;
    const chapter = String(e?.reference?.book ?? u?.reference?.book ?? 0);
    const grades = [...new Set([e,u,a].flatMap(h => (h?.grades || [])
      .map(g => `${g.grade || ''} — ${g.name || ''}`)).filter(g => g.replace('—','').trim()))];
    docs.push({id: `hadith:${book}:${number}`, kind: 'hadith', book, number,
      title: en.metadata.name, en: e?.text || '', ur: u?.text || '', ar: a?.text || '',
      context: en.metadata.sections?.[chapter] || '', grades});
  }
}
// Additional bundled collections use their own edition numbering; no inferred grades.
for(const book of ['ahmed','darimi','malik']){
 const data=load(`hadith/${book}.json`), chapters=new Map(data.chapters.map(c=>[c.id,c]));
 for(const h of data.hadiths){const en=[h.english?.narrator,h.english?.text].filter(Boolean).join(' '),ar=h.arabic||'';
  if(!en.trim()&&!ar.trim())continue;
  docs.push({id:`hadith:${book}:${h.idInBook}`,kind:'hadith',book,number:h.idInBook,title:data.metadata.english.title,en,ur:'',ar,grades:[],context:chapters.get(h.chapterId)?.english||'',contentType:'additional-edition'});
 }
}
for (const b of load('prophet_stories/stories.json').books) {
  b.pages.forEach((p,i) => docs.push({id: `story:${b.id}:${p.id}`, kind: 'story',
    storyId: b.id, pageId: p.id, number: i+1, title: b.name, chapter: p.title,
    en: p.english, roman: p.roman, ur: '', ar: '', grades: [], sources: p.sources,
    image: `assets/prophet_stories/scenes/${p.scene}.webp`, context: `${b.id} ${b.name} ${p.title}`}));
}
// Dua collection entries retain their provenance; this does not assign them
// a Hadith authenticity grade or verify any external numbering in their notes.
for(const chapter of load('duas/duas_en.json'))for(const entry of chapter.TEXT||[]) {
  if(!(entry.TRANSLATED_TEXT||entry.ARABIC_TEXT||'').trim())continue;
  docs.push({id:`dua:${chapter.ID}:${entry.ID}`,kind:'dua',number:Number(entry.ID),
    chapterId:Number(chapter.ID),chapter:chapter.TITLE,title:'Hisn al-Muslim',
    contentType:'collection-entry',en:entry.TRANSLATED_TEXT||'',ur:'',ar:entry.ARABIC_TEXT||'',grades:[],
    context:chapter.TITLE});
}
// Deduplicate repeated commentary within each surah and edition; retain all verse links.
for (const [edition,lang] of [['en-tafisr-ibn-kathir','en'],['tafseer-ibn-e-kaseer-urdu','ur'],['ar-tafsir-ibn-kathir','ar']]) {
 for(const surah of english){
  const rows=load(`hadith/ibn_kathir/${edition}/${surah.id}.json`), grouped=new Map();
  for(const row of rows){if(typeof row.text!=='string'||!row.text.trim())continue;
   if(!grouped.has(row.text))grouped.set(row.text,[]);grouped.get(row.text).push(Number(row.ayah));}
  for(const [text,ayahs] of grouped){
   let offset=0,part=0;
   while(offset<text.length){let end=Math.min(offset+2200,text.length);
    if(end<text.length){const boundary=text.lastIndexOf(' ',end);if(boundary>offset+1500)end=boundary;}
    const chunk=text.slice(offset,end).trim();
    if(chunk)docs.push({id:`tafsir:${lang}:${surah.id}:${ayahs[0]}:${++part}`,kind:'tafsir',surah:Number(surah.id),number:ayahs[0],ayahs,edition,part,title:'Tafseer Ibn Kathir',chapter:surah.transliteration,contentType:'commentary',en:'',ur:'',ar:'',[lang]:chunk,grades:[]});
    if(end===text.length)break;offset=end-120;
   }
  }
 }
}
if (docs.length < 40000 || new Set(docs.map(d => d.id)).size !== docs.length) throw Error('Corpus is incomplete or has duplicate IDs');
async function build() {
  const hash=crypto.createHash('sha256');
  async function* records() {
    for (const d of docs) {
      // Work is done once in CI, not at each Cloud Run cold start.
      d.normalized=` ${normalize(`${d.en} ${d.ur} ${d.roman || ''} ${d.kind==='tafsir'||d.contentType==='additional-edition'?d.ar:''} ${d.context || ''} ${d.title} ${d.chapter || ''}`)} `;
      const line=JSON.stringify(d)+'\n';
      hash.update(line);
      yield line;
    }
  }
  await pipeline(Readable.from(records()),createGzip(),
    fs.createWriteStream(path.join(__dirname,'corpus.ndjson.gz')));
  // A stale legacy array file should never be uploaded alongside the stream.
  fs.rmSync(path.join(__dirname,'corpus.json.gz'),{force:true});
  const manifest={format:'normalized-ndjson-v1',count:docs.length,sha256:hash.digest('hex'),
    kinds:Object.fromEntries(['quran','hadith','story','dua','tafsir'].map(k=>[k,docs.filter(d=>d.kind===k).length]))};
  fs.writeFileSync(path.join(__dirname,'corpus_manifest.json'),JSON.stringify(manifest,null,2));
  const quranDocs=docs.filter(d=>d.kind==='quran');
  const reviewed=load('ai/reviewed_facts.json');
  const quick={facts:reviewed.facts.map(f=>({...f,hits:f.sources.map(ref=>{
    const r=typeof ref==='number'?{kind:'hadith',book:'bukhari',number:ref}:ref;
    const d=r.id?docs.find(d=>d.id===r.id&&d.kind===r.kind):docs.find(d=>d.kind===r.kind&&d.number===r.number&&(r.kind==='quran'?d.surah===r.surah:d.book===r.book));
    if(!d)throw Error('Missing reviewed fact source: '+f.id+' / '+JSON.stringify(r));
    if(r.quote&&(typeof r.quote!=='string'||!r.quote.trim()||![d.en,d.ur,d.ar,d.roman].some(v=>typeof v==='string'&&v.includes(r.quote))))
      throw Error('Reviewed source quote no longer exists: '+f.id+' / '+d.id);
    const {normalized,...hit}=d;return r.quote?{...hit,reviewedQuote:r.quote}:hit;
  })}))};
  const quickJson=JSON.stringify(quick);
  fs.writeFileSync(path.join(__dirname,'quick_answers.json'),quickJson);
  fs.writeFileSync(path.join(__dirname,'database_stats.json'),JSON.stringify({
    quickAnswerSha256:crypto.createHash('sha256').update(quickJson).digest('hex'),
    quranSurahs:new Set(quranDocs.map(d=>d.surah)).size,
    quranVerses:quranDocs.length,corpusSha256:manifest.sha256}));
  console.log(manifest);
}
build().catch(error=>{console.error(error);process.exitCode=1;});
