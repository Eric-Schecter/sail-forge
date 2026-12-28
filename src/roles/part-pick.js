import {Matrix4} from 'three'
import shader from './part-pick.wgsl?raw'

// No full-screen ID texture or continuous readback. The final live ship can
// occupy discontiguous slots, so the global face number must be translated
// through the *current* material batches rather than the export draw order.
const size=25,half=(size-1)/2,pitch=256
const identity=new Matrix4()
export function partPicker(device){
  const module=device.createShaderModule({label:'Pelagos · part selection',code:shader})
  const pipeline=device.createRenderPipeline({
    label:'Pelagos · cursor tile',layout:'auto',
    vertex:{module,entryPoint:'project'},
    fragment:{module,entryPoint:'identify',targets:[{format:'rg32uint'}]},
    depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less'}
  })
  const tile=device.createTexture({size:[size,size],format:'rg32uint',
    usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC})
  const depth=device.createTexture({size:[size,size],format:'depth32float',usage:GPUTextureUsage.RENDER_ATTACHMENT})
  const uniform=device.createBuffer({size:160,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  const constants=new Float32Array(40)
  async function read(frame,u,v,radius){
    const {surface,parts,world,vertices,basis,w,h,ranges,count}=frame
    const x=Math.floor(u*w),y=Math.floor(v*h)
    constants.set(basis.subarray(0,16))
    constants.set((world||identity).elements,16)
    constants.set([(x+.5)*2/w-1,1-(y+.5)*2/h,w/size,h/size,x-half,y-half],32)
    device.queue.writeBuffer(uniform,0,constants)
    const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:vertices}},
      {binding:2,resource:surface.createView()}
    ]})
    const result=device.createBuffer({label:'Pelagos · cursor hits',size:pitch*size,
      usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
    try{
      const encoder=device.createCommandEncoder()
      const pass=encoder.beginRenderPass({
        colorAttachments:[{view:tile.createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}],
        depthStencilAttachment:{view:depth.createView(),depthLoadOp:'clear',depthStoreOp:'discard',depthClearValue:1}
      })
      pass.setPipeline(pipeline);pass.setBindGroup(0,bind)
      if(ranges)for(const r of ranges)pass.draw(r.vertexCount,1,r.firstVertex)
      else pass.draw(count*3)
      pass.end()
      encoder.copyTextureToBuffer({texture:tile},{buffer:result,bytesPerRow:pitch},[size,size,1])
      device.queue.submit([encoder.finish()])
      await result.mapAsync(GPUMapMode.READ)
      const bytes=result.getMappedRange(),ids=new Uint32Array(bytes),xs=new Float32Array(bytes)
      let best=-1,distance=radius*radius
      for(let j=0;j<size;j++)for(let i=0;i<size;i++){
        const slot=j*(pitch/4)+2*i
        if(!ids[slot])continue
        const d=(i-half)**2+(j-half)**2
        if(d<=distance){best=slot;distance=d}
      }
      if(best<0)return
      const vertex=(ids[best]-1)*3
      const part=parts.find(p=>p.firstVertex<=vertex&&vertex<p.firstVertex+p.vertexCount)
      if(part)return {name:part.name,face:(vertex-part.firstVertex)/3,x:xs[best+1],parts,world}
    }finally{result.destroy()}
  }
  return {read,dispose(){tile.destroy();depth.destroy();uniform.destroy()}}
}
