import {normalize} from './schema.js'
import {verifiedLayout} from './refit-layout.js'

// The batch is the unit of comparison. The history shows each design once,
// using the latest batch containing it. Never store prompts or input images.
export function shipHistory(){
  let db
  const batches=[]
  const designs=new Map()
  const recipe=({p,layout})=>layout?{p,layout}:p
  const signature=ships=>JSON.stringify(ships.map(recipe))
  function index(ships,created){
    const key=signature(ships)
    const duplicate=batches.findIndex(b=>b.key===key)
    if(duplicate>=0)batches.splice(duplicate,1)
    batches.unshift({key,ships,created})
    return key
  }
  function rows(){
    designs.clear()
    for(const {ships,created} of batches){
      ships.forEach((entry,index)=>{
        const key=JSON.stringify(recipe(entry))
        if(!designs.has(key))designs.set(key,{ships,index,entry,created,row:designs.size})
      })
    }
    return [...designs.values()]
  }
  function find(p,layout){return p&&designs.get(JSON.stringify(recipe({p,layout})))}
  async function open(){
    if(!globalThis.indexedDB)return
    db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open('pelagos-shipyard-v2',1)
      request.onupgradeneeded=()=>request.result.createObjectStore('batches')
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
      request.onblocked=()=>reject(Error('History unavailable'))
    })
    db.onversionchange=()=>{db.close();db=null}
    const records=await new Promise((resolve,reject)=>{
      const request=db.transaction('batches').objectStore('batches').getAll()
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
    })
    for(const {ships,created,logs} of records.sort((a,b)=>a.created-b.created)){
      if(!Array.isArray(ships)||![1,3].includes(ships.length)||!Number.isFinite(created))continue
      if(!ships.every(s=>s?.p?.v===2&&Array.isArray(s.p.rig?.masts)&&
        /^data:image\/(webp|png);base64,/.test(s.image)))continue
      index(ships.map(({p,image,caption,layout},i)=>({p:normalize(p),image,layout:verifiedLayout(layout),log:logs?.[i],
        caption,why:'已从本机生成历史恢复，可以继续调整船只或导出 GLB。'})),created)
    }
    return batches[0]?.ships
  }
  function add(ships,persist=true){
    const created=Date.now()
    const key=index(ships,created)
    if(!persist)return Promise.resolve()
    if(!db)return Promise.reject(Error('Browser storage unavailable'))
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('batches','readwrite')
      tx.oncomplete=resolve
      tx.onabort=()=>reject(tx.error)
      // Only retain design fields, activations, scores, draws and timings. Neither
      // a text prompt, the reference image, nor a mesh is part of this log.
      tx.objectStore('batches').put({created,logs:ships.map(s=>s.log),ships:ships.map(({p,image,caption,layout})=>({p,image,caption,layout}))},key)
    })
  }
  return {open,add,rows,find}
}
