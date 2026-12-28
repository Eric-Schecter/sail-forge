import {random} from '../mesh.js'

// The source is Nova's current triangle stream, not an envelope or a model
// library. Each particle keeps a face index and two barycentric coordinates.
// Its target can follow the actual GPU cloth deformation without readback.
export const maxGrains=896
// Structural dependencies can move an adjacent sail when a stern window is
// added. Intersect the position delta with the operation being edited. The
// operation boundaries are the very same ranges used to emit the triangles.
function scope(key){
  if(/^s\d$/.test(key)){
    const station=Number(key[1])
    return op=>op.station===station&&(op.sheet||op.part==='Span')
  }
  switch(key){
    case 'beam':return op=>op.part==='Sections'
    case 'aft':return op=>op.note==='艉楼平台与舷梯'||op.part==='Sterncastle'
    case 'fore':return op=>op.note==='艏楼平台与舷梯'
    case 'house':return op=>op.part==='Sterncastle'
    case 'lights':case 'walk':case 'crest':case 'wings':return op=>op.part==='Stern gallery'
    case 'count':return op=>op.part==='Mast steps'||op.part==='Masts'
    case 'height':return op=>op.part==='Masts'
    case 'span':return op=>op.part==='Span'
    case 'jib':return op=>op.part==='Headsails'||op.part==='Spritsail'||op.part==='Beakhead'
    case 'beak':return op=>op.part==='Beakhead'||op.part==='Figurehead'||op.part.startsWith('Carved ')
    default:return null
  }
}
export function scanFocus(focus,parts,work,key){
  const selected=scope(key)
  if(!selected||!focus.length||!work)return focus
  const ranges=[]
  for(const {mesh,firstVertex} of parts){
    let start=firstVertex
    for(const op of work.get(mesh.name)){
      const end=start+3*op.count
      if(selected(op)){
        const last=ranges.at(-1)
        if(last?.end===start)last.end=end
        else ranges.push({start,end})
      }
      start=end
    }
  }
  const result=[]
  for(const {firstVertex,vertexCount,cloth} of focus)for(const range of ranges){
    const lo=Math.max(firstVertex,range.start)
    const hi=Math.min(firstVertex+vertexCount,range.end)
    if(hi>lo)result.push({firstVertex:lo,vertexCount:hi-lo,cloth})
  }
  return result
}

export function scanSampler(){
  // Reuse scratch space per build. Each draw owns its small sample list.
  let areas=new Float32Array(0),corners=new Uint32Array(0)
  return function sample(vertices,spans,{key,plan}){
    if(!spans.length)return
    const {length:L,seed}=plan
    const hasCloth=spans.some(s=>s.cloth)
    const along=['size','span','count','guns','stern','aft','fore','beak','walk'].includes(key)
    const sign=hasCloth||key==='stern'||key==='aft'?-1:1
    // Project in ship space. Start at the foot of the mast, but follow the
    // fabric down from the yard. Thin longitudinal members read end to end.
    const axis=along?[sign,0,0]:[0,sign,0]
    const n=spans.reduce((sum,r)=>sum+r.vertexCount,0)/3
    if(areas.length<n){
      areas=new Float32Array(n+1024)
      corners=new Uint32Array(n+1024)
    }
    let sum=0,size=0
    for(const {firstVertex,vertexCount,cloth} of spans){
      if(hasCloth&&!cloth)continue
      const end=firstVertex+vertexCount
      for(let i=firstVertex;i<end;i+=3){
        const k=i*20
        const x=vertices[k],y=vertices[k+1],z=vertices[k+2]
        const ax=vertices[k+20]-x,ay=vertices[k+21]-y,az=vertices[k+22]-z
        const bx=vertices[k+40]-x,by=vertices[k+41]-y,bz=vertices[k+42]-z
        const u=ay*bz-az*by,v=az*bx-ax*bz,w=ax*by-ay*bx
        const area=.5*Math.sqrt(u*u+v*v+w*w)
        if(!(area>1e-10))continue
        sum+=area
        areas[size]=sum
        corners[size++]=i
      }
    }
    if(!size)return
    const count=Math.max(28,Math.min(maxGrains,Math.ceil(1170*Math.sqrt(sum)/L)))
    const samples=new Float32Array(count*4),heights=new Float32Array(count)
    const roll=random((seed^Math.imul(key.charCodeAt(0),2654435761)^size)>>>0)
    const offset=along?0:1
    let face=0
    for(let i=0;i<count;i++){
      const q=(i+roll())*sum/count
      while(face+1<size&&areas[face]<q)face++
      const v=corners[face],k=i*4
      const r=Math.sqrt(roll()),b=r*roll(),c=r-b
      samples[k]=v;samples[k+1]=b;samples[k+2]=c;samples[k+3]=roll()
      const p=v*20+offset
      heights[i]=sign*((1-r)*vertices[p]+b*vertices[p+20]+c*vertices[p+40])
    }
    // Use actual surface-area percentiles to prevent one projecting fixture
    // from moving the whole band away from the work. Limit to one pass.
    heights.sort()
    const lo=heights[Math.floor((key==='free' ? .42 : .025)*count)],hi=heights[Math.floor(.975*count)]
    const span=Math.max(hi-lo,.012*L)
    return {samples,axis,lo:(hi+lo-span)*.5,span,length:L,cloth:hasCloth,
      lastTick:-Infinity,active:true}
  }
}
