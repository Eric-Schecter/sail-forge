import {timingSafeEqual} from 'node:crypto'
import {endpoint,request as designRequest,explain,pipeDesign} from './glm-protocol.mjs'

const bytes=new TextEncoder()
const maxBody=2400000
function authorized(header,secret){
  if(!/^[0-9a-f]{64}$/.test(secret)||!/^Bearer [0-9a-f]{64}$/.test(header))return false
  return timingSafeEqual(bytes.encode(header.slice(7)),bytes.encode(secret))
}

// Enforce the limit on bytes actually received, including chunked requests.
async function readDesign(req){
  if(Number(req.headers.get('Content-Length'))>maxBody)return null
  let size=0,body=''
  const decoder=new TextDecoder('utf-8',{fatal:true})
  for await(const chunk of req.body){
    if((size+=chunk.byteLength)>maxBody)return null
    body+=decoder.decode(chunk,{stream:true})
  }
  const input=JSON.parse(body+decoder.decode())
  if(Object.keys(input).some(key=>!['prompt','image','measured','evidence','fixed','caption','variation'].includes(key)))throw Error()
  return designRequest(input)
}

export default {
  async fetch(req,env,ctx){
    const url=new URL(req.url),origin=req.headers.get('Origin')
    const headers=new Headers({'Cache-Control':'no-store, no-transform','Vary':'Origin',
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'})
    const fail=(status,error)=>Response.json({error},{status,headers})
    const allowed=(env.ALLOWED_ORIGINS||'').split(',').map(v=>v.trim())
    if(!origin||origin==='null'||!allowed.includes(origin))return fail(403,'来源未获授权。')
    headers.set('Access-Control-Allow-Origin',origin)
    if(url.pathname!=='/api/glm'||url.search||url.protocol!=='https:')return fail(404,'接口不存在。')
    if(req.method==='OPTIONS'){
      if(req.headers.get('Access-Control-Request-Method')!=='POST')return fail(405,'只支持生成请求。')
      headers.set('Access-Control-Allow-Methods','POST')
      headers.set('Access-Control-Allow-Headers','Authorization, Content-Type')
      headers.set('Access-Control-Max-Age','600')
      return new Response(null,{status:204,headers})
    }
    if(req.method!=='POST')return fail(405,'只支持生成请求。')
    if(!authorized(req.headers.get('Authorization'),env.PREVIEW_TOKEN))return fail(401,'验收凭证无效。')
    if(!env.ZHIPU_API_KEY||!env.DESIGN_LIMIT)return fail(503,'设计服务尚未就绪。')
    if(req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')return fail(415,'请发送 JSON。')
    const ip=req.headers.get('CF-Connecting-IP')
    if(!ip)return fail(403,'无法校验请求来源。')
    try{
      const {success}=await env.DESIGN_LIMIT.limit({key:ip})
      if(!success)return fail(429,'生成过于频繁，请稍等一分钟。')
    }catch{return fail(503,'暂时无法校验生成频率，请稍后再试。')}
    let body
    try{body=await readDesign(req)}catch{return fail(400,'请检查描述和参考图。')}
    if(!body)return fail(413,'参考图过大。')

    // Neither the destination, the model nor chat messages come from the browser.
    const abort=new AbortController()
    const timer=setTimeout(()=>abort.abort(),115000)
    const stop=()=>{clearTimeout(timer);abort.abort()}
    let upstream
    try{
      upstream=await fetch(endpoint,{method:'POST',redirect:'manual',signal:abort.signal,
        headers:{'Authorization':'Bearer '+env.ZHIPU_API_KEY,'Content-Type':'application/json','Accept':'text/event-stream'},
        body:JSON.stringify(body)})
      if(!upstream.ok){
        if(upstream.status>=300&&upstream.status<400){
          stop()
          return fail(502,'智谱地址发生重定向，已停止请求。')
        }
        const details=await upstream.json().catch(()=>null)
        stop()
        return fail(upstream.status===429?429:502,explain(upstream.status,details))
      }
    }catch(e){
      const timeout=abort.signal.aborted
      stop()
      const reason=timeout?'超时':/dns|resolv/i.test(e.message)?'域名解析失败':
        /tls|certificat|ssl/i.test(e.message)?'安全连接失败':
        /disconnect|reset/i.test(e.message)?'连接中断':e instanceof TypeError?'请求参数错误':'连接失败'
      return fail(timeout?504:502,'智谱服务'+reason+'。')
    }
    const {readable,writable}=new TransformStream()
    const writer=writable.getWriter()
    const send=event=>writer.write(bytes.encode(JSON.stringify(event)+'\n'))
    writer.closed.catch(stop)
    ctx.waitUntil((async()=>{
      try{await pipeDesign(upstream,send)}
      catch{await send({error:'智谱返回的数据流中断或不完整。'}).catch(()=>{})}
      finally{stop();await writer.close().catch(()=>{})}
    })())
    headers.set('Content-Type','application/x-ndjson; charset=utf-8')
    return new Response(readable,{headers})
  }
}
