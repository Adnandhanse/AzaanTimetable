'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {answerConversation,validateAnswer}=require('../conversational');
const {retrieveEvidence}=require('../assistant-retrieval');
const d={id:'tafsir:en:2:255:1',kind:'tafsir',surah:2,number:255,ayahs:[255],edition:'en-tafisr-ibn-kathir',part:1,title:'Tafseer Ibn Kathir',en:'Allah is the Ever Living and sustains all creation.',ur:'',ar:'',grades:[],normalized:' allah is the ever living and sustains all creation tafseer ibn kathir '};
const docs=[d];
test('exact tafseer and timeout fallback',async()=>{const r=retrieveEvidence('tafsir 2:255',[],docs);assert.equal(r.evidence[0].id,d.id);const a=await answerConversation({question:'tafsir 2:255',language:'en',docs,call:async()=>{throw Error('timeout');}});assert.equal(a.status,'insufficient');assert.equal(a.references[0].verified,false);});
test('uncited factual prose is rejected',()=>{const r=retrieveEvidence('tafsir 2:255',[],docs);const a=validateAnswer({status:'answered',language:'en',statements:[{text:'Unsupported claim.',kind:'answer',source_ids:[]}],citations:[],uncertainty:'none'},{language:'en',index:r.index,exact:r.exact});assert.equal(a.status,'insufficient');});
