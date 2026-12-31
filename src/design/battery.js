import {vec,mix,sample,PI,sin,cos,min,max} from '../mesh.js'
import {batterySeal} from './stern-carving.js'

const X=t=>t*32-16
const signs=[-1,1]

// A three-decker carries its lowest battery above the waterline, even
// amidships where the keel is deepest. Measure the available height from
// the immersed sections and leave the top rail clear for the frieze.
export function tieredBattery(shop,{skin,section,water}){
  const level=(t,row,delta=0)=>{
    const n=t*64,i=min(63,Math.floor(n)),v=mix(water[i],water[i+1],n-i)
    return mix(v,1,.195+row*.235+delta)
  }
  for(const s of signs){
    for(let j=0;j<3;j++){
      shop.note?.((s<0?'左':'右')+'舷第 '+(j+1)+' 层炮带')
      const stripe=(t,d,off)=>skin(t,level(t,j,d),s,off)
      shop.grid('oak',64,4,(t,v)=>[stripe(t,(v-.5)*.181,.043),t*4,v,.83+.16*v],s<0)
      for(const edge of [-1,1]){
        shop.tube('tar',sample(64,t=>stripe(t,edge*.094,.048)),.043,7)
      }
    }
  }
  return (t,row)=>{
    const [,rise]=section(t)
    return {level:level(t,row),size:min(.86,rise*.206)}
  }
}

// In a galleass the sweeps, gun muzzles and quarterdeck are on different
// levels. Use the actual sections for all three. Units are 1/32 of LOA.
export function screenHeight(d,levels){
  return (levels===2?1.86:.69)+1.29*((d.crest??46)/100)
}

export function batteryHeight(d){
  return 1.19+.0047*d.bulwark+(d.guns===2?1.12:0)
}

// A light, continuous outrigger. Fair the line through all rowing stations
// so the moving blades remain parallel even beside a tucked-in stern.
export function oarGallery(shop,d,{a,b,section,skin},s){
  const {part,grid,tube,rod,box}=shop
  part('Oarlocks')
  shop.note?.((s<0?'左':'右')+'舷外伸桨廊与桨孔')
  const n=d.oars,pitch=(b-a)*32/n
  const samples=sample(36,u=>section(mix(a,b,u)))
  const edge=max(...samples.map(p=>max(p[0],p[3])))+.34
  const height=max(.92,min(1.84,min(...samples.map(p=>p[1]))-.58))
  const pin=u=>vec(X(mix(a,b,u)),height+.157*(2*u-1)**2,(edge-.21*(2*u-1)**2)*s)
  const point=(u,h,r=0)=>pin(u).add(vec(0,h,r*s))
  const base=(u,h)=>{
    const t=mix(a,b,u),[,y,k]=section(t)
    const v=min(.983,max(.39,(pin(u).y+h+k)/(y+k)))
    return skin(t,v,s,-.08)
  }
  for(const [h,r] of [[-.206,.081],[.258,.092],[.411,.045]]){
    tube(h>.3?'gold':'walnut',sample(44,u=>point(u,h)),r,7)
  }
  grid('paint',44,1,(u,v)=>[point(u,.227+.184*v),u*4,v,.83],s<0)
  grid('oak',44,1,(u,v)=>[base(u,.346).lerp(point(u,.346),v),u*4,v,.87],s>0)
  grid('walnut',44,1,(u,v)=>base(u,-.2).lerp(point(u,-.2),v),s<0)
  for(let i=0;i<=n;i++){
    const u=i/n
    rod('walnut',base(u,-.51),point(u,-.186),.083,6,.056)
    box('paint',point(u,0),min(.33,.33*pitch),.486,.14)
    if(i!==n&&i!==0)rod('brass',point(u,-.21,.074),point(u,.23,.074),.035,5)
  }
  return {pin,pitch,reach:d.sweepSpan*.32}
}

// A splayed arch in a local section. Same casting is used for both broadsides
// and for guns pointing directly astern. The bore ends in a black inset.
function embrasure({grid,tube,rod},at,size,reverse,gun=true){
  const p=(x,y,z)=>at(x*size,y*size,z*size)
  const curve=u=>.194+.232*sin(PI*u)
  grid('black',10,1,(u,v)=>p(-.396*cos(PI*u),mix(-.382,curve(u),v),.062),reverse)
  tube('brass',[p(-.396,-.38,.093),...sample(10,u=>p(-.396*cos(PI*u),curve(u),.093)),p(.396,-.38,.093)],.049*size,6)
  rod('gold',p(-.457,-.38,.083),p(.457,-.38,.083),.05*size,6)
  if(!gun)return
  const axis=z=>p(0,-.047,z)
  rod('cannon',axis(.04),axis(.739),size*.229,10,size*.166)
  for(const [z,r] of [[.254,.213],[.579,.185],[.71,.198]])rod('brass',axis(z-.026),axis(z+.026),r*size,10)
  rod('black',axis(.736),axis(.755),size*.13,10)
}

