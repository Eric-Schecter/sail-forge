import {vec,sample,mix,min,max,sin,PI} from '../mesh.js'

// A forward tack, a high after peak and a short leech over the quarter.
// Brace the yards diagonally in plan as well as in elevation. Their
// leeches can then overlap in a broadside view without sharing a plane.
export function setLateen(shop,ship,opts,i,{point,at,h,top,gapA,gapB,safeFoot}){
  const {rod,grid,haul,rope,tube,seam}=shop
  const {masts,sweep,tack=-1,puff}=opts.rig
  const m=masts[i],after=masts[i-1],ahead=masts[i+1]
  const f=.52+.00088*sweep
  const span=min(.32*m.w,gapA*(after?.sail==='lateen'?2.07:1.01),gapB*(ahead?.sail==='lateen'?1.54:1.04))
  const lowX=f*span,highX=-(1-f)*span,clewX=highX+.042*span
  const brace=dx=>tack*(.56-dx*(.144+.00072*sweep))
  const clewZ=brace(clewX)+tack*.68
  const head=point(.982,highX,brace(highX))
  const minLow=.089
  const foot=safeFoot(minLow,t=>point(minLow,mix(lowX,clewX,t),mix(brace(lowX),clewZ,t)))
  const a=point(foot+.055,lowX,brace(lowX))
  const c=point(foot,clewX,clewZ)
  // A straight, tapered antenna, with a separate central reinforcement.
  const yard=u=>a.clone().lerp(head,u)
  const tie=yard(f)
  const radius=min(.158,.072+.0037*span)
  rod('spar',yard(-.037),yard(1.041),radius,10,.62*radius)
  rod('walnut',yard(.34),yard(.789),.96*radius,10,.65*radius)
  for(let k=0;k<=10;k++){
    const t=k/10
    rod(k%5?'hemp':'brass',yard(t-.004),yard(t+.004),radius*(1.18-.39*t),7)
  }
  for(const off of [-.1,.1])rod('hemp',at(tie.y+off),tie,.083,7)
  rope(tie,point(.943),.039,.055,'hemp')
  rope(yard(.958),top,.022,.067)
  const depth=min(1.7,span*.093)*puff*.01
  function cloth(u,v){
    const q=v*.998
    const p=yard(u).lerp(c,q)
    const drop=sin(PI*q),cross=sin(PI*u)
    const fullness=drop*(.29+.79*cross)
    p.z+=tack*(depth*fullness+.037*sin(PI*u*24)*drop)
    p.y+=min(1.49,h*.064)*drop*(1-u)**2
    p.x+=min(.83,h*.031)*drop*u*u
    return p
  }
  const main=masts.reduce((a,b)=>a.h>=b.h?a:b)
  // A square mainsail owns a different device layout. Don't stamp its
  // rectangular UVs onto a smaller triangular mizzen in a mixed rig.
  const emblem=main.sail==='lateen'?opts.paint.emblem:0
  // UVs are barycentric in the actual cut, not over the square parameter
  // grid. A shield stays upright on both sizes of triangle as it fills.
  grid(emblem?'rose':'canvas',48,30,(u,v)=>{
    const shadow=.79+.15*sin(PI*u)*sin(PI*v)+.035*sin(PI*u*24)*sin(PI*v)
    return shop.biasCut||!emblem||emblem===8?[cloth(u,v),u*(1-v)+v,(.055+.945*u)*(1-v),shadow]:
      [cloth(u,v),u*(1-v)+v*.5,1-v,shadow]
  })
  for(const u of [0,1]){
    const cord=tube('hemp',sample(40,t=>cloth(u,t)),.046)
    seam?.(cord,u,0,u,1)
  }
  for(const [p,clew] of [[a,false],[cloth(.5,1),true]]){
    const t=min(.972,max(.014,(p.x+16)/32))
    const ring=vec(32*t-16,ship.floor(t)+.42,Math.sign(p.z)*ship.width(t)*.96)
    const line=rope(p,ring,.034,.09)
    if(clew)haul?.(line,.5,1,'sheet')
  }
  return max(.24,lowX+.37)
}
