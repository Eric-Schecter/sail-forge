import {vec,mix,sample,sin,cos,PI,min,max} from '../mesh.js'
const sides=[-1,1]

// A lenticular leaf. The ridge and both returns are modelled surfaces;
// a grazing light still picks up the carving without a normal map.
export function leaf(shop,point,across,normal,width,depth,material='gold'){
  for(const side of sides)shop.grid(material,9,4,(u,v)=>{
    const a=PI*v,r=.025+.975*sin(u*PI)**.76
    return point(u).addScaledVector(across,width*r*cos(a))
      .addScaledVector(normal,depth*r*side*sin(a))
  },side<0)
}

// Swept timber projecting from the stem, not a cylindrical bowsprit.
// Percent of the hull length is converted once into workshop space.
export function spur(shop,d,{skin,deck,floor,bow,heel}){
  const {rod,tube,grid,bead}=shop
  const projection=.32*d.ram,length=projection+2.2
  const start=floor(.932)+.085,end=max(start+.58,floor(1)+.118*projection+.43)
  const axis=u=>mix(start,end,u)+.24*u**3
  const width=u=>.30+.43*(1-u)**2+.184*u**6
  const depth=u=>.39+.35*(1-u)**2+.157*u**6
  const pos=(u,q,v)=>vec(13.8+length*u,axis(u)+v*depth(u),width(u)*q)
  const edge=(u,s,v,off=0)=>pos(u,s*(1-.13*v**2),v).add(vec(0,0,s*off))
  shop.note?.('长艏冲角与镶金护板')
  for(const s of sides){
    grid('hull',36,6,(u,v)=>[edge(u,s,2*v-1),3*u,.47*v,.48+.52*v],s<0)
    grid(s>0?'deck':'walnut',36,2,(u,v)=>[pos(u,(v*2-1)*.87,s),u*2,.42*v],s>0)
    for(const [material,q,r] of [['gold',-.91,.062],['brass',-.48,.033],['gold',.18,.052],['gold',.88,.067]]){
      tube(material,sample(36,t=>edge(t,s,q,.026)),r,7,.73*r)
    }
    // Grown knees lead from the sheer into the underside of the spur.
    for(const n of [0,1]){
      const root=skin(.826+n*.084,.84,s,.05)
      const finish=edge(min(.79,5.1/length)+.062*n,s,-.77)
      const beam=u=>{
        const arc=root.clone().lerp(finish,u)
        arc.y-=(n?.63:.34)*sin(PI*u)
        arc.z+=.092*s*sin(PI*u)
        return arc
      }
      tube('walnut',sample(24,beam),.18,8,.12)
      tube('gold',sample(24,t=>beam(t).add(vec(0,.045,.148*s))),.054,6,.044)
    }
    if(d.decor){
      const count=max(5,Math.round(length*.86))
      for(let i=1;i<count;i++){
        const u=i/count
        bead('brass',edge(u,s,-.128,.045),.073,.081,.047)
        if(d.relief)for(const a of sides){
          leaf(shop,t=>edge(u+.416*t*a/count,s,-.137+.14*sin(PI*t),.051),
            vec(0,1,0),vec(0,0,s),.061,.049)
        }
      }
      for(const t of [.025,.32,.81,.985])
        tube('brass',sample(7,v=>edge(t,s,2*v-1,.043)),.047,6)
    }
    const rail=u=>edge(u,s,.91,.045)
    tube('walnut',sample(32,rail),.052,8)
  }
  for(const u of [0,1])grid(u?'brass':'walnut',4,6,(t,v)=>{
    const z=2*v-1
    return pos(u,(2*t-1)*(1-.13*z*z),z)
  },!!u)
  const knuckle=pos(1,0,.08)
  if(d.decor){
    bead('gold',knuckle.clone().add(vec(.052,0,0)),.12,.347,.344)
    rod('brass',knuckle,knuckle.clone().add(vec(.32,0,0)),.188,9,.042)
  }
  const seat=pos(1-min(.49,1.83/length),0,1)
  if(d.beak){
    const a=seat.clone().add(vec(-1.065,-.16,0)),b=seat.clone().add(vec(1.074,.16,0))
    rod('walnut',a,b,.295,10,.243)
    for(const s of sides)rod('gold',a.clone().add(vec(0,0,.26*s)),b.clone().add(vec(0,.011,.215*s)),.059,6)
  }
  bow.copy(pos(.92,0,1)).y+=.12
  heel.set(13.8,deck(.93)+.43,0)
  return seat
}

