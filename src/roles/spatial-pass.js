import shader from './spatial.wgsl?raw'

// One small draw on the main WebGPU canvas, after Nova's HDR resolve.
// No transparent material in the ship or readback on the frame path.
export async function spatialPass(device,format){
  const module=device.createShaderModule({code:shader,label:'Pelagos · spatial signals'})
  const over={operation:'add',srcFactor:'one',dstFactor:'one-minus-src-alpha'}
  const [pipeline,picker]=await Promise.all([device.createRenderPipelineAsync({
    label:'Pelagos · ship-local neural field',layout:'auto',vertex:{module,entryPoint:'vs'},
    fragment:{module,entryPoint:'fs',targets:[{format,blend:{color:over,alpha:over}}]}
  }),device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'pick'}})])
  return ()=>{
    let uniform,storage,bind,depthRef,last
    const buf=(size,usage)=>device.createBuffer({size,usage:usage|GPUBufferUsage.COPY_DST})
    const constants=new Float32Array(24)
    function dispose(){
      uniform?.destroy();storage?.destroy()
      uniform=storage=bind=depthRef=last=null
    }
    function draw(pass,job,depth,world){
      const {field,clip,cam,scale}=job
      const bytes=field.buffer.byteLength
      if(!bytes)return
      uniform??=buf(96,GPUBufferUsage.UNIFORM)
      if(!storage||storage.size<bytes){
        storage?.destroy()
        storage=buf(Math.max(65536,Math.ceil(bytes/4096)*4096),GPUBufferUsage.STORAGE)
        bind=last=null
      }
      if(!bind||depthRef!==depth){
        depthRef=depth
        bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
          {binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:storage}},
          {binding:2,resource:depth.createView()}
        ]})
      }
      if(field!==last){
        device.queue.writeBuffer(storage,0,field.buffer)
        last=field
      }
      const view=world?clip.clone().multiply(world):clip
      constants.set(view.elements)
      constants.set([job.w,job.h,scale,field.summary.path?(field.summary.pictorial?2:1):0,
        cam.nearPlane,cam.farPlane,field.length,world?1:0],16)
      device.queue.writeBuffer(uniform,0,constants)
      pass.setPipeline(pipeline)
      pass.setBindGroup(0,bind)
      pass.draw(6,field.buffer.length/12)
    }
    // Test just the candidate points near the pointer on demand. Do not
    // copy frame textures or wait for the result on the frame path.
    async function pick(field,candidates,batch=false){
      if(!field)return candidates[0]
      if(!depthRef||last!==field||!candidates.length)return
      const bytes=candidates.length*16
      const probes=buf(bytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC)
      const result=buf(bytes,GPUBufferUsage.MAP_READ)
      try{
        const data=new Float32Array(candidates.flatMap(c=>[c.p.x,c.p.y,c.p.z,.001]))
        device.queue.writeBuffer(probes,0,data)
        const group=device.createBindGroup({layout:picker.getBindGroupLayout(0),entries:[
          {binding:0,resource:{buffer:uniform}},{binding:2,resource:depthRef.createView()},{binding:4,resource:{buffer:probes}}
        ]})
        const encoder=device.createCommandEncoder({label:'Pelagos · visible node'})
        const pass=encoder.beginComputePass()
        pass.setPipeline(picker);pass.setBindGroup(0,group);pass.dispatchWorkgroups(candidates.length)
        pass.end()
        encoder.copyBufferToBuffer(probes,0,result,0,bytes)
        device.queue.submit([encoder.finish()])
        await result.mapAsync(GPUMapMode.READ)
        const visible=new Float32Array(result.getMappedRange())
        if(last===field){
          const lit=(_,i)=>visible[4*i+3]===1
          return batch?candidates.filter(lit):candidates.find(lit)
        }
      }finally{
        probes.destroy();result.destroy()
      }
    }
    return {draw,dispose,pick}
  }
}
