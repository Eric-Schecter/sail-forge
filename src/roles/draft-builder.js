import {Box3,Vector3} from 'three'
import DraftWorker from './draft-worker.js?worker&inline'
import {makeDraft} from './draft-mesh.js'
import {formDraft} from './form-draft.js'

const vector=a=>new Vector3().fromArray(a)
// processPlayer serializes paints. At most one job is in flight, newer
// fields are coalesced there and never slow down or queue the AI decoder.
export function draftBuilder(nova){
  let worker,pending
  let inline=!nova||typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined'
  const unpack=({box,data,triangles})=>({
    group:nova.draftHandle(data),box:new Box3(...box.map(vector)),triangles
  })
  function contourFrame(result,worker){
    return {...result,worker,prefix:new Map(),guides:[],triangles:0,
      box:new Box3(...result.box.map(vector)),anchor:vector(result.anchor)}
  }
  function stop(){
    worker?.terminate();worker=undefined
    pending?.(null);pending=null
  }
  function failed(reason){
    console.warn('3D 草模转为主线程计算',reason)
    inline=true
    pending?.({error:true});pending=null
    stop()
  }
  function warmup(){
    if(worker||inline)return
    try{
      worker=new DraftWorker()
      worker.onmessage=({data})=>{
        if(data.error)return failed(data.error)
        pending?.(data);pending=null
      }
      worker.onerror=e=>{e.preventDefault();failed(e.message)}
      worker.onmessageerror=()=>failed('无法传输草模数据')
    }catch(e){failed(e.message)}
  }
  async function build(input){
    warmup()
    if(worker){
      const result=await new Promise(resolve=>{
        pending=resolve
        try{worker.postMessage(input)}catch(e){failed(e.message)}
      })
      if(!result)return null
      if(!result.error){
        if(result.contours)return contourFrame(result,true)
        const {anchor,guides,sternView,keelOnly,key,rigged,inset,ms,prepMs}=result
        const primary=unpack(result)
        return {...primary,inset:result.cropped?primary:inset&&unpack(inset),anchor:anchor&&vector(anchor),
          anchors:result.anchors&&Object.fromEntries(Object.entries(result.anchors).map(([k,v])=>[k,vector(v)])),
          guides:guides.map(line=>line.map(vector)),sternView,keelOnly,key,rigged,ms,prepMs,
          chart:result.chart,worker:true,free(){}}
      }
    }
    const start=performance.now()
    if(input.contours)return contourFrame(formDraft(input),false)
    const draft=makeDraft(input)
    draft.ms=performance.now()-start
    return draft
  }
  return {warmup,build,stop}
}
