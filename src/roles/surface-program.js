// Stage the same construction calls that produce the export. No Three mesh,
// triangle array, prefab or previous ship is an input to this program.
import {workshop} from '../mesh.js'
import {shipwright} from '../design/hull.js'
import {deckPlan} from './refit-layout.js'
import {rig} from '../design/rig.js'
import {outfit,ledSheets} from './outfit.js'
import {sailWorkshop,sailKinds} from './sail-workshop.js'

const snapshot=v=>v?.isVector3?v.clone():Array.isArray(v)?v.map(snapshot):v
const facesOf=(kind,a)=>{
  const tube=(steps,sides)=>2*(steps+1)*sides-4
  switch(kind){
    case 'grid':return a[5]?.faces.length??2*a[1]*a[2]
    case 'tube':return tube(a[1].length-1,a[3]??6)
    case 'rod':return tube(1,a[4]??8)
    case 'rope':return tube(a[3]===0?1:6,5)
    case 'box':return 12
    case 'bead':return 100
    case 'endCap':return (2*(a[1].length-1)-1)*(a[3]??1)
  }
}
export function surfaceProgram(plan,sections,edged,measureOnly=false,layout){
  const ops=[],cuts={},tags=new Set()
  let part='Hull',note,reset=true,total=0,station=-1
  const shop={
    flyingJibs:true,
    part(value){
      part=value;note=undefined;reset=true
      if(part==='Masts')station++
    },
    note(value){note=value},
    seam(op,...uv){op.seam=uv},
    haul(op,...binding){op.haul=binding}
  }
  for(const kind of ['grid','tube','box','bead','rod','rope','endCap']){
    shop[kind]=(...args)=>{
      const name=kind==='rope'?args[4]??'cord':args[0]
      const count=facesOf(kind,args)
      const op={id:ops.length,kind,part,station,reset,note,name,batch:part+' / '+name,
        args:args.map(snapshot),at:total,count}
      if(kind==='grid'){
        op.nx=args[1];op.ny=args[2]
        op.skin=part==='Hull'&&name==='hull'&&op.nx===64&&op.ny===32
        op.sheet=!!sailKinds[part]&&sailKinds[part]!=='flag'
        op.deck=part==='Hull'&&name==='deck'
      }
      tags.add(name);ops.push(op);reset=false;total+=count
      return op
    }
  }
  const fixed=deckPlan(plan,layout)
  const hull=shipwright(shop,fixed,sections,()=>{cuts.deck=ops.length})
  hull.fixedScope=layout?.scope
  cuts.equipment=ops.length
  const equipment=outfit(shop,hull,fixed)
  cuts.rig=ops.length
  const info={...ledSheets(shop,hull,sub=>rig(sub,hull,plan),equipment,edged),equipment}
  cuts.normals=ops.length
  const skins=ops.filter(op=>op.skin)
  if(skins.length!==(plan.deck.twin?4:2))throw Error('无法建立船体型线')
  if(measureOnly)return {ops,skins,info,levels:hull.levels,cuts,total}
  const tasks=[],phases={},landmarks={}
  let weight=0
  // Work units allocate time only in an explicit reconstruction. A normal
  // build consumes the exact same tasks without waiting for a display frame.
  function task(kind,op,index,units){
    weight+=units
    tasks.push({kind,op,index,weight})
  }
  for(let i=0;i<=64;i++)task('keel',skins[0],i,15)
  landmarks.ribs=tasks.length
  for(let i=0;i<=64;i++)task('rib',skins[0],i,36)
  landmarks.plank=tasks.length
  for(const op of ops){
    for(const [stage,offset] of Object.entries(cuts))if(op.id===offset)phases[stage]=tasks.length
    if(op.id===cuts.deck)landmarks.deck=tasks.length
    if(op.id===cuts.rig)landmarks.rig=tasks.length
    if(op.sheet&&landmarks.cloth==null)landmarks.cloth=tasks.length
    const {sheet,skin,deck,ny}=op
    if(sheet||deck){
      for(let j=0;j<=ny;j++)task('net',op,j,(sheet?320:190)/(ny+1))
    }
    if(skin||sheet||deck){
      op.start=tasks.length
      const begin=weight,duration=skin?1480:sheet?620:395
      for(let face=1;face<=op.count;face++){
        weight=begin+duration*face/op.count
        const source=op.args[5]?.faces[face-1]??face-1
        tasks.push({kind:'row',op,index:1+Math.floor(source/(2*op.nx)),face,weight})
      }
    }else{
      const units=op.kind==='grid'?Math.min(135,op.count*.26):
        op.part==='Masts'&&op.kind==='rod'&&op.args[1].distanceTo(op.args[2])>2?115:
          op.kind==='rope'?3.4:Math.min(13,1.1+op.count*.018)
      task('primitive',op,0,units)
    }
  }
  for(const [k,index] of Object.entries(cuts))if(index===ops.length)phases[k]=tasks.length
  return {ops,tasks,weight,landmarks,phases,skins,materials:[...tags],total,info,levels:hull.levels,
    keepClear:hull.keepClear,scopePlacement:hull.scopePlacement,pins:hull.pins}
}

