import {vec,mix,sample,PI,cos,sin,min,max,abs} from '../mesh.js'
import {batteryHeight,gunDeck} from './battery.js'
import {rowing} from './fittings.js'
import {sternRudder} from './end-timbers.js'
import {carveFigure} from './figure-carving.js'

const sides=[-1,1],X=t=>32*t-16

// The roof bears directly on the two gun walls. Both the crown and its
// armour pattern follow the sampled beam and sheer of this particular hull.
export function carapace(shop,plan,body){
  const {part,grid,tube,rod,bead}=shop
  const {width,deck,endFace}=body
  const layout={...plan.deck,ram:0,bulwark:plan.deck.bulwark||54,sweepSpan:plan.deck.sweepSpan||19}
  const aft=4/64,forecastle=60/64
  const walls={...body,aft,forecastle,bowRise:0,raised:0}
  part('Broadside')
  const seats=gunDeck(shop,layout,walls)
  const pins=layout.oars||layout.shields?rowing(shop,layout,walls):[]
  const height=batteryHeight(layout)
  const span=t=>width(t)+.074-height*.047
  const rise=t=>min(2.17,.465*span(t))*(.69+.31*sin(PI*t))
  const roof=(t,q,h=0)=>vec(X(t),deck(t)+height+h+rise(t)*(1-q*q),span(t)*q)
  const floor=t=>roof(t,0).y
  const fairlead=t=>deck(t)+height+.195
  part('Deck fittings')
  sternRudder(shop,endFace,deck(0))
  for(const t of [aft,forecastle]){
    const end=t===aft?0:1
    shop.note?.(end?'前舱封板与艏栏':'后舱封板与艉栏')
    grid('hull',32,5,(u,v)=>{
      const q=2*u-1,p=roof(t,q)
      return [p.setY(mix(deck(t),p.y,v)),u,v*.68,.61+.28*v]
    },!!end)
    tube('walnut',sample(32,u=>roof(t,2*u-1)),.134,8)
    tube('brass',sample(32,u=>roof(t,2*u-1,.079)),.079,7)
    for(const q of [-.88,-.62,-.33,0,.33,.62,.88]){
      const p=roof(t,q)
      rod('paint',p.clone().setY(deck(t)),p,.095,7)
    }
    const rail=(st,h,s)=>vec(X(st),deck(st)+h,s*width(st))
    for(const h of [.32,.72]){
      const m=h>.5?'walnut':'brass'
      for(const s of sides)tube(m,sample(6,u=>rail(mix(end,t,u),h,s)),.067,7)
      rod(m,rail(end,h,-1),rail(end,h,1),.067,7)
    }
    for(const s of sides)for(const k of [0,.5]){
      const st=mix(end,t,k),p=rail(st,.78,s)
      rod('walnut',rail(st,0,s),p,.084,7)
      bead('brass',p,.113)
    }
  }
  part('Carapace')
  shop.note?.('龟背拱甲')
  grid('cannon',56,32,(u,v)=>roof(mix(aft,forecastle,u),1-2*v))
  for(const s of sides){
    const edge=(q,h)=>sample(56,u=>roof(mix(aft,forecastle,u),s*q,h))
    tube('walnut',edge(.997,.097),.117,8)
    tube('brass',edge(.962,.093),.055,7)
    tube('gold',edge(.06,.032),.044,6)
  }
  grid('paint',56,4,(u,v)=>roof(mix(aft,forecastle,u),.06-.12*v,.039))
  scales(shop,aft,forecastle,roof)
  const heel=roof(forecastle,0)
  const bow=layout.beak===3?dragon(shop,heel,deck(1)):heel.clone()
  if(layout.beak&&layout.beak!==3){
    const seat=vec(16.2,deck(1)+.78,0)
    part('Beakhead')
    rod('walnut',endFace(1,1),seat,.236,8)
    carveFigure(shop,seat,plan)
  }

  // The running rig lands on the curved roof. The mast and shrouds land
  // at different elevations even though their station may be the same.
  const sheetPin=(t,s)=>{
    const st=max(aft,min(forecastle,t))
    return roof(st,.16*s,.017)
  }
  function clearance(x,z){
    const t=(x+16)/32
    if(t>=forecastle&&x<=bow.x+2.5&&abs(z)<1.42)return bow.y+.97
    if(t<0||t>1||abs(z)>width(t)+.37)return -Infinity
    if(t<aft||t>forecastle)return deck(t)+.86
    return roof(t,z/span(t),.62).y
  }
  return {width,deck,floor,heel,bow,aft,forecastle,pins,seats,fairlead,sheetPin,
    levels:0,castle:null,keepClear:[],clearance}
}