export function gunDeck(shop,d,{width,deck,aft,forecastle,bowRise,raised}){
  const {grid,rod,tube,bead}=shop
  const height=batteryHeight(d)
  const seats=[]
  const a=aft,b=forecastle
  for(const s of signs){
    shop.note?.((s<0?'左':'右')+'舷封闭炮墙')
    const wall=(t,h,z=0)=>vec(X(t),deck(t)+h,(width(t)+.074+z-h*.047)*s)
    const rail=(u,h,z=0)=>wall(mix(a,b,u),h,z)
    for(const z of [0,-.171])grid('paint',48,6,(u,v)=>[rail(u,v*height,z),u*3,v,.73+.25*v],(s<0)!==(z<0))
    for(const [h,r,m] of [[.09,.121,'walnut'],[.238,.039,'brass'],[height-.18,.057,'brass'],[height,.106,'walnut'],[height+.059,.064,'gold']]){
      tube(m,sample(48,u=>rail(u,h)),r,7)
    }
    if(d.guns===2)tube('walnut',sample(48,u=>rail(u,1.296)),.076,7)
    for(const [t,h] of [[aft,raised],[forecastle,bowRise]]){
      const y=max(height,h+.64)
      const root=wall(t,.018)
      rod('walnut',root,wall(t,y),.113,8)
      rod('gold',wall(t,y-.145),wall(t,y+.09),.142,8,.087)
    }
    for(let row=0;row<d.guns;row++){
      shop.note?.((s<0?'左舷':'右舷')+'第 '+(row+1)+' 排炮')
      const count=d.ports-row,pitch=32*(b-a)/(count+.21*row)
      for(let i=0;i<count;i++){
        const t=mix(a,b,(i+.5+row*.105)/(count+.21*row))
        const scale=min(.93,pitch*.79),y=.826+1.118*row
        const at=(x,h,z)=>wall(t+x/32,y+h,z+.025)
        embrasure(shop,at,scale,s<0)
        if(!row&&s<0)seats.push(t)
        if(d.decor&&pitch>1.47){
          for(const dx of [-1,1])bead('brass',at(dx*.57,.19,.046),.052,.082,.051)
        }
      }
    }
  }
  return seats
}

