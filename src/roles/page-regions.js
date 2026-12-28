// Spatial segmentation for full-page line art. Predictions live on a
// coarse image grid and never contain type names or preset plans.
import {pageBytes,pageNet} from './page-conv.js'
const {abs,floor,max,min,round,sqrt}=Math
const short=v=>round(v*1000)/1000
const percentile=(values,t=.5)=>values.slice().sort((a,b)=>a-b)[floor((values.length-1)*t)]
const mean=items=>items.reduce((a,b)=>a+b,0)/max(1,items.length)

export function detector(model){
  const run=pageNet(model)
  const {width,height}=model
  // Two directions expose any left- or right-facing bias in the filters.
  return (frame,{turns=4}={})=>{
    const w=width/2,h=height/2,d=model.labels.length
    const data=new Float32Array(w*h*d)
    for(let i=0;i<turns;i++){
      const flip=!!(i%2),pad=i>=2?4:0
      const sample=run(pageBytes(frame,width,height,flip,pad))
      for(let y=0,p=0;y<h;y++)for(let x=0;x<w;x++){
        const a=pad/2+((flip?w-1-x:x)+.5)*(w-pad)/w-.5
        const b=pad/2+(y+.5)*(h-pad)/h-.5
        const u=floor(a),v=floor(b),du=a-u,dv=b-v
        for(let k=0;k<d;k++,p++){
          const pos=(v*w+u)*d+k
          const tap=(z)=>sample.data[z]*(1-du)+(du?sample.data[z+d]*du:0)
          data[p]+=(tap(pos)*(1-dv)+(dv?tap(pos+w*d)*dv:0))/turns
        }
      }
    }
    return {w,h,d,data,width:frame.w,height:frame.h}
  }
}

// Score the whole shaft joining each candidate tip and heel. A vertical
// border, flagstaff or rope can have a strong response at just one end.
export function lines(grid){
  const {w,h,data,d}=grid
  const value=(x,y,c)=>x<0||x>=w||y<0||y>=h?0:data[(y*w+x)*d+c]
  function peaks(c){
    const list=[]
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const v=value(x,y,c)
      if(v<.115)continue
      let s=0,a=0,b=0,top=true
      for(let j=y-1;j<=y+1;j++)for(let i=x-1;i<=x+1;i++){
        const u=value(i,j,c)
        if(u>v)top=false
        s+=u;a+=i*u;b+=j*u
      }
      if(top)list.push({x:a/s,y:b/s,p:v})
    }
    return list.sort((a,b)=>b.p-a.p).slice(0,20)
  }
  const tips=peaks(2),feet=peaks(3),candidates=[]
  for(const a of tips)for(const b of feet){
    const H=b.y-a.y,L=b.x-a.x
    if(H<1.85||abs(L)>1.55+H*.29)continue
    const body=[],post=[],fabric=[]
    const margin=max(2,round(H*.24))
    for(let y=round(a.y);y<=round(b.y);y++){
      const x=round(a.x+L*(y-a.y)/H)
      body.push(max(value(x,y,1),value(x-1,y,1)*.95,value(x+1,y,1)*.95))
      post.push(max(value(x,y,6),value(x-1,y,6)*.95,value(x+1,y,6)*.95))
      for(let j=x-margin;j<=x+margin;j++)fabric.push(value(j,y,4))
    }
    const spine=mean(body),stump=mean(post)
    const weight=sqrt(a.p*b.p)*(.19+.81*spine)
    const quality=.84*weight+.16*percentile(body,.24)
    candidates.push({tx:short(a.x),ty:short(a.y),x:short(b.x),y:short(b.y),tip:short(a.p),foot:short(b.p),
      strength:short(quality),spine:short(spine),stump:short(stump),fabric:short(mean(fabric))})
  }
  return candidates.sort((a,b)=>b.strength-a.strength)
}

export function outline(grid){
  const {w,h,data,d}=grid
  const total=[0,0,0,0,0,0,0],hard=total.slice(),peak=total.slice()
  const columns=[],bank=[]
  for(let x=0;x<w;x++){
    let start=h,end=-1,power=0
    for(let y=0;y<h;y++){
      const i=(y*w+x)*d
      for(let k=0;k<d;k++){
        const v=data[i+k]
        total[k]+=v
        if(v>.5)hard[k]++
        peak[k]=max(v,peak[k])
      }
      if(data[i]>.48){start=min(start,y);end=max(end,y)}
      if(data[i+5]>.42)power+=data[i+5]
    }
    if(end>start)columns.push({x,start,end})
    if(power>1)bank.push(x)
  }
  const count=columns.length
  const top=(a,b)=>percentile(columns.slice(floor(a*count),Math.ceil(b*count)).map(c=>c.start))
  const region=count>13?{left:columns[0].x,right:columns.at(-1).x,rail:top(.32,.68),aft:top(.03,.20),fore:top(.80,.97),
    base:percentile(columns.map(c=>c.end),.70)}:null
  return {total:total.map(short),hard,peak:peak.map(short),region,bank:bank.length?{lo:bank[0],hi:bank.at(-1),n:bank.length}:undefined}
}
export function selectPoles(list,width,cut=.30){
  const selected=[]
  for(const p of list){
    if(p.strength<cut||selected.length===5)break
    if(p.spine<.32)continue
    if(selected.some(q=>abs(p.tx-q.tx)<width*.065||abs(p.x-q.x)<width*.085))continue
    selected.push(p)
  }
  return selected.sort((a,b)=>a.x-b.x)
}
