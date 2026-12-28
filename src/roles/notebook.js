// A notebook is opt-in and scoped to this browser origin. Its entries are
// visual evidence only. Neither the image, the request nor the sampled ship
// (seed, fitted structure, meshes, generated decisions) belongs in it.
export const titleKey=s=>s.normalize('NFKD').toLowerCase().replace(/\p{M}|\s|[-·'’]/gu,'')
export function subject(prompt=''){
  const line=prompt.normalize('NFKC').trim().replace(/^(?:请)?(?:设计|建造|生成|打造|造|做|给我|我要)?(?:一个|一艘|一条|一款)?(?:类似|像|仿制|仿)?\s*/,'')
  const part=line.match(/^[「《“【"]([^」》”】"]+)[」》”】"]/)?.[1]||line.split(/[\n:，,。;、！!?？]/)[0].trim()
  if(part.length>56||part.length<2||/^(?:参考|这|按|还原|如图|照片|图片|看图|以图|根据|请|船只|木船$|帆船$|战船$|商船$|船型$|the |a |this |copy |make |draw |design |recreate |ship$|boat$|image$)/i.test(part))return
  const pair=part.match(/^(.+?)\s*\(([^()]+)\)$/)
  const names=(pair?[pair[1].trim(),pair[2].trim()]:[part]).filter(x=>titleKey(x).length>=2)
  if(!names.length)return
  return {title:names[0],keys:names.map(titleKey)}
}
const prefix='pelagos.ref.v1.'
function signature(text){
  let a=0,b=7
  for(const c of text){
    a=Math.imul(a^c.codePointAt(0),16777619)
    b=Math.imul(b,31)+c.codePointAt(0)|0
  }
  return (a>>>0).toString(36)+'-'+(b>>>0).toString(36)
}
export function notebook(store){
  const key=prefix+'notes'
  let pages=[],last
  function sync(){
    let raw
    try{raw=store()?.getItem(key)}catch{return}
    if(raw===last)return
    last=raw
    pages=[]
    try{
      const list=JSON.parse(raw||'[]')
      if(Array.isArray(list))pages=list.filter(p=>p&&Array.isArray(p.alias)&&typeof p.caption==='string'&&p.caption.length<=480&&
        (!p.ref||Array.isArray(p.ref.masts)&&p.ref.masts.length<=5)).slice(-32)
    }catch{}
  }
  function save(list){
    try{
      const raw=JSON.stringify(list)
      store().setItem(key,raw)
      last=raw
    }
    catch{return false}
    pages=list
    return true
  }
  const matches=(p,s)=>s?.keys.some(k=>p.alias.includes(signature(k)))
  return {
    read(s){sync();return pages.find(p=>matches(p,s))},
    forget(s){sync();return save(pages.filter(p=>!matches(p,s)))},
    put(s,reference,r){
      if(!s||!r?.visual||!r.answer)return false
      sync()
      let ref
      if(reference?.valid){
        const {debug,signature:ignored,form,emblem,...survey}=reference
        ref=survey
      }
      const page={alias:s.keys.map(signature),ref,caption:r.answer,marks:r.marks,observations:r.observations}
      return save([...pages.filter(p=>!matches(p,s)),page].slice(-32))
    }
  }
}
