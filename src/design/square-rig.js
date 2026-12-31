import {vec,sample,mix,PI,cos,sin,min,max,abs} from '../mesh.js'
import {sailcloth} from './tattered-sails.js'

// Lay out the yards once. The platform and the sails must see the same
// heights, including corrected headroom over a raised poop or forecastle.
export function squarePlan(ship,plan,f){
  const {mast,tiers,main,h,angle,at,base,safeFoot,gapA,gapB}=f
  const longship=tiers===1&&plan.deck.oars>0
  const levels=mast.hoist?.map(v=>v*.01)??[
    null,longship?[.184,.882]:[.16,.838],
    [.145,main?.575:.559,.895],[.138,main?.463:.474,.749,.936],[.131,.409,.659,.832,.945]
  ][tiers]
  const clear=min(gapA,gapB)
  const width=mast.w*.32
  const sizes=[null,[1],[1,plan.deck.bulwark?.825:.692],[1,.752,.471],[1,.785,.56,.365]][tiers]
    .map(n=>width*n)
  // Brace each yard about the mast. Keep the front of the mast top and
  // the lee shrouds behind even the widest part of the course.
  const lead=min(1.28,.237+f.r+abs(sin(angle))*min(2.18,ship.width(f.t)*.49))
  const yard=(y,d,dx=0)=>at(y,lead-sin(angle)*d+dx*cos(angle),cos(angle)*d+dx*sin(angle))
  const initial=levels[0]
  const rise=safeFoot(initial,u=>yard(base+initial*h,(2*u-1)*width*.565))
  for(let j=0;j<=tiers;j++)levels[j]=rise+(levels[j]-initial)*(1-rise)/(1-initial)
  return {levels,sizes,clear,longship,lead,yard}
}

