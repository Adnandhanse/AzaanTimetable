'use strict';
// Convert downloaded Cloud Logging JSON to one readable chronological RCA trace.
// Usage: node functions-ask/export-rca.js RCA-0123456789abcdef < rca-logs.json > rca.json
const fs=require('node:fs');
function parsedMessage(value){
 if(typeof value!=='string')return null;
 try{return JSON.parse(value);}catch{
  const start=value.indexOf('{'),end=value.lastIndexOf('}');
  if(start<0||end<=start)return null;
  try{return JSON.parse(value.slice(start,end+1));}catch{return null;}
 }
}
function extract(entry){
 if(entry?.event==='ask-ai-rca')return entry;
 const j=entry?.jsonPayload;
 if(j?.event==='ask-ai-rca')return j;
 return parsedMessage(j?.message)||parsedMessage(entry?.textPayload);
}
function assemble(entries,id){
 if(!Array.isArray(entries))throw Error('Expected a Cloud Logging JSON array');
 if(!/^RCA-[a-f0-9]{16}$/.test(id||''))throw Error('Provide the exact RCA Trace ID from the app');
 const stages=new Map();
 for(const entry of entries){
  const e=extract(entry);
  if(e?.event!=='ask-ai-rca'||e.traceId!==id||!Number.isSafeInteger(e.sequence)||
     !Number.isSafeInteger(e.part)||!Number.isSafeInteger(e.parts)||e.parts<1||e.parts>500||
     e.part<1||e.part>e.parts||typeof e.payload!=='string')continue;
  const stage=stages.get(e.sequence)||{sequence:e.sequence,stage:e.stage,elapsedMs:e.elapsedMs,expected:e.parts,truncated:!!e.truncated,chunks:new Map()};
  stage.chunks.set(e.part,e.payload);stages.set(e.sequence,stage);
 }
 if(!stages.size)throw Error('No matching trace entries yet. Check the ID, project and time range.');
 const ordered=[...stages.values()].sort((a,b)=>a.sequence-b.sequence);
 const sequenceComplete=ordered.every((x,i)=>x.sequence===i+1);
 return {traceId:id,complete:sequenceComplete&&ordered.at(-1)?.stage==='final_response'&&ordered.every(x=>x.chunks.size===x.expected&&!x.truncated),
  events:[...stages.values()].sort((a,b)=>a.sequence-b.sequence).map(s=>{
   const missing=[];let text='';
   for(let i=1;i<=s.expected;i++){if(!s.chunks.has(i))missing.push(i);else text+=s.chunks.get(i);}
   const result={sequence:s.sequence,stage:s.stage,elapsedMs:s.elapsedMs};
   if(missing.length)return {...result,incomplete:true,missingParts:missing,partialText:text};
   try{return {...result,...(s.truncated?{truncated:true}:{}),data:JSON.parse(text)};}
   catch{return {...result,incomplete:true,partialText:text};}
  })};
}
if(require.main===module){
 try{console.log(JSON.stringify(assemble(JSON.parse(fs.readFileSync(0,'utf8')),process.argv[2]),null,2));}
 catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={assemble};
