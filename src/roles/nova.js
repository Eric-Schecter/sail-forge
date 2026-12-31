import {shaderAssets} from 'nova-wgsl'
// Nova Render Web. Use its actual raster model view, forward PBR
// pipelines and 4x AA pass, sharing a single GPUDevice across all surfaces.
import {createModelView} from 'nova-core/ModelView.js'
import {createModelPipelines} from 'nova-core/ModelPipelines.js'
import {materialTextureKeys} from 'nova-core/MaterialData.js'
import {copySceneLights,defaultDirectionalLight} from 'nova-core/Lighting.js'
import {defaultEnvironment} from 'nova-core/EnvironmentData.js'
import {sunlight} from './shadow.js'
import {windSystem} from './wind.js'
import {oarSystem} from './oars.js'
import {bankFor} from './oar-drive.js'
import {cameraBasis} from 'nova-core/Camera.js'
import {Matrix4,Vector3} from 'three'
import {version as sdkVersion} from '@nova/render-web/package.json'
import {oceanTrial} from './ocean.js'
import {hullWater} from './contact.js'
import {novaGeometry} from './nova-geometry.js'
import presentation from './present.wgsl?raw'
import {writeWaterPhase} from './propulsion.js'
import {spatialPass} from './spatial-pass.js'
import {partPicker} from './part-pick.js'
import {buildLight} from './live-light.js'
import {yardLight} from './yard-light.js'
import {nightRig,lightShip} from './night.js'
import moonlight from './night.wgsl?raw'

export const lights=copySceneLights([
  {id:'sun',direction:[46,65,39],color:[1,.823,.63],intensity:2.66},
  {id:'rim',direction:[-27,32,-48],color:[1,.68,.37],intensity:2.22},
  {id:'sky',direction:[-28,14,18],color:[.58,.79,1],intensity:.9},
  {id:'bounce',direction:[11,-17,-16],color:[.58,.76,1],intensity:.24},
])
const direct=defaultDirectionalLight()
// A single moving model supplies both sides of the dissolve. Blend the
// directions as unit vectors, since the dock uses long direction vectors.
function departureLight(motion){
  const t=motion.gain
  if(t>=1)return
  motion.exposure=.87+(motion.exposure-.87)*t
  motion.lights=motion.lights.map(target=>{
    const from=lights.find(l=>l.id===target.id)||lights[3]
    const direction=new Vector3(...from.direction).normalize()
      .lerp(new Vector3(...target.direction).normalize(),t).normalize().toArray()
    return {...target,direction,intensity:from.intensity+(target.intensity-from.intensity)*t,
      color:target.color.map((c,i)=>from.color[i]+(c-from.color[i])*t)}
  })
}
const environment={...defaultEnvironment(),showBackground:false}
const passes=[{program:-1,ms:true}]
const version='Nova Render '+sdkVersion
const shaderURL='nova/model.json'
const clear=[0,0,0,0]
export function toNova(camera){
  const position=camera.position.clone()
  const orthographic=camera.isOrthographicCamera
  if(orthographic)position.add(new Vector3((camera.left+camera.right)*.5,(camera.top+camera.bottom)*.5,0).applyQuaternion(camera.quaternion))
  return {
    position:position.toArray(),orientation:camera.quaternion.toArray(),
    nearPlane:camera.near,farPlane:camera.far,verticalFov:camera.fov||45,
    projection:orthographic?'orthographic':'perspective',
    orthographicHeight:orthographic?(camera.top-camera.bottom)/camera.zoom:3,exposure:1
  }
}
function clayRecords(records){
  const result=records.slice()
  for(let i=0;i<result.length;i+=48){
    result.set([.55,.57,.60,1,0,.9,1,1,0,0,0],i+32)
    result.set([0,0,.00024,.00024],i+44)
  }
  return result
}

