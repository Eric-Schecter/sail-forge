// Offline Worker contract. Install the fake transport before importing the
// Worker so even a module-scoped reference to fetch cannot call the vendor.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'

const origin='http://127.0.0.1:54947',pages='https://eric-schecter.github.io'
const path='/api/glm',ip='192.0.2.42',model='glm-4.6v-flash'
const key='dummy-secret',token=randomBytes(32).toString('hex')
const hidden='DO_NOT_FORWARD',prompt='三桅商船'
const calls=[],limits=[]
const env={
  ALLOWED_ORIGINS:origin+','+pages,ZHIPU_API_KEY:key,PREVIEW_TOKEN:token,
  DESIGN_LIMIT:{async limit({key}){limits.push(key);return {success:true}}}
}
const original=globalThis.fetch
let upstream
globalThis.fetch=async(url,init)=>{
  const req=new Request(url,init)
  calls.push({url:req.url,method:req.method,redirect:req.redirect,headers:req.headers,body:await req.json()})
  return upstream()
}

try{
  const {default:worker}=await import('../../cloudflare/worker.mjs')
  async function run(status,{method='POST',route=path,from=origin,auth='Bearer '+token,
    type='application/json',raw,body={prompt},bindings={},extra={}}={}){
    const headers={'CF-Connecting-IP':ip,...extra}
    if(from)headers.Origin=from
    if(auth)headers.Authorization=auth
    if(type)headers['Content-Type']=type
    const req=new Request('https://worker.invalid'+route,{method,headers,
      body:method==='POST'?raw??JSON.stringify(body):undefined})
    const pending=[]
    const res=await worker.fetch(req,{...env,...bindings},{waitUntil(task){pending.push(task)}})
    const text=await res.text()
    await Promise.all(pending)
    assert([status].flat().includes(res.status),method+' '+route+' expected '+status+', got '+res.status)
    for(const value of [key,token,hidden]){
      assert(!text.includes(value)&&!JSON.stringify([...res.headers]).includes(value),'leaked private data')
    }
    const allow=res.headers.get('Access-Control-Allow-Origin')
    if(from===origin||from===pages)assert.equal(allow,from)
    else assert(!allow,'untrusted origin received CORS access')
    return {headers:res.headers,text}
  }

  const preflight={method:'OPTIONS',auth:null,type:null,from:pages,extra:{
    'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'}}
  const pre=await run([200,204],preflight)
  assert.match(pre.headers.get('Access-Control-Allow-Methods'),/\bPOST\b/i)
  for(const header of ['authorization','content-type']){
    assert(pre.headers.get('Access-Control-Allow-Headers').toLowerCase().split(/,\s*/).includes(header))
  }
  await run(403,{...preflight,from:pages+'.evil.invalid'})
  for(const from of [null,'null',pages+'.evil.invalid','http://127.0.0.1:54948'])await run(403,{from})
  for(const auth of [null,'Bearer wrong','Basic '+token])await run([401,403],{auth})
  await run([401,403,503],{bindings:{PREVIEW_TOKEN:''}})
  await run(503,{bindings:{ZHIPU_API_KEY:''}})
  await run(404,{route:'/api/not-glm'})
  await run([404,405],{method:'GET'})
  await run([400,403,415],{type:'text/plain'})
  await run(400,{raw:'{'})
  for(const body of [{prompt:'   '},{prompt:'船'.repeat(641)},{prompt,image:'https://example.invalid/x'},
    {prompt,image:'data:image/png;base64,'+'A'.repeat(2200004)}]){
    await run([400,413],{body})
  }
  await run(413,{raw:' '.repeat(2400001)+JSON.stringify({prompt})})
  await run(429,{bindings:{DESIGN_LIMIT:{limit:async()=>({success:false})}}})
  assert.equal(calls.length,0,'rejected requests must never reach GLM')

  const sse=(finish='stop')=>{
    const event=(content,finish_reason)=>'data: '+JSON.stringify({model,
      choices:[{delta:{content,reasoning_content:hidden},finish_reason}]})+'\r\n\r\n'
    const bytes=new TextEncoder().encode(event('三桅')+event('商船',finish)+'data: [DONE]\n\n')
    return new Response(new ReadableStream({start(controller){
      for(const b of bytes)controller.enqueue(Uint8Array.of(b))
      controller.close()
    }}),{headers:{'Content-Type':'text/event-stream'}})
  }
  upstream=()=>sse()
  limits.length=0
  const ok=await run(200,{from:pages})
  assert(limits.some(value=>String(value).includes(ip)),'visitor IP missing from rate limit key')
  assert.equal(calls.length,1)
  const call=calls[0]
  assert.equal(call.url,'https://open.bigmodel.cn/api/paas/v4/chat/completions')
  assert.equal(call.method,'POST')
  assert.equal(call.redirect,'manual')
  assert.equal(call.headers.get('authorization'),'Bearer '+key)
  assert(!JSON.stringify(call.body).includes(token))
  assert.equal(call.body.model,model)
  assert.equal(call.body.stream,true)
  assert(JSON.stringify(call.body.messages).includes(prompt))
  assert.match(ok.headers.get('Content-Type'),/^application\/x-ndjson/i)
  assert.match(ok.text,/\n$/)
  const messages=ok.text.trimEnd().split('\n').map(line=>JSON.parse(line))
  assert.deepEqual(messages.slice(0,-1),[{text:'三桅'},{text:'商船'}])
  assert.equal(messages.at(-1).done,true)
  assert.equal(messages.at(-1).model,model)

  upstream=()=>sse('length')
  const cut=await run(200)
  const events=cut.text.trimEnd().split('\n').map(line=>JSON.parse(line))
  assert(!events.some(event=>event.done))
  assert(events.at(-1).error,'incomplete output must not be reported as a finished design')
  upstream=()=>Response.json({error:{code:'1113',message:hidden+key}},{status:429})
  await run(429)
  upstream=()=>Response.redirect('https://other.invalid/',307)
  await run(502)
  upstream=()=>{throw Error(hidden+key)}
  await run([502,503])
  console.log('PASS: Worker origin, preflight, preview token, IP limit, input size, GLM streaming and redaction (offline)')
}finally{
  globalThis.fetch=original
}
