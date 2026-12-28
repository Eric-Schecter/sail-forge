// Offline checks. No credentials, live model, network or Cloudflare account.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import worker,{DesignQuota} from '../../cloudflare/public-worker.mjs'
import {decisions,fields} from '../../src/roles/design-fields.js'

const config=JSON.parse(readFileSync(new URL('../../cloudflare/wrangler.public.jsonc',import.meta.url)))
assert.equal(config.name,'sailforge-design')
assert.deepEqual(config.migrations[0].new_sqlite_classes,['DesignQuota'])
assert.equal(config.durable_objects.bindings[0].name,'DESIGN_QUOTA')
const origin='https://eric-schecter.github.io',ip='192.0.2.1'
const secret='fake-key-for-unit-tests',hidden='NEVER_FORWARD'
const url='https://site.invalid/api/glm'
const originalFetch=globalThis.fetch,clock=Date.now
let now=Date.parse('2026-06-01T03:00:00Z'),calls=0,upstream,instructions
const sse=(finish='stop')=>new Response('data: '+JSON.stringify({model:'glm-4.6v-flash',
  choices:[{delta:{content:'新船',reasoning_content:hidden},finish_reason:finish}]})+'\n\ndata: [DONE]\n\n')
function fixture(options={}){
  const db=new Map()
  const storage={transactionSync:fn=>fn(),kv:{
    get:k=>structuredClone(db.get(k)),put:(k,v)=>db.set(k,structuredClone(v))
  }}
  const env={...config.vars,ZHIPU_API_KEY:secret,...options}
  const reload=()=>new DesignQuota({storage},env)
  let counter=reload()
  env.DESIGN_QUOTA={getByName(name){
    assert.equal(name,'sailforge-v1')
    return {fetch:(u,init)=>counter.fetch(new Request(u,init))}
  }}
  return {env,db,restart(){counter=reload()}}
}

async function call(env,{method='POST',address=url,from=origin,visitor=ip,headers={},body={prompt:'码头战船'}}={}){
  const h=new Headers(headers)
  if(from)h.set('Origin',from)
  if(visitor)h.set('CF-Connecting-IP',visitor)
  if(method==='POST'&&!h.has('Content-Type'))h.set('Content-Type','application/json')
  const req=new Request(address,{method,headers:h,body:method==='POST'?
    typeof body==='string'?body:JSON.stringify(body):undefined})
  const pending=[]
  const response=await worker.fetch(req,env,{waitUntil:p=>pending.push(p)})
  const text=await response.text()
  await Promise.all(pending)
  for(const marker of [secret,hidden])assert(!text.includes(marker)&&!JSON.stringify([...response.headers]).includes(marker))
  if(from!==origin)assert(!response.headers.has('access-control-allow-origin'))
  return {status:response.status,headers:response.headers,text}
}

