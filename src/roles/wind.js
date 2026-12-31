import {Vector3} from 'three'
import {linkPoint,rangeSize,sailPaths} from './sail-travel.js'
import shader from './wind.wgsl?raw'

const kinds=['square','triangle','gaff','batten','flag']
const stride=20
const pointSize=16
// Make an inverse index once per active rig. Each thread owns all Nova
// corners for a single source vertex. No atomics or per-frame CPU uploads.
function pack({vertices,cloth},handling){
  const panels=[],links=[],sources=new Map()
  // Batten tips and their sheet blocks move in a gust even at full hoist.
  // Other running gear need only be uploaded while furling the sails.
  const fans=new Set(cloth.flatMap(({ranges})=>ranges.filter(r=>r.kind==='batten').map(r=>r.id)))
  let count=0,clothCount=0
  for(const {first,index,count:n,ranges,gear,name} of cloth){
    const attached=handling?gear:gear.filter(r=>fans.has(r.parent))
    if(!ranges.length&&!attached.length)continue
    const part={first,index,ids:new Int32Array(n).fill(-1),corner:new Uint32Array(n)}
    for(let k=0;k<index.length;k++)part.corner[index[k]]=first+k
    for(const range of [...ranges,...attached]){
      const r={...range,part,name,count:rangeSize(range)}
      if(r.first<0||r.first+r.count>n)throw Error('帆片顶点范围无效')
      if(r.kind){
        r.base=clothCount
        panels.push(r);sources.set(r.id,r)
        clothCount+=r.count
      }else links.push(r)
      count+=r.count
    }
  }
  if(!clothCount)return
  const points=new Float32Array(count*pointSize)
  const degrees=new Uint32Array(count)
  const position=(r,j)=>new Vector3().fromArray(vertices,r.part.corner[r.first+j]*stride)
  function put(r,start,i,u,v,x,z,scale,phase,w,tag,s=0,t=0){
    const j=r.first+i,src=r.part.corner[j]*stride,idx=start+i
    r.part.ids[j]=idx
    points.set([vertices[src],vertices[src+1],vertices[src+2],u,
      vertices[src+4],vertices[src+5],vertices[src+6],v,x,z,scale,phase,w,tag,s,t],idx*pointSize)
  }
  for(const r of panels){
    const {nx,ny,kind,base}=r,w=nx+1
    const a=position(r,0),b=position(r,nx),c=position(r,w*ny)
    const across=b.clone().sub(a),down=c.clone().sub(a)
    const width=across.length()
    const height=across.clone().cross(down).length()/Math.max(.01,width)
    const phase=.19*a.x+.105*a.z+.135*a.y
    // Use the braced yard normal for transverse sails. Fore-and-aft
    // cloth fills towards the leeward side of the mast.
    const side=kind==='triangle'&&a.z+b.z<0?-1:1
    const axis=kind==='square'?new Vector3(across.z,0,-across.x).normalize():new Vector3(0,0,side)
    const scale=Math.min(1.78,Math.max(.08,.139*Math.min(width,height)))
    const tag=kinds.indexOf(kind)
    for(let j=0;j<=ny;j++){
      const root=position(r,j*w),tip=position(r,j*w+nx)
      for(let k=0;k<=nx;k++){
        const i=j*w+k,u=k/nx,v=j/ny
        if(kind==='flag'){
          put(r,base,i,u,v,root.y+(tip.y-root.y)*u,root.z,Math.abs(tip.x-root.x),phase,w,tag)
        }else{
          // Preserve the sculpted clearance around mast and stays even
          // for a nearly flat sheet with the fullness slider at minimum.
          const p=position(r,i)
          const free=kind==='square'
            ?p.sub(root.clone().lerp(tip,u)).dot(axis)+scale*(.035+.93*(2*u-1)**2)
            :p.z*side
          put(r,base,i,u,v,axis.x,axis.z,scale,phase,w,tag,Math.max(.01,free*.79),ny)
        }
      }
    }
  }
  let next=clothCount
  for(const r of links){
    const parent=sources.get(r.parent)
    for(let i=0;i<r.count;i++){
      const [w,at,x,y,weight,slide,rake]=linkPoint(r,i,parent)
      put(r,next,i,0,0,weight,slide,rake,0,w,at,x,y)
    }
    next+=r.count
  }
  const parts=[...new Set([...panels,...links].map(r=>r.part))]
  let corners=0
  for(const {index,ids} of parts)for(let k=0;k<index.length;k++){
    const j=ids[index[k]]
    if(j>=0){degrees[j]++;corners++}
  }
  const offsets=new Uint32Array(count+1+corners)
  offsets[0]=count+1
  for(let i=0;i<count;i++)offsets[i+1]=offsets[i]+degrees[i]
  for(const {first,index,ids} of parts)for(let k=0;k<index.length;k++){
    const j=ids[index[k]]
    if(j>=0)offsets[offsets[j+1]-degrees[j]--]=first+k
  }
  const ranges=panels.map(({base,kind,nx,ny})=>({base,kind,nx,ny}))
  const paths=handling?sailPaths(panels,clothCount,position):null
  return {points,offsets,clothCount,count,corners,ranges,paths}
}

