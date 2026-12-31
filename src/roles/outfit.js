import {vec,mix,sample,PI,cos,sin,min,max,abs,random} from '../mesh.js'
import {X} from '../design/hull.js'
const sides=[-1,1]
const T=x=>x/32+.5

// Locate the working stretch of rail between actual shrouds. A hand-edited
// 5-mast ship may need a different bay from a sail plan with two masts.
function openBay(ship,plan){
  const a=max(ship.aft+.036,(ship.workAft??0)+.012,plan.deck.cargo?max(.29,ship.aft+.03)+(plan.deck.cargo-1)*.042+.023:0)
  const b=min(ship.forecastle-.026,(ship.workFore??1)-.012)
  const reserved=plan.rig.masts.map(m=>[m.x/100-.111,m.x/100+.025])
  let start=a,best=null
  for(const [l,r] of [...reserved,[b,1]]){
    const end=min(b,l)
    if(end-start>.037){
      const center=mix(start,end,.5)
      const score=min(.26,end-start)-.41*abs(center-.561)
      if(!best||best.score<score)best={start,end,score,center}
    }
    start=max(start,r)
  }
  return best??{start:a,end:b,center:mix(a,b,.5)}
}
export function outfit(shop,ship,plan){
  const {deck:d}=plan
  ship.obstacles=[]
  const inventory={guns:d.guns*(2*d.ports-d.guns+1)+(ship.castle?.gunPorts||0),deckGuns:0,crates:0,derricks:0,boats:0}
  if(d.carapace||d.twin)return inventory
  if(!d.outfit||d.outfit==='none')return inventory
  const bay=openBay(ship,plan)
  if(d.outfit==='war'){
    if(d.guns)battery(shop,ship,plan,bay,inventory)
    if(plan.rig.flags&&!(d.bulwark&&ship.castle))ensign(shop,ship,!!plan.hullMix)
  }
  if(d.outfit==='trade')freight(shop,ship,plan,bay,inventory)
  if(d.outfit==='scout')survey(shop,ship,plan,bay,inventory)
  return inventory
}

