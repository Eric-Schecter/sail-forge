import {vec,sample,PI,cos,sin,min,max,mix} from '../mesh.js'
const signs=[-1,1]

// All heights are fractions of the exposed mast, all radii in loft units.
// A mast top is located from the course yard rather than a fixed waterline.
export function mastFrame(shop,ship,f){
  const {point,h,r,tiers,main,levels,angle,scale,i}=f
  const {rod,tube,bead}=shop
  const single=tiers===1,split=tiers>=2
  const top=point(1)
  const basket=split?min(.81,levels[1]+.048):single?min(.922,levels[1]+.033):.81
  const cross=tiers>=3?min(.89,levels[2]+.042):null
  const large=split&&(main||f.h>21)
  const radius=split?min(1.39*scale,ship.width(f.t)*.57,h*.06)*(large?1:.81):0
  const lookout=radius>.62
  const band=(v,y,rad,material)=>rod(material,point(v),point(v+y/h),rad,10)
  shop.note?.('第 '+(i+1)+' 桅 · 桅身与桅箍')
  if(split){
    rod('spar',point(-.012),point(basket+.022),r,12,.737*r)
    rod('oak',point(basket),cross?point(cross+.019):top,.643*r,10,(cross?.47:.31)*r)
    if(cross)rod('oak',point(cross),top,.42*r,9,.216*r)
  }else{
    rod('spar',point(-.012),top,r,12,(single?.46:.376)*r)
  }
  for(let j=0;j<(single?3:6);j++){
    const q=mix(.032,split?basket-.052:.772,(j/(single?2:5))**1.26)
    const R=r*(1.095-q*(split?.26/basket:single?.54:.62))
    band(q,r*.68,R,'tar')
    band(q,r*.187,R*1.041,j?'hemp':'brass')
  }
  band(.981,.105,.52*r,'brass')
  bead('gold',top,.135*scale,.184*scale,.135*scale)
  if(!split){
    band(basket-.096/h,.192,.747*r,'tar')
    band(basket+.088/h,.062,.823*r,'brass')
    return {basket,span:0}
  }

  // The front of the platform is clipped back from the yard. The two
  // trestletrees bear on the cheeks, with a short ladder opening aft.
  const skew=angle*.74
  const xy=(v,x,z)=>point(v,x*cos(skew)-z*sin(skew),x*sin(skew)+z*cos(skew))
  const span=max(.36,radius)
  const at=(x,z,y=0)=>xy(basket+y/h,x*span,z*span)
  shop.note?.('第 '+(i+1)+' 桅 · 桅盘承梁与斜撑')
  for(const s of signs){
    rod('walnut',at(-.18,s*.147,-1.04*span),at(-.46,s*.84,-.124),.085,7,.115)
    rod('walnut',at(-1.074,s*.265,-.14),at(.285,s*.265,-.14),.096,7)
    rod('walnut',at(-.32+s*.365,-.957,-.087),at(-.32+s*.365,.957,-.087),.083,7)
    rod('hemp',at(-.24,s*.14,-.56*span),at(.031,s*.89,-.068),.041,6)
  }
  if(lookout){
    // Lay individual timbers across the mast, not a solid cylinder.
    const radiusAt=x=>Math.sqrt(1-((x+.367)/.81)**2)
    const count=11
    for(let j=0;j<count;j++){
      const x=mix(-1.177,.443,(j+.5)/count),z=radiusAt(x)
      const thickness=.085*span
      rod(j%3?'oak':'spar',at(x,-z),at(x,z),thickness,7)
    }
    const rim=(a,y)=>at(-.367+.81*cos(a),sin(a),y)
    for(const y of [0,.084])tube(y?'brass':'paint',sample(28,u=>rim(2*PI*u,y)),y?.047:.113,8)
    const height=min(.765,.71*span)
    const arch=(u,y)=>rim(mix(.32*PI,1.68*PI,u),y)
    for(const y of [.51*height,height])
      tube(y===height?'brass':'walnut',sample(20,u=>arch(u,y)),.052,7)
    for(let j=0;j<=10;j++){
      rod('walnut',arch(j/10,0),arch(j/10,height),.041,6)
      if(j%5===0)bead('gold',arch(j/10,height),.08)
    }
  }
  band(basket+.011,.19,.89*r,'walnut')
  band(basket+.011+.17/h,.055,.906*r,'brass')
  if(cross){
    const wide=span*.635
    for(const s of signs){
      rod('walnut',xy(cross,.14*s,-wide),xy(cross,.14*s,wide),.072,6)
      rod('oak',point(cross-.031),xy(cross,-.14,s*wide),.043,6)
    }
    band(cross,.153,.63*r,'tar')
    band(cross+.15/h,.053,.68*r,'brass')
  }
  return {basket,cross,span,at,xy}
}

