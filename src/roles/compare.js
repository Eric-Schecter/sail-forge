import * as T from 'three'
import {angles} from '../studio.js'
import {brief,clip} from './schema.js'
import {archive} from './archive.js'
import {construct,binary,destroy} from './build.js'

const $=id=>document.getElementById(id)
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const directions={...angles,detail:[10,32]}
const radians=degrees=>degrees*Math.PI/180
function sceneFor(group){
  const scene=new T.Scene()
  scene.add(group,new T.HemisphereLight(0xfff6ee,0xb9d0dd,1.52))
  for(const [color,intensity,x,y,z] of [[0xffe6ba,2.72,46,65,39],[0xffd594,2.22,-27,32,-48],[0xc2dcff,.88,-28,14,18]]){
    const light=new T.DirectionalLight(color,intensity)
    light.position.set(x,y,z)
    scene.add(light)
  }
  return scene
}
// Project actual vertices, including the flag tails and sprit, onto the
// camera plane. Each viewport may have a different aspect on small screens.
function bounds(item,right,up){
  let left=Infinity,bottom=Infinity,top=-Infinity,end=-Infinity
  for(const mesh of item.group.children){
    const a=mesh.geometry.attributes.position.array
    for(let i=0;i<a.length;i+=3){
      const x=a[i]*right.x+a[i+1]*right.y+a[i+2]*right.z
      const y=a[i]*up.x+a[i+1]*up.y+a[i+2]*up.z
      left=Math.min(left,x);end=Math.max(end,x)
      bottom=Math.min(bottom,y);top=Math.max(top,y)
    }
  }
  return {x:(left+end)*.5,y:(bottom+top)*.5,top,bottom,width:end-left,height:top-bottom}
}

