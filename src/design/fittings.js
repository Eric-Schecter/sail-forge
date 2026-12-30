import {vec,PI,mix,sample,min,max,sin,cos} from '../mesh.js'
import {oarGallery} from './battery.js'
const X=t=>t*32-16
const signs=[-1,1]

// Fit the after house between the stern rail and the first mast. The lower
// edge follows the sheer. The eaves and door lintel stay horizontal.
export function afterhouse(shop,layout,rig,{width,floor,aft,pointed}){
  if(!layout.cabin)return {end:0,top:0,half:0}
  const {part,box,tube,rod,bead,grid}=shop
  const mast=(rig.masts[0]?.x??99)*.01
  const end=max(.047,min(.216,aft-.043,mast-.027))
  const start=pointed?min(.08,end*.54):.009
  const x0=X(start),x1=X(end),xm=(x0+x1)*.5
  const oriental=layout.cabin===2,awning=layout.cabin===3
  const depth=x1-x0
  const half=min(3.28,min(width(start),width(end))*.805)
  const base=t=>floor(mix(start,end,t))
  const eave=max(base(0),base(1))+min(2.18,1.05+.42*half)
  const at=(u,v,z)=>vec(mix(x0,x1,u),mix(base(u),eave,v),half*z)
  part(awning?'Sun canopy':'Sterncastle')
  for(const sign of signs){
    const div=max(2,Math.round(depth/.84))
    for(let j=0;j<=div;j++){
      const u=j/div
      rod(j===0||j===div?'walnut':'spar',at(u,-.017,sign),at(u,1.02,sign),.085,8)
      rod('brass',at(u,.828,sign),at(u,.902,sign),.11,8)
    }
    if(awning)continue
    grid('paint',16,2,(u,v)=>[at(u,v,sign),u,v,.64+.33*v],sign<0)
    for(const f of [.066,.299,.856,1]){
      tube(f===.299?'gold':'oak',sample(20,u=>at(u,f,sign*1.017)),.067)
    }
    for(let i=0;i<div;i++){
      const win=(x,y)=>at((i+.106+x*.788)/div,.337+y*.464,1.031*sign)
      grid('window',4,2,win)
      for(let j=0;j<=3;j++)rod('brass',win(j/3,0),win(j/3,1),.026,5)
      for(const v of [0,.58,1])rod('brass',win(0,v),win(1,v),.027,5)
    }
  }
  if(!awning){
    for(const u of [0,1]){
      const H=eave-base(u)
      box('hull',at(u,.5,0),.104,H,half*2)
      for(const s of signs){
        const off=u?.081:-.077
        const pos=(z,v)=>at(u,v,z*s).add(vec(off,0,0))
        box('walnut',pos(0.32,.46),.081,H*.907,half*.535)
        for(const z of [.066,.57])rod('brass',pos(z,0),pos(z,.934),.031,5)
        for(const v of [.09,.47,.927])rod('gold',pos(.064,v),pos(.584,v),.036,5)
        bead('brass',pos(.202,.399).add(vec(off,0,0)),.063)
      }
    }
  }
  const halfRoof=half+.37
  const ridge=(oriental?.735:awning?.31:.418)*min(1.47,.5+half*.24)
  const surface=(s,u,v)=>{
    const q=2*u-1
    const lift=oriental?.436*v**2*q**4:awning?-.114*sin(3*PI*u)**2:.025*q**2
    const x=xm+q*(depth*.5+.159+(oriental?.226*v**2:0))
    return vec(x,eave+.06+lift+ridge*(oriental?(1-v)**1.73:1-v*v),s*v*halfRoof)
  }
  for(const s of signs){
    grid(awning?'canvas':'paint',24,12,(u,v)=>[surface(s,u,v),u,v,.727+.21*(1-v)+.048*cos(PI*24*u)],s>0)
    tube(awning?'spar':'gold',sample(32,u=>surface(s,u,1)),.081,8)
    for(const u of [0,1])tube('brass',sample(16,v=>surface(s,u,v)),.087,8)
    if(oriental){
      const n=ceilPositive(depth/.244)
      for(let j=1;j<n;j++)tube('walnut',sample(9,v=>surface(s,j/n,v)),.034,6)
      for(const u of [0,1]){
        const tip=surface(s,u,1)
        const hook=tip.clone().add(vec(u?.172:-.172,.316,.15*s))
        rod('gold',tip,hook,.127,8,.041)
        bead('gold',hook,.08)
        const lantern=h=>tip.clone().add(vec(0,h,-.102*s))
        rod('brass',lantern(0),lantern(-.37),.027)
        bead('red',lantern(-.49),.153,.209,.158)
        rod('gold',lantern(-.697),lantern(-.816),.049)
      }
    }
    if(awning){
      grid('canvas',32,3,(u,v)=>[surface(s,u,1).add(vec(0,-v*(.167+.179*sin(6*PI*u)**2),0)),u,v,.842])
    }
  }
  tube(oriental?'gold':'walnut',sample(24,u=>surface(1,u,0)),.093,8)
  return {end,top:eave+ridge+(oriental?.39:.11),half:halfRoof}
}
const ceilPositive=n=>max(2,Math.ceil(n))
export function rowing(shop,layout,{width,deck,aft,forecastle,section,skin,seated=false}){
  const {part,rod,grid,bead,tube,box}=shop
  const pins=[]
  const a=max(.146,aft+.018),b=min(.845,forecastle-.015)
  const n=layout.oars
  const count=layout.shields?min(15,max(4,Math.floor((b-a)*32/1.27))):0
  for(const sign of signs){
    const gallery=n&&layout.bulwark?oarGallery(shop,layout,{a,b,section,skin},sign):null
    if(n&&layout.ram){
      // A timber frame over the locks, supported BETWEEN adjacent oars.
      // The gallery follows the pin line. Leave an open port for every
      // working shaft, including the outside end of a fully loaded stroke.
      part('Oarlocks')
      shop.note?.('外伸桨架与护舷')
      const frame=(u,h,z=0)=>{
        const t=mix(a,b,u)
        return vec(X(t),deck(t)+h,(width(t)+.29+z)*sign)
      }
      for(const [h,r,m] of [[.592,.095,'walnut'],[1.076,.091,'walnut'],[1.48,.073,'gold']]){
        tube(m,sample(56,u=>frame(u,h)),r,7)
      }
      grid('paint',56,3,(u,v)=>[frame(u,1.066+.413*v),u,v,.67+.33*v])
      for(let i=0;i<=n;i++){
        const u=i/n,t=mix(a,b,u)
        rod('walnut',vec(X(t),deck(t)+.094,width(t)*sign),frame(u,.614),.081,7)
        rod('brass',frame(u,.61),frame(u,1.49),.055,6)
        if(i===n||!layout.decor)continue
        const center=(i+.5)/n
        bead('gold',frame(center,1.28,.038),.099,.134,.052)
        if(layout.relief)for(const s of signs)tube('brass',
          sample(8,k=>frame(center+s*.41*k/n,1.28+.102*sin(2*PI*k),.029)),.033,5,.022)
      }
    }
    for(let i=0;i<n;i++){
      const t=mix(a,b,(i+.5)/n)
      // A light galley pivots at the rail, a heavy one on the lower deck.
      const w=width(t),pin=gallery?gallery.pin((i+.5)/n):vec(X(t),deck(t)+.86,(w+.29)*sign)
      const {x,y}=pin,reach=gallery?gallery.reach:max(3.72,min(5.65,.95*y+2.28))
      const shaft=vec(-1.21,-y-.54,reach*sign)
      const at=u=>pin.clone().addScaledVector(shaft,u)
      // Preserve each real fulcrum and the exact rest vector before the
      // workshop batches shafts, bindings and blades into separate meshes.
      pins.push({pin,shaft})
      part('Oarlocks')
      if(layout.ram&&!layout.cargo&&!seated){
        // One bench per working port. Leave the central passage open at
        // the grating and the quarterdeck steps, including narrow sections.
        const outer=w-.14,inner=max(1.084,w-1.39)
        if(outer-inner>.36){
          const seat=(z,h)=>vec(x+.18,deck(t)+h,z*sign)
          const depth=min(.52,11*(b-a)/n)
          box('walnut',seat((inner+outer)/2,.374),depth,.105,outer-inner)
          for(const z of [inner+.09,outer-.09]){
            box('oak',seat(z,.153),depth*.78,.37,.108)
            rod('brass',seat(z,.42),seat(z,.436),.037,6)
          }
        }
      }
      if(!gallery){
        rod('walnut',vec(x,deck(t)+.36,sign*w),pin,.1,7,.091)
        rod('brass',vec(x,deck(t)+.675,sign*w),vec(x,deck(t)+.675,pin.z),.074,7)
      }
      bead('brass',pin,.132,.158,.127)
      part('Sweeps')
      rod(gallery?'paint':'spar',at(gallery?-.139:layout.ram?-.184:-.26),at(.91),gallery?.079:.064,8,gallery?.099:.083)
      for(const hundredth of [gallery?-12:-16,-2,3,69]){
        const f=hundredth*.01
        rod(hundredth<0?'hemp':'brass',at(f),at(f+.028),.084,7)
      }
      const edge=vec(reach,0,sign*1.21).normalize()
      const normal=vec().crossVectors(shaft,edge).normalize().multiplyScalar(sign)
      const blade=gallery?min(1.32,gallery.pitch*1.36):1
      const paddle=(u,v,dy)=>at(.69+u*.31)
        .addScaledVector(edge,(2*v-1)*blade*(.086+.152*sin(.57*PI*u))).addScaledVector(normal,dy)
      for(const f of signs)grid(gallery?'paint':'oak',8,1,(u,v)=>paddle(u,v,f*.043),f!==sign)
      for(const f of [0,1]){
        grid('walnut',8,1,(u,v)=>paddle(u,f,(2*v-1)*.043),f===(sign>0?1:0))
        grid('brass',1,1,(u,v)=>paddle(f,u,(2*v-1)*.043),f===(sign>0?0:1))
      }
    }
    part('Rail shields')
    for(let i=0;i<count;i++){
      const t=mix(a,b,(i+.5)/count),x=X(t),y=deck(t)-.017,z=sign*(width(t)+.172)
      const at=(r,q,off)=>vec(x+r*cos(q),y+r*sin(q),z+sign*off)
      rod('walnut',at(0,0,-.108),at(0,0,.046),.575,24)
      for(let j=0;j<4;j++){
        grid((i+j)%2?'red':'paint',8,2,(u,v)=>at(.116+.421*v,(u+j)*PI/2,.084-.032*v))
      }
      tube('brass',sample(28,u=>at(.538,PI*2*u,.064)),.041,6)
      bead('gold',at(0,0,.083),.165,.165,.118)
      for(let j=0;j<8;j++)bead('gold',at(.45,PI*j/4,.071),.039)
    }
  }
  return pins
}

