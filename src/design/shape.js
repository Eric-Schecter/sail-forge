// The CVAE supplies a continuous family of sections. Edit a second, independent
// curve for sheer, entry, breadth and underwater fullness, in normalized units.
import {inferHull} from '../loft/index.js'
import {clip} from './schema.js'
import {mix} from '../mesh.js'
import {fairEnds} from './ends.js'
const ease=t=>t*t*(3-2*t)
export function stationMap(sections,plan) {
  const h=plan.hull
  const peak=h.peak/100
  const anchor=sections.reduce((p,x,i)=>sections[p].belly>x.belly?p:i,0)/64
  return t=>{
    // Monotone fractional linear reparameterisation avoids a kink at the beam.
    const k=anchor*(1-peak)/(peak*(1-anchor))
    return k*t/(1+(k-1)*t)
  }
}
export function reshape(sections,plan) {
  const h=plan.hull,peak=h.peak/100
  const idx=stationMap(sections,plan)
  const result=sections.map((_,i)=>{
    const t=i/64,s=idx(t)*64,j=clip(Math.floor(s),0,63)
    const get=k=>mix(sections[j][k],sections[j+1][k],s-j)
    const aft=1-clip(t/peak,0,1),fore=clip((t-peak)/(1-peak),0,1)
    const old=get('belly')
    const delta=(h.stern*.0038*aft**2+h.waist*.00115*Math.sin(Math.PI*aft)+h.entry*.0021*Math.sin(Math.PI*fore**1.56))
    const belly=clip(old+delta,.01,1)
    const tumble=clip(get('width')/old-h.tuck*.0021*(1-fore**3),.58,1)
    const endA=ease(clip(1-2*t,0,1)),endB=ease(clip(2*t-1,0,1))
    const rise=clip(get('rise')+h.mid*.00134+h.tail*.0022*endA+h.bow*.00185*endB,.14,.88)
    const keel=clip(get('keel')*(1+h.draft*.0042),.075,.73)
    return {belly,width:belly*tumble,fullness:clip(get('fullness')+h.round*.0032,.26,.98),rise,keel}
  })
  // Control longitudinal rocker independently of transverse section roundness.
  // Preserve midship draft, fair the return at the ends and never invert depth.
  const maxKeel=Math.max(...result.map(s=>s.keel))
  const rocker=(h.rocker??0)/100
  for(const [i,s] of result.entries()){
    const t=i/64
    const target=rocker<0?1-.068*(1-t)**18-.35*t**14:.18+.82*Math.sin(Math.PI*t)**1.55
    s.keel=mix(s.keel,maxKeel*target,Math.abs(rocker))
  }
  // Preserve the original transom clearance only on old designs.
  const ratio=plan.length/plan.beam
  if(plan.endVersion!==2)for(let i=0;i<14;i++){
    const s=result[i],floor=.047*ratio*(1-i/14)
    s.belly=Math.max(s.belly,floor)
    s.width=Math.max(s.width,.84*floor)
  }
  const top=Math.max(...result.map(x=>x.belly))
  // Avoid a barge-like wall on a wide merchantman or an impossibly thin canoe
  // on a very slender dispatch boat, while preserving the learned sheer.
  const depth=(result[32].rise+result[32].keel)/ratio
  const fairDepth=depth<.149?.149+(depth-.149)*.37:depth>.258?.258+(depth-.258)*.23:depth
  for(const s of result){
    s.belly/=top;s.width/=top
    s.keel*=fairDepth/depth;s.rise*=fairDepth/depth
  }
  if(plan.endVersion===2)fairEnds(result,plan)
  return result
}
export async function loft(plan) {
  const result=await inferHull(plan)
  return {...result,sections:reshape(result.sections,plan)}
}
