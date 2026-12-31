import {Matrix4,Vector3} from 'three'
import {version} from '@nova/render-web/package.json'
import {createWebGL2ModelPass} from 'nova-core/WebGL2Model.js'
import {createWebGL2OceanPass} from 'nova-core/WebGL2Ocean.js'
import {OceanSurface} from 'nova-core/OceanSurface.js'
import {finishSea} from './gl-sea.js'
import {model,water} from 'nova-glsl'
import {novaGeometry,writeNovaMesh} from './nova-geometry.js'
import {lights,recordYard,toNova} from './nova.js'
import {yardLight} from './yard-light.js'
import {seaSampler} from './ocean.js'
import {nightRig,lightLanterns} from './night.js'
import {breadthChart} from './contact.js'
import {poseRig} from './sail-pose.js'
import {breeze} from './export-motion.js'
import {bankFor,basis,stroke} from './oar-drive.js'

const dock={direction:[.46,.74,.65],color:[1,.9,.76],intensity:4.1}
const clear=[0,0,0,0]

// Nova's WebGL pass tracks a single vessel. Keep its reflection, but
// replace the centreline wake with two trails using its contact API.
// Sample both shoulders from the measured waterline of a single canoe.
function twinWash(contacts,sea,motion,profile){
  if(!profile||!sea.speed||!motion.gain)return
  const {beam,length,keelOffset}=sea.plan
  const {width,height,pixels}=profile
  const m=motion.world.elements
  const wash=(x,z,radius,strength)=>{
    if(contacts.length<64)contacts.push({radius,strength,
      position:[m[0]*x+m[8]*z+m[12],m[2]*x+m[10]*z+m[14]]})
  }
  const breadth=beam-2*keelOffset
  const power=motion.gain*Math.min(1,sea.speed/3)
  const trail=Math.min(sea.wake,length*Math.min(1.2,.52*sea.pace))
  for(const s of [-1,1]){
    const axis=s*keelOffset
    for(let j=0;j<4;j++){
      const t=.928-j*.032
      const radius=pixels[Math.floor(height/2)*width+Math.floor(t*width)]*beam/510
      if(radius>0)for(const d of [-1,1]){
        wash((t-.5)*length,axis+d*(radius+j*.04*breadth),.26*breadth,power*(.77-j*.13))
      }
    }
    for(let j=0;j<8&&trail>0;j++){
      const u=(j/8)**1.55
      const x=-.451*length-u*trail
      const radius=.34*breadth+u*trail*.112
      wash(x,axis,radius,power*.76*(1-u))
    }
  }
}

// Update only moving batches. The GL and WebGPU vertex layout is identical.
function rigging(group,data,upload){
  const rig=poseRig(group),wind=breeze(rig.panels)
  const cloth=rig.edits.map(({mesh,copy})=>{
    const p=data.parts[group.children.indexOf(mesh)]
    const start=p.firstVertex*20
    return {start,mesh:{geometry:copy,material:mesh.material},slot:data.vertices[start+3],
      dst:new Float32Array(p.vertexCount*20)}
  })
  const bank=bankFor(group)||[],pull=stroke(bank),contact=new Float32Array(bank.length*4)
  const rest=new Float32Array(bank.length*16)
  const inverse=bank.map((o,i)=>{
    basis(rest,i,o)
    return new Matrix4().fromArray(rest,i*16).invert()
  })
  const sweeps=data.parts.filter(p=>bank.length&&p.name.startsWith('Sweeps / ')).map(p=>{
    const start=p.firstVertex*20,src=data.vertices.subarray(start,start+p.vertexCount*20)
    return {start,src,dst:src.slice()}
  })
  let moving=false
  return {rig,contact,apply(motion,stow){
    if(!motion&&!stow&&!moving)return
    moving=!!(motion||stow)
    const gust=motion&&wind(motion.time*3,true)
    const gain=motion?Math.min(1.25,motion.wind/8)*(1-stow)*motion.gain:0
    rig.pose(stow,gust?(r,i,v)=>{gust(r,i,v);v.multiplyScalar(gain)}:null)
    for(const {start,mesh,dst,slot} of cloth){
      writeNovaMesh(dst,0,mesh,slot,true)
      upload(start*4,dst)
    }
    if(!sweeps.length)return
    const frames=motion&&pull(motion,contact),mat=new Matrix4(),vec=new Vector3()
    for(const {start,src,dst} of sweeps){
      if(!motion){upload(start*4,src);continue}
      const n=src.length/bank.length
      for(let i=0;i<bank.length;i++){
        mat.fromArray(frames,i*16).multiply(inverse[i])
        for(let j=i*n;j<(i+1)*n;j+=20){
          vec.fromArray(src,j).applyMatrix4(mat).toArray(dst,j)
          vec.fromArray(src,j+4).transformDirection(mat).toArray(dst,j+4)
        }
      }
      upload(start*4,dst)
    }
  }}
}

