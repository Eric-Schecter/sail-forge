import {Vector3} from 'three'
import {novaMaterials} from './nova-geometry.js'
import {surfaceBuilder} from './surface-program.js'

// An independent vertex stream. Its only inputs are equations, materials
// and metres per design unit. The finished Three group is never consulted.
export function surfaceStream(nova,{program,finishes},plan){
  const {length,beam}=plan,scale=length/32
  const slots=new Map(program.materials.map((k,i)=>[k,i+1]))
  const data=novaMaterials(program.materials.map(k=>finishes[k]))
  const dst=data.vertices=new Float32Array(program.total*60)
  data.parts.push({name:'surface',firstVertex:0,vertexCount:program.total*3})
  // A stable sun frustum even before the first triangle exists.
  const bounds=new Float32Array(8*20)
  for(let i=0;i<8;i++)bounds.set([((i&1) ? .94 : -.68)*length,((i&2) ? 1.7 : -.32)*length,
    ((i&4) ? .5 : -.5)*length],20*i)
  let low=dst.length,high=0,bytes=0
  data.stream={bounds,flush(device,buffer){
    if(high<=low)return
    device.queue.writeBuffer(buffer,low*4,dst,low,high-low)
    bytes+=4*(high-low)
    low=dst.length;high=0
  }}
  const handle=nova.draftHandle(data)
  const changed=new Set()
  const reset=()=>surfaceBuilder(program,finishes,undefined,r=>changed.add(r))
  let builder=reset(),water={length,beam,trim:0,skinCount:0}
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  let pos=new Float32Array(0),normal=new Float32Array(0)
  // Primitive vertex sets are disjoint. Only the growing primitive can
  // contribute new incident faces to normals from a previous strip.
  function pack({op,vertex,first,at,count,vertices}){
    const batch=builder.batches.get(op.batch)
    const {ix,p,uv,colors}=batch
    const mat=finishes[op.name],slot=slots.get(op.name)
    if(pos.length<vertices*3){
      pos=new Float32Array(vertices*3);normal=new Float32Array(vertices*3)
    }
    normal.fill(0,0,vertices*3)
    for(let i=0;i<vertices*3;i++)pos[i]=Math.fround(p[vertex*3+i])*scale
    const end=(first+count)*3
    for(let i=first*3;i<end;i+=3){
      const ia=3*(ix[i]-vertex),ib=3*(ix[i+1]-vertex),ic=3*(ix[i+2]-vertex)
      a.fromArray(pos,ia);b.fromArray(pos,ib);c.fromArray(pos,ic)
      c.sub(b).cross(a.sub(b))
      for(let k=0;k<3;k++){
        const off=(ix[i+k]-vertex)*3
        normal[off]+=c.x;normal[off+1]+=c.y;normal[off+2]+=c.z
      }
    }
    for(let i=0;i<vertices*3;i+=3)a.fromArray(normal,i).normalize().toArray(normal,i)
    let k=at*60
    low=Math.min(low,k)
    for(let i=first*3;i<end;i++,k+=20){
      const j=ix[i],v=(j-vertex)*3
      dst[k]=pos[v];dst[k+1]=pos[v+1];dst[k+2]=pos[v+2];dst[k+3]=slot
      a.fromArray(normal,v).normalize().toArray(dst,k+4)
      const u=mat.map?Math.fround(uv[j*2]):0,t=mat.map?Math.fround(uv[j*2+1]):0
      dst[k+8]=dst[k+12]=u
      dst[k+9]=dst[k+13]=mat.map?.flipY?1-t:t
      dst[k+11]=1.5
      for(let d=0;d<3;d++)dst[k+16+d]=mat.vertexColors?Math.round(colors[3*j+d]*255)/255:1
      dst[k+19]=1
    }
    high=Math.max(high,k)
    if(op.skin){
      const coord=(i,d)=>Math.fround(Math.fround(p[3*i+d])*scale)
      const position={getX:i=>coord(i,0),getY:i=>coord(i,1),getZ:i=>coord(i,2)}
      water={length,beam,trim:0,skinCount:ix.length,skin:{index:{array:ix},attributes:{position}}}
    }
  }
  function advance(to){
    if(to<builder.cursor){
      dst.fill(0,0,builder.faces*60)
      low=dst.length;high=0
      builder=reset();water={length,beam,trim:0,skinCount:0}
    }
    builder.advance(to)
    for(const r of changed)pack(r)
    changed.clear()
    return builder
  }
  return {advance,handle,get water(){return water},get bytes(){return bytes},get data(){return data}}
}
