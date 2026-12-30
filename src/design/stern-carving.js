import {vec,PI,sin,cos,mix,min,sample} from '../mesh.js'
import {shield} from './relief.js'
import {leaf} from './carving.js'

const sides=[-1,1]

// The span and rise come from the actual counter. Keep the shield's lower
// point on the sill, leave the lantern sockets and the lights unobstructed.
export function carvedCounter(shop,rear,w,sill,arch,d,emblem,low,step,tiers){
  const {tube,rod,bead}=shop
  const royal=d.decor===2&&(d.coronet||emblem>=6&&emblem<=8)
  const h=arch(.5)-sill
  const relief=(d.relief??32)*.01
  const r=min(.37*w,h*(royal?.485:.512),.91)
  const at=(x,y,depth=0)=>rear(x,sill+y,depth)
  const frame=(x,y,z)=>at(x,r*1.066+y,.329+z)
  shop.note?.('艉雕 · 叠边盾徽与绶带')
  rod('walnut',frame(0,0,-.298),frame(0,0,.025),.661*r,20)
  shield(shop,frame,r,emblem)
  // Broad scrolls roll away from the central carving. The edge of each
  // ribbon stands proud of its timber core and returns at the volute.
  for(const s of sides){
    const span=w*.88-r*.69
    const root=r*.69
    const curve=(t,dz)=>{
      const a=PI*2.16*t
      const u=.601-(.601-.533*t)*cos(a)
      const x=root+u*span
      const height=arch(.5+x/(2*w))-sill
      return at(s*x,.058+(.451+.401*sin(a)*(1-.883*t))*height,.221+dz+.04*sin(PI*t))
    }
    const thick=min(.116,r*.197,span*.123)
    tube('brass',sample(32,u=>curve(u,0)),thick,8,thick*.381)
    tube('gold',sample(32,u=>curve(u,thick*(.86-.56*u))),thick*.416,6,thick*.193)
    bead('gold',curve(1,.018),thick*.834)
    const n=d.decor===1?3:5
    for(let i=0;i<n;i++){
      const k=i/(n-1)
      const axis=u=>at(s*(r*.42+u*(span*(.36+.55*k)+r*.284)),
        r*(.317+.144*k)+u*(.112+.421*k)*h+sin(PI*u)*(.274-.541*k)*r,
        .245+.034*sin(PI*u))
      leaf(shop,axis,vec(0,1,0),vec(-1,0,0),r*.136,thick*.674,i%2?'brass':'gold')
    }
    if(d.decor<2)continue
    // A cut-out fan is visible above the moulding in silhouette.
    for(let j=0;j<5;j++){
      const k=j/4,extent=.52+.34*k
      const z=u=>mix(r*.71,w*extent,u)
      const archAt=u=>arch(.5+z(u)/(2*w))-sill
      const lobe=u=>at(s*z(u),mix(.95*r,archAt(u)+r*(.26+.43*relief)*(1-k),u)+r*.37*sin(PI*u),.151+.039*k)
      leaf(shop,lobe,vec(0,1,0),vec(-1,0,0),min(.155,.183*r),thick*.762,j%2?'brass':'gold')
    }
  }
  if(d.decor===2){
    // Turn a pair of fluted corner posts beside each row of lights. Stop
    // before the projecting balcony and the capping rail above each tier.
    shop.note?.('艉雕 · 槽柱与悬托')
    const reach=min(.127,.061*w,.102*step)
    for(const s of sides){
      for(let i=0;i<tiers;i++){
        const post=(v,x=0,z=0)=>rear(s*(w+x),low+step*(i+v),.152+z)
        for(const [a,b,r,t] of [[.058,.227,.98,1.43],[.227,.31,1.43,.87],[.31,.743,.87,.766],[.743,.894,.766,1.416]]){
          rod(a===.31?'paint':'brass',post(a),post(b),r*reach,10,t*reach)
        }
        for(let j=-1;j<=1;j++){
          const q=j*PI*.296
          tube('gold',sample(9,u=>{
            const r=reach*(.725+.116*sin(PI*u))
            return post(.304+.471*u,r*sin(q),r*cos(q))
          }),reach*.182,6)
        }
        for(const v of [.228,.305,.764,.884]){
          const r=reach*(v<.25||v>.8?1.539:1.12)
          rod('gold',post(v-.016),post(v+.016),r,12)
        }
      }
      const bracket=(t,x=0,z=0)=>rear(s*(w*(.761+.092*t)+x),low-.075-.784*(1-t),-.154+.604*t*t+z)
      tube('walnut',sample(12,u=>bracket(u)),reach*.69,8,reach*1.39)
      for(let j=-1;j<=1;j++){
        const petal=u=>bracket(u,j*.083*u,.113+.121*sin(PI*u)+.067*u)
        leaf(shop,petal,vec(0,0,1),vec(-1,0,0),reach*.596,reach*.773,j?'brass':'gold')
      }
    }
  }
  if(!royal)return
  shop.note?.('艉雕 · 珠冠')
  const crown=(x,y,z=0)=>at(x*r,(2.09+y)*r,.297+z*r)
  const q=r*.073
  for(const s of sides){
    const rim=(u,v,d=0)=>crown(s*u*(.681+.101*v),-.115+.26*v+.101*u*u,d)
    shop.grid('red',8,3,(u,v)=>rim(u,v),s<0)
    for(const v of [0,1])tube('gold',sample(8,u=>rim(u,v,.041)),q,7)
    for(let j=1;j<=3;j++)bead('gold',rim(j/3,.5,.066),q*.81)
    for(const x of [.378,.772]){
      const point=u=>crown(s*(x+.165*sin(PI*u))*cos(PI*u*.5),.162+x*x*.136+(.577-x*x*.124)*sin(PI*u*.5),-.073*u)
      tube(x>.4?'gold':'brass',sample(13,point),q*.92,7,q*.619)
      bead('gold',point(0),q*1.24)
    }
  }
  rod('brass',crown(0,-.111),crown(0,.914,-.08),q,7)
  bead('gold',crown(0,.834,-.08),q*1.82)
}

