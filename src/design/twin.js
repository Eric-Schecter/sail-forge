import {armorBelt,copperBottom} from './armor.js'
import {vec,sample,mix,min,max,abs,pow,PI,sin,cos} from '../mesh.js'

const sides=[-1,1]
const X=t=>32*t-16
// The first grid triangle sits wholly on the centreline between the
// keel and sternpost. Omit it on both sides so no coincident fin remains.
const canoeCut={
  faces:Array.from({length:2*64*32-1},(_,i)=>i+1),
  rows:Array.from({length:33},(_,j)=>max(0,j*128-1))
}

// The loft describes each canoe. Constrain the learned half sections to a
// pair of long, double-ended hulls within the design's overall beam. Each
// has its own keel line, including at the two ends, and its own deck.
export function twinHull(shop,plan,loft,onDeck,bare){
  const {grid,rod,tube,box,part}=shop
  const B=32*plan.beam/plan.length
  const radius=min(1.58,B*.129),axis=B/2-radius
  const freeboard=.52+radius*(.42+.53*loft[32].rise)
  const depth=.36+radius*(.39+loft[32].keel)
  const stations=plan.rig.masts.map(m=>m.x*.01)
  const aft=min(.156,...stations.map(t=>t-.026))
  const forecastle=max(.844,...stations.map(t=>t+.026))
  const shapes=loft.map(({width,belly,rise,keel,fullness},i)=>{
    const t=i/64,u=2*t-1
    const end=max(0,1-t/aft,1-(1-t)/(1-forecastle))
    const lip=freeboard+(1.08+rise)*end**2
    const bottom=-depth*(.55*(1-u**4)+.45*keel/loft[32].keel)+.43*u**8
    // Blend out the transom at both ends. The inside and outside faces
    // meet exactly over all 33 samples of each stem, with no end cap.
    const half=.59*(1-u*u)+.41*mix(width,belly,.63)*(1-u**8)**.45
    return {lip,bottom,half,fullness}
  })
  const widest=max(...shapes.map(s=>s.half))
  function side(t,v,s,d,extra=0){
    const a=min(63,Math.floor(64*t)),q=64*t-a
    const at=k=>mix(shapes[a][k],shapes[a+1][k],q)
    const z=radius*at('half')/widest*pow(v,.77-.37*at('fullness'))*(1.34-.34*v)
    const x=X(t)-.93*(2*t-1)**7*(1-v)**1.26
    return vec(x,mix(at('bottom'),at('lip'),v),s*axis+d*(z+extra))
  }
  // The first two surfaces give the outside envelope for the slipway.
  // Pair the third and fourth with the first and second respectively.
  for(const out of [1,-1])for(const s of sides){
    const d=s*out
    shop.note?.((s<0?'左舟':'右舟')+(out>0?'外舷':'内舷'))
    grid('hull',64,32,(t,v)=>[side(t,v,s,d),3*t,1.42*v,.46+.54*v],d<0,canoeCut)
  }
  shop.note?.('龙骨与艏艉柱')
  for(const s of sides){
    tube('walnut',sample(64,t=>side(t,0,s,s)),.105,7)
    for(const t of [0,1])tube('walnut',sample(32,v=>side(t,v,s,s)),.105,7,.154)
  }
  onDeck?.()
  for(const s of sides){
    shop.note?.(s<0?'左舟铺板':'右舟铺板')
    // Stagger the rows at both tips so that each end cell terminates
    // in a single triangle and the edges match all 65 skin stations.
    grid('deck',63,1,(u,v)=>{
      const t=(63*u+v)/64
      return [side(t,1,s,1-2*v),t*3,v*.48,.86]
    })
    for(const d of sides){
      grid('paint',64,3,(t,v)=>[side(t,.72+.266*v,s,d,.021),t,v,.93],d<0)
      for(const [m,v,r] of [['walnut',.71,.058],['spar',.754,.032],['oak',1,.086]])
        tube(m,sample(64,t=>side(t,v,s,d,.029)),r,6)
    }
  }
  if(bare)return
  if(plan.armor&&plan.finish?.coverage!==0)for(const s of sides){
    const skin=(t,v,d,r)=>side(t,v,s,d,r)
    const section=t=>[0,skin(t,1,1).y,-skin(t,0,1).y]
    const hull={skin,section,aft,forecastle,endFace:(t,v)=>skin(t,v,1)}
    if(plan.armor==='copper'){
      // Water level comes from the narrow sections, before any end rake.
      const profile=shapes.map(({lip,bottom})=>({rise:lip,keel:-bottom}))
      copperBottom(shop,{...plan,endVersion:1},profile,hull)
    }else if(plan.armor==='iron'||plan.armor==='steel')armorBelt(shop,plan,hull)
  }

  const Y=freeboard+.58
  const floor=t=>max(Y,side(t,1,1,1).y+.16)
  // Shrouds lead to the outside of the rail, sheets to its inside.
  const width=()=>axis/.98
  const fairlead=t=>floor(t)+.41
  const deck=(t,h=0,z=0)=>vec(X(t),Y+h,z)
  const bow=deck(forecastle,.412),heel=deck(forecastle-.064)
  part('Deck fittings')
  shop.note?.('跨舟横梁与绞索')
  const steps=8
  for(let j=0;j<=steps;j++){
    const t=mix(aft,forecastle,j/steps)
    const tip=axis+.62
    const at=z=>deck(t,-.382,z)
    rod('oak',at(-tip),at(tip),.207,10)
    for(const s of sides){
      const z=s*axis
      rod('red',at(s*(tip-.102)),at(s*tip),.215,10)
      // Diagonal turns enclose the crossbeam and a fore-and-aft runner.
      for(const dir of sides)for(const k of [-1,0,1]){
        const x=X(t)+k*.061
        tube('hemp',sample(12,u=>vec(x+.302*cos(u*2*PI),Y-.296+.32*sin(u*2*PI),
          z+dir*(.327*cos(u*2*PI)-k*.061))),.036,5)
      }
      rod('walnut',deck(t,-.34,z),deck(t,.58,z),.087,7,.068)
      rod('hemp',deck(t,.345,z),deck(t,.476,z),.113,6)
    }
  }
  for(const s of sides){
    const z=s*axis
    rod('walnut',deck(aft,-.177,z),deck(forecastle,-.177,z),.148,8)
    rod('oak',deck(aft,-.227,z*.43),deck(forecastle,-.227,z*.43),.106,8)
    tube('spar',sample(64,t=>vec(X(t),fairlead(t),z)),.089,7)
    for(const end of [0,1]){
      const tip=side(end,1,s,s),dir=2*end-1
      const post=y=>tip.clone().add(vec(dir*y*.16,y,0))
      rod('oak',post(-.11),post(1.06),.145,8,.106)
      for(const y of [.03,.34,.75])rod('red',post(y),post(y+.12),.154,8)
      rod('hemp',post(.46),post(.63),.157,8)
      for(const f of [.45,.76]){
        const t=mix(end,end?forecastle:aft,f)
        rod('oak',side(t,1,s,1).setZ(z),vec(X(t),fairlead(t),z),.06,6)
      }
    }
  }
  shop.note?.('跨舟平台与桅座')
  // Individual transverse planks span the central channel, above the
  // water. Leave both canoe decks visible outboard of the lashings.
  const count=Math.ceil((forecastle-aft)*32/.48)
  const pitch=(forecastle-aft)*32/count
  for(let j=0;j<count;j++){
    const t=mix(aft,forecastle,(j+.5)/count)
    box(j%9===0?'spar':'deck',deck(t,-.078),pitch-.016,.155,2*axis-.37)
  }
  for(const t of [aft,forecastle]){
    for(const h of [0,.404])rod('oak',deck(t,h,-axis),deck(t,h,axis),.084,8)
    for(const s of [-1,0,1])rod('walnut',deck(t,-.22,s*axis*.48),deck(t,.53,s*axis*.48),.079,6)
  }
  for(const t of stations){
    box('walnut',deck(t,.071),.99,.195,1.23)
    rod('oak',deck(t,-.17),deck(t,.28),.379,12)
    rod('hemp',deck(t,.213),deck(t,.289),.392,12)
  }
  part('Hull')
  shop.note?.('纵向桅座承板')
  // A continuous king plank bears the mast steps, even when a refit
  // moves a foot onto a gap between the transverse planks.
  const run=(forecastle-aft)*32
  box('walnut',deck((aft+forecastle)/2,-.035),run,.157,1.59)
  grid('deck',40,4,(u,v)=>[deck(mix(aft,forecastle,u),.046,.73*(1-2*v)),u*2.3,v*.27,.95])
  part('Deck fittings')
  shop.note?.('桅座与前后栏')

  // Tiller over the after beam. The paddle rotates about an actual
  // rowlock and its broad lower blade dips below the waterline.
  shop.note?.('长舵桨')
  const fulcrum=deck(aft,.613,axis+.27)
  rod('oak',deck(aft,-.4,axis+.27),fulcrum,.107)
  const paddle=u=>fulcrum.clone().add(vec(-4.36*u,-(fulcrum.y+.82)*u,1.14*u))
  rod('walnut',paddle(-.384),paddle(1.06),.081,8,.132)
  rod('hemp',paddle(-.064),paddle(.067),.163)
  for(const d of sides){
    tube('oak',sample(8,u=>paddle(.6+.5*u).add(vec(0,0,d*.217*sin(u*PI*.8)))),.095,7,.067)
  }

  // Keep a clear bay between the mast steps and leave room for refits.
  const boundaries=[aft,...stations,forecastle]
  let bay=0
  for(let j=1;j<boundaries.length-1;j++){
    if(boundaries[j+1]-boundaries[j]>boundaries[bay+1]-boundaries[bay])bay=j
  }
  const center=X((boundaries[bay]+boundaries[bay+1])/2)
  const length=min(5.83,(boundaries[bay+1]-boundaries[bay])*32-1.98)
  const span=min(1.72,axis*.61)
  const keepClear=[]
  if(length>1.5){
    shelter(shop,center,Y,length,span)
    const mid=(center+16)/.32,half=(length*.5+.74)/.32
    keepClear.push([mid-half,mid+half])
  }
  const clearance=(x,z)=>{
    const t=(x+16)/32
    if(t<0||t>1||abs(z)>B/2+.44)return -Infinity
    if(length>1.5&&abs(x-center)<length*.5+.17&&abs(z)<span+.2)return Y+2.14
    return floor(t)+.57
  }
  return {width,floor,deck:floor,heel,bow,aft,forecastle,fairlead,clearance,keepClear,levels:0,pins:[]}
}

