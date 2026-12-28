import { workshop,random } from './mesh.js'
import { palette } from './paint.js'
import { shipwright } from './hull.js'
import { rig } from './rig.js'
import { inferHull } from './loft/index.js'
import { fitHull } from './loft/fit.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'

export const families={
  caravel:{name:'卡拉维尔',english:'Caravel',length:23,beam:6.2,rig:'lateen',paint:1,seed:1488},
  galleon:{name:'盖伦船',english:'Galleon',length:38,beam:10.2,rig:'full',paint:0,seed:1588},
  fluyt:{name:'荷兰商船',english:'Fluyt',length:32,beam:10,rig:'mixed',paint:2,seed:1624}
}

export async function buildShip(options) {
  const start=performance.now()
  const {sections,backend,ms,fit}=options.mode==='free'?await inferHull(options):await fitHull(options,options.mode)
  const rng=random(options.seed^0x83d9f21)
  const shop=workshop(palette(options.paint))
  const hull=shipwright(shop,options,sections,rng)
  const info=rig(shop,hull,options,rng)
  const group=shop.finish(options.length/32)
  group.name=families[options.type].english+' '+options.seed
  group.userData={...options,...info,hullSeed:fit?.seed??options.seed}
  const triangles=group.children.reduce((a,b)=>a+b.geometry.index.count/3,0)
  const stats={...info,triangles,backend,inference:ms,fit,build:performance.now()-start}
  return {group,stats}
}
export function destroy(group){
  const mats=new Set()
  group.traverse(mesh=>{
    if(!mesh.isMesh)return
    mesh.geometry.dispose()
    mats.add(mesh.material)
  })
  for(const mat of mats)mat.dispose()
}

export async function binary(group) {
  // Textures are embedded. A snapshot of the group is all that goes to the exporter.
  return new GLTFExporter().parseAsync(group,{binary:true,onlyVisible:true})
}
