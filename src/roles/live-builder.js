import {Group,Mesh} from 'three'
import {workshop,vec,sample} from '../mesh.js'
import {inferHull} from '../loft/index.js'
import {reshape} from '../design/shape.js'
import {surfaceProgram} from './surface-program.js'
import {constructionLog} from './construction-log.js'
import {sailBindings} from './sail-workshop.js'
import {bindBank} from './oar-drive.js'
import {materials} from './build.js'
import {names,namesByRole} from './schema.js'

// Display constrained measurements before there is a surface to cover them.
// Formers come from the current skin sampler. Width gauges measure the
// current span, not a prediction of which sail or tier will be accepted.
function visible(program,input){
  const {ops,skins,cuts}=program
  const {plan,fields,stationsOnly,foreReady,widthPending}=input
  if(input.done)return ops
  const keel=op=>op.part==='Hull'&&op.note==='龙骨与艏艉柱'
  const path=(part,name,points,r,station)=>({kind:'tube',part,name,batch:part+' / '+name,
    station,count:points.length*12-4,args:[name,points,r,6]})
  if(input.phase==='keel')return ops.filter(keel)
  if(input.phase==='ribs'){
    const ribs=ops.filter(keel)
    for(let i=0;i<=64;i+=4){
      const sides=skins.map(op=>sample(32,(v,j)=>op.args[3](i/64,v,i,j)[0]))
      // The first pair is always the outboard envelope. Keep the passage
      // between the two keels clear even in the temporary open frame.
      const pairs=sides.length===4?[[0,2],[3,1]]:[[0,1]]
      for(const [a,b] of pairs)ribs.push(path('Sections','oak',sides[a].reverse().concat(sides[b].slice(1)),.067))
    }
    return ribs
  }
  if(input.phase==='shell')return ops.filter(op=>keel(op)||op.name==='hull')
  const list=[]
  for(const op of ops){
    if(!foreReady&&(op.part==='Beakhead'||op.part==='Stays'))continue
    if(stationsOnly&&op.id>=cuts.rig){
      if(op.part==='Masts'&&op.kind==='rod'&&op.name==='spar'){
        const [,a,b,r]=op.args
        list.push(path('Mast steps','brass',[a,a.clone().lerp(b,.12)],r*1.3))
      }
      continue
    }
    list.push(op)
    if(widthPending&&op.part==='Masts'&&op.kind==='rod'&&op.name==='oak'){
      const token=fields['s'+op.station]
      if(token&&token!=='横')continue
      const [,a]=op.args
      const half=plan.rig.masts[op.station].w*.16
      const angle=plan.rig.yaw*Math.PI/180
      const v=vec(-Math.sin(angle)*half,0,Math.cos(angle)*half)
      list.push(path('Span','brass',[a.clone().sub(v),a.clone().add(v)],token==='横'?.115:.047,op.station))
    }
  }
  return list
}

// Only the open armature gets a cutaway underwater. Use the same metre
// coordinates that the tube builder just consumed, including both posts.
function frameLines(ops,scale){
  const lines=[]
  for(const {part,name,args} of ops){
    if(name==='brass')continue // the stem already has a centre line
    const rib=part==='Sections',points=args[1]
    for(let j=1;j<points.length;j++){
      const a=points[j-1],b=points[j]
      lines.push(a.x*scale,a.y*scale,a.z*scale,rib ? .83 : 1.55,
        b.x*scale,b.y*scale,b.z*scale,-2,1,.92,.75,rib ? .83 : .98)
    }
  }
  return new Float32Array(lines)
}

// Compare the primitive arguments, not a guessed list of dependent fields.
// A change to a stern rail can move the endpoint of a rope on another part.
// For grid closures compare the actual positions, UVs and shading samples.
function equal(a,b){
  if(a===b)return true
  if(a?.isVector3)return !!b?.isVector3&&a.equals(b)
  if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)return false
  for(let i=0;i<a.length;i++)if(!equal(a[i],b[i]))return false
  return true
}
function geometryFor(ops,previous,finishes,scale){
  const entries=[]
  const mat=finishes[ops[0].name]
  // A V1/V2 swap may retain every position while changing UV layout and
  // tangent requirements. Reuse those buffers across finish sliders only.
  const projected=!!mat.project
  let same=previous?.scale===scale&&previous.entries.length===ops.length&&
    previous.projected===projected&&!!previous.geometry.attributes.tangent===!!mat.normalMap&&
    previous.colors===mat.vertexColors&&!!previous.geometry.attributes.uv===!!mat.map
  for(const [k,op] of ops.entries()){
    const old=previous?.entries[k],{args,kind}=op
    let values
    if(kind==='grid'){
      const [,nx,ny,fn,flip]=args
      values=[]
      for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++)values.push(fn(i/nx,j/ny,i,j))
      same&&=old.kind===kind&&nx===old.args[1]&&ny===old.args[2]&&flip===old.args[4]&&
        equal(args[5]?.faces,old.args[5]?.faces)&&equal(values,old.values)
    }else same&&=old.kind===kind&&equal(args,old.args)
    entries.push({kind,args,values})
  }
  if(same)return previous
  const shop=workshop(finishes)
  shop.part(ops[0].part)
  for(const entry of entries){
    const {kind,args,values}=entry
    if(values){
      const [m,nx,ny,,flip]=args
      entry.range=shop.grid(m,nx,ny,(_,__,i,j)=>values[j*(nx+1)+i],flip,args[5])
    }else entry.range=shop[kind](...args)
  }
  const mesh=shop.finish(scale).children[0]
  return {geometry:mesh.geometry,entries,colors:mesh.material.vertexColors,projected,scale}
}

