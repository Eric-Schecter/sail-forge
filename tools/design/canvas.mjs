import canvas from '@napi-rs/canvas'
export const {Canvas,createCanvas,loadImage}=canvas
globalThis.Path2D??=canvas.Path2D
globalThis.FileReader=class{
  readAsArrayBuffer(blob){blob.arrayBuffer().then(buf=>{this.result=buf;this.onloadend?.()})}
}
globalThis.HTMLCanvasElement=Canvas
globalThis.document={createElement:k=>{
  if(k!=='canvas')throw Error(k)
  return Object.defineProperty(createCanvas(1,1),'data',{value:undefined})
}}
