import {Box3,Vector3} from 'three'
import {record} from './spatial-field.js'
import {surfaceStream} from './surface-stream.js'
import {taskAt} from './surface-program.js'

const faint=[.27,.72,.75],line=[.5,.95,.91],edge=[1,.69,.21],hot=[1,.93,.66]
const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
const vec=(...xyz)=>new Vector3(...xyz)
const metres=(x,scale)=>Math.fround(Math.fround(x)*scale)

// The sampling lattice comes straight from the tuples consumed by openGrid.
// Gold highlights the active cross-section or the last strip's real edges.
export function wireSurface(program,builder,length){
  const scale=length/32,{task,cache,ranges,batches}=builder
  const out=[]
  let dots=0,lines=0
  const point=p=>p&&vec(metres(p.x,scale),metres(p.y,scale),metres(p.z,scale))
  function link(a,b,color=line,w=.85,alpha=.84){
    if(a&&b&&a.distanceToSquared(b)>1e-12){
      out.push(...record(a,w,b,0,color,alpha));lines++
    }
  }
  function dot(a,color=hot,w=2.15,alpha=1){
    if(a){out.push(...record(a,w,a,1,color,alpha));dots++}
  }
  function lattice(op){
    const samples=cache.get(op.id)
    if(!samples)return
    const {nx,ny,skin}=op
    const peek=(i,j)=>{
      const tuple=samples[j*(nx+1)+i]
      return point(tuple?.isVector3?tuple:tuple?.[0])
    }
    const done=Math.floor((ranges.get(op.id)?.count||0)/(nx*2))
    if(done===ny)return
    const keel=task.kind==='keel',rib=task.kind==='rib',net=task.kind==='net'
    const lastI=rib||keel?task.index:nx
    const lastJ=net?task.index:keel?0:ny
    for(let i=0;i<=lastI;i++){
      const lead=rib&&i===lastI
      const major=i===0||i===nx||i%(skin?4:2)===0
      if(!major&&!lead&&skin&&i%2)continue
      for(let j=done;j<=lastJ;j++){
        const a=peek(i,j)
        if(j<lastJ)link(a,peek(i,j+1),lead?edge:major?line:faint,lead?1.7:major?.77:.46,lead?1:major?.87:.36)
        if(lead&&j%4===0)dot(a,hot,2.55)
        else if(major&&(j===ny||!skin&&j===0))dot(a,line,1.6,.96)
      }
    }
    for(let j=done;j<=lastJ;j++){
      const lead=(net&&j===lastJ)||(done>0&&j===done)||keel
      const rim=j===0||j===ny
      if(!lead&&!rim&&j%(skin?8:3))continue
      for(let i=0;i<=lastI;i++){
        const a=peek(i,j)
        if(i<lastI)link(a,peek(i+1,j),lead?edge:rim?line:faint,lead?1.64:rim?1.13:.66,lead?1:rim?.96:.68)
        if(lead&&(i===lastI||i%(skin?4:3)===0))dot(a,hot,i===lastI&&keel?3.9:2.1)
      }
    }
  }
  // Use the index buffer itself, including its actual choice of diagonal.
  function triangles(r,from,alpha){
    const {p,ix}=batches.get(r.op.batch),seen=new Set(),vertices=new Map()
    const at=i=>{
      if(!vertices.has(i))vertices.set(i,point(vec().fromArray(p,i*3)))
      return vertices.get(i)
    }
    const start=Math.max(0,from)
    for(let t=start;t<r.count;t++){
      const k=(r.first+t)*3
      for(let j=0;j<3;j++){
        const i=ix[k+j],h=ix[k+(j+1)%3]
        const key=Math.min(i,h)*4294967296+Math.max(i,h)
        if(seen.has(key))continue
        seen.add(key)
        link(at(i),at(h),edge,.78,alpha)
      }
    }
    if(task.kind==='row'){
      const last=3*(r.first+r.count-1)
      for(let i=last;i<last+3;i++)dot(at(ix[i]),hot,2.75)
    }
  }
  if(task.kind==='keel')lattice(program.skins[0])
  else if(task.kind==='rib'||task.op.skin||task.op.id<program.skins[1].id){
    for(const side of program.skins)lattice(side)
  }
  if(task.op.sheet||task.op.deck)lattice(task.op)
  if(task.kind==='row'||task.kind==='primitive'){
    const r=builder.active
    if(task.kind==='row')triangles(r,r.count-2*r.op.nx,.85)
    else triangles(r,r.count-320,.78)
  }
  const buffer=new Float32Array(out)
  const summary={stage:'surface',key:task.kind,part:task.op.part,links:lines,nodes:dots,bytes:buffer.byteLength,
    samples:builder.points,faces:builder.faces,vertices:builder.vertices,cursor:builder.cursor}
  return {buffer,length,summary}
}