// Flow outward from the foot of the disk along the upturned eave. The
// mounting beam touches the ridge beside every bracket of the rear screen.
export function cloudGable(shop,rear,w,h,lip){
  const {rod,tube,bead}=shop
  shop.note?.('艉雕 · 日轮与如意云头')
  const r=min(.19*w,.513)
  const at=(x,v,d=0)=>rear(x,h+v*r,.074+.28*lip+d)
  rod('walnut',at(-w*.79,.195),at(w*.79,.195),.126,9)
  rod('red',at(0,1.01,-.085),at(0,1.01,.078),r,24)
  rod('gold',at(0,1.01,.066),at(0,1.01,.111),.859*r,24)
  rod('red',at(0,1.01,.108),at(0,1.01,.135),.671*r,22)
  for(const s of sides){
    for(let j=0;j<2;j++){
      const axis=(t,depth)=>{
        const a=t*2.42*PI,f=(1-.84*t)
        const x=(j?.615:.29)*w-(j?.118:.181)*w*f*cos(a)
        return at(s*x,.89-.21*j+.638*sin(a)*f+.33*t,depth)
      }
      tube('red',sample(22,u=>axis(u,.024)),.237*r,8,.136*r)
      tube('gold',sample(22,u=>axis(u,.101)),.106*r,6,.062*r)
    }
    const tip=u=>at(s*w*(.135+.844*u),.28+.281*sin(PI*u)+u**6*1.23,.041)
    tube('gold',sample(22,tip),.226*r,7,.024)
    rod('red',at(.624*w*s,-.21,-.083),at(.624*w*s,.872),.124*r,7)
    for(let j=0;j<4;j++){
      const a=PI*.42*j/3
      rod('gold',at(.964*r*s*cos(a),1+.964*sin(a)),at(1.401*r*s*cos(a),1+1.401*sin(a)),.11*r,6,.016)
    }
  }
}

// Pick up the end of the post itself, even on a highly rockered afterbody.
export function curlTail(shop,tip,paired){
  const {tube,bead}=shop
  shop.part('Stern gallery')
  shop.note?.('艉雕 · 回卷尾柱')
  const r=.428+.281*paired
  const curl=(u,z=0)=>{
    const a=u*PI*2.57
    return tip.clone().add(vec(r*(.928-.819*u)*sin(a),r*(.928-(.928-.819*u)*cos(a)),z))
  }
  tube('walnut',sample(36,u=>curl(u)),.177,9,.073)
  for(const s of sides)tube('brass',sample(36,u=>curl(u,s*(.152-.092*u))),.047,7,.028)
  bead('gold',curl(1),.096)
}

// On a stepped battery the space between the stern ports is the limiting
// dimension. Keep the field inside that gap and below the lantern struts.
export function batterySeal(shop,rear,w,h,bore,emblem){
  const r=min(w*.468-bore*.479-.084,h*.268)
  if(r<.13)return
  if(emblem!==5&&emblem!==9){
    shop.note?.('艉雕 · 炮窗间盾徽')
    const face=(x,y,z)=>rear(x,h*.422+y,.309+z)
    shop.rod('walnut',face(0,0,-.195),face(0,0,.027),r*.628,14)
    shield(shop,face,r,emblem)
    return
  }
  shop.note?.('艉雕 · 炮窗之间的星月')
  const at=(x,y,z)=>rear(x*r,h*.422+y*r,z)
  shop.rod('brass',at(0,0,.197),at(0,0,.286),r,28)
  shop.rod('paint',at(0,0,.282),at(0,0,.327),r*.86,28)
  shop.grid('gold',24,4,(u,v)=>{
    const a=(.282+1.436*(.011+.978*u))*PI
    return at(.649*cos(a)-.051+.402*sin(PI*(.011+.978*u))*v,.649*sin(a),.33+.045*sin(PI*v))
  })
  for(let i=0;i<5;i++){
    const a=2*i*PI/5
    shop.rod('gold',at(.298,0,.347),at(.298+.237*sin(a),.237*cos(a),.348),.098*r,6,.01)
  }
}
