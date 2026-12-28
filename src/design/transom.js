import {vec,PI,sin,cos,mix,min,max,sample} from '../mesh.js'

// Model output gives the height of the centre, the shoulders, and a projection
// distance. Draw the moulding through these points on the actual transom.
export function crownLine(d,w,levels){
  const height=(d.crest??48)*.01,shoulder=(d.wings??0)*.01
  const scale=min(1,.34+w*.34)*(levels===2?1:.86)
  const centre=(.42+1.58*height)*scale
  const corners=(.06+1.58*shoulder)*scale
  const line=u=>{
    const q=Math.abs(2*u-1)
    const finial=sin(PI*Math.min(1,q/.99)**1.93)**(2+shoulder*3.5)
    return .12+centre*cos(PI*.5*q)**(1.2+4*height)+corners*finial
  }
  return {line,top:Math.max(...sample(64,line)),centre,shoulder}
}

// Projecting, bracket-supported balcony, with slatted rail returns. The
// pillars land on the cantilever at the foot of the highest window row.
export function promenade(shop,rear,w,base,step,swell,divisions,tiers){
  const {rod,box,tube,bead}=shop
  const lip=.46+swell*1.17
  const spread=w+.11+swell*.28
  const half=.5*(lip+.19)
  const top=base+min(.79,.35+step*.184)
  box('walnut',rear(0,base,half-.09),2*half,.172,spread*2+.16)
  box('oak',rear(0,base+.085,half-.09),2*half,.072,spread*2+.14)
  const rail=(span,fn,sharedEnd=false)=>{
    for(const [offset,m,r] of [[base+.07,'gold',.05],[base+.25,'spar',.034],[top-.05,'gold',.042],[top,'walnut',.045]]){
      rod(m,fn(0,offset),fn(1,offset),r,7)
    }
    // The full-width face already owns both corner posts.
    for(let j=0;j<=(sharedEnd?span-1:span);j++){
      const t=j/span,post=j%3===0
      rod(post?'walnut':'brass',fn(t,base+.11),fn(t,top),post?.051:.031,6)
      if(post)bead('gold',fn(t,top+.061),.068,.091,.068)
    }
  }
  rail(divisions*3,(t,y)=>rear(mix(-spread,spread,t),y,lip))
  for(const s of [-1,1]){
    rail(max(1,Math.round((lip-.16)/.25)),(t,y)=>rear(s*spread,y,mix(.16,lip,t)),true)
    rod('walnut',rear(s*w,base,.055),rear(s*spread,top,.16),.064)
    for(const f of [.53,.91]){
      const bracket=t=>{
        const d=t**1.47
        return rear(s*f*mix(.97*w,spread,t),base-.06-(1-t)**1.6*min(.81,step*.55),
          mix(tiers===2?.19:-.36,lip-.08,d))
      }
      tube('walnut',sample(16,bracket),.119,7,.078)
      tube('brass',sample(16,t=>bracket(t).add(vec(-.06,-.076,0))),.036,6)
    }
  }
}

// Project the windows and rails onto the curved side of the castle. A long
// quarterdeck receives more bays, including the forward section on plain ships.
export function quarterLights(shop,light,side,layout,geometry){
  const {rod,tube,bead}=shop
  const {aft,raised,deck,width,base,step}=geometry
  const reach=layout.decor ? .502 : .956
  const end=aft*reach,start=.006
  const n=max(1,Math.round(32*(end-start)/1.19))
  const pitch=(end-start)/n
  const at=(t,h,d)=>vec(32*t-16,deck(t)+raised+base+step*h,side*(width(t)+d))
  for(let j=0;j<n;j++){
    const t=start+pitch*(j+.5)
    const half=min(.384,pitch*11.43)
    light((x,h)=>at(t+x/32,.237+h/step,.08),half,.589*step)
  }
  for(let j=0;j<=n;j++){
    const t=start+j*pitch
    rod('walnut',at(t,.14,.081),at(t,.91,.081),.059,7,.045)
    if(layout.decor)bead('gold',at(t,.85,.107),.081,.073,.057)
  }
  for(const h of [.146,.902]){
    tube('brass',sample(20,u=>at(mix(start,end,u),h,.112)),.049)
  }
}
