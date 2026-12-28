import {measure,pixels} from '../design/vision.js'
import {readRig} from './rig-observer.js'
import {inspectDrawing} from './ink.js'
import {photograph} from './photograph.js'

// White gutter on a two-view plate. Inspect a preview, then sample each
// viewport directly from the original bitmap. Never enlarge the thumbnail.
function divide(image,thumb,flip){
  const {width:w,height:h}=thumb
  if(w<330||w<h*1.58)return
  const {data}=thumb.getContext('2d').getImageData(0,0,w,h)
  const white=x=>{
    let n=0
    for(let y=0;y<h;y+=3){
      const i=4*(w*y+x)
      if(Math.min(data[i],data[i+1],data[i+2])>=246)n++
    }
    return n>=Math.ceil(h/3)*.98
  }
  let first=-1,best=0,cut
  for(let x=Math.floor(.32*w);x<w*.68;x++){
    if(white(x)){
      if(first<0)first=x
    }else if(first>=0){
      const gap=x-first
      if(gap>=2&&gap<.08*w&&gap>best&&!white(first-3)&&!white(x+2)){
        best=gap;cut=(first+x)/2
      }
      first=-1
    }
  }
  if(!cut)return
  if(flip)cut=w-cut
  // Find the exact column in the original. Narrow borders are often
  // antialiased when reduced to the preview resolution.
  const probe=document.createElement('canvas')
  probe.width=Math.min(image.width,8192);probe.height=24
  const ctx=probe.getContext('2d',{willReadFrequently:true})
  ctx.fillStyle='#fff';ctx.fillRect(0,0,probe.width,24)
  ctx.drawImage(image,0,0,probe.width,24)
  const scan=ctx.getImageData(0,0,probe.width,24).data
  function gutter(x){
    if(x<0||x>=probe.width)return false
    for(let y=1;y<23;y++){
      const k=4*(y*probe.width+x)
      if(Math.min(scan[k],scan[k+1],scan[k+2])<240)return false
    }
    return true
  }
  let i=Math.floor(probe.width*cut/w),j=i
  if(!gutter(i))return
  while(gutter(i-1))i--
  while(gutter(j))j++
  const left=Math.round(image.width*i/probe.width),right=Math.round(image.width*j/probe.width)
  if(left<image.width*.29||right>image.width*.71||Math.min(left,image.width-right)<80)return
  return [[0,left],[right,image.width-right]]
}

function single(img,adaptive){
  const m=measure(img,{adaptive,inspectRig:adaptive?readRig:undefined})
  if(adaptive)inspectDrawing(img,m)
  return {img,m}
}

// Prefer the longer projection for longitudinal distances. A second view
// can resolve a sail seen nearly edge-on in the first. Only correlate
// vessels whose exposed spars agree in count, order and relative location.
function combine(pair){
  const span=({m})=>m.debug.bx1-m.debug.bx0
  if(!pair.every(({m})=>m.valid&&m.onWater&&m.debug.details[0]?.raw?.exposed))return
  const [base,other]=pair.slice().sort((a,b)=>span(b)-span(a))
  const {m,img}=base
  if(m.masts.length!==other.m.masts.length||m.masts.some((p,i)=>Math.abs(p.x-other.m.masts[i].x)>15))return
  const bands=m.masts.map((p,i)=>{
    const q=other.m.masts[i]
    const agree=p.sail===q.sail
    if(agree&&p.hoist&&q.hoist){
      // Use the broader presentation to bound the true span. Preserve
      // the elevation and mast stations in the least foreshortened view.
      const bound=q.w*span(other)/span(base)
      p.w=Math.round(Math.max(p.w,bound))
      if(!p.bundle&&q.bundle&&q.bundle>p.hoist.at(-1)+10)p.bundle=q.bundle
    }
    return {primary:p.sail,second:q.sail,agree}
  })
  m.pair={primary:pair.indexOf(base),spans:[span(base),span(other)],bands}
  m.debug.photo=photograph(img,m)
  return base
}

export function readReference(image,flip,adaptive){
  const source=pixels(image,flip)
  const split=adaptive&&divide(image,source,flip)
  if(split){
    const views=split.map(crop=>single(pixels(image,flip,crop),true))
    const joint=combine(views)
    if(joint)return {...joint,source}
  }
  return {...single(source,adaptive),source}
}
