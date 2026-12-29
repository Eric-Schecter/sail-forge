import {basis,stroke} from './oar-drive.js'
import shader from './oars.wgsl?raw'

const stride=20
// Each sweep emits the same operations into each material, in pin order.
// Preserve actual draw offsets: adopted live buffers need not be contiguous.
function localCorners(bank,parts,vertices){
  const count=parts.reduce((sum,p)=>sum+p.vertexCount,0)
  const rest=new Float32Array(count*8),ids=new Uint32Array(rest.buffer)
  const pose=new Float32Array(bank.length*16)
  for(const [i,o] of bank.entries())basis(pose,i,o)
  let k=0
  for(const {firstVertex,vertexCount} of parts){
    const per=vertexCount/bank.length
    if(!Number.isInteger(per)||per%3)throw Error('船桨和支点数量不匹配')
    for(let j=0;j<vertexCount;j++,k+=8){
      const id=Math.floor(j/per),start=id*16,v=(firstVertex+j)*stride
      const x=vertices[v]-pose[start+12],y=vertices[v+1]-pose[start+13],z=vertices[v+2]-pose[start+14]
      for(let d=0;d<3;d++){
        const a=start+4*d
        rest[k+d]=pose[a]*x+pose[a+1]*y+pose[a+2]*z
        rest[k+4+d]=pose[a]*vertices[v+4]+pose[a+1]*vertices[v+5]+pose[a+2]*vertices[v+6]
      }
      ids[k+3]=firstVertex+j
      ids[k+7]=id
    }
  }
  return rest
}

export function oarSystem(device){
  let pipeline
  return (model,data,bank)=>{
    pipeline??=device.createComputePipeline({label:'Pelagos · rowing',layout:'auto',
      compute:{module:device.createShaderModule({code:shader}),entryPoint:'row'}})
    const parts=data.parts.filter(p=>p.name.startsWith('Sweeps / '))
    const rest=localCorners(bank,parts,data.vertices)
    const compute=stroke(bank)
    const contact=new Float32Array(bank.length*4)
    const allocate=(label,size)=>device.createBuffer({label,size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
    const corners=allocate('Pelagos · local oar corners',rest.byteLength)
    const frames=allocate('Pelagos · oar poses',bank.length*64)
    device.queue.writeBuffer(corners,0,rest)
    const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[corners,frames,model.vertexBuffer].map((buffer,binding)=>({binding,resource:{buffer}}))})
    return {
      contact,
      stats:{pairs:bank.length/2,corners:rest.length/8,bytes:corners.size+frames.size},
      encode(encoder,motion){
        device.queue.writeBuffer(frames,0,compute(motion,contact))
        const pass=encoder.beginComputePass({label:'Pelagos · stroke and recovery'})
        pass.setPipeline(pipeline);pass.setBindGroup(0,bind)
        pass.dispatchWorkgroups(Math.ceil(rest.length/(8*64)))
        pass.end()
      },
      dispose(restore=false){
        if(restore)for(const {firstVertex:first,vertexCount:count} of parts)
          model.uploadGeometryPose(first*stride,data.vertices.subarray(first*stride,(first+count)*stride))
        corners.destroy();frames.destroy()
      }
    }
  }
}
