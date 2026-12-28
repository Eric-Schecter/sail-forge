import {workshop} from '../mesh.js'
import {palette} from '../paint.js'
import {names,normalize} from './schema.js'
import {shipwright} from './hull.js'
import {rig} from './rig.js'
import {loft} from './shape.js'
import {dyedCloth} from './canvas.js'
export {binary,destroy} from '../generator.js'
function materials(p,triangular){
  const m=palette(p.index)
  for(const [name,key] of Object.entries({hull:'wood',paint:'trim',red:'ink',canvas:'sail',rose:'sail',gold:'gilt'})){
    m[name].color.set(p[key])
  }
  dyedCloth(m,p,triangular)
  return m
}
export async function construct(input){
  const t=performance.now()
  const plan=normalize(input)
  const {sections,backend,ms}=await loft(plan)
  const main=plan.rig.masts.reduce((a,b)=>a&&a.h>=b.h?a:b,null)
  const shop=workshop(materials(plan.paint,main?.sail==='lateen'))
  const hull=shipwright(shop,plan,sections)
  const info=rig(shop,hull,plan)
  const group=shop.finish(plan.length/32)
  group.name=names[plan.type]+' · '+plan.seed
  // Include construction data only. Neither image pixels nor private briefs leave the page.
  group.userData={pelagos:plan,...info}
  const triangles=group.children.reduce((a,b)=>a+b.geometry.index.count/3,0)
  return {group,plan,sections,stats:{...info,levels:hull.levels,triangles,backend,ms,build:performance.now()-t}}
}
