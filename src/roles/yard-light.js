import {copySceneLights} from 'nova-core/Lighting.js'
import {smooth} from './yard-sequence.js'

// A full day, blue hour and sunrise for both continuous construction
// and inspection. The quick starter uses a smaller daylight arc.
const keys=[
  // time, sun direction, linear RGB, power, skylight, night, horizon
  [0,  -89,16,23, 1,.43,.18, 3.8, .71,0,.91],
  [162,-41,68,52, 1,.80,.62, 3.1,1.08,0,.23],
  [308, 43,52,44, 1,.82,.58, 3.4,1.06,0,.21],
  [420, 87,14,13, 1,.37,.14, 4.3, .68,0,.99],
  [504, 61,38,34, .41,.60,1, 1.4,.47,1,.03],
  [601,-37,45,41, .42,.67,1, 1.4,.52,1,.02],
  [682,-89,21,29, 1,.51,.21, 4.3,.69,.1,.94],
  [817,-13,74,41, 1,.87,.69, 3.1,1.01,0,.32],
  [976, 46,65,39, 1,.823,.63,2.66,1,0,0]
]
const lerp=(a,b,t)=>a+(b-a)*t
export function yardLight(work,base){
  const {t,cinematic}=work
  const at=cinematic?t:lerp(154,308,smooth(0,774,t))
  const j=keys.findIndex(k=>at<=k[0])
  const b=keys[j<0?keys.length-1:j],a=keys[Math.max(0,j-1)]
  const row=b.map((v,k)=>lerp(a[k],v,a===b?1:smooth(a[0],b[0],at)))
  const [_,x,y,z,r,g,blue,intensity,fill,night,glow]=row
  const mix=1-smooth(784,cinematic?976:990,t)
  const tune=(arr,original)=>arr.map((c,k)=>lerp(original[k],c,mix))
  const rig=base.map(light=>({...light}))
  rig[0].direction=tune([x,y,z],base[0].direction)
  rig[0].color=tune([r,g,blue],base[0].color)
  rig[0].intensity=lerp(base[0].intensity,intensity,mix)
  rig[1].color=tune([1-.72*night,.73-.24*night,.52+.48*night],base[1].color)
  rig[1].intensity=lerp(base[1].intensity,1.82*fill+.66*night,mix)
  rig[2].color=tune([.50-.28*night,.74-.36*night,1],base[2].color)
  rig[2].intensity=lerp(base[2].intensity,1.08*fill,mix)
  rig[3].intensity*=1-.57*night
  if(night>.001)for(const [i,position] of work.lamps.entries())rig.push({
    id:'lantern'+i,type:'point',color:[1,.381,.080],intensity:Math.min(96,18*work.scale**2)*night,
    position,range:6.4*work.scale
  })
  return {lights:copySceneLights(rig),horizon:glow*mix,night,
    east:x*.01,weight:mix,exposure:.87-.07*night}
}
