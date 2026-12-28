import {endpoint,request as designRequest,explain,pipeDesign} from './glm-protocol.mjs'

const site='https://eric-schecter.github.io'
const encoder=new TextEncoder()
const day=86400000,offset=8*3600000,minute=60000
const maxBytes=2400000

function limits(env){
  const [total,perIP,burst]=[env.DAILY_TOTAL,env.DAILY_PER_IP,env.MINUTE_PER_IP].map(Number)
  if(![total,perIP,burst].every(n=>Number.isSafeInteger(n)&&n>0&&n<=10000))throw Error()
  return {total,perIP,burst}
}

// One named object for the whole site, across all Cloudflare locations.
// The synchronous KV interface is backed by the SQLite migration. Only
// admitted timestamps and keyed, opaque visitor tags are kept in this row.
export class DesignQuota {
  constructor(ctx,env){
    this.storage=ctx.storage
    this.caps=limits(env)
    const salt=this.storage.transactionSync(()=>{
      let value=this.storage.kv.get('salt')
      if(!value){
        value=crypto.getRandomValues(new Uint8Array(32))
        this.storage.kv.put('salt',value)
      }
      return value
    })
    this.key=crypto.subtle.importKey('raw',salt,{name:'HMAC',hash:'SHA-256'},false,['sign'])
  }
  async fetch(req){
    const ip=await req.text()
    if(req.method!=='POST'||!/^[0-9a-f:.]{2,45}$/i.test(ip))return new Response(null,{status:400})
    const digest=await crypto.subtle.sign('HMAC',await this.key,encoder.encode(ip))
    const tag=btoa(String.fromCharCode(...new Uint8Array(digest,0,16)))
    const result=this.storage.transactionSync(()=>{
      const now=Date.now(),today=Math.floor((now+offset)/day)*day-offset
      const current=this.storage.kv.get('admitted')??[]
      const recent=current.filter(([t])=>t>=today||t>now-minute)
      const daily=recent.filter(([t])=>t>=today)
      const {total,perIP,burst}=this.caps
      if(daily.length>=total)return ['site',today+day-now]
      if(daily.filter(([,v])=>v===tag).length>=perIP)return ['visitor',today+day-now]
      const rolling=recent.filter(([t,v])=>v===tag&&t>now-minute)
      if(rolling.length>=burst)return ['minute',rolling[rolling.length-burst][0]+minute-now]
      recent.push([now,tag])
      this.storage.kv.put('admitted',recent)
      return null
    })
    if(!result)return new Response(null,{status:204})
    return Response.json({reason:result[0],retry:Math.ceil(result[1]/1000)},{status:429})
  }
}

function validPage(value){
  if(!value)return true
  try{
    const u=new URL(value)
    // Browsers normally send just the origin on a cross-origin request.
    return u.origin===site&&!u.username&&!u.password&&
      (u.pathname==='/'||u.pathname.startsWith('/sail-forge/'))
  }catch{return false}
}

async function readDesign(req){
  if(Number(req.headers.get('Content-Length'))>maxBytes)return null
  let bytes=0,text=''
  const decoder=new TextDecoder('utf-8',{fatal:true})
  for await(const chunk of req.body){
    if((bytes+=chunk.byteLength)>maxBytes)return null
    text+=decoder.decode(chunk,{stream:true})
  }
  const input=JSON.parse(text+decoder.decode())
  const fields=['prompt','image','measured','evidence','fixed','caption','variation']
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!fields.includes(key)))throw Error()
  if(input.image!=null&&!(typeof input.image==='string'&&
      (input.image.startsWith('data:image/png;base64,iVBORw0KGgo')||input.image.startsWith('data:image/jpeg;base64,/9j/'))))throw Error()
  return designRequest(input)
}