export function recordYard(stats,work){
  stats.slip=work?.vacant?work.works:0
  stats.yard=work&&!work.vacant?{t:work.t,model:work.model,works:work.works,draws:work.ranges.length}:null
  if(work?.stats){
    const r=work.stats
    if(!r.frames)r.first=stats.yard
    if(work.cinematic){
      const now=performance.now()
      r.started??=now
      r.ended=now
      r.night=Math.max(r.night||0,work.light?.night||0)
    }
    r.last=stats.yard;r.frames++
  }
}

export async function novaDevice(){
  if(!navigator.gpu)throw Error('浏览器没有提供 WebGPU')
  const adapter=await navigator.gpu.requestAdapter()
  if(!adapter)throw Error('未取得 WebGPU 适配器')
  const limit=Math.min(adapter.limits.maxStorageBufferBindingSize,adapter.limits.maxBufferSize,256*1024*1024)
  const device=await adapter.requestDevice({label:'Pelagos · Nova Render',requiredLimits:{maxBufferSize:limit,maxStorageBufferBindingSize:limit}})
  const format=navigator.gpu.getPreferredCanvasFormat()
  const stats={engine:version,api:'WebGPU',samples:4,adapter:adapter.info?.architecture,frames:0,views:0,triangles:0,failures:[]}
  let failure
  const fail=error=>{failure=error;stats.failures.push(error.message);console.error(error)}
  device.addEventListener('uncapturederror',ev=>fail(ev.error))
  device.lost.then(info=>{if(info.reason!=='destroyed')fail(Error('WebGPU 设备已断开。'+info.message))})
  const module=device.createShaderModule({label:'Pelagos · premultiplied presentation',code:presentation+'\n'+moonlight})
  const output=device.createRenderPipelineAsync({
    label:'Pelagos · Nova HDR resolve',layout:'auto',
    vertex:{module,entryPoint:'fullscreen'},fragment:{module,entryPoint:'display',targets:[{format}]}
  })
  // Compile the selected Nova pass before binding a canvas. A browser with
  // an incomplete adapter can still open the compatibility view on failure.
  const programs=createModelPipelines(device,materialTextureKeys.length,shaderURL,false,shaderAssets)
  const forward=programs.rasterPass('model4',lights)
  const [pipeline,sun,modelPipeline,wind,makeField]=await Promise.all([output,sunlight(device,lights[0].direction),forward,windSystem(device),spatialPass(device,format)])
    .catch(error=>{device.destroy();throw error})
  if(failure){device.destroy();throw failure}
  const models=new WeakMap(),drafts=new WeakMap()
  const row=oarSystem(device)
  // Worker-prepared drawings own no Three.js resources on the main thread.
  // Their handles share this renderer and are explicitly retired on change.
  function draftHandle(data){
    const key={}
    drafts.set(key,data)
    return key
  }
  const linear=device.createSampler({minFilter:'linear',magFilter:'linear'})
  let trial,contact,currentRig,light,lanterns
  let fixtures
  function prepareFixtures(){
    return fixtures??=device.createRenderPipelineAsync({
      label:'Pelagos · lanterns on the rails',layout:'auto',vertex:{module,entryPoint:'lanternPost'},
      fragment:{module,entryPoint:'lanternGlass',targets:[{format:'rgba16float'}]},
      multisample:{count:4},depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less'}
    })
  }
  function prepareLanterns(){
    return lanterns??=programs.rasterPass('model4',[{type:'point',enabled:true}]).catch(fail)
  }
  async function upload(group){
    const prepared=drafts.get(group)
    const data=prepared||novaGeometry(group)
    if(data.vertices.byteLength>limit)throw Error('模型超过了当前 WebGPU 设备的单缓冲区上限')
    let model,clay=false,dead=false,shadow,activeLights=lights,moving=false,rig,ranges,oars
    const count=data.vertices.length/60
    let liveVersion=0,watch,lit=false,localPass=false
    const plain=clayRecords(data.materialRecords)
    // One 48-float Nova scene instance in front of the unchanged material
    // records. Wind edits only GPU positions and normals in ship-local space.
    const instances=new Float32Array(data.materialRecords.length+48)
    instances.set(data.materialRecords.subarray(32,44),32)
    instances.set([1,0,1,0],44)
    instances.set(data.materialRecords,48)
    const draws=[{firstVertex:0,vertexCount:count*3,firstInstance:0,instanceCount:1}]
    const geometry=prepared?null:group.getObjectByProperty('isMesh',true).geometry
    const release=()=>{
      if(dead)return
      dead=true
      geometry?.removeEventListener('dispose',release)
      models.delete(group)
      shadow?.dispose()
      if(currentRig===rig)currentRig=null
      rig?.dispose()
      oars?.dispose()
      if(model){stats.views--;model.dispose()}
    }
    // Closing the fleet can destroy the CPU mesh while Nova yields during
    // texture upload. Subscribe before yielding and retire that model on arrival.
    geometry?.addEventListener('dispose',release)
    try{
      model=await createModelView(device,null,null,shaderURL,data,{shaderAssets,deferVertexUpload:!!data.live})
      if(dead){model.dispose();return null}
      stats.views++
      model.setRasterSettings({}, {}, lights, null, clear)
    }catch(error){release();throw error}
    return {
      model,get count(){return data.live?.triangles??count},get parts(){return data.parts},get shadow(){return shadow},get rig(){return rig},get ranges(){return ranges},
      get oars(){return oars},
      async prepare(cam,w,h,white,hero,motion,prefix,work,stow=0){
        if(dead)return false
        if(data.live&&liveVersion!==data.live.version){
          liveVersion=data.live.version
          watch=null
          instances.set(data.materialRecords,48)
          if(rig){rig.dispose(true);rig=null}
          if(oars){oars.dispose(true);oars=null}
          moving=false
          if(data.live.final){shadow?.dispose();shadow=null}
        }
        data.stream?.flush(device,model.vertexBuffer)
        if(work)work.pose(device,model.vertexBuffer,work.t)
        const aboard=!!(motion?.night&&!work&&!prefix)
        if(aboard){
          watch??=nightRig(data,motion.plan)
          lightShip(motion,watch,instances,data.materialRecords)
        }else if(lit)instances.set(data.materialRecords,48)
        lit=aboard
        if(work?.cinematic&&!motion)prepareLanterns()
        const local=aboard||work?.light?.night>.001
        if(local||localPass){
          const selected=local?await prepareLanterns():modelPipeline
          if(failure)throw failure
          if(dead)return false
          if(aboard)motion.reflectionPass=selected
          localPass=local
        }
        const lighting=motion?.lights||work?.light?.lights||lights
        if(lighting!==activeLights){
          // A lamp can move every frame without changing the moon shadow.
          const sameSun=activeLights[0]===lighting[0]
          activeLights=lighting
          model.setRasterSettings({}, {}, lighting, null, clear)
          if(!sameSun){
            if(shadow&&(work?.light||motion?.gain<1))shadow.turn(lighting[0].direction)
            else{shadow?.dispose();shadow=null}
          }
        }
        const handling=stow>0
        if(rig&&(!motion&&!handling||rig.handling!==handling)){
          // On the way back, restore the blocks, spars and deck lines too.
          rig.dispose(!handling)
          rig=null
          if(!motion){shadow?.dispose();shadow=null}
        }
        if((motion||handling)&&!rig)rig=wind(data,model,handling)
        if(motion&&hero&&!oars){
          const bank=bankFor(data.stream?.bounds??group)
          if(bank)oars=row(model,data,bank)
        }else if(!motion&&oars){
          oars.dispose(true);oars=null
          shadow?.dispose();shadow=null
        }
        if(hero&&!shadow){
          const start=performance.now()
          shadow=sun.bake(data.stream?.bounds??data.vertices,model.vertexBuffer,lighting[0].direction)
          stats.shadowMs=Math.round((performance.now()-start)*10)/10
          stats.sunMaps=(stats.sunMaps||0)+1
        }
        if(prefix||motion||data.live||work){
          // The same vertex ranges must reach the camera, reflection and
          // sun map, including while the hull is rolling on the waves.
          const m=(motion?.world||new Matrix4()).elements
          instances.set(m);instances.set(m,16)
          instances.fill(0,28,31) // For a rigid body the normal matrix is the rotation.
          ranges=prefix?[]:work?.ranges||data.live?.ranges||null
          if(prefix)for(const part of data.parts){
            const length=prefix.get(part.name)
            if(length)ranges.push({firstVertex:part.firstVertex,vertexCount:Math.min(part.vertexCount,length),firstInstance:0,instanceCount:1})
          }
          model.setInstances(instances,ranges||draws)
          moving=!!motion
        }else if(moving||clay!==white||ranges){
          moving=false
          ranges=null
          clay=white
          model.setInstances(clay?plain:data.materialRecords,null)
        }
        await model.prepareAA(cam,w,h,'pbr',direct,environment,0,{enabled:true},{view:'final'},false,passes)
        return !dead
      },
      release
    }
  }
  function getModel(group){
    if(!models.has(group))models.set(group,upload(group))
    return models.get(group)
  }
  // Promote the existing live ModelView. The final geometry takes ownership
  // of its lifetime, including portraits, subsequent orbits and scene changes.
  function adopt(handle,group){
    const entry=getModel(handle)
    models.set(group,entry)
    const geometry=group.children[0].geometry
    const release=()=>{
      geometry.removeEventListener('dispose',release)
      models.delete(group)
      retire(handle)
    }
    geometry.addEventListener('dispose',release)
  }
  function surface(label){
    const fieldPass=label==='preview'?makeField():null
    const canvas=document.createElement('canvas')
    canvas.dataset.engine='nova';canvas.dataset.pass=label
    const ctx=canvas.getContext('webgpu')
    if(!ctx)throw Error('无法创建 WebGPU 画布')
    ctx.configure({device,format,alphaMode:'premultiplied'})
    // Base presentation plus the two long banks of a covered rowing deck.
    const nightOffset=64+56*4
    const tintOffset=nightOffset+4+9*4
    const phaseOffset=tintOffset+4
    const globals=device.createBuffer({size:(phaseOffset+16)*4,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    let post,postBind
    let ms,depth,color,dry,bind,active,mask,width,height,revision=0
    let picker,presented
    function hitPart(group,u,v,radius){
      if(!presented||presented.group!==group)return
      picker??=partPicker(device)
      return picker.read(presented,u,v,radius)
    }
    function free(){
      presented=null
      for(const tex of [ms,depth,color,dry])tex?.destroy()
      ms=depth=color=dry=bind=active=mask=null
      width=height=0
    }
    function size(w,h){
      if(w===width&&h===height)return
      free()
      width=canvas.width=w;height=canvas.height=h
      const make=(format,sampleCount,extra=0)=>device.createTexture({
        label:'Nova '+label+' '+format,size:[w,h],format,sampleCount,usage:GPUTextureUsage.RENDER_ATTACHMENT|extra
      })
      ms=make('rgba16float',4);depth=make('depth32float',4,GPUTextureUsage.TEXTURE_BINDING)
      color=make('rgba16float',1,GPUTextureUsage.TEXTURE_BINDING)
    }
    function bindTarget(source,opaque,water){
      if(bind&&source===active&&mask===opaque)return
      active=source;mask=opaque
      bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:color.createView()},{binding:1,resource:{buffer:globals}},
        {binding:2,resource:depth.createView()},{binding:3,resource:source.createView()},{binding:4,resource:sun.sampler},
        {binding:5,resource:(opaque||color).createView()},
        {binding:6,resource:(water?.reflection||color).createView()},{binding:7,resource:linear},
        {binding:8,resource:(water?.chart||color).createView()},{binding:9,resource:(water?.depth||depth).createView()},
        {binding:10,resource:(dry||color).createView()}
      ]})
    }
    async function draw(ticket,w,h,targets,floor,sea){
      if(ticket!==revision)return false
      if(failure)throw failure
      if(!w||!h||!targets.length)return false
      if(label==='preview'&&!sea&&trial){
        trial.release()
        contact?.dispose();contact=null
      }
      const motion=sea?(trial??=oceanTrial(device,stats)).sample(sea):null
      if(motion)departureLight(motion)
      const jobs=targets.map(t=>({...t,cam:toNova(t.camera)}))
      if(motion&&jobs[0].work){
        const {launch,pitch}=jobs[0].work
        motion.world.elements[13]+=launch
        if(pitch)motion.world.multiply(new Matrix4().makeRotationZ(pitch))
      }
      if(!sea&&jobs[0].work)jobs[0].work.light=yardLight(jobs[0].work,lights)
      for(const job of jobs){
        const m=await getModel(job.group)
        if(!m||revision!==ticket)return false
        job.ship=m
        if(!await m.prepare(job.cam,job.w,job.h,!!job.clay,label==='preview',motion,job.prefix,job.work,job.stow)||revision!==ticket)return false
      }
      size(w,h)
      // Resolve the same 4x ship samples once before the water covers the
      // keel. The extra target lives only while docking hands off to waves.
      if(motion?.gain<1&&!dry){
        dry=device.createTexture({label:'Pelagos · departing hull',size:[w,h],format:'rgba16float',
          usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING})
        bind=null
      }else if(dry&&!(motion?.gain<1)){
        dry.destroy();dry=bind=null
      }
      const shadow=floor&&jobs[0].ship.shadow
      if(label==='preview'&&jobs[0].focus?.length&&!light)light=await buildLight(device,format)
      const opaque=sea?await trial.prepare({ms,depth,color,camera:jobs[0].cam,model:jobs[0].ship.model,
        environment,originX:motion.originX}):null
      if(revision!==ticket)return false
      if(sea){
        contact??=hullWater(device,modelPipeline)
        contact.prepare(sea.plan,ms,jobs[0].ship.model)
        if(motion.lamps?.length&&!post){
          post=await prepareFixtures()
          postBind=device.createBindGroup({layout:post.getBindGroupLayout(0),entries:[{binding:1,resource:{buffer:globals}}]})
          if(revision!==ticket)return false
        }
      }
      bindTarget(shadow?.atlas||sun.empty,opaque,sea&&contact)
      const encoder=device.createCommandEncoder({label:'Nova '+label})
      if(label==='preview'){
        currentRig=jobs[0].ship.rig
        stats.sails=currentRig?.stats??null
        currentRig?.encode(encoder,motion,jobs[0].stow)
        const oars=jobs[0].ship.oars
        stats.oars=oars?.stats??null
        oars?.encode(encoder,motion)
        shadow?.encode(encoder,!!currentRig||!!oars,jobs[0].ship.ranges)
      }
      if(sea)contact.encode(encoder,motion.reflectionPass)
      const pass=encoder.beginRenderPass({
        label:'Nova · forward PBR 4× MSAA',
        colorAttachments:[{view:ms.createView(),resolveTarget:sea?dry?.createView():color.createView(),clearValue:clear,loadOp:'clear',storeOp:sea?'store':'discard'}],
        depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'},
      })
      let triangles=0
      for(const job of jobs){
        const {ship,x,y,w,h}=job
        pass.setViewport(x,y,w,h,0,1);pass.setScissorRect(x,y,w,h)
        ship.model.drawAA(pass,false,4,environment,-1)
        triangles+=job.work?job.work.model+job.work.works:
          job.prefix?[...job.prefix.values()].reduce((sum,n)=>sum+n,0)/3:ship.count
      }
      if(motion?.lamps?.length){
        pass.setPipeline(post)
        pass.setBindGroup(0,postBind)
        pass.draw(8*6*7,motion.lamps.length/4)
      }
      if(label==='preview'){
        stats.highlighted=jobs[0].focus?.length?light.draw(pass,jobs[0],motion?.world):0
        if(!stats.highlighted)light?.clear()
      }
      pass.end()
      if(sea)trial.encode(encoder)
      for(const job of jobs)job.ship.model.finishAA()
      const {c,right,up,forward}=cameraBasis(jobs[0].cam)
      const t=Math.tan(c.verticalFov*Math.PI/360)
      const strokes=sea&&jobs[0].ship.oars?.contact
      const uniforms=new Float32Array(globals.size/4)
      uniforms.set([
        ...c.position,c.nearPlane,...right.map(x=>x*t*w/h),c.farPlane,...up.map(x=>x*t),sea?1:0,...forward,dry?1-motion.gain:jobs[0].work?.floating||0,
        floor?.y||0,sea&&!dry?0:floor?.radius||0,motion?.exposure??jobs[0].work?.light?.exposure??.87,shadow?1:0
      ])
      const inverse=motion?.world.clone().invert()
      if(shadow)uniforms.set(motion?new Matrix4().fromArray(shadow.transform).multiply(inverse).elements:shadow.transform,20)
      if(sea){
        uniforms.set(inverse.elements,36)
        uniforms.set([sea.plan.length,sea.plan.beam,sea.time,motion.wind,...motion.lights[0].color,motion.height],52)
        uniforms[61]=sea.speed??0
        uniforms[62]=sea.wake??0
        uniforms[63]=sea.pace??0
        uniforms[tintOffset+1]=sea.plan.keelOffset??0
        writeWaterPhase(uniforms,phaseOffset,sea)
        if(motion.night){
          uniforms.set([1,...motion.lights[0].direction],nightOffset)
          if(motion.lamps)uniforms.set(motion.lamps,nightOffset+4)
          uniforms[tintOffset]=motion.ghostTint??0
        }
        if(strokes){
          uniforms[60]=strokes.length/8
          uniforms.set(strokes,64)
        }
      }else if(jobs[0].work){
        const {horizon,night,east,weight}=jobs[0].work.light
        uniforms.set([weight,horizon,night,east],52)
      }
      device.queue.writeBuffer(globals,0,uniforms)
      const display=encoder.beginRenderPass({colorAttachments:[{
        view:ctx.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',clearValue:clear
      }]})
      display.setPipeline(pipeline);display.setBindGroup(0,bind);display.draw(3)
      if(fieldPass){
        const job=jobs[0]
        if(job.field)fieldPass.draw(display,job,depth,motion?.world)
        else if(stats.spatial)fieldPass.dispose()
        stats.spatial=job.field?.summary||null
        stats.grains=light?.grains(display,depth)||0
      }
      display.end()
      device.queue.submit([encoder.finish()])
      if(label==='preview'){
        const {work,group,prefix,ship}=jobs[0]
        // Match the last image submitted to the canvas, including camera
        // offset, sea pose, waving sails and the depth after water rendering.
        presented=!work&&!prefix&&ship.parts?.length?{
          group,parts:ship.parts,vertices:ship.model.vertexBuffer,world:motion?.world,
          ranges:ship.ranges,count:ship.count,basis:uniforms,w,h,surface:depth
        }:null
        stats.departure=dry?motion.gain:null
        stats.lanterns=motion?.lamps?.length/4||0
        recordYard(stats,work)
      }
      jobs[0].presented?.(motion?.world)
      stats.frames++;stats[label]=(stats[label]||0)+1;stats.triangles=triangles
      return true
    }
    // Serialize preparation of shared uniforms and depth targets. A newer
    // request can supersede an unsubmitted frame, including during a resize.
    let pending=Promise.resolve()
    function frame(...args){
      const ticket=++revision
      const next=pending.then(()=>draw(ticket,...args))
      pending=next.catch(()=>{})
      return next
    }
    return {canvas,frame,pick:fieldPass?.pick,hitPart,reset(){revision++;free();fieldPass?.dispose();canvas.width=canvas.height=1},dispose(){revision++;free();picker?.dispose();globals.destroy();fieldPass?.dispose();ctx.unconfigure()}}
  }
  function retire(group){
    const entry=models.get(group)
    if(entry)entry.then(ship=>ship?.release(),()=>{})
  }
  return {surface,retire,draftHandle,adopt,stats,inspectSails:()=>currentRig?.inspect(),verifyWaves:()=>trial?.verify(),wait:()=>device.queue.onSubmittedWorkDone(),dispose(){light?.dispose();contact?.dispose();trial?.dispose();device.destroy()}}
}
