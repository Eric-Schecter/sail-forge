import {workshop} from '../mesh.js'
import {materials} from '../roles/build.js'
import {normalize} from '../roles/schema.js'
import {loft} from '../design/shape.js'
import {shipwright} from '../design/hull.js'

// Stop the regular shipwright after the planked hull and keel. Keep the
// rig and deck recipe intact, since either can be an input to the loft.
export async function constructBare(input){
  const start=performance.now()
  const plan=normalize(input)
  const {sections,backend,ms}=await loft(plan)
  const shop=workshop(materials(plan.paint,undefined,plan.deck.bulwark,plan,sections,true))
  shipwright(shop,plan,sections,undefined,{bare:true})
  const group=shop.finish(plan.length/32)
  group.name='裸船体 · CVAE V'+(plan.loftVersion??1)+' · '+plan.seed
  group.userData={pelagos:plan,bareHull:true}
  const triangles=group.children.reduce((n,m)=>n+m.geometry.index.count/3,0)
  return {group,plan,sections,stats:{triangles,backend,ms,build:performance.now()-start}}
}
