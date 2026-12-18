'use strict';
// Opt-in, server-authorized diagnostics. Never trust a client-provided UID,
// debug flag, or Firestore document to authorize access.
const {randomBytes}=require('node:crypto');
const ID_COMMAND='/debug-id';
const TRACE_COMMAND=/^\/(rca-fresh|rca)(?:\s+|$)/i;
const NOTICE_PREFIX='RCA Trace ID: ';
const DEBUG_REPLY_PREFIX='AI Debug: ';
function debugRoute({uid,question,env=process.env,now=Date.now()}){
 const q=question.trim();
 if(q.toLowerCase()===ID_COMMAND)return {kind:'identity'};
 const m=q.match(TRACE_COMMAND);
 if(!m)return {kind:'normal'};
 const expires=Number(env.ASK_AI_DEBUG_UNTIL_MS);
 if(!uid||!env.ASK_AI_DEBUG_UID||uid!==env.ASK_AI_DEBUG_UID||!Number.isSafeInteger(expires)||expires<=now)
  return {kind:'denied'};
 const clean=q.slice(m[0].length).trim();
 if(clean.length<3)return {kind:'empty'};
 return {kind:'trace',fresh:m[1].toLowerCase()==='rca-fresh',question:clean};
}
// The existing Flutter client includes earlier answer.text in conversation history.
// Remove diagnostic-only turns and the appended trace notice before any AI call.
function cleanDebugHistory(history){
 const clean=[];let skipReply=false,previousWasTrace=false;
 for(const m of history){
  if(m.role==='user'){
   const q=m.content.trim();
   if(q.toLowerCase()===ID_COMMAND){skipReply=true;previousWasTrace=false;continue;}
   skipReply=false;previousWasTrace=TRACE_COMMAND.test(q);
   const content=q.replace(TRACE_COMMAND,'').trim();
   if(content.length)clean.push({...m,content});
  }else{
   if(skipReply||m.content.startsWith(DEBUG_REPLY_PREFIX)){
    if(previousWasTrace&&clean.at(-1)?.role==='user')clean.pop();
    skipReply=false;previousWasTrace=false;continue;
   }
   previousWasTrace=false;
   const content=m.content.replace(/\s*RCA Trace ID: RCA-[a-f0-9]{16}\s*$/i,'').trim();
   if(content)clean.push({...m,content});
  }
 }
 return clean;
}
function diagnosticReply(text,traceId){
 const message=DEBUG_REPLY_PREFIX+text;
 return withTraceId({status:'insufficient',answerMode:'conversation-v1',language:'en',
  statements:[{text:message,kind:'answer',sourceIds:[]}],references:[],notices:[],
  answer:{text:message,reference:''},hits:[]},traceId);
}
function withTraceId(result,id){
 if(!id)return result;
 const notice=NOTICE_PREFIX+id;
 // The displayed notice is also copied by the existing Copy Answer button.
 return {...result,traceId:id,notices:[...(result.notices||[]),notice],
  answer:{...result.answer,text:(result.answer?.text||'')+'\n\n'+notice}};
}
function createTrace({now=Date.now,emit=entry=>console.log(JSON.stringify(entry)),id='RCA-'+randomBytes(8).toString('hex'),maxBytes=512*1024,chunkChars=16000}={}){
 const started=now();let sequence=0,used=0;const secrets=[];
 const addSecret=value=>{if(typeof value==='string'&&value.length>=8)secrets.push(value);};
 const clean=value=>{
  let s=JSON.stringify(value??null);
  // Never log transport credentials, even if accidentally echoed by a model.
  for(const secret of secrets){s=s.split(secret).join('[REDACTED]');}
  return s.replace(/AIza[0-9A-Za-z_-]{35}/g,'[REDACTED_API_KEY]')
   .replace(/gsk_[A-Za-z0-9_-]{20,}/g,'[REDACTED_API_KEY]')
   .replace(/Bearer\s+[A-Za-z0-9_.~+\/-]{12,}/gi,'Bearer [REDACTED]')
   .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,'[REDACTED_TOKEN]');
 };
 function record(stage,data){
  try{
   const seq=++sequence,payload=clean(data),bytes=Buffer.byteLength(payload,'utf8');
   const base={event:'ask-ai-rca',traceId:id,sequence:seq,stage,elapsedMs:Math.max(0,now()-started)};
   if(used+bytes>maxBytes){
    emit({...base,part:1,parts:1,truncated:true,payload:JSON.stringify({reason:'trace-size-limit',omittedBytes:bytes})});
    return;
   }
   used+=bytes;
   // Chunk JSON as text; each cloud log line is comfortably below entry limits.
   // The export helper rejoins parts before parsing, including Unicode.
   const parts=[];
   for(let offset=0;offset<payload.length;){
    let end=Math.min(payload.length,offset+chunkChars);
    if(end<payload.length&&/[\uD800-\uDBFF]/.test(payload[end-1]))end--;
    if(end===offset)end=Math.min(offset+2,payload.length);
    parts.push(payload.slice(offset,end));offset=end;
   }
   for(let i=0;i<parts.length;i++)emit({...base,part:i+1,parts:parts.length,payload:parts[i]});
  }catch{
   // Diagnostics must not cause a production request to fail.
  }
 }
 return {id,record,addSecret};
}
module.exports={debugRoute,cleanDebugHistory,diagnosticReply,withTraceId,createTrace};
