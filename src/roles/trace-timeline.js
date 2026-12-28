// Replay time is deliberately independent of inference and CPU timing. Every
// step resolves into an accepted design token, loft station or mesh prefix.
import {partNames} from './construction-log.js'
export const chapters=['读入','构思','型线','船壳','甲板','装备','帆装','成品']
export const chapterTitle=['设计输入','结构设计','船体型线','铺设船壳','搭建甲板','艏艉与装备','桅帆与索具','成品预览']
export const seconds=[1.45,10.5,6.4,3.2,3.85,4.45,6.3,1.15]
export const resolveAt=.82
export const pad=x=>String(x).padStart(2,'0')
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
export function timeline({cuts,spans,total},choices,hasModelLog=false){
  const end=[0,0,0,0,cuts.deck??0,cuts.detail??cuts.rig,cuts.rig,total,total]
  const counts=[1,Math.max(1,choices)+Number(hasModelLog),65,...[3,4,5,6].map(i=>end[i+1]-end[i]),1]
  const parts=[]
  for(const s of spans){
    const part=s.detail??partNames[s.part]??s.part
    if(parts.at(-1)?.name===part)parts.at(-1).last+=s.count
    else parts.push({name:part,first:s.at,last:s.at+s.count})
  }
  function see(time){
    const stage=clamp(Math.floor(time),0,7)
    let t=clamp(time-stage,0,1)
    if(stage===1&&hasModelLog){
      const resolved=t>=resolveAt
      const step=resolved?counts[1]:Math.min(choices,1+Math.floor(t/resolveAt*choices))
      return {stage,t,n:0,step,count:counts[1],resolved}
    }
    if(stage===2){
      if(t<.5){
        const layer=Math.floor(t*8)
        return {stage,t,layer,n:0,step:layer+1,count:4}
      }
      t=t*2-1
    }
    const count=counts[stage]
    const step=count?Math.min(count,1+Math.floor(t*count)):0
    const n=stage<3?0:stage===7?total:end[stage]+step
    let at=-1
    if(n)at=parts.findIndex(p=>p.last>=n)
    return {stage,t,n,step,count,at,part:count?parts[at]:null}
  }
  // Use bin centres so each integer face index is reachable despite floating
  // point rounding, including both sides of every chapter boundary.
  function position(stage,step){
    const count=counts[stage]
    if(stage===1&&hasModelLog){
      if(step>choices)return 1+(1+resolveAt)*.5
      return 1+(clamp(step,1,choices)-.5)*resolveAt/choices
    }
    const fraction=count?(clamp(step,1,count)-.5)/count:0
    return stage===2?2.5+fraction/2:stage+fraction
  }
  function seekFace(n){
    const v=clamp(n,1,total)
    const i=[3,4,5,6].find(j=>end[j+1]>=v)
    return position(i,v-end[i])
  }
  function move(time,direction,fine=false){
    const {stage,n,step,count,layer}=see(time)
    if(layer!=null){
      const next=layer+direction
      if(next<0)return position(1,counts[1])
      if(next>3)return position(2,1)
      return 2+(next+.5)/8
    }
    if(stage===2&&step===1&&direction<0)return 2.4375
    if(stage>=3&&stage<=6&&count){
      if(fine)return seekFace(n+direction)
      // A normal step is one primitive write. The precision controls can
      // step individual triangles within a single sail or hull patch.
      const span=spans.find(s=>s.at+s.count>=n)
      if(direction>0&&n===total)return 8
      if(direction<0&&n===1)return position(2,65)
      return seekFace(direction<0?span.at:Math.min(total,span.at+span.count+1))
    }
    if(direction>0){
      if(step<count)return position(stage,step+1)
      return stage===7?8:stage+1
    }
    if(step>1)return position(stage,step-1)
    if(!stage)return 0
    return position(stage-1,counts[stage-1])
  }
  return {see,move,seekFace,position,parts,counts,end}
}
export function advance(time,delta){
  while(delta>0&&time<8){
    const stage=Math.floor(time),left=(stage+1-time)*seconds[stage]
    if(delta>=left){delta-=left;time=stage+1}
    else return time+delta/seconds[stage]
  }
  return time
}