function battery({part,box,rod,bead,rope},ship,p,bay,count){
  part('Gun carriages')
  const seats=ship.seats?.filter(t=>t>=bay.start&&t<=bay.end)
  const n=min(p.deck.battery,seats?seats.length:max(1,Math.floor((bay.end-bay.start)*32/1.85)))
  for(const sign of sides)for(let i=0;i<n;i++){
    const t=seats?seats[Math.floor((i+.5)*seats.length/n)]:mix(bay.start,bay.end,(i+.5)/n),w=ship.width(t)
    if(w<1.89)continue
    const k=min(1,(w-1)/1.64)
    const at=(x,h,z)=>vec(X(t)+x*k,ship.deck(t)+h,sign*(w+z*k))
    box('walnut',at(0,.32,-.85),.85*k,.19,1.3*k)
    for(const s of sides){
      box('red',at(s*.332,.58,-.87),.18*k,.62,1.26*k)
      box('spar',at(s*.332,.84,-.61),.19*k,.15,.75*k)
      for(const z of [-1.31,-.52]){
        rod('tar',at(s*.39,.18,z),at(s*.57,.18,z),.187,9)
        rod('brass',at(s*.54,.18,z),at(s*.59,.18,z),.08,8)
      }
      rope(at(s*.31,.83,-.84),at(s*.67,.53,-.04),.038,.26,'hemp')
    }
    const axis=z=>at(0,(seats?.78:.96)+.10*z,z)
    rod('cannon',axis(-1.39),axis(seats?.178:.82),.262*k,12,.174*k)
    bead('cannon',axis(-1.39),.251*k)
    for(const z of seats?[-1.37,-1.18,-.72]:[-1.37,-1.18,-.72,.57,.78])rod(z<0?'brass':'cannon',axis(z-.053),axis(z+.051),k*(z<-.9?.27:z<0?.245:.213),12)
    if(!seats)rod('black',axis(.825),axis(.848),.141*k,12)
    ship.obstacles.push({x:X(t),lo:ship.deck(t)+.29,hi:ship.deck(t)+1.34,radius:.41,sign})
    count.deckGuns++
  }
}
function ensign({part,rod,bead,grid,tube,seam},ship,bands){
  part('Naval ensign')
  const staff=h=>vec(-15.81-h*.122,ship.floor(.005)+h,0)
  rod('walnut',staff(0),staff(4.65),.092,9,.052)
  bead('gold',staff(4.67),.15)
  const cloth=(u,v)=>staff(4.49-1.86*v).add(vec(-3.66*u,.27*sin(PI*2*u)-.54*u,.46*u*sin(PI*2*u-.95*v)))
  grid('red',28,8,cloth)
  for(const v of (bands?[0,.16,.84,1]:[0,.5,1])){
    const stripe=tube('gold',sample(24,t=>cloth(t,v)),v===.5?.064:.037,6)
    seam?.(stripe,0,v,1,v)
  }
  if(bands)return
  const cross=tube('gold',sample(8,t=>cloth(.32,t)),.073)
  seam?.(cross,.32,0,.32,1)
}
// The top battens bear the next crate. Use their actual upper face for
// both the stack pitch and the height of the lashing.
const crateHeight=.943+.046/2
function crate({box,rod},origin,size,mark){
  const {x,y,z}=origin
  const at=(a,b,c)=>vec(x+a*size,y+b*size,z+c*size)
  box('hull',at(0,.467,0),.931*size,.934*size,.936*size)
  for(const s of sides){
    for(const h of [.07,.89]){
      box('deck',at(0,h,s*.47),size,.115*size,.082*size)
      box('oak',at(s*.476,h,0),.073*size,.105*size,.858*size)
    }
    for(const a of sides)box('oak',at(s*.421,.472,a*.474),.109*size,.741*size,.065*size)
    rod('deck',at(-.356,.147,s*.487),at(.356,.806,s*.487),.077*size,4)
    rod('deck',at(s*.48,.146,-.354),at(s*.48,.806,.354),.074*size,4)
    for(const h of [.326,.587])box('walnut',at(0,h,s*.474),.76*size,.019*size,.015*size)
    box(mark?'paint':'hemp',at(s*.24,.943,0),.065*size,.046*size,.967*size)
    for(const a of sides)box('cord',at(s*.24,.486,a*.512),.041*size,.93*size,.037*size)
  }
}
function freight(shop,ship,p,bay,count){
  const {part,box,rod,tube,rope,bead}=shop
  const rng=random(p.seed^0xfee7700)
  const span=32*(bay.end-bay.start),length=min(6.6,span)
  const n=min(5,max(1,Math.floor(length/1.2)))
  const rowing=!!(p.hullMix&&p.deck.oars)
  const margin=rowing?1.12:.14
  const size=min(1.38,length/n*.9,max(.55,(ship.width(bay.center)-(rowing?2.47:1.49))*.79))
  const start=X(bay.center)-(n-1)*size*.542
  part('Lashings and hold cargo')
  for(const side of sides)for(let j=0;j<n;j++){
    const x=start+j*size*1.084,t=T(x),w=ship.width(t)
    const inside=min(w,ship.width(T(x-size*.53)),ship.width(T(x+size*.53)))
    if(inside<size+(rowing?2.4:1.42)||size<.72||!rowing&&side===1&&j===Math.floor(n/2))continue
    const z=side*(inside-size*.65-margin)
    const layers=(j>0&&j<n-1||rng()>.61)?p.deck.stacks:1
    for(let i=0;i<layers;i++){
      crate(shop,vec(x,ship.deck(t)+i*size*crateHeight,z),size,i)
      count.crates++
    }
    // Seagoing cargo stays lashed to the deck, including single crates.
    const at=(h,b)=>vec(x,ship.deck(t)+size*h,z+size*side*b)
    tube('hemp',[at(0,-.61),at(crateHeight*layers,-.54),at(crateHeight*layers,.54),at(0,.61)],.038,5)
  }
  // Keep the derrick in the reserved gap beside the starboard cargo.
  // In sailing trim the boom is topped up and secured to its post.
  if(rowing||span<1.05)return
  const x=start+Math.floor(n/2)*size*1.084,t=T(x),w=ship.width(t)
  if(w<1.9)return
  part('Cargo derrick')
  const foot=vec(x,ship.deck(t),w-.95)
  const at=(h,offset=0,dx=0)=>foot.clone().add(vec(dx,h,offset))
  box('walnut',at(.17),.8,.36,.8)
  rod('spar',at(0),at(5.62),.215,10,.14)
  bead('brass',at(5.62),.21)
  for(const h of [.38,.99,1.29,4.88,5.38])rod('brass',at(h),at(h+.103),h<2?.235:.177,10)
  for(const sign of sides){
    const station=min(bay.end-.008,max(bay.start+.004,t+sign*min(.049,span/74)))
    rope(at(5.23),vec(X(station),ship.deck(station)+.12,ship.width(station)-.29),.043,.052,'cord')
  }
  const heel=at(1.1,-.34),boom=at(5.12,-.56)
  rod('brass',at(1.1),heel,.116)
  rod('oak',heel,boom,.157,10,.115)
  rope(at(5.39),boom,.052,.024)
  for(const h of [1.36,4.58])for(const dy of [-.05,.05])
    tube('hemp',sample(20,t=>at(h+dy,-.23+.46*cos(2*PI*t),.226*sin(2*PI*t))),.036,6)
  // The two tackle blocks are held taut against a lower deck fastening.
  const block=h=>at(h,-.61,.235)
  rod('brass',boom,block(4.94),.055)
  rod('brass',at(.24,-.33,.235),block(.64),.063)
  for(const h of [4.94,.64])bead('walnut',block(h),.132,.185,.106)
  for(const sign of sides)
    rope(at(4.94,-.61,.235+sign*.095),at(.64,-.61,.235+sign*.095),.029,.013,'hemp')
  count.derricks++
}

