import {cards,compileCard} from '../archetypes/catalog.js'
import {finishDesign} from '../archetypes/main.js'
import {applyConstraints} from '../mlp/retarget.js'
import {measureTraits} from './traits.js'

// Calibrated against the ship gallery and non-ship controls. This is a
// routing heuristic, not an object class or the MLP's confidence floor.
export const useInspiration=cosine=>cosine<.50
const unit=n=>Math.max(0,Math.min(1,n))
const mix=(a,b,t)=>a+(b-a)*t
const height=p=>Math.max(...p.rig.masts.map(m=>m.h))
const square=p=>p.rig.masts.filter(m=>m.sail.startsWith('square')).length/p.rig.masts.length

// Translate continuous visual attributes into a query in ship design space.
// Never interpret an out-of-domain class prediction as an observed mast or gun.
function target({aspect,density,axial,symmetry,reliability}){
  const strength=unit((reliability-.4)/.6)
  const wide=unit((aspect-1.1)/1.9),upright=unit(1.85-aspect)
  const angular=unit((axial-.45)/.36),mirror=unit((symmetry-.70)/.29)
  const detail=unit(1.85*density)
  const tower=upright*(.25+.75*angular)
  const span=mirror*(1-upright)*(1-wide)
  return {wide,angular,mirror,detail,tower,span,strength,
    aspect:mix(4.1,3.25+2.45*wide+.9*span+.4*(1-angular),strength),
    peak:mix(44,43+14*tower-11*wide-7*span,strength),
    raised:mix(22,9+38*tower+27*span+8*detail-14*wide,strength),
    height:mix(87,75+32*tower+13*detail-20*wide-14*span,strength),
    square:mix(.5,unit(.28+.62*angular+.34*tower-.97*wide-.75*span),strength),
    ornament:mix(1,unit(.6*detail+.55*mirror+.28*tower-.8*wide)*2,strength)}
}

export function inspire(sample,patches,cosine){
  const traits=measureTraits(sample,patches)
  const q=target(traits)
  const candidates=[]
  for(const [i,{id,name,baseline:p}] of cards.entries()){
    if(!p.rig.masts.length)continue
    const cost=((p.length/p.beam-q.aspect)/.75)**2+((p.hull.peak-q.peak)/10)**2+
      ((p.deck.raised-q.raised)/19)**2+((height(p)-q.height)/26)**2+
      2.5*(square(p)-q.square)**2+.55*(p.deck.decor-q.ornament)**2
    candidates.push({i,id,name,kind:'inspiration',cost})
  }
  const references=candidates.sort((a,b)=>a.cost-b.cost).slice(0,3)
  const total=references.reduce((n,r)=>n+Math.exp(-r.cost),0)
  for(const r of references)r.weight=Math.exp(-r.cost)/total
  return {choice:references[0],references,inspiration:{traits,cosine},support:traits.reliability}
}

const cream=[251,231,186],navy=[21,27,43],gold=[246,194,103]
const tint=(a,b,t)=>a.map((c,i)=>mix(c,b[i],t))
const hex=rgb=>'#'+rgb.map(c=>Math.round(c).toString(16).padStart(2,'0')).join('')
const luminance=c=>.25*c[0]+.65*c[1]+.1*c[2]

function paint(p,{primary,accent,flecks},q){
  // Compensate for linen shading without washing out dark saturated colors.
  const lift=Math.max(1,146/Math.max(92,...primary))
  const cloth=tint(primary.map(v=>v*lift),cream,.07+.13*unit((140-luminance(primary))/85))
  const ink=accent&&Math.abs(luminance(accent)-luminance(cloth))>78?accent:
    luminance(cloth)<128?cream:navy
  const band=tint(primary,navy,luminance(primary)<126 ? .29 : .58)
  p.sail=hex(cloth)
  p.wood=hex(tint(band,navy,.34))
  p.trim=hex(band)
  p.ink=hex(ink)
  p.gilt=hex(tint(gold,luminance(ink)>120?ink:cream,.35))
  if(flecks>.05){
    p.flecks=Math.round(100*flecks)
    p.emblem=1
    p.border=2
    p.sail=hex(tint(primary,[78,94,139],.82))
    p.gilt='#ffe3ac'
    return
  }
  if(!q.strength)return
  p.emblem=q.span>.24?4:q.tower>.48?8:q.wide>.7?7:q.angular>.52?1:2
  p.border=q.wide>.7?3:q.detail>.53?2:1
  if(p.border===3)p.stripe=hex(tint(accent||ink,navy,.38))
}

// Start from a complete masted rig. Preserve its mast spacing, sail families,
// fittings and structural exceptions. Blend within a narrow envelope.
export function inspirationPlan({choice,inspiration},seed,locks,current){
  const {traits}=inspiration,q=target(traits)
  const p=compileCard(cards[choice.i],seed),base=structuredClone(p)
  const {hull,deck,rig}=p
  const t=q.strength
  if(t){
    const ratio=p.length/p.beam
    p.beam=p.length/mix(ratio,q.aspect,.45*t)
    hull.peak=mix(hull.peak,q.peak,.6*t)
    hull.waist+=t*(14-36*q.wide-15*q.span)
    hull.rocker+=t*(22*q.span-15*q.wide)
    if(deck.raised)deck.raised=mix(deck.raised,q.raised,.52*t)
    if(deck.forward)deck.forward+=t*(8*q.tower-6*q.wide)
    deck.decor=Math.round(mix(deck.decor,q.ornament,t))
    deck.crest=mix(deck.crest??40,12+82*q.detail,.85*t)
    deck.wings=mix(deck.wings??40,20+80*q.mirror,.8*t)
    const hi=height(p)
    for(const m of rig.masts){
      m.h*=mix(1,Math.min(1.15,Math.max(.86,q.height/hi)),t)
      m.w*=1+t*(.17*q.span-.08*q.tower+.06*q.wide)
      m.rake+=t*(5*q.wide-2*q.tower)
    }
    rig.puff+=t*(23*q.span+16*q.wide-10*q.tower)
  }
  paint(p.paint,traits,q)
  const plan=finishDesign(applyConstraints(p),locks,current)
  const fields={}
  // Style suggestions are not measurements of a real ship. Keep their
  // evidence mask off for future text/image fusion and respect explicit locks.
  function record(path,baseline,prediction,value,locked){
    fields[path]={baseline,prediction,value,confidence:traits.reliability,visibility:traits.reliability,
      mask:false,evidence:'inspiration',source:locked?'locked':'derived'}
  }
  record('aspect',base.length/base.beam,p.length/p.beam,plan.length/plan.beam,locks.size||locks.hull)
  for(const path of ['hull.peak','hull.waist','hull.rocker','deck.raised','deck.forward','deck.decor',
    'deck.crest','deck.wings','rig.puff','paint.sail','paint.ink','paint.trim','paint.wood',
    'paint.gilt','paint.emblem','paint.border','paint.stripe','paint.flecks']){
    const [section,k]=path.split('.')
    if(p[section][k]!=null)record(path,base[section][k],p[section][k],plan[section][k],locks[section])
  }
  for(const [i,mast] of rig.masts.entries())for(const k of ['h','w','rake'])
    record('rig.masts.'+i+'.'+k,base.rig.masts[i][k],mast[k],plan.rig.masts[i]?.[k],locks.rig)
  return {plan,fields}
}