export async function windSystem(device){
  const module=device.createShaderModule({label:'Pelagos · sail wind',code:shader})
  const [billow,stitch]=await Promise.all(['billow','stitch'].map(entryPoint=>
    device.createComputePipelineAsync({label:'Pelagos · '+entryPoint,layout:'auto',compute:{module,entryPoint}})))
  return (data,model,handling=false)=>{
    const packed=pack(data,handling)
    if(!packed)return null
    const {points,offsets,count,clothCount,corners,ranges,paths}=packed
    const own=[]
    const buffer=(label,size,usage,init)=>{
      const buf=device.createBuffer({label:'Pelagos · '+label,size,usage:usage|(init?GPUBufferUsage.COPY_DST:0)})
      if(init)device.queue.writeBuffer(buf,0,init)
      own.push(buf)
      return buf
    }
    const wind=buffer('weather',32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST)
    const fixed=buffer('pinned cloth',points.byteLength,GPUBufferUsage.STORAGE,points)
    const bent=buffer('wind offsets',clothCount*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC)
    const map=buffer('sail corners',offsets.byteLength,GPUBufferUsage.STORAGE,offsets)
    const path=buffer('sail travel',paths?.byteLength??32,GPUBufferUsage.STORAGE,paths)
    const bind=(pipeline,buffers,slots)=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:buffers.map((buffer,i)=>({binding:slots[i],resource:{buffer}}))})
    const a=bind(billow,[wind,fixed,bent,path],[0,1,2,5])
    const b=bind(stitch,[fixed,bent,map,model.vertexBuffer],[1,2,3,4])
    const payload=new Float32Array(8)
    return {
      handling,
      stats:{panels:ranges.length,clothCount,attachments:count-clothCount,corners,bytes:own.reduce((sum,b)=>sum+b.size,0)},
      encode(encoder,motion,stow=0){
        payload.set(motion?[motion.time,motion.wind,...motion.direction,motion.gain??1,stow]:[0,0,1,0,0,stow])
        device.queue.writeBuffer(wind,0,payload)
        const pass=encoder.beginComputePass({label:'Pelagos · sail pressure and stitched edges'})
        pass.setPipeline(billow);pass.setBindGroup(0,a);pass.dispatchWorkgroups(Math.ceil(clothCount/64))
        pass.setPipeline(stitch);pass.setBindGroup(0,b);pass.dispatchWorkgroups(Math.ceil(count/64))
        pass.end()
      },
      // Explicit diagnostic only. The real-time path never maps a GPU buffer.
      async inspect(){
        const result=device.createBuffer({size:bent.size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
        try{
          const encoder=device.createCommandEncoder()
          encoder.copyBufferToBuffer(bent,0,result,0,bent.size)
          device.queue.submit([encoder.finish()])
          await result.mapAsync(GPUMapMode.READ)
          return {ranges,offsets:new Float32Array(result.getMappedRange()).slice()}
        }finally{result.destroy()}
      },
      dispose(restore=false){
        if(restore)for(const {first,index} of data.cloth)
          model.uploadGeometryPose(first*stride,data.vertices.subarray(first*stride,(first+index.length)*stride))
        for(const b of own)b.destroy()
      }
    }
  }
}