export function novaGL(){
  const stats={engine:'Nova Render '+version,api:'WebGL 2',samples:1,frames:0,views:0,failures:[]}
  const drafts=new WeakMap(),surfaces=[]
  function surface(label){
    const canvas=document.createElement('canvas')
    canvas.dataset.engine='nova';canvas.dataset.pass=label
    // Nova resolves MSAA offscreen. Keep the dock intact between idle frames.
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,preserveDrawingBuffer:true})
    if(!gl)throw Error('无法创建 WebGL 2 上下文')
    const ocean=new OceanSurface(),sample=seaSampler(ocean,stats)
    const profiles=new WeakMap()
    function vessel(sea,motion,strokes){
      const {length,beam,skin,chart}=sea.plan
      let hullProfile=chart||profiles.get(sea.plan)
      if(!hullProfile&&skin){
        hullProfile=breadthChart(sea.plan)
        profiles.set(sea.plan,hullProfile)
      }
      const twin=!!sea.plan.keelOffset
      ocean.setOceanVessel({world:motion.world,length,beam,hullProfile,
        speed:sea.speed,pace:sea.pace,wakeLength:sea.wake,wake:!twin,bowFoam:!twin,reflection:true})
      const m=motion.world.elements,contacts=[]
      for(let i=0;i<(strokes?.length||0);i+=4){
        const x=strokes[i],z=strokes[i+1],strength=strokes[i+3]
        if(strength>0)contacts.push({position:[m[0]*x+m[8]*z+m[12],m[2]*x+m[10]*z+m[14]],
          radius:strokes[i+2],strength:Math.min(1,strength)})
      }
      if(twin)twinWash(contacts,sea,motion,hullProfile)
      ocean.setOceanDisturbances(contacts)
      stats.motion.contacts=contacts.length
    }
    function modelPass(){
      const pass=createWebGL2ModelPass(gl,model)
      pass.setEnvironment(null)
      return pass
    }
    let pass=modelPass(),seaPass,current,data,rig,night,world
    let lit=false,finish,materialVersion,previousLights
    const upload=(offset,array,first,length)=>pass.writeVertices(offset,array,first,length)
    // Both yard samplers write float ranges with a byte destination offset.
    const writer={queue:{writeBuffer:(_, ...args)=>upload(...args)}}
    function reset(){
      rig?.rig.dispose()
      current=data=rig=night=world=null
      lit=false
      pass.dispose()
      pass=modelPass()
      previousLights=null
      seaPass?.dispose();seaPass=null
      sample.reset()
      canvas.width=canvas.height=1
    }
    function select(group){
      if(current===group)return
      rig?.rig.dispose()
      data=drafts.get(group)||novaGeometry(group)
      pass.setModel(data)
      current=group
      rig=group.isGroup&&label==='preview'?rigging(group,data,upload):null
      night=null;lit=false;materialVersion=data.live?.version
    }
    function records(dark,plan){
      if(materialVersion===data.live?.version&&lit===dark)return
      materialVersion=data.live?.version
      let rows=data.materialRecords
      if(dark){
        night??=nightRig(data,plan)
        rows=rows.slice()
        for(const [slot,color] of night.lit)rows.set(color,(slot-1)*48+40)
      }
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D,pass.materialTexture)
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,12,rows.length/48,gl.RGBA,gl.FLOAT,rows)
      lit=dark
    }
    async function frame(width,height,jobs,floor,sea){
      if(!width||!height||!jobs.length)return false
      if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
      const motion=sea?sample(sea):null
      const work=jobs[0].work
      if(work&&!motion)work.light=yardLight(work,lights)
      const light=motion?.lights[0]||work?.light?.lights[0]||dock
      world=motion?.world
      if(motion&&jobs[0].work){
        world.elements[13]+=jobs[0].work.launch
        world.multiply(new Matrix4().makeRotationZ(jobs[0].work.pitch))
      }
      if(!sea){
        gl.clearColor(...clear)
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
      }
      for(const job of jobs){
        select(job.group)
        data.stream?.flush(writer,null)
        job.work?.pose(writer,null,job.work.t)
        let ranges=job.work?.ranges||data.live?.ranges
        if(job.prefix)ranges=data.parts.flatMap(p=>{
          const n=job.prefix.get(p.name)
          return n?[{firstVertex:p.firstVertex,vertexCount:Math.min(n,p.vertexCount)}]:[]
        })
        pass.setDrawRanges(ranges??null)
        records(!!motion?.night,sea?.plan)
        rig?.apply(motion,job.stow||0)
        if(motion?.night)lightLanterns(motion,night)
        const sceneLights=motion?.lights||work?.light?.lights||lights
        if(sceneLights!==previousLights){
          pass.setLights(sceneLights.slice(0,16).map(l=>({...l,castShadow:false})),{depthPrepass:true})
          previousLights=sceneLights
        }
        const camera=toNova(job.camera)
        camera.exposure=motion ? 1 : 1.13
        const draw=level=>pass.draw(data,camera,job.w/job.h,'pbr',light,null,undefined,world?.elements,level,!!sea)
        if(sea){
          vessel(sea,motion,rig?.contact)
          seaPass??=createWebGL2OceanPass(gl,water)
          finish??=finishSea(gl)
          const skyCamera=motion.night?{...camera,exposure:.115}:camera
          seaPass.draw(ocean,{width,height,viewport:{x:0,y:0,width,height},camera:skyCamera,light,clear,originX:motion.originX,
            hdr:true,sampleCount:4,composite:targets=>{
              finish.draw(targets,job.camera,motion,night)
              stats.samples=targets.sampleCount
              stats.hdr=targets.hdr
            }},
            ()=>draw(),matrix=>pass.drawCaster(data,matrix,world.elements),level=>draw(level))
          stats.oceanFrames=(stats.oceanFrames||0)+1
        }else{
          if(label==='preview'){stats.samples=1;stats.hdr=false}
          gl.viewport(job.x,height-job.y-job.h,job.w,job.h)
          draw()
        }
        if(label==='preview'){
          recordYard(stats,job.work)
          stats.lanterns=motion?.night?night.lamps.length:0
          stats.departure=motion?.gain<1?motion.gain:null
          stats.triangles=data.live?.triangles??data.vertices.length/60
          stats.atSea=!!sea
          stats.frames++
        }
        job.presented?.(world)
      }
      return true
    }
    function withPose(fn){
      const pick=()=>rig?rig.rig.use(fn):fn()
      if(!world||!current?.isGroup)return pick()
      const prior=current.matrixWorld.clone()
      try{
        current.matrixWorld.copy(world)
        for(const child of current.children)child.updateMatrixWorld(true)
        const hit=pick()
        if(hit){
          hit.shipWorld=world
          hit.point.applyMatrix4(world.clone().invert())
        }
        return hit
      }finally{
        current.matrixWorld.copy(prior)
        for(const child of current.children)child.updateMatrixWorld(true)
      }
    }
    const item={canvas,frame,withPose,reset,dispose(){
      rig?.rig.dispose();pass.dispose();seaPass?.dispose();finish?.dispose()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }}
    surfaces.push(item)
    return item
  }
  return {stats,surface,draftHandle(data){const key={};drafts.set(key,data);return key},
    retire(handle){drafts.delete(handle)},adopt(){},wait:async()=>{},dispose(){for(const item of surfaces)item.dispose()}}
}
