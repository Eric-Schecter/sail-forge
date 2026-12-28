import {vec,mix,sample,PI,cos,sin,pow,abs,min,max} from '../mesh.js'

// Local units run from -16 (transom) to +16 (stem). Scale to metres once.
import {afterhouse,carvedProw,rowing} from './fittings.js'
import {spur,victory,coronation,frieze} from './carving.js'
import {crownLine,promenade,quarterLights} from './transom.js'
import {gunDeck,redoubt,batteryHeight} from './battery.js'
export const X=t=>32*t-16
const sides=[-1,1]
export function shipwright(shop,options,loft,onDeck){
  const {rod,box,tube,grid,bead,rope,part}=shop
  const {length,beam,deck:layout,hull:shape,rig}=options
  const armed=layout.guns>0
  const B=32*beam/length
  const section=t=>{
    const v=max(0,min(1,t))*64,i=min(63,Math.floor(v))
    const a=loft[i],b=loft[i+1],f=v-i
    return [mix(a.width,b.width,f)*B/2,mix(a.rise,b.rise,f)*B,mix(a.keel,b.keel,f)*B,mix(a.belly,b.belly,f)*B/2,mix(a.fullness,b.fullness,f)]
  }
  const rakeLength=3.45+shape.rake*.023
  // A large stem rake used to reverse the last two stations near the keel.
  // Keep dx/dt positive all the way to the stem, also at maximum rake.
  const rakeExponent=min(7,25.6/rakeLength)
  function skin(t,v,side=1,offset=0){
    const [w,y,d,r,f]=section(t)
    const z=v>.57?mix(r,w,pow((v-.57)/.43,1.5)):r*pow(sin(v/.57*PI/2),1.35-f)
    const rake=(pow(1-t,7)*1.55-pow(t,rakeExponent)*rakeLength)*pow(1-v,1.55)
    return vec(X(t)+rake,mix(-d,y,v),side*(z+offset))
  }
  const deck=t=>section(t)[1], width=t=>section(t)[0]
  const aft=layout.aft*.01,raised=layout.raised*B*.01
  const forecastle=1-layout.fore*.01,bowRise=layout.forward*B*.01
  const floor=t=>deck(t)+(t<aft?raised:t>forecastle?bowRise:0)
  const bow=vec(16+layout.sprit*.32,floor(1)+.74+layout.sprit*.119,0)
  const domain=(a,b,n,fn)=>sample(n,u=>fn(mix(a,b,u)))
  const wale=(m,v,r,off=r*.32)=>{
    for(const s of sides)tube(m,sample(64,t=>skin(t,v,s,off)),r,8)
  }
  // Outer strakes. The two halves meet at the keel, both ends are capped.
  for(const s of sides){
    shop.note?.(s<0?'左舷外板':'右舷外板')
    grid('hull',64,32,(t,v)=>[skin(t,v,s),3*t,1.42*v,.48+.51*v],s<0)
    shop.note?.(s<0?'左舷色带':'右舷色带')
    grid('paint',64,3,(t,v)=>{
      const h=mix(armed?.818:.847,1,v)
      return [skin(t,h,s,.025),t,v,.77+.22*v]
    },s<0)
  }
  for(const t of [0,1]){
    shop.note?.(t?'船首封板':'船尾封板')
    shop.endCap('hull',sample(32,v=>skin(t,v)),!!t)
  }
  // Keep the deck seams fore and aft. Use actual beam rather than tapering UVs.
  function planks(a,b,h){
    grid('deck',64,12,(u,v)=>{
      const t=mix(a,b,u),z=width(t)*(1-2*v)
      return [vec(X(t),deck(t)+h,z),t*3,z/5.2,.75+.25*sin(v*PI)]
    })
  }
  shop.note?.('主甲板铺板')
  onDeck?.()
  planks(0,1,0)
  shop.note?.('舷侧护条与金边')
  for(const [m,v,r] of [['walnut',.49,.102],['brass',.508,.047],['walnut',.80,.127],['gold',.821,.06],['gold',.982,.091],['oak',1,.105]])wale(m,v,r)
  if(!layout.bulwark&&layout.guns===2)wale('walnut',.656,.079)
  shop.note?.('龙骨与艏艉柱')
  tube('walnut',sample(64,t=>skin(t,0)),.16,8)
  for (const t of [0,1]){
    const points=sample(24,v=>skin(t,v).setZ(0))
    tube('walnut',points,t?.23:.19,8)
    if(t)tube('brass',points.map(p=>p.clone().add(vec(.2,0,0))),.068,7)
  }
  // Adjoining rail runs at the same level share a single brass post.
  // The next run supplies its first post, including the finial.
  function rail(a,b,dh,sharedEnd=false){
    const n=Math.ceil((b-a)*36)
    for(const s of sides){
      const edge=(t,y)=>vec(X(t),deck(t)+dh+y,width(t)*s)
      for(const [m,y,r] of [['walnut',.61,.078],['gold',.68,.047],['oak',.28,.045]]){
        tube(m,domain(a,b,2*n,t=>edge(t,y)),r,7)
      }
      for(let i=0;i<=(sharedEnd?n-1:n);i++){
        const t=mix(a,b,i/n)
        rod(i%3?'spar':'brass',edge(t,0),edge(t,.63),.064,7,.047)
        if(i%3===0)bead('gold',edge(t,.7),.083)
      }
    }
  }
  if(!layout.bulwark||!layout.gallery||raised<=.49){shop.note?.('艉楼栏杆');rail(0,aft,raised,!layout.bulwark&&!raised)}
  if(!layout.bulwark){shop.note?.('中段栏杆');rail(aft,forecastle,0,!bowRise)}
  shop.note?.('艏楼栏杆');rail(forecastle,1,bowRise)
  const platform=(a,b,h)=>{
    if(!h)return
    planks(a,b,h)
    for(const s of sides){
      const outer=(t,v)=>vec(X(t),deck(t)+v*h,s*width(t))
      grid('paint',32,3,(u,v)=>[outer(mix(a,b,u),v),u,v,.66+.32*v],s<0)
      for(const v of [0,.94,1]){
        tube(v===.94?'brass':'gold',domain(a,b,24,t=>outer(t,v)),.085,8)
      }
    }
    for(const t of [a,b])box('walnut',vec(X(t),deck(t)+h/2,0),.12,h,width(t)*2)
    const t=a===0?b:a,dir=a===0?1:-1
    const count=Math.ceil(h/.23)
    for(let j=1;j<=count;j++){
      const x=X(t)+dir*(count-j+.5)*.225
      box('oak',vec(x,deck((x+16)/32)+j/count*h-.095,0),.26,.19,1.38)
    }
    for(const s of sides)rod('walnut',vec(X(t),deck(t)+h-.19,s*.57),
      vec(X(t)+dir*count*.225,deck(t)-.15,s*.57),.095)
  }
  shop.note?.('艉楼平台与舷梯');platform(0,aft,raised)
  shop.note?.('艏楼平台与舷梯');platform(forecastle,1,bowRise)
  // Recess effect, brass trim, gun lids and projecting cast barrels.
  part('Broadside')
  const ports=layout.ports
  const seats=layout.bulwark?gunDeck(shop,layout,{width,deck,aft,forecastle,bowRise,raised}):null
  if(!seats)for(const s of sides){
    for(let row=0;row<layout.guns;row++){
      shop.note?.((s<0?'左舷':'右舷')+(layout.guns===2?row?'上层':'下层':'')+'炮列')
      const count=ports-row
      for(let i=0;i<count;i++){
        const t=mix(.107+row*.044,.843-row*.03,i/(count-1))
        const v=layout.guns===2?(row?.754:.564):.708
        const center=skin(t,v,s,.058)
        const tangent=skin(t+.002,v,s).sub(skin(t-.002,v,s))
        const ry=-Math.atan2(tangent.z,tangent.x)
        const at=(h,z)=>center.clone().add(vec(s*sin(ry)*z,h,s*cos(ry)*z))
        const depth=section(t)[1]+section(t)[2]
        const size=min(1,depth*(layout.guns===2?.187:.29))
        const origin=(h,z)=>at(h*size,z*size)
        box('walnut',origin(0,0),.97*size,.88*size,.145,ry)
        box('black',origin(0,.085),.73*size,.71*size,.08,ry)
        box('red',origin(.41,.21),.95*size,.12*size,.52*size,ry)
        box('brass',origin(.43,.46),.94*size,.085*size,.05,ry)
        rod('cannon',origin(-.06,.09),origin(-.06,.6),.188*size,10,.142*size)
        rod('cannon',origin(-.06,.51),origin(-.06,.63),.176*size,12)
        rod('black',origin(-.06,.62),origin(-.06,.64),.11*size,10)
      }
    }
    shop.note?.(s<0?'左舷铜饰':'右舷铜饰')
    if(layout.decor)for(let i=0;i<29;i++){
      const t=.036+i*.0328
      bead('brass',skin(t,armed?.91:.92,s,.04),.06,.075,.063)
    }
  }
  part('Beakhead')
  const heel=vec(12.8,floor(.9)+.1,0)
  let beak
  if(layout.ram)beak=spur(shop,layout,{skin,deck,floor,bow,heel})
  else{
    rod('spar',heel,bow,.205,12,.098)
    for(let i=0;i<10;i++){
      const f=.13+.09*i
      rod(i%2?'brass':'hemp',heel.clone().lerp(bow,f),heel.clone().lerp(bow,f+.021),.23-f*.103)
    }
    rope(bow,skin(.999,.49).setZ(0),.051,.18)
    beak=vec(16.57+layout.beak*.69,floor(1)+.36+layout.beak*.27,0)
    for(const s of sides){
      for(const k of [0,1]){
        const path=sample(24,u=>{
          const a=skin(.87,.74+k*.11,s)
          const p=a.lerp(beak,u)
          p.y-=sin(u*PI)*(.81-.26*k)
          p.z*=1-.31*u
          return p
        })
        tube('walnut',path,.15-k*.025,8)
        tube('gold',path.map(p=>p.clone().add(vec(0,.086,s*.066))),.076,7)
      }
      rope(bow,skin(.88,.96,s),.035,.24)
      // Stock anchor hung just abaft the stem.
      const ring=skin(.883,.98,s,.48)
      const anchor=(x,y,z=0)=>ring.clone().add(vec(x,y,z*s))
      rope(ring,skin(.858,1,s),.05,.1,'hemp')
      rod('cannon',ring,anchor(.27,-1.69),.088)
      rod('oak',anchor(-.53,-.32),anchor(.6,-.14),.098)
      tube('cannon',sample(12,u=>anchor(.27+u*1.34-.67,-1.69+pow(2*u-1,2)*.38)),.083)
      for(const k of sides)rod('cannon',anchor(.27+k*.62,-1.42),anchor(.27+k*.74,-1.08),.143,6,.01)
    }
    tube('brass',[skin(1,.66).setZ(0),vec(16.5,deck(1)-.84,0),beak],.22,9)
    bead('gold',beak,.29,.35,.26)
  }
  if(layout.beak===4)victory(shop,beak,layout.ram?1:.72)
  if(layout.beak===2)figurehead(shop,beak)
  if(layout.beak===3)carvedProw(shop,beak)
  const pins=layout.oars||layout.shields?rowing(shop,layout,{width,deck,aft,forecastle,section,skin}):[]
  const house=afterhouse(shop,layout,rig,{width,floor,aft})
  const houseEnd=house.end
  function clearance(x,z){
    const t=(x+16)/32
    if(t<-.072||t>1.011)return -Infinity
    const horizontal=abs(z)
    if(t<.015&&castle&&horizontal<stern+.41)return transom+castle.top+(layout.lanterns?4.32:.19)
    if(t<-.012)return crown&&horizontal<stern+.5?transom+crown.top+.8:-Infinity
    let height=horizontal<=width(t)+.33?floor(t)+.77:-Infinity
    if(castle&&t<castle.end+.017&&horizontal<=width(t)+.26)height=max(height,floor(t)+castle.top+.16)
    if(seats&&t>=aft-.015&&t<=forecastle+.015&&horizontal<=width(t)+.43)height=max(height,deck(t)+batteryHeight(layout)+.11)
    if(t<aft&&horizontal<.96&&abs(t-wt)<.019)height=max(height,floor(wt)+1.83)
    if(houseEnd&&t<houseEnd+.014&&horizontal<=house.half+.18)height=max(height,house.top)
    if(t<.018&&levels&&horizontal<stern+.23)height=max(height,transom+(crown?crown.top+.8:levels===2?2.1:1.63))
    return height
  }
  const stern=width(0), transom=deck(0)+raised
  const levels=raised>.49?min(raised>=1.83?2:1,layout.gallery):0
  const profile=[layout.crest,layout.wings,layout.walk].some(Number.isFinite)
  const crown=profile&&levels&&!layout.bulwark?crownLine(layout,stern,levels):null
  let castle
  if(layout.bulwark&&levels)castle=redoubt(shop,layout,{width,deck,raised,aft,stern,transom,levels})
  else if(levels)gallery(shop,{levels,raised,aft,width,deck,stern,transom,layout,crown})
  else{
    part('Stern rail')
    const pt=(q,h)=>vec(-16.05,transom+h,q*stern)
    for(const h of [0,.33,.67])rod(h>.5?'gold':'walnut',pt(-1,h),pt(1,h),.075,8)
    for(let i=-4;i<=4;i++)rod('brass',pt(i/4,0),pt(i/4,.67),.055)
  }
  part('Deck fittings')
  // Rudder, grated cargo hatch, capstan and hooped water casks.
  const rudder=(u,v,s=0)=>{
    const keel=section(0)[2], height=deck(0)*.64+keel
    const breadth=.48+.86*sin(PI*v)**.8+.43*v
    return vec(-16.38+1.49*v-u*breadth,deck(0)*.64-height*v+.09*u,.144*s)
  }
  const post=deck(0)-(crown?min(.61,deck(0)*.26):0)
  rod('walnut',vec(-16.39,post,0),rudder(0,0),.215,9)
  rod('walnut',rudder(0,0),rudder(0,1),.206,9)
  for(const s of sides){
    grid('hull',2,18,(u,v)=>[rudder(u,v,s),v*.5,u*.28,.73],s===-1)
    for(const f of [.22,.53,.82]){
      rod('cannon',rudder(.78,f,s),rudder(0,f,s),.06,6,.091)
      bead('brass',rudder(.75,f,s),.082)
    }
  }
  grid('walnut',1,18,(u,v)=>rudder(1,v,2*u-1))
  for(const v of [0,1])grid('walnut',1,1,(u,s)=>rudder(u,v,2*s-1),!!v)
  for(const f of [.22,.53,.82]){
    const p=rudder(0,f)
    rod('cannon',rudder(0,f-.02),rudder(0,f+.02),.268)
    rod('cannon',p,p.clone().add(vec(1.15,0,0)),.115)
  }
  // Put the grate in the widest clear gap, even on an asymmetric five-mast layout.
  const a=aft+raised*.032,b=forecastle-bowRise*.032
  const stations=[a,...rig.masts.map(m=>m.x*.01).filter(t=>t>a&&t<b),b]
  let gap=0,hatch=.5
  for(let i=1;i<stations.length;i++){
    const span=stations[i]-stations[i-1]
    if(span>gap){gap=span;hatch=stations[i]-span*.5}
  }
  const hw=min(2+layout.cargo*.18,width(hatch)*1.25)
  const lengthwise=min(3.1,gap*32-1.26)
  if(lengthwise>1.06){
  const base=vec(X(hatch),deck(hatch)+.115,0)
  box('walnut',base,lengthwise,.28,hw)
  box('tar',base.clone().add(vec(0,.14,0)),lengthwise-.26,.07,hw-.25)
  for(let i=-6;i<=6;i++)box('oak',base.clone().add(vec(i*(lengthwise-.3)/13,.194,0)),.061,.071,hw-.17)
  for(let j=-3;j<=3;j++)box('oak',base.clone().add(vec(0,.198,j*hw/8)),lengthwise-.26,.08,.055)
  }
  for(const s of sides)for(let j=0;j<layout.cargo;j++){
    const t=max(.29,aft+.03)+j*.042,z=width(t)*.7*s
    if(abs(z)<hw*.5+.43)continue
    const c=h=>vec(X(t),floor(t)+h,z)
    rod('spar',c(0),c(.5),.36,12,.426);rod('oak',c(.5),c(.96),.426,12,.36)
    for(const h of [.11,.46,.8])rod('cannon',c(h),c(h+.072),h===.46?.438:.399,12)
  }
  function clear(a,b,prefer){
    let best=prefer,score=-1e6
    for(let i=0;i<=60;i++){
      const t=mix(a,b,i/60)
      const nearest=min(.055,...rig.masts.map(m=>abs(m.x*.01-t)))
      const w=nearest-.48*abs(prefer-t)
      if(w>score){best=t;score=w}
    }
    return best
  }
  const capT=clear(forecastle+.011,.908,.84)
  const cap=h=>vec(X(capT),floor(capT)+h,0)
  rod('walnut',cap(0),cap(.89),.36,12,.27)
  rod('brass',cap(.88),cap(1.04),.36,12)
  for(const a of [0,PI/2]) box('oak',cap(.76),2,.105,.115,a)
  // The wheel is set clear of the aft mast, above the stepped quarterdeck.
  const wt=clear(max(.025,houseEnd+.018),aft-.018,aft-.028)
  const wheel=(a,r,dx=0)=>vec(X(wt)+dx,floor(wt)+1.04+r*sin(a),r*cos(a))
  for(const dx of [-.24,.21]){
    box('walnut',wheel(-PI/2,.49,dx),.157,1.21,.23)
    box('brass',wheel(0,0,dx),.21,.145,.283)
  }
  rod('brass',wheel(0,0,-.36),wheel(0,0,.36),.109,9)
  tube('spar',sample(32,u=>wheel(u*PI*2,.54)),.064)
  for(let j=0;j<10;j++){
    const a=j*PI/5
    rod('oak',wheel(a,0),wheel(a,.724),.039)
    bead('brass',wheel(a,.713),.058)
  }
  // Gilt scrolls run over the actual curved bulwarks, with leaf tips at each end.
  for(const s of sides){
    if(!layout.decor)continue
    const vine=(u,y)=>skin(.815+u*.155,.842+y*.126,s,.082)
    tube('brass',sample(32,u=>vine(u,.48+.28*sin(PI*2*u))),.048)
    for(const dir of sides){
      tube('gold',sample(22,u=>{
        const a=PI*2.56*u,r=1-u*.87
        return vine(.5+dir*(.282-.15*cos(a)*r),.5+dir*.358*sin(a)*r)
      }),.049,7,.026)
    }
    if(raised<.52||castle)continue
    const ornament=(u,v)=>{
      const t=aft*(.53+.45*u)
      return vec(X(t),deck(t)+raised*v,s*(width(t)+.079))
    }
    for(const dir of sides){
      tube('gold',sample(29,u=>{
        const a=PI*2.39*u,r=1-u*.85
        return ornament(.5+dir*.24*(1-r*cos(a)),.49+.277*r*sin(a))
      }),.056,6,.026)
      for(const k of [-1,1]){
        tube('brass',sample(10,u=>ornament(.5+dir*.49*u,.5+k*.37*sin(PI*.72*u))),.044,6,.017)
      }
    }
    bead('gold',ornament(.5,.5),.105,.184,.09)
    for (const t of [aft*.515,aft*.99]){
      rod('brass',vec(X(t),deck(t),s*(width(t)+.03)),vec(X(t),deck(t)+raised,s*(width(t)+.03)),.076)
    }
    // Support the previously empty raised deck with paneled bulkheads.
    if(raised>1.32){
      const c=vec(X(aft)+.083,deck(aft)+raised*.46,width(aft)*s*.56)
      box('spar',c,.109,raised*.90,1.32)
      for(const k of [-1,1]){
        box('brass',c.clone().add(vec(.08,k*raised*.24,0)),.1,.078,1.43)
        box('oak',c.clone().add(vec(.06,0,k*.714)),.149,raised*.9,.116)
      }
      bead('gold',c.clone().add(vec(.134,0,-.36*s)),.073)
    }
  }
  // Deck fittings occupy the centreline. A refit must find space for
  // additional mast feet without relocating the wheel, hatch or capstan.
  const keepClear=[[0,houseEnd*100+1.7],[wt*100-2,wt*100+2],[capT*100-4.4,capT*100+4.4]]
  if(layout.relief&&layout.decor===2)frieze(shop,layout,skin,{aft,width,deck,raised})
  if(lengthwise>1.06){
    const half=(lengthwise/2+.42)*100/32
    keepClear.push([hatch*100-half,hatch*100+half])
  }
  const fairlead=seats?t=>{
    if(t<aft&&castle){
      const upper=castle.top-.059*min(1,t/castle.end),lower=min(.76,castle.top*.65)
      return floor(t)+mix(upper,lower,min(1,max(0,(t-castle.end)/.009)))
    }
    return floor(t)+(t<aft||t>forecastle?.69:batteryHeight(layout))
  }:null
  return {width,deck,floor,bow,heel,aft,forecastle,levels,clearance,keepClear,pins,seats,castle,fairlead}
}

