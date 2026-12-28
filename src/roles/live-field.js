// A short-lived preview during synchronous mesh construction. No completed
// ship or future primitives are needed. Use only decoded curves or whatever
// has actually been appended at the latest shop checkpoint.
import {Box3,Vector3} from 'three'
import {connections,nodeName} from './decoder-view.js'
import {decoderField,record} from './spatial-field.js'
import {controlRegion} from './scene-model.js'
import {partNames} from './construction-log.js'

const V=(x,y,z)=>new Vector3(x,y,z)
const bright=[1,.74,.32],line=[.19,1,.93],dim=[.47,.89,1]
const f=Math.fround

function drawing({length:L,beam}){
  const strokes=[],box=new Box3()
  function wire(a,b,width=.77,c=line,alpha=.82){
    box.expandByPoint(a);box.expandByPoint(b)
    strokes.push(...record(a,width,b,0,c,alpha))
  }
  function complete(field,anchor,caption){
    const buffer=new Float32Array(strokes.length+field.buffer.length)
    buffer.set(strokes);buffer.set(field.buffer,strokes.length)
    field.buffer=buffer
    field.live=true
    Object.assign(field.summary,{samples:strokes.length/12,bytes:buffer.byteLength})
    const H=Math.max(.36,box.max.y/L+.13)
    return {anchor,caption,field,box,prefix:new Map(),water:{length:L,beam,trim:0,skinCount:0},
      aim:V(.03*L,(H-.235)*L*.46,0),extent:{width:L*1.47,height:L*(H+.22),depth:L*.115}}
  }
  return {wire,complete,box}
}

export function liveLoft(plan,{sections,vectors},sectionsOnly=false){
  const {length:L,beam:B}=plan
  const {wire,complete}=drawing(plan)
  // Pick one real output to inspect. All 55 were decoded in one forward
  // pass. The visible band is the cubic support of the largest sheer value.
  const rise=vectors.output.slice(11,22).map(Math.abs)
  const i=11+rise.indexOf(Math.max(...rise))
  const region=controlRegion({plan,construction:{vectors}},i)
  const rail=(j,s)=>V(L*(j/64-.5),B*sections[j].rise,B*sections[j].width*.5*s)
  const bottom=j=>V(L*(j/64-.5),-B*sections[j].keel,0)
  if(sectionsOnly){
    const ivory=[1,.92,.75]
    for(let j=0;j<=64;j++){
      if(j)wire(bottom(j-1),bottom(j),.77,ivory)
      for(const side of [-1,1]){
        if(j)wire(rail(j-1,side),rail(j,side),.9,ivory)
        if(j%4===0)wire(bottom(j),rail(j,side),.6,ivory,.8)
      }
    }
    const field={buffer:new Float32Array(0),summary:{stage:'loft',nodes:0,links:0}}
    return complete(field,rail(32,1),'船体剖面')
  }
  for(let j=0;j<65;j++){
    if(j%2===0)wire(rail(j,-1),rail(j,1),.55,dim,.5)
    if(j)wire(bottom(j-1),bottom(j))
    for(const side of [-1,1]){
      if(j)wire(rail(j-1,side),rail(j,side),1,line,.98)
      if(j%4===0||j===region.peak)wire(bottom(j),rail(j,side),.65,j===region.peak?bright:dim,.9)
    }
  }
  const net=connections(vectors)
  const n=net.layers.slice(0,-1).reduce((a,b)=>a+b.length,1)+i
  const field=decoderField(net,n,L,region)
  const frame=complete(field,field.focus.p,'CVAE · '+nodeName(3,i)+' · '+field.focus.value.toFixed(5))
  frame.aim.y=L*.256;frame.extent.height=L*.89
  return frame
}

export function liveMesh(plan,inspect){
  return inspect((batches,latest)=>{
    const skin=batches.get('Hull / hull'),last=batches.get(latest)
    if(!skin||skin.p.length<2*65*33*3||!last?.ix.length)return
    const {length:L,beam}=plan
    const scale=L/32,{wire,complete,box}=drawing(plan)
    const point=({p},i)=>V(f(f(p[3*i])*scale),f(f(p[3*i+1])*scale),f(f(p[3*i+2])*scale))
    const at=(s,i,j)=>point(skin,s*65*33+j*65+i)
    // Trace a sparse subset of the actual 2 × 65 × 33 outer samples.
    for(const s of [0,1]){
      for(let i=0;i<=64;i+=4)for(let j=0;j<32;j+=4)
        wire(at(s,i,j),at(s,i,j+4),.6,dim,.74)
      for(const j of [0,16,32])for(let i=0;i<64;i+=2)
        wire(at(s,i,j),at(s,i+2,j),j===32?1.22:.82)
    }
    let count=0
    for(const [name,b] of batches){
      const n=b.ix.length/3
      count+=n
      if(!n||name==='Hull / hull')continue
      // Restrict extra strokes to actual triangle edges. No joins between
      // materials, unrelated ropes or opposite faces of the same sail.
      const stride=Math.max(1,Math.ceil(n/(18+Math.floor(n/160))))
      const spar=/^(Masts|Yards|Standing rigging|Stays|.*sails|Lateen) /.test(name)
      for(let i=0;i<n;i+=stride){
        const a=point(b,b.ix[3*i]),b1=point(b,b.ix[3*i+1]),b2=point(b,b.ix[3*i+2])
        if(a.distanceToSquared(b2)>a.distanceToSquared(b1))b1.copy(b2)
        wire(a,b1,spar?.85:.65,spar?bright:dim,spar?.88:.72)
      }
    }
    const anchor=V(0,0,0)
    for(const id of last.ix.slice(-3))anchor.add(point(last,id))
    anchor.divideScalar(3)
    box.expandByPoint(anchor)
    const key=latest.split(' / ')[0]
    // Only actual mesh contours. Building geometry has no neural edges.
    const field={buffer:new Float32Array(0),length:L,summary:{stage:'build',key,
      hidden:0,nodes:0,links:0,faces:count,anchor:anchor.toArray()}}
    return complete(field,anchor,'已写入 '+count.toLocaleString('en-US')+' 面 · '+(partNames[key]||key))
  })
}
