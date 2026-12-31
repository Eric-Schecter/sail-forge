// Render the generated cloth itself through the original camera. All other
// visible triangles write 0 with depth, including ropes, battens and jibs.
// An unmultisampled, linear RGBA8 target keeps integer IDs at silhouette edges.
export function createMaskPass(T,render,scene,camera){
  const target=new T.WebGLRenderTarget(224,224,{samples:0,depthBuffer:true})
  const pixels=new Uint8Array(224*224*4)
  const options={side:T.DoubleSide,blending:T.NoBlending,toneMapped:false}
  const occluder=new T.MeshBasicMaterial({...options,color:0})
  const cloth=new T.MeshBasicMaterial({...options,vertexColors:true})
  const kinds={lateen:'triangle',lug:'batten',gaff:'gaff'}
  function prepare({plan,group}){
    // Grid registration order is construction order, aft to fore, and
    // bottom to top within one square rig. A cut sheet keeps the same
    // vertices and omits triangles, so its original index buffer is vital.
    const expected=plan.rig.masts.flatMap(({sail},i)=>{
      const square=sail.startsWith('square')
      const n=square?Number(sail.at(-1)):sail==='bare'?0:1
      return Array.from({length:n},()=>({slot:i+1,kind:square?'square':kinds[sail]}))
    })
    const colors=new Map(),panels=[]
    for(const mesh of group.children){
      if(!/^(Square sails|Lateen|Gaff sails|Battened sails) \/ (rose|canvas|edged)$/.test(mesh.name))continue
      const ids=new Uint8Array(mesh.geometry.attributes.position.count*3)
      colors.set(mesh,ids)
      for(const range of mesh.userData.sailRanges??[])if(Number.isInteger(range.id))panels.push({...range,ids})
    }
    panels.sort((a,b)=>a.id-b.id)
    if(panels.length!==expected.length)throw Error('Panel count mismatch '+panels.length+' / '+expected.length)
    for(const [j,{first,nx,ny,ids,kind}] of panels.entries()){
      const {slot,kind:wanted}=expected[j]
      const end=first+(nx+1)*(ny+1)
      if(kind!==wanted||slot>5||!Number.isInteger(end)||end*3>ids.length)
        throw Error('Invalid cloth panel '+JSON.stringify({j,first,nx,ny,kind,wanted,slot}))
      for(let v=first;v<end;v++)ids[v*3]=slot
    }
    const original=group.children.map(mesh=>[mesh,mesh.material])
    // On replay the optional color check is the first view of each
    // variant. After it, the only remaining draws are mask passes.
    let initialized=false
    return (x,y)=>{
      for(const [mesh] of original){
        const ids=colors.get(mesh)
        mesh.material=ids?cloth:occluder
        if(ids&&!initialized){
          const attr=mesh.geometry.attributes.color
          if(attr?.normalized&&attr.array instanceof Uint8Array){
            attr.array.set(ids)
            attr.needsUpdate=true
          }else mesh.geometry.setAttribute('color',new T.Uint8BufferAttribute(ids,3,true))
        }
      }
      initialized=true
      const bg=scene.background
      scene.background=null
      render.setClearColor(0)
      render.setScissorTest(false)
      render.setRenderTarget(target)
      render.clear()
      render.render(scene,camera)
      render.readRenderTargetPixels(target,0,0,224,224,pixels)
      render.setRenderTarget(null)
      scene.background=bg
      for(const [mesh,material] of original)mesh.material=material
      // readPixels starts at the bottom. The RGB pass uses symmetric
      // scissor padding; outside it labels must remain zero.
      const mask=new Uint8Array(224*224)
      for(let row=y;row<224-y;row++)for(let col=x;col<224-x;col++){
        const label=pixels[4*((223-row)*224+col)]
        if(label>plan.rig.masts.length)throw Error('Unexpected mask value '+label)
        mask[row*224+col]=label
      }
      return btoa(String.fromCharCode(...mask))
    }
  }
  return prepare
}
