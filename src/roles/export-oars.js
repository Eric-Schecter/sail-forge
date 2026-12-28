import {BufferAttribute,BufferGeometry,Group,Matrix4,Quaternion,QuaternionKeyframeTrack} from 'three'
import {bankFor,basis,stroke,strokePhase} from './oar-drive.js'

// The workshop appends the same indexed primitives per pin to each
// material batch. Slice only the export copy, keeping the original normals,
// vertex colours, UVs and materials, and move the origin to the oarlock.
function piece(batch,i,count,pin){
  const source=batch.geometry
  const vertices=source.attributes.position.count/count,indices=source.index.count/count
  if(!Number.isInteger(vertices)||!Number.isInteger(indices/3))throw Error('船桨和支点数量不匹配')
  const first=i*vertices,geometry=new BufferGeometry()
  for(const [name,attr] of Object.entries(source.attributes)){
    const {array,itemSize,normalized}=attr
    const data=array.slice(first*itemSize,(first+vertices)*itemSize)
    geometry.setAttribute(name,new BufferAttribute(data,itemSize,normalized))
  }
  const position=geometry.attributes.position
  for(let k=0;k<vertices;k++){
    position.setXYZ(k,position.getX(k)-pin.x,position.getY(k)-pin.y,position.getZ(k)-pin.z)
  }
  const index=source.index.array.slice(i*indices,(i+1)*indices)
  for(let k=0;k<index.length;k++){
    if(index[k]<first||index[k]>=first+vertices)throw Error('船桨网格跨越多个支点')
    index[k]-=first
  }
  geometry.setIndex(new BufferAttribute(index,1))
  const mesh=batch.clone(false)
  mesh.geometry=geometry
  mesh.name=batch.name+' '+(i+1)
  return mesh
}

export function animateOars(source,copy){
  const bank=bankFor(source)
  if(!bank?.length)return []
  const batches=copy.children.filter(mesh=>mesh.isMesh&&mesh.name.startsWith('Sweeps / '))
  if(!batches.length||source===copy)throw Error('导出副本缺少独立的船桨批次')
  const steps=96,period=2*Math.PI/strokePhase(1)
  const times=Float32Array.from({length:steps+1},(_,i)=>period*i/steps)
  const rest=new Float32Array(bank.length*16)
  const oars=bank.map((o,i)=>{
    const pivot=new Group()
    pivot.name='Oar '+(i+1)
    pivot.position.copy(o.pin)
    for(const batch of batches)pivot.add(piece(batch,i,bank.length,o.pin))
    basis(rest,i,o)
    const inverse=new Matrix4().fromArray(rest,16*i).setPosition(0,0,0).transpose()
    return {pivot,inverse,values:new Float32Array(times.length*4)}
  })
  // Bake one stroke at the mean waterline in ship space. A mirrored bank
  // changes handedness in both bases, so pose * rest^T is a pure rotation.
  const sample=stroke(bank),world=new Matrix4(),level=bank.map(()=>({height:0}))
  const surface=()=>level,frame=new Matrix4(),q=new Quaternion()
  for(let k=0;k<steps;k++){
    const pose=sample({time:times[k],world,surface})
    for(const [i,{inverse,values}] of oars.entries()){
      frame.fromArray(pose,16*i).multiply(inverse)
      q.setFromRotationMatrix(frame).normalize().toArray(values,4*k)
    }
  }
  copy.remove(...batches)
  return oars.map(({pivot,values})=>{
    copy.add(pivot)
    values.set(values.subarray(0,4),4*steps)
    return new QuaternionKeyframeTrack(pivot.uuid+'.quaternion',times,values)
  })
}