// Long-necked waterbird on a timber seat. The sweep is measured in tenths
// of workshop units and can be varied without changing the rest of the bow.
export function carvedSwan(shop,seat,neck){
  const {part,bead,rod,tube}=shop
  part('Figurehead')
  shop.note?.('金天鹅与羽饰')
  const H=neck/10
  const at=(x,y,z=0)=>seat.clone().add(vec(x,y,z))
  bead('brass',at(.12,.38),1.12,.45,.47)
  bead('gold',at(.61,.59),.77,.56,.46)
  const point=(t,z=0)=>at(.87+1.67*t+.46*sin(2*PI*t),.53+H*(t-.13*t**5),z)
  tube('gold',sample(48,t=>point(t)),.46,14,.205)
  const head=(x,y,z=0)=>point(1).add(vec(x,y,z))
  bead('gold',head(.19,0),.54,.36,.32)
  rod('brass',head(.52,-.03),head(1.22,-.25),.225,10,.036)
  rod('red',head(.5,-.16),head(1.21,-.28),.105,8,.013)
  for(const s of sides){
    bead('black',head(.36,.064,s*.29),.091)
    bead('gold',head(.38,.092,s*.371),.021)
    tube('brass',sample(40,t=>point(t,s*(.459-.257*t))),.038,7)
    for(let i=0;i<7;i++){
      const f=i/6
      leaf(shop,t=>at(.68-t*(3.52-1.46*f),.32+t*(.54+1.66*f)+.26*t**3,
        s*(.39+.18*sin(PI*t))),vec(0,1,0),vec(0,0,s),.16,.081,i%2?'gold':'brass')
    }
    tube('gold',sample(20,t=>head(.13-1.03*t,.24+.61*t**2,.12*s)),.137,9,.023)
    bead('red',at(.32,.61,.472*s),.117,.17,.069)
  }
}

