// Convert live shipyard meshes, including GLB scenes loaded for inspection, to
// the same 20-float triangle stream used by Nova's SceneGeometry and GLTFLoader.
import {Matrix3,Vector3,ClampToEdgeWrapping,MirroredRepeatWrapping} from 'three'
import {emptyModelData} from 'nova-core/ModelData.js'
import {modelVertexFloats} from 'nova-core/ModelVertex.js'
import {packMaterials,validateMaterial} from 'nova-core/MaterialData.js'
import {sailGear} from './sail-workshop.js'

const wrap=v=>v===ClampToEdgeWrapping?1:v===MirroredRepeatWrapping?2:0
function material(m){
  return validateMaterial({
    name:m.name,baseColor:[...m.color.toArray(),1],doubleSided:true,normalScale:m.normalMap?(m.normalScale?.x??1):0,
    metallic:m.metalness??0,roughness:m.roughness??.8,
    specularFactor:m.metalness>.2 ? .95 : m.map?.image?.height===768 ? .13 : .43,
    emissive:m.emissive?.toArray()||[0,0,0],
    baseColorWrap:wrap(m.map?.wrapS)|(wrap(m.map?.wrapT)<<2)
  })
}

function tile(ctx,img,left,top,w,h,pad){
  ctx.drawImage(img,left,top,w,h)
  // Duplicate the last texel at each edge so coarse levels don't add white seams.
  for(const edge of [0,1]){
    ctx.drawImage(img,edge*(img.width-1),0,1,img.height,left+(edge?w:-pad),top,pad,h)
    ctx.drawImage(img,0,edge*(img.height-1),img.width,1,left,top+(edge?h:-pad),w,pad)
    for(const other of [0,1])
      ctx.drawImage(img,edge*(img.width-1),other*(img.height-1),1,1,left+(edge?w:-pad),top+(other?h:-pad),pad,pad)
  }
}

// The original ship has 18+ materials but only four unique color textures. Keep the
// metallic/normal/occlusion/emissive default maps tiny instead of allocating a
// full 1024px square for every slot of all five maps. Each UV rect occupies
// floats 44..47 of the SDK material record. Color borders protect the mip chain.
function paintAtlas(data,materials){
  const images=[...new Set(materials.flatMap(m=>m.map?.image?[m.map.image]:[]))]
  if(!images.length)return
  // The live design view only needs linework at 224px. Limit transfers when
  // replacing a sketch without changing the full-size atlas of a built ship.
  const small=images.every(img=>img.width<=224&&img.height<=224)
  const cols=2,step=small?256:1024,pad=12,width=cols*step,height=Math.max(2,Math.ceil(images.length/cols))*step
  const canvas=typeof document==='undefined'?new OffscreenCanvas(width,height):document.createElement('canvas')
  canvas.width=width;canvas.height=height
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  ctx.fillStyle='white';ctx.fillRect(0,0,width,height)
  const rects=new Map()
  for(const [i,img] of images.entries()){
    const left=i%cols*step+pad,top=Math.floor(i/cols)*step+pad
    const w=Math.min(step-2*pad,img.width),h=Math.min(step-2*pad,img.height)
    tile(ctx,img,left,top,w,h,pad)
    rects.set(img,[(w-1)/width,(h-1)/height,(left+.5)/width,(top+.5)/height])
  }
  // Constant-color materials sample a neutral texel in the padded oak tile.
  const white=[0,0,.5/width,.5/height]
  ctx.fillStyle='white';ctx.fillRect(0,0,4,4)
  materials.forEach((mat,i)=>data.materialRecords.set(rects.get(mat.map?.image)||white,i*48+44))
  data.images[0]={width,height,pixels:new Uint8Array(ctx.getImageData(0,0,width,height).data.buffer)}
  canvas.width=canvas.height=1
}