// A surface sample is evaluated once per run. The wire study and indexed
// triangles consume the SAME [position, uv, shade] tuples.
export function surfaceBuilder(program,materials,record,onWrite){
  const {tasks,skins}=program
  let cursor=0,faceCount=0,points=0,vertices=0,active
  const cache=new Map(),ranges=new Map()
  const shop=sailWorkshop(workshop(materials,record))
  const batches=shop.inspect(b=>b)
  function sample(op,i,j){
    let values=cache.get(op.id)
    if(!values){values=new Array((op.nx+1)*(op.ny+1));cache.set(op.id,values)}
    const k=j*(op.nx+1)+i
    if(values[k]==null){
      values[k]=op.args[3](i/op.nx,j/op.ny,i,j)
      points++
    }
    return values[k]
  }
  function run(task){
    const {kind,op,index}=task
    if(kind==='keel'){
      for(const side of skins)sample(side,index,0)
      return
    }
    if(kind==='rib'){
      for(const side of skins)for(let j=1;j<=side.ny;j++)sample(side,index,j)
      return
    }
    if(kind==='net'){
      for(let i=0;i<=op.nx;i++)sample(op,i,index)
      return
    }
    if(!active||active.op!==op){
      if(op.reset)shop.part(op.part)
      shop.note(op.note)
      const b=batches.get(op.batch)
      active={op,first:(b?.ix.length??0)/3,vertex:(b?.p.length??0)/3,at:faceCount,count:0}
      ranges.set(op.id,active)
      if(kind==='row'){
        const values=cache.get(op.id)
        if(!values||values.length!==(op.nx+1)*(op.ny+1))throw Error('曲面取样未完成')
        active.grid=shop.openGrid(op.name,op.nx,op.ny,(_,__,i,j)=>values[j*(op.nx+1)+i],op.args[4],op.args[5])
      }
    }
    if(kind==='row')active.grid.throughFace(task.face)
    else{
      const range=shop[op.kind](...op.args)
      if(op.seam)shop.seam(range,...op.seam)
      if(op.haul)shop.haul(range,...op.haul)
    }
    const b=batches.get(op.batch)
    active.count=b.ix.length/3-active.first
    faceCount=active.at+active.count
    const n=b.p.length/3-active.vertex
    vertices+=n-(active.vertices||0);active.vertices=n
    if(active.count!==(task.face??op.count))throw Error('三角面写入范围不一致 '+op.batch+' '+op.kind)
    onWrite?.(active,b,task)
  }
  function advance(end){
    if(end<cursor||end>tasks.length||!Number.isInteger(end))throw RangeError('图形工序范围无效')
    while(cursor<end){
      const next=tasks[cursor]
      // Skip redundant notifications, never writes. throughFace emits
      // all intervening triangles in exactly the same order.
      cursor=next.kind==='row'?Math.min(end,next.op.start+next.op.count):cursor+1
      run(tasks[cursor-1])
    }
  }
  function finish(scale){
    if(cursor!==tasks.length||faceCount!==program.total)throw Error('仍有未计算的帆船几何')
    return shop.finish(scale)
  }
  return {advance,finish,batches,ranges,cache,inspect:shop.inspect,
    get cursor(){return cursor},get task(){return tasks[cursor-1]},get active(){return active},
    get points(){return points},get faces(){return faceCount},get vertices(){return vertices}}
}

export function taskAt(program,units){
  const list=program.tasks
  let left=0,right=list.length
  while(left<right){
    const mid=(left+right)>>>1
    if(list[mid].weight<=units)left=mid+1
    else right=mid
  }
  return Math.min(list.length,Math.max(1,left))
}
