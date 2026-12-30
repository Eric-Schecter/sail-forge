import {Color} from 'three'
import {random,PI,sin} from '../mesh.js'
import {arrangeDeck} from './deck-structure.js'

// The last part of the range approaches a pure cold flame. In linear
// colour space a small residual red component washes out bright greens.
export function ghostTint(plan){
  const g=(plan?.finish?.ghostlight??0)*.01
  return g*(2-g)
}

// The actual ship materials travel with the GLB, including in daylight.
export function tintGlass(m,plan){
  const g=ghostTint(plan)
  if(!g)return
  m.lamp.color.lerp(new Color('#62ffbe'),g)
  m.lamp.emissive.lerp(new Color('#16ff99'),g)
  m.window.color.lerp(new Color('#123832'),g)
  m.window.emissive.lerp(new Color('#0dad68'),g)
}

// A low, carved galley has a narrow clear strake below its relief.
// Use the same deck breaks and pin spacing as the working oars so a
// change of mast or castle still leaves short slits between the shafts.
function rowingStrake(plan,skin){
  const d=plan.deck
  if(plan.ornamentVersion!==2||d.decor!==2||!d.oars||d.bulwark||d.shields||d.guns)return
  const levels=plan.deckVersion===2&&arrangeDeck(plan,t=>skin(t,1).y,t=>skin(t,1).z,32*plan.beam/plan.length)
  const a=Math.max(.146,(levels?.aft??d.aft*.01)+.018)
  const b=Math.min(.845,(levels?.forecastle??1-d.fore*.01)-.015)
  return {a,pitch:(b-a)/d.oars,count:Math.min(8,d.oars)}
}

// Broken seams in the painted strakes, clear of gun lids and armour.
// The thin tapered gaps follow the same sheer and tumblehome as the hull.
export function seamLights(shop,plan,skin){
  const glow=ghostTint(plan)
  if(!glow)return
  const rng=random(plan.seed^0x7141)
  const bank=rowingStrake(plan,skin)
  for(const side of [-1,1]){
    shop.note?.(side<0?'左舷板缝透光':'右舷板缝透光')
    for(let i=0;i<(bank?.count??8);i++){
      const shift=rng(),run=rng(),level=rng(),width=rng()
      const span=bank?Math.min(.042,bank.pitch*(.43+.19*run)):.023+.035*run
      // The shafts trail aft below their locks. Stagger the ends of the
      // slits so the whole row does not disappear at the same bearing.
      const left=bank?bank.a+bank.pitch*(Math.floor(i*plan.deck.oars/bank.count)+.48+.43*shift)-span*.5:
        .069+.11*i+.04*shift
      const course=bank ? .859+.002*level : .879+.055*level
      const slit=(bank ? .0095+.0015*width : .005+.009*width)*glow
      shop.grid('window',6,1,(u,v)=>{
        const edge=.15+.85*(bank?Math.sqrt(sin(PI*u)):sin(PI*u))
        const y=course+slit*((2*v-1)*edge+(bank ? .12 : .25)*sin(3*PI*u))
        return skin(left+span*u,y,side,bank ? .034 : .042)
      },side<0)
    }
  }
}
