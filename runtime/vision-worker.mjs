// Shipped as a standalone module, loaded only for image references.
// Decode locally. The grid and CLS descriptor share a single encoder pass.
let ort,session
const size=224,area=size*size

async function preprocess(file){
  const image=await createImageBitmap(file)
  try{
    const ctx=new OffscreenCanvas(size,size).getContext('2d',{alpha:false})
    const scale=size/Math.max(image.width,image.height)
    const w=Math.max(1,Math.round(image.width*scale)),h=Math.max(1,Math.round(image.height*scale))
    ctx.imageSmoothingQuality='high'
    ctx.fillStyle='#808080'
    ctx.fillRect(0,0,size,size)
    const x=Math.round((size-w)/2),y=Math.round((size-h)/2)
    ctx.drawImage(image,x,y,w,h)
    const bytes=ctx.getImageData(0,0,size,size).data
    const floats=new Float32Array(area*3)
    for(let i=0;i<area;i++){
      floats[i]=(bytes[i*4]/255-.485)/.229
      floats[i+area]=(bytes[i*4+1]/255-.456)/.224
      floats[i+area*2]=(bytes[i*4+2]/255-.406)/.225
    }
    return {pixel_values:new ort.Tensor('float32',floats,[1,3,size,size]),sample:{rgba:bytes,x,y,w,h}}
  }finally{image.close()}
}

self.onmessage=async({data})=>{
  const {id}=data
  try{
    if(data.weights){
      ort=await import(data.ort)
      const wasm=ort.env.wasm
      wasm.numThreads=1
      wasm.wasmPaths={mjs:data.factory}
      wasm.wasmBinary=new Uint8Array(data.binary)
      session=await ort.InferenceSession.create(new Uint8Array(data.weights),{executionProviders:['wasm']})
      delete wasm.wasmBinary
      self.postMessage({id})
      return
    }
    const start=performance.now()
    const {pixel_values,sample}=await preprocess(data.file)
    const ready=performance.now()
    const {last_hidden_state:tokens}=await session.run({pixel_values})
    const vector=tokens.data.slice(0,384)
    const length=Math.hypot(...vector)
    if(tokens.dims[1]!==257||tokens.dims[2]!==384||!Number.isFinite(length)||!length)throw Error('图片特征无效')
    for(let i=0;i<vector.length;i++)vector[i]/=length
    const patches=tokens.data.slice(384)
    // Reuse the encoder crop for palette and outline measurements. Transferring
    // the buffer avoids a second image decode or a copy of the original file.
    self.postMessage({id,vector,patches,sample,prepareMs:ready-start,inferenceMs:performance.now()-ready},
      [vector.buffer,patches.buffer,sample.rgba.buffer])
  }catch(error){
    self.postMessage({id,error:error.message||String(error)})
  }
}
