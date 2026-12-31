// Sample the CPU poses that export-motion bakes into morph targets. A
// separate GLB readback checks the files, this checks in-memory bindings
// (including the running gear intentionally omitted from GLB extras).
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,writeFileSync} from 'node:fs'
import {Vector3} from 'three'
import {cards,baselineSeed} from '../../src/roles/archetypes/catalog.js'
import {normalize} from '../../src/roles/schema.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'
import {surfaceProgram,surfaceBuilder} from '../../src/roles/surface-program.js'
import {sailGear} from '../../src/roles/sail-workshop.js'
import {poseRig} from '../../src/roles/sail-pose.js'
import {breeze} from '../../src/roles/export-motion.js'

const out='research/loft/rig'
const ids=['galleon','royal-galley','longship','fuchuan','schooner']
const versions={loftVersion:2,endVersion:2,deckVersion:2,rigVersion:2}
const frames=[0,2,4,7,4,2,0],windPhases=[0,Math.PI/2],epsilon=.000025
const {max,min,hypot}=Math

// Read actual displacements on the two triangles of each grid cell.
// Do not reuse the sampler's linkPoint or its intermediate offset buffer.
function clothShift(p,u,v){
  const x=u*p.nx,y=v*p.ny,i=min(p.nx-1,Math.floor(x)),j=min(p.ny-1,Math.floor(y))
  const a=x-i,b=y-j,w=p.nx+1,corner=p.first+j*w+i
  const result=new Vector3()
  function add(index,weight){
    const k=3*index
    result.x+=weight*(p.to[k]-p.from[k])
    result.y+=weight*(p.to[k+1]-p.from[k+1])
    result.z+=weight*(p.to[k+2]-p.from[k+2])
  }
  if(a+b<=1){
    add(corner,1-a-b);add(corner+1,a);add(corner+w,b)
  }else{
    add(corner+w+1,a+b-1);add(corner+1,1-b);add(corner+w,1-a)
  }
  return result
}

// Both ends of a linked tube, including the duplicate vertices on its
// end caps. A bead is a single rigid block. Retain rest offsets, e.g. the
// radius of a rope or the original distance between a block and a corner.
function attachments(rig){
  const panels=new Map(rig.panels.map(p=>[p.id,p]))
  const links=[]
  for(const {mesh,copy,rest} of rig.edits){
    for(const r of [...(mesh.userData.sailRanges??[]),...(sailGear(mesh)??[])]){
      if(r.kind)continue
      const p=panels.get(r.parent)
      assert(p,'Missing parent for '+mesh.name)
      if(p.kind==='flag')continue
      const ends=r.sides?[[0,0],[r.steps*r.sides,1],[(r.steps+1)*r.sides,0],[(r.steps+2)*r.sides,1]]:
        [[0,0],[r.count-1,1]]
      links.push({r,p,ends,from:rest.attributes.position.array,to:copy.attributes.position.array})
    }
  }
  return links
}
function attachmentError({r,p,ends,from,to}){
  const [u,v,x,y]=r.uv
  let worst=0
  for(const [i,end] of ends){
    const d=clothShift(p,end?x:u,end?y:v)
    if(end&&r.mode==='sheet')d.setScalar(0)
    if(end&&r.mode==='collar')d.set(-r.rake*d.y,d.y,0)
    const k=3*(r.first+i)
    worst=max(worst,hypot(to[k]-from[k]-d.x,to[k+1]-from[k+1]-d.y,to[k+2]-from[k+2]-d.z))
  }
  return worst
}

