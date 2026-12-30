// Shared geometry operations for edit supervision and inference. No text,
// catalog, or prediction thresholds enter these operations. Mutate the
// editable copy only; finish a sequence by calling applyConstraints.
import {clip,forms,makeMast,normalize} from '../schema.js'

const stations=[[],[52],[26,70],[16,48,80],[12,35,59,82],[12,30,49,67,85]]
const minHeight=sail=>sail.startsWith('square')?Math.max(31,15*Number(sail.at(-1))):31

export function setCount(p,n){
  const r=p.rig,src=r.masts
  n=clip(Math.round(n),0,5)
  if(n===src.length)return p
  const primary=src.reduce((best,m)=>!best||m.h>best.h?m:best,null)
  r.masts=stations[n].map((x,i)=>{
    const k=n===1?0:Math.round(i*(src.length-1)/(n-1))
    const m=n===1?primary:src[k]
    const {h,w,sail,rake}=m??makeMast(50,69,'square1',48,1)
    return makeMast(x,Math.max(minHeight(sail),h),sail,Math.min(w,135/n),rake)
  })
  if(!n)r.jib=r.flags=r.sprit=0
  if(!r.masts.some(m=>m.sail==='lateen')){delete r.sweep;delete r.tack}
  return p
}

export function setSail(p,sail){
  if(!Object.hasOwn(forms,sail))return p
  const r=p.rig
  for(const m of r.masts){
    if(m.sail===sail)continue
    m.sail=sail
    m.h=Math.max(minHeight(sail),m.h)
    delete m.hoist
    delete m.bundle
    delete m.yard
    delete m.stump
  }
  if(sail==='lateen'&&r.masts.length){r.sweep??=74;r.tack??=-1}
  else {delete r.sweep;delete r.tack}
  return p
}

function layer(d){
  if(d.oars>16||d.oars&&d.guns){
    d.bulwark??=64
    d.sweepSpan??=31
    d.lanterns??=d.gallery?3:0
  }
  if(d.guns&&d.oars)d.battery=2
}
export function setOars(p,pairs){
  p.deck.oars=clip(Math.round(pairs),0,28)
  layer(p.deck)
  return p
}
export function setGuns(p,n){
  const d=p.deck
  d.guns=clip(Math.round(n),0,2)
  d.battery=d.guns?d.battery||3:0
  if(!d.guns&&d.outfit==='war')d.outfit='none'
  layer(d)
  return p
}
export function setOutfit(p,role){
  const d=p.deck
  if(role==='war'&&!d.guns)setGuns(p,1)
  d.outfit=role
  d.cargo=role==='trade'?Math.max(2,d.cargo):role==='scout'?1:0
  return p
}
export function borrowRig(p,donor){
  p.rig=structuredClone(donor.rig)
  return p
}
export function borrowHull(p,donor){
  for(const k of ['type','hullMix','hull','length','beam'])p[k]=structuredClone(donor[k])
  if(p.type!=='galleon')delete p.role
  return p
}
export function borrowPaint(p,donor){
  p.paint=structuredClone(donor.paint)
  return p
}
export function applyConstraints(p){
  const copy=structuredClone(p)
  const r=copy.rig
  if(!r.masts.length)r.sprit=r.jib=0
  for(const m of r.masts)if(m.sail!=='bare')m.h=Math.max(minHeight(m.sail),m.h)
  return normalize(copy)
}
