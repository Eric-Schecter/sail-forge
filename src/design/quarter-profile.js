import {clip,digest,makeMast} from './schema.js'
const {min,max,round,floor,abs}=Math
const hex=rgb=>'#'+rgb.map(v=>clip(round(v),0,255).toString(16).padStart(2,'0')).join('')
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length

// A side profile cannot be unwrapped from an oblique, partly hidden stern.
// Use the visible projection instead. Only accept a separated sail field,
// a tall painted hull and a low overhanging bank against blue water/sky.
// Keep projection measurements distinct from estimates in the result.
// Find a paint family from the lower centre, not from an expected flag
// colour. Exclude water using the luminance of the outer fifth of each row.
function pigment(data,w,h){
  const bins=new Float32Array(36)
  const tones=new Int8Array(w*h)
  tones.fill(-1)
  for(let y=0;y<h;y++){
    let edge=0,n=0
    for(let j=0;j<w*.1;j+=2)for(const x of [j,w-1-j]){
      const i=(y*w+x)*4
      edge+=data[i]+2*data[i+1]+data[i+2]
      n++
    }
    for(let i=y*w;i<y*w+w;i++){
      const r=data[i*4],g=data[i*4+1],b=data[i*4+2]
      const luma=r+2*g+b,sat=max(r,g,b)-min(r,g,b)
      if(luma>553||sat<8||sat<luma*.046||b>r+25&&b>g+10&&luma>edge/n*.63)continue
      const hue=(round(Math.atan2(1.73205*(g-b),2*r-g-b)*18/Math.PI)+36)%36
      tones[i]=hue
      const x=i%w
      if(y>.54*h&&y<.92*h&&x>.14*w&&x<.86*w)bins[hue]+=min(sat,40)
    }
  }
  const dye=bins.map((s,i)=>s+(bins[(i+35)%36]+bins[(i+1)%36])*.7)
  const top=Math.max(...dye),mode=dye.indexOf(top)
  if(top<w*h*.14)return
  return i=>tones[i]>=0&&min(abs(tones[i]-mode),36-abs(tones[i]-mode))<=3
}
export function quarterProfile(data,w,h,{adaptive=false}={}){
  const hue=adaptive&&pigment(data,w,h)
  if(adaptive&&!hue)return
  const n=w*h
  const fabric=new Uint8Array(n),pigmented=new Uint8Array(n),dark=new Uint8Array(n)
  let sky=0
  for(let i=0;i<n;i++){
    const r=data[i*4],g=data[i*4+1],b=data[i*4+2]
    if(hue&&hue(i)){pigmented[i]=1;continue}
    if(b>r+26&&b>g+10){sky++;continue}
    if(!adaptive&&g>r*1.12+3&&g>b*1.06+1&&r<99&&g<148)pigmented[i]=1
    else if(r>42&&r<210&&b<r+10&&g>b*.891&&r-b<37&&Math.abs(r-g)<12)fabric[i]=1
    else if(g<68&&r<81&&b<62)dark[i]=1
  }
  if(sky/n<.336)return
  const span=(values,minValue,gap=2)=>{
    let lead,last,best=[0,-1]
    for(let i=0;i<values.length;i++){
      if(values[i]<minValue)continue
      if(last===undefined||i-last>gap+1)lead=i
      last=i
      if(last-lead>best[1]-best[0])best=[lead,last]
    }
    return best
  }
  const array=(length,f)=>Array.from({length},(_,i)=>f(i))
  const rows=(mask,y0=0,y1=h)=>array(y1-y0,y=>{
    let count=0
    for(let i=(y+y0)*w,stop=i+w;i<stop;i++)count+=mask[i]
    return count
  })
  const cols=(mask,y0,y1)=>array(w,x=>{
    let count=0
    for(let i=y0*w+x;i<y1*w;i+=w)count+=mask[i]
    return count
  })
  const yPigmented=rows(pigmented)
  const [c0,c1]=span(yPigmented,max(.081*w,.29*max(...yPigmented)),round(.021*h))
  const Ch=c1-c0
  if(Ch<h*.128||Ch>h*.53||c0<h*.34||c1<h*.645)return
  const xPigmented=cols(pigmented,c0,c1)
  const [hL,hR]=span(xPigmented,.28*Ch,round(w*.017))
  const [eL,eR]=span(xPigmented,.071*Ch,round(w*.018))
  const width=hR-hL
  const left=eR-hR>hL-eL
  const projection=max(eR-hR,hL-eL)
  if(width<.19*w||width>.74*w||Ch<.3*width||Ch>width*1.2)return
  if(projection<width*.219||projection>width*1.22||abs(eR-hR-hL+eL)<width*.148)return
  const strength=xPigmented.slice(hL,hR+1),third=floor(width/3)
  if(!left)strength.reverse()
  if(mean(strength.slice(0,third))<mean(strength.slice(-third))*1.22)return
  const yFab=rows(fabric,0,c0)
  const [top,bot]=span(yFab,.164*width,round(h*.019))
  if(bot-top<.155*h||bot<c0-.057*h)return
  const xFab=cols(fabric,top,c0)
  const [l,r]=span(xFab,.118*(c0-top),round(w*.034))
  if(r-l<width*.446||r-l>width*1.72||r<hL+width*.44||l>hR-width*.44)return
  let beam={score:0}
  // Rectify the projected line of a yard at several slopes. Look for a
  // narrow dark ridge with clear fabric on both sides, away from the hems.
  for(let i=0;i<=12;i++){
    const slope=i*.032*(left?1:-1)
    const bar=new Uint16Array(h),cloth=new Uint16Array(h)
    const mid=(l+r)/2
    for(let y=top;y<c0;y++)for(let x=l;x<=r;x++){
      const j=round(y+slope*(x-mid))
      if(j<0||j>=h)continue
      bar[j]+=dark[y*w+x]
      cloth[j]+=fabric[y*w+x]
    }
    for(let y=round(top+(c0-top)*.32);y<top+(c0-top)*.797;y++){
      const delta=max(3,round(.052*(c0-top)))
      const support=min(cloth[y+delta],cloth[y-delta])
      if(support<.264*(r-l))continue
      const ridge=(bar[y-1]+2*bar[y]+bar[y+1])/4
      const score=(ridge-.41*(bar[y+delta]+bar[y-delta])+.22*(support-cloth[y]))/(r-l)
      if(score>beam.score)beam={score,slope,y}
    }
  }
  if(beam.score<.185)return

  // A bloom of small dark corners or flag text is not a reliable count.
  // Exclude the exposed outer yard and leave gaps in the diagnostic trace.
  const tips=[]
  for(let x=l;x<r;x++){
    const k=(left?x-l:r-x)/(r-l)
    if(k<.074||k>.682)continue
    let best=0,begin=top,run=0
    for(let y=max(0,top-round(.346*Ch));y<top+.117*Ch;y++){
      let found=false
      for(let dx=-max(1,round(.004*w));dx<=max(1,round(.004*w));dx++){
        if(dark[y*w+x+dx]||pigmented[y*w+x+dx])found=true
      }
      if(!found){run=0;continue}
      if(++run>best){best=run;begin=y-run+1}
    }
    if(best<.103*Ch||begin>top-.032*Ch)continue
    // Keep an exposed head with little canvas immediately beside it.
    let cloth=0
    const radius=max(3,round(width*.035)),horizon=begin+round(Ch*.087)
    for(let y=begin;y<=horizon;y++)for(let k=-radius;k<=radius;k++)cloth+=fabric[y*w+x+k]
    if(cloth<(horizon-begin+1)*(1+2*radius)*.093)tips.push([best,x,begin])
  }
  const tops=[]
  for(const [size,x,y] of tips.sort((a,b)=>b[0]-a[0])){
    if(tops.every(p=>abs(p.x-x)>.093*width))tops.push({x,y,size})
  }
  if(tops.length<2||tops.length>5)return
  const count=clip(!adaptive&&tops.length<3&&projection>width*.415?3:tops.length,2,adaptive?5:4)
  const tiers=2
  const hullDye=[],canvasDye=[]
  let marks=0,bank=0
  for(let y=top;y<c1;y++)for(let x=min(l,eL);x<=max(r,eR);x++){
    const i=y*w+x
    const rgb=()=>[data[i*4],data[i*4+1],data[i*4+2]]
    if(y<c0&&x>=l&&x<=r){
      if(pigmented[i])marks++
      if(fabric[i])canvasDye.push(rgb())
    }
    if(y>=c0&&pigmented[i]){
      if(x>=hL&&x<=hR)hullDye.push(rgb())
      else if((left?x>hR:x<hL)&&y>c0+.55*Ch)bank++
    }
  }
  if(hullDye.length<.24*width*Ch||canvasDye.length<.21*(c0-top)*(r-l)||bank<projection*Ch*.05)return
  // Work in display colour here. An unlit timber or cloth median copied
  // straight from a backlit screenshot would render near-black twice.
  const colour=(values,p)=>[0,1,2].map(i=>values.map(c=>c[i]).sort((a,b)=>a-b)[floor((values.length-1)*p)])
  const dye=colour(hullDye,.72),cloth=colour(canvasDye,.62)
  const tint=(rgb,luma,amount)=>hex(rgb.map(v=>luma+(v-mean(rgb))*amount))
  const trim=tint(dye,42,1.86),wood=tint(dye,34,1.17),linen=tint(cloth,230,1.53)
  const pattern=marks>canvasDye.length*.043
  const sheer=Ch/width,spread=projection/width
  const aspect=+clip(4.39-1.227*sheer,3.16,4.23).toFixed(2)
  const castle=round(clip(20+27*sheer,27,43))
  const wall=round(clip(32+78*spread,27,97))
  const stern=round(clip(23+88*sheer,49,96))
  const height=round(clip(50+33*(c0-top)/width,67,92))
  const widthScale=+clip(.749+.301*(r-l)/width,.86,1.18).toFixed(3)
  // The last row of saturated paint can be well above the waterline.
  // Follow the contiguous dark planking below it, ignoring thin reflections.
  let foot=c1
  for(let y=c1+1;y<min(h,c1+.29*Ch);y++){
    let ink=0
    for(let x=hL;x<hR;x++)ink+=pigmented[y*w+x]||dark[y*w+x]
    if(ink>width*.204)foot=y
    else if(y-foot>max(2,.021*Ch))break
  }
  const sternFraction=+clip((foot-c0)/(foot-top),.35,.64).toFixed(4)
  // A projected transverse beam already slopes when seen from the stern.
  // Estimate the brace angle relative to the baseline quarter bearing.
  const elevation=max(.1,((foot-beam.y)/(foot-top)-.208)*.443)
  const brace=Math.atan2(abs(beam.slope),elevation)*180/Math.PI-28
  const yaw=round(clip(brace,-19,19))*(left?1:-1)
  const length=clip(39+round(spread*20),42,61)
  const boundary=(x,step)=>{
    const end=step>0?c1:c0
    for(let y=step>0?c0:c1;y!==end;y+=step){
      let local=0
      for(let j=-4;j<=4;j++)local+=pigmented[y*w+x+j]??0
      if(local>=5)return y
    }
    return end
  }
  const points=array(27,i=>boundary(round(hL+width*(i+.5)/27),1))
  const lower=array(28,i=>boundary(round(hL+width*i/27),-1))
  const details=tops.map(t=>({x:t.x,x1:t.x,tip:t.y,railAt:t.y+t.size}))
  const projectionData={hull:[hL,c0,hR,c1],foot,bank:[eL,eR],clothBounds:[l,top,r,bot],
    headCandidates:tops.length,yard:beam,hullDye:dye,canvasDye:cloth,marks,clothSamples:canvasDye.length}
  const bankScale=+clip(.782+spread*.59,.9,1.23).toFixed(3)
  const quarter={left,count,tiers,pattern,aspect,sternFraction,length,wall,castle,stern,height,yaw,widthScale,bankScale,trim,wood,linen,projection:projectionData}
  const masts=array(count,i=>{
    const f=i/(count-1)
    return makeMast(16+64*f,height*(1-.23*abs(2*f-1)),'square'+tiers,37*widthScale,1)
  })
  return {valid:true,w,h,signature:digest(JSON.stringify(quarter)),quarter,
    form:'galleon',length,aspect,raised:castle,forward:9,tail:41,aft:23,fore:14,
    rocker:-16,rake:-15,bow:14,mid:wall*.7,draft:29,entry:21,stern,guns:1,ornate:2,sprit:8,
    masts,trim,sail:linen,ink:trim,emblem:!adaptive&&pattern?9:0,
    debug:{bx0:hL,bx1:hR,points,lower,details}}
}