function check(id){
  const plan=normalize({...cards.find(c=>c.id===id).baseline,...versions})
  assert.equal(plan.rigVersion,2)
  const program=surfaceProgram(plan,reshape(draftSections(plan),plan),!!plan.paint.border||plan.paint.emblem===9)
  const writer=surfaceBuilder(program,Object.fromEntries(program.materials.map(key=>[key,{}])))
  writer.advance(program.tasks.length)
  const ship=writer.finish(plan.length/32)
  const rig=poseRig(ship)
  const sails=rig.panels.filter(p=>p.kind!=='flag'),wind=breeze(rig.panels)
  const links=attachments(rig),bindings={},poses=new Map()
  const travel=sails.map(p=>({kind:p.kind,stow:0,wind:0,rib:0}))
  let worst=0
  function sample(step,angle){
    const windy=angle!==undefined,rest=!step&&!windy
    rig.pose(step/7,windy?wind(angle):null)
    const hash=createHash('sha256')
    for(const edit of rig.edits){
      const {position,normal}=edit.copy.attributes
      assert(position.array.every(Number.isFinite)&&normal.array.every(Number.isFinite),id+' non-finite pose')
      if(rest)assert(position.array.every((x,i)=>x===edit.rest.attributes.position.array[i]),id+' rest mismatch')
      hash.update(position.array)
    }
    if(!windy){
      const digest=hash.digest('hex')
      if(poses.has(step))assert.equal(digest,poses.get(step),id+' raising diverges from lowering')
      poses.set(step,digest)
    }
    sails.forEach((p,i)=>{
      const metric=travel[i],key=windy?'wind':'stow'
      if(windy&&p.kind==='batten'){
        // Sample ON the middle batten, not in a pocket between ribs.
        const v=3/7
        metric.rib=max(metric.rib,clothShift(p,.5,v).length())
        for(const [u,h] of [[.5,0],[.5,1],[.16,v]])
          assert(clothShift(p,u,h).length()<epsilon,id+' wind moved a fixed spar or luff')
      }
      for(let j=0;j<(p.nx+1)*(p.ny+1);j++){
        const k=(p.first+j)*3
        const delta=hypot(p.to[k]-p.from[k],p.to[k+1]-p.from[k+1],p.to[k+2]-p.from[k+2])
        if(j===0||j<=p.nx&&!p.name.startsWith('Headsails'))assert(delta<=epsilon,id+' fixed edge moved')
        if(windy||step===7)metric[key]=max(metric[key],delta)
      }
    })
    for(const link of links){
      const error=attachmentError(link)
      assert(error<=epsilon,id+' '+link.p.name+' '+(link.r.mode??'seam')+' drift '+error+' m')
      worst=max(worst,error)
    }
  }
  try{
    assert(sails.length&&sails.length===program.info.sails,id+' missing cloth')
    for(const {r} of links){
      const key=r.mode??'seam'
      bindings[key]=(bindings[key]??0)+1
    }
    for(const p of sails){
      const modes=new Set(links.filter(l=>l.p===p).map(l=>l.r.mode??'seam'))
      assert(modes.has('seam')&&modes.has('sheet'),id+' '+p.name+' missing edge or running line')
      if(p.kind==='batten')assert(modes.has('collar')&&modes.has('edge'),id+' missing batten or sliding collar')
      if(p.name.startsWith('Square sails'))assert(modes.has('block'),id+' missing clew block')
    }
    for(const step of frames)sample(step)
    assert.equal(new Set(poses.values()).size,poses.size,id+' stationary hoist samples')
    for(const angle of windPhases)sample(0,angle)
    sample(0)
    for(const p of travel)assert(p.stow>.01&&p.wind>.0001,id+' stationary '+p.kind)
    for(const p of travel)if(p.kind==='batten')assert(p.rib>.001,id+' rigid fan in wind')
    return {id,sails:sails.length,bindings,maxDriftM:worst,
      minStowTravelM:min(...travel.map(p=>p.stow)),minWindTravelM:min(...travel.map(p=>p.wind)),
      reversible:true,restored:true}
  }finally{
    rig.dispose()
    for(const m of ship.children)m.geometry.dispose()
  }
}
const rows=ids.map(check)
const report={seed:baselineSeed,...versions,
  method:'CPU surface builder with catalog baselines. Lower and raise sample indices / 7, then two wind basis poses and rest. Distances in metres. Endpoint drift compares displacement to interpolated triangle motion, retaining original offsets. No collision test.',
  frames,windPhases,epsilon,rows}
mkdirSync(out,{recursive:true})
writeFileSync(out+'/motion.json',JSON.stringify(report,null,2)+'\n')
console.table(rows.map(({id,sails,maxDriftM,minStowTravelM,minWindTravelM})=>({id,sails,maxDriftM,minStowTravelM,minWindTravelM})))
