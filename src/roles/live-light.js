import shader from './live-scan.wgsl?raw'
import {maxGrains} from './live-scan.js'

// Neither pass writes depth, changes material records or edits the GLB.
// Only the existing 4x surface receives the sweep. Draw translucent grains
// after resolve so the sky and the water can occlude them correctly.
export async function buildLight(device,format){
  const module=device.createShaderModule({code:shader,label:'Pelagos · surface scan'})
  const over={srcFactor:'one',dstFactor:'one-minus-src-alpha',operation:'add'}
  const [pipeline,particles]=await Promise.all([
    device.createRenderPipelineAsync({
      label:'Pelagos · new surfaces',layout:'auto',
      vertex:{module,entryPoint:'vs'},
      fragment:{module,entryPoint:'fs',targets:[{
        format:'rgba16float',blend:{color:over,alpha:over},writeMask:7
      }]},
      multisample:{count:4},
      depthStencil:{format:'depth32float',depthWriteEnabled:false,depthCompare:'less-equal',depthBias:-2}
    }),
    device.createRenderPipelineAsync({
      label:'Pelagos · settling grains',layout:'auto',
      vertex:{module,entryPoint:'grains'},
      fragment:{module,entryPoint:'dust',targets:[{format,blend:{color:over,alpha:over}}]}
    })
  ])
  const constants=new Float32Array(36)
  const upload=(size,usage)=>device.createBuffer({size,usage:usage|GPUBufferUsage.COPY_DST})
  const uniform=upload(constants.byteLength,GPUBufferUsage.UNIFORM)
  const samples=upload(maxGrains*16,GPUBufferUsage.STORAGE)
  let bound,bind,last,grainBind,depthRef,count=0
  function draw(pass,job,world){
    const buffer=job.ship.model.vertexBuffer
    if(buffer!==bound){
      bound=buffer
      grainBind=null
      bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer}}
      ]})
    }
    const eye=job.camera.position.clone(),clip=job.clip.clone()
    if(world){
      eye.applyMatrix4(world.clone().invert())
      clip.multiply(world)
    }
    const faces=job.focus.reduce((n,span)=>n+span.vertexCount,0)/3
    const {scan,cam}=job
    constants.set(clip.elements)
    constants.set([eye.x,eye.y,eye.z,Math.min(1,Math.sqrt(16000/faces))],16)
    constants.set([job.w,job.h,job.scale,job.partHint?1:0,cam.nearPlane,cam.farPlane,0,0],28)
    count=0
    if(scan?.active){
      const now=performance.now()
      scan.start??=now
      const t=Math.min(1,(now-scan.start)/scan.duration)
      // One brief pass, preempted as soon as a different edit arrives.
      // This phase never enters the inference, builder or history clock.
      const front=scan.lo+scan.span*(.16+t*1.06)
      constants.set([...scan.axis,front,scan.span,scan.length,Math.min(1,(1-t)*5),+scan.cloth],20)
      if(last!==scan){
        device.queue.writeBuffer(samples,0,scan.samples)
        last=scan
      }
      scan.active=t<1
      if(scan.active){
        scan.metrics.frames++
        count=scan.samples.length/4
      }
    }else constants.set([0,0,0,0,1,1,0,0],20)
    device.queue.writeBuffer(uniform,0,constants)
    pass.setPipeline(pipeline)
    pass.setBindGroup(0,bind)
    for(const {vertexCount,firstVertex,cloth} of job.focus)pass.draw(vertexCount,1,firstVertex,+cloth)
    return faces
  }
  function grains(pass,depth){
    if(!count)return 0
    if(!grainBind||depthRef!==depth){
      depthRef=depth
      grainBind=device.createBindGroup({layout:particles.getBindGroupLayout(0),entries:[
        {binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:bound}},
        {binding:2,resource:{buffer:samples}},{binding:3,resource:depth.createView()}
      ]})
    }
    pass.setPipeline(particles)
    pass.setBindGroup(0,grainBind)
    pass.draw(6,count)
    return count
  }
  function clear(){
    bound=bind=last=grainBind=depthRef=null
    count=0
  }
  return {draw,grains,clear,dispose(){clear();uniform.destroy();samples.destroy()}}
}