export function carvedProw({part,bead,rod,tube},seat){
  part('Carved serpent')
  const at=(x,y,z=0)=>seat.clone().add(vec(x,y,z))
  const neck=(u,z=0)=>at(.48*Math.sin(u*PI*2.1)+.228*u,2.7*u-.22,z)
  tube('walnut',sample(44,t=>neck(t)),.426,12,.257)
  for(const s of signs){
    for(const f of [1,-1])tube(f<0?'paint':'brass',
      sample(32,t=>neck(t,s*(.394-t*.15)).add(vec(.086*f*cos(PI*14*t),.027*sin(PI*14*t),0))),.072,6,.045)
    const head=at(.416,2.462,s*.209)
    const spike=at(-.56,3.128,s*.379)
    rod('gold',head,spike,.187,9,.016)
    bead('gold',at(.661,2.461,s*.344),.112)
    bead('black',at(.696,2.47,s*.425),.051)
    rod('walnut',at(.27,2.19,s*.197),at(1.195,2.018,s*.149),.164,8,.096)
    rod('brass',at(1.137,2.307,s*.119),at(1.041,2.064,s*.119),.063,7,.011)
  }
  bead('paint',at(.458,2.403),.571,.348,.385)
  rod('walnut',at(.559,2.428),at(1.312,2.344),.298,10,.128)
  bead('brass',at(1.252,2.382),.173,.153,.16)
  for(let i=1;i<=9;i++){
    const a=neck(.102*i)
    const b=a.clone().add(vec(-.53,.32,0))
    rod('gold',a,b,.137,7,.015)
  }
}
