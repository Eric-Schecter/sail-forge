// Transformers.js 4.3.2 normally constructs another Response from the entire
// tensor after reading it into JS. For a >1 GiB decoder this copy can coincide
// with ONNX session allocation. Fill the same browser cache one file at a
// time, streaming directly to storage before creating any inference sessions.
// No model is fetched at startup or for local folders / loopback launchers.
export async function stageRemoteWeights(env,model,progress,storage=globalThis.caches){
  if(!env.useBrowserCache||!storage||typeof TransformStream==='undefined')return
  let cache
  try{cache=await storage.open(env.cacheKey)}catch{return}
  const base=env.remoteHost+model.id+'/resolve/'+model.revision+'/'
  for(const [file,total] of Object.entries(model.files)){
    if(!/\.onnx_data(?:_\d+)?$/.test(file))continue
    const url=base+file
    const old=await cache.match(url)
    if(old){
      const size=old.headers.get('content-length')
      await old.body?.cancel().catch(()=>{})
      if(!size||Number(size)===total)continue
    }
    const response=await env.fetch(url)
    if(response.status!==200||!response.body){
      await response.body?.cancel().catch(()=>{})
      throw Error('在线模型读取失败（HTTP '+response.status+'），请检查网络后重试。')
    }
    let received=0,last=0,incomplete=false
    function verify(ok){
      if(ok)return
      incomplete=true
      throw Error('在线权重与指定版本的文件大小不符。')
    }
    const stream=response.body.pipeThrough(new TransformStream({
      transform(chunk,controller){
        received+=chunk.byteLength
        verify(received<=total)
        controller.enqueue(chunk)
        if(received-last>=2**21){
          last=received
          progress({status:'progress',file,loaded:received,total})
        }
      },
      flush(){verify(received===total)}
    }))
    // Keep this operation atomic. Never commit a truncated HTTP 200, never
    // clone or arrayBuffer a tensor, and never retry a whole download silently.
    try{
      await cache.put(url,new Response(stream,{headers:{
        'Content-Type':'application/octet-stream','Content-Length':String(total)
      }}))
    }catch(e){
      if(!stream.locked)await stream.cancel().catch(()=>{})
      if(incomplete)throw Error('在线权重大小与指定版本不符，请检查网络后重试。')
      if(e?.name==='QuotaExceededError')throw Error('浏览器没有足够的缓存空间，请释放磁盘空间后重试。')
      throw Error('未能完整缓存模型，请检查网络和磁盘空间。')
    }
    progress({status:'done',file,loaded:received,total})
  }
}
