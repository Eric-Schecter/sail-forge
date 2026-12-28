// On water, a sky / sea boundary is a very poor silhouette. Seek a
// continuous dark timber belt, a projecting spur and inclined sail heads
// independently. Leave other images to the general side-elevation reader.
import {clip,makeMast,digest} from './schema.js'

const {min,max,abs,round,floor}=Math
const quant=(samples,f=.5)=>samples.slice().sort((a,b)=>a-b)[floor((samples.length-1)*f)]??0
const series=(n,f)=>Array.from({length:n},(_,i)=>f(i))
const hex=rgb=>'#'+rgb.map(v=>clip(round(v),0,255).toString(16).padStart(2,'0')).join('')

function belt(bits,w,h){
  let best=0,baseline,bx0,bx1
  for(let y=floor(h*.46);y<h*.94;y++){
    let a=-1,b=-1,n=0
    for(let x=round(.025*w);x<w*.975;x++){
      if(!bits[y*w+x])continue
      if(a<0||x-b>w*.024){a=x;n=0}
      b=x;n++
      const score=(n*.6+(b-a)*.4)*(.6+y/h)
      if(score>best){best=score;baseline=y;bx0=a;bx1=b}
    }
  }
  if(bx1-bx0>=w*.34)return {bx0,bx1,baseline}
}

