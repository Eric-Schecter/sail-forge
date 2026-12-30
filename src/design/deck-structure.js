import {vec,mix,sample,PI,sin,abs,min,max} from '../mesh.js'

const X=t=>32*t-16
const signs=[-1,1]

// The hull is already lofted. Fit each deck break between mast partners
// and keep enough space at the foot of a stair for an actual landing.
export function arrangeDeck(plan,deck,width,B){
  const d=plan.deck,masts=plan.rig.masts.map(m=>m.x*.01)
  const rowing=d.oars>0&&!d.bulwark&&!d.guns&&!d.cargo
  const oriental=!!d.lattice||plan.rig.masts.some(m=>m.sail==='lug')
  const armed=d.outfit==='war'||d.guns>0
  const raised=d.raised*B*.01
  const bowRise=d.forward?max(.52,d.forward*B*.01)*(armed&&!d.bulwark?1.6:1):0
  function station(prefer,low,high,requirement,spacing=.023){
    let best,score=-Infinity
    for(let i=0;i<=64;i++){
      const t=mix(low,high,i/64)
      const free=min(...masts.map(x=>abs(x-t)),spacing)
      const value=free*15-abs(t-prefer)-.35*max(0,requirement-width(t))
      if(value>score){best=t;score=value}
    }
    return best
  }
  const a=d.aft*.01,b=1-d.fore*.01
  const aft=raised?station(a,max(.09,a-.035),min(.37,a+.039),1.42):a
  const forecastle=bowRise?station(b,max(.71,b-.094),min(.93,b+.023),1.48):b
  // Where two flights will fit, carry a lower quarterdeck forward of the
  // poop. Reserve the full-height aft face for the existing window gallery.
  const divide=raised>=1.86&&aft>.16&&!d.bulwark
  const rear=divide?station(aft*.58,max(.075,aft*.41),aft-.065,1.25):aft
  const lower=divide?raised*(.52+.06*d.gallery):raised
  const ledges=[]
  if(raised){
    ledges.push({a:0,b:rear,h:raised,base:divide?lower:0})
    if(divide)ledges.push({a:rear,b:aft,h:lower,base:0})
  }
  if(bowRise)ledges.push({a:forecastle,b:1,h:bowRise,base:0,fore:true})
  const lift=t=>t<rear?raised:t<aft?lower:t>forecastle?bowRise:0
  const floor=t=>deck(t)+lift(t)
  // Let the forecastle overhang on knees, even when the stem tapers
  // down to a single timber. Bring the cap back to the actual stemhead.
  const flare=bowRise&&!d.bulwark?min(.79,.23+.24*bowRise+(armed?.17:0)):0
  const breadth=t=>width(t)+(t>=forecastle?flare*(1-.96*((t-forecastle)/(1-forecastle))**2):0)
  const stairs=[],keepClear=[]
  for(const ledge of ledges){
    const {fore,h,base}=ledge,edge=fore?forecastle:ledge.b,dir=fore?-1:1
    const run=min(.82*(h-base)+.24,fore||!base?3.38:(aft-edge)*32-.39)
    const end=edge+dir*run/32
    const lane=min(width(edge),width(end),width((edge+end)/2))-.125
    const obstructed=masts.some(x=>x>min(edge,end)-.021&&x<max(edge,end)+.021)
    const paired=lane>1.61&&h-base>.93&&!fore
    const half=min(.47,lane*(paired?.234:obstructed?.265:.44))
    if(half<.16||obstructed&&lane<.96)continue
    const c=paired||obstructed?lane-half-.034:0
    const count=max(2,Math.ceil((deck(edge)+h-deck(end)-base)/.26))
    const span=paired?signs:[1]
    for(const sign of span)stairs.push({edge,end,h,base,z:c*sign,half,count,rail:fore&&armed?.82:.66})
    if(c<half+.5)keepClear.push([min(edge,end)*100-1.6,max(edge,end)*100+1.6])
  }
  const aftLimit=max(aft,...stairs.filter(s=>s.edge===aft).map(s=>s.end))
  const foreLimit=min(forecastle,...stairs.filter(s=>s.edge===forecastle).map(s=>s.end))
  return {d,deck,width,breadth,masts,raised,bowRise,aft,forecastle,floor,rowing,armed,oriental,
    ledges,stairs,keepClear,rear,lower,aftLimit,foreLimit}
}

function climb(shop,s,deck){
  const {edge,end,h,base,z,half,count}=s
  const y0=deck(end)+base,y1=deck(edge)+h
  const at=(u,w,y=0)=>vec(X(mix(end,edge,u)),mix(y0,y1,u)+y,z+w)
  const tread=abs(X(end)-X(edge))/count
  shop.note?.('登舷踏步')
  for(let i=1;i<=count;i++){
    const p=at((i-.5)/count,0,(y1-y0)/count*.5-.059)
    shop.box('oak',p,tread+.033,.117,half*2)
  }
  shop.note?.('舷梯扶手与斜梁')
  for(const sign of signs){
    const w=sign*(half-.024)
    shop.rod('walnut',at(0,w),at(1,w,-.042),.076,7)
    for(let j=0;j<=2;j++)shop.rod('oak',at(j/2,w),at(j/2,w,mix(.52,s.rail,j/2)),.038,6)
    shop.rod('brass',at(0,w,.52),at(1,w,s.rail),.046,6)
  }
}