// A proper open boat with a sheer line, lapstrakes, internal timbers,
// thwarts, oars and two sets of running blocks. No scaled copy of the hull.
function survey(shop,ship,p,bay,count){
  const {part,box,rod,tube,rope,bead,grid}=shop
  part('Survey launch')
  const t=bay.center,cx=X(t),cy=ship.deck(t)-.26
  const length=min(6.64,max(4.44,(bay.end-bay.start)*34))*p.deck.tender/100
  const beam=length*.298
  let limit=0
  for(let j=0;j<=12;j++)limit=max(limit,ship.width(t+(j/12-.5)*length/32))
  const cz=limit+beam*.51+.47
  const frame=(a,v,s,inside=0)=>{
    const r=2*a-1
    const profile=.013+.487*Math.pow(max(0,1-r*r),.74)*(1-.16*r)
    const z=beam*profile*(.115+.885*Math.pow(v,.53))
    return vec(cx+r*length*(.47+.03*v),cy+.91*v+(.34*r*r+.079*r)*(.74+.26*v),cz+s*max(.009,z-inside))
  }
  tube('walnut',sample(30,u=>frame(u,0,0)),.083,7)
  for(const s of sides){
    for(let i=0;i<5;i++){
      const skin=(a,b)=>frame(a,(i+b)/5,s)
      grid(i===4?'paint':i===3?'deck':'hull',30,3,(a,b)=>[skin(a,b),a*2,b*.35,.63+.068*i],s<0)
      tube(i===4||i===3?'gold':'walnut',sample(30,u=>skin(u,1)),i===4?.062:.032,6)
    }
    for(const a of [.09,.22,.33,.45,.56,.68,.8,.91])
      tube('oak',sample(8,v=>frame(a,v,s,.046)),.055,6)
  }
  for(const a of [0,1])grid('walnut',2,8,(u,v)=>frame(a,v,2*u-1))
  for(const a of [.18,.36,.56,.758]){
    const width=abs(frame(a,.78,1).z-cz)*2
    box('deck',frame(a,.78,0),.29,.106,width)
  }
  for(const s of sides){
    const at=(a,d=0)=>frame(a,.88,0).add(vec(0,.07,s*(.24+d)))
    rod('walnut',at(.18),at(.81),.045)
    rod('oak',at(.65),at(.84),.055,7,.089)
  }
  for(const k of sides){
    const a=.5+k*.265,anchor=frame(a,.98,0)
    const x=anchor.x,t=T(x),w=ship.width(t)
    const to=(h,z)=>vec(x,ship.floor(t)+h,z)
    const arm=h=>to(h,w-.22)
    ship.obstacles.push({x,lo:ship.floor(t)-.12,hi:ship.floor(t)+3.28,radius:.283,sign:1})
    rod('walnut',arm(0),arm(2.81),.116,9,.092)
    tube('oak',[arm(2.76),to(3.08,w+.4),to(3.08,cz+.24)],.113,8)
    rod('spar',arm(1.04),to(3.08,cz-.21),.086)
    for(const h of [.83,1.7,2.64])rod('brass',arm(h),arm(h+.12),.13,9)
    const block=to(2.87,cz),hook=anchor.clone().add(vec(0,.92,0))
    for(const v of [block,hook]){
      bead('walnut',v,.158,.234,.126)
      rod('brass',v.clone().add(vec(0,0,-.139)),v.clone().add(vec(0,0,.139)),.084)
    }
    for(const s of sides){
      const dz=vec(.126*s,0,0)
      rod('hemp',block.clone().add(dz),hook.clone().add(dz),.032,6)
      tube('hemp',[hook,...sample(12,v=>frame(a,1-v,s).add(vec(0,-v*.07,s*.064))),frame(a,0,0).add(vec(0,-.07,0))],.04)
    }
  }
  count.boats++
  ship.fitInstrument=lines=>instrument(shop,ship,p,lines)
}

