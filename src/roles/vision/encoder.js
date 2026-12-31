import {assetBytes,assetJSON,hasAsset,moduleSource} from '../archetypes/assets.js'

// Keep the image encoder independent of the text session. An aborted
// download or failed worker startup must allow a fresh attempt.
let models,session

export function loadVisionModels(){
  const files=hasAsset('vision-contour.json')?['index','style','contour']:
    hasAsset('vision-style.json')?['index','style']:
    hasAsset('vision-unified.json')?['index','unified']:['index','mlp','rig']
  return models??=Promise.all(files.map(id=>assetJSON('vision-'+id+'.json')))
    .then(([index,mlp,extra])=>({index,mlp,[files[2]??'rig']:extra,calibrated:files[1]==='style'&&
      typeof document!=='undefined'&&document.documentElement.hasAttribute('data-calibrated')}))
    .catch(error=>{models=undefined;throw error})
}

async function start(){
  const base='runtime/ort-wasm-simd-threaded.'
  const [weights,binary,...sources]=await Promise.all([
    assetBytes('models/Xenova/dinov2-small/onnx/model_quantized.onnx'),
    assetBytes(base+'wasm'),moduleSource('runtime/vision-worker.mjs'),
    moduleSource('runtime/ort.wasm.min.mjs'),moduleSource(base+'mjs')
  ])
  const urls=sources.map(v=>typeof v==='string'?v:URL.createObjectURL(v))
  let worker,seq=0
  const pending=new Map()
  function call(payload,transfer=[]){
    return new Promise((resolve,reject)=>{
      const id=++seq
      worker.postMessage({id,...payload},transfer)
      pending.set(id,{resolve,reject})
    })
  }
  try{
    worker=new Worker(urls[0],{type:'module',name:'SailForge DINOv2'})
    worker.onmessage=({data:{id,error,...result}})=>{
      const task=pending.get(id)
      pending.delete(id)
      if(error)task.reject(Error(error))
      else task.resolve(result)
    }
    worker.onerror=event=>{
      session=undefined
      worker.terminate()
      for(const {reject} of pending.values())reject(Error(event.message||'本地图片模型启动失败'))
      pending.clear()
    }
    // BGE can be concurrently reading the same pending WASM download.
    // Transferring that shared buffer would detach it from the text loader.
    await call({weights,binary,ort:urls[1],factory:urls[2]},[weights])
    return file=>call({file})
  }catch(error){
    worker?.terminate()
    throw error
  }finally{
    for(const url of urls)if(url.startsWith('blob:'))URL.revokeObjectURL(url)
  }
}

export async function encodePhoto(file){
  const begin=performance.now(),cold=!session
  const run=await(session??=start().catch(error=>{session=undefined;throw error}))
  const loadMs=performance.now()-begin
  const {vector,patches,sample,prepareMs,inferenceMs}=await run(file)
  return {vector,patches,sample,timings:{cold,loadMs,prepareMs,inferenceMs,totalMs:performance.now()-begin}}
}