// Chain wales follow the planking. Each ratline ends exactly on a pair of
// taut shrouds and each lanyard has two separate wooden deadeyes.
export function shrouds(shop,ship,plan,f,frame){
  const {i,point,t,tiers,mast,r,main,side}=f
  const {basket,cross,span,at,xy}=frame
  const {rod,rope,tube}=shop
  const light=tiers===1&&plan.deck.oars>0
  const ladder=tiers>1||tiers===1&&!light
  const count=light?2:ladder?(main?6:5):mast.sail==='lug'?3:2
  // When possible use adjacent gaps in the actual oar bank, where the
  // gallery has an upright and a sweep won't foul a deadeye.
  const rowing=plan.deck.oars&&!ship.fairlead
  const pins=rowing?ship.pins.filter(p=>p.pin.z>0).map(p=>(p.pin.x+16)/32):[]
  const pitch=pins.length>1?pins[1]-pins[0]:0
  let run=min(t-.038,.036+count*.011,(f.gapA-.48)/38)
  let start=max(.005,t-run-.033)
  if(pitch&&count===2&&pitch<=.082){
    const fit=pins.map(x=>x-pitch/2).filter(x=>x>t-.165&&x+pitch<t-.024)
    if(fit.length){start=fit.at(-1);run=pitch}
  }
  const gallery=plan.deck.ram&&pitch&&start>=pins[0]-pitch*.51&&start+run<=pins.at(-1)+pitch*.51
  if(ship.fairlead)for(const edge of [ship.aft,ship.forecastle,ship.castle?.end]){
    if(start<edge+.011&&start+run>edge-.003)start=max(.005,edge-.01-run)
  }
  const rung=(legs,pitch)=>{
    const n=Math.floor(legs[0][0].distanceTo(legs[0][1])/pitch)
    for(let j=1;j<n;j++){
      const end=k=>legs[k][0].clone().lerp(legs[k][1],j/n)
      const a=end(0),b=end(legs.length-1)
      if(a.distanceTo(b)<.392)break
      rope(a,b,.018,0,'cord')
    }
  }
  for(const sign of signs){
    if(!tiers&&sign===side)continue
    const board=(u,inside=false)=>{
      const st=start+u*run
      const y=ship.fairlead?.(st)??(gallery?ship.deck(st)+1.514:rowing?ship.floor(st)+.731:ship.deck(st)-.092)
      const reach=gallery?.29:rowing?-.111:0
      return vec(st*32-16,y,sign*(ship.width(st)+reach+(inside?0:rowing?.148:.283)))
    }
    shop.note?.('第 '+(i+1)+' 桅 · 承索板与三眼滑轮')
    tube('walnut',sample(16,u=>board(u)),.117,8)
    const size=min(.146,run*32/(count-1)*.312)
    const legs=[]
    for(let k=0;k<count;k++){
      const u=k/(count-1),a=board(u)
      const b=span?at(mix(-.887,-.13,u),sign*.34,-.088):point(basket,-r*.35,sign*r*.49)
      const lower=a.clone().lerp(b,size*.92/a.distanceTo(b))
      const upper=a.clone().lerp(b,min(.172,(size*4.28+.224)/a.distanceTo(b)))
      rod('tar',board(u,true).add(vec(0,rowing?-.341:-.58,0)),a,.043,6)
      rod('walnut',board(u,true),a,.084,6)
      for(const p of [lower,upper]){
        const at=z=>p.clone().add(vec(0,0,z*size*sign))
        rod('walnut',at(-.51),at(.51),size,8)
        rod('brass',at(.24),at(.439),size*1.062,8)
      }
      for(const dx of [-.56,0,.56]){
        const pos=p=>p.clone().add(vec(dx*size,0,.443*size*sign))
        rod('hemp',pos(lower),pos(upper),.023,4)
      }
      legs.push([upper,b])
    }
    shop.note?.('第 '+(i+1)+' 桅 · 支索与绳梯')
    for(const [a,b] of legs)rope(a,b,ladder?.039:.036,0,'tar')
    if(ladder)rung(legs,.53)
    if(span){
      const upper=[]
      for(const q of [-.68,-.32,.04]){
        const a=at(q,sign*.86),b=cross?xy(cross,.195*q,sign*.137):point(.923,.19*q,sign*.08)
        rope(a,b,.028,0,'tar')
        upper.push([a,b])
      }
      if(cross)for(const q of [-.14,.14])
        rope(xy(cross,q,sign*.635*span),point(.97,0,sign*.051),.021,0,'cord')
      rung(upper,.584)
    }
    if(!light){
      const back=max(.014,start-min(.052,.097*f.gapA/32))
      const pin=vec(back*32-16,(ship.fairlead?.(back)??ship.floor(back)+.62),ship.width(back)*sign)
      rod('brass',pin.clone().add(vec(0,-.16,0)),pin.clone().add(vec(0,.167,0)),.06,7)
      rope(point(span?.92:basket,0,sign*.075),pin,.03,.095,'tar')
    }
  }
}
