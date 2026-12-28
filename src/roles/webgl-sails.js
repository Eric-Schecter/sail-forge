import {Vector3} from 'three'
import {preview} from '../design/view.js'
import {sailGear} from './sail-workshop.js'
import {linkPoint,rangeSize,sailPaths,sailDrive} from './sail-travel.js'

// Use the same cut, travel paths and triangle coordinates as the compute
// passes. Only the fallback needs CPU poses. Never export or save a pose.
function poseRig(group){
  const edits=[],panels=[],links=[],byId=new Map()
  let count=0
  for(const mesh of group.children){
    const ranges=[...mesh.userData.sailRanges||[],...sailGear(mesh)||[]]
    if(!ranges.length)continue
    const rest=mesh.geometry,copy=rest.clone()
    edits.push({mesh,rest,copy})
    const from=rest.attributes.position.array,to=copy.attributes.position.array
    for(const range of ranges){
      const r={...range,name:mesh.name,from,to}
      if(r.kind){
        r.base=count
        count+=rangeSize(r)
        panels.push(r);byId.set(r.id,r)
      }else links.push(r)
    }
  }
  const paths=sailPaths(panels,count,(r,i)=>new Vector3().fromArray(r.from,3*(r.first+i)))
  const offsets=new Float32Array(count*3)
  const joints=[]
  for(const r of links)for(let i=0;i<rangeSize(r);i++){
    const [w,j,x,y,weight,slide,rake]=linkPoint(r,i,byId.get(r.parent))
    const lower=x+y>1
    joints.push({r,k:3*(r.first+i),a:3*(lower?j+w+1:j),b:3*(j+1),c:3*(j+w),
      wa:Math.abs(1-x-y),wb:lower?1-y:x,wc:lower?1-x:y,weight,slide,rake})
  }
  function pose(t){
    for(const r of panels)for(let i=0;i<rangeSize(r);i++){
      const k=(r.base+i)*8
      const f=Math.min(1,Math.max(0,(t-paths[k+3])*paths[k+7]))
      const ease=f*f*(3-2*f)
      for(let d=0;d<3;d++){
        const v=3*(r.first+i)+d
        const shift=paths[k+d]*ease+paths[k+4+d]*4*ease*(1-ease)
        offsets[3*(r.base+i)+d]=shift
        r.to[v]=r.from[v]+shift
      }
    }
    for(const {r,k,a,b,c,wa,wb,wc,slide,weight,rake} of joints){
      for(let d=0;d<3;d++){
        const j=slide?1:d
        const delta=wa*offsets[a+j]+wb*offsets[b+j]+wc*offsets[c+j]
        r.to[k+d]=r.from[k+d]+delta*(slide?(d===0?-rake:d===1?1:0):weight)
      }
    }
    for(const {copy} of edits){
      copy.attributes.position.needsUpdate=true
      copy.computeVertexNormals();copy.computeBoundingSphere()
      copy.boundingBox=null
    }
  }
  return {pose,dispose(){for(const {copy} of edits)copy.dispose()},
    use(fn){
      for(const {mesh,copy} of edits)mesh.geometry=copy
      try{return fn()}
      finally{for(const {mesh,rest} of edits)mesh.geometry=rest}
    }}
}

export function sailingFallback(host,query,correct){
  let rig,frame
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const withPose=fn=>rig?rig.use(fn):fn()
  const {view,show,portrait}=preview(host,withPose,correct)
  const sails=sailDrive(()=>{frame??=requestAnimationFrame(tick)},()=>reduced.matches&&query.get('motion')!=='full')
  function release(){
    rig?.dispose();rig=null
    if(frame)cancelAnimationFrame(frame)
    frame=null
  }
  function tick(now){
    frame=null
    if(!view.object)return
    sails.tick(now)
    if(sails.value){
      rig??=poseRig(view.object)
      rig.pose(sails.value)
    }else release()
    view.renderer.shadowMap.needsUpdate=true
    view.render()
    if(sails.moving)frame=requestAnimationFrame(tick)
  }
  Object.assign(view,{sails,withPose,clearShip(){
    release()
    view.show(null)
    sails.reset()
  }})
  return {view,portrait,show(group,preserve){
    release()
    sails.reset()
    return show(group,preserve)
  }}
}
