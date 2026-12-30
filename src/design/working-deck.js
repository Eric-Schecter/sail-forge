import {abs,max,min,mix,vec} from '../mesh.js'

const X=t=>32*t-16
const sides=[-1,1]

// Split the usable waist at each mast partner. The outer lanes belong to
// gun carriages or freight, including the foot of the starboard derrick.
function openings({d,masts,aftLimit,foreLimit,width,bowRise},cargo){
  const end=foreLimit-(bowRise?.012:.04),bays=[]
  let start=aftLimit+.012
  for(const mast of [...masts,1]){
    const stop=min(end,mast-.029)
    const span=min((stop-start)*32,cargo?4.82:3.94)
    if(span>=1.86){
      let best
      // Prefer the centre of the bay, but move inboard of a fine entrance.
      for(const f of [.5,.16,.84]){
        const a=mix(start,stop-span/32,f),b=a+span/32
        const w=min(width(a),width((a+b)/2),width(b))
        const crate=min(1.38,max(.55,(w-1.49)*.79))
        // A hybrid may carry sweeps alongside guns or freight. Respect
        // the additional inboard clearance reserved by its outboard load.
        const trade=d.outfit==='trade'
        const lane=d.oars?(trade?2.98:2.08):trade?max(1.57,.38+1.2*crate):1.87
        const half=min(cargo?1.54:1.23,w*.43,w-lane)
        if(half<.58)continue
        const score=span*half-.62*abs(f-.5)
        if(!best||score>best.score)best={a,b,half,score}
      }
      if(best)bays.push(best)
    }
    if(stop===end)break
    start=max(start,mast+.029)
  }
  return bays.sort((a,b)=>b.score-a.score).slice(0,cargo?min(3,max(2,d.cargo)):1)
}

function hatch(shop,{deck,keepClear,oriental},{a,b,half},cargo){
  const {box,bead}=shop
  const at=(t,y,z)=>vec(X(t),deck(t)+y,z)
  // Each longitudinal timber follows the same piecewise linear sheer as
  // the 65-station planking. The cross beams sit level from port to starboard.
  function strip(m,lo,hi,y,z,h,w){
    let t=lo
    while(t<hi){
      const next=min(hi,(Math.floor(t*64)+1)/64)
      const dx=32*(next-t),dy=deck(next)-deck(t)
      box(m,at((t+next)/2,y,z),Math.hypot(dx,dy)+.006,h,w,0,Math.atan2(dy,dx))
      t=next
    }
  }
  const run=32*(b-a),inner=half-.133,lo=a+.13/32,hi=b-.13/32
  keepClear.push([100*a-1.5,100*b+1.5])
  shop.note?.(cargo?'货舱围板与分块舱盖':'通风舱口与木格栅')
  strip('tar',lo,hi,.073,0,.16,2*inner)
  for(const s of sides){
    strip('walnut',a,b,.16,s*(half-.068),.343,.136)
    strip(oriental?'red':'oak',a,b,.335,s*(half-.068),.045,.141)
    const t=s<0?a+.065/32:b-.065/32
    box('walnut',at(t,.161,0),.13,.342,2*inner)
    for(const q of sides)bead('brass',at(t,.36,q*(half-.068)),.043)
  }
  if(cargo){
    const count=Math.ceil((run-.26)/.36),pitch=(run-.26)/count
    for(let j=0;j<count;j++){
      const t=mix(lo,hi,(j+.5)/count)
      box(j%3?'oak':'spar',at(t,.225,0),pitch-.019,.154,2*inner)
    }
    for(const s of sides){
      const z=s*inner*.68
      strip('cannon',lo,hi,.321,z,.06,.088)
      for(const u of [.07,.5,.93])bead('brass',at(mix(lo,hi,u),.356,z),.036)
      const grip=mix(lo,hi,s<0?.24:.76)
      for(const q of sides)box('cannon',at(grip,.354,q*.128),.053,.094,.052)
      box('brass',at(grip,.404,0),.053,.054,.307)
    }
  }else{
    const nx=Math.ceil((run-.26)/.24),nz=Math.ceil(2*inner/.24)
    for(let i=1;i<nx;i++)box('oak',at(mix(lo,hi,i/nx),.25,0),.071,.112,2*inner)
    for(let i=1;i<nz;i++)strip('spar',lo,hi,.255,mix(-inner,inner,i/nz),.086,.073)
  }
}

function casks(shop,{d,deck,width,aft,aftLimit,foreLimit},bays){
  const {rod,bead}=shop
  // Stop aft of the first possible crate in outfit's loading bay.
  const last=min(foreLimit-.02,max(.29,aft+.03)+(d.cargo-1)*.042)
  for(let j=0;j<min(d.cargo,2);j++){
    const t=last-j*.03
    if(t<aftLimit+.017)break
    const w=min(width(t-.014),width(t+.014))
    const edge=max(.55,...bays.filter(h=>t>=h.a-.014&&t<=h.b+.014).map(h=>h.half))
    if(w<edge+1.35)continue
    shop.note?.('箍桶与桶盖')
    for(const s of sides){
      const p=h=>vec(X(t),deck(t)+h,s*(w-.72))
      rod('spar',p(-.012),p(.39),.292,12,.354)
      rod('spar',p(.39),p(.78),.354,12,.292)
      for(const y of [.088,.39,.692])rod('tar',p(y-.028),p(y+.028),y===.39?.363:.328,12)
      rod('oak',p(.78),p(.802),.259,12)
      bead('walnut',p(.801).add(vec(.11,0,0)),.048,.023,.048)
    }
  }
}

export function holds(shop,l){
  const {d,rowing,armed}=l
  if(rowing)return
  const cargo=d.outfit==='trade'||(!armed&&d.cargo>0)
  if(!cargo&&!armed)return
  const bays=openings(l,cargo)
  if(!bays.length)return
  shop.part('Working deck')
  for(const bay of bays)hatch(shop,l,bay,cargo)
  if(cargo&&d.cargo&&!d.oars)casks(shop,l,bays)
}
