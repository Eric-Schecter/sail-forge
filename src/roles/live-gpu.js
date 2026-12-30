import {novaMaterials,recolor,writeNovaMesh,registerCloth} from './nova-geometry.js'
import {changedSurfaces} from './live-delta.js'
import {scanSampler,scanFocus} from './live-scan.js'
import {buildingBerth} from './yard-works.js'
import {assembly,groupWork,yardClock,constructionClock} from './yard-sequence.js'
import {palette} from '../paint.js'

// A resident Nova vertex buffer for a single unfinished ship. Place new
// batches in holes left by changed batches. Only referenced intervals become
// draws, including for sun depth, reflection, wind and the ocean's shadows.
const stride=20
function place(parts,prior,capacity){
  const occupied=[]
  for(const p of parts){
    const old=prior.get(p.geometry)
    p.firstVertex=old?.slot===p.slot?old.firstVertex:null
    if(p.firstVertex!=null)occupied.push(p)
  }
  occupied.sort((a,b)=>a.firstVertex-b.firstVertex)
  const holes=[]
  let cursor=0
  for(const p of occupied){
    if(p.firstVertex>cursor)holes.push([cursor,p.firstVertex])
    cursor=p.firstVertex+p.vertexCount
  }
  holes.push([cursor,capacity])
  for(const p of parts.filter(p=>p.firstVertex==null).sort((a,b)=>b.vertexCount-a.vertexCount)){
    const gap=holes.find(([a,b])=>b-a>=p.vertexCount)
    if(!gap)return false
    p.firstVertex=gap[0]
    gap[0]+=p.vertexCount
  }
  return true
}
function merge(parts){
  const draws=[]
  for(const {firstVertex,vertexCount} of parts){
    const prev=draws.at(-1)
    if(prev&&prev.firstVertex+prev.vertexCount===firstVertex)prev.vertexCount+=vertexCount
    else draws.push({firstVertex,vertexCount,instanceCount:1,firstInstance:0})
  }
  return draws
}

export function liveGPU(nova,mode){
  const sample=mode==='scan'?scanSampler():null
  const cinematic=mode==='construction'
  const clock=cinematic?constructionClock():mode==='yard'?yardClock():null
  let berth,layout,installed
  let lastEdit,cadence=140
  let data,handle,materials,prior=new Map()
  let previous=new Map()
  function update(ship,input){
    const final=input.done
    const {group,plan,stats,finishes,change}=ship
    const next=Object.values(finishes)
    const triangles=stats.triangles
    const building=cinematic||!final&&(clock||mode==='review')
    if(building){
      const key=JSON.stringify([plan.length,plan.beam,plan.hull,Object.keys(finishes)])
      if(layout!==key){
        berth=buildingBerth(plan,ship.skins,finishes)
        layout=key
      }
    }
    const reserve=building?berth.vertices.length:0
    const newTexture=!materials||materials.length!==next.length||
      next.some((mat,i)=>mat.map?.image!==materials[i].map?.image)
    const allocate=!data||newTexture||data.capacity<triangles*3*stride||
      data.capacity+reserve>data.vertices.length
    if(allocate){
      data=novaMaterials(next)
      // 45 MiB for a typical full rig. Larger ships grow to exact demand
      // plus room for late ornament. No unoccupied triangles are uploaded.
      const faces=Math.max(196608,Math.ceil(triangles*1.2))
      data.capacity=(mode==='review'?triangles:faces)*3*stride
      // Leave room for changes in the number of plank supports between
      // beam revisions. An immutable replay needs only its actual berth.
      const extra=building&&clock?Math.max(24576*60,reserve):reserve
      data.vertices=new Float32Array(data.capacity+extra)
      installed=null
      const vertices=data.vertices
      const channel=data.live={version:0,dirty:[],restore:[]}
      const bounds=new Float32Array(8*stride)
      for(let i=0;i<8;i++)bounds.set([((i&1) ? .94 : -.68)*plan.length,((i&2) ? 1.7 : -.32)*plan.length,
        ((i&4) ? .5 : -.5)*plan.length],i*stride)
      data.stream={bounds,flush(device,buffer){
        if(channel.restore.length){
          channel.dirty.push(...channel.restore)
          channel.restore.length=0
        }
        for(const {firstVertex,vertexCount} of channel.dirty){
          const first=firstVertex*stride
          device.queue.writeBuffer(buffer,4*first,vertices,first,vertexCount*stride)
        }
        channel.dirty=[]
      }}
      prior.clear()
      handle=nova.draftHandle(data)
    }else if(next.some((mat,i)=>mat!==materials[i]))recolor(data,next)
    materials=next
    const parts=group.children.map(mesh=>({
      geometry:mesh.geometry,slot:1+materials.indexOf(mesh.material),vertexCount:mesh.geometry.index.count,mesh
    }))
    const capacity=data.capacity/stride
    if(!place(parts,prior,capacity)){
      prior.clear()
      if(!place(parts,prior,capacity))throw Error('实时顶点缓冲区容量不足')
    }
    data.cloth=[]
    const edits=[]
    for(const part of parts){
      const {geometry:g,mesh,slot,firstVertex:first}=part
      if(!slot)throw Error('船体材质没有对应的 Nova 槽位')
      const old=prior.get(g)
      if(old?.firstVertex!==first||old.slot!==slot){
        writeNovaMesh(data.vertices,first*stride,mesh,slot,true)
        edits.push(part)
      }
      registerCloth(data,mesh,first)
    }
    // Upload contiguous spans together. Keep draws in the original
    // material order so equal-depth samples agree with a fresh export.
    data.live.dirty=merge(edits.sort((a,b)=>a.firstVertex-b.firstVertex))
    if(building&&installed!==berth){
      data.vertices.set(berth.vertices,data.capacity)
      data.live.dirty.push({firstVertex:capacity,vertexCount:reserve/stride})
      installed=berth
      change.worksBytes=berth.vertices.byteLength
    }
    prior=new Map(parts.map(p=>[p.geometry,p]))
    const ranges=merge(parts)
    if(ranges.reduce((n,r)=>n+r.vertexCount,0)!==triangles*3)throw Error('实时绘制范围与船体不一致')
    change.bytes=edits.reduce((n,p)=>n+p.vertexCount*stride*4,0)
    change.atlas=!!allocate
    change.draws=ranges.length
    Object.assign(data.live,{version:data.live.version+1,triangles,ranges,final})
    if(final){
      data.stream.bounds=group
      data.parts=parts.map(({mesh,firstVertex,vertexCount})=>({name:mesh.name,firstVertex,vertexCount}))
      nova.adopt(handle,group)
    }
    if(building){
      const work=ship.work??groupWork(ship.construction.surface.program.ops)
      const schedule=assembly(parts,work,plan,berth,capacity,cinematic||mode==='review',data)
      if(!clock)return {handle,yard:{...schedule,review:true,cinematic:true}}
      const yard=clock(schedule,input)
      change.yard=yard.stats
      return {handle,yard}
    }
    if(final)return {handle}
    const changes=changedSurfaces(parts,previous,input)
    previous=new Map(parts.map(p=>[p.mesh.name,p.geometry]))
    if(!sample)return {handle,focus:changes}
    const focus=scanFocus(changes,parts,ship.work,input.key)
    const scan=sample(data.vertices,focus,input)
    // Adapt to the observed inter-edit interval. Never hold the next edit
    // for this motion, even if two fields arrive on adjacent display frames.
    const now=performance.now()
    if(lastEdit!=null)cadence=.64*cadence+.36*Math.max(45,Math.min(180,now-lastEdit))
    lastEdit=now
    if(scan)scan.duration=Math.max(76,cadence*1.14)
    return {handle,focus,scan}
  }
  return {update}
}

