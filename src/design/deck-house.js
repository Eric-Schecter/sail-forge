import {vec,mix,sample,PI,sin,min,max} from '../mesh.js'

const sides=[-1,1]

// Size the upper cabin from its actual supporting deck and the first mast.
// Keep a passage outside and space for the projecting edge of each roof.
export function deckHouse(shop,l,rig,pointed){
  const {d,deck,width,rear,raised,oriental,armed,rowing}=l
  const none={start:0,end:0,top:0,half:0}
  if(!d.cabin)return none
  const {part,box,tube,rod,bead,grid}=shop
  const canvas=d.cabin===3||rowing
  const terrace=armed&&!oriental&&!canvas&&!d.bulwark
  const eaves=oriental?.405:canvas?.22:.245
  const mast=rig.masts[0],rake=max(0,mast?.rake??0)*PI/180
  const start=pointed?min(.063,rear*.37):.013
  const limit=min(.212,rear-.012,((mast?.x??100)*.32-.53-eaves-rake*5.4)/32)
  // Reserve a strip of deck between the cabin and the next drop for the
  // foot of a ladder. A short house can only carry a closed roof.
  const end=terrace&&rear-start>.084?min(limit,rear-.04):limit
  const span=(end-start)*32
  if(span<.78)return none
  const x=u=>mix(start,end,u)
  const base=u=>deck(x(u))+raised
  const h=min(canvas?2.15:2.04,1.25+.184*span)
  const half=min(...sample(9,u=>width(x(u))))-min(.48,width(start)*.25)
  const w=min(3.12,half)
  if(w<.39)return none
  const walkable=terrace&&w>=1.24&&rear-end>=.039
  const lintel=max(...sample(10,base))+h
  const at=(u,y,z)=>vec(32*x(u)-16,y,z)
  const edge=(u,v,z)=>at(u,mix(base(u),lintel,v),z)
  const roof=w+eaves
  const red=oriental?'red':'paint'
  const gilt=d.decor?'gold':'oak'
  part('Sterncastle')
  const count=max(2,Math.round(span/1.19))
  shop.note?.('舱楼支柱')
  for(const s of sides)for(let i=0;i<=count;i++){
    const u=i/count
    rod(oriental?'red':'walnut',edge(u,0,s*w),edge(u,1,s*w),.086,8)
  }
  shop.note?.(canvas?'拱顶帐幔':'舱窗与门楣')
  for(const s of sides){
    for(let i=0;i<=count;i++){
      const u=i/count
      for(const v of [.12,.85])rod(gilt,edge(u,v,s*w),edge(u,v+.06,s*w),.108,7)
      if(canvas&&i>0){
        const cover=(t,v)=>edge((i-1+t)/count,1-.155*v*(1+.51*sin(t*PI)),s*(w+.025))
        grid('red',12,3,cover)
        tube('gold',sample(12,t=>cover(t,1)),.043,6)
        bead('brass',cover(.5,1),.063,.13,.063)
      }
    }
    if(canvas)continue
    grid(red,24,4,(u,v)=>[edge(u,v,s*w),u,v,.6+.34*v],s<0)
    for(const v of [.08,.32,.88,1])tube(v===.32?gilt:'walnut',sample(20,u=>edge(u,v,s*(w+.04))),.06)
    for(let i=0;i<count;i++){
      const p=(a,b)=>edge((i+.105+.79*a)/count,.38+b*(.39+(oriental?0:.087*sin(PI*a))),s*(w+.069))
      grid('window',9,3,p,s<0)
      for(const v of [0,.46,1])tube(gilt,sample(10,u=>p(u,v)),v===.46?.023:.041)
      for(let j=0;j<=3;j++)rod(gilt,p(j/3,0),p(j/3,1),.027,6)
    }
  }
  for(const u of [0,1]){
    if(!canvas){
      const H=lintel-base(u),sign=u?1:-1
      box(red,edge(u,.5,0),.106,H,2*w)
      const front=(z,v)=>edge(u,v,z).add(vec(.078*sign,0,0))
      const door=min(.566,w*.61)
      for(const s of sides){
        box('hull',front(s*door*.5,.42),.085,.811*H,door*.98)
        rod(gilt,front(s*door,0),front(s*door,.88),.066,6)
        bead('brass',front(s*.16*door,.4).add(vec(.064*sign,0,0)),.055)
        if(w<1.18||walkable&&s>0&&u===1)continue
        const win=(q,v)=>front(s*mix(door+.17,w-.13,q),.31+.44*v)
        grid('window',3,2,win)
        for(const v of [0,.49,1])rod(gilt,win(0,v),win(1,v),.032)
        for(const q of [0,.5,1])rod(gilt,win(q,0),win(q,1),.03)
      }
      rod(gilt,front(-w,.88),front(w,.88),.077)
    }else{
      // An open stern pavilion with an upholstered settle under the arch.
      if(!u){
        box('walnut',edge(.03,.103,0),.31,.21*h,w*1.8)
        box('red',edge(.03,.239,0),.53,.143,w*1.85)
        box('red',edge(0,.41,0),.12,.33*h,w*1.8)
      }
      for(const s of sides)rod(gilt,edge(u,.69,s*w),edge(u,1,s*w*.65),.066)
    }
    rod('walnut',edge(u,1,-w),edge(u,1,w),.099,8)
  }

  const over=eaves/span
  const beam=(u,y,z)=>at(mix(-over,1+over,u),lintel+y,z)
  for(const s of sides)rod('walnut',beam(0,0,s*w),beam(1,0,s*w),.115,8)
  let top=lintel
  if(walkable){
    // A flat, walkable poop above the great cabin. Cut a gate in the
    // forward rail for the ladder and tie the cantilever to the corner posts.
    shop.note?.('艉楼顶层与围栏')
    const rim=(u,v,y)=>beam(u,y,roof*v)
    box('walnut',rim(.5,0,.022),span+2*eaves,.19,2*roof)
    grid('deck',12,10,(u,v)=>[rim(u,1-2*v,.131),u,2*v])
    function rail(point,n){
      for(const y of [.11,.36,.68])tube(y===.36?'oak':gilt,sample(n,u=>point(u,y)),.058)
      for(let i=0;i<=n;i++){
        rod('walnut',point(i/n,.11),point(i/n,.68),.045,6)
        if(i%2===0)bead(gilt,point(i/n,.69),.072)
      }
    }
    for(const s of sides){
      rail((u,y)=>rim(u,s,y),count*2)
      for(const u of [0,1])rod('oak',edge(u,.75,s*w),rim(u,s,.04),.082)
    }
    rail((u,y)=>rim(0,2*u-1,y),max(4,Math.ceil(w/.25)))
    const z=w-.321,half=.31,foot=end+(eaves+.496)/32
    for(const [a,b] of [[-roof,z-half],[z+half,roof]])
      rail((u,y)=>beam(1,y,mix(a,b,u)),Math.ceil((b-a)/.46))
    shop.note?.('艉楼顶梯')
    const rung=(t,offset)=>vec(32*mix(foot,end+eaves/32,t)-16,mix(deck(foot)+raised,lintel+.13,t),z+offset)
    for(const s of sides)rod('walnut',rung(0,s*half),rung(1,s*half),.058,7)
    const steps=Math.ceil((lintel+.13-deck(foot)-raised)/.28)
    for(let i=1;i<steps;i++)rod('oak',rung(i/steps,-half),rung(i/steps,half),.067,7)
    top+=.84
  }else if(oriental&&!canvas){
    // A swept roof on projecting rafters. Large houses carry a raised
    // lantern over the ridge, sized from the roof below.
    shop.note?.('起翘瓦顶与高窗')
    const ridge=.49+.16*w
    function roofTier(size,level,rise){
      for(const s of sides){
        const p=(u,v)=>beam(.5+(u-.5)*size,level+rise*(1-v)**1.52+
          (.18+.17*size)*(2*u-1)**4*v**2,roof*v*s*size)
        grid('paint',28,10,p,s>0)
        for(const u of [0,1]){
          tube('gold',sample(15,v=>p(u,v)),.071,6)
          const tip=p(u,1)
          rod('gold',tip,tip.clone().add(vec(.084*(u*2-1),.285,.148*s)),.075,7,.014)
        }
        tube('walnut',sample(28,u=>p(u,1)),.106)
        tube('gold',sample(28,u=>p(u,1).add(vec(0,.055,s*.082))),.037)
        const ribs=Math.ceil(span*size/.27)
        for(let i=1;i<ribs;i++)tube('walnut',sample(10,v=>p(i/ribs,v)),.033,6)
      }
      rod('gold',beam((1-size)/2,level+rise,0),beam((1+size)/2,level+rise,0),.098)
    }
    roofTier(1,.04,ridge)
    const second=span>2.58&&w>1.45&&d.cabin===2
    if(second){
      const length=(span+2*eaves)*.51
      box('red',beam(.5,ridge*.75,0),length,ridge*1.04,roof*.85)
      for(const s of sides){
        box('window',beam(.5,ridge*1.064,s*roof*.428),length*.87,.33,.065)
        for(let i=-3;i<=3;i++)rod('gold',beam(.5+i*.071,ridge*.89,s*roof*.446),beam(.5+i*.071,ridge*1.23,s*roof*.446),.034)
      }
      roofTier(.64,ridge*1.27,.54)
    }
    top+=second?ridge*1.27+.74:ridge+.21
  }else{
    const height=(canvas?.56:.218)*roof
    const p=(u,v)=>beam(u,.06+height*(1-v*v)-(canvas?.14:0)*sin(u*PI)**2,roof*v)
    // Individual stretched panels share their seams and framed spring line.
    const panels=canvas?count*2+1:1
    for(let i=0;i<panels;i++){
      grid(canvas?(i%2?'red':'paint'):'hull',8,20,(u,v)=>p((i+u)/panels,2*v-1),true)
      if(i)tube(gilt,sample(20,v=>p(i/panels,2*v-1)),.043)
    }
    for(const s of sides)tube(gilt,sample(28,u=>p(u,s)),.089)
    for(const u of [0,1]){
      tube(gilt,sample(24,v=>p(u,2*v-1)),.096)
      grid(canvas?'red':'paint',20,2,(v,k)=>{
        const q=2*v-1
        return beam(u,k*(.06+height*(1-q*q)),roof*q)
      },!!u)
      if(canvas)bead('gold',p(u,0).add(vec(0,.064,0)),.131,.264,.131)
    }
    top+=height+.39
  }
  return {start,end:end+eaves/32,top,half:roof}
}
