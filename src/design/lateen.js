import {vec,sample,mix,min,max,sin,PI} from '../mesh.js'
import {sailcloth} from './tattered-sails.js'

// The long antenna is made from two overlapping timbers, lashed at
// their actual crossing with the raked mast. Both parts bear on the sling.
export function antenna(shop,yard,at,f,top,radius,side){
  const {rod,rope,bead}=shop
  // Bring the upper spar back onto the cloth edge just before the lower
  // timber ends. The doubled section remains offset under the bindings.
  const upper=t=>{
    const x=min(1,max(0,(.755-t)/.092))
    return yard(t).add(vec(0,.57*radius*x,side*radius*1.18*x))
  }
  rod('spar',yard(-.05),yard(.755),radius,10,.733*radius)
  shop.tube('walnut',[upper(.286),upper(.663),upper(.755),upper(1.058)],radius*.836,10,.441*radius)
  for(const u of [.035,.135,.301,.37,.448,.538,.623,.709,.837,.989]){
    const wide=u>=.29&&u<.75
    const center=t=>wide?yard(t).lerp(upper(t),.46):u>.75?upper(t):yard(t)
    rod(u>.98?'brass':'hemp',center(u-.005),center(u+.005),
      radius*(wide?1.59:u>.75?.69:1.134),8)
  }
  const tie=yard(f)
  for(const offset of [-.15,.15])rod('tar',at(tie.y+offset),upper(f+offset*.036),.098,7)
  const block=tie.clone().add(vec(0,.318,side*.143))
  rod('hemp',tie,block,.084,6)
  bead('walnut',block,.146,.237,.142)
  const head=at(top.y-.184,0,side*.14)
  bead('walnut',head,.136,.192,.117)
  for(const dx of [-.085,.085]){
    const delta=vec(dx,0,0)
    rope(block.clone().add(delta),head.clone().add(delta),.036,0,'hemp')
  }
  rope(upper(.916),top,.029,.043)
}

// A forward tack, a high after peak and a short leech over the quarter.
// Brace the yards diagonally in plan as well as in elevation. Their
// leeches can then overlap in a broadside view without sharing a plane.
export function setLateen(shop,ship,opts,i,{point,at,h,top,gapA,gapB,safeFoot}){
  const {rod,haul,rope,tube,seam}=shop
  const {masts,sweep,tack=-1,puff}=opts.rig
  const m=masts[i],after=masts[i-1],ahead=masts[i+1]
  const revised=opts.rigVersion===2
  const f=revised?.492+.00089*sweep:.52+.00088*sweep
  const span=min(.32*m.w,gapA*(after?.sail==='lateen'?2.07:1.01),gapB*(ahead?.sail==='lateen'?1.54:1.04))
  const lowX=f*span,highX=-(1-f)*span,clewX=highX+(revised?-.057:.042)*span
  const brace=dx=>tack*(.56-dx*(.144+.00072*sweep))
  const clewZ=brace(clewX)+tack*.68
  const head=point(revised?1.066:.982,highX,brace(highX))
  const minLow=.089
  const foot=safeFoot(minLow,t=>point(minLow,mix(lowX,clewX,t),mix(brace(lowX),clewZ,t)))
  const a=point(foot+.055,lowX,brace(lowX))
  const c=point(foot,clewX,clewZ)
  // A straight, tapered antenna, with a separate central reinforcement.
  const yard=u=>a.clone().lerp(head,u)
  const tie=yard(f)
  const radius=min(.158,.072+.0037*span)
  if(revised)antenna(shop,yard,at,f,top,radius,tack)
  else{
    rod('spar',yard(-.037),yard(1.041),radius,10,.62*radius)
    rod('walnut',yard(.34),yard(.789),.96*radius,10,.65*radius)
    for(let k=0;k<=10;k++){
      const t=k/10
      rod(k%5?'hemp':'brass',yard(t-.004),yard(t+.004),radius*(1.18-.39*t),7)
    }
    for(const off of [-.1,.1])rod('hemp',at(tie.y+off),tie,.083,7)
    rope(tie,point(.943),.039,.055,'hemp')
    rope(yard(.958),top,.022,.067)
  }
  // The diagonal yard is the fixed edge. Spread the draft towards the
  // leech so the full sail reads in profile as well as across the deck.
  const depth=(revised?min(2.55,span*.136,h*.119):min(1.7,span*.093))*puff*.01
  function cloth(u,v){
    const q=v*.998
    const p=yard(u).lerp(c,q)
    const drop=sin(PI*q),cross=sin(PI*u)
    const fullness=revised?drop*(.36+.17*u+.90*cross)*(1.28-.62*q):drop*(.29+.79*cross)
    p.z+=tack*(depth*fullness+.037*sin(PI*u*24)*drop)
    p.y+=(revised?min(2.13,h*.093):min(1.49,h*.064))*drop*(1-u)**2
    p.x+=(revised?min(1.45,h*.058):min(.83,h*.031))*drop*u*u
    return p
  }
  const main=masts.reduce((a,b)=>a.h>=b.h?a:b)
  // A square mainsail owns a different device layout. Don't stamp its
  // rectangular UVs onto a smaller triangular mizzen in a mixed rig.
  const emblem=main.sail==='lateen'?opts.paint.emblem:0
  // UVs are barycentric in the actual cut, not over the square parameter
  // grid. A shield stays upright on both sizes of triangle as it fills.
  const torn=sailcloth(shop,opts,8*i+5,emblem?'rose':'canvas',48,30,(u,v)=>{
    const shadow=.79+.15*sin(PI*u)*sin(PI*v)+.035*sin(PI*u*24)*sin(PI*v)
    return shop.biasCut||!emblem||emblem===8?[cloth(u,v),u*(1-v)+v,(.055+.945*u)*(1-v),shadow]:
      [cloth(u,v),u*(1-v)+v*.5,1-v,shadow]
  },'lateen')
  for(const u of torn?[1]:[0,1]){
    const cord=tube('hemp',sample(40,t=>cloth(u,t)),.046)
    seam?.(cord,u,0,u,1)
  }
  for(const [p,clew] of [[a,false],[cloth(.5,1),true]]){
    if(revised&&clew)haul?.(shop.bead('walnut',p,.126,.188,.125),.5,1)
    const t=min(.972,max(.014,(p.x+16)/32))
    const ring=vec(32*t-16,ship.floor(t)+.42,Math.sign(p.z)*ship.width(t)*.96)
    const line=rope(p,ring,.034,.09)
    if(clew)haul?.(line,.5,1,'sheet')
  }
  return max(.24,lowX+.37)
}