// Tiered stern with a low chevron belt, an open balcony and a tapered
// upper screen. Width, overhang, step height and lamp sockets belong to
// the current transom. Nothing is fitted to a particular seed.
export function redoubt(shop,d,{width,deck,raised,aft,stern:w,transom:y,levels,ornate,emblem}){
  const {part,grid,box,rod,bead,tube}=shop
  part('Stern gallery')
  shop.note?.('阶梯艉楼与双层挑台')
  const walk=(d.walk??45)/100,splay=(d.wings??52)/100
  const over=.45+walk*.91,shoulder=w+.14+.46*splay
  const top=screenHeight(d,levels)
  const base=-min(raised*.69,1.45),rim=base+.438
  const sill=base-min(1.55,max(.64,raised*.43))
  const end=min(aft*.72,d.cabin?.044:.135)
  const rear=(z,h,r=0)=>vec(-16.10-r,y+h,z)
  const band=(a,b,z,r,mat)=>box(mat,rear(0,(a+b)*.5,r*.5-.055),r+.17,b-a,z*2)
  band(-raised,0,w,.18,'paint')
  band(sill,base,shoulder*.88,.28,'paint')
  band(sill-.24,sill+.193,shoulder*.97,over*.75,'paint')
  for(const [h,m] of [[sill-.24,'walnut'],[sill+.199,'brass'],[base-.084,'walnut'],[base+.026,'gold']]){
    const edge=h<base-.39?shoulder*.975:shoulder+.075,r=h<base-.39?over*.75:over
    rod(m,rear(-edge,h,r),rear(edge,h,r),.071,7)
  }
  if(d.decor){
    const edge=shoulder*.944,n=max(3,Math.round(edge/.46))
    const pattern=(k,s,h)=>rear((k+.017)*edge*s/n,h+sill,over*.75+.056)
    for(let i=0;i<n;i++)for(const s of signs){
      tube('gold',[pattern(i+.79,s,-.204),pattern(i+.21,s,-.026),pattern(i+.79,s,.163)],.051,5)
    }
    bead('brass',rear(0,sill-.02,over*.75+.083),.085,.171,.173)
  }
  band(base-.127,base+.084,shoulder,over,'walnut')
  band(base+.024,rim,shoulder,over-.042,'paint')
  const count=max(4,Math.round(shoulder*2/.631))
  // Adjacent arches share a single mullion. Seat each curved end
  // inside the post to leave no gap at the spring line.
  const frame=d.decor?'gold':'walnut'
  for(let i=0;i<=count;i++){
    const z=shoulder*(i*2/count-1)
    rod(frame,rear(z,base+.036,over+.014),rear(z,base+.37,over+.014),.041,6)
  }
  for(let i=0;i<count;i++){
    const z0=shoulder*(i*2/count-1),step=shoulder*2/count
    const path=(u,h)=>rear(z0+step*u,base+h,over+.014)
    tube(frame,sample(9,u=>path(u,.354+.14*sin(PI*u))),.041,6)
    if(i%2===0){
      const z=z0+.5*step
      rod('walnut',rear(z,sill+.172,.156),rear(z,base-.105,over*.84),.105,6,.159)
    }
  }
  // Upper stern returns. Two flat runs and a steep step, also on the
  // inside, leave a working quarterdeck between the rail and wheel.
  const profile=[[0,top],[end,top-.059],[end+.009,min(.83,top*.76)],[aft,min(.76,top*.65)]]
  for(const s of signs){
    const rail=(t,h,off=.027)=>vec(X(t),deck(t)+raised+h,s*(width(t)+off))
    for(const [i,[a,u]] of profile.slice(0,-1).entries()){
      const [b,v]=profile[i+1]
      const edge=(t,z)=>rail(mix(a,b,t),mix(u,v,t),z)
      for(const z of [.028,-.126])grid('paint',9,3,(t,k)=>[rail(mix(a,b,t),mix(u,v,t)*k,z),t,k,.76+.22*k],(s<0)!==(z<0))
      tube('walnut',sample(10,t=>edge(t,-.05)),.122,7)
      tube('gold',sample(10,t=>edge(t,.031).add(vec(0,.063,0))),.058,6)
      if(i===0&&d.decor)tube('brass',sample(12,t=>rail(a+(b-a)*t,mix(u,v,t)*.74,.061)),.043)
    }
    const side=(t,h,z=.08)=>rail(t,h-raised,z)
    for(const f of [.13,.53])tube('walnut',sample(20,u=>side(u*aft,raised*f)),.083,7)
    if(d.guns&&raised>1.37){
      const ports=max(1,Math.floor(aft*32/1.83))
      for(let j=0;j<ports;j++){
        const t=(j+.54)*aft/ports
        embrasure(shop,(x,h,r)=>side(t+x/32,raised*.786+h,.055+r),min(.716,raised*.232),s<0)
      }
    }
    for(let j=0;j<3&&d.decor===2;j++){
      const t=end*(.58+.15*j)
      bead('gold',rail(t,top*.48,.053),.071,.145,.088)
    }
    rod('walnut',rear(s*shoulder,base+.023,over),rail(.035,base+.023),.111)
    rod('gold',rear(s*shoulder,rim,over),rail(.035,rim),.057)
    box('paint',rear(s*(shoulder-.048),base+.234,over*.5),over,.396,.124)
  }
  band(-.032,top,w,.183,'paint')
  // Slight camber and grain on the transom. The blocks behind this skin
  // supply the returns, the upper railing and the inside faces.
  grid('paint',18,9,(u,v)=>{
    const z=(2*u-1)*w,h=mix(rim+.036,top,v)
    return [rear(z,h,.19+.052*sin(PI*u)),u,v,.74+.231*v]
  })
  for(const [h,m,r] of [[rim+.096,'walnut',.081],[top*.12,'walnut',.103],[top*.73,'walnut',.078],[top,'walnut',.118],[top+.104,'gold',.061]]){
    rod(m,rear(-w-.126,h,.214),rear(w+.126,h,.214),r,8)
  }
  const r=min(.89,w*.74,top*.533)
  if(ornate){
    batterySeal(shop,rear,w,top,r,emblem)
    shop.note?.('艉楼炮窗')
  }
  for(const s of signs){
    embrasure(shop,(x,h,z)=>rear(s*w*.468+x,top*.419+h,.211+z),r,false,!!d.guns)
    rod('brass',rear(s*w,base,.235),rear(s*w,top,.235),.051)
  }
  shop.note?.('艉灯与铜顶')
  for(let i=0;i<d.lanterns;i++){
    const centre=d.lanterns===1||d.lanterns===3&&i===1
    const z=centre?0:i===0?-w*.881:w*.881
    const height=centre?2.72:1.258,scale=centre?1.632:1.429
    const light=(h,x=0,dz=0)=>rear(z+dz*scale,top+height+h*scale,.206+x*scale)
    rod('walnut',rear(z,top,.206),light(.051),.092,7)
    if(centre)for(const s of signs)tube('brass',[rear(s*w*.487,top,.206),light(-1.341),light(-.51)],.061,6)
    for(const [a,b,r,t,m] of [[-.14,.052,.082,.263,'brass'],[.04,.504,.199,.269,'lamp'],[.474,.553,.316,.339,'gold'],[.548,.839,.343,.064,'brass']]){
      rod(m,light(a),light(b),r*scale,8,t*scale)
    }
    for(let k=0;k<8;k++){
      const a=k*PI/4
      rod('walnut',light(0,.211*cos(a),.211*sin(a)),light(.51,.276*cos(a),.276*sin(a)),.028,5)
    }
    bead('gold',light(.89),.075,.121,.075)
  }
  return {end,top,gunPorts:d.guns?2+2*(raised>1.37?max(1,Math.floor(aft*32/1.83)):0):0}
}