// Cast in the round. Vary the sections along the limbs for the greaves,
// wrist guards, knuckles and folded tunic instead of scaling one cylinder.
export function victory(shop,origin,scale=1,spread=0){
  const {part,rod,bead,tube,grid}=shop
  part('Figurehead')
  shop.note?.('鎏金胜利女神与长矛')
  const at=(x,y,z=0)=>origin.clone().addScaledVector(vec(x,y,z),scale)
  const curve=(m,fn,r,tip=r,n=8)=>tube(m,sample(15,fn),scale*r,n,scale*tip)
  const oval=(m,x,y,z,r,h,b)=>bead(m,at(x,y,z),r*scale,h*scale,b*scale)
  const bar=(m,a,b,r,end=r)=>rod(m,at(...a),at(...b),r*scale,9,end*scale)
  const casting=(material,a,b,radii,flatten=1)=>{
    const begin=at(...a),finish=at(...b),axis=finish.clone().sub(begin).normalize()
    const u=vec().crossVectors(vec(0,0,1),axis).normalize().multiplyScalar(scale)
    const v=vec().crossVectors(axis,u).multiplyScalar(flatten)
    grid(material,16,radii.length-1,(s,t,i,j)=>begin.clone().lerp(finish,t)
      .addScaledVector(u,cos(s*2*PI)*radii[j]).addScaledVector(v,sin(s*2*PI)*radii[j]))
  }
  // Plinth, pleated chiton and raised fillet of the cuirass.
  oval('brass',-.132,.315,0,.77,.207,.362)
  oval('gold',-.17,.613,0,.392,.384,.34)
  for(let j=-6;j<=6;j++){
    const t=j/6
    curve(j%2?'gold':'brass',u=>at(-.032-1.24*u+.31*sin(PI*u),.82-.71*u+.042*sin(2*PI*u+j),t*(.25+.085*sin(PI*u))),.089,.027)
  }
  casting('gold',[-.259,.573,0],[.051,1.529,0],[.28,.298,.222,.216,.227,.281,.308,.272,.18],1.13)
  bar('brass',[-.171,.84,0],[-.127,.934,0],.252,.247)
  bar('gold',[.049,1.379,0],[.17,1.738,0],.123,.109)
  for(const s of sides){
    curve('brass',u=>at(.279-.2*u-.194*sin(PI*u),1.32-.26*u,(.069+.262*u)*s),.038,.017)
    curve('brass',u=>at(.227-.162*u,1.422-.211*u,(.208+.112*u)*s),.043,.022)
    oval('gold',-.13,.885,.258*s,.082,.061,.025)
  }
  oval('brass',.282,1.315,0,.052,.065,.099)
  // The visor, cheek plates and the hair behind the helmet are separate.
  oval('gold',.215,1.781,0,.194,.251,.182)
  oval('gold',.299,1.687,0,.124,.121,.134)
  oval('brass',.368,1.808,0,.046,.054,.148)
  bar('gold',[.388,1.841,0],[.466,1.747,0],.046,.024)
  bar('brass',[.421,1.688,-.041],[.421,1.688,.041],.012)
  oval('brass',.172,1.952,0,.269,.202,.216)
  bar('gold',[-.094,1.908,0],[.469,1.923,0],.051,.035)
  for(const s of sides){
    oval('walnut',.406,1.815,.083*s,.012,.014,.035)
    curve('gold',u=>at(.449-u*.345,1.908+.017*sin(PI*u),s*(.02+.185*sin(u*PI*.6))),.035,.027)
    oval('gold',.173,1.797,s*.178,.069,.156,.058)
    oval('brass',.158,1.812,s*.22,.049,.069,.022)
    for(let j=0;j<5;j++)curve(j%2?'brass':'gold',u=>at(.099-.039*j-(.34+.098*j)*u,
      1.924-.399*u-.145*sin(PI*1.5*u+j*.36),s*(.128+.038*sin(PI*u)+.017*j)),.066,.012)
  }
  for(let j=0;j<=5;j++)curve(j%2?'gold':'brass',t=>at(.212-.926*t,
    2.025+.057*j+(.16+.045*j)*sin(PI*t)-(.29+.014*j)*t*t,.015*sin(t*PI)),.062,.012)
  // Bended knee with scalloped skirt and a chased bronze greave.
  const knee=[.529,.806,-.227],ankle=[.802,.348,-.218]
  casting('gold',[-.213,.61,-.145],knee,[.177,.241,.271,.239,.213,.17,.133])
  for(let j=0;j<6;j++){
    const a=(j-2)*.46
    const pleat=u=>at(-.174+.504*u,.728+.051*u+.203*sin(a),-.153-.235*cos(a)-.024*sin(PI*u))
    curve(j%2?'gold':'brass',pleat,.073,.051)
    bead('gold',pleat(1),.055*scale,.062*scale,.058*scale)
  }
  oval('brass',...knee,.143,.148,.134)
  casting('gold',knee,ankle,[.102,.12,.141,.134,.11,.076,.067])
  bar('brass',[.556,.745,-.225],[.58,.704,-.225],.136)
  oval('brass',.708,.513,-.296,.064,.049,.033)
  oval('gold',.884,.311,-.224,.209,.072,.104)
  casting('brass',[-.114,.631,.182],[.378,.314,.19],[.14,.22,.18,.141])
  casting('gold',[.337,.286,.171],[-.622,.174,.214],[.138,.172,.136,.103,.081])
  for(const s of sides){
    const shoulder=[.03,1.352,.293*s]
    const elbow=s<0?[.588,1.387,-.384]:[-.354,1.039,.384]
    const hand=s<0?[1.191,1.612,-.396]:[.284,.99,.404]
    casting('gold',shoulder,elbow,[.131,.127,.092,.103,.102,.073])
    oval('brass',...shoulder,.172,.169,.128)
    oval('gold',shoulder[0],shoulder[1],s*.406,.101,.103,.037)
    oval('gold',...elbow,.083,.081,.078)
    casting('gold',elbow,hand,[.072,.098,.096,.074,.066,.047])
    const v=t=>elbow.map((c,j)=>mix(c,hand[j],t))
    bar('brass',v(.651),v(.858),.096,.077)
    for(const t of [.65,.85])bar('gold',v(t),v(t+.03),t<.7?.101:.084)
    oval('gold',...hand,.083,.091,.073)
    for(let j=0;j<4;j++)oval('gold',hand[0]-.058+j*.041,hand[1]+.009,hand[2]+s*.042,.023,.073,.041)
    // Swept feather vanes, rooted in a raised shoulder.
    curve('brass',u=>at(-.165-1.477*u,1.301+(.567+spread*.73)*u+.192*sin(PI*u),s*(.154+(.463+spread*.54)*u)),.173,.038)
    for(let j=0;j<9;j++){
      const k=j/8
      const reach=spread*(1-.79*k)
      const arc=u=>at(-.104-(1.96-.839*k+.42*reach)*u,1.34+(.807-1.3*k+1.09*reach)*u+.239*sin(PI*u),s*(.146+(.417+.73*reach)*u+.102*k))
      leaf(shop,arc,vec(.28-.46*k,1,0).multiplyScalar(scale),vec(0,0,scale*s),.154,.068,j%2?'brass':'gold')
      curve('gold',u=>arc(u).add(vec(0,0,.062*s*scale)),.029,.009,5)
    }
    for(let j=0;j<6;j++){
      const arc=t=>at(-.165-(.892-.081*j)*t,1.295+(.563-.164*j+spread*(.58-.07*j))*t+.082*sin(t*PI),s*(.317+(.169+spread*.23)*t))
      leaf(shop,arc,vec(.3,1,0).multiplyScalar(scale),vec(0,0,s*scale),.098,.048)
    }
  }
  bar('brass',[-1.64,1.451,-.418],[2.58,1.709,-.391],.044,.035)
  bar('gold',[2.405,1.694,-.391],[2.578,1.709,-.391],.064,.05)
  leaf(shop,u=>at(2.493+.652*u,1.706+.039*u,-.391),vec(0,scale,0),vec(0,0,scale),.111,.048)
  bar('brass',[2.51,1.702,-.391],[3.121,1.747,-.391],.042,.009)
  oval('gold',-1.64,1.45,-.418,.088,.066,.066)
}