// Choose the telescope's position after the stays have been led. Test
// possible tripod legs and the full sight tube against the built rigging.
function instrument({part,rod,bead},ship,p,lines){
  part('Survey telescope')
  const {aft,width,floor}=ship
  const rear=ship.houseEnd??(p.deck.cabin?max(.047,min(.216,aft-.043,(p.rig.masts[0]?.x??99)*.01-.027)):0)
  const work=vec()
  const clear=(a,b,radius)=>{
    for(const line of lines){
      if(max(a.x,b.x)+radius<line.x0||min(a.x,b.x)-radius>line.x1)continue
      const delta=radius+line.r+.05
      for(let i=0;i<=17;i++){
        const q=work.copy(a).lerp(b,i/17).sub(line.a)
        const t=min(1,max(0,q.dot(line.v)*line.inv))
        if(q.addScaledVector(line.v,-t).lengthSq()<delta*delta)return false
      }
    }
    return true
  }
  let best,cost=Infinity
  for(let i=0;i<=15;i++){
    const t=i?mix(min(aft-.022,rear+.027),aft-.022,(i-1)/14):max(.052,aft*.79)
    if(t<=rear+.014&&i===0)continue
    for(const side of [-1,1])for(const f of [.61,.47,.72]){
      const base=vec(X(t),floor(t),side*width(t)*f)
      if(abs(base.z)+.43>width(t)&&best)continue
      const center=base.clone().add(vec(0,1.42,0))
      const feet=[0,1,2].map(j=>base.clone().add(vec(.464*cos(j*2*PI/3),0,.464*sin(j*2*PI/3))))
      const axis=a=>center.clone().add(vec(a,.17+.216*a,side*.54*a))
      const penalty=3*abs(t-aft*.79)+abs(f-.61)+(side>0?.07:0)+
        (abs(base.z)<1.3&&t>aft-.055?.33:0)+(t<rear+.026?.27:0)
      if(penalty>=cost&&!ship.fixedScope)continue
      const safe=clear(axis(-.69),axis(1.013),.239)&&feet.every(v=>clear(v,center,.079))
      const pick=ship.fixedScope
      const score=pick&&pick[0]===i&&pick[1]===side&&pick[2]===f?-1:penalty+(safe?0:10)
      if(score<cost){best={axis,center,feet,placement:[i,side,f]};cost=score}
    }
    if(!ship.fixedScope&&cost===0||cost===-1)break
  }
  const {axis,center,feet}=best
  ship.scopePlacement=best.placement
  for(const foot of feet)rod('walnut',foot,center,.055)
  bead('brass',center,.17)
  rod('cannon',axis(-.69),axis(.97),.099,10,.203)
  rod('brass',axis(-.27),axis(.21),.164,10,.181)
  rod('brass',axis(.79),axis(.98),.235,12)
  rod('window',axis(.974),axis(1.013),.189,12)
}

