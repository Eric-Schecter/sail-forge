import {vec,mix,min,max,sample} from '../mesh.js'
import {immersion} from './ship-timber.js'

const sides=[-1,1]
const clamp=x=>min(1,max(0,x))

function beltLimit(d,{section,aft,forecastle}){
  const a=max(.146,aft+.018),b=min(.845,forecastle-.015)
  // A galleass has a second, low gallery. Leave space below the gallery
  // knees, which join the shell 0.51 below each pivot. Light galleys carry
  // the sweeps above the rail and can take the full-height strake.
  const gallery=d.bulwark&&d.oars
  const pins=gallery&&max(.92,min(1.84,min(...sample(36,u=>section(mix(a,b,u))[1]))-.58))
  return t=>{
    const [,rise,draft]=section(t)
    if(d.guns===3)return (draft+.047*rise)/(rise+draft)
    const top=d.shields?max(.35,min(.773,1-.73/(rise+draft))):.773
    if(!gallery)return top
    const bank=min(.754,max(.35,(pins-.69+draft)/(rise+draft)))
    return mix(top,min(top,bank),clamp((min(t-a,b-t)+.096)/.085))
  }
}

// Follow the actual raked hull. Each sheet spans four intervals of the
// underlying 64-station grid. The outside faces, folded returns, pressed
// edges and vertical butt straps are separate surfaces with hard corners.
export function armorBelt(shop,{armor,deck:d,finish},hull){
  const {grid,rod}=shop
  const {skin,section}=hull
  const high=beltLimit(d,hull)
  const coverage=finish?.coverage==null?null:clamp(finish.coverage*.01)
  const gaugeScale=finish?.thickness==null?1:.49+1.06*clamp(finish.thickness*.01)
  const ribScale=Math.sqrt(gaugeScale)
  const thick=(armor==='steel'?.179:.135)*gaugeScale
  const gauge=t=>thick*min(1,.55+8*min(t,1-t))
  // Short belts start amidships. Complete sheets meet at stations, while
  // the lower rim progresses continuously towards the turn of the bilge.
  const n=coverage==null?15:3+Math.round(12*coverage)
  const step=4/64,first=(1-n*step)/2
  const bottom=top=>coverage==null?min(.382,top-.194):
    max(.125,top-(.174+.375*coverage)*min(1,top/.71))
  for(const s of sides){
    shop.note?.((s<0?'左':'右')+'舷装甲带与铆接加强肋')
    const face=(t,v,r=0)=>{
      const top=high(t),low=bottom(top)
      return skin(t,mix(low,top,v),s,gauge(t)+r)
    }
    const inside=(t,v)=>face(t,v,-gauge(t)-.014)
    for(let i=0;i<n;i++){
      const t=u=>first+(i+u)*step
      grid('armor',4,9,(u,v)=>[face(t(u),v),u,v,.77+.23*v],s<0)
      for(const edge of [0,1])grid('steel',4,1,(u,f)=>
        inside(t(u),edge).lerp(face(t(u),edge),f),s*(1-2*edge)<0)
      if(i===0||i===n-1){
        const end=t(i?1:0)
        grid('armor',1,9,(u,v)=>inside(end,v).lerp(face(end,v),u),i?s>0:s<0)
      }
    }
    for(const h of [0,1]){
      // A rolled flange stands proud of the plate. Silver above, dark
      // steel at the waterline. Inboard ends turn into the outer surface.
      grid(h?'steel':'armor',n*4,3,(u,v)=>{
        const t=first+n*step*u
        return face(t,h?1.012-.098*v:.098*v-.012,ribScale*(v>.1&&v<.9?.057:-.027))
      },h?s>0:s<0)
    }
    for(let i=0;i<=n;i++){
      const t=first+step*i+ribScale*(i===0?.144:i===n?-.144:0)/32
      const width=ribScale*(i%3===0?.116:.081)/32
      // The ribs turn down into the plate on either edge. Do not put a
      // line of rivet heads behind projecting gun port lids.
      grid('steel',3,7,(u,v)=>face(t+(2*u-1)*width,.039+.915*v,ribScale*(u>.1&&u<.9?.053:-.034)),s<0)
      const count=d.guns&&!d.bulwark?2:i%3===0?5:3
      for(let j=0;j<count;j++){
        const v=mix(.134,.868,j/(count-1))
        const r=min(.057,.023*(section(t)[1]+section(t)[2]))*ribScale
        rod(d.decor?'gold':'armor',face(t,v,.027*ribScale),face(t,v,.089*ribScale),r,6,r*.72)
      }
    }
  }
  // Keep the timber sockets where the shorter belt does not reach a gun.
  return t=>t<first-.019||t>1-first+.019?0:gauge(t)
}