async function upstreamDesign(body,env,ctx,headers,fail){
  const abort=new AbortController()
  const sent=Date.now()
  const timer=setTimeout(()=>abort.abort(),115000)
  const stop=()=>{clearTimeout(timer);abort.abort()}
  let response
  try{
    response=await fetch(endpoint,{method:'POST',redirect:'manual',signal:abort.signal,
      headers:{Authorization:'Bearer '+env.ZHIPU_API_KEY,'Content-Type':'application/json',Accept:'text/event-stream'},
      body:JSON.stringify(body)})
    if(!response.ok){
      const details=response.status>=400?await response.json().catch(()=>null):null
      stop()
      return fail(response.status===429?429:502,explain(response.status,details))
    }
  }catch{
    const timeout=abort.signal.aborted
    stop()
    return fail(timeout?504:502,timeout?'智谱响应超时。':'无法连接智谱服务。')
  }
  const {readable,writable}=new TransformStream()
  const writer=writable.getWriter()
  const send=event=>writer.write(encoder.encode(JSON.stringify(event)+'\n'))
  writer.closed.catch(stop)
  ctx.waitUntil((async()=>{
    try{await pipeDesign(response,send)}
    catch{await send({error:'智谱返回的数据流中断或不完整。'}).catch(()=>{})}
    finally{stop();await writer.close().catch(()=>{})}
  })())
  headers.set('Content-Type','application/x-ndjson; charset=utf-8')
  headers.set('Server-Timing','upstream;dur='+(Date.now()-sent))
  headers.set('Timing-Allow-Origin',site)
  return new Response(readable,{headers})
}

const denied={
  site:'今天的全站生成次数已用完，北京时间零点恢复。',
  visitor:'当前网络今天的生成次数已用完，北京时间零点恢复。',
  minute:'生成过于频繁，请稍后再试。'
}
export default {
  async fetch(req,env,ctx){
    const url=new URL(req.url),origin=req.headers.get('Origin')
    const headers=new Headers({'Cache-Control':'no-store, no-transform','Vary':'Origin',
      'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'})
    const fail=(status,error)=>Response.json({error},{status,headers})
    const health=req.method==='GET'&&url.pathname==='/health'
    if(url.protocol!=='https:'||url.search)return fail(404,'接口不存在。')
    if((!health||origin!==null)&&origin!==site||!validPage(req.headers.get('Referer')))return fail(403,'来源未获授权。')
    if(origin===site)headers.set('Access-Control-Allow-Origin',site)
    if(!health&&url.pathname!=='/api/glm')return fail(404,'接口不存在。')
    if(req.method==='OPTIONS'){
      if(req.headers.get('Access-Control-Request-Method')!=='POST')return fail(405,'只支持生成请求。')
      headers.set('Access-Control-Allow-Methods','POST')
      headers.set('Access-Control-Allow-Headers','Content-Type')
      headers.set('Access-Control-Max-Age','600')
      return new Response(null,{status:204,headers})
    }
    if(!health&&req.method!=='POST')return fail(405,'只支持生成请求。')
    const unavailable=()=>fail(503,'设计服务暂不可用，请稍后重试。')
    if(!env.ZHIPU_API_KEY?.trim()||!env.DESIGN_QUOTA)return unavailable()
    try{limits(env)}catch{return unavailable()}
    if(health)return Response.json({ok:true},{headers})
    if(req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')return fail(415,'请发送 JSON。')
    const ip=req.headers.get('CF-Connecting-IP')
    if(!ip||!/^[0-9a-f:.]{2,45}$/i.test(ip))return fail(403,'无法校验请求来源。')
    let body
    try{body=await readDesign(req)}catch{return fail(400,'请检查设计描述和参考图。')}
    if(!body)return fail(413,'请求过大，请缩小参考图。')
    // Reserve one attempt before the sole upstream request. No retries or
    // refunds on vendor failure, disconnect or stream truncation.
    try{
      const quota=env.DESIGN_QUOTA.getByName('sailforge-v1')
      const admission=await quota.fetch('https://quota.internal/take',{method:'POST',body:ip})
      if(admission.status===429){
        const {reason,retry}=await admission.json()
        if(!Object.hasOwn(denied,reason)||!Number.isInteger(retry)||retry<=0)return unavailable()
        headers.set('Retry-After',String(retry))
        headers.set('Access-Control-Expose-Headers','Retry-After')
        return fail(429,denied[reason])
      }
      if(admission.status!==204)return unavailable()
    }catch{return unavailable()}
    return upstreamDesign(body,env,ctx,headers,fail)
  }
}