// A raised, lobed cartouche with individually swept leaves and a gilded
// sunburst. All coordinates depend on the actual transom and crown curve.
export function coronation(shop,rear,w,cornice,crown,layout){
  const {rod,tube,bead}=shop
  const amount=layout.relief*.01
  const radius=min(.93,w*.409,max(.38,crown.line(.5)*.41))
  const mid=cornice+radius*1.41
  const basis=(u,v,d=.32)=>rear(u*radius,mid+v*radius,d)
  shop.note?.('艉冠 · 太阳浮雕与百合盾')
  const layers=[['brass',.11,.266,1],['gold',.26,.313,.91],['paint',.31,.34,.826]]
  for(const [m,a,b,r] of layers)rod(m,basis(0,0,a),basis(0,0,b),radius*r,30)
  const count=14+2*Math.floor(amount*6)
  const arc=(a,r,d)=>basis(cos(a)*r,sin(a)*r,d)
  for(let j=0;j<count;j++){
    const a=2*PI*j/count
    const l=1.19+(j%2?.22:0)+.21*amount
    if(sin(a)<-.81)continue
    tube(j%2?'gold':'brass',sample(6,t=>arc(a+.046*sin(2*PI*t),mix(.91,l,t),.192+.059*sin(PI*t))),radius*.139,6,.012)
  }
  for(let j=0;j<20;j++)bead('gold',arc(j*PI/10,.91,.336),radius*.067)
  // Three bent petals, two curled lower leaves and the ferrule.
  for(const s of sides){
    tube('gold',sample(17,t=>basis(s*(.117*t+.52*sin(PI*t*.87)),
      -.21+.488*sin(PI*t*1.19)+.226*t,.39)),.056,7,.032)
    tube('gold',sample(11,t=>basis(s*(.057+.411*t),-.25-.21*sin(.86*PI*t),.382)),.045,7,.013)
    leaf(shop,t=>basis(.088*s*sin(PI*t),-.28+.99*t,.39),vec(0,0,1),vec(1,0,0),radius*.119,.065)
  }
  rod('gold',basis(-.362,-.222,.418),basis(.362,-.222,.418),.048,6)
  rod('gold',basis(0,-.181,.385),basis(0,-.682,.385),radius*.102,7,.017)
  const crownY=1.57
  for(const s of sides){
    const arch=t=>basis(s*.58*sin(PI*.707*t),crownY+.627*t,.221)
    tube('gold',sample(14,arch),.047,6)
    rod('brass',basis(s*.584,crownY,.201),basis(0,crownY-.09,.156),.058,6)
    rod('gold',basis(s*.61,crownY,.223),basis(s*.79,crownY+.285,.227),.048,6,.026)
    bead('gold',basis(s*.79,crownY+.298,.227),.055)
  }
  rod('gold',basis(0,.994,.169),basis(0,crownY+.756,.221),.071,8,.044)
  bead('gold',basis(0,crownY+.76,.221),.078,.121,.079)
  // Swirling supports beside the aureole. Anchor the roots on the
  // curved gilt border instead of ending the ornaments in space.
  for(const s of sides){
    const scroll=(t,d=.211)=>{
      const a=t*PI*(1.28+amount*.52)
      const z=.714-.238*cos(a)*(1-.846*t)
      const line=crown.line(.5+s*z/2)
      return rear(w*s*z,cornice+.084+line*(.52+.35*sin(a)*(1-t)),d)
    }
    tube('gold',sample(28,t=>scroll(t)),min(.086,w*.057),7,.022)
    bead('brass',scroll(1),.072,.074,.071)
    for(let j=0;j<4;j++){
      const curve=t=>rear(s*w*(.41+t*(.26+.065*j)),
        cornice+.11+(.25+.11*j)*t+.09*sin(PI*t),.166+.076*sin(PI*t))
      leaf(shop,curve,vec(0,1,0),vec(-1,0,0),.072,.051,j%2?'brass':'gold')
    }
  }
}

