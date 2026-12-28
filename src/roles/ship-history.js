import {normalize} from './schema.js'
import {verifiedLayout} from './refit-layout.js'

// The batch is the unit of comparison. The history shows each design once,
// using the latest batch containing it. Never store prompts or input images.
export function shipHistory(){
  let db,wasCleared=false
  const clearedKey='history-cleared'
  const batches=[]
  const designs=new Map()
  const recipe=({p,layout})=>layout?{p,layout}:p
  const signature=ships=>JSON.stringify(ships.map(recipe))
  const identity=({p,layout})=>JSON.stringify(recipe({p:normalize(p),layout:verifiedLayout(layout)}))
  const record=({created,ships})=>({created,logs:ships.map(s=>s.log),
    ships:ships.map(({p,image,caption,layout})=>({p,image,caption,layout}))})
  function index(ships,created,storedKey){
    const key=signature(ships)
    const duplicate=batches.findIndex(b=>b.key===key)
    // Older versions may have used a different key for the same normalized batch.
    const keys=duplicate>=0?batches[duplicate].keys:new Set()
    if(storedKey!==undefined)keys.add(storedKey)
    if(duplicate>=0)batches.splice(duplicate,1)
    batches.unshift({key,ships,created,keys})
    wasCleared=false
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
      const tx=db.transaction('batches'),store=tx.objectStore('batches')
      const request=store.getAll(),keys=store.getAllKeys()
      tx.oncomplete=()=>resolve(request.result.map((value,i)=>({...value,storedKey:keys.result[i]})))
      tx.onabort=()=>reject(tx.error)
    })
    for(const {ships,created,logs,storedKey} of records.sort((a,b)=>(a.created||0)-(b.created||0))){
      if(!Array.isArray(ships)||![1,2,3].includes(ships.length)||!Number.isFinite(created))continue
      if(!ships.every(s=>s?.p?.v===2&&Array.isArray(s.p.rig?.masts)&&
        /^data:image\/(webp|png);base64,/.test(s.image)))continue
      index(ships.map(({p,image,caption,layout},i)=>({p:normalize(p),image,layout:verifiedLayout(layout),log:logs?.[i],
        caption,why:'已从本机生成历史恢复，可以继续调整船只或导出 GLB。'})),created,storedKey)
    }
    wasCleared=!batches.length&&records.some(r=>r.storedKey===clearedKey)
    return batches[0]?.ships
  }
  function add(ships,persist=true){
    const created=Date.now()
    const key=index(ships,created,persist?signature(ships):undefined)
    if(!persist)return Promise.resolve()
    if(!db)return Promise.reject(Error('Browser storage unavailable'))
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('batches','readwrite')
      tx.oncomplete=resolve
      tx.onabort=()=>reject(tx.error)
      // Only retain design fields, activations, scores, draws and timings. Neither
      // a text prompt, the reference image, nor a mesh is part of this log.
      const store=tx.objectStore('batches')
      store.put(record({created,ships}),key)
      store.delete(clearedKey)
    })
  }
  async function remove(entry){
    const target=identity(entry),next=new Map(),obsolete=new Set(),updates=[]
    let removed=false
    for(const batch of batches){
      const ships=batch.ships.filter(s=>identity(s)!==target)
      const changed=ships.length!==batch.ships.length
      if(changed){
        removed=true
        for(const id of batch.keys)obsolete.add(id)
      }
      if(!ships.length)continue
      const key=changed?signature(ships):batch.key
      // Prefer the newest surviving batch if removing a ship created a duplicate.
      if(!next.has(key)){
        const item={key,ships:changed?ships:batch.ships,created:batch.created,keys:new Set()}
        next.set(key,item)
        if(changed&&batch.keys.size){item.keys.add(key);updates.push(item)}
      }
      if(!changed)for(const id of batch.keys)next.get(key).keys.add(id)
    }
    if(!removed)return false
    if(!db&&obsolete.size)throw Error('Browser storage unavailable')
    if(db)await new Promise((resolve,reject)=>{
      const tx=db.transaction('batches','readwrite')
      tx.oncomplete=resolve
      tx.onabort=()=>reject(tx.error||Error('History update aborted'))
      try{
        const store=tx.objectStore('batches')
        for(const id of obsolete)store.delete(id)
        for(const item of updates)store.put(record(item),item.key)
        if(!next.size)store.put({cleared:true},clearedKey)
      }catch(error){tx.abort();reject(error)}
    })
    batches.splice(0,batches.length,...next.values())
    wasCleared=!batches.length
    rows()
    return true
  }
  return {open,add,remove,rows,find,get wasCleared(){return wasCleared}}
}
