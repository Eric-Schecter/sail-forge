import {vec,PI,cos,sin,sample,min,max} from '../mesh.js'
import {victory,carvedSwan,leaf} from './carving.js'
import {shield} from './relief.js'

const sides=[-1,1]

// All dimensions are local to the end of the knee, stem or ram. A socket
// runs down into that timber. The carved body grows from its upper ferrule.
export function carveFigure(shop,base,{deck:d,paint,rig},spar){
  if(!d.beak)return
  const wyrm=d.beak===3,hero=d.beak===4
  let size=hero?(d.ram?1.09:.84):wyrm?(d.shields?1.08:.96):d.beak===1?.78:1
  const {rod,tube,bead}=shop
  shop.part(wyrm?'Carved serpent':'Figurehead')
  shop.note?.('首雕座榫')
  // A spar rising straight through the old socket used to cross the face.
  // On a short pole take the neck beyond the forestay; on a longer one
  // fit a saddle to the spar. Low scrolls tuck below the pole instead.
  const seat=base.clone()
  if(spar){
    const {heel,bow}=spar
    const slope=(bow.y-heel.y)/(bow.x-heel.x)
    const gap=bow.y-base.y-(bow.x-base.x)*slope
    if(wyrm&&bow.x-base.x<3){
      seat.x=max(base.x,bow.x+.632)
      seat.y=max(base.y,bow.y+.075)
    }else if(d.beak===1){
      const short=bow.x-base.x<1.47
      size=short?.281:min(.62,max(.39,gap*.714))
      const dx=short?-.672:.189
      seat.x+=dx
      seat.y+=gap+slope*dx-.244-1.68*size
    }else{
      if(rig.jib){
        size*=hero?.678:.658
        // The inner jib is tacked 52% of the way up the bowsprit.
        const inner=heel.x+.52*(bow.x-heel.x)
        seat.x=hero?seat.x+1.29:max(base.x+.91,rig.jib===2?inner+.919:base.x)
      }
      seat.y+=gap+slope*(seat.x-base.x)+.306
    }
  }else if(d.ram&&d.beak===2&&!d.neck){
    // The lower of the two standing stays ends just ahead of the ram seat.
    seat.x-=1.437
    seat.y-=.131
    size*=.825
  }else if(d.ram&&rig.sprit){
    // Leave space for the spritsail yard spanning the ram.
    seat.x-=.644
    seat.y+=.115
    size*=.915
  }
  if(seat.distanceTo(base)>.09){
    const cant=seat.x-base.x
    const reach=seat.distanceTo(base)
    for(const s of sides){
      const knee=u=>base.clone().lerp(seat,u).add(vec(
        -.079*sin(PI*u),-.099*cant*sin(PI*u),s*(.101+min(.317,reach*.273)*sin(PI*u))))
      tube('walnut',sample(14,knee),.143,8,.129)
      tube('brass',sample(14,u=>knee(u).add(vec(0,0,.125*s))),.052,6,.037)
    }
  }
  const at=(x,y,z=0)=>seat.clone().addScaledVector(vec(x,y,z),size)
  const cast=(m,p,r,h=r,w=r)=>bead(m,p,size*r,size*h,size*w)
  const arc=(m,path,r,tip=r,n=12)=>tube(m,sample(n,path),r*size,8,tip*size)
  const socket=hero?.42:wyrm?.39:.34
  rod('walnut',at(0,-.18),at(0,.19),size*socket*.66,12,size*socket)
  for(const y of [-.038,.154])rod('brass',at(0,y),at(0,y+.064),size*socket,14)
  if(hero){
    const spread=spar?.21:(d.coronet?.94:.63)+.002*(d.relief??0)
    victory(shop,seat,size,spread)
    shop.note?.('首雕 · 持盾与束带')
    cast('walnut',at(-.075,.142),.946,.184,.437)
    cast('gold',at(-.081,.224),.921,.108,.447)
    // The straps meet the bent hand. Keep the spear on the opposite side.
    const face=(x,y,z)=>at(.324+x*.94,.934+y,.542+z-x*.34)
    for(const y of [-.095,.095])rod('brass',at(.284,.99,.385),face(.03,y,.013),.047*size,7)
    shield(shop,face,.491,paint.emblem)
    for(const s of sides){
      arc('brass',u=>at(-.8+1.54*u,.176-.044*sin(PI*u),s*(.163+.271*sin(PI*u))),.047)
      for(let j=0;j<5;j++)cast('gold',at((j-2)*.23,.162,s*(.44-.016*(j-2)**2)),.043)
    }
    return
  }
  if(d.beak===2&&d.neck){
    carvedSwan(shop,seat,d.neck)
    shop.note?.('首雕 · 凤冠尾翎')
    for(const s of sides)for(let j=0;j<3;j++){
      const feather=t=>at(-.34-(2.7+.36*j)*t,.41+t*(.91+.42*j)-.6*sin(PI*t),s*(.11+.39*t))
      arc(j===1?'red':'gold',feather,.129,.026,21)
      cast('brass',feather(.93),.13,.15,.112)
    }
    return
  }
  if(wyrm){
    const east=!!(d.lattice||!d.shields&&(d.ram||rig.masts.some(m=>m.sail==='lug')))
    shop.note?.(east?'首雕 · 分杈龙角、长须与鬃鬣':'首雕 · 交织蛇颈与卷角')
    // Sweep the spine first. The inlay rotates about its actual tangent;
    // alternating groove depth makes the straps cross above and below.
    const neck=u=>at(.47*u+(east?.37:.54)*sin(2*PI*u),.08+(east?2.32:2.88)*u)
    const skin=(u,q,r)=>{
      const p=neck(u),t=neck(u+.001).sub(neck(u-.001)).normalize()
      return p.addScaledVector(vec(t.y*cos(q),-t.x*cos(q),sin(q)),r*size)
    }
    arc(east?'paint':'walnut',neck,.409,.295,43)
    for(const s of sides){
      for(const k of sides)arc(k>0?'brass':east?'gold':'oak',t=>
        skin(.05+.88*t,PI*.5*s+k*.656*sin(PI*5*t),.402-.109*t+k*.031*cos(PI*5*t)),.056,.037,48)
      arc('brass',u=>skin(.037+.91*u,s*.55,.404-.105*u),.047,.029,30)
    }
    for(let j=0;j<7;j++){
      const u=.22+j*.103,root=skin(u,PI,.35-.096*u)
      const fin=t=>root.clone().addScaledVector(vec(-.61*t-.12*sin(PI*t),.36*t+.29*t*t),size*(east?1:.66))
      leaf(shop,fin,vec(.078,.147,0),vec(0,0,.135),1,1,j%2?'brass':east?'red':'oak')
    }
    const head=(x,y,z=0)=>neck(1).addScaledVector(vec(x,y,z),size)
    cast(east?'red':'oak',head(.113,.019),.602,.536,.433)
    cast('walnut',head(.645,-.064),.693,.238,.323)
    arc(east?'gold':'oak',u=>head(.136+1.15*u,-.346-.28*sin(PI*u*.68)),.223,.092)
    cast(east?'red':'brass',head(1.228,-.024),.271,.227,.31)
    for(const s of sides){
      cast('black',head(1.348,.057,.249*s),.082,.056,.057)
      cast('gold',head(.335,.114,.377*s),.174,.145,.079)
      cast('black',head(.383,.116,.437*s),.072,.082,.034)
      arc('gold',u=>head(.59-.94*u,.203+.172*sin(PI*u)+.084*u,.332*s),.104,.024)
      for(let j=0;j<3;j++){
        const x=.59+.226*j
        rod('gold',head(x,-.161,s*.212),head(x-.065,-.323-.06*j,s*.214),.073*size,7,.009)
      }
      arc('brass',u=>head(.192+1.066*u,-.211+.048*sin(PI*2*u),s*(.247+.06*sin(PI*u))),.053,.029)
      if(east){
        const horn=t=>head(-.096-1.06*t,.253+.83*t-.105*sin(PI*2*t),s*(.195+.353*t))
        arc('brass',horn,.148,.016,19)
        for(const u of [.36,.68])arc('gold',t=>horn(u).addScaledVector(vec(.094*t,.42*t,s*.049*t),size),.096,.014)
        for(let j=0;j<4;j++)leaf(shop,u=>head(.153-(1.04+.11*j)*u,-.154+.095*j+(.213*j-.29)*u+.074*sin(PI*2*u),s*(.384+.263*u)),vec(0,.135,0),vec(0,0,.082),1,1,j%2?'brass':'red')
        arc('gold',t=>head(1.211+.395*sin(PI*1.43*t)-1.64*t*t,-.116-.94*t-.25*sin(PI*2*t),s*(.214+.606*t)),.057,.014,24)
      }else{
        const horn=t=>head(-.348-.409*cos(PI*1.64*t)*(1-.72*t),.609+.435*sin(PI*1.64*t)*(1-.72*t),s*(.259+.17*t))
        arc('oak',u=>head(-.247-.51*u,.136+.482*u,.259*s),.246,.127)
        arc('brass',horn,.147,.038,25)
        cast('brass',head(-.109,-.122,.425*s),.188,.18,.049)
        cast('paint',head(-.109,-.122,.458*s),.118,.114,.048)
      }
    }
  }else if(d.beak===2){
    shop.note?.('首雕 · 鹰喙与叠羽')
    const fold=spar&&rig.jib?.587:1
    cast('brass',at(.103,.505),.578,.591,.458)
    arc('gold',u=>at(.207+.581*u,.571+.588*u),.398,.265)
    cast('gold',at(.779,1.158),.423,.319,.282)
    arc('brass',u=>at(.952+.514*u-.146*u**4,1.153+.053*sin(PI*u)-.361*u**3),.208,.018)
    for(const s of sides){
      cast('black',at(.903,1.216,.256*s),.07)
      arc('brass',u=>at(1.059-.52*u,1.281+.097*sin(PI*u),.228*s),.062,.013)
      for(let j=0;j<11;j++){
        const k=j/10,x=2.39-.96*k,y=.119+1.86*k*fold,z=(.94+1.092*k)*fold
        const path=t=>at(.24-x*t,.515+y*t+.25*sin(t*PI),s*(.242+z*t-.21*sin(PI*t)))
        leaf(shop,path,vec(.103,.235-.091*k,s*.12),vec(.041,-.062,s*.098),1,1,j%2?'gold':'brass')
        arc('gold',t=>path(t).addScaledVector(vec(.023,-.057,s*.081),size*sin(PI*t)),.034,.008)
      }
      for(let j=0;j<6;j++){
        const path=u=>at(.38-u*(1.46-.208*j),.56+.73*u*fold+.29*sin(u*PI),s*(.24+u*(.51+j*.176)*fold))
        leaf(shop,path,vec(.08,.174,0),vec(0,0,.128),1,1,j%2?'brass':'gold')
      }
      for(let j=0;j<3;j++)arc('brass',u=>at(-.12-1.651*u*fold,.307-.229*u,s*(.089+.163*j*u)),.126,.031)
    }
  }else{
    shop.note?.('首雕 · 卷首花托')
    const spiral=t=>at(.117+.72*(1-.821*t)*sin(2.71*PI*t),.832-.72*(1-.821*t)*cos(2.71*PI*t))
    arc('walnut',spiral,.21,.127,39)
    for(const s of sides){
      arc(d.decor?'gold':'oak',t=>spiral(t).add(vec(0,0,s*size*(.19-.074*t))),.067,.041,39)
      if(d.decor)for(let j=0;j<3;j++)leaf(shop,u=>at(-(.916+.138*j)*u,.193+.426*j*u+.129*sin(PI*u),s*.121),vec(0,.117,0),vec(0,0,.082),1,1,j%2?'gold':'brass')
    }
  }
}
