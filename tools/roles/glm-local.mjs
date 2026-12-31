// Local experiment, separate origin and history. Only the dedicated editor
// may submit a design. No arbitrary completion endpoint or model selection.
import {createServer} from 'node:http'
import {setTimeout as sleep} from 'node:timers/promises'
import {spawn} from 'node:child_process'
import {createReadStream,existsSync,readFileSync} from 'node:fs'
import {localZhipuKey} from './windows-secret.mjs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {endpoint,request,explain,pipeDesign} from '../../cloudflare/glm-protocol.mjs'
export {pipeDesign}

// Only the local bridge retries explicit overloads. Preserve the provider's
// requested delay when supplied, with the overall deadline still in force.
export function overloadDelay(attempt,retryAfter,now=Date.now()){
  if(retryAfter){
    const delay=/^\d+$/.test(retryAfter)?Number(retryAfter)*1000:Date.parse(retryAfter)-now
    if(Number.isFinite(delay)&&delay>0)return Math.min(delay,115000)
  }
  return 1500*2**attempt
}

const review=/^\/compare\/((?:first\/)?(?:index\.html|compare\.png|(?:qwen|glm)\/(?:royal|ottoman)(?:\.glb|-(?:front|side|back|quarter|sea)\.png)))$/
const media={html:'text/html; charset=utf-8',png:'image/png',glb:'model/gltf-binary'}
const fail=(res,status,error)=>res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify({error}))
// The retrieval preview is static. Do not expose the workspace, model
// training data or the local API bridge on this origin.
const retrievalAssets=new Map([
  ['/index-vectors.json','application/json'],
  ['/vision-index.json','application/json'],
  ['/vision-mlp.json','application/json'],
  ['/vision-rig.json','application/json'],
  ['/vision-unified.json','application/json'],
  ['/vision-style.json','application/json'],
  ['/vision-contour.json','application/json'],
  ['/runtime/vision-worker.mjs','text/javascript'],
  ['/runtime/ort.wasm.min.mjs','text/javascript'],
  ['/models/Xenova/dinov2-small/onnx/model_quantized.onnx','application/octet-stream'],
  ['/ship-mlp-v2.json','application/json'],
  ['/ship-mlp-v3.json','application/json'],
  ['/ship-mlp-v4.json','application/json'],
  ['/runtime/transformers.min.js','text/javascript'],
  ['/runtime/ort-wasm-simd-threaded.mjs','text/javascript'],
  ['/runtime/ort-wasm-simd-threaded.wasm','application/wasm'],
  ...['config.json','tokenizer.json','tokenizer_config.json'].map(f=>['/models/Xenova/bge-small-zh-v1.5/'+f,'application/json']),
  ['/models/Xenova/bge-small-zh-v1.5/onnx/model_quantized.onnx','application/octet-stream'],
  ['/MODEL-NOTICES.txt','text/plain; charset=utf-8']
])
export async function serveGLM({port=0,transport=fetch,readKey=localZhipuKey,onProposal,retrieval=false,unified=false,style=false,calibrated=false,contour=false}={}){
  let origin,active=false
  if(contour&&!calibrated)throw Error('Use --contour with --calibrated')
  if(calibrated&&(!retrieval||!style||unified))throw Error('Use --calibrated with --retrieval --style')
  const site=new URL(contour?'../../research/vision/contour/after/':calibrated?'../../research/vision/calibrated/after/':style?'../../research/vision/style/after/':
    unified?'../../research/vision/unified/after/':'../../dist/pages/',import.meta.url)
  const page=retrieval?readFileSync(new URL('index.html',site),'utf8'):
    readFileSync(new URL('../../release/SailForge-GLM.html',import.meta.url))
  if(retrieval&&!page.includes('data-retrieval data-text-only>'))throw Error('Run npm run build:pages before starting the retrieval preview.')
  const production=retrieval&&!style&&!unified
  if(retrieval&&(/<html\b[^>]*\sdata-calibrated[\s>]/.test(page)!==(production||calibrated)||
    /<html\b[^>]*\sdata-contour[\s>]/.test(page)!==(production||contour)))
    throw Error('Wrong preview build for this origin. Rebuild the matching site.')
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('X-Content-Type-Options','nosniff')
    const path=req.url.split('?')[0]
    if('http://'+req.headers.host!==origin)return res.writeHead(403).end()
    if(req.method==='GET'&&(path==='/'||path==='/live.html'||retrieval&&path==='/index.html')){
      return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page)
    }
    if(retrieval&&retrievalAssets.has(path)&&['GET','HEAD'].includes(req.method)){
      const asset=new URL(path.slice(1),site)
      if(!existsSync(asset))return res.writeHead(404).end()
      res.writeHead(200,{'Content-Type':retrievalAssets.get(path),'Cache-Control':'private, no-cache'})
      if(req.method==='HEAD')return res.end()
      const stream=createReadStream(asset)
      stream.once('error',()=>res.destroy())
      res.once('close',()=>stream.destroy())
      return stream.pipe(res)
    }
    if(retrieval)return res.writeHead(404).end()
    // Only the verified captures and GLBs. Never serve logs, original inputs,
    // general workspace paths, or a directory listing.
    const file=review.exec(path)?.[1]
    if(req.method==='GET'&&file){
      const target=new URL('../../research/roles/glm/'+file,import.meta.url)
      if(!existsSync(target))return res.writeHead(404).end()
      res.setHeader('Content-Type',media[file.split('.').at(-1)])
      const stream=createReadStream(target)
      stream.once('error',()=>res.destroy())
      res.once('close',()=>stream.destroy())
      return stream.pipe(res)
    }
    if(path!=='/api/glm'||req.method!=='POST')return res.writeHead(404).end()
    if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')return res.writeHead(403).end()
    if(active)return fail(res,429,'上一艘船仍在设计中。')
    active=true
    const abort=new AbortController()
    const timer=setTimeout(()=>abort.abort(),115000)
    res.on('close',()=>abort.abort())
    try{
      let body
      try{
        let length=0
        const chunks=[]
        for await(const chunk of req){
          length+=chunk.length
          if(length>2400000)return fail(res,413,'参考图过大。')
          chunks.push(chunk)
        }
        body=request(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      }catch{return fail(res,400,'请检查设计描述和参考图。')}
      const start=performance.now()
      const secret=readKey()
      if(!secret)return fail(res,503,'请检查当前用户的智谱凭证和 PowerShell 7。')
      const timing=['local;dur='+Math.round(performance.now()-start)]
      let upstream
      for(let attempt=0;attempt<3;attempt++){
        const sent=performance.now()
        upstream=await transport(endpoint,{method:'POST',redirect:'error',signal:abort.signal,
          headers:{'Authorization':'Bearer '+secret,'Content-Type':'application/json','Accept':'text/event-stream'},
          body:JSON.stringify(body)})
        timing.push('upstream'+(attempt+1)+';dur='+Math.round(performance.now()-sent))
        if(upstream.ok)break
        const error=await upstream.json().catch(()=>null)
        // Only retry transient overloads before any text has been delivered.
        if(attempt===2||abort.signal.aborted||String(error?.error?.code)!=='1305')
          return fail(res,upstream.status,explain(upstream.status,error))
        const delay=overloadDelay(attempt,upstream.headers.get('retry-after'))
        timing.push('backoff'+(attempt+1)+';dur='+delay)
        await sleep(delay,undefined,{signal:abort.signal})
      }
      res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Server-Timing':timing.join(', ')})
      res.flushHeaders()
      await pipeDesign(upstream,event=>{
        onProposal?.(event)
        res.write(JSON.stringify(event)+'\n')
      })
      res.end()
    }catch{
      if(res.destroyed)return
      const error=abort.signal.aborted?'智谱服务超时。':res.headersSent?'智谱返回的数据流中断或不完整。':'无法连接智谱服务，请检查网络。'
      if(!res.headersSent)return fail(res,502,error)
      res.end(JSON.stringify({error})+'\n')
    }finally{clearTimeout(timer);abort.abort();active=false}
  })
  await new Promise((ok,fail)=>server.once('error',fail).listen(port,'127.0.0.1',ok))
  origin='http://127.0.0.1:'+server.address().port
  return {origin,close(){server.close();server.closeAllConnections()}}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const retrieval=process.argv.includes('--retrieval')
  const unified=retrieval&&process.argv.includes('--unified')
  const style=retrieval&&process.argv.includes('--style')
  const calibrated=process.argv.includes('--calibrated')
  const contour=process.argv.includes('--contour')
  const port=retrieval?Number(process.env.PORT||(contour?5230:calibrated?5229:style?5228:unified?5227:5199)):54946
  const {origin,close}=await serveGLM({port,retrieval,unified,style,calibrated,contour}).catch(e=>{
    if(!retrieval&&e.code==='EADDRINUSE')return serveGLM()
    throw e
  })
  const url=retrieval?origin+'/':origin+'/live.html?local&glm&scene=calm&motion=full'
  console.log(url)
  if(process.argv.includes('--open')&&process.platform==='win32')spawn('explorer.exe',[url],{windowsHide:true})
  if(process.argv.includes('--preview'))setTimeout(close,2*3600000).unref()
}
