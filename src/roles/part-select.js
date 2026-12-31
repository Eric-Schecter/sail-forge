import {Matrix4,Raycaster,Vector3} from 'three'

const sails=new Set(['Square sails','Lateen','Gaff sails','Battened sails'])
const stations=new Set([...sails,'Masts','Yards','Standing rigging','Pennants'])
const controls={
  'Hull relief':'deck.decor',
  Beakhead:'deck.beak',Figurehead:'deck.beak','Carved serpent':'deck.beak',
  'Stern rail':'deck.gallery','Stern gallery':'deck.gallery',
  Sterncastle:'deck.cabin','Sun canopy':'deck.cabin',Broadside:'deck.guns',
  'Rail shields':'deck.shields',Sweeps:'deck.oars',Oarlocks:'deck.oars',
  Headsails:'rig.jib',Spritsail:'rig.sprit',Pennants:'rig.flags','Naval ensign':'paint.ink'
}

// Each mast starts a Masts run in the real construction log. Group adjacent
// triangles from the same station without modifying any mesh or glTF extras.
// This works for the streamed build, history restore and local edits alike.
function stationIndex(spans){
  const batches=new Map()
  let last,index=-1
  for(const {part,name,first,count} of spans){
    if(part==='Masts'&&last!=='Masts')index++
    last=part
    if(!stations.has(part))continue
    let list=batches.get(name)
    if(!list)batches.set(name,list=[])
    const prev=list.at(-1)
    if(prev?.index===index&&prev.first+prev.count===first)prev.count+=count
    else list.push({index,first,count})
  }
  return batches
}

const cache=new WeakMap()
function identify(ship,sample){
  const {name,face,x,parts}=sample
  const part=name.split(' / ')[0]
  const {length,rig}=ship.plan
  let field=controls[part],mast
  const at=x/length+.5
  if(part==='Hull'){
    // Even a bow without an ornament must be selectable. Distinguish the
    // ends of the continuous hull by the actual hit in ship-local metres.
    field=at>=.87?'deck.beak':at<=.065?'deck.gallery':name==='Hull / deck'?'deck.outfit':'hull.type'
  }
  if(stations.has(part)||part==='Stays'){
    let batches=cache.get(ship)
    if(!batches){
      batches=stationIndex(ship.construction.spans)
      cache.set(ship,batches)
    }
    mast=batches.get(name)?.find(r=>r.first<=face&&face<r.first+r.count)?.index
    if(part==='Stays'&&rig.masts.length){
      let gap=Infinity
      rig.masts.forEach((m,i)=>{
        const d=Math.abs(m.x*.01-at)
        if(d<gap){gap=d;mast=i}
      })
    }
    if(mast==null||!rig.masts[mast])return
    field??='rig.sail'
  }
  field??='deck.outfit'
  const {twin,carapace}=ship.plan.deck
  if((twin||carapace)&&(['deck.outfit','deck.cabin','deck.gallery'].includes(field)||
    twin&&['deck.beak','deck.oars'].includes(field)))field='hull.type'
  const key=field+':'+(mast??'')+':'+(part==='Hull'?name:part)
  const glow=()=>{
    if(!parts)return
    const spans=[]
    for(const batch of parts){
      const kind=batch.name.split(' / ')[0]
      if(stations.has(part)){
        if(kind!==part)continue
        for(const r of cache.get(ship).get(batch.name)||[]){
          if(r.index===mast)spans.push({firstVertex:batch.firstVertex+3*r.first,vertexCount:r.count*3,
            cloth:sails.has(part)&&!!batch.name.match(/ \/ (canvas|rose|edged)$/)})
        }
      }else if(field==='deck.beak'||field==='deck.gallery'||field==='deck.oars'?controls[kind]===field:
        part==='Hull'?batch.name===name:kind===part){
        spans.push({...batch,cloth:false})
      }
    }
    return spans
  }
  return {tab:field.split('.')[0],field,mast,key,glow,
    bounds:view=>footprint(ship,view,part,field,mast,sample.world)}
}

// Only project vertices on a click. Use the submitted ship pose, including
// the offset camera when a drawer is already open. A sail's extent covers
// all panels on its mast even when several masts share a single mesh.
function footprint(ship,view,part,field,mast,world){
  const cam=view.screenCamera||view.cam
  cam.updateMatrixWorld(true)
  const clip=new Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
  if(world)clip.multiply(world)
  const box=view.orbit.domElement.getBoundingClientRect()
  const pt=new Vector3()
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  function add(pos,i){
    pt.fromBufferAttribute(pos,i).applyMatrix4(clip)
    if(pt.z< -1||pt.z>1)return
    const x=box.left+(pt.x+1)*.5*box.width,y=box.top+(1-pt.y)*.5*box.height
    left=Math.min(left,x);right=Math.max(right,x)
    top=Math.min(top,y);bottom=Math.max(bottom,y)
  }
  for(const mesh of ship.group.children){
    if(!mesh.isMesh)continue
    const kind=mesh.name.split(' / ')[0]
    const g=mesh.geometry,pos=g.attributes.position
    if(field==='rig.sail'&&mast!=null){
      if(!sails.has(kind)&&!(kind==='Masts'&&ship.plan.rig.masts[mast].sail==='bare'))continue
      for(const r of cache.get(ship)?.get(mesh.name)||[]){
        if(r.index!==mast)continue
        for(let i=r.first*3;i<(r.first+r.count)*3;i++)add(pos,g.index.getX(i))
      }
    }else if(field==='deck.beak'||field==='deck.gallery'||field==='deck.oars'?controls[kind]===field:kind===part){
      for(let i=0;i<pos.count;i++)add(pos,i)
    }
  }
  if(Number.isFinite(left))return {left,right,top,bottom}
}

