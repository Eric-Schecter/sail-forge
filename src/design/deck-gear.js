import {vec,mix,sample,PI,cos,sin,abs,min,max} from '../mesh.js'
import {holds} from './working-deck.js'

const X=t=>32*t-16
const sides=[-1,1]

// Reserve a straight passage. Its planks follow the sheer, while each
// thwart is a short, level board supported by legs of different lengths.
function benches(shop,l,pins){
  const {deck,width,aftLimit,foreLimit,masts}=l
  const {box,grid,rod,tube,part}=shop
  const a=max(aftLimit+.006,.149),b=min(foreLimit-.006,.845)
  const lane=t=>min(.49,width(t)*.46)
  part('Thwarts')
  shop.note?.('中央走道与纵向围板')
  for(const s of sides){
    tube('walnut',sample(48,u=>{const t=mix(a,b,u);return vec(X(t),deck(t)+.086,s*lane(t))}),.085)
    const girder=(u,h)=>{
      const t=mix(a,b,u)
      return vec(X(t),deck(t)+h,s*(width(t)-.116))
    }
    grid('hull',48,3,(u,v)=>[girder(u,.018+.34*v),3*u,v*.34],s>0)
    tube('oak',sample(48,u=>girder(u,.365)),.067)
  }
  for(const s of [-1,0,1])grid(s?'oak':'spar',48,2,(u,v)=>{
    const t=mix(a,b,u)
    return vec(X(t),deck(t)+.064,(s+.48-v*.96)*lane(t)*.55)
  })
  const pitch=32*(b-a)/l.d.oars
  for(const {pin} of pins){
    const side=Math.sign(pin.z),t=(pin.x+16)/32
    const half=min(.253,pitch*.22)
    if(t-half/32<a||t+half/32>b)continue
    const outer=min(width(t-half/32),width(t+half/32))-.144
    const inner=max(lane(t)+.05,masts.some(m=>abs(m-t)<.03)?.58:0)
    if(outer-inner<.38)continue
    const at=(z,y)=>vec(pin.x,deck(t)+y,z*side)
    shop.note?.('桨座支柱')
    for(const z of [inner+.112,outer-.093])rod('walnut',at(z,0),at(z,.415),.073,6)
    shop.note?.('左右桨座与脚撑')
    box('oak',at((outer+inner)*.5,.441),2*half,.138,outer-inner)
    for(const z of [inner+.064,outer-.073])
      box('brass',at(z,.515),2*half+.009,.02,.055)
    rod('walnut',at(inner,.093),at(outer,.093),.062,6)
  }
}

// Windlass bearings are seated on a clear transverse slice of the bow.
// Search against mast partners, the forward stair and the heel of the spar.
function windlass(shop,l){
  const {forecastle,foreLimit,bowRise,breadth,floor,masts,keepClear,d}=l
  const a=bowRise?forecastle+.02:max(.71,foreLimit-.061)
  const b=bowRise?.877:min(.877,foreLimit-.012)
  if(b<=a||d.oars)return
  let t,score=-Infinity
  for(let i=0;i<=24;i++){
    const k=mix(a,b,i/24)
    if(masts.some(x=>abs(k-x)<.041)||keepClear.some(([left,right])=>100*k>=left-1&&100*k<=right+1))continue
    const value=min(1.68,breadth(k))-.45*abs(.842-k)
    if(value>score){t=k;score=value}
  }
  if(t==null||breadth(t)<.78)return
  const {rod,box,bead}=shop
  shop.note?.('艏楼起锚绞盘')
  const at=(z,y,x=0)=>vec(X(t)+x,floor(t)+y,z)
  const r=min(1.36,(breadth(t)-.17)*.78)
  rod('walnut',at(-r,.51),at(r,.51),.207,10)
  for(const s of sides){
    const z=s*r*.766
    box('oak',at(z,.334),.39,.714,.176)
    rod('brass',at(z,.707),at(z,.788),.134,8)
    for(let i=0;i<3;i++){
      const q=s*r*(.23+.102*i)
      rod('hemp',at(q,.51),at(q+s*.085,.51),.239,12)
    }
    const p=(a,k)=>at(s*r,.51+cos(a)*k,sin(a)*k)
    for(let i=0;i<6;i++){
      const angle=i*PI/3
      rod('spar',p(angle,.16),p(angle,.405),.044,6)
      bead('brass',p(angle,.405),.054)
    }
  }
  keepClear.push([100*t-2.7,100*t+2.7])
}

export function gear(shop,l,pins,house,pointed){
  const {masts,d,rowing,stairs,width,floor,keepClear,aft}=l
  if(rowing)benches(shop,l,pins)
  else holds(shop,l)
  shop.part('Working deck')
  shop.note?.('桅座与箍环')
  for(const t of masts){
    const r=min(width(t)*.68,.519)
    if(r<.28||stairs.some(s=>t>min(s.edge,s.end)-.02&&t<max(s.edge,s.end)+.02))continue
    const h=floor(t),at=y=>vec(X(t),h+y,0)
    shop.rod('walnut',at(-.077),at(.148),r,12,.926*r)
    shop.rod('brass',at(.122),at(.194),r*.965,12)
    for(const s of sides){
      const span=min(.84,width(t)-.094)
      shop.rod('oak',vec(X(t),h,s*span),at(.39),.103,6,.082)
    }
  }
  windlass(shop,l)
  if(house.end)keepClear.push([0,house.end*100+1.6])
  if(pointed||!d.gallery&&d.oars)return
  // Leave the mast clear and do not block the entrance to the upper deck.
  let station,score=-Infinity
  for(let i=0;i<48;i++){
    const t=mix(.038,aft-.021,i/47)
    if(t<house.end+.024||width(t)<.98||masts.some(x=>abs(x-t)<.027))continue
    if(stairs.some(s=>t>min(s.edge,s.end)-.017&&t<max(s.edge,s.end)+.017&&abs(s.z)-s.half<.9))continue
    const value=min(...masts.map(x=>abs(x-t)),.044)-.5*abs(t-aft+.04)
    if(value>score){score=value;station=t}
  }
  if(station!=null)keepClear.push([100*station-2,100*station+2])
  return station
}
