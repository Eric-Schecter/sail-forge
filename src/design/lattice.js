import {vec,mix,sample,min,max} from '../mesh.js'
import {promenade} from './transom.js'
import {cloudGable} from './stern-carving.js'

// Transom and quarter windows share a rectilinear mortise pattern. The panes
// sit behind the timber screen, leaving real openings between the bars.
function screen({grid,rod,tube},at,span,height,flip){
  grid('window',4,1,(u,v)=>at(u,v,0),flip)
  const r=min(.031,span*.042,height*.042)
  const rail=(m,v,d,radius)=>tube(m,sample(4,u=>at(u,v,d)),radius,6)
  const post=(u,a,b)=>rod('brass',at(u,a,r),at(u,b,r),r*.78,5)
  for(const edge of [0,1]){
    rail('walnut',edge,0,r*1.9)
    rail('gold',edge,r*1.55,r*.76)
    rod('gold',at(edge,0,r),at(edge,1,r),r,6)
  }
  for(const v of [.22,.78])rail('gold',v,r,r)
  for(const u of [.31,.69])post(u,0,1)
  if(height>1.35)rail('brass',.5,r,r*.85)
  if(span>.56&&height>.92){
    for(const u of [.155,.5,.845]){
      post(u,0,.22)
      post(u,.78,1)
    }
  }
}

export function latticeGallery(shop,{levels,raised,aft,width,deck,stern:w,transom:y,layout,ornate}){
  const {part,box,grid,rod,tube,bead}=shop
  part('Stern gallery')
  const rear=(z,h,d=0)=>vec(-16.09-d,y+h,z)
  const low=-raised-.19,top=levels===2?.46:.16
  const step=(top-low)/levels
  const bays=min(9,max(3,2*Math.round(w-.5)+1))
  const pitch=2*w/bays
  const reach=aft*(layout.decor?.49:.91)
  const sideBays=max(1,Math.round(32*reach/1.13))
  const wings=(layout.wings??50)*.01
  const projection=.42+.01*(layout.walk??0)
  box('red',rear(0,(low+top)/2),.22,top-low,2*w)
  for(let i=0;i<levels;i++){
    const base=low+step*i
    const h=base+step
    shop.note?.('艉楼朱漆隔扇与格窗')
    const balcony=i===levels-1&&layout.walk
    if(balcony)promenade(shop,rear,w,base,step,layout.walk*.01,bays,levels)
    else{
      box('walnut',rear(0,base,.11),.53,.16,2*w+.32)
      box('gold',rear(0,base+.09,.12),.56,.055,2*w+.35)
    }
    for(let j=0;j<=bays;j++){
      const z=-w+j*pitch
      box('red',rear(z,base+step*.5,.15),.21,step,.13)
      for(const t of [.13,.91])box('gold',rear(z,base+t*step,.15),.23,.066,.18)
      if(j===bays)break
      screen(shop,(u,v,d)=>rear(z+pitch*(.115+.77*u),base+step*(.225+.59*v),.141+d),
        pitch*.77,step*.59,false)
    }
    // Follow the sheer and widening hull on both quarters. Stop before the
    // relief panels and stay below the rail that runs under the upper house.
    for(const sign of [-1,1]){
      const side=(u,v,d)=>{
        const t=u*reach
        return vec(32*t-16,deck(t)+raised+base+v*step,sign*(width(t)+d))
      }
      grid('red',sideBays*6,1,(u,v)=>side(u,v,.036),sign<0)
      for(let j=0;j<sideBays;j++){
        screen(shop,(u,v,d)=>side((j+.12+.76*u)/sideBays,.225+.59*v,.081+d),
          32*reach*.76/sideBays,step*.59,sign<0)
      }
      for(let j=0;j<=sideBays;j++){
        const u=j/sideBays
        rod('red',side(u,.04,.077),side(u,.96,.077),.071,8)
      }
      for(const v of [.12,.91])tube('gold',sample(20,u=>side(u,v,.114)),.047,6)
    }

    shop.note?.('挑檐与鎏金檐口')
    // Cantilever aft only. The forward edge meets the transom without
    // projecting onto the raised deck, keeping the original mast clearance.
    const last=i===levels-1
    const lip=last?projection:.43
    if(last&&ornate){
      cloudGable(shop,rear,w,h,lip)
      shop.note?.('挑檐与鎏金檐口')
    }
    const eave=(u,v)=>{
      const q=2*u-1
      const lift=q**4*v*v*(.12+.24*wings)*(last?1:.28)
      const level=last?.09-.27*v*(2-v):-.16-.123*v*(2-v)
      return rear(q*(w+.085+.134*v*v),h+level+lift,.035+lip*v)
    }
    grid('paint',24,6,eave,true)
    tube('walnut',sample(32,u=>eave(u,1)),.088,8)
    tube('gold',sample(32,u=>eave(u,1).add(vec(-.054,.058,0))),.052,7)
    for(let j=0;j<=bays*3;j++){
      const u=j/(bays*3)
      tube(j%3?'walnut':'gold',sample(6,v=>eave(u,v)),j%3?.03:.046,6)
      if(j%3===0){
        const foot=rear(mix(-w,w,u),h-min(step*.35,.6),.18)
        rod('red',foot,eave(u,.82),.068,7)
      }
    }
    for(const sign of [-1,1]){
      const tip=eave(sign<0?0:1,1)
      const hook=tip.clone().add(vec(-.06,last?.18+.13*wings:.075,sign*.09))
      rod('gold',tip,hook,.084,7,.035)
      bead('gold',hook,.052)
      if(!balcony||step<1.3)continue
      const anchor=eave(.5+sign*.5*w/(w+.219),1)
      const lantern=d=>anchor.clone().add(vec(0,-d,0))
      rod('brass',lantern(0),lantern(.27),.03,6)
      bead('red',lantern(.43),.163,.225,.163)
      rod('lamp',lantern(.37),lantern(.49),.169,10)
      rod('gold',lantern(.62),lantern(.74),.079,7,.027)
    }
  }
}
