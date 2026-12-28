// A row of oars is a comb of repeated, parallel strokes over the water.
// Project a horizontal band-pass response along sloping lines. Count a bank
// only if several neighbouring tips agree on pitch and the diagonal persists.
// Geometry observations do not depend on the ship's name, flag or livery.
export function photograph(canvas,profile){
  if(!canvas)return {}
  if(!canvas.getContext){
    const copy=document.createElement('canvas')
    copy.width=profile?.w??canvas.width;copy.height=profile?.h??canvas.height
    copy.getContext('2d').drawImage(canvas,0,0,copy.width,copy.height)
    canvas=copy
  }
  const w=canvas.width,h=canvas.height
  if(w<130||h<110)return {}
  const data=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data
  const {round,min,max,abs}=Math
  const gray=new Float32Array(w*h),sea=new Uint8Array(w*h)
  const top=round(h*.54)
  // The hull itself can be navy. Estimate water luminance along the edges
  // for each scanline so planks and rows of gunports are not read as oars.
  const green=new Float32Array(h),blue=new Float32Array(h)
  for(let y=top;y<h;y++){
    let samples=0
    for(let x=0;x<w*.11;x+=2)for(const j of [x,w-x-1]){
      const i=4*(w*y+j)
      if(data[i+2]>data[i]+14&&data[i+2]>data[i+1]+5){
        green[y]+=data[i+1];blue[y]+=data[i+2];samples++
      }
    }
    if(samples){green[y]/=samples;blue[y]/=samples}
  }
  for(let i=top*w;i<w*h;i++){
    const r=data[i*4],g=data[i*4+1],b=data[i*4+2]
    gray[i]=.25*r+.5*g+.25*b
    const y=Math.floor(i/w)
    if(b>r+14&&b>g+5&&(g>green[y]*.61||b>blue[y]*.82))sea[i]=1
  }
  const width=round(w*.018),height=max(8,round(h*.026)),spacing=max(2,round(w/330))
  const line=new Float32Array(w*h)
  for(let i=top*w+spacing;i<w*h-spacing;i++)
    line[i]=max(-40,min(40,.5*(gray[i-spacing]+gray[i+spacing])-gray[i]))
  let best
  const dots=new Float32Array(w),water=new Float32Array(w)
  // In a well resolved side elevation a stroke above the deck belongs
  // to the rig, even if blue sky or water can be seen between its ropes.
  const details=profile?.debug?.details
  const shafts=details?.[0]?.raw?.exposed?details.map(m=>m.raw.exposed):undefined
  const start=shafts?max(top,round(profile.debug.rail-height)):top
  for(let y=start;y<h*.94-height;y+=round(height/3)){
    for(let k=-9;k<=9;k++){
      if(abs(k)<2)continue
      const slope=k/5,margin=round(abs(slope)*height)+spacing+2
      dots.fill(0);water.fill(0)
      for(let j=0;j<height;j++){
        const offset=(y+j)*w+round(j*slope)
        for(let x=margin;x<w-margin;x++){
          dots[x]+=line[offset+x]/height
          water[x]+=sea[offset+x]/height
        }
      }
      const peaks=[]
      for(let x=margin+3;x<w-margin-3;x++){
        const v=dots[x]
        if(v>3.2&&v>dots[x-1]&&v>=dots[x+1]&&v>dots[x-2]&&v>dots[x+2])peaks.push(x)
      }
      for(let i=0;i<peaks.length-5;i++){
        const origin=peaks[i]
        let last=origin,high=0,wet=0,lo=width*2,hi=0
        for(let j=i+1;j<peaks.length;j++){
          const x=peaks[j],gap=x-last
          lo=min(lo,gap);hi=max(hi,gap)
          if(hi>width*1.85||lo<3||hi-lo>max(2.8,(x-origin)/(j-i)*.44))break
          high+=dots[x]
          wet+=water[x]+water[x-round(gap/2)]
          last=x
          const n=j-i
          if(n<5||wet<n*.54||x-origin<w*.086)continue
          const score=n*Math.sqrt(high/n)*(1+.4*wet/n)
          if(best?.score>=score)continue
          // Continue beyond the tips. A line pattern terminating on the
          // deck or on the sail has the opposite water transition.
          const below=Math.min(y+height*2,h-1)*w
          let open=0
          for(let j=origin;j<=x;j++)open+=sea[below+j]
          if(open<.58*(x-origin))continue
          best={count:n+1,score:+score.toFixed(2),x:origin,end:x,y,slope,pitch:+((x-origin)/n).toFixed(2)}
        }
      }
    }
  }
  // A warm-coloured vertical mass standing above the tip of the bow.
  // Keep the sampling box off the sail and the projecting spar itself.
  let carving
  const m=profile?.marine
  if(m?.projection>.17){
    const {nose,depth,body,left,rail}=m
    const dx=round(min(body*m.projection*.46,w*.18))
    const x0=left?nose:nose-dx,y0=rail-round(depth*1.18)
    let warm=0,area=0
    for(let x=max(0,x0);x<min(x0+dx,w);x++)for(let y=max(0,y0);y<rail-depth*.56;y++){
      const i=4*(w*y+x),r=data[i],g=data[i+1],b=data[i+2]
      if(r>b+12&&r>63&&r>g&&g>b)warm++
      area++
    }
    if(area)carving=+(warm/area).toFixed(4)
  }
  const spars=profile?.debug?.details?.map(m=>m.raw?.reading)
  return {...(shafts?{shafts}:{}),...(profile?.pair?{pair:profile.pair}:{}),strokes:profile?.sketch?.strokes??best,carving,...(profile?.sketch?{page:profile.sketch.page,drawing:profile.sketch.panels,battery:profile.sketch.battery}:{}),...(spars?.some(Boolean)?{spars}:{})}
}
