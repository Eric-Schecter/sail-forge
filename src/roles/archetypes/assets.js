// Pages pins every inference asset in the HTML. Cache only immutable bytes,
// never text prompts, predictions, or history. Other builds use ordinary fetch.
const manifest=typeof document!=='undefined'&&document.getElementById('ship-assets')
const hashes=manifest?JSON.parse(manifest.textContent):null
export const hasAsset=file=>!!hashes?.[file]
const pending=new Map()
let store

async function openStore(){
  try{
    const base=new URL('./',location.href)
    const cache=await caches.open('sailforge-inference:'+base.pathname)
    // Discard superseded versions in this deployment's own cache only.
    const live=new Set(Object.keys(hashes).map(file=>assetUrl(file).href))
    void cache.keys().then(keys=>Promise.all(keys.filter(k=>!live.has(k.url)).map(k=>cache.delete(k)))).catch(()=>{})
    return cache
  }catch{return null} // private browsing, storage disabled, insecure local preview
}

function assetUrl(file){
  const url=new URL(file,location.href)
  if(hashes?.[file])url.searchParams.set('v',hashes[file].slice(0,16))
  return url
}

async function valid(bytes,digest){
  const result=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(result),b=>b.toString(16).padStart(2,'0')).join('')===digest
}

async function read(file){
  const url=assetUrl(file),digest=hashes?.[file]
  const check=digest&&globalThis.crypto?.subtle
  const cache=check?await (store??=openStore()):null
  if(cache){
    try{
      let hit=await cache.match(url)
      // Previous releases used the default Transformers.js cache. Keep it
      // intact and reuse the existing BGE weights only after verification.
      if(!hit&&file.startsWith('models/'))
        hit=await caches.match(new URL(file,location.href),{cacheName:'transformers-cache'})
      if(hit){
        const bytes=await hit.arrayBuffer()
        if(await valid(bytes,digest))return bytes
        await cache.delete(url)
      }
    }catch{/* unreadable entries fall through to the network */}
  }
  const response=await fetch(url)
  if(!response.ok)throw Error(file+' HTTP '+response.status)
  const bytes=await response.arrayBuffer()
  if(check&&!await valid(bytes,digest))throw Error(file+' 内容与当前版本不符，请刷新重试。')
  if(cache){
    try{await cache.put(url,new Response(bytes))}
    catch{/* quota is optional, generation can proceed in memory */}
  }
  return bytes
}

export function assetBytes(file){
  if(!pending.has(file))pending.set(file,read(file).finally(()=>pending.delete(file)))
  return pending.get(file)
}

export async function assetJSON(file){
  if(!hashes){
    const res=await fetch(assetUrl(file))
    if(!res.ok)throw Error(file+' HTTP '+res.status)
    return res.json()
  }
  return JSON.parse(new TextDecoder().decode(await assetBytes(file)))
}

// Only instantiate cached JavaScript when it passed the release hash check.
export async function moduleSource(file){
  if(!hashes?.[file]||!globalThis.crypto?.subtle)return assetUrl(file).href
  return new Blob([await assetBytes(file)],{type:'text/javascript'})
}
