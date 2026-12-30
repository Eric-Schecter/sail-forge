import {mix,vec} from '../mesh.js'

const clamp=x=>Math.max(0,Math.min(1,x))
function step(lo,hi,v){
  const f=clamp((v-lo)/(hi-lo))
  return f*f*(3-2*f)
}

// All lengths used for fitting timbers are in the shipwright's 32-unit
// workshop. The section solver works in units of beam, before scaling.
export function endForm({hull:h,deck,length,beam}){
  const B=32*beam/length
  const gallery=deck.gallery>0 && deck.raised*B*.01>.49
  const point=step(24,88,-h.stern)*(gallery?0:1)
  const square=step(-7,66,h.stern)
  const round=(1-square)*(1-point)
  const lift=step(-10,90,h.bow)*step(0,92,h.rocker)
  const sweep=step(-15,78,h.rake)
  const flat=step(32,85,-h.rocker)*step(25,86,h.round)
  const pram=flat*(1-step(12,88,-h.entry))
  const bluff=step(-34,74,h.entry)
  const fine=step(5,92,-h.entry)
  const paired=point*lift
  // A wide counter can carry a gallery. A narrow sternpost supports
  // axial steering only down to the width of the fittings.
  const aftRun=.72+.7*square+.97*round+point*(1.62+2.92*lift)+.4*sweep
  const foreRun=mix(1.07+3.98*sweep+.79*lift,1.24,pram)
  return {B,point,round,square,pram,bluff,fine,paired,sweep,gallery,aftRun,foreRun}
}

// Monotone cubic in x=u^exponent. Square-root spacing gives full round
// shoulders, exponents above one cut a hollow entry. Match the tangent of
// the learned run at the inner join to avoid a step at the last station.
function run(u,exponent,slope){
  const x=u**exponent
  const m=Math.min(2.5,Math.max(0,slope/exponent))
  return x+x*(1-x)*((1-m)*x+(1-x)*Math.max(0,1-m)*.38)
}

export function fairEnds(rows,plan){
  const e=endForm(plan)
  const {point,round,square,pram,bluff,fine,paired}=e
  const peak=rows.reduce((a,s,i)=>s.belly>rows[a].belly?i:a,0)
  for(const fore of [false,true]){
    const at=i=>rows[fore?64-i:i]
    const n=Math.min(fore?17:16,Math.max(3,(fore?64-peak:peak)-1))
    const tip=at(0),join=at(n)
    const original=tip.belly,limit=join.belly
    const post=.105/e.B
    // Reserve just the timber at a double end, independently of L/B.
    // Maintain real estate for windows where a gallery is fitted.
    const counter=Math.max(e.gallery?.34:.09, original*(.54+.53*square))
    const request=fore?mix(post,.54+.13*bluff,pram):mix(counter,post,point)
    const end=Math.min(request,limit*.92)
    const slope=n*(at(n+1).belly-limit)/(limit-end)
    const power=fore?mix(1.04+.4*fine-.49*bluff,.69,pram):.56*round+1.06*point+.88*square
    const contact=fore?Math.max(bluff,fine,pram):1
    for(let i=0;i<n;i++){
      const s=at(i),u=i/n
      const tumble=s.width/s.belly
      const fit=mix(end,limit,run(u,power,slope))
      const weight=fore?.52+.48*contact:1-.38*square
      const target=mix(s.belly,fit,weight)
      const breadth=mix(target,fit,(1-u)**3)
      // The incoming rail remains attached even on a round-bottomed hull.
      s.belly=breadth
      s.width=breadth*mix(tumble,1,(1-u)**2*(fore?1-pram:point))
      const turn=(1-u)**2
      const lift=fore?.056*paired+.031*fine:.10*paired+.022*point
      s.rise+=turn*lift
      s.fullness=mix(s.fullness,fore?.29+.29*bluff+.63*pram:.31+.32*square,
        turn*(fore?.54:.65))
      s.fullness=Math.min(.98,s.fullness)
    }
  }
}

// The same map defines a stem, the two hull sides and the corners of the
// closing surface. Bound longitudinal compression, even on a raked forefoot.
// Evaluate the vertical envelope at the resulting x. This keeps the planks
// ordered at a fixed x as the posts sweep back across several stations.
export function skinMap(e,section){
  const {aftRun,foreRun,point,round,pram,bluff,sweep,paired}=e
  const aftPow=Math.min(10,22/aftRun),forePow=Math.min(10,22/foreRun)
  return (t,v,side,offset,z)=>{
    const low=1-v
    const aft=aftRun*low**(1.22+.84*point+.81*paired+.49*round)
    // A hollow entry combines a finer waterline and a projecting stemhead.
    const fore=foreRun*(low**(1.08+bluff+.9*paired+.45*pram)
      -.72*sweep*(1-paired)*low*v*(.6-v))
    const x=t+((1-t)**aftPow*aft-t**forePow*fore)/32
    const [,height,depth]=section(x)
    // Approach the keel tangentially at the foot of each post. This blend
    // depends on physical x, so rows cannot cross when the rake changes.
    const foot=Math.min(x*32-aftRun,(1-x)*32-foreRun)
    const roundFoot=1-step(0,4.8,foot)
    const level=v*mix(1,step(-.025,.46,v),roundFoot)
    return vec(x*32-16,mix(-depth,height,level),side*(z+offset))
  }
}

// A convex tuck below the overhanging counter. Both the keel and deck have
// zero offset so the cap closes against the exact boundary of the planking.
export function crownOffset(e,t,v,z){
  if(v===0||v===1)return 0
  const curve=t?.38*e.pram:-.08*e.square-.72*e.round
  return curve*z*Math.sin(Math.PI*v)**1.62
}