export function comparison({nova,select,nameFor,fail,save}){
  const dialog=$('fleet'),host=$('fleetArea'),label=$('fleetStatus')
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,830)
  const clay=new T.MeshStandardMaterial({color:0xbdbfc1,side:T.DoubleSide,roughness:.93})
  let items=[],renderer,angle='hero',scale=1,drag=null,token=0,frame=0
  let [azimuth,elevation]=directions.hero
  const equal=$('toScale'),monochrome=$('clay')
  function dispose(){
    for(const item of items)destroy(item.group)
    items=[]
    host.querySelectorAll('.fleetTile').forEach(e=>e.remove())
  }
  async function draw(){
    frame=0
    if(!renderer||!dialog.open||!items.length)return
    const a=radians(azimuth),e=radians(elevation)
    const dir=vec(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e))
    const right=vec().crossVectors(camera.up,dir).normalize(),up=vec().crossVectors(dir,right)
    camera.position.copy(dir).multiplyScalar(240)
    camera.lookAt(0,0,0)
    const root=host.getBoundingClientRect()
    if(!root.width||!root.height)return
    const w=Math.round(root.width),h=Math.round(root.height)
    const ratio=Math.min(2,Math.max(1.4,devicePixelRatio||1),Math.sqrt(2100000/(w*h)))
    const pw=Math.round(w*ratio),ph=Math.round(h*ratio)
    if(!nova){
      const old=renderer.getSize(new T.Vector2())
      if(old.x!==w||old.y!==h)renderer.setSize(w,h,false)
    }
    const targets=items.map(item=>{
      const box=item.window.getBoundingClientRect()
      const b=bounds(item,right,up)
      return {item,b,w:box.width,h:box.height,x:box.left-root.left,y:root.bottom-box.bottom}
    })
    const commonTop=Math.max(...targets.map(t=>t.b.top))
    const commonBottom=Math.min(...targets.map(t=>t.b.bottom))
    const commonWidth=Math.max(...targets.map(t=>t.b.width/t.w))
    const commonHeight=Math.max(...targets.map(t=>(commonTop-commonBottom)/t.h))
    const jobs=[]
    if(!nova){
      renderer.setScissorTest(false)
      renderer.clear()
      renderer.setScissorTest(true)
    }
    for(const t of targets){
      const {b,item}=t
      const {plan:p,scene}=item
      let midX=b.x,midY=equal.checked?(commonTop+commonBottom)*.5:b.y
      let units=equal.checked?Math.max(commonWidth,commonHeight):Math.max(b.width/t.w,b.height/t.h)
      if(angle==='detail'){
        const k=p.length/32
        const point=vec(1.9*k,(p.role==='trade'?4.8:p.role==='war'?3.86:2.42)*k,(p.role==='trade'?4.5:3.15)*k)
        midX=right.dot(point);midY=up.dot(point)
        units=Math.max(14.1/t.w,10/t.h)*(equal.checked?Math.max(...items.map(v=>v.plan.length))/32:k)
      }
      const halfX=t.w*units*.54/scale,halfY=t.h*units*.54/scale
      Object.assign(camera,{left:midX-halfX,right:midX+halfX,bottom:midY-halfY,top:midY+halfY})
      camera.updateProjectionMatrix()
      if(nova){
        const x=clip(Math.round(t.x*ratio),0,pw-1),y=clip(Math.round((h-t.y-t.h)*ratio),0,ph-1)
        jobs.push({camera:camera.clone(),group:item.group,clay:monochrome.checked,x,y,
          w:clip(Math.round(t.w*ratio),1,pw-x),h:clip(Math.round(t.h*ratio),1,ph-y)})
        continue
      }
      scene.overrideMaterial=monochrome.checked?clay:null
      renderer.setViewport(t.x,t.y,t.w,t.h)
      renderer.setScissor(t.x,t.y,t.w,t.h)
      renderer.render(scene,camera)
    }
    if(nova)return renderer.frame(pw,ph,jobs)
    renderer.setScissorTest(false)
    return true
  }
  function invalidate(){
    if(!frame&&dialog.open&&dialog.dataset.ready)frame=requestAnimationFrame(()=>draw().catch(fail))
  }
  function pose(key){
    angle=key
    ;[azimuth,elevation]=directions[key]
    scale=1
    for(const b of dialog.querySelectorAll('[data-fleet-angle]'))b.classList.toggle('on',b.dataset.fleetAngle===key)
    invalidate()
  }
  dialog.querySelectorAll('[data-fleet-angle]').forEach(el=>el.onclick=()=>pose(el.dataset.fleetAngle))
  equal.onchange=monochrome.onchange=invalidate
  let packing=false
  const tip='拖动任意一艘同步旋转，滚轮缩放。选用后可调整或导出。'
  const pack=$('fleetExport')
  $('fleetClose').onclick=()=>{if(!packing)dialog.close()}
  dialog.addEventListener('cancel',ev=>{if(packing)ev.preventDefault()})
  pack.onclick=async()=>{
    if(packing||items.length!==3)return
    packing=true
    pack.disabled=$('fleetClose').disabled=true
    try{
      const files=[]
      for(const [index,ship] of items.entries()){
        const p=ship.plan
        pack.textContent='打包中 '+(index+1)+' / 3'
        const bytes=new Uint8Array(await binary(ship.group))
        const name='0'+(index+1)+'-'+(p.role||p.type)+'-'+p.seed+'.glb'
        files.push({name,bytes})
      }
      save(archive(files),'SailForge-'+items[0].plan.seed+'-fleet.zip')
      label.textContent='已打包 3 个带纹理和图纸的 GLB 文件。'
    }catch(e){label.textContent='打包失败。'+e.message.slice(0,130)}
    finally{
      packing=false
      pack.textContent='打包 3 艘'
      pack.disabled=$('fleetClose').disabled=false
    }
  }
  dialog.addEventListener('close',()=>{
    token++
    dispose()
    drag=null
    if(nova)renderer?.reset()
    else if(renderer){renderer.setScissorTest(false);renderer.clear();renderer.setSize(2,2,false)}
    delete dialog.dataset.ready
  })
  host.addEventListener('pointerdown',e=>{
    if(!e.target.closest('.fleetFrame'))return
    e.preventDefault()
    host.setPointerCapture(e.pointerId)
    drag={x:e.clientX,y:e.clientY,a:azimuth,b:elevation}
  })
  host.addEventListener('pointermove',e=>{
    if(!drag)return
    azimuth=drag.a-(e.clientX-drag.x)*.36
    elevation=clip(drag.b+(e.clientY-drag.y)*.33,-55,87)
    invalidate()
  })
  for(const k of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(k,()=>{drag=null})
  host.addEventListener('wheel',e=>{
    if(!e.target.closest('.fleetFrame'))return
    e.preventDefault()
    scale=clip(scale*Math.exp(-e.deltaY*.0013),.62,4)
    invalidate()
  },{passive:false})
  new ResizeObserver(invalidate).observe(host)
  return async entries=>{
    if(dialog.open||!entries.length)return
    const request=++token
    dispose()
    pack.disabled=true
    label.textContent='正在搭建三维对照…'
    dialog.showModal()
    try{
      if(!renderer&&nova){
        renderer=nova.surface('comparison')
        host.prepend(renderer.canvas)
      }else if(!renderer){
        renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance',preserveDrawingBuffer:true})
        renderer.setPixelRatio(Math.min(2,devicePixelRatio))
        renderer.toneMapping=T.ACESFilmicToneMapping
        renderer.toneMappingExposure=1.06
        renderer.autoClear=false
        host.prepend(renderer.domElement)
      }
      for(const [i,entry] of entries.entries()){
        const {p,caption}=entry
        const ship=await construct(p)
        if(request!==token||!dialog.open){destroy(ship.group);return}
        const tile=document.createElement('section')
        tile.className='fleetTile'
        tile.innerHTML='<div class="fleetFrame"></div><div class="fleetText"><h3></h3><p></p><p></p></div><button class="useVariant">选用</button>'
        tile.querySelector('h3').textContent=nameFor(p)
        const lines=tile.querySelectorAll('p')
        lines[0].innerHTML='<span>'+brief(p)[0]+'</span> <span>长宽比 '+(p.length/p.beam).toFixed(2)+'</span>'
        lines[1].textContent=caption||brief(p).slice(1).join(' · ')
        tile.querySelector('button').onclick=()=>{
          if(packing||items.length!==entries.length)return
          dialog.close();select(i)
        }
        host.append(tile)
        items.push({...ship,window:tile.querySelector('.fleetFrame'),scene:nova?null:sceneFor(ship.group)})
      }
      pack.disabled=false
      label.textContent=tip
      pose('hero')
      await draw()
      if(request!==token||!dialog.open)return
      dialog.dataset.ready='true'
    }catch(e){dialog.close();fail(e)}
  }
}