function bulkhead(shop,layout,ledge){
  const {deck,width,stairs,oriental}=layout
  const {fore,h,base}=ledge,edge=fore?ledge.a:ledge.b
  const dir=fore?-1:1,w=width(edge),height=h-base
  const at=(z,v,d=0)=>vec(X(edge)+dir*d,deck(edge)+base+v,z)
  shop.box('walnut',at(0,height*.5),.098,height,w*2)
  const flights=stairs.filter(s=>s.edge===edge).sort((a,b)=>a.z-b.z)
  const outer=fore?layout.breadth(edge):w
  // The cross rail returns into the side rails. Leave a real gap at each
  // stair head, including an off-centre flight passing a mast.
  const top=fore&&layout.armed?.82:.66
  let left=-outer
  for(const flight of [...flights,{z:outer,half:0}]){
    const right=flight.z-flight.half
    if(right-left>.18){
      const spans=Math.ceil((right-left)/.73)
      for(let i=1;i<spans;i++){
        const z=mix(left,right,i/spans)
        shop.rod(oriental?'red':'walnut',at(z,height),at(z,height+top),.046,7)
        if(i%2===1)shop.bead('brass',at(z,height+top),.071)
      }
      for(const y of [.42*top,top])
        shop.rod(y===top?'brass':'oak',at(left,height+y),at(right,height+y),.056,7)
    }
    left=flight.z+flight.half
  }
  if(height<.44||w<.62)return
  const bays=max(1,Math.floor(w/.52)*2-1),pitch=w*2/bays
  for(let i=0;i<bays;i++){
    const z=-w+(i+.5)*pitch
    if(flights.some(s=>abs(s.z-z)<s.half+pitch*.44))continue
    const door=i===(bays-1)/2&&height>1
    const ht=door?height*.87:min(.84,height*.52)
    const bottom=door?.03:(height-ht)*.59
    shop.box(door?'spar':'window',at(z,bottom+ht/2,.06),.066,ht,.77*pitch)
    for(const sign of signs){
      shop.rod('oak',at(z+sign*pitch*.41,bottom,.1),at(z+sign*pitch*.41,bottom+ht,.1),.044)
      shop.rod('brass',at(z+sign*pitch*.15,bottom,.103),at(z+sign*pitch*.15,bottom+ht,.103),.023,5)
    }
    if(door)shop.bead('gold',at(z+.21*pitch,.42*height,.133),.071)
    for(const v of [bottom,bottom+ht])shop.rod(oriental?'red':'oak',at(z-.419*pitch,v,.1),at(z+.419*pitch,v,.1),.052)
  }
}

export function buildCastles(shop,l){
  const {d,deck,width,breadth,ledges,stairs,armed,oriental}=l
  const {rod,grid,tube,bead,part}=shop
  for(const ledge of ledges){
    const {a,b,h,fore}=ledge
    const sideWidth=fore?breadth:width
    const edge=(t,s,y=0)=>vec(X(t),deck(t)+h+y,s*sideWidth(t))
    part(fore?'Forecastle':'Quarterdeck')
    shop.note?.(fore?'艏楼挑梁与铺板':'艉楼分层铺板')
    const n=max(12,Math.ceil((b-a)*96))
    grid('deck',n,12,(u,v)=>{
      const t=mix(a,b,u),p=edge(t,1-2*v)
      return [p,t*3,p.z/5.2,.79+.21*sin(v*PI)]
    })
    for(const s of signs){
      const path=(u,v)=>{const t=mix(a,b,u);return vec(X(t),deck(t)+v*h,s*width(t))}
      grid('paint',n,3,(u,v)=>[path(u,v),u,v,.64+.34*v],s<0)
      if(fore&&breadth(a)>width(a)){
        grid('walnut',n,2,(u,v)=>{const t=mix(a,b,u);return vec(X(t),deck(t)+h-.081,s*mix(width(t),breadth(t),v))},s>0)
        for(let i=0;i<6;i++){
          const t=mix(a,b,(i+.21)/6)
          rod('walnut',vec(X(t),deck(t)+.22*h,s*width(t)),edge(t,s,-.06),.082,7,.105)
        }
      }
      for(const f of [.06,.89])tube(f>.5?'brass':'walnut',sample(n,u=>path(u,f)),.066,7)
      tube('walnut',sample(n,u=>edge(mix(a,b,u),s,-.061)),.118,8)
      tube(d.decor?'gold':'oak',sample(n,u=>edge(mix(a,b,u),s,.022)),.06,7)
      if(!fore&&d.bulwark&&d.gallery&&h>.49)continue
      // Solid breastwork forward of the working deck on armed craft.
      const wall=fore&&armed
      const y=wall?.82:.66
      if(wall)grid('paint',n,3,(u,v)=>[edge(mix(a,b,u),s,v*.75),u,v,.8+.19*v],s<0)
      const spans=max(3,Math.ceil((b-a)*43))
      for(let i=0;i<=spans;i++){
        const t=mix(a,b,i/spans)
        rod(oriental?'red':'walnut',edge(t,s),edge(t,s,y),.061,7)
        if(i%2===0)bead(d.decor?'gold':'oak',edge(t,s,y+.025),.086)
      }
      for(const dy of [y*.42,y])tube(dy===y?'brass':'oak',sample(n,u=>edge(mix(a,b,u),s,dy)),.058,7)
    }
    if(!fore&&a===0&&(!d.gallery||h<=.49))shop.box('walnut',vec(-16,deck(0)+h*.5,0),.12,h,width(0)*2)
    if(fore)shop.box('walnut',vec(16,deck(1)+h*.5,0),.12,h,width(1)*2)
    bulkhead(shop,l,ledge)
  }
  if(stairs.length){
    part('Deck stairs')
    for(const s of stairs)climb(shop,s,deck)
  }
}
