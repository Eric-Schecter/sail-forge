import {vec,sample,mix,PI,cos,sin,min,max} from './mesh.js'
import {X} from './hull.js'

export function rig(shop,ship,opts,rng) {
  const {part,rope,rod,bead,grid,tube}=shop
  const {floor,width,bow}=ship
  const man=opts.type==='galleon', dutch=opts.type==='fluyt'
  const lateen=opts.rig==='lateen', full=opts.rig==='full'
  const height=(man?30:dutch?26.5:25)*(.95+.096*rng())
  const rake=.013+.027*rng()
  const turn=.25+.163*rng()
  const lift=.92+rng()*.12
  const mastData=lateen?
    [[.212,.74,0],[.654,1,0]]:
    [[.125,.71,0],[.425,1,full?3:2],[.752,.84,full&&man?3:2]]
  const tops=[]
  let sheets=0
  for(let i=0;i<mastData.length;i++){
    const [nominal,ratio,tiers]=mastData[i]
    const t=nominal+(rng()-.5)*.036
    const base=floor(t), x=X(t), peak=base+height*ratio
    const h=peak-base
    const main=ratio===1
    const at=(y,dx=0,z=0)=>vec(x+dx-rake*(y-base),y,z)
    const point=(v,dx,z)=>at(base+h*v,dx,z)
    const top=point(1), basket=tiers===3?.487:tiers?.573:.694
    const r=main?.306:.224
    tops.push({top, stay:point(basket),base:point(0),tiers})
    part('Masts')
    rod('spar',point(-.012),point(basket+.055),r,12,.71*r)
    rod('oak',point(basket),top,r*.64,10,r*.277)
    for(const q of [.013,.038,.073,.28,.445,basket-.04,basket+.057,.927,.958,.989]){
      const R=q<.08?1.21*r:q<.5?r*.96:q<.7?r*.82:r*.47
      rod(q===.038||q===.28||q===.927?'tar':'brass',point(q),point(q+.007),R,10)
    }
    bead('gold',top,.156)
    if(tiers) {
      const cr=main?1:.819
      rod('walnut',point(basket-.021),point(basket),cr*.5,14,cr)
      rod('paint',point(basket),point(basket+.022),cr,14,cr*1.075)
      for (const k of [0,.022])rod('gold',point(basket+k),point(basket+k+.004),cr*(1.042+k*3),14)
      for(let j=0;j<12;j++){
        const a=j/6*PI
        rod('brass',point(basket,cr*cos(a),cr*sin(a)),point(basket+.023,1.09*cr*cos(a),1.09*cr*sin(a)),.038,5)
      }
    }
    part('Pennants')
    const fly=(main?5.66:3.66)*lift
    const flag=(u,v)=>point(.992,-u*fly,.11+sin(3*PI*u+i)*u*.52).add(vec(0,
      .33*sin(u*PI*2)+.18*sin(u*PI*4)-u*.48-v*(main?1.22:.87)*(1-.65*u),0))
    grid('red',25,5,flag)
    grid('gold',25,1,(u,v)=>flag(u,.42+.16*v).add(vec(0,0,.018)))
    part('Standing rigging')
    // Backstays and shrouds lead down to individual deadeyes.
    for(const sign of [-1,1]){
      // The lateen yard and its belly occupy the leeward side of the mast.
      // Lead the ladder on the opposite side, clear of the swinging sail.
      if(!tiers&&sign===1)continue
      const count=main?5:4
      const legs=[]
      const board=u=>{
        const st=t-.082+u*.072
        return vec(X(st),floor(st)-.14,sign*(width(st)+.32))
      }
      tube('walnut',sample(12,board),.105,6)
      for(let k=0;k<count;k++){
        const u=k/(count-1),a=board(u),b=point(basket-.016, (u-.5)*.31,sign*.225)
        const foot=a.clone().lerp(b,.058)
        rod('tar',a.clone().add(vec(0,-.73,-sign*.14)),a,.043,6)
        rope(a,foot,.063,0,'hemp')
        for(const p of [a,foot])rod('walnut',p.clone().add(vec(0,0,-.07)),p.clone().add(vec(0,0,.07)),.142,8)
        rope(foot,b,.034,0,'tar')
        legs.push([foot,b])
      }
      // Individual rungs stop short of the mast where the shrouds converge.
      const steps=Math.floor(h*basket/.57)
      for(let j=0;j<steps*.82;j++){
        const step=(j+1)/steps
        const end=k=>legs[k][0].clone().lerp(legs[k][1],step)
        rope(end(0),end(count-1),.018,0,'cord')
      }
      if(tiers)rope(board(.1),point(.925,0,sign*.08),.026,.186)
      rope(point(basket),vec(X(t-.108),floor(t-.108)+.17,width(t-.108)*sign),.028,.19)
    }
    const angle=turn+(i-1)*.044
    const yard=(y,d,dx=0)=>at(y,.23+dx-sin(angle)*d,cos(angle)*d)
    if(tiers) {
      const levels=tiers===3?[.155,.504,.755,.929]:[.174,.598,.913]
      const sizes=tiers===3?[11.94,9.18,6.4]:[12.12,8.62]
      for(let j=0;j<tiers;j++){
        const span=sizes[j]*(main?1:.81)*lift
        const y=base+h*levels[j+1], depth=h*(levels[j+1]-levels[j])-.48
        const tip=span*.55
        const spar=span*.0118
        part('Yards')
        for(const sign of [-1,1]){
          rod('spar',yard(y,0),yard(y,sign*tip),spar,10,spar*.56)
          for(let k=1;k<=6;k++){
            const d=k*tip/6
            rod(k===6?'brass':'hemp',yard(y,sign*(d-.124)),yard(y,sign*d),spar*(1.12-.068*k),8)
          }
          rope(yard(y,sign*tip),at(min(peak-.15,y+h*.197)),.027,.077)
        }
        const flare=j?.235:.107
        const surface=(u,v)=>{
          const q=u*2-1
          const breadth=span*.5*(.963+flare*v+.042*sin(PI*v))
          const fill=sin(PI*u)**.69*sin(PI*v)**.76
          const wrinkle=(.061*sin(24*PI*u)+.026*sin(48*PI*u))*(sin(PI*v)**.55)
          // Bow forward with the wind, scallop the foot and ruffle the leeches.
          return yard(y-spar*.93-depth*v+.147*depth*v**3*sin(PI*u),
              q*breadth, .075+depth*(.157*fill+.067*sin(PI*v))+.35*v*sin(PI*u)+wrinkle)
        }
        part('Square sails')
        grid(main&&j===0?'rose':'canvas',48,20,(u,v)=>[
          surface(u,v),u,1-v,.83+.155*sin(PI*u)*sin(PI*v)+.033*sin(24*PI*u)-.135*v**4
        ])
        sheets++
        for(const u of [0,1]){
          const sign=u*2-1
          tube('hemp',sample(18,v=>surface(u,v)),.046,6)
          const clew=surface(u,1)
          bead('walnut',clew,.114,.16,.11)
          if(j===0){
            const a=t-.103,b=t+.105
            rope(clew,vec(X(a),floor(a)+.26,sign*width(a)),.034,.23)
            rope(clew,vec(X(b),floor(b)+.26,sign*width(b)),.028,.15)
          }else{
            rope(clew,yard(base+h*levels[j],sign*sizes[j-1]*(main?1:.81)*lift*.51),.032,.04)
          }
        }
        tube('hemp',sample(36,u=>surface(u,1)),.052,6)
        if(!j)for(let k=1;k<12;k++){
          const u=k/12, p=surface(u,.733)
          rope(p,p.clone().add(vec(.096,-.34,0)),.018,0,'hemp')
        }
      }
    } else {
      part('Lateen')
      const wide=main?14.72:lateen?8.55:8.91
      const sign=lateen?1:-1
      // The diagonal yard crosses the mast on one side. Lash it at its intersection.
      const a=point(.20,-sign*wide*.475,.355)
      const b=point(.861,sign*wide*.42,.355)
      const c=point(.145,sign*wide*.54,1.42)
      const spar=t=>a.clone().lerp(b,t)
      rod('spar',spar(-.04),spar(1.047),.156,10,.089)
      for(let k=0;k<=10;k++)rod('hemp',spar(k/10),spar(k/10+.009),.175-.067*k/10)
      rope(spar(.55),point(.97),.031,.07)
      rope(spar(.95),top,.027,.082)
      const crossing=.475/.895
      const tie=spar(crossing)
      for(const offset of [-.08,.08]){
        const mast=at(tie.y+offset)
        rod('hemp',mast,spar(crossing),.089,7)
      }
      const cloth=(u,v)=>{
        const p=spar(u).lerp(c,v)
        const f=sin(PI*u)*sin(PI*v)
        p.z+=f*1.78+.53*sin(v*PI)+.072*sin(PI*u*24)*sin(v*PI)
        p.y+=1.08*sin(PI*v)*(1-u)
        return p
      }
      // End with a fan instead of collapsing the last row of a square grid.
      grid('canvas',42,24,(u,v)=>[cloth(u,v*.998),u*(1-v*.998)+v*.5,1-v,.82+.15*sin(PI*u)*sin(PI*v)])
      for(const u of [0,1])tube('hemp',sample(30,v=>cloth(u,v)),.046)
      for(const p of [a,c]){
        const st=min(.973,max(.015,(p.x+16)/32))
        rope(p,vec(X(st),floor(st)+.2,width(st)*.79),.037,.117)
      }
      sheets++
    }
  }
  part('Stays')
  for(let j=1;j<tops.length;j++){
    const prior=tops[j-1],m=tops[j]
    rope(prior.top,m.top,.032,.69)
    if(!prior.tiers)rope(prior.stay.clone().add(vec(0,0,-.19)),m.base.clone().add(vec(0,0,-.25)),.035,.19)
  }
  const fore=tops.at(-1)
  if(!fore.tiers)rope(fore.stay.clone().add(vec(0,0,-.19)),bow,.042,.32)
  rope(fore.top,bow,.032,.13)
  if(dutch && opts.rig==='mixed'){
    part('Spritsail')
    const pin=vec(12.8,floor(.9)+.1,0).lerp(bow,.82)
    const sail=(u,v)=>{
      const q=2*u-1
      return pin.clone().add(vec(.48*sin(v*PI)*sin(u*PI)-q*.42,
        -.132-v*3.19+.54*v*v*sin(u*PI),q*(2.74+.26*v)))
    }
    const end=sign=>pin.clone().add(vec(-sign*.48,0,sign*3.14))
    rod('spar',end(-1),end(1),.108)
    grid('canvas',24,14,(u,v)=>[sail(u,v),u,1-v,.78+.18*sin(PI*v)])
    for(const i of [0,1]){
      const s=2*i-1
      rope(end(s),bow,.026,.032)
      tube('hemp',sample(10,v=>sail(i,v)),.036)
      rope(sail(i,1),vec(12.8,floor(.9),width(.9)*s),.027,.264)
    }
    tube('hemp',sample(18,u=>sail(u,1)),.041)
    sheets++
  }
  if(full){
    // Flying jib. A three-cornered cloth with a curved foot.
    const tack=fore.top.clone().lerp(bow,.987)
    const head=fore.top.clone().lerp(bow,.27)
    const clew=vec(12.2,bow.y-.42,.83)
    const cloth=(u,v)=>tack.clone().lerp(head,u).lerp(clew,v)
      .add(vec(0,sin(PI*v)*(1-u)*.92,1.29*sin(PI*v)*sin(PI*u)))
    grid('canvas',18,18,(u,v)=>[cloth(u,.997*v),u,1-v,.9])
    for(const u of [0,1])tube('hemp',sample(14,v=>cloth(u,v)),.042)
    tube('hemp',sample(8,u=>cloth(u,0)),.047)
    rope(clew,vec(10,floor(.8125),2.5),.031,.08)
    sheets++
  }
  return {masts:mastData.length,sails:sheets}
}
