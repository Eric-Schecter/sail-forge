import {vec,sample,mix,PI,cos,sin,min,max} from '../mesh.js'
import {X} from './hull.js'
import {setLateen} from './lateen.js'

export function rig(shop,ship,opts) {
  const {part,rope,rod,bead,grid,tube,haul=()=>{}}=shop
  const {floor,width,bow,heel}=ship
  const {rig:config}=opts
  const mastData=config.masts
  const wind=config.puff/100
  const tops=[]
  let sheets=0
  const tallest=mastData.reduce((m,q,i)=>q.h>mastData[m].h?i:m,0)
  for(let i=0;i<mastData.length;i++){
    const mast=mastData[i],t=mast.x*.01
    const swept=!!config.sweep&&mast.sail==='lateen'
    const side=swept?config.tack:1
    const h=mast.h*.32,x=X(t),base=floor(t),peak=base+h,main=i===tallest
    const tiers=mast.sail.startsWith('square')?Number(mast.sail.at(-1)):0
    const gapA=i?(mast.x-mastData[i-1].x)*.32:Infinity
    const gapB=i+1<mastData.length?(mastData[i+1].x-mast.x)*.32:Infinity
    const rake=Math.tan(mast.rake*PI/180)
    const scale=min(1.18,max(.63,Math.sqrt(h/25)))
    const at=(y,dx=0,z=0)=>vec(x+dx-rake*(y-base),y,z)
    const point=(v,dx,z)=>at(base+h*v,dx,z)
    // Sample the sweep of the lower yard against the deck, cabin roof and
    // transom. Raise the foot while keeping the masthead fixed.
    const safeFoot=(v,project)=>{
      let bottom=v
      for(let j=0;j<=38;j++){
        const p=project(j/38)
        const clearance=ship.clearance(p.x,p.z)
        bottom=max(bottom,(clearance+.45-base)/h)
      }
      return min(.49,bottom)
    }
    if(mast.stump){
      // A cut mast ends at its cap. No flag, stays or yards should be
      // attached to it, even with neighbouring full-height rigging.
      part('Masts')
      shop.note?.('第 '+(i+1)+' 桅 · 下桅与箍带')
      const radius=main?.295:.242
      rod('spar',point(-.018),point(1),radius,12,radius*.86)
      for(const v of [.02,.24,.73,.932])rod('tar',point(v),point(v+.043),radius*(1.11-v*.135),10)
      rod('oak',point(.977),point(1.02),radius*.967,12)
      continue
    }
    const top=point(1), basket=tiers>=3?.472:tiers?.571:.694
    const r=(main?.306:.224)*scale
    const station={top,stay:point(basket),base:point(0),tiers,t,at,point,reach:0}
    tops.push(station)
    part('Masts')
    shop.note?.('第 '+(i+1)+' 桅 · 桅杆与桅盘')
    rod('spar',point(-.012),point(basket+.055),r,12,.71*r)
    rod('oak',point(basket),top,r*.64,10,r*.277)
    for(const q of [.013,.038,.073,.28,.445,basket-.04,basket+.057,.927,.958,.989]){
      const R=q<.08?1.21*r:q<.5?r*.96:q<.7?r*.82:r*.47
      rod(q===.038||q===.28||q===.927?'tar':'brass',point(q),point(q+.007),R,10)
    }
    bead('gold',top,.156)
    if(tiers) {
      const cr=(main?1:.819)*scale
      rod('walnut',point(basket-.021),point(basket),cr*.5,14,cr)
      rod('paint',point(basket),point(basket+.022),cr,14,cr*1.075)
      for (const k of [0,.022])rod('gold',point(basket+k),point(basket+k+.004),cr*(1.042+k*3),14)
      for(let j=0;j<12;j++){
        const a=j/6*PI
        rod('brass',point(basket,cr*cos(a),cr*sin(a)),point(basket+.023,1.09*cr*cos(a),1.09*cr*sin(a)),.038,5)
      }
    }
    part('Pennants')
    shop.note?.('第 '+(i+1)+' 桅 · 桅顶旗')
    if(config.flags===2||config.flags===1&&main){
    // On crowded rigs the after mast can rise well above this truck from a
    // raised deck. Keep the pennant in its own bay, including leech travel.
    const fly=min((swept||opts.deck.bulwark?2.45:main?5.35:3.41)*scale,gapA*(shop.flyingJibs?.48:.8))
    const flag=(u,v)=>point(.992,-u*fly,.11+sin(3*PI*u+i)*u*.52).add(vec(0,
      (swept||opts.deck.bulwark?.61:1)*(.33*sin(u*PI*2)+.18*sin(u*PI*4)-u*.48-v*(main?1.22:.87)*(1-.65*u)),0))
    grid('red',25,5,flag)
    grid('gold',25,1,(u,v)=>flag(u,.42+.16*v).add(vec(0,0,.018)))
    }
    part('Standing rigging')
    shop.note?.('第 '+(i+1)+' 桅 · 支索与绳梯')
    // Backstays and shrouds lead down to individual deadeyes.
    for(const sign of [-1,1]){
      // The lateen yard and its belly occupy the leeward side of the mast.
      // Lead the ladder on the opposite side, clear of the swinging sail.
      if(!tiers&&sign===side)continue
      const count=swept?3:main?5:4
      const legs=[]
      let start=max(.005,t-.079)
      if(ship.fairlead){
        // Keep each channel level and above the gun ports, even if the
        // deadeyes would otherwise straddle a step in the aftercastle.
        for(const edge of [ship.aft,ship.forecastle,ship.castle?.end]){
          if(start<edge+.011&&start+.07>edge-.003)start=start<edge-.039?max(.005,edge-.076):edge+.014
        }
      }
      const board=u=>{
        const st=start+u*.07
        if(ship.fairlead)return vec(X(st),ship.fairlead(st)+.011,sign*(width(st)+.137))
        return vec(X(st),ship.deck(st)-.14,sign*(width(st)+.26))
      }
      tube('walnut',sample(12,board),.105,6)
      for(let k=0;k<count;k++){
        const u=k/(count-1),a=board(u),b=point(basket-.016, (u-.5)*.31,sign*.225)
        const foot=a.clone().lerp(b,.058)
        rod('tar',a.clone().add(vec(0,ship.fairlead?-.231:-.73,-sign*.14)),a,.043,6)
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
      const back=max(.012,t-.108)
      rope(point(basket),vec(X(back),ship.fairlead?.(back)??floor(back)+.17,width(back)*sign),.028,.19)
    }
    // A gathered sail follows its yard at rest. The billow and haul
    // bindings are reserved for the deployed sheets below it.
    const lash=(end,radius)=>{
      const drape=u=>{
        const p=end(1.82*u-.91)
        p.y-=radius*(1.43+.65*sin(u*PI*6)**2)
        return p
      }
      tube('canvas',sample(30,drape),radius*1.65,10,radius*1.44)
      for(let k=0;k<=6;k++){
        const u=k/6,at=end(1.82*u-.91),lower=drape(u)
        const a=end(1.82*u-.915),b=end(1.82*u-.905)
        const across=b.sub(a).normalize().cross(vec(0,1,0)).normalize()
        const mid=at.clone().lerp(lower,.6)
        tube('hemp',sample(12,t=>mid.clone().addScaledVector(across,radius*1.77*cos(1.94*t*PI))
          .add(vec(0,radius*2.37*sin(1.94*t*PI),0))),.021,5)
      }
    }
    if(mast.sail==='bare'){
      // An empty yard is an observed piece of timber. It can be present
      // without a sail. Its inclination and height come from the picture.
      for(const beam of mast.yard?[mast.yard,...(mast.yard.others??[])]:[]){
        const {tilt,level}=beam
        const stacked=!!mast.yard.others
        const diagonal=!stacked&&Math.abs(tilt)>9
        const arm=min(.16*mast.w*(beam.percent??100)/100,min(gapA,gapB)*(diagonal?.475:stacked?.82:1.36))
        const slope=Math.tan(tilt*PI/180)
        const reach=stacked?-.62:diagonal?.995:-.51
        const limit=beam.rolled?.376:.29
        const rise=max(-limit,min(limit,arm*slope*(stacked?reach:1)/h))
        const rest=max(stacked?.22:.35,min(level/100,.964-Math.abs(rise)))
        const end=(v,d)=>point(v+d*rise,(diagonal?0:r)+arm*d*reach,(diagonal?r:0)+arm*d*(diagonal?.10:stacked?.785:.86))
        const support=safeFoot(0,u=>end(rest,u*2-1))
        const levelled=min(.966-Math.abs(rise),max(rest,support+Math.abs(rise)+.022))
        const mid=end(levelled,0),radius=min(.214,max(.083,arm*.0255))
        part('Yards')
        shop.note?.('第 '+(i+1)+(beam.rolled?' 桅 · 斜桁与束帆':' 桅 · 空桁'))
        for(const sign of [-1,1]){
          const tip=end(levelled,sign)
          rod('spar',mid,tip,radius,10,radius*.53)
          for(let k=1;k<=5;k++){
            const t=sign*k/5
            rod(k===5?'brass':'hemp',end(levelled,t-sign*.028),end(levelled,t),radius*(1.12-.084*k),8)
          }
          rope(tip,point(.979),.028,.081)
        }
        rod('hemp',point(levelled),mid,radius*1.23,8)
        if(beam.rolled)lash(t=>end(levelled,t),radius*1.14)
      }
      continue
    }
    const clear=min(gapA,gapB)
    const angle=Math.sign(config.yaw)*min(absYaw(config.yaw,i),Math.asin(min(1,clear*.69/(mast.w*.32))))
    function absYaw(yaw,i){return Math.abs(yaw)*PI/180*(1+.05*(i-1))}
    const yard=(y,d,dx=0)=>at(y,.23+dx-sin(angle)*d,cos(angle)*d)
    if(tiers) {
      const levels=mast.hoist?.map(v=>v/100)??[null,[.18,.866],[.164,.589,.916],[.148,.48,.737,.929],[.135,.412,.643,.817,.944]][tiers]
      const initial=levels[0]
      const raised=safeFoot(initial,u=>yard(base+h*initial,(2*u-1)*mast.w*.178))
      for(let j=0;j<levels.length;j++)levels[j]=raised+(levels[j]-initial)*(1-raised)/(1-initial)
      const sizes=[null,[1],[1,opts.deck.bulwark?.87:.742],[1,.77,.535],[1,.81,.61,.422]][tiers].map(n=>mast.w*.32*n)
      if(mast.bundle&&mast.bundle/100>levels.at(-1)+.066){
        const rest=mast.bundle/100
        const arm=sizes.at(-1)*.376,radius=min(.135,max(.081,arm*.031))
        const end=u=>yard(base+h*rest,u*arm)
        part('Yards')
        shop.note?.('第 '+(i+1)+' 桅 · 上桁与束帆')
        rod('spar',end(-1),end(1),radius,10)
        for(const sign of [-1,1])rope(end(sign),point(.965),.023,.066)
        lash(end,radius)
      }
      for(let j=0;j<tiers;j++){
        const span=sizes[j]
        const y=base+h*levels[j+1], depth=max(.38,h*(levels[j+1]-levels[j])-.48)
        // Room in front of the foremast for the cut of the sheet plus its
        // wind excursion. A square course fills much further than a topsail.
        // wind.wgsl limits forward travel to 1.24 times the panel scale
        // (in world metres). Project the travel back onto the centreline of
        // the ship. A deep course on a short hull exceeds a fixed 1.52 cap.
        const unit=32/opts.length
        const excursion=1.24*min(1.78*unit,.139*min(span,depth+.18))/max(.65,cos(angle))
        const reach=.74+wind*min(clear*.17,depth*.224)+excursion
        station.reach=max(station.reach,reach)
        const tip=span*.55
        const spar=span*.0118
        part('Yards')
        shop.note?.('第 '+(i+1)+' 桅 · 横桁')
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
              q*breadth, .075+wind*min(clear*.17,depth*(.157*fill+.067*sin(PI*v)))+.35*v*sin(PI*u)+wrinkle)
        }
        part('Square sails')
        shop.note?.('第 '+(i+1)+' 桅 · 第 '+(j+1)+' 层横帆')
        grid((main||opts.paint.emblem===9&&mastData[tallest]?.sail!=='lateen')&&j===0&&opts.paint.emblem?'rose':'canvas',48,20,(u,v)=>[
          surface(u,v),u,1-v,.83+.155*sin(PI*u)*sin(PI*v)+.033*sin(24*PI*u)-.135*v**4
        ])
        sheets++
        for(const u of [0,1]){
          const sign=u*2-1
          const edge=tube('hemp',sample(18,v=>surface(u,v)),.046,6)
          shop.seam?.(edge,u,0,u,1)
          const clew=surface(u,1)
          // A block travels with its clew. Only the running end of a
          // sheet travels, the deck fairlead or the lower yard stays put.
          haul(bead('walnut',clew,.114,.16,.11),u,1)
          if(j===0){
            const a=max(.012,t-.103),b=min(.984,t+.105)
            haul(rope(clew,vec(X(a),ship.fairlead?.(a)??floor(a)+.26,sign*width(a)),.034,.23),u,1,'sheet')
            haul(rope(clew,vec(X(b),ship.fairlead?.(b)??floor(b)+.26,sign*width(b)),.028,.15),u,1,'sheet')
          }else{
            haul(rope(clew,yard(base+h*levels[j],sign*sizes[j-1]*.51),.032,.04),u,1,'sheet')
          }
        }
        const foot=tube('hemp',sample(36,u=>surface(u,1)),.052,6)
        shop.seam?.(foot,0,1,1,1)
        if(!j)for(let k=1;k<12;k++){
          const u=k/12, p=surface(u,.733)
          const reef=rope(p,p.clone().add(vec(.096,-.34,0)),.018,0,'hemp')
          shop.seam?.(reef,u,.733,u,.733)
        }
      }
    } else if(mast.sail==='gaff'||mast.sail==='lug'){
      const edge=shop.flyingJibs&&i?tops[i-1].reach:0
      station.reach=foreAndAft(shop,{mast,point,top,wind,h,gapA,gapB,edge,main,crest:opts.paint.emblem,ship,safeFoot})
      sheets++
    } else if(swept){
      part('Lateen')
      shop.note?.('第 '+(i+1)+' 桅 · 长桁拉丁帆')
      station.reach=setLateen(shop,ship,opts,i,{point,at,h,top,gapA,gapB,safeFoot})
      sheets++
    } else {
      part('Lateen')
      shop.note?.('第 '+(i+1)+' 桅 · 三角帆')
      // Leave room for the spar tips beyond the cloth, including the tack
      // of the next lateen. End-on ropes should not meet in the side view.
      const wide=min(mast.w*.32,gapA*(mastData[i-1]?.sail==='lateen'?.91:.981),gapB*(mastData[i+1]?.sail==='lateen'?.91:.982))
      const sign=i===0&&mastData.length>1&&mastData[1].sail.startsWith('square')?-1:1
      station.reach=wide*.54+.25
      // The diagonal yard crosses the mast on one side. Lash it at its intersection.
      const low=safeFoot(.145,u=>point(.145,sign*wide*mix(-.475,.54,u),mix(.355,1.42,u)))
      const a=point(low+.055,-sign*wide*.475,.355)
      const b=point(.861,sign*wide*.42,.355)
      const c=point(low,sign*wide*.54,1.42)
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
        p.z+=wind*(f*min(wide*.126,1.78)+.48*sin(v*PI))+.072*sin(PI*u*24)*sin(v*PI)
        p.y+=min(.97,h*.04)*sin(PI*v)*(1-u)
        return p
      }
      // End with a fan instead of collapsing the last row of a square grid.
      grid(main&&opts.paint.emblem?'rose':'canvas',42,24,(u,v)=>{
        const pos=cloth(u,v*.998)
        return shop.biasCut||opts.paint.emblem===8?[pos,u*(1-v)+v,(.055+.945*u)*(1-v),.91]:
          [pos,u*(1-v*.998)+v*.5,1-v,.82+.15*sin(PI*u)*sin(PI*v)]
      })
      for(const u of [0,1]){
        const edge=tube('hemp',sample(30,v=>cloth(u,v)),.046)
        shop.seam?.(edge,u,0,u,1)
      }
      for(const p of [a,c]){
        const st=min(.973,max(.015,(p.x+16)/32))
        const line=rope(p,vec(X(st),floor(st)+.2,width(st)*.79),.037,.117)
        if(p===c)haul(line,.5,1,'sheet')
      }
      sheets++
    }
  }
  part('Stays')
  for(let j=1;j<tops.length;j++){
    const prior=tops[j-1],m=tops[j]
    rope(prior.top,m.top,.032,.69)
    if(!prior.tiers&&!config.sweep)rope(prior.stay.clone().add(vec(0,0,-.19)),m.base.clone().add(vec(0,0,-.25)),.035,.19)
  }
  const fore=tops.at(-1)
  if(fore){
    if(config.sweep&&!config.jib){
      const pin=vec(14.55,floor(.955)+.51,-config.tack*width(.955))
      rope(fore.stay,pin,.032,.18)
    }else{
      if(!fore.tiers&&!config.jib)rope(fore.stay.clone().add(vec(0,0,-.19)),bow,.042,.32)
      rope(fore.top,bow,.032,.13)
    }
  }
  if(config.sprit){
    part('Spritsail')
    const pin=heel.clone().lerp(bow,.83)
    const sail=(u,v)=>{
      const q=2*u-1
      return pin.clone().add(vec(.48*sin(v*PI)*sin(u*PI)-q*.42,
        -.132-v*min(3.19,pin.y-.44)+.54*v*v*sin(u*PI),q*(2.74+.26*v)))
    }
    const end=sign=>pin.clone().add(vec(-sign*.48,0,sign*3.14))
    rod('spar',end(-1),end(1),.108)
    grid('canvas',24,14,(u,v)=>[sail(u,v),u,1-v,.78+.18*sin(PI*v)])
    for(const i of [0,1]){
      const s=2*i-1
      rope(end(s),bow,.026,.032)
      const edge=tube('hemp',sample(10,v=>sail(i,v)),.036)
      shop.seam?.(edge,i,0,i,1)
      haul(rope(sail(i,1),vec(12.8,floor(.9),width(.9)*s),.027,.264),i,1,'sheet')
    }
    const foot=tube('hemp',sample(18,u=>sail(u,1)),.041)
    shop.seam?.(foot,0,1,1,1)
    sheets++
  }
  if(fore&&config.jib){
    part('Headsails')
    const flying=shop.flyingJibs&&(fore.tiers||fore.reach)
    for(let i=0;i<config.jib;i++){
      const pin=heel.clone().lerp(bow,flying?(i?.52:1):(i?.628:.98))
      const upper=fore.point(flying?(i?.71:1):(i?.653:.932))
      const head=upper.clone()
      const lead=fore.base.clone().lerp(pin,i?.12:config.jib===1?.17:.46)
      if(flying){
        // Set the head *on* the stay, forward of the billowing course.
        // Keep the inner staysail and outer jib on separate working paths.
        const gap=max(.01,pin.x-upper.x)
        const h=min(.43,max(.12,fore.reach/gap))
        head.lerp(pin,h)
        head.y-=4*h*(1-h)*(i?.12:.13)
        const end=fore.base.x+fore.reach+.26
        const split=!i&&config.jib===2?heel.clone().lerp(bow,.52).x-.108*gap:lead.x
        lead.x=min(pin.x-.15*gap,max(lead.x,end,split))
      }
      const tack=pin.clone().lerp(head,.025)
      const clew=vec(lead.x,max(lead.y+.87,pin.y-.71),.94+i*.43)
      if(i)rope(upper,pin,.039,.12)
      const cloth=(u,v)=>tack.clone().lerp(head,u).lerp(clew,v)
        .add(vec(0,sin(PI*v)*(1-u)*.69,wind*1.04*sin(PI*v)*sin(PI*u)))
      grid('canvas',24,18,(u,v)=>[cloth(u,.997*v),u*(1-.97*v),1-v,.86+.13*sin(PI*u)])
      for(const u of [0,1]){
        const edge=tube('hemp',sample(16,v=>cloth(u,v)),.042)
        shop.seam?.(edge,u,0,u,1)
      }
      haul(tube('hemp',sample(8,u=>cloth(u,0)),.047),0,0,'edge',1)
      haul(rope(clew,vec(X(fore.t),floor(fore.t)+.17,width(fore.t)*.89),.031,.08),.5,1,'sheet')
      sheets++
    }
  }
  return {masts:mastData.length,sails:sheets}
}