// A staggered hexagonal lattice. Emit three edges per cell so neighbouring
// plates share one seam. Use a local surface normal for each boarding spike.
function scales(shop,a,b,roof){
  const {tube,rod}=shop
  const n=16,m=3.5
  const point=(i,j,h=0)=>roof(mix(a,b,i/n),j/m,h)
  const edges=[[-.5,-1/3],[0,-2/3],[.5,-1/3],[.5,1/3]]
  shop.note?.('六角甲片与防登船铁钉')
  for(let j=-3;j<=4;j++)for(let i=abs(j%2)*.5;i<=n;i++){
    for(let k=0;k<3;k++){
      const [x,y]=edges[k],[dx,dy]=edges[k+1]
      if(i+x<0||i+dx>n)continue
      const from=j+y,to=j+dy
      const cut=value=>max(0,min(1,(value-from)/(to-from)))
      const start=cut(from<to?-m:m),end=cut(from<to?m:-m)
      if(end-start<.01)continue
      tube('brass',sample(3,u=>{
        const v=mix(start,end,u)
        return point(i+mix(x,dx,v),mix(from,to,v),.007)
      }),.022,5)
    }
    if(j===0||j>3||i===0||i===n)continue
    const origin=point(i,j)
    const normal=point(i,j+.04).sub(point(i,j-.04)).cross(point(i+.04,j).sub(point(i-.04,j))).normalize()
    const at=h=>origin.clone().addScaledVector(normal,h)
    const length=.52*(1-.065*abs(j))
    rod('brass',at(-.045),at(.081),.146,8,.104)
    rod('cannon',at(.076),at(length),.108,7,.009)
  }
}

// A swept carved neck and paired antlers frame the forestay attachment.
// Model the open jaw, fangs and long curled whiskers in the head frame.
function dragon(shop,heel,stem){
  const {part,bead,rod,tube}=shop
  part('Beakhead')
  shop.note?.('盘龙艏柱与雕首')
  const head=vec(16.58,max(stem+3.39,heel.y+1.67),0)
  const at=(x,y,z=0)=>head.clone().add(vec(x,y,z))
  const foot=heel.clone().add(vec(-.48,-1.18,0))
  const neck=(u,z=0)=>foot.clone().lerp(head,u).add(vec(.33*sin(u*PI*2),.19*sin(u*PI),z))
  tube('paint',sample(22,u=>neck(u)),.878,12,.52)
  for(let i=2;i<10;i++){
    const u=i/11,r=mix(.895,.565,u)
    rod(i%3?'brass':'gold',neck(u),neck(u+.013),r,12)
  }
  for(const s of sides){
    tube('gold',sample(22,u=>neck(u,s*mix(.859,.519,u))),.074,7)
    for(let j=0;j<4;j++){
      const base=neck(.64+.102*j,s*.31)
      tube('red',[base,base.clone().add(vec(-.69,.47,s*.24)),base.clone().add(vec(-1.19,.54,s*.36))],.23,7,.021)
    }
  }
  bead('gold',head,.948,.813,.785)
  bead('black',at(1.09,-.301),.919,.312,.528)
  bead('red',at(1.28,-.493),.873,.132,.53)
  bead('brass',at(1.024,-.694),1.174,.184,.643)
  bead('gold',at(1.194,.126),1.054,.304,.641)
  bead('brass',at(1.941,.241),.477,.361,.632)
  for(const s of sides){
    const p=(x,h,z)=>at(x,h,z*s)
    const curl=(m,points,r,end)=>tube(m,points.map(a=>p(...a)),r,8,end)
    shop.note?.((s<0?'左':'右')+'侧龙角、眼眶与长须')
    curl('brass',[[-.28,.47,.39],[-.58,1.025,.635],[-1.22,1.32,.81],[-1.57,1.715,.868]],.195,.029)
    rod('gold',p(-.764,1.103,.678),p(-.725,1.65,.729),.089,7,.012)
    bead('black',p(.355,.195,.672),.297,.247,.153)
    bead('red',p(.432,.189,.774),.168,.166,.094)
    bead('gold',p(.497,.231,.851),.059)
    curl('brass',[[.821,.384,.584],[.339,.481,.741],[-.241,.691,.774],[-.799,.725,.996]],.139,.032)
    bead('black',p(2.168,.353,.473),.128,.084,.099)
    for(let i=0;i<3;i++){
      const x=1.098+i*.369
      rod('gold',p(x,.044,.463),p(x-.071,i===2?-.453:-.337,.49),.103,7,.018)
    }
    curl('gold',[[1.831,.103,.497],[1.744,-.053,.948],[1.293,-.117,1.275],[.494,.156,1.31],[-.152,-.145,1.227],[-.596,-.629,1.165]],.067,.019)
    curl('brass',[[.594,-.44,.41],[.483,-1.069,.558],[.198,-1.353,.624]],.14,.019)
  }
  return at(-.443,.589)
}