// Copper sheathing consists of thin overlapping courses. Wrap each end
// against the existing crowned closure and keep the last edge below the
// lowest gunport sill. The crown of the lining follows the static waterline
// at all 65 stations rather than a constant fraction of the gunwale.
export function copperBottom(shop,plan,sections,hull){
  const {grid}=shop,{skin,endFace}=hull,d=plan.deck
  const coverage=clamp((plan.finish?.coverage??68)*.01)
  const thickness=clamp((plan.finish?.thickness??38)*.01)
  const gauge=.027+.077*thickness
  const limit=beltLimit(d,hull)
  const tide=immersion(plan,sections)
  const rim=tide.map((water,i)=>{
    const t=i/64
    let top=min(limit(t)-.026,.735,max(.237,water*1.16+.156))
    if(!d.bulwark&&d.guns){
      // Match the lower row's scaled socket, with a small margin below it.
      // Interpolate within this safe range; clamping after interpolation
      // would give nearly every two-deck ship the same lining height.
      const [,rise,draft]=hull.section(t),depth=rise+draft
      const size=min(1,depth*(d.guns===2?.187:.29))
      const sill=d.guns===3?water+.045*(1-water):(d.guns===2?.564:.708)-(.44*size+.09)/depth
      top=min(top,max(.25,sill))
    }
    const low=max(.141,min(water*.64+.02,.69*top))
    const ease=.21+.6*clamp((water+.19-top)/.14)
    return mix(low,top,coverage*(1+ease*(1-coverage)))
  })
  const level=(t,v)=>{
    const a=t*64,i=min(63,Math.floor(a))
    return mix(.033,mix(rim[i],rim[i+1],a-i),v)
  }
  // Reuse the exact linear spans between adjacent shell rows to keep
  // the foil flush even near the sharp turn at the keel.
  const at=(t,v,s,r=gauge)=>{
    const a=level(t,v)*32,k=Math.floor(a)
    return skin(t,k/32,s,r).lerp(skin(t,(k+1)/32,s,r),a-k)
  }
  for(const s of sides){
    shop.note?.((s<0?'左':'右')+'舷包铜板与水线包边')
    grid('armor',64,22,(t,v)=>{
      const p=at(t,v,s)
      return [p,t*8,p.y*.31+.579,.83+.17*v]
    },s<0)
    grid('steel',64,1,(t,r)=>at(t,0,s,mix(-.014,gauge,r)),s<0)
    grid('steel',64,3,(t,u)=>at(t,1-.049*u,s,
      u<.2?-.011:u>.8?gauge-.006:gauge+.028),s>0)
  }
  shop.note?.('铜皮转角与封板')
  for(const t of [0,1]){
    const sign=t?1:-1
    const cap=(q,v,r)=>{
      const a=level(t,v)*32,k=Math.floor(a)
      const p=endFace(t,k/32,q).lerp(endFace(t,(k+1)/32,q),a-k)
      return p.add(vec(sign*(1-q*q)*r,0,q*r))
    }
    grid('armor',12,22,(u,v)=>{
      const p=cap(2*u-1,v,gauge)
      return [p,p.z*.25,p.y*.31+.579,.83+.17*v]
    },!!t)
    for(const h of [0,1])grid('steel',12,1,(u,f)=>cap(2*u-1,h,mix(-.009,gauge,f)),h?!t:!!t)
  }
}

// A forged, wedge-shaped shoe wraps the terminal of the existing timber
// spur, below the carving saddle. Polished bevels converge at a short flat
// cutting edge, leaving a finite end face instead of collapsed triangles.
export function armoredBeak({grid,tube,rod,note},d,floor,thickness){
  const reach=d.ram*.32
  const x=16+reach,y=max(floor(.932)+.665,floor(1)+.118*reach+.43)+.24
  const mass=thickness==null?1:.887+.401*clamp(thickness*.01)
  const length=min(2.61,.48+.143*reach)*mass
  const collar=min(1.58,(reach+2.2)*.335)
  // x offset, bottom, crown and half breadth
  const stations=[[-collar,-.42,-.12,.26],[-.39*collar,-.75,.274,.519],
    [-.096,-.91,.512,.632],[.12,-.947,.513,.641],[length*.47,-.69,.23,.411],
    [length,-.37,-.232,.047]]
  const bevel=[[0,.112],[.22,.73],[.63,1],[.893,.86],[1,.51]]
  const point=(i,k,s)=>{
    const [dx,low,top,w]=stations[i],[v,q]=bevel[k]
    return vec(x+dx,y+mix(low*mass,top,v),s*w*q*mass)
  }
  const last=stations.length-1
  note?.('艏冲角锻钢刃与铆接护颊')
  for(const s of sides){
    for(let k=0;k<4;k++)grid(k===1||k===2?'armor':'steel',last,1,(u,v,i,j)=>point(i,k+j,s),s<0)
    // A raised arris catches the light along each cheek.
    tube(d.decor?'gold':'steel',sample(last,(_,i)=>point(i,2,s)),.049,6,.019)
    tube('steel',sample(4,(_,k)=>point(2,k,s)),.063,6)
    for(const k of [1,2,3])rod(d.decor?'gold':'armor',
      point(2,k,s),point(2,k,s).add(vec(0,0,.103*s)),.073,6,.046)
  }
  for(const k of [0,4])grid('steel',last,1,(u,v,i)=>point(i,k,2*v-1),k===4)
  for(const i of [0,last])grid('steel',1,4,(u,v,_,k)=>point(i,k,2*u-1),i===last)
}