// Break the upper silhouette at a jump in height, e.g. where an
// overlapping sail exposes the tip of the next yard.
function headings(edge,L,rail){
  const heads=[]
  function fit(a,b){
    const span=b-a
    if(span<.115*L)return
    const x0=round(a+.09*span),x1=round(b-.09*span)
    const slope=(edge[x1]-edge[x0])/(x1-x0)
    if(abs(slope)<.39||abs(slope)>2.8)return
    const residual=series(span,i=>abs(edge[a+i]-(edge[x0]+slope*(a+i-x0))))
    if(quant(residual,.71)>max(.042*L,.13*abs(slope)*span))return
    const tipX=slope<0?b:a,tipY=edge[tipX]
    if(rail-tipY<.23*L)return
    heads.push({a,b,tipX,tipY,slope})
  }
  let first
  for(let x=0;x<=edge.length;x++){
    const ok=edge[x]<rail-.08*L
    if(first!=null&&(!ok||abs(edge[x]-edge[x-1])>.06*L)){
      fit(first,x-1);first=undefined
    }
    if(first==null&&ok)first=x
  }
  return heads
}
export function seaProfile(data,w,h){
  const timber=new Uint8Array(w*h),visible=new Uint8Array(w*h),cloth=new Uint8Array(w*h)
  let water=0
  for(let i=0;i<w*h;i++){
    const r=data[4*i],g=data[4*i+1],b=data[4*i+2]
    if(b-r>21&&b-g>6){water++;continue}
    visible[i]=1
    if(r<137&&g<112&&b<108&&r+14>=b)timber[i]=1
    if(max(r,g)>113&&r>b+8||min(r,g,b)>164&&max(r,g,b)-min(r,g,b)<56)cloth[i]=1
  }
  if(water<.32*w*h)return
  const band=belt(timber,w,h)
  if(!band)return
  const {bx0,bx1,baseline}=band,L=bx1-bx0
  if(L<74)return
  const trace=(x,step)=>{
    let hit=baseline,gap=0
    for(let y=baseline;y>0&&y<h;y+=step){
      const i=y*w+x
      if(timber[i]+timber[i-1]+timber[i+1]>=2){hit=y;gap=0}
      else if(++gap>L*.024)break
    }
    return hit
  }
  const points=series(27,i=>trace(round(bx0+(i+.5)*L/27),-1))
  const lower=series(41,i=>trace(round(bx0+i*L/40),1))
  const rail=quant(points.slice(6,21),.62),depth=quant(lower,.7)-rail
  if(depth/L<.046||depth/L>.28)return
  // Skip fine strokes (ropes, frame, captions). The neighbourhood must
  // have fabric on both axes, without assuming a particular sail colour.
  const search=floor(h*.115),d=max(1,round(.006*L))
  const edge=series(w,x=>{
    if(x<.025*w||x>.975*w)return h
    for(let y=search;y<rail-L*.075;y++){
      const i=y*w+x
      if(cloth[i]&&cloth[i-d]&&cloth[i+d]&&cloth[i+d*w]&&cloth[i+2*d*w])return y
    }
    return h
  })
  const smooth=edge.map((_,x)=>quant(edge.slice(max(0,x-d),x+d+1)))
  const heads=headings(smooth,L,rail)
  if(!heads.length||heads.length>3)return
  const left=heads[0].slope<0
  if(heads.some(p=>(p.slope<0)!==left))return
  const dir=left?-1:1
  // Follow timber above the waterline past the end of the main hull.
  // Reject a separate object or a short bowsprit.
  const root=left?bx0:bx1
  let nose=root
  for(let x=root;x>w*.02&&x<w*.98;x+=dir){
    let count=0
    for(let y=max(0,round(rail-.16*L));y<=baseline+2;y++)count+=timber[y*w+x]
    if(count>=.014*L)nose=x
    if(abs(x-nose)>.042*L)break
  }
  if(abs(root-nose)/L<.145)return
  // The widest wooden row often includes the inboard part of the spur.
  // Set the bow station where the timber actually deepens into the hull.
  const below=left?lower:lower.slice().reverse()
  const shoulder=clip(below.findIndex(y=>y>rail+.54*depth)/40,0,.24)
  const body=L*(1-shoulder)
  const projection=(abs(root-nose)+L*shoulder)/body
  if(projection>.95)return
  const samples=[[],[],[]]
  let reds=0
  const details=heads.sort((a,b)=>dir*(a.tipX-b.tipX)).map(({a,b,tipX,tipY,slope})=>{
    const bottom=rail-.045*L
    const height=bottom-tipY
    // Perspective shortens a partly occluded sail. Use the visible
    // diagonal as a lower bound, and the other yard for clearance.
    const width=clip(max((b-a)*1.08,height/abs(slope)*.64),.18*body,.65*body)
    const base=clip(tipX+dir*width*.48,bx0,bx1)
    const station=100*(left?bx1-base:base-bx0)/body
    for(let x=a;x<=b;x+=2)for(let y=smooth[x]+d;y<rail-.095*L;y+=2){
      const i=y*w+x
      if(!visible[i])continue
      const j=i*4
      if(data[j]>78&&data[j]>data[j+1]*1.9&&data[j+2]<data[j]*.8)reds++
      if(cloth[i])for(let k=0;k<3;k++)samples[k].push(data[j+k])
    }
    return {x:round(base),x1:round(base),tip:tipY,railAt:rail,tipX,type:'lateen',
      mast:makeMast(round(clip(station,14,83)),round(clip((rail-tipY)*1.1/body*100,36,98)),'lateen',round(width/body*100),1)}
  })
  if(samples[0].length<L*L*.013)return
  const dye=samples.map(a=>quant(a,.63))
  const tint=clip(232/max(...dye),.89,2)
  const seal=reds/samples[0].length
  const emblem=seal>.008&&seal<.24?8:0
  const masts=details.map(v=>v.mast)
  const signature=digest(JSON.stringify([masts,dye,points,nose]))
  return {valid:true,w,h,signature,form:'caravel',aspect:clip(.94*L/depth,5.2,6.5),
    length:clip(25+9*heads.length,23,59),raised:19,tail:22,forward:0,aft:17,fore:13,
    rocker:24,rake:65,bow:21,mid:-54,draft:-41,entry:-65,stern:3,guns:0,ornate:emblem?2:1,
    sprit:clip(round(projection*60),9,31),masts,sail:hex(dye.map(c=>c*tint)),emblem,
    marine:{left,projection,seal,dye,heads,depth,rail,nose,body},
    debug:{bx0,bx1,baseline,points,lower,details}}
}