export function bindPartSelection(view,available,open,fail){
  const canvas=view.orbit.domElement
  const ray=new Raycaster()
  let press,ticket=0,pending,hover,timer=0,busy=false
  const reset=()=>{
    ticket++
    press=pending=null
    clearTimeout(timer);timer=0
    if(hover){
      hover=null
      delete canvas.dataset.overPart
      view.hintPart?.()
    }
  }
  async function read(ship,x,y,touch){
    const rect=canvas.getBoundingClientRect()
    const u=(x-rect.left)/rect.width,v=(y-rect.top)/rect.height
    if(!(u>=0&&u<1&&v>=0&&v<1))return
    let hit
    if(view.hitPart){
      const radius=(touch?7:1.4)*canvas.width/rect.width
      hit=await view.hitPart(ship.group,u,v,radius)
    }else{
      // Raycast the same temporary sheet geometry drawn by the preview.
      const camera=view.screenCamera||view.cam
      // Nova GL reads the orbit pose directly. Raycaster needs the matrix
      // after the follow camera has advanced with the ship.
      camera.updateMatrixWorld(true)
      ray.setFromCamera({x:u*2-1,y:1-v*2},camera)
      const pick=()=>ray.intersectObject(ship.group,true)[0]
      const point=view.withPose?view.withPose(pick):pick()
      if(point)hit={name:point.object.name,face:point.faceIndex,x:ship.group.worldToLocal(point.point).x,world:point.shipWorld}
    }
    return hit&&identify(ship,hit)
  }
  function schedule(){
    if(!busy&&!timer&&pending)timer=setTimeout(inspect,view.hitPart?44:75)
  }
  async function inspect(){
    timer=0
    const request=pending
    if(!request)return
    pending=null;busy=true
    const {ship,x,y,id}=request
    try{
      const hit=await read(ship,x,y,false)
      if(id!==ticket||ship!==available()||pending)return
      if(hit?.key===hover?.key&&ship===hover?.ship)return
      if(!hit){reset();return}
      hover={ship,key:hit.key}
      canvas.dataset.overPart=hit.field
      view.hintPart?.(ship.group,hit.glow())
    }catch(error){if(id===ticket){reset();fail(error)}}
    finally{busy=false;schedule()}
  }
  // Leave OrbitControls in charge of capture, pan, zoom and dragging. A
  // second finger or an out-and-back drag cancels the entire tap.
  document.addEventListener('pointerdown',ev=>{
    reset()
    if(ev.target!==canvas||!ev.isPrimary||ev.button!==0||ev.altKey||ev.ctrlKey||ev.metaKey||ev.shiftKey)return
    const ship=available()
    if(ship)press={ship,pointer:ev.pointerId,x:ev.clientX,y:ev.clientY,touch:ev.pointerType==='touch'}
  },true)
  function moved(ev){
    return Math.hypot(ev.clientX-press.x,ev.clientY-press.y)>(press.touch?8:4)
  }
  canvas.addEventListener('pointermove',ev=>{
    if(press&&moved(ev))reset()
    if(ev.buttons||press||ev.pointerType==='touch')return
    const ship=available()
    if(!ship){reset();return}
    pending={x:ev.clientX,y:ev.clientY,ship,id:ticket}
    schedule()
  })
  canvas.addEventListener('pointerup',async ev=>{
    if(!press||ev.pointerId!==press.pointer||moved(ev)){reset();return}
    const {ship,touch}=press
    press=null
    const id=++ticket
    if(ship!==available())return
    try{
      const hit=await read(ship,ev.clientX,ev.clientY,touch)
      if(id===ticket&&hit&&ship===available()){
        const {field,mast,tab}=hit
        const folded=view.sails?.value&&['rig.sail','rig.jib','rig.sprit'].includes(field)
        open({field,mast,tab},ev.clientX,ev.clientY,folded?null:hit.bounds(view))
      }
    }catch(error){if(id===ticket)fail(error)}
  })
  // Touch browsers synthesize pointerleave after an ordinary tap. Do not
  // invalidate a pending selection just because its finger was lifted.
  canvas.addEventListener('pointerleave',ev=>{if(ev.pointerType!=='touch'&&!press)reset()})
  canvas.addEventListener('pointercancel',reset)
  canvas.addEventListener('wheel',reset,{passive:true})
  window.addEventListener('blur',reset)
  document.addEventListener('keydown',reset,true)
}