// All three surface maps share one UV rectangle in Nova. Our glTF uses
// the same packed image for metalness (B) and roughness (G). Match image
// identities, since GLTFLoader can create multiple samplers for one image.
function finishAtlas(data,materials){
  const pad=12,tiles=[]
  const slots=materials.map(m=>{
    const maps=[m.map?.image,m.normalMap?.image,m.roughnessMap?.image]
    const image=maps.find(Boolean)
    if(!image)return null
    const found=tiles.find(t=>t.maps.every((map,i)=>map===maps[i]))
    if(found)return found
    const t={maps,w:2*Math.ceil(image.width/2),h:2*Math.ceil(image.height/2)}
    tiles.push(t)
    return t
  })
  if(!tiles.length)return
  // Pack the wide hull at native resolution. Use half-resolution linear
  // data layers and even offsets so their texels align with the color map.
  const shelves=[]
  let height=0,width=0
  for(const t of tiles.sort((a,b)=>b.h-a.h||b.w-a.w)){
    let row=shelves.find(r=>r.x+t.w+2*pad<=2400)
    if(!row){
      row={x:0,y:height}
      shelves.push(row)
      height+=t.h+2*pad
    }
    t.x=row.x+pad;t.y=row.y+pad
    row.x+=t.w+2*pad
    width=Math.max(width,row.x)
  }
  slots.forEach((t,i)=>data.materialRecords.set(t?
    [(t.w-2)/width,(t.h-2)/height,(t.x+1)/width,(t.y+1)/height]:
    [0,0,1/width,1/height],i*48+44))
  for(const [i,neutral] of ['white','#8080ff','white'].entries()){
    const s=i?2:1,w=width/s,h=height/s
    const canvas=typeof document==='undefined'?new OffscreenCanvas(w,h):document.createElement('canvas')
    canvas.width=w;canvas.height=h
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.fillStyle=neutral;ctx.fillRect(0,0,w,h)
    for(const t of tiles)if(t.maps[i])tile(ctx,t.maps[i],t.x/s,t.y/s,t.w/s,t.h/s,pad/s)
    ctx.fillRect(0,0,pad/s,pad/s)
    data.images[i]={width:w,height:h,pixels:new Uint8Array(ctx.getImageData(0,0,w,h).data.buffer)}
    canvas.width=canvas.height=1
  }
}

export function novaMaterials(materials){
  const data=emptyModelData()
  data.materials=materials.map(material)
  packMaterials(data)
  // Keep the unpopulated slots at their SDK defaults.
  data.images=data.images.map(image=>({width:1,height:1,pixels:image.pixels.slice(0,4)}))
  if(materials.some(m=>m.normalMap||m.roughnessMap))finishAtlas(data,materials)
  else paintAtlas(data,materials)
  data.cloth=[]
  data.parts=[]
  return data
}

// Change numeric uniforms without rasterising the identical texture atlas.
export function recolor(data,materials){
  const next=emptyModelData()
  next.materials=materials.map(material)
  packMaterials(next)
  for(let i=0;i<next.materialRecords.length;i+=48)
    data.materialRecords.set(next.materialRecords.subarray(i,i+44),i)
  data.materials=next.materials
}

export function registerCloth(data,mesh,first){
  const g=mesh.geometry,ranges=mesh.userData.sailRanges||[],gear=sailGear(mesh)||[]
  if(g.index&&(ranges.length||gear.length))
    data.cloth.push({first,index:g.index.array,count:g.attributes.position.count,ranges,gear,name:mesh.name})
}

export function novaGeometry(root){
  if(modelVertexFloats!==20)throw Error('Nova vertex format changed')
  root.updateMatrixWorld(true)
  const parts=[],materials=[],slots=new Map()
  let count=0
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh)return
    const {geometry:g,material:m}=mesh
    if(!slots.has(m)){slots.set(m,materials.length);materials.push(m)}
    count+=g.index?.count??g.attributes.position.count
    parts.push(mesh)
  })
  if(!count||count%3)throw Error('船体三角面数据无效')
  const data=novaMaterials(materials)
  const dst=data.vertices=new Float32Array(count*modelVertexFloats)
  let off=0
  for(const mesh of parts){
    const {geometry:g,material:m}=mesh
    const len=g.index?.count??g.attributes.position.count
    data.parts.push({name:mesh.name,firstVertex:off/modelVertexFloats,vertexCount:len})
    registerCloth(data,mesh,off/modelVertexFloats)
    off=writeNovaMesh(dst,off,mesh,slots.get(m)+1)
  }
  return data
}

// Both the durable view and the live arena use this exact vertex format.
// A material batch in live mode is always in ship-local coordinates.
export function writeNovaMesh(dst,off,mesh,slot,local=false){
  const {geometry:g,material:m,matrixWorld:world}=mesh
  const {position:p,normal:n,uv,color}=g.attributes
  const len=g.index?.count??p.count,index=g.index?.array,flip=!!m.map?.flipY
  const v=new Vector3(),normalMatrix=new Matrix3()
  if(!local)normalMatrix.getNormalMatrix(world)
  for(let i=0;i<len;i++,off+=modelVertexFloats){
    const j=index?index[i]:i
    v.fromBufferAttribute(p,j)
    if(!local)v.applyMatrix4(world)
    dst[off]=v.x;dst[off+1]=v.y;dst[off+2]=v.z;dst[off+3]=slot
    v.fromBufferAttribute(n,j)
    if(local)v.normalize()
    else v.applyNormalMatrix(normalMatrix)
    dst[off+4]=v.x;dst[off+5]=v.y;dst[off+6]=v.z
    if(uv){
      dst[off+8]=dst[off+12]=uv.getX(j)
      dst[off+9]=dst[off+13]=flip?1-uv.getY(j):uv.getY(j)
    }
    dst[off+11]=1.5
    dst[off+16]=color?color.getX(j):1
    dst[off+17]=color?color.getY(j):1
    dst[off+18]=color?color.getZ(j):1
    dst[off+19]=1
  }
  return off
}