// Project a repeating relief along the curved timber below the oar bank.
// Use the loft's skin function so even the leaf tips follow the sheer.
export function frieze(shop,layout,skin,rail){
  const {tube,bead,part}=shop
  const n=Math.round(7+layout.relief*.093)
  const rise=layout.guns?.914:.904
  const step=.861/n
  for(const s of sides){
    part('Hull')
    shop.note?.('舷侧卷草浮雕')
    const relief=(t,h,d=.089)=>skin(t,rise+.047*h,s,d)
    for(let i=0;i<n;i++){
      const p=i*step+.063
      const q=u=>p+u*step
      tube('brass',sample(20,u=>relief(q(u),.67*sin(2*PI*u))),.035,6)
      for(const a of sides){
        const root=t=>relief(q(.5+t*.344*a),.46*a*sin(t*PI*.67),.101+.027*sin(PI*t))
        leaf(shop,root,vec(0,1,0),vec(0,0,s),.081,.047)
      }
      bead('gold',relief(q(0),0,.099),.061,.102,.052)
    }
    if(!layout.gallery||rail.raised<=.36)continue
    part('Stern gallery')
    shop.note?.('舷窗外的镀金叶饰')
    const {aft,width,deck,raised}=rail
    const quarter=(u,v,off=.107)=>{
      const t=rail.start==null?aft*(.51+.475*u):rail.start+(aft-rail.start)*(.04+.92*u)
      return vec(32*t-16,deck(t)+raised*v,s*(width(t)+off))
    }
    for(const a of sides)for(let j=0;j<4;j++){
      const frond=t=>quarter(.5+a*(.45-.091*j)*t,.5+(.23-.146*j)*sin(PI*.94*t),.127+.053*sin(PI*t))
      leaf(shop,frond,vec(0,1,0),vec(0,0,s),min(.086,raised*.061),.057,j%2?'gold':'brass')
    }
    const center=quarter(.5,.5,.196)
    const disk=min(.368,raised*.296)
    for(let j=0;j<12;j++){
      const a=PI*j/6
      const point=r=>center.clone().add(vec(cos(a)*r,sin(a)*r,.05*s))
      shop.rod('gold',point(disk*.66),point(disk*1.42),.063,6,.011)
    }
    bead('brass',center,disk,disk,.142)
    bead('red',center.clone().add(vec(0,0,.104*s)),disk*.66,disk*.66,.098)
    bead('gold',center.clone().add(vec(0,0,.201*s)),disk*.254,disk*.44,.064)
  }
}
