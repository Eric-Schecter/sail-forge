// Engravings can contain a dense horizontal strip of water. Look for
// the same contrast transition on both flanks. Only use it when the
// central band is continuous and encloses the measured spars.
import {clip} from '../design/schema.js'
const {round,floor,min,max,abs}=Math
const median=a=>a.slice().sort((x,y)=>x-y)[floor(a.length/2)]

function waters({gray,w,h}){
  const lanes=42,width=w/lanes,zone=round(h*.023)
  const table=new Float32Array((h+1)*lanes)
  for(let y=0;y<h;y++){
    const k=lanes*(y+1)
    for(let j=0;j<lanes;j++)table[k+j]=table[k+j-lanes]
    for(let x=0;x<w;x++)table[k+floor(x/width)]+=(1-gray[y*w+x]/255)/width
  }
  function sample(y,j,n=zone){
    return (table[min(h,y+n)*lanes+j]-table[y*lanes+j])/n
  }
  const side=(y,offset)=>{
    let sum=0
    for(let j=offset;j<offset+8;j++){
      const a=sample(y-zone,j)
      const b=min(sample(y,j),sample(y+zone,j)*1.2)
      sum+=max(0,b-a-.09)
    }
    return sum/8
  }
  let best
  for(let y=floor(h*.48);y<h-zone*2;y++){
    const a=side(y,2),b=side(y,32)
    const score=min(a,b)+.2*max(a,b)
    if(!best||best.score<score)best={y,a,b,score}
  }
  if(!best)return
  const {y}=best
  const from=max(0,round(y-.084*w)),height=y-from
  const dark=Array.from({length:lanes},(_,i)=>sample(from,i,height))
  return {y:best.y,dark,strength:best.score,support:min(best.a,best.b)}
}

export function paperHull(frame,profile,strokes,reading){
  const m=profile.debug
  const {gray,w,h}=frame
  const row=waters(frame),details=m.details
  if(!row||!details.length||strokes||!reading)return
  const stubs=details.every(p=>p.mast.stump)
  const atSea=row.y>=m.rail-h*.026&&row.support>.048&&row.strength>.13
  let left=m.bx0,right=m.bx1
  let rail=stubs?details[floor(details.length/2)].railAt:m.rail
  let bottom=m.bottom
  if(atSea){
    let bands=[]
    for(let i=0;i<row.dark.length;i++){
      if(row.dark[i]<.31)continue
      if(!bands.length||bands.at(-1).hi<i-1)bands.push({lo:i,hi:i})
      else bands.at(-1).hi=i
    }
    const strip=bands.sort((a,b)=>b.hi-b.lo-a.hi+a.lo)[0]
    if(strip&&strip.hi-strip.lo>=.41*row.dark.length){
      const unit=w/row.dark.length
      const lo=round((strip.lo-.2)*unit),hi=round((strip.hi+1.25)*unit)
      if(details.every(p=>p.x>lo&&p.x<hi)){
        left=max(0,lo);right=min(w-1,hi)
      }
    }
    bottom=min(row.y+round((right-left)*.047),m.bottom)
  }
  const L0=m.bx1-m.bx0
  if(!stubs&&(!atSea||right-left>L0*.90)||bottom<rail+.027*w)return
  const L=right-left
  const count=31
  const points=[]
  for(let i=0;i<count;i++){
    const x=round(left+(i+.5)/count*L)
    const r=round(.019*L)
    const start=max(0,round(rail-(stubs?.45:.14)*L))
    const end=min(bottom,round(rail+(stubs?.21:.08)*L))
    let hit=0,first
    for(let y=start;y<end;y++){
      let dark=0
      for(let u=max(0,x-r);u<=min(w-1,x+r);u++)if(gray[y*w+u]<155)dark++
      if(dark>(2*r+1)*(stubs?.58:.50)){
        if(!hit)first=y
        hit++
        if(hit>=max(2,L*.006))break
      }else hit=max(0,hit-1)
    }
    points.push(first??rail)
  }
  const rim=points.map((y,i)=>median(points.slice(max(0,i-2),i+3)))
  const house=median(rim.slice(1,7)),front=median(rim.slice(-7,-1))
  if(stubs)rail=round(rail*.55+median(rim.slice(13,18))*.45)
  if(stubs){
    // A strongly receding deck can place the first post higher in the
    // picture than the roof behind it. Use the deck break too.
    const fall=details.at(-1).railAt-details[0].railAt
    if(fall>L*.14)rail=round(min(rail+L*.11,max(rail,details.at(-1).railAt-L*.02)))
  }
  const occluded=!stubs&&rim.filter(v=>v<rail-.12*L).length>rim.length*.40
  const slope=occluded?0:max(0,(rail-house)/L)
  const visible=max(0,(bottom-rail)/L)
  // Draught, beam and physical length cannot be measured from a
  // perspective plate. Restrict the estimated beam to hull-like ratios.
  const aspect=clip(.84/max(.145,visible+(stubs?0:.062)),2.84,5.42)
  const rise=clip((visible-.175)*380,-32,58)
  const aft=clip(round((slope-.018)*aspect*108),0,38)
  const forward=occluded?0:clip(round((rail-front)/L*aspect*92-6),0,18)
  profile.aspect=aspect
  profile.mid=rise
  profile.draft=rise*.71
  profile.entry=clip((visible-.18)*493,-73,72)
  if(stubs||!occluded){
    profile.forward=forward
    profile.raised=max(aft,round(profile.raised*.66))
    profile.tail=clip(profile.raised*2.5-28,-65,70)
    profile.stern=clip(profile.raised*3.7-43,-79,77)
    if(profile.raised>23)profile.ornate=2
  }
  const waterline=atSea?row.y:null
  reading.envelope={left,right,rail,bottom,waterline,obscured:occluded}
  m.bx0=left;m.bx1=right;m.rail=rail;m.bottom=bottom
  const topY=round(rail-L*slope)
  m.points=rim.map((v,i)=>{
    const t=(i+.5)/rim.length
    if(stubs)return clip(v,round(rail-.30*L),round(rail+.10*L))
    if(occluded)return rail
    const line=rail-(rail-topY)*max(0,1-t*3)
    return round(clip(v,line-.046*L,line+.056*L))
  })
  const edge=waterline?max(waterline,rail+4):bottom
  m.lower=rim.map((_,i)=>round(edge-max(0,abs(i/30-.5)-.34)**2*19*max(edge-rail,0)))
  for(const p of details){
    const q=p.mast
    q.x=clip(round((.72*p.x+.28*p.x1-left)/L*100),9,90)
    if(stubs)continue
    q.h=clip(round((p.railAt-p.tip)/L*100),35,117)
    q.w=clip(round(q.w*L0/L),18,55)
  }
  return true
}
