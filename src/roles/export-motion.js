import {AnimationClip,BufferAttribute,NumberKeyframeTrack,Quaternion,QuaternionKeyframeTrack,
  Vector3,VectorKeyframeTrack} from 'three'
import {binary as encode} from '../generator.js'
import {animateOars} from './export-oars.js'
import {poseRig} from './sail-pose.js'
import {hoistSeconds} from './sail-travel.js'
import {follow,probes} from './sea-pose.js'

const {sin,cos,PI}=Math
const tau=2*PI
const timeline=(duration,steps)=>Float32Array.from({length:steps+1},(_,i)=>duration*i/steps)

// Sample an exactly periodic sea with the same waterline stations and
// orientation solver as the live preview. Leave course and speed to the
// receiving scene so replay never jumps back by a ship length.
function passage(group,times){
  const plan=group.userData.pelagos,stations=probes(plan)
  const height=Math.min(.56,plan.beam*.06,plan.length*.011)
  const position=[],rotation=[],q=new Quaternion()
  let phase=0
  const sea={sampleOceanBatch:points=>points.map(([x,z])=>({
    height:height*(sin(2*phase-(3*x+5*z)/plan.length)
      +.48*sin(3*phase+(7*x-4*z)/plan.length+.85))
  }))}
  for(let i=0;i<times.length;i++){
    phase=tau*(i%(times.length-1))/(times.length-1)
    const {world,heave}=follow(sea,stations,1,0)
    position.push(.42*height*sin(2*phase+.6),heave,0)
    rotation.push(...q.setFromRotationMatrix(world).normalize().toArray())
  }
  return [new VectorKeyframeTrack(group.uuid+'.position',times,position),
    new QuaternionKeyframeTrack(group.uuid+'.quaternion',times,rotation)]
}

// Two spatial modes of a travelling wave. Their sine/cosine weights can
// play indefinitely without baking a mesh for each frame of the wind.
function breeze(panels){
  const cuts=new Map()
  for(const r of panels){
    const point=i=>new Vector3().fromArray(r.from,3*(r.first+i))
    const a=point(0),b=point(r.nx),c=point((r.nx+1)*r.ny)
    const span=b.clone().sub(a),width=span.length()
    const height=span.clone().cross(c.sub(a)).length()/Math.max(width,.01)
    const axis=r.kind==='square'?new Vector3(span.z,0,-span.x).normalize():
      new Vector3(0,0,r.kind==='triangle'&&a.z+b.z<0?-1:1)
    cuts.set(r,{width,axis,phase:.19*a.x+.105*a.z+.135*a.y,
      size:Math.min(1.6,.10*Math.min(width,height))})
  }
  return angle=>(r,i,v)=>{
    const u=i%(r.nx+1)/r.nx,h=Math.floor(i/(r.nx+1))/r.ny
    const {axis,width,size,phase}=cuts.get(r)
    if(r.kind==='flag'){
      const p=angle+phase-7.6*u-.85*h
      return v.set(0,.045*width*u*cos(p),.105*width*u*sin(p))
    }
    const square=r.kind==='square'
    if(!h||h===1&&(!square||!u||u===1))return v.set(0,0,0)
    const wave=angle-phase-4.08*h-2.4*u,span=sin(PI*u),drop=sin(PI*h)
    const foot=square?h*h*h*span:0
    let bend=drop*((.18+.46*span)*sin(wave)+.14*sin(wave-4*u))+.38*foot*sin(wave+.55)
    if(r.kind==='batten')bend*=.32*sin(7*PI*h)**2
    v.copy(axis).multiplyScalar(size*bend)
    v.y=size*.16*foot*cos(wave)
  }
}

function delta(base,pose,name){
  const a=base.array,b=pose.array,values=new Float32Array(a.length)
  let moved=false
  for(let i=0;i<a.length;i++){
    values[i]=b[i]-a[i]
    if(values[i])moved=true
  }
  if(!moved)return
  const attr=new BufferAttribute(values,3)
  attr.name=name
  return attr
}

function clothTracks(source,copy,clips){
  const rig=poseRig(source)
  if(!rig.panels.length){rig.dispose();return}
  const wind=breeze(rig.panels)
  const parts=rig.edits.map(edit=>({...edit,node:copy.children[source.children.indexOf(edit.mesh)],targets:[]}))
  // Reuse the very same poses in reverse. Link points interpolate the
  // moving cloth triangles for seams, blocks, the running lines and spars.
  const steps=7
  function sample(t,mode){
    rig.pose(t,mode===undefined?null:wind(mode*PI/2))
    for(const part of parts){
      const {copy:g,rest}=part
      const name=t?'Fold '+t*steps:'Wind '+mode
      const p=delta(rest.attributes.position,g.attributes.position,name)
      if(!p)continue
      const n=delta(rest.attributes.normal,g.attributes.normal,name)||new BufferAttribute(new Float32Array(p.array.length),3)
      part.targets.push({p,n,t,mode})
    }
  }
  try{
    for(let i=1;i<=steps;i++)sample(i/steps)
    sample(0,0);sample(0,1)
    const times=timeline(hoistSeconds,steps)
    for(const {rest,node,targets} of parts){
      if(!targets.length)continue
      const geometry=node.geometry=rest.clone()
      geometry.morphTargetsRelative=true
      geometry.morphAttributes.position=targets.map(target=>target.p)
      geometry.morphAttributes.normal=targets.map(target=>target.n)
      node.updateMorphTargets()
      const path=node.uuid+'.morphTargetInfluences'
      const weights=(clock,fn)=>new NumberKeyframeTrack(path,clock,
        Array.from(clock,(_,i)=>targets.map(target=>fn(target,i,clock.length-1))).flat())
      if(targets.some(r=>r.t)){
        clips.LowerSails.push(weights(times,({t},i)=>+(i>0&&t===i/steps)))
        clips.RaiseSails.push(weights(times,({t},i)=>+(i<steps&&t===(steps-i)/steps)))
      }
      if(targets.some(r=>!r.t)){
        const clock=clips.Sailing[0].times
        clips.Sailing.push(weights(clock,({mode},i,n)=>{
          if(mode===undefined)return 0
          const phase=tau*(i%n)/n
          const strength=.84+.16*sin(phase*2)
          return strength*(mode?sin(phase*5):cos(phase*5))
        }))
      }
    }
  }finally{rig.dispose()}
}

function bakeClip([name,tracks]){
  // Chrome can round a float32 duration up when the editor sends the
  // range slider's End value back to Nova. Pick an exact binary fraction
  // within half a millisecond, so the last frame stays inside the clip.
  const duration=tracks[0].times.at(-1)
  const factor=Math.round(duration*1024)/(duration*1024)
  for(const times of new Set(tracks.map(track=>track.times))){
    for(let i=1;i<times.length;i++)times[i]*=factor
  }
  return new AnimationClip(name,-1,tracks)
}

export async function binary(source){
  if(!source.userData.pelagos)return encode(source)
  const copy=source.clone(true)
  const clips={Sailing:passage(copy,timeline(10.2,240)),RaiseSails:[],LowerSails:[]}
  clothTracks(source,copy,clips)
  clips.Rowing=animateOars(source,copy)
  const animations=Object.entries(clips).filter(([,tracks])=>tracks.length).map(bakeClip)
  return encode(copy,animations)
}