export function createSurfaceStudy(nova,ship){
  const {program}=ship.construction.surface
  const {length:L}=ship.plan,{tasks,landmarks}=program
  let stream
  const last=tasks.length
  const box=new Box3(vec(-.5*L,-.21*L,-.21*L),vec(.5*L,.25*L,.21*L))
  const extent={width:L*1.15,height:L*.5,depth:L*.07}
  const time=n=>tasks[n-1]?.weight||0
  const lift=time(landmarks.rig)
  function frame(n){
    stream??=surfaceStream(nova,ship.construction.surface,ship.plan)
    const builder=stream.advance(n)
    if(n===last){
      if(builder.faces!==program.total)throw Error('曲面尚未生成完毕')
      return {group:ship.group}
    }
    const field=wireSurface(program,builder,L)
    const blend=ease((time(n)-lift+1160)/1160)
    const prefix=new Map([['surface',builder.faces*3]])
    return {group:stream.handle,prefix,water:stream.water,box,blend,extent,aim:vec(0,.025*L,0),field}
  }
  const preview=program.skins[1].start+Math.floor(program.skins[1].count*.41)
  function step(n,sign){
    const task=tasks[n-1]
    if(task?.kind!=='row')return n+sign
    const row=2*task.op.nx
    return sign>0?Math.min(task.op.start+task.op.count+1,n+row):Math.max(task.op.start,n-row)
  }
  // A taller mast can introduce new ladder rungs. Keep the same section
  // or fabric triangle selected even when earlier operations change count.
  const signature=t=>[t.kind,t.op.station,t.op.part,t.op.name,t.op.kind].join('/')
  function bookmark(n){
    if(n===last)return {end:true}
    const task=tasks[n-1],id=signature(task)
    let ordinal=0
    for(let i=0;i<task.op.id;i++){
      const op=program.ops[i]
      if(signature({kind:task.kind,op})===id)ordinal++
    }
    return {id,ordinal,index:task.index,face:task.face,kind:task.kind}
  }
  function locate(mark){
    if(mark.end)return last
    let ordinal=0,previous,best
    for(let i=0;i<tasks.length;i++){
      const t=tasks[i]
      if(t.kind!==mark.kind||signature(t)!==mark.id)continue
      if(previous!==t.op){
        if(previous)ordinal++
        previous=t.op
      }
      if(ordinal>mark.ordinal)break
      best=i+1
      if(ordinal===mark.ordinal&&t.index===mark.index&&t.face===mark.face)return best
    }
    return best
  }
  function scope(n){
    const op=tasks[n-1]?.op
    if(!op||op.station<0)return
    const available=program.ops.slice(0,op.id+1)
    const long=o=>o.kind==='rod'&&o.station>=0&&o.args[1].distanceTo(o.args[2])>2
    return {station:op.station,panels:available.filter(o=>o.sheet).length,
      rods:available.filter(long).length,masts:available.filter(o=>o.part==='Masts'&&o.kind==='rod'&&o.name==='oak').length}
  }
  return {frame,last,preview,step,time,scope,bookmark,locate,weight:program.weight,seek:units=>taskAt(program,units),
    get stream(){return stream},
    dispose(){if(stream)nova.retire(stream.handle);stream=null}}
}