try{
  Date.now=()=>now
  globalThis.fetch=async(u,init)=>{
    calls++
    assert.equal(u,'https://open.bigmodel.cn/api/paas/v4/chat/completions')
    assert.equal(init.redirect,'manual')
    assert.equal(init.headers.Authorization,'Bearer '+secret)
    assert(!JSON.stringify(init).includes(ip))
    const body=JSON.parse(init.body)
    assert.deepEqual([body.model,body.stream,body.max_tokens],['glm-4.6v-flash',true,1300])
    instructions=body.messages[0].content
    return upstream()
  }
  const {env,db}=fixture()
  const check=async(code,opts,e=env)=>{
    const result=await call(e,opts)
    assert.equal(result.status,code,result.text)
    return result
  }
  const health={method:'GET',address:'https://site.invalid/health',from:null}
  await check(200,health)
  await check(503,health,{...env,ZHIPU_API_KEY:''})
  const pre=await check(204,{method:'OPTIONS',headers:{'Access-Control-Request-Method':'POST'}})
  assert.equal(pre.headers.get('access-control-allow-origin'),origin)
  assert.equal(pre.headers.get('access-control-allow-headers'),'Content-Type')
  for(const from of [null,'null',origin+'.example.invalid','http://127.0.0.1:54947'])await check(403,{from})
  for(const ref of ['not-a-url',origin+'/other/',origin+'/sail-forge-bad/',origin+'/sail-forge/../other/','https://evil.invalid/']){
    await check(403,{headers:{Referer:ref}})
  }
  await check(403,{visitor:null})
  await check(405,{method:'GET'})
  await check(404,{address:url+'?url=other'})
  await check(415,{headers:{'Content-Type':'text/plain'}})
  await check(413,{body:' '.repeat(2400001)})
  for(const body of ['{',{},['x'],{prompt:' '},{prompt:'x'.repeat(641)},{prompt:'abc',model:'other'},
    {prompt:'abc',image:'https://example.invalid/'},{prompt:'',image:'data:image/png;base64,AAAA'}])await check(400,{body})
  for(const patch of [{DAILY_TOTAL:'NaN'},{ZHIPU_API_KEY:''},{DESIGN_QUOTA:null},
    {DESIGN_QUOTA:{getByName(){throw Error(secret)}}},{DESIGN_QUOTA:{getByName:()=>({fetch:()=>new Response('bad')})}}]){
    await check(503,{}, {...env,...patch})
  }
  assert.equal(calls,0)
  upstream=()=>sse()
  const ok=await check(200,{headers:{Referer:origin+'/sail-forge/'}})
  const vocabulary=JSON.parse(instructions.split('\n').at(-1))
  assert.deepEqual(Object.keys(vocabulary),[...fields,'summary'])
  assert.deepEqual(fields.slice(0,2),['size','beam'])
  for(const k of fields)if(k!=='sails')assert.equal(vocabulary[k].split('/').join(''),decisions[k][0])
  assert.deepEqual(ok.text.trim().split('\n').map(line=>JSON.parse(line)),[{text:'新船'},{done:true,model:'glm-4.6v-flash'}])
  assert.equal(ok.headers.get('access-control-allow-origin'),origin)
  assert.equal(ok.headers.get('timing-allow-origin'),origin)
  assert.match(ok.headers.get('server-timing'),/^upstream;dur=\d+$/)
  assert.match(ok.headers.get('content-type'),/^application\/x-ndjson/)
  assert(![ip,secret,'码头战船'].some(v=>JSON.stringify([...db]).includes(v)))
  upstream=()=>sse('length')
  const partial=await check(200,{headers:{Referer:origin+'/'}})
  assert(partial.text.includes('"error"')&&!partial.text.includes('"done"'))
  upstream=()=>Response.json({error:{message:hidden+secret}},{status:401})
  await check(502)
  assert.equal((await check(429)).headers.get('retry-after'),'60')
  assert.equal(calls,3)
  now+=60000
  upstream=()=>{throw Error(hidden+secret)}
  await check(502)
  upstream=()=>sse()
  const burst=fixture()
  const concurrent=await Promise.all(Array.from({length:6},()=>call(burst.env)))
  assert.equal(concurrent.filter(r=>r.status===200).length,3)
  assert.equal(concurrent.filter(r=>r.status===429).length,3)
  burst.restart()
  await check(429,{},burst.env)
  for(let i=0;i<7;i++){now+=60000;await check(200,{},burst.env)}
  now+=60000
  assert.match((await check(429,{},burst.env)).text,/当前网络/)
  const global=fixture()
  const all=await Promise.all(Array.from({length:107},(_,i)=>call(global.env,{visitor:'192.0.2.'+(i+1)})))
  assert.equal(all.filter(r=>r.status===200).length,100)
  assert.equal(all.filter(r=>r.status===429&&r.text.includes('全站')).length,7)
  now=Date.parse('2026-06-01T15:59:59Z')
  assert.equal((await check(429,{},global.env)).headers.get('retry-after'),'1')
  const overlap=fixture()
  for(let i=0;i<3;i++)await check(200,{},overlap.env)
  now+=1000
  await check(200,{},global.env)
  await check(200,{},burst.env)
  assert.equal((await check(429,{},overlap.env)).headers.get('retry-after'),'59')
  console.log('PASS origin, referrer, CORS, validation, streaming, redaction, quota outages, parallel 3/min, 10/IP/day, 100/day, Beijing midnight')
}finally{
  globalThis.fetch=originalFetch
  Date.now=clock
}
