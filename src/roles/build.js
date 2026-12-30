import {workshop} from '../mesh.js'
import {enamel,palette} from '../paint.js'
import {outfit,ledSheets} from './outfit.js'
import {names,namesByRole,normalize,defaultFinish} from './schema.js'
import {shipwright} from '../design/hull.js'
import {rig} from '../design/rig.js'
import {loft} from '../design/shape.js'
import {dress} from './cloth.js'
import {weatherShip} from '../design/finishes.js'
import {tintGlass} from '../design/ghostlight.js'
import {sailWorkshop} from './sail-workshop.js'
import {bindBank} from './oar-drive.js'
import {constructionLog} from './construction-log.js'
import {surfaceProgram,surfaceBuilder} from './surface-program.js'
import {verifiedLayout,deckPlan} from './refit-layout.js'
export {destroy} from '../generator.js'
export {binary} from './export-motion.js'
export function materials(p,form,battery,plan,sections,bare=false){
  const m=palette(p.index)
  for(const [name,key] of Object.entries({hull:'wood',paint:'trim',red:'ink',canvas:'sail',rose:'sail',gold:'gilt'})){
    m[name].color.set(p[key])
  }
  if(battery){
    m.paint.map=enamel()
    m.paint.roughness=.64
    m.brass.color.set('#bc8443')
    m.lamp.emissive.set('#a54e19')
  }
  dress(m,p,form,plan?.finish?.ghostlight)
  if(plan?.materialVersion===2)weatherShip(m,plan,sections,bare)
  else if(plan?.armor)weatherShip(m,{...plan,finish:defaultFinish},sections,bare)
  tintGlass(m,plan)
  return m
}
export async function construct(input,notify,placement){
  const t=performance.now()
  const plan=normalize(input)
  const layout=verifiedLayout(placement)
  notify?.('loft')
  const {sections,backend,ms,vectors}=await loft(plan)
  notify?.('finish',{sections,vectors})
  const main=plan.rig.masts.reduce((a,b)=>a&&a.h>=b.h?a:b,null)
  const finishes=materials(plan.paint,main?.sail,plan.deck.bulwark,plan,sections)
  const log=constructionLog()
  const program=globalThis.document?.documentElement.hasAttribute('data-form')?
    surfaceProgram(plan,sections,!!finishes.edged,false,layout):null
  const shop=program?surfaceBuilder(program,finishes,log.record):sailWorkshop(workshop(finishes,log.record))
  let checkpoint=t
  // Free the main thread if generation has already used a frame budget.
  // No timers, fixed pauses, display acknowledgements or GPU waits.
  function phase(name){
    if(!notify?.(name,{inspect:shop.inspect}))return
    const now=performance.now()
    if(now-checkpoint<16||!globalThis.scheduler?.yield)return
    checkpoint=now
    return globalThis.scheduler.yield()
  }
  const hullStart=phase('hull')
  if(hullStart)await hullStart
  let info,levels,pins
  if(program){
    for(const key of ['deck','equipment','rig']){
      shop.advance(program.phases[key])
      const wait=phase(key)
      if(wait)await wait
    }
    shop.advance(program.tasks.length)
    info=program.info
    levels=program.levels
    pins=program.pins
  }else{
    const fixed=deckPlan(plan,layout)
    const hull=shipwright(shop,fixed,sections,notify?()=>notify('deck',{inspect:shop.inspect}):undefined)
    hull.fixedScope=layout?.scope
    const kit=phase('equipment')
    if(kit)await kit
    const equipment=outfit(shop,hull,fixed)
    const mast=phase('rig')
    if(mast)await mast
    info={...ledSheets(shop,hull,rigShop=>rig(rigShop,hull,plan),equipment,!!finishes.edged),equipment}
    levels=hull.levels
    pins=hull.pins
  }
  const normals=phase('normals')
  if(normals)await normals
  const group=shop.finish(plan.length/32)
  bindBank(group,pins,plan.length/32)
  group.name=(plan.hullMix?'原创帆船':plan.deck.bulwark?'加莱赛船':namesByRole[plan.role]??names[plan.type])+' · '+plan.seed
  // Include construction data only. Neither image pixels nor private briefs leave the page.
  group.userData={pelagos:plan,...info}
  if(layout)group.userData.pelagosLayout=layout
  const triangles=group.children.reduce((a,b)=>a+b.geometry.index.count/3,0)
  const construction=log.finish(group,vectors)
  if(program)construction.surface={program,finishes}
  return {group,plan,layout,sections,construction,stats:{...info,levels,triangles,backend,ms,build:performance.now()-t}}
}
