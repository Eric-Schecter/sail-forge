// Two quantized MLPs trained on renderings of our own rig meshes.
// The first reads a mast-aligned crop. The second ranks potential
// uprights against ropes and canvas edges in the same photograph.
import {panel,forms} from './rig-panel.js'
import {proposals,readings} from './rig-ridges.js'
import {shape,shaft} from './rig-weights.js'
import {decode,infer} from './rig-dense.js'
import {exposedRig} from './rig-exposed.js'
const {max,abs,round}=Math
let panels,ranks
const four=x=>round(1e4*x)/1e4
export function readRig(frame,candidates){
  const visible=exposedRig(frame)
  if(visible)return visible
  const pool=proposals(frame,candidates)
  if(!pool.length)return
  panels??=decode(shape)
  ranks??=decode(shaft)
  const L=frame.bx1-frame.bx0
  for(const p of pool){
    const input=Float32Array.from(panel(frame,p),x=>x/255)
    const scores=infer(input,panels,1.65)
    const peak=max(...scores)
    const features=readings(frame,p,pool[0].raw.score)
    let near=0
    for(const q of pool){
      if(q.raw.score<=p.raw.score)break
      if(.4*abs(q.x-p.x)+.6*abs(q.x1-p.x1)<L*.109)near=max(near,q.raw.score)
    }
    features.push(+(near>0),max(0,near-p.raw.score),...scores)
    const probability=infer(features,ranks)[1]
    p.reading={form:forms[scores.indexOf(peak)],strength:four(peak),mast:four(probability),scores:scores.map(four)}
  }
  const selected=[]
  for(const p of pool.sort((a,b)=>b.reading.mast-a.reading.mast)){
    if(p.reading.mast<.8||selected.length===5)break
    if(selected.some(q=>abs(q.x-p.x)<.107*L||abs(q.x1-p.x1)<.07*L))continue
    selected.push(p)
  }
  if(!selected.length)return
  return selected.map(({raw,reading})=>({...raw,reading}))
}