export function squareSails(shop,ship,opts,f,station,lash){
  const {rod,tube,rope,bead,haul=()=>{}}=shop
  const {tiers,main,mast,base,h,t,i,levels,sizes,clear,point,at,angle,wind,longship,yard}=f
  if(mast.bundle&&mast.bundle/100>levels.at(-1)+.066){
    const rest=mast.bundle/100
    const arm=sizes.at(-1)*.376,radius=min(.135,max(.081,arm*.031))
    const end=u=>yard(base+h*rest,u*arm)
    shop.part('Yards')
    rod('spar',end(-1),end(1),radius,10)
    rod('hemp',point(rest),end(0),radius,7)
    for(const s of [-1,1])rope(end(s),point(.965),.024,.066)
    lash(end,radius)
  }
  station.envelope=[]
  station.stayLevel=tiers>1?levels[tiers-1]+.009:.73
  let previous
  for(let j=0;j<tiers;j++){
    const span=sizes[j],y=base+h*levels[j+1]
    const depth=max(.42,h*(levels[j+1]-levels[j])-(j?.476:.34))
    const tip=span*(longship?.532:.538),spar=min(.197,max(.073,span*.0122))
    const end=q=>yard(y,q*tip)
    const crescent=opts.paint.emblem===9&&opts.rig.masts[f.tallest].sail!=='lateen'
    const emblem=j===0&&opts.paint.emblem&&(main||crescent)
    shop.part('Yards')
    shop.note?.('第 '+(i+1)+' 桅 · 横桁、桁箍与吊索')
    for(const sign of [-1,1]){
      const arm=u=>end(sign*u)
      rod('spar',arm(0),arm(1),spar,10,spar*.49)
      for(const u of [.1,.38,.72,.938,1]){
        const n=u===1?'brass':u===.938?'tar':'hemp'
        rod(n,arm(u-.018),arm(u),spar*(1.133-.51*u),8)
      }
      // Quarter iron at the sling and a purchase through the yardarm block.
      const lift=at(y+min(h*.16,base+h-y-.08),0,sign*f.r*.33)
      const block=arm(.927).add(vec(0,.104,0))
      rod('tar',arm(.927),block,.048,6)
      bead('walnut',block,.11,.143,.098)
      rope(block,lift,.031,.064,'cord')
      rod('hemp',at(y,0,sign*f.r*.79),arm(.077),spar*.47,7)
      if(!longship&&span>5){
        // Footropes sag between their stirrups, behind the sheet.
        const stirrup=u=>arm(u).add(vec(-.218,.023,u*sign*.031))
        const stop=u=>stirrup(u).add(vec(0,-.455,0))
        for(const u of [.34,.677])rod('tar',arm(u),stop(u),.029,5)
        for(const [a,b] of [[arm(.086),stop(.34)],[stop(.34),stop(.677)],[stop(.677),arm(.925)]])
          rope(a,b,.026,.111,'tar')
      }
    }
    rod('walnut',at(y),end(0),spar*.989,8)
    const lace=max(6,Math.round(span*.72))
    for(let k=0;k<=lace;k++){
      const u=(k/lace-.5)*.938*span/tip
      const rad=spar*(1.09-.47*abs(u))
      rod('hemp',end(u-.009),end(u+.009),rad,7)
    }

    // The cloth hangs from the yard with a hollow leech, eased seams
    // and a raised foot. The head stays attached at every wind setting.
    const bottom=longship?.929:j===0?1.037:min(1.397,sizes[j-1]/span*.914)
    // Leave room for the stays and the next mast even on a crowded rig.
    const fullness=min(clear*.153,wind*min(.315*depth,.184*span))
    const unit=32/opts.length
    const excursion=1.24*min(1.78*unit,.139*min(span,depth+.18))/max(.65,cos(angle))
    station.reach=max(station.reach,f.lead+fullness/max(.68,cos(angle))+excursion+.28)
    const gore=longship?8:span>10?12:8
    const arch=longship?.106:j?.129:.189
    const surface=(u,v)=>{
      const q=2*u-1,weight=sin(PI*u),drop=sin(PI*v)
      const half=span*.5*(mix(.938,bottom,v)-.071*drop)
      const pleat=.059*(sin(PI*u*gore)**2-.5)*drop**.62
      const fill=drop**.85*(.33+.67*weight**.74)*(1.16-.32*v)
      const foot=arch*depth*v**3*weight**.86
      const draw=spar*(.94-.4*abs(q))
      const pocket=min(.42,.066*depth)*v*weight
      return yard(y-draw-depth*v+foot,q*half,fullness*fill+pocket+pleat)
    }
    // Where the set cloth actually crosses the centre plane. This is
    // where a forestay would foul the sail if led straight to the bow.
    for(let k=0;k<=24;k++){
      const v=k/24
      const u=.5-surface(.5,v).z/(span*mix(.938,bottom,v)*cos(angle))
      const p=surface(u,v)
      station.envelope.push({x:p.x+Math.tan(angle)*p.z,y:p.y})
    }
    shop.part('Square sails')
    shop.note?.('第 '+(i+1)+' 桅 · 第 '+(j+1)+' 层横帆')
    const torn=sailcloth(shop,opts,8*i+j,emblem?'rose':'canvas',48,24,(u,v)=>[
      surface(u,v),u,1-v,.776+.182*sin(PI*u)*sin(PI*v)+.053*sin(PI*u*gore)**2-.088*v**4
    ],true)
    function hem(u0,v0,u1,v1,r,n,m='hemp'){
      const seam=tube(m,sample(n,q=>surface(mix(u0,u1,q),mix(v0,v1,q))),r,5)
      shop.seam?.(seam,u0,v0,u1,v1)
    }
    if(!torn)hem(0,1,1,1,.046,32)
    for(const u of [0,1]){
      hem(u,0,u,1,.042,24)
      const sign=u*2-1,clew=surface(u,1)
      haul(bead('walnut',clew,.122,.172,.113),u,1)
      if(!j){
        for(const s of [-1,1]){
          let st=min(.977,max(.022,t+s*min(.137,(s<0?f.gapA:f.gapB)*.34/32)))
          if(longship){
            const slots=ship.pins.filter(p=>p.pin.z>0).map(p=>(p.pin.x+16)/32)
            if(slots.length>1){
              const pitch=slots[1]-slots[0]
              const free=slots.map(p=>p+s*pitch*.5).filter(p=>abs(p-st)<.038&&abs(p-t)>.113)
              if(free.length)st=free.reduce((a,b)=>abs(a-st)<abs(b-st)?a:b)
            }
          }
          const pin=vec(32*st-16,ship.fairlead?.(st)??ship.floor(st)+(longship?.858:.26),sign*ship.width(st))
          if(longship){
            const post=pin.clone().add(vec(0,-.204,0))
            rod('walnut',post,pin,.071,7)
            tube('brass',sample(12,u=>pin.clone().add(vec(.116*cos(2*PI*u),.116*sin(2*PI*u),0))),.032,6)
          }
          haul(rope(clew,pin,.035,.17),u,1,'sheet')
        }
      }else haul(rope(clew,previous(sign*.962),.034,.04),u,1,'sheet')
    }
    if(!j&&(!torn||opts.finish.tatter<=34)){
      const v=longship?.75:17/24
      hem(0,v,1,v,.026,48,'hemp')
      for(let k=1;k<gore;k++){
        const u=k/gore,p=surface(u,v)
        const reef=rope(p,p.clone().add(vec(.107,-.326,.031)),.021,0,'hemp')
        shop.seam?.(reef,u,v,u,v)
      }
    }
    previous=end
  }
}

// Invert the sagging stay one segment at a time. Only project the head
// forward by the amount required for this particular set of yards.
export function stayLead(shop,fore,inner,pin){
  const origin=inner?fore.point(fore.stayLevel??.71):fore.top
  const sag=inner?.12:.13
  if(!fore.envelope)return origin
  let offset=0
  const y=u=>mix(origin.y,pin.y,u)-4*sag*u*(1-u)
  for(const p of fore.envelope){
    if(p.y>=origin.y||p.y<=pin.y)continue
    let k=1
    while(k<6&&y(k/6)>p.y)k++
    const hi=y((k-1)/6),lo=y(k/6)
    const u=(k-1+(hi-p.y)/(hi-lo))/6
    if(u<.96)offset=max(offset,(p.x+.175-mix(origin.x,pin.x,u))/(1-u))
  }
  if(offset<.028)return origin
  const end=origin.clone().add(vec(offset,0,0))
  shop.rod('walnut',origin,end,.092,8,.07)
  shop.bead('brass',end,.104)
  return end
}