// Only the empty foundation is available during model loading. Draw
// the real timber bays in proportion to bytes read, never a phantom hull.
// Use flat material records so this short-lived dock needs no texture atlas.
export function prepareSlip(nova,seed,existing){
  const finishes=existing??palette(0)
  const materials=Object.values(finishes).map(m=>({...m,map:null,normalMap:null,roughnessMap:null,metalnessMap:null}))
  const data=novaMaterials(materials)
  const water={length:32,beam:9,trim:0,seed}
  const {vertices,floor,bays}=buildingBerth(water,null,finishes)
  data.vertices=vertices
  if(!existing)for(const mat of Object.values(finishes))mat.dispose()
  let first=0,count=vertices.length/20
  const handle=nova.draftHandle(data)
  const yard={vacant:true,cinematic:true,floor,read:()=>0,pose(){},
    progress(fraction){
      const total=bays.length-1
      const size=1+Math.floor((total-1)*Math.min(1,fraction))
      const start=Math.floor((total-size)/2)
      const n=bays[start+size]-bays[start]
      if(n===count&&first===bays[start])return false
      first=bays[start];count=n
      return true
    },
    sample:()=>({model:0,works:count/3,lamps:[],scale:1,
      ranges:[{firstVertex:first,vertexCount:count,firstInstance:0,instanceCount:1}]})}
  return {liveMesh:true,group:handle,handle,water,yard,floor:{y:floor,radius:27.2}}
}

// A manual time-lapse reuses the chosen ship's immutable material batches.
// It never starts inference, edits a design or owns the original group.
export function yardReview(nova,ship){
  const {program,finishes}=ship.construction.surface
  const work=groupWork(program.ops)
  const gpu=liveGPU(nova,'review')
  const {handle,yard}=gpu.update({...ship,finishes,skins:program.skins,work,change:{}},{})
  return {
    frame(t){return {group:ship.group,handle,liveMesh:true,yard:{...yard,read:()=>t}}},
    dispose(){nova.retire(handle)}
  }
}
