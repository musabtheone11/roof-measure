import test from 'node:test';
import assert from 'node:assert/strict';
import {readProviderErrorDetails,sanitizeProviderErrorDetails,classifyGatewayFailure,GATEWAY_RETRY} from './provider-error.mjs';

test('HTTP diagnostics preserve allowlisted JSON fields, request ID and Retry-After while redacting credentials',async()=>{
  const response=new Response(JSON.stringify({error:{code:'upstream_unavailable',type:'server_error',param:'model',message:'api_key=test-key Bearer hidden-token; retry later',debug:'must not persist'},request_id:'body-id',other:'must not persist'}),
    {status:503,headers:{'content-type':'application/json','x-request-id':'header-id','retry-after':'12'}});
  const details=await readProviderErrorDetails(response,{apiKey:'test-key'});
  assert.deepEqual(details,{httpStatus:503,requestId:'header-id',retryAfter:'12',code:'upstream_unavailable',type:'server_error',param:'model',message:'api_key=[REDACTED] Bearer [REDACTED]; retry later',retryAfterMs:12000,bodyStatus:'parsed'});
  assert.doesNotMatch(JSON.stringify(details),/test-key|hidden-token|must not persist/);
  const quoted=sanitizeProviderErrorDetails({message:'"api_key": "another-secret", authorization=Bearer unknown-secret'});
  assert.doesNotMatch(JSON.stringify(quoted),/another-secret|unknown-secret/);
});
test('HTML and malformed/array JSON bodies never become stored diagnostic messages',async()=>{
  for(const [body,headers]of [['<html>private debug</html>',{'content-type':'text/html'}],['not json',{}],['["private debug"]',{}]]) {
    const details=await readProviderErrorDetails(new Response(body,{status:502,headers}));
    assert.equal(details.httpStatus,502);assert.equal(details.bodyStatus,'not-json');assert.equal(details.message,undefined);assert.doesNotMatch(JSON.stringify(details),/private debug/);
  }
  const nested=await readProviderErrorDetails(new Response('{"error":{"message":"<html>private debug</html>"}}',{status:500}));assert.equal(nested.message,undefined);
});
test('error bodies are bounded to8KiB even without Content-Length and persisted details to2KiB',async()=>{
  for(const headers of [{},{'content-length':'9000'}]) {
    const details=await readProviderErrorDetails(new Response('x'.repeat(9000),{status:500,headers}));
    assert.equal(details.bodyStatus,'oversized');assert.equal(details.message,undefined);
  }
  const details=sanitizeProviderErrorDetails({httpStatus:400,code:'x'.repeat(5000),type:'y'.repeat(5000),param:'z'.repeat(5000),requestId:'i'.repeat(5000),message:'🛠'.repeat(5000),rawBody:'never',bodyStatus:'parsed'});
  assert.ok(Buffer.byteLength(JSON.stringify(details))<=2048);assert.equal(details.rawBody,undefined);
});
test('header date retry delay, JSON request ID fallback and malformed headers stay bounded',async()=>{
  const details=await readProviderErrorDetails(new Response('{"error":{"message":"retry"},"request_id":"json-id"}',{status:429,headers:{'retry-after':'Thu, 01 Jan 1970 00:00:05 GMT'}}),{now:()=>1000});
  assert.equal(details.requestId,'json-id');assert.equal(details.retryAfterMs,4000);
  const bad=await readProviderErrorDetails(new Response('{}',{status:429,headers:{'retry-after':'not-a-delay'}}));assert.equal(bad.retryAfterMs,undefined);
  const huge=await readProviderErrorDetails(new Response('{}',{status:429,headers:{'retry-after':'999999999999999999999'}}));assert.equal(huge.retryAfterMs,30*86400000);
});
test('aborting a stalled diagnostic stream cancels the read and stores only safe header metadata',async()=>{
  let cancelled=false;const controller=new AbortController();
  const body=new ReadableStream({start(){},cancel(){cancelled=true;}});
  const pending=readProviderErrorDetails(new Response(body,{status:504,headers:{'x-request-id':'timeout-id'}}),{signal:controller.signal});
  controller.abort();const details=await pending;assert.equal(cancelled,true);assert.equal(details.httpStatus,504);assert.equal(details.requestId,'timeout-id');assert.equal(details.bodyStatus,'unavailable');assert.equal(details.message,undefined);
});
test('a cancellation hook that never settles cannot hold an oversized diagnostic response open',async()=>{
  let cancelled=false;const body=new ReadableStream({start(){},cancel(){cancelled=true;return new Promise(()=>{});}});
  const details=await readProviderErrorDetails(new Response(body,{status:500,headers:{'content-length':'9000'}}));
  assert.equal(cancelled,true);assert.equal(details.bodyStatus,'oversized');
});