function shelter(shop,cx,Y,length,w){
  const {rod,tube,grid}=shop
  shop.note?.('低篷与草席')
  const at=(u,y,z)=>vec(cx+(u-.5)*length,Y+y,z)
  const roof=(u,v)=>at(u,.63+1.33*sin(v*PI)-.118*sin(u*PI),w*(1-2*v))
  for(const s of sides){
    for(const t of [.034,.5,.966])rod('oak',at(t,0,w*s),at(t,.663,w*s),.069,6)
    rod('walnut',at(0,.621,w*s),at(1,.621,w*s),.085,6)
    for(const y of [.13,.31,.49])rod('spar',at(.03,y,w*s),at(.97,y,w*s),.074,6)
  }
  for(const t of [.034,.966]){
    rod('walnut',at(t,0,0),roof(t,.5),.076,7)
    rod('spar',at(t,.586,-w),at(t,.586,w),.065,6)
  }
  grid('deck',16,16,(u,v)=>[roof(u,v),u*1.51,v,.8+.18*sin(v*PI)])
  for(let j=0;j<=10;j++){
    tube(j%5?'hemp':'walnut',sample(16,v=>roof(j/10,v)),j%5?.025:.065,6)
  }
  tube('oak',sample(16,u=>roof(u,.5)),.081,7)
  for(const v of [.10,.90])tube('red',sample(16,u=>roof(u,v)),.046,7)
}
