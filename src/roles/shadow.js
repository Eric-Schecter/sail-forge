// Cache the dock map. At sea also capture the current sail pose.
// All positions come from the exact Nova vertex stream, without an extra model.
import {Matrix4,Vector3} from 'three'
import {modelVertexFloats} from 'nova-core/ModelVertex.js'

// Keep one compact copy of positions per active hull, independent of lighting.
// This rest-position copy is used only for fitting the light frustum.
function positions(vertices){
  if(vertices.isGroup){
    // Dynamic batches need not be contiguous in storage. Fit the finished
    // ship directly from its indexed local positions, ignoring free spans.
    const parts=vertices.children.map(m=>m.geometry.attributes.position.array)
    const xyz=new Float32Array(parts.reduce((n,p)=>n+p.length,0))
    let i=0
    for(const p of parts){xyz.set(p,i);i+=p.length}
    return xyz
  }
  const xyz=new Float32Array(vertices.length/modelVertexFloats*3)
  for(let j=0,i=0;i<vertices.length;i+=modelVertexFloats,j+=3){
    xyz[j]=vertices[i];xyz[j+1]=vertices[i+1];xyz[j+2]=vertices[i+2]
  }
  return xyz
}

function project(xyz,direction){
  const depth=new Vector3(...direction).normalize().negate()
  const right=new Vector3().crossVectors(depth,new Vector3(0,1,0)).normalize()
  const up=new Vector3().crossVectors(right,depth)
  let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity
  for(let i=0;i<xyz.length;i+=3){
    const x=xyz[i],y=xyz[i+1],z=xyz[i+2]
    const r=x*right.x+y*right.y+z*right.z
    const u=x*up.x+y*up.y+z*up.z
    const d=x*depth.x+y*depth.y+z*depth.z
    x0=Math.min(x0,r);x1=Math.max(x1,r)
    y0=Math.min(y0,u);y1=Math.max(y1,u)
    z0=Math.min(z0,d);z1=Math.max(z1,d)
  }
  const a=new Vector3(x0,y0,z0),b=new Vector3(x1,y1,z1)
  const span=b.clone().sub(a).multiplyScalar(1.04)
  const center=b.add(a).multiplyScalar(.5)
  right.multiplyScalar(2/span.x);up.multiplyScalar(2/span.y);depth.multiplyScalar(1/span.z)
  const matrix=new Matrix4().set(
    right.x,right.y,right.z,-center.x*2/span.x,
    up.x,up.y,up.z,-center.y*2/span.y,
    depth.x,depth.y,depth.z,.5-center.z/span.z,
    0,0,0,1
  )
  return new Float32Array(matrix.elements)
}

export async function sunlight(device,direction){
  const format='depth32float'
  const shadow=await device.createRenderPipelineAsync({
    label:'Pelagos · sun depth',layout:'auto',
    vertex:{
      module:device.createShaderModule({code:`
        @group(0) @binding(0) var<uniform> lightSpace: mat4x4f;
        @group(0) @binding(1) var<storage,read> stream:array<vec4f>;
        @vertex fn vertex(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f{
          return lightSpace*vec4f(stream[5u*i].xyz,1.);
        }`}),
      entryPoint:'vertex'
    },
    primitive:{topology:'triangle-list',cullMode:'none'},
    depthStencil:{format,depthWriteEnabled:true,depthCompare:'less',depthBias:2,depthBiasSlopeScale:1.65}
  })
  const sampler=device.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear'})
  const texture=n=>device.createTexture({
    label:'Pelagos · sun map',format,size:[n,n],
    usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING
  })
  const empty=texture(1)
  const hulls=new WeakMap()
  const write=(data,usage)=>{
    const b=device.createBuffer({size:data.byteLength,usage:usage|GPUBufferUsage.COPY_DST})
    device.queue.writeBuffer(b,0,data)
    return b
  }
  return {
    empty,sampler,
    bake(vertices,storage,light=direction){
      let hull=hulls.get(vertices)
      if(!hull){
        hull={xyz:positions(vertices),projections:new Map()}
        hulls.set(vertices,hull)
      }
      // Cache light matrices across scenes while sharing one 2048² map.
      const {xyz,projections}=hull,key=light.join(',')
      if(!projections.has(key))projections.set(key,project(xyz,light))
      const transform=projections.get(key).slice()
      const uniform=write(transform,GPUBufferUsage.UNIFORM)
      const atlas=texture(2048)
      const group=device.createBindGroup({layout:shadow.getBindGroupLayout(0),entries:[
        {binding:0,resource:{buffer:uniform}},{binding:1,resource:{buffer:storage}}
      ]})
      let ready=false
      return {atlas,transform,
        turn(direction){
          // Construction and the short transition to sea change the sun
          // every frame. Keep those poses out of the fixed-light cache.
          transform.set(project(xyz,direction))
          device.queue.writeBuffer(uniform,0,transform)
          ready=false
        },
        encode(encoder,animated,ranges){
          if(ready&&!animated&&!ranges)return
          const pass=encoder.beginRenderPass({label:'Pelagos · light-space depth',colorAttachments:[],depthStencilAttachment:{
            view:atlas.createView(),depthLoadOp:'clear',depthClearValue:1,depthStoreOp:'store'
          }})
          pass.setPipeline(shadow);pass.setBindGroup(0,group)
          if(ranges)for(const r of ranges)pass.draw(r.vertexCount,1,r.firstVertex)
          else pass.draw(xyz.length/3)
          pass.end()
          ready=!ranges
        },
        dispose(){atlas.destroy();uniform.destroy()}
      }
    }
  }
}
