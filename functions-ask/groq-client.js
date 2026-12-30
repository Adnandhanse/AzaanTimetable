'use strict';
const DEFAULT_MODEL='openai/gpt-oss-120b';
const ENDPOINT='https://api.groq.com/openai/v1/chat/completions';
// Groq GPT-OSS accepts include_reasoning, not reasoning_format.
// No tools, web search, fallback provider, or automatic retries.
async function groqJson({key,model=DEFAULT_MODEL,schema,instructions,input,maxTokens=1500,name,
 fetcher=fetch,reasoningEffort='low',safeSchema=false,plainJson=false,timeoutMs=13500,totalTimeoutMs=timeoutMs,now=Date.now,trace,log=(event,fields)=>console.info(event,fields)}){
 if(model!==DEFAULT_MODEL)throw Error('unsupported-groq-model');
 if(!key)throw Object.assign(Error('missing-groq-key'),{failureKind:'provider-auth',status:401});
 const phase=name==='islam_conversation_answer'?'answer':name==='islam_search_plan'?'plan':name==='islam_grounding_review'?'review':'check';
 const started=now(),budget=Math.max(1,Math.floor(Math.min(13500,timeoutMs,totalTimeoutMs)));
 const body={model,messages:[{role:'system',content:instructions+(safeSchema?'\nReturn a single valid JSON object matching this schema exactly; no markdown or extra fields. Use normal JSON escaping, avoid unnecessary embedded quotation marks. Schema: '+JSON.stringify(schema):'')},{role:'user',content:JSON.stringify(input)}],
  reasoning_effort:reasoningEffort,include_reasoning:false,temperature:safeSchema?0.15:undefined,
  max_completion_tokens:safeSchema?Math.min(2400,maxTokens):phase==='plan'?Math.min(1100,Math.max(maxTokens,1000)):Math.min(2400,maxTokens),
  response_format:plainJson?undefined:safeSchema?{type:'json_object'}:{type:'json_schema',json_schema:{name:name||'islam_provider_check',strict:true,schema}}};
 let reading=false;
 try{
  trace?.addSecret(key);
  trace?.record('groq_request',{phase,model,attempt:1,timeoutMs:budget,body});
  const response=await fetcher(ENDPOINT,{method:'POST',signal:AbortSignal.timeout(budget),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!response.ok){
   let providerCode=null;
   try{const errorBody=await response.json(),code=errorBody?.error?.code;
    if(typeof code==='string'&&/^[a-z0-9_.-]{1,80}$/i.test(code))providerCode=code;
   }catch{}
   throw Object.assign(Error('groq-unavailable'),{status:response.status,providerCode,
    failureKind:[401,403].includes(response.status)?'provider-auth':response.status===429?'quota':'provider'});
  }
  reading=true;
  const payload=await response.json(),choice=payload.choices?.[0],message=choice?.message;
  const returnedText=typeof message?.content==='string'?message.content:'';
  // Trace only visible output. Do not capture model reasoning or provider headers.
  trace?.record('groq_response',{phase,model,attempt:1,httpStatus:response.status||200,elapsedMs:now()-started,
   finishReason:choice?.finish_reason||null,usage:payload.usage?{promptTokens:payload.usage.prompt_tokens,
   completionTokens:payload.usage.completion_tokens,totalTokens:payload.usage.total_tokens}:null,returnedText});
  if(choice?.finish_reason!=='stop'||message?.refusal||message?.tool_calls?.length||!returnedText)
   throw Object.assign(Error('groq-blocked-or-incomplete'),{failureKind:'response'});
  const result=safeSchema?parseChecked(returnedText,schema):JSON.parse(returnedText);
  log('groq-request-complete',{phase,model,durationMs:now()-started,status:response.status||200,
   totalTokens:payload.usage?.total_tokens??null});
  return result;
 }catch(error){
  error.failureKind=error.failureKind||(['TimeoutError','AbortError'].includes(error.name)?'timeout':
   error instanceof SyntaxError||reading?'parse':'network');
  const fields={phase,model,attempt:1,durationMs:now()-started,type:error.name,httpStatus:error.status||null,kind:error.failureKind,providerCode:error.providerCode||null,retry:false};
  trace?.record('groq_failure',fields);log('groq-request-failed',fields);throw error;
 }
}
// JSON object mode avoids the observed strict schema 400 errors. Validate all
// fields locally; a syntactically valid object is NOT enough.
function conforms(value,schema,depth=0){
 if(depth>20||!schema||typeof schema!=='object')return false;
 if(schema.enum&&!schema.enum.includes(value))return false;
 if(schema.type==='object'){
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const props=schema.properties||{};
  if(!(schema.required||[]).every(k=>Object.hasOwn(value,k)))return false;
  return Object.keys(value).every(k=>Object.hasOwn(props,k)?conforms(value[k],props[k],depth+1):schema.additionalProperties!==false);
 }
 if(schema.type==='array')return Array.isArray(value)&&value.length<=60&&value.every(v=>conforms(v,schema.items,depth+1));
 if(schema.type==='string')return typeof value==='string'&&value.length<=5000;
 if(schema.type==='boolean')return typeof value==='boolean';
 if(schema.type==='integer')return Number.isSafeInteger(value);
 if(schema.type==='number')return Number.isFinite(value);
 return false;
}
function parseChecked(text,schema){
 if(typeof text!=='string'||text.length>50000)throw Object.assign(Error('groq-invalid-json-size'),{failureKind:'parse'});
 let v;try{v=JSON.parse(text);}catch(e){
  // Repair only the observed double-escaped embedded quote syntax error,
  // then require full validation. Never fill in missing or truncated JSON.
  try{v=JSON.parse(text.replace(/\\\\(?=")/g,'\\'));}catch{throw Object.assign(Error('groq-invalid-json'),{failureKind:'parse'});}
 }
 // Search categories are untrusted retrieval suggestions, not claims.
 // Recover an otherwise valid plan/review when its only schema mismatch is
 // an unknown source kind, by searching all local collections. Never relax
 // status, language, statements, support/IDs, dates or any answer field.
 if(!conforms(v,schema)&&v&&typeof v==='object'&&!Array.isArray(v)){
  const normalized=structuredClone(v);
  for(const field of ['facets','sourceHints','repair_queries']){
   const allowed=schema?.properties?.[field]?.items?.properties?.kind?.enum;
   if(!allowed?.includes('all')||!Array.isArray(normalized[field]))continue;
   for(const row of normalized[field])if(row&&typeof row.kind==='string'&&!allowed.includes(row.kind))row.kind='all';
  }
  if(conforms(normalized,schema))v=normalized;
 }
 if(!conforms(v,schema))throw Object.assign(Error('groq-schema-mismatch'),{failureKind:'parse'});
 return v;
}
module.exports={groqJson,DEFAULT_MODEL,ENDPOINT,parseChecked,conforms};
