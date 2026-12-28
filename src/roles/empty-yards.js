// Identify several empty yards even when crowded rigging interrupts a
// stroke. Test for a narrow dark ridge against the paper on *both* sides
// and accumulate over gaps. Only run on unspread, full length masts.
import {clip} from '../design/schema.js'
const {min,max,round,abs}=Math

function yardLines({w,h,gray},p,{bx0,bx1,rail}){
  const H=rail-p.tip,L=bx1-bx0,step=max(3,round(L*.006)),dist=round(min(.21*L,.47*H))
  const width=max(6,round(.033*H)),peaks=[]
  const field=new Float32Array(w*h)
  for(let y=max(step,p.tip);y<min(h-step,rail);y++)for(let x=max(0,p.x-dist-40);x<min(w,p.x+dist+40);x++){
    const j=y*w+x,dark=min(gray[j],gray[j-w]+24,gray[j+w]+24)
    field[j]=max(0,min(1,(min(gray[j-step*w],gray[j+step*w])-dark)/175))
  }
  for(let y=p.tip+round(.085*H);y<rail-.22*H;y++){
    const centre=round(p.x+(p.x1-p.x)*(rail-y)/H)
    let leader
    for(let k=-31;k<=31;k++){
      const slope=k/54
      let lo=dist,hi=0,both=dist,total=0
      for(const sign of [-1,1]){
        let q=0,span=0,power=0
        for(let j=width;j<=dist;j++){
          const x=centre+sign*j,u=y+round(slope*sign*j)
          if(x<1||x>=w-1||u>=rail||u<=p.tip)break
          const e=field[u*w+x]
          q+=e
          const level=q-.29*(j-width)
          if(level>power){power=level;span=j}
        }
        lo=min(lo,span);hi=max(hi,span)
        both=min(both,power);total+=power
      }
      if(lo<.063*H||hi>lo*2.25)continue
      const score=(both+.16*total)*1000/H
      if(!leader||leader.score<score)leader={y,lo,hi,score,slope}
    }
    if(leader&&leader.score>22)peaks.push(leader)
  }
  const found=[]
  for(const k of peaks.sort((a,b)=>b.score-a.score)){
    if(found.some(p=>abs(p.y-k.y)<H*.079))continue
    found.push(k)
  }
  return found
}

export function yardStack(frame,p,m){
  const runs=yardLines(frame,p,m)
  if(runs.length<2)return
  const H=m.rail-p.tip,L=m.bx1-m.bx0
  const level=v=>round(100*(m.rail-v.y)/H)
  const tilt=v=>round(-Math.atan(v.slope)*180/Math.PI)
  const group=runs.filter(v=>abs(v.slope-runs[0].slope)<.23)
    .sort((a,b)=>b.score-a.score).slice(0,4).sort((a,b)=>a.y-b.y)
  const main=group.find(v=>level(v)>=36&&level(v)<=86)
  if(group.length<2||!main)return
  const span=v=>v.lo+v.hi
  const others=group.filter(v=>v!==main).map(v=>({
    level:level(v),tilt:tilt(v),percent:clip(round(span(v)/span(main)*100),52,190)
  }))
  const width=clip(round(100*span(main)/(.62*L)),14,59)
  return {width,yard:{level:level(main),tilt:tilt(main),others}}
}
