import {vec,mix,sample,PI,sin,max} from '../mesh.js'

// Complete the strakes around a broad bow or a curved counter. On fine
// ends the two sides run directly into the thickness of the post.
export function turnWales(shop,ends,face,strokes){
  for(const t of [0,1]){
    const sign=2*t-1
    if(face(t,1,1).z<.29)continue
    shop.note?.(t?'艏封板包边':'艉封板包边')
    const offset=(q,v,r)=>face(t,v,q).add(vec(sign*r,0,0))
    shop.grid('paint',12,5,(u,v)=>[offset(2*u-1,.847+.153*v,.023),u,v,.77+.22*v],!!t)
    for(const [m,v,r] of strokes){
      shop.tube(m,sample(12,u=>offset(2*u-1,v,.28*r)),r,8)
    }
    if(t&&ends.pram>.3){
      for(const side of [1,-1])for(const u of [.48,.92]){
        shop.tube('oak',sample(24,v=>offset(side*u,.22+.78*v,.066)),.088,8,.122)
        shop.bead('brass',offset(side*u,.918,.17),.064)
      }
    }
  }
}

// Continue the after stem above the gunwale. A high, rockered double end
// turns back towards the crew, a low stern finishes in a short post.
export function returnStem(shop,foot,e,decor){
  const {tube,bead}=shop
  const height=.81+e.paired*1.63
  const curl=e.paired*.57
  const path=(u,z=0)=>foot.clone().add(vec(
    -.75*sin(PI*u*.81)*u+curl*u**5,
    height*u-.33*e.paired*u**9,z))
  tube('walnut',sample(32,u=>path(u)),.235,10,.147)
  for(const s of [-1,1]){
    tube(decor?'gold':'oak',sample(32,u=>path(u,s*mix(.215,.134,u))),.054,7,.036)
  }
  bead(decor?'brass':'oak',path(1),.166,.166,.179)
  return path(1)
}

// The steering oar pivots on the starboard quarter, clear of the bank of
// rowing oars. Its two braces land on actual sampled points of the skin.
export function steeringOar(shop,skin,deck){
  const {rod,tube,grid,bead}=shop
  const t=5/64
  const land=skin(t,26/32),pivot=land.clone().add(vec(0,.12,.39))
  shop.note?.('侧舵支架')
  for(const p of [land,skin(t,20/32)])rod('oak',pivot,p,.117,8,.164)
  shop.note?.('侧舵与舵柄')
  const depth=pivot.y+max(.94,deck(.5)*.7)
  const at=(u,w=0,s=0)=>pivot.clone().add(vec(-1.5*u+w,-depth*u-.22*w,.64*u+s))
  rod('walnut',at(-.32),at(.98),.113,10,.081)
  bead('brass',pivot,.185)
  rod('oak',at(-.3),at(-.3).add(vec(.97,.12,-.94)),.083,8,.054)
  const edge=(u,q,s)=>at(.51+.58*u,q*(.07+.41*sin(PI*.79*u)**1.32),.067*s)
  for(const s of [-1,1]){
    grid('oak',10,3,(u,v)=>edge(u,2*v-1,s),s<0)
    grid('walnut',10,1,(u,v)=>edge(u,s,2*v-1),s>0)
  }
  for(const u of [0,1])grid('walnut',1,1,(v,q)=>edge(u,2*v-1,2*q-1),!!u)
  for(const f of [.3,.81])for(const s of [-1,1])rod('brass',edge(f,-1,s),edge(f,1,s),.035,6)
}

// The pintles follow the actual curved sternpost. The blade is backed by
// a stock and retains a small gap at the hinges under a round counter.
export function sternRudder(shop,face,top){
  const {tube,rod,bead,grid}=shop
  const pin=v=>face(0,.75*(1-v))
  const stock=v=>pin(v).add(vec(-.413,0,0))
  const blade=(u,v,q=0)=>stock(v).add(vec(-u*(.46+.74*sin(PI*v)**.86+.38*v),0,.139*q))
  shop.note?.('艉柱舵')
  const head=stock(0)
  rod('walnut',head.clone().setY(max(top,head.y+.12)),head,.18,9)
  tube('walnut',sample(24,stock),.194,9)
  for(const s of [-1,1])grid('hull',2,24,(u,v)=>[blade(u,v,s),v*.5,u*.28,.73],s===-1)
  grid('walnut',1,24,(u,v)=>blade(1,v,2*u-1),true)
  for(const v of [0,1])grid('walnut',1,1,(u,s)=>blade(u,v,2*s-1),!!v)
  for(const f of [5/24,12/24,20/24]){
    for(const s of [-1,1]){
      rod('cannon',blade(.78,f,s),blade(0,f,s),.06,6,.091)
      bead('brass',blade(.75,f,s),.082)
    }
    rod('cannon',stock(f-.022),stock(f+.022),.25)
    shop.note?.('尾舵支架')
    rod('cannon',stock(f),pin(f),.111)
    shop.note?.('艉柱舵')
  }
}
