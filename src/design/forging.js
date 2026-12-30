import {random,min,max,mix} from '../mesh.js'
import {paper,immersion,noiseField} from './ship-timber.js'

// Four staggered copper sheets by six courses per repeat. The joints
// remain fixed as the oxide blooms across the peened surface. Copper
// and verdigris need separate metal responses, not a single colour tint.
export function copperCourses(plan,wear){
  const w=768,h=480,dx=w/4,dy=h/6
  const c=paper(w,h),base=c.createImageData(w,h)
  const rng=random(plan.seed^0x9183)
  const bloom=noiseField(rng,11,9),pits=noiseField(rng,104,72)
  const tone=Float32Array.from({length:24},()=>.91+.14*rng())
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const row=Math.floor(y/dy),shift=x+(row%2)*dx/2
    const column=Math.floor(shift/dx)%4
    const i=(y*w+x)*4,u=x/w,v=y/h
    const a=shift%dx,b=y%dy,edge=min(a,b,dx-a,dy-b)
    const grain=pits(u,v),drop=rng(),field=bloom(u,v)
    const oxidation=wear*min(1,max(0,(field*.6+grain*.27+drop*.13-.404)*3.14+max(0,1-edge/10)*.55))
    // Set flush copper tacks in two staggered edge rows, with a short
    // cast shadow. These are too small to warrant extra triangles.
    const nailY=min(Math.abs(b-7),Math.abs(dy-b-7))
    const nailX=Math.abs((a+(b<dy/2?0:12))%24-12)
    const nail=nailX*nailX+nailY*nailY
    const bevel=edge<1.1?.49:edge<2.8?(a<3||b<3?1.18:.76):1
    const light=tone[row*4+column]*bevel*(.85+.137*grain+.123*drop)*
      (nail<2.5?1.31:nail<6?.64:1)
    base.data[i]=light*mix(249-39*wear,57,oxidation)
    base.data[i+1]=light*mix(146-32*wear,137,oxidation)
    base.data[i+2]=light*mix(83-22*wear,122,oxidation)
    base.data[i+3]=255
  }
  c.putImageData(base,0,0)
  return c.canvas
}

// One sheet uses the full UV square on the armour belt. The underlying
// shell uses the same station-based unwrap as an unarmoured hull, with
// staggered seams and a tide mark derived from the actual waterline.
export function plateField(plan,wear,sections){
  const shell=!!sections,w=shell?1536:512,h=shell?480:256
  const c=paper(w,h),rng=random(plan.seed^(shell?0x36961:0x75f12))
  const tide=shell&&immersion(plan,sections)
  const rolls=noiseField(rng,shell?21:6,shell?9:4)
  const grain=noiseField(rng,shell?61:16,h)
  const base=c.createImageData(w,h)
  for(let x=0;x<w;x++){
    const u=x/w
    let level=1
    if(shell){
      const t=max(0,min(64,(u-.09375)*64/.8125)),i=min(63,Math.floor(t))
      level=1-.8*mix(tide[i],tide[i+1],t-i)
    }
    for(let y=0;y<h;y++){
      const v=y/h,j=(y*w+x)*4
      const salt=max(0,min(1,(v-level+.036)*13))
      const field=rolls(u,v)
      const value=195+field*30+grain(u,v)*15+rng()*14-57*salt-(shell?0:31*v)
      const patina=wear*max(0,.44-field)*72
      base.data[j]=value
      base.data[j+1]=value+4-patina
      base.data[j+2]=value+8-1.6*patina
      base.data[j+3]=255
    }
  }
  c.putImageData(base,0,0)
  const dx=shell?96:w,dy=shell?64:h
  for(let y=0;y<h;y+=dy){
    for(let x=(y/dy)%2?-dx/2:0;x<w;x+=dx){
      c.fillStyle='rgba(9,19,34,'+(rng()*.106)+')'
      c.fillRect(x,y,dx,dy)
      c.lineWidth=shell?2:5
      c.strokeStyle='#4f5862'
      c.strokeRect(x,y,dx,dy)
      c.lineWidth=shell?1:3
      c.strokeStyle='#f7fdff'
      const a=shell?2:5
      c.strokeRect(x+a,y+a,dx-2*a,dy-2*a)
      if(!shell){
        c.lineWidth=2
        c.strokeStyle='#788797'
        c.strokeRect(12,12,w-24,h-24)
      }
      const count=shell?4:9,r=shell?1.55:5
      for(let i=0;i<count;i++)for(const edge of [r*5,dy-r*5]){
        const cx=x+5*r+i*(dx-10*r)/(count-1),cy=y+edge
        c.fillStyle='#495261'
        c.beginPath();c.arc(cx,cy,r,0,2*Math.PI);c.fill()
        c.fillStyle='#faffff'
        c.beginPath();c.arc(cx,cy-.34*r,.71*r,0,2*Math.PI);c.fill()
      }
    }
  }
  return c.canvas
}
