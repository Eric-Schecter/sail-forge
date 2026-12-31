// Shipyard effects over Nova's ocean. Bake half-breadths from the actual
// hull triangles in local XY, keeping the stem, transom and tumblehome.
// One byte of breadth spans half the beam. No deck or equipment enters it.
export function breadthChart({skin,length,beam,skinCount,keelOffset=0}){
  const width=256,height=128
  const pixels=new Uint8Array(width*height)
  if(skin){
    const p=skin.attributes.position
    const ix=skin.index?.array
    const x=i=>(p.getX(i)/length+.5)*width-.5
    const y=i=>(p.getY(i)/(beam*2)+.5)*height-.5
    const count=skinCount??ix?.length??p.count
    for(let i=0;i<count;i+=3){
      const a=ix?ix[i]:i,b=ix?ix[i+1]:i+1,c=ix?ix[i+2]:i+2
      const ax=x(a),bx=x(b),cx=x(c),ay=y(a),by=y(b),cy=y(c)
      const area=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
      if(Math.abs(area)<1e-7)continue
      const l=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),r=Math.min(width-1,Math.max(ax,bx,cx))
      const u=Math.max(0,Math.ceil(Math.min(ay,by,cy))),d=Math.min(height-1,Math.max(ay,by,cy))
      for(let v=u;v<=d;v++)for(let h=l;h<=r;h++){
        const f=((by-cy)*(h-cx)+(cx-bx)*(v-cy))/area
        const g=((cy-ay)*(h-cx)+(ax-cx)*(v-cy))/area
        if(f<-.0001||g<-.0001||f+g>1.0001)continue
        const z=Math.abs(f*p.getZ(a)+g*p.getZ(b)+(1-f-g)*p.getZ(c))
        const idx=v*width+h
        // Measure from the nearest keel, never across an open channel.
        pixels[idx]=Math.min(255,Math.max(pixels[idx],Math.round(Math.abs(z-keelOffset)*510/beam)))
      }
    }
  }
  return {width,height,pixels}
}

// Reflect the same Nova model into a small HDR target. Its mirrored camera
// has its own uniforms. No second geometry upload or second GPUDevice.
export function hullWater(device,forward){
  const globals=device.createBuffer({label:'Ship reflection view',size:384,
    usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.UNIFORM})
  let shape,chart,ms,depth,color,caster
  function resizeFree(){
    for(const tex of [ms,depth,color])tex?.destroy()
    ms=depth=color=null
  }
  function prepare(plan,target,model){
    if(plan!==shape){
      shape=plan
      const {width,height,pixels}=plan.chart||breadthChart(plan)
      chart??=device.createTexture({label:'Ship breadth',size:[width,height],format:'r8unorm',
        usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
      device.queue.writeTexture({texture:chart},pixels,{bytesPerRow:width},[width,height])
    }
    const w=Math.ceil(target.width/3),h=Math.ceil(target.height/3)
    if(!ms||ms.width!==w||ms.height!==h){
      resizeFree()
      const make=(format,sampleCount,extra=0)=>device.createTexture({label:'Ship reflection',format,size:[w,h],
        sampleCount,usage:GPUTextureUsage.RENDER_ATTACHMENT|extra})
      ms=make('rgba16float',4)
      depth=make('depth32float',4,GPUTextureUsage.TEXTURE_BINDING)
      color=make('rgba16float',1,GPUTextureUsage.TEXTURE_BINDING)
    }
    caster=model.oceanInputs().caster
    // ModelData.sceneUniforms stores world-to-clip as column-major floats
    // 0..15, camera position at 16 and the camera basis at 40, 44 and 48.
    // Flip world Y and clip Y together to preserve front-face winding.
    const mirror=caster.uniform.slice()
    for(const i of [4,6,7,1,9,13,17,41,44,46,49])mirror[i]*=-1
    device.queue.writeBuffer(globals,0,mirror)
  }
  function encode(encoder,lighting=forward){
    const pass=encoder.beginRenderPass({label:'Ship planar reflection',
      colorAttachments:[{view:ms.createView(),resolveTarget:color.createView(),loadOp:'clear',storeOp:'discard',clearValue:[0,0,0,0]}],
      depthStencilAttachment:{view:depth.createView(),depthLoadOp:'clear',depthStoreOp:'store',depthClearValue:1}})
    pass.setPipeline(lighting)
    caster.draw(pass,globals)
    pass.end()
  }
  return {
    prepare,encode,get reflection(){return color},get depth(){return depth},get chart(){return chart},
    dispose(){resizeFree();chart?.destroy();globals.destroy();shape=caster=null}
  }
}
