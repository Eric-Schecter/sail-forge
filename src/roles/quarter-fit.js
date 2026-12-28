// Fit the visible stern / highest yard proportion for a low quarter view.
// The reference has no focal length or world scale. Use the same nominal
// bearing and lens as the ship portrait, and keep the adjustment bounded.
import {draftSections} from '../loft/index.js'
import {reshape} from '../design/shape.js'
import {screenHeight} from '../design/battery.js'
import {clip,normalize} from './schema.js'

const {sin,cos,tan,round,max,min,abs}=Math
const rad=Math.PI/180
const bearing=-62*rad,pitch=-5.4*rad
// Centreline landmarks in the shipwright's local frame (32 units long).
// Mirroring the camera leaves all of their projected elevations unchanged.
function landmark(x,y){
  const across=sin(bearing)*x
  return {up:y*cos(pitch)-across*sin(pitch),depth:y*sin(pitch)+across*cos(pitch)}
}

function elevation(plan,sections){
  const b=32*plan.beam/plan.length,d=plan.deck
  const deck=x=>sections[round(.64*x)].rise*b
  const raised=.01*b*d.raised
  const water=landmark(-15,0)
  // Account for the narrow cap and moulding above the painted screen.
  const rim=landmark(-16,deck(0)+raised+screenHeight(d,2)-.36)
  const yards=plan.rig.masts.map(m=>{
    const height=.32*m.h*.916
    const base=deck(m.x)+(m.x<d.aft?raised:m.x>100-d.fore?.01*b*d.forward:0)
    return landmark(.32*m.x-16+.23-height*tan(rad*m.rake),base+height)
  })
  // A transom is closer to the observer than the principal sail. Project
  // both with perspective before comparing screen distances.
  const points=[...yards,water,rim,landmark(12,0)]
  const slope=tan(16*rad)*.75
  const top=max(...points.map(p=>p.up+p.depth*slope))
  const bottom=min(...points.map(p=>p.up-p.depth*slope))
  const target=(top+bottom)/2,distance=(top-bottom)/(2*slope)
  const project=p=>(p.up-target)/(distance-p.depth)
  const base=project(water)
  return (project(rim)-base)/(max(...yards.map(project))-base)
}

export function fitQuarter(input,view){
  if(!Number.isFinite(view?.sternFraction)||input.deck.gallery!==2||
      input.rig.masts.length!==view.count||input.rig.masts.some(m=>m.sail!=='square2'))return
  const p=normalize(input)
  const rows=draftSections(p)
  const d=p.deck,origin={tail:p.hull.tail,crest:d.crest,raised:d.raised}
  const heights=p.rig.masts.map(m=>m.h)
  const minimum=max(26,Math.ceil(1.86*p.length/(.32*p.beam)))
  if(minimum>d.raised)return
  const set=t=>{
    p.hull.tail=clip(round(origin.tail+28*t),8,79)
    d.crest=clip(round(origin.crest+36*t),22,96)
    d.raised=clip(round(origin.raised+9*t),minimum,45)
    p.rig.masts.forEach((m,i)=>{m.h=clip(round(heights[i]*(1-.08*t)),31,121)})
    return elevation(p,reshape(rows,p))
  }
  const goal=view.sternFraction
  const initial=set(0)
  if(!Number.isFinite(initial))return
  let lo=-1.32,hi=1.32,best=0,score=abs(initial-goal)
  // Search a continuous family of section curves and mast heights. The
  // small penalty prefers the unconstrained design for ambiguous pixels.
  for(let i=0;i<7&&score>.004;i++){
    const t=(lo+hi)/2,value=i?set(t):initial
    const loss=abs(value-goal)+abs(t)*.003
    if(loss<score){best=t;score=loss}
    if(value<goal)lo=t
    else hi=t
  }
  const fitted=set(best)
  input.hull.tail=p.hull.tail
  input.deck.crest=d.crest
  input.deck.raised=d.raised
  p.rig.masts.forEach((m,i)=>{input.rig.masts[i].h=m.h})
  return {initial,goal,fitted}
}