function gallery(shop,{levels,raised,aft,width,deck,stern:w,transom:y,layout,crown}){
  const {part,grid,box,tube,rod,bead}=shop
  part('Stern gallery')
  const rear=(z,h,d=0)=>vec(-16.09-d,y+h,z)
  const tiers=levels,man=tiers===2,merchant=w>1.8
  const ht=man?raised+.98:raised+.56
  const low=-raised-.38, step=ht/tiers
  box('paint',rear(0,low+ht/2),.21,ht,2*w)
  // Arched light with a lintel, jambs, a horizontal rail and a mullion.
  function light(anchor,r,height){
    const bottom=crown?min(.24*height,max(0,(height-3.9*r)*.48)):0
    const h=height-bottom,at=(x,y)=>anchor(x,y+bottom)
    const path=[at(-r,0),...sample(8,t=>at(-r*cos(t*PI),h*.68+h*.32*sin(t*PI))),at(r,0),at(-r,0)]
    tube('brass',path,.046,6)
    grid('window',8,2,(u,v)=>at(-r*cos(PI*u),v*h*(.68+.32*sin(PI*u))))
    rod('gold',at(0,0),at(0,h),.023,5)
    rod('brass',at(-r,.49*h),at(r,.49*h),.024,5)
    rod('brass',at(-r,.686*h),at(r,.686*h),.026,5)
    if(crown){
      rod('walnut',at(-r-.042,-.029),at(r+.042,-.029),.069,7)
      rod('gold',at(-r-.052,.02),at(r+.052,.02),.032,6)
      if(h>4.03*r){
        rod('gold',at(-r,.228*h),at(r,.228*h),.03,6)
        for(const sign of [-1,1]){
          rod('brass',at(sign*.5*r,.693*h),at(0,.938*h),.023,5)
          rod('brass',at(sign*.52*r,.016*h),at(sign*.52*r,.685*h),.017,5)
        }
      }
      if(bottom>.165){
        const gem=[[-.84,0],[0,.39],[.84,0],[0,-.39],[-.84,0]]
        // At the acute corners, a swept tube can lose its normal frame.
        // Give the four mitred brass strips their own cross sections.
        const points=gem.map(([u,v])=>anchor(u*r,bottom*(v+.4)))
        for(let i=1;i<points.length;i++)rod('gold',points[i-1],points[i],.027,6)
        bead('brass',anchor(0,bottom*.4),.061,min(.12,bottom*.27),.061)
      }
    }
  }
  for(let i=0;i<tiers;i++){
    const count=min(9,max(3,Math.round(w*2.1)))
    const base=low+i*step
    const spacing=1.84*w/count
    for (let j=0;j<count;j++){
      const z=spacing*(j-(count-1)/2)
      light((a,b)=>rear(z+a,base+.24*step+b,.155),spacing*.38,step*.64)
    }
    box('brass',rear(0,base+step-.092,.09),.41,.125,w*2+.29)
    if(layout.walk&&i===tiers-1){
      promenade(shop,rear,w,base,step,layout.walk*.01,count,tiers)
    }else{
      box('walnut',rear(0,base,.16),.66,.18,w*2+.46)
      box('gold',rear(0,base+.107,.17),.71,.079,w*2+.52)
      for(let j=0;j<=count*3;j++){
        const z=mix(-w,w,j/(count*3))
        rod('brass',rear(z,base+.1,.44),rear(z,base+.46,.44),.031,6)
      }
      rod('gold',rear(-w-.07,base+.47,.44),rear(w+.07,base+.47,.44),.055)
    }
    for(const s of sides) {
      rod('brass',rear(w*s,base,.1),rear(w*s,base+step,.1),.098)
      if(crown){
        quarterLights(shop,light,s,layout,{aft,raised,deck,width,base,step})
        continue
      }
      if(!man && i===0 && !merchant)continue
      const end=min(aft*.49,man?.106:.081)
      for(let j=0;j<3;j++){
        const t=end*(j+.55)/3
        light((a,b)=>{
          const d=t+a/32
          return vec(X(d),deck(d)+raised+base+.23*step+b,s*(width(d)+.134))
        },min(.32,end*4.4),step*.59)
      }
      for(const dh of [.1,.96]){
        tube('gold',sample(10,u=>vec(X(end*u),deck(end*u)+raised+base+dh*step,s*(width(end*u)+.16))),.071)
      }
    }
  }
  const cornice=low+ht
  const arch=u=>cornice+(crown?crown.line(u):(man?1.37:merchant?1.16:.57)*sin(PI*u)**2)
  grid('paint',32,4,(u,v)=>rear(mix(-w,w,u),mix(cornice-.12,arch(u),v),.09))
  tube('gold',sample(32,u=>rear(mix(-w,w,u),arch(u),.13)),.091,8)
  if(crown){
    tube('brass',sample(48,u=>rear(mix(-w,w,u),arch(u)-.118,.143)),.039)
    grid('walnut',32,1,(u,v)=>rear(mix(-w,w,u),arch(u),mix(-.06,.11,v)))
    for(const s of sides){
      const q=.5+s*.355
      if(crown.shoulder<.37)continue
      const z=w*.71*s
      const tip=arch(q)
      rod('brass',rear(z,tip-.083,.13),rear(z,tip+.31,.13),.125,8,.024)
      bead('gold',rear(z,tip+.22,.13),.106,.153,.106)
      for(const dir of sides)tube('gold',sample(12,t=>rear(z+w*dir*.11*sin(PI*.91*t),
        mix(cornice+.08,tip-.105,t),.17)),.045,6,.021)
    }
  }
  if(layout.coronet&&layout.decor===2&&crown)coronation(shop,rear,w,cornice,crown,layout)
  else{
    const disc=crown?min(.57,crown.line(.5)*.381,w*.264):man?.46:merchant?.34:.235
    const mid=cornice+disc*1.2
    rod('brass',rear(0,mid,.1),rear(0,mid,.235),disc,16)
    rod('red',rear(0,mid,.23),rear(0,mid,.265),disc*.78,16)
    for(let j=0;j<8;j++){
      const a=j*PI/4
      rod('gold',rear(0,mid,.27),rear(disc*.66*sin(a),mid+disc*.66*cos(a),.27),.057,6,.016)
    }
  }
  for(const s of sides){
    // Paired carved volutes and a lower fan of acanthus leaves.
    tube('gold',sample(26,u=>{
      const a=PI*2.47*u, radius=(1-u*.84)
      const z=s*w*(.51-.256*radius*cos(a))
      const v=crown?(arch(.5+z/(2*w))-cornice)*(.45+.36*radius*sin(a)):.24+.205*radius*sin(a)
      return rear(z,cornice+v,.185)
    }),.057,7,.03)
    for(let i=0;i<3;i++)tube('brass',sample(10,u=>
      rear(s*w*(.05+(.29+.23*i)*u),low-1.09+sin(u*PI*.53)*(.57+i*.16),.16-.7*(1-u)**2)),.08,6,.034)
    const lamp=h=>rear(s*(w-.14),cornice+h)
    rod('walnut',lamp(-.13),lamp(.54),.073)
    rod('brass',lamp(.43),lamp(.55),.163,8,.225)
    rod('lamp',lamp(.55),lamp(.91),.165,6,.2)
    rod('brass',lamp(.91),lamp(1.17),.255,8,.039)
    for(let j=0;j<6;j++){
      const a=j/3*PI
      rod('walnut',lamp(.53).add(vec(.17*cos(a),0,.17*sin(a))),lamp(.93).add(vec(.215*cos(a),0,.215*sin(a))),.028,5)
    }
    bead('gold',lamp(1.18),.077)
  }
}
// Gilded sea bird in the round, with swept pinions following the beakhead.
function figurehead({part,bead,rod,tube},p){
  part('Figurehead')
  const at=(x,y,z=0)=>p.clone().add(vec(x,y,z))
  bead('brass',at(.04,.23),.44,.56,.32)
  tube('gold',sample(12,t=>at(.06+.52*t,.25+.64*t-.14*sin(t*PI))),.29,10,.17)
  bead('gold',at(.59,.89),.28,.23,.25)
  rod('brass',at(.77,.87),at(1.17,.71),.159,8,.026)
  for(const s of sides){
    bead('black',at(.68,.94,s*.225),.05)
    for(let k=0;k<6;k++){
      const u=k/5
      tube(k%2?'brass':'gold',sample(14,t=>at(-.06-t*(1.37-.83*u),.19+.44*t+.88*u*t-.44*sin(PI*t),s*(.18+(.63+.49*u)*t))),.14,7,.019)
    }
  }
}
