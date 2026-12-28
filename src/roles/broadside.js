// Test for rows of periodically spaced, dark openings with timber on
// both sides. Reject diagonal shafts below the rowing gallery, and do
// not infer a second deck from the lower edge of the same row.
import {clip} from '../design/schema.js'
const {max,min,round,floor,abs}=Math

export function broadside({gray,w,h},m,strokes){
  if(strokes?.condensed)return
  const {bx0,bx1,rail,bottom}=m,L=bx1-bx0
  const S=w+1,table=new Float64Array((w+1)*(h+1))
  for(let y=1;y<=h;y++){
    let row=0
    for(let x=1;x<=w;x++){
      row+=gray[(y-1)*w+x-1]
      table[y*S+x]=table[(y-1)*S+x]+row
    }
  }
  function mean(x,y,r){
    const a=(y-r)*S,b=(y+r+1)*S,d=x-r,e=x+r+1
    return (table[a+d]+table[b+e]-table[a+e]-table[b+d])/(2*r+1)**2
  }
  const rows=[]
  const center=(bx0+bx1)/2
  const low=max(1,round(rail-.01*L)),high=min(h-1,bottom,round(rail+.17*L))
  const segs=[]
  for(const ratio of [.006,.009,.012,.016]){
    const r=max(3,round(ratio*L))
    const inside=[round(bx0+.065*L),round(bx1-.065*L)]
    const reach=Math.ceil(r*2.3)
    const bands=Array.from({length:w},()=>[])
    for(let x=inside[0];x<=inside[1];x+=2){
      for(let y=low;y<=high;y+=2){
        if(y<reach+r||y>=h-reach-r)continue
        const d=mean(x,y,r)
        if(d>95||strokes&&y>=strokes.y-r*2)continue
        const l=mean(x-reach,y,r)-d,R=mean(x+reach,y,r)-d
        if(min(l,R)<21||d+(l+R)/2>211)continue
        const a=mean(x,y-reach,r)-d,b=mean(x,y+reach,r)-d
        if(a+b<16||min(a,b)<-32)continue
        const score=(min(l,R)*2+l+R+.55*(a+b))/4
        if(score>43)bands[x].push({x,y,score})
      }
    }
    for(let y=low;y<high;y+=3)for(let t=-6;t<=6;t++){
      const hits=[],slope=t*.025
      for(let x=inside[0];x<=inside[1];x+=2){
        for(const p of bands[x]){
          const dy=abs(p.y-y-(x-center)*slope)
          if(dy>r*1.3)continue
          const strength=p.score*(1-.2*dy/r)
          const last=hits.at(-1)
          if(last&&x-last.x<max(4*r,.029*L)){
            if(strength<=last.strength)continue
            hits.pop()
          }
          hits.push({...p,strength})
        }
      }
      if(hits.length<6)continue
      const dist=hits.slice(1).map((v,i)=>v.x-hits[i].x).sort((a,b)=>a-b)
      const pitch=dist[floor(dist.length/2)]
      if(pitch<.034*L||pitch>.11*L)continue
      if(y-rail<L*.013||dist.filter(gap=>abs(gap/pitch-1)<.22).length<dist.length*.72)continue
      const left=hits[0].x,right=hits.at(-1).x
      // A dense cluster of carved windows at a transom can look like
      // rectangular ports. Require a row across midships, without big gaps.
      if(right-left<.3*L||right<center+.01*L||left>center-.01*L||
        right-left>1.38*pitch*(hits.length-1))continue
      const total=hits.reduce((z,p)=>z+p.strength,0)
      if(total<495||total/hits.length<54)continue
      if(pitch<.047*L&&(hits.length<8||total<625))continue
      rows.push({y,r,slope,pitch,total:round(total),left,right,count:hits.length})
    }
  }
  rows.sort((a,b)=>b.total-a.total)
  for(const v of rows){
    if(segs.length){
      const main=segs[0]
      if(abs(v.y-main.y)<min(L*.035,v.pitch*.59)||abs(v.slope-main.slope)>.09||abs(v.pitch/main.pitch-1)>.23)continue
    }
    segs.push(v)
    if(segs.length===2)break
  }
  if(!segs.length)return
  const rise=[]
  const radius=max(3,round(.018*L))
  for(let x=round(bx0+.06*L);x<bx0+.2*L;x+=3){
    for(let y=max(radius,round(rail-L*.205));y<=rail;y+=3){
      if(mean(x,y,radius)>128)continue
      rise.push(rail-y+radius)
      break
    }
  }
  rise.sort((a,b)=>a-b)
  const head=rise[floor(rise.length/2)]||0
  return {rows:segs,rise:round(clip(100*head/L*3.8,0,38))}
}