// Four-sided fore-and-aft sail. The inclined gaff carries the head. In the
// battened version each panel curves separately between the bamboo battens.
function foreAndAft({part,tube,grid,rope,rod,bead,seam,haul=()=>{}},{mast,point,top,wind,h,gapA,gapB,edge,main,crest,ship,safeFoot}) {
  const lug=mast.sail==='lug'
  const available=max(1.65,(gapA-edge-.48)/(lug?.9:1))
  const chord=min(mast.w*.32,(gapA-.56)*(lug?.95:.79),available)
  const forward=lug?min(.18*chord,gapB*.26):-.13
  const stiff=lug?7:1
  const low=safeFoot(.151,u=>point(.151,mix(forward,-chord*(lug?.82:1),u),.356+.103*u*chord))
  const surface=(u,v)=>{
    const head=lug?.77+.129*u+.019*sin(PI*u):.667+.249*u
    const foot=low+.029*u+.018*sin(PI*u)
    const height=mix(foot,head,v)
    const taper=lug?1-.194*v*v+.088*sin(PI*v):1-.21*v+.026*sin(PI*v)
    const dist=mix(forward,-chord*(lug?.82:1)*taper,u)
    const billow=wind*min(1.6,chord*.109)*sin(PI*u)*(.49+.51*sin(PI*v))
    return point(height,dist,.356+.103*u*chord+billow+(lug?.185*Math.abs(sin(PI*stiff*v)):.054*sin(PI*u*20)*sin(PI*v)))
  }
  part(lug?'Battened sails':'Gaff sails')
  grid(main&&crest?'rose':'canvas',36,stiff*6+24,(u,v)=>[surface(u,v),1-u,v,
    .745+.21*sin(PI*u)*sin(PI*v)+.045*sin(22*PI*u)+(lug?.058*Math.abs(sin(PI*stiff*v)):0)])
  for(let j=0;j<=stiff;j++){
    const v=j/stiff
    const edge=sample(24,t=>surface(t,v))
    const spar=j===0||j===stiff
    const rib=tube(spar?'spar':'walnut',edge,spar?.12:.05,8,spar?.089:.036)
    const u=lug?.16:0,tie=surface(u,v)
    const collar=rod('hemp',tie,point((tie.y-point(0).y)/h),.057,6)
    if(j){
      haul(rib,0,v,'edge',1)
      haul(collar,u,v,'collar',u,Math.tan(mast.rake*PI/180))
    }
    if(spar)for(const s of [0,1]){
      const cap=bead('brass',s?edge.at(-1):edge[0],.126)
      if(j)haul(cap,s,v)
    }
    if(lug&&j>0&&j<stiff)haul(rope(edge.at(-1),surface(.799,0),.019,.09),1,v,'sheet')
  }
  for(const u of [0,1]){
    const edge=tube('hemp',sample(32,v=>surface(u,v)),.047)
    seam?.(edge,u,0,u,1)
  }
  for(const u of [.18,.78])haul(rope(surface(u,1),top,.033,.12),u,1,'sheet')
  const boom=surface(1,0),st=max(.011,min(.955,(boom.x+16)/32))
  for(const s of [-1,1])rope(boom,vec(X(st),ship.floor(st)+.27,ship.width(st)*s*.82),.031,.21)
  return max(.25,forward+.26)
}