// The stock rig fixes a square sail's sheet to the rail by mast position.
// If that would put the sheet through a new gun, search along the rail for a
// clear fairlead. Test the same six sagging segments as the real rope mesh.
export function ledSheets(shop,ship,rig,counts,edged){
  let part='',diverted=0
  const posts=[],lines=[]
  const record=(a,b,r)=>{
    if(!ship.fitInstrument||min(a.x,b.x)>X(ship.aft)+1.9)return
    const v=b.clone().sub(a)
    lines.push({a,v,inv:1/max(1e-12,v.lengthSq()),r,x0:min(a.x,b.x)-r-.1,x1:max(a.x,b.x)+r+.1})
  }
  function blocked(a,b,sag){
    for(const {x:station,lo,hi,radius,sign} of ship.obstacles){
      if(sign!==Math.sign(b.z))continue
      let x0=b.x,y0=b.y
      for(let j=1;j<=6;j++){
        const u=j/6,x=mix(b.x,a.x,u),y=mix(b.y,a.y,u)-4*sag*u*(1-u)
        if(min(y,y0)<=hi&&max(y,y0)>=lo){
          const dx=x-x0,dy=y-y0
          const start=abs(dy)<1e-6?0:max(0,min((lo-y0)/dy,(hi-y0)/dy))
          const end=abs(dy)<1e-6?1:min(1,max((lo-y0)/dy,(hi-y0)/dy))
          const l=x0+dx*start,r=x0+dx*end
          if(min(l,r)<station+radius&&max(l,r)>station-radius)return true
        }
        x0=x;y0=y
      }
    }
    return false
  }
  const rigShop={...shop,
    biasCut:true,
    part(name){part=name;shop.part(name)},
    grid(mat,...args){shop.grid(edged&&part==='Square sails'&&mat==='canvas'?'edged':mat,...args)},
    rod(mat,a,b,r,sides,tip){
      record(a,b,max(r,tip??r))
      return shop.rod(mat,a,b,r,sides,tip)
    },
    rope(a,b,r=.023,sag=.12,material){
      if(ship.obstacles.length&&part==='Square sails'&&sag>0&&Math.abs(b.y-ship.floor(T(b.x))-.26)<.002&&blocked(a,b,sag)){
        const sign=Math.sign(b.z)
        for(let j=0;j<72;j++){
          const x=b.x+Math.ceil(j/2)*.135*(j%2?-1:1)
          const t=T(x)
          if(t<=ship.aft+.012||t>=ship.forecastle-.014)continue
          const post=vec(x,ship.floor(t)+.775,sign*ship.width(t))
          if(blocked(a,post,sag)||posts.some(v=>v.distanceTo(post)<.25))continue
          posts.push(post)
          shop.rod('brass',post.clone().add(vec(0,-.081,0)),post.clone().add(vec(0,.135,0)),.062,7)
          shop.bead('brass',post.clone().add(vec(0,.137,0)),.082)
          b=post;diverted++
          break
        }
      }
      if(ship.fitInstrument&&min(a.x,b.x)<X(ship.aft)+1.9){
        const pts=sample(6,t=>a.clone().lerp(b,t).add(vec(0,-4*sag*t*(1-t),0)))
        for(let i=1;i<pts.length;i++)record(pts[i-1],pts[i],r)
      }
      return shop.rope(a,b,r,sag,material)
    }
  }
  const stats=rig(rigShop)
  ship.fitInstrument?.(lines)
  counts.fairleads=diverted
  return stats
}