export function liveBuilder(){
  let latent,profile,decoded,sections,palette,finishKey
  let cache=new Map(),elapsed=0,decodeMs=0,layout
  async function revise(input){
    const started=performance.now()
    const {plan,done}=input
    const {type,length,beam,seed,paint,rig}=plan
    const signature=[type,length,beam,seed,plan.hullMix,plan.loftVersion,
      plan.loftVersion===2?JSON.stringify(plan.hull):''].join('|')
    const decode=signature!==latent
    if(decode){
      decoded=await inferHull(plan)
      decodeMs+=decoded.ms
      latent=signature
    }
    const shape=JSON.stringify([plan.hull,plan.endVersion,plan.endVersion===2&&[plan.deck.gallery,plan.deck.raised]])
    if(decode||shape!==profile){sections=reshape(decoded.sections,plan);profile=shape}
    const main=rig.masts.reduce((a,b)=>a&&a.h>=b.h?a:b,null)
    const dye=JSON.stringify([paint,main?.sail,!!plan.deck.bulwark,plan.armor,
      plan.materialVersion===2?[signature,shape,plan.finish,rig.masts.map(m=>m.sail)]:null])
    if(finishKey!==dye){
      palette=materials(paint,main?.sail,plan.deck.bulwark,plan,sections)
      finishKey=dye
    }
    // A pure dye change or a confirmation of the current constraints
    // does not even resample grids. Device and hem can affect batching.
    const gauges=input.widthPending&&rig.masts.map((_,i)=>input.fields['s'+i])
    const identity=JSON.stringify([signature,shape,plan.role,plan.deck,rig,paint.emblem,plan.materialVersion,plan.ornamentVersion,plan.armor,
      plan.finish?.coverage,plan.finish?.thickness,
      plan.finish?.tatter,plan.finish?.ghostlight,
      !!palette.edged,input.phase,input.stationsOnly,input.foreReady,gauges])
    const retained=!done&&layout?.identity===identity
    if(!retained){
      const program=surfaceProgram(plan,sections,!!palette.edged,!done)
      layout={identity,program,operations:visible(program,input)}
    }
    const {program,operations}=layout
    const underwater=['keel','ribs'].includes(input.phase)?frameLines(operations,length/32):null
    const grouped=new Map(),next=new Map(),group=new Group()
    for(const op of operations){
      if(!grouped.has(op.batch))grouped.set(op.batch,[])
      grouped.get(op.batch).push(op)
    }
    let triangles=0,reused=0
    const changes=[]
    for(const [batch,ops] of grouped){
      const prior=cache.get(batch)
      const result=retained?prior:geometryFor(ops,prior,palette,length/32)
      const mesh=new Mesh(result.geometry,palette[ops[0].name])
      mesh.name=batch
      mesh.castShadow=mesh.receiveShadow=true
      group.add(mesh)
      const faces=result.geometry.index.count/3
      triangles+=faces
      if(result===prior)reused+=faces
      else changes.push(batch)
      next.set(batch,result)
    }
    const bindings=sailBindings(),cursor=new Map(),ends=new Map()
    const log=done?constructionLog():null
    for(const op of operations){
      const k=cursor.get(op.batch)||0
      cursor.set(op.batch,k+1)
      const range=next.get(op.batch).entries[k].range
      if(op.reset)bindings.part(op.part)
      if(op.kind==='grid')bindings.register(op.name,range)
      if(op.seam)bindings.seam(range,...op.seam)
      if(op.haul)bindings.haul(range,...op.haul)
      if(log){
        const first=ends.get(op.batch)||0
        log.append(op.batch,first,op.count,op.note)
        ends.set(op.batch,first+op.count)
      }
    }
    bindings.attach(group)
    if(done)bindBank(group,program.pins,length/32)
    group.name=(plan.hullMix?'原创帆船':plan.deck.bulwark?'加莱赛船':namesByRole[plan.role]??names[plan.type])+' · '+seed
    group.userData={pelagos:plan,...program.info}
    const construction=log?.finish(group,decoded.vectors)
    if(done){
      if(program.total!==triangles)throw Error('实时建造与导出面数不一致')
      construction.surface={program,finishes:palette}
      construction.live=true
    }
    cache=next
    // A snapshot owns its obsolete geometry only. Unchanged buffers stay
    // alive across revisions, including the one handed off to the editor.
    function free(){
      for(const [name,item] of next)if(cache.get(name)!==item)item.geometry.dispose()
      if(palette!==used)for(const m of Object.values(used))m.dispose()
    }
    const used=palette
    const duration=performance.now()-started
    elapsed+=duration
    return {group,plan,sections,construction,underwater,work:done?undefined:grouped,skins:program.skins,
      finishes:palette,free:done?undefined:free,
      stats:{...program.info,levels:program.levels,triangles,backend:decoded.backend,ms:decodeMs,build:elapsed},
      change:{triangles,reused,changes,decode,retained,duration}}
  }
  return {revise}
}