const gateway=(status,details={},extra={})=>Object.assign(new Error('HTTP '+status),{code:'UPSTREAM_HTTP',status,errorDetails:{httpStatus:status,bodyStatus:'not-json',...details},...extra});
test('a fast 502/503/504 with a readable body and no billing evidence is a gateway rejection; the wait honours Retry-After within 65 s',()=>{
  assert.deepEqual(GATEWAY_RETRY,{statuses:[502,503,504],fastMs:15000,defaultWaitMs:10000,maxWaitMs:65000});
  assert.deepEqual(classifyGatewayFailure(gateway(502,{retryAfterMs:60000},{retryAfterMs:60000}),{elapsedMs:900}),{rejected:true,retryable:true,waitMs:60000,status:502,retryAfterMs:60000});
  assert.deepEqual(classifyGatewayFailure(gateway(503,{bodyStatus:'parsed'}),{elapsedMs:7900}),{rejected:true,retryable:true,waitMs:10000,status:503,retryAfterMs:null});
  assert.deepEqual(classifyGatewayFailure(gateway(504,{bodyStatus:'empty',retryAfterMs:2000}),{elapsedMs:0}),{rejected:true,retryable:true,waitMs:10000,status:504,retryAfterMs:2000});
  assert.deepEqual(classifyGatewayFailure(gateway(502,{},{retryAfterMs:65000}),{elapsedMs:15000}),{rejected:true,retryable:true,waitMs:65000,status:502,retryAfterMs:65000});
  assert.deepEqual(classifyGatewayFailure(gateway(502,{retryAfterMs:65001}),{elapsedMs:400}),{rejected:true,retryable:false,waitMs:null,status:502,retryAfterMs:65001});
});
test('the gateway classifier fails closed on slow, unreadable, billed or non-gateway failures and on missing facts',()=>{
  const no={rejected:false,retryable:false,waitMs:null};
  const cases=[
    [gateway(504),{elapsedMs:15001}],[gateway(500),{elapsedMs:100}],[gateway(429),{elapsedMs:100}],[gateway(400),{elapsedMs:100}],
    [gateway(503),{}],[gateway(503),{elapsedMs:null}],[gateway(503),{elapsedMs:NaN}],[gateway(503),{elapsedMs:-1}],[gateway(503),undefined],
    [Object.assign(new Error('x'),{code:'UPSTREAM_HTTP',status:503}),{elapsedMs:100}],
    [gateway(503,{httpStatus:502}),{elapsedMs:100}],[gateway(503,{bodyStatus:'oversized'}),{elapsedMs:100}],[gateway(503,{bodyStatus:'unavailable'}),{elapsedMs:100}],
    [gateway(503,{bodyStatus:undefined}),{elapsedMs:100}],[gateway(503,{bodyStatus:'parsed',billingEvidence:true}),{elapsedMs:100}],
    [Object.assign(new Error('x'),{code:'TIMEOUT'}),{elapsedMs:100}],[Object.assign(new Error('x'),{code:'NETWORK_ERROR'}),{elapsedMs:100}],
    [Object.assign(new Error('x'),{code:'STREAM_INVALID_CHOICE',status:503,errorDetails:{httpStatus:503,bodyStatus:'parsed'}}),{elapsedMs:100}],
    [null,{elapsedMs:100}],[{code:'UPSTREAM_HTTP',status:'503',errorDetails:{httpStatus:'503',bodyStatus:'parsed'}},{elapsedMs:100}]];
  for(const [error,facts] of cases){const verdict=classifyGatewayFailure(error,facts);
    assert.equal(verdict.rejected,no.rejected,JSON.stringify([error?.code,error?.status,error?.errorDetails,facts]));assert.equal(verdict.retryable,false);assert.equal(verdict.waitMs,null);}
});
test('usage or cost_tokens in an error body is billing evidence and survives sanitizing; other bodies carry no such field',async()=>{
  for(const body of [{error:{message:'late failure'},usage:{cost_tokens:1506}},{error:{message:'late failure',usage:{cost_tokens:0}}},{cost_tokens:12,message:'x'},{error:{cost_tokens:12}}]){
    const details=await readProviderErrorDetails(new Response(JSON.stringify(body),{status:503}));
    assert.equal(details.billingEvidence,true,JSON.stringify(body));assert.equal(details.bodyStatus,'parsed');
    assert.equal(sanitizeProviderErrorDetails(details).billingEvidence,true);
    assert.equal(classifyGatewayFailure({code:'UPSTREAM_HTTP',status:503,errorDetails:details},{elapsedMs:100}).rejected,false);
  }
  for(const response of [new Response(JSON.stringify({error:{message:'plain'}}),{status:503}),new Response('not json',{status:502}),new Response(null,{status:504})])
    assert.equal(Object.hasOwn(await readProviderErrorDetails(response),'billingEvidence'),false);
  for(const value of [false,'true',1,null])assert.equal(Object.hasOwn(sanitizeProviderErrorDetails({httpStatus:503,billingEvidence:value}),'billingEvidence'),false);
});
test('usage anywhere in a readable error body is billing evidence: nested, in an array or in a non-JSON event stream',async()=>{
  const bodies=[
    JSON.stringify({error:{message:'upstream closed the connection'},response:{id:'r1',usage:{cost_tokens:1506}}}),
    JSON.stringify({error:{message:'late failure',metadata:{raw:{cost_tokens:1506}}}}),
    JSON.stringify([{error:'bad gateway',usage:{cost_tokens:1506}}]),
    JSON.stringify({choices:[{finish_reason:'error'}],data:[{usage:{prompt_tokens:9000,cost_tokens:4500}}]}),
    'data: {"error":"bad gateway","usage":{"cost_tokens":1506}}\n\ndata: [DONE]\n\n',
    'upstream failed after billing; cost_tokens=1506',
  ];
  for(const body of bodies)for(const status of [502,503,504]){
    const details=await readProviderErrorDetails(new Response(body,{status}));
    assert.equal(details.billingEvidence,true,body);
    const verdict=classifyGatewayFailure({code:'UPSTREAM_HTTP',status,errorDetails:details},{elapsedMs:900});
    assert.deepEqual([verdict.rejected,verdict.retryable,verdict.waitMs],[false,false,null],'a body that names usage is never a clean gateway rejection: '+body);
  }
  // words in a message are not a usage field, and an ordinary gateway page is still a clean rejection
  for(const body of [JSON.stringify({error:{message:'Service unavailable because of high usage; cost_tokens were not charged'}}),'Bad Gateway','upstream connect error or disconnect/reset before headers']){
    const details=await readProviderErrorDetails(new Response(body,{status:503}));
    assert.equal(Object.hasOwn(details,'billingEvidence'),false,body);
    assert.equal(classifyGatewayFailure({code:'UPSTREAM_HTTP',status:503,errorDetails:details},{elapsedMs:900}).retryable,true);
  }
});
test('a Retry-After header that cannot be read is not treated as no Retry-After: the rejection is recorded but never retried',async()=>{
  for(const header of ['soon','1 minute','60s']){
    const details=await readProviderErrorDetails(new Response('Bad Gateway',{status:502,headers:{'retry-after':header}}));
    assert.equal(details.retryAfter,header);assert.equal(Object.hasOwn(details,'retryAfterMs'),false);
    assert.deepEqual(classifyGatewayFailure({code:'UPSTREAM_HTTP',status:502,retryAfterMs:null,errorDetails:details},{elapsedMs:900}),{rejected:true,retryable:false,waitMs:null,status:502,retryAfterMs:null},header);
  }
  const numeric=await readProviderErrorDetails(new Response('Bad Gateway',{status:502,headers:{'retry-after':'60'}}));
  assert.deepEqual(classifyGatewayFailure({code:'UPSTREAM_HTTP',status:502,retryAfterMs:60000,errorDetails:numeric},{elapsedMs:900}),{rejected:true,retryable:true,waitMs:60000,status:502,retryAfterMs:60000});
});
