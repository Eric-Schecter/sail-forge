import {compileCard} from '../archetypes/catalog.js'
import {clip} from '../schema.js'
import {setCount,setSail,setOutfit,setGuns,setOars,borrowHull,borrowRig,borrowPaint,applyConstraints} from './retarget.js'

const parts={borrowHull:[borrowHull,'船体'],borrowRig:[borrowRig,'帆装'],borrowPaint:[borrowPaint,'配色']}

// Source and edit gates are outputs of the network. A closed gate passes
// through the original parameters exactly, including non-categorical detail.
export function projectEdit(y,refs,seed){
  const anchor=refs[y.source-1]?.card
  if(!anchor||!y.source)return null
  const base=compileCard(anchor,seed)
  const p=structuredClone(base)
  const donor=refs[2-y.source]?.card
  const borrowed=[]
  if(donor&&parts[y.transfer]){
    const [copy,name]=parts[y.transfer]
    copy(p,compileCard(donor,seed))
    borrowed.push(name)
  }else applyEditFields(p,y)
  return {base,raw:applyConstraints(p),borrowed,name:anchor.name}
}

export function applyEditFields(p,y){
  const factor=k=>y[k]==='keep'?1:1+(y[k]==='less'?-1:1)*clip(y[k+'Delta'],0,.35)
  p.length*=factor('length')
  p.beam*=factor('beam')
  if(y.count!=='keep')setCount(p,y.count)
  if(y.sail!=='keep')setSail(p,y.sail)
  for(const m of p.rig.masts)m.h*=factor('height')
  if(y.guns!=='keep')setGuns(p,y.guns)
  if(y.outfit!=='keep')setOutfit(p,y.outfit)
  if(y.rowing!=='keep')setOars(p,y.rowing==='remove'?0:clip(Math.round(y.pairs),1,28))
  if(y.cloth!=='keep')p.paint.sail=y.cloth
}

// Resolve explicit relative measurements against the *original* dimensions,
// never increment an already scaled network prediction a second time.
export function proportions(sentence){
  const edits={}
  const units={'一':1,'两':2,'二':2,'三':3,'四':4,'五':5}
  const digits='零一二三四五六七八九'
  sentence=sentence.replace(/百分之(\d+(?:\.\d+)?|[零一二三四五六七八九十]+)/g,(_,value)=>{
    if(Number.isFinite(Number(value)))return value+'%'
    const [tens,ones]=value.split('十')
    const percent=ones==null?digits.indexOf(tens):(tens?digits.indexOf(tens):1)*10+digits.indexOf(ones)
    return percent+'%'
  }).replace(/(船宽|宽度|船长|长度|桅高|桅杆)(增加|减少)/g,(_,part,verb)=>{
    const option=/宽/.test(part)?['加宽','收窄']:/长/.test(part)?['加长','缩短']:['升高','降低']
    return part+option[verb==='增加'?0:1]
  })
  const re=/(船身|船长|船体|船宽|宽度|桅杆|桅高)?(加长|延长|缩短|收窄|加宽|升高|降低|[再更][宽窄长短高低])(?:了)?\s*(?:(\d+(?:\.\d+)?)%|([一二两三四五1-5])成)/g
  for(const [,part,verb,percent,tenths] of sentence.matchAll(re)){
    const sign=/短|窄|低/.test(verb)?-1:1
    const scale=1+sign*(percent?Number(percent)/100:(units[tenths]??Number(tenths))/10)
    if(scale<=0||scale>2)continue
    if(/桅/.test(part))edits.height=scale
    else if(/窄|宽/.test(verb))edits.beam=scale
    else if(/长|短/.test(verb)){
      edits.length=scale
      if(/按比例|等比/.test(sentence))edits.beam=scale
    }
  }
  return edits
}
