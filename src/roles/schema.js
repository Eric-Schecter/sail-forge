import {normalize as normalizePlan} from '../design/schema.js'
export * from '../design/schema.js'
export const namesByRole={war:'战斗盖伦',trade:'商用盖伦',scout:'冒险盖伦'}
export const outfits={none:'标准甲板',war:'舷炮与炮车',trade:'货垛与吊杆',scout:'勘探艇与吊架'}
export const beaks=['短艏','卷首','鎏金飞鸟','木雕龙首','鎏金胜利女神']
export const emblems=['无纹章','罗盘','日轮','商会锚印','双翼','星月','百合','盾徽','王冠双狮盾','新月花章']
export const rowingRange=deck=>[0,deck?.bulwark?28:16]
export function maxGunDecks({length,deck}){
  if(deck.twin)return 0
  if(deck.carapace)return 1
  return length>=45&&!deck.oars&&!deck.bulwark?3:2
}
export const spurLimits=[8,60]
export const defaultFinish=Object.freeze({age:52,craft:72,care:46})
export function normalize(raw){
  const plan=normalizePlan(raw)
  // Earlier saved designs have no version and always use their original loft.
  if(raw.loftVersion===2)plan.loftVersion=2
  if(raw.endVersion===2)plan.endVersion=2
  if(raw.deckVersion===2)plan.deckVersion=2
  if(raw.rigVersion===2)plan.rigVersion=2
  if(raw.ornamentVersion===2)plan.ornamentVersion=2
  if(['steel','iron','copper'].includes(raw.armor))plan.armor=raw.armor
  if(Number.isFinite(raw.rig?.standard)&&raw.rig.standard>100)
    plan.rig.standard=Math.min(175,Math.round(raw.rig.standard))
  if(raw.materialVersion===2){
    plan.materialVersion=2
    plan.finish={...defaultFinish}
    for(const key of [...Object.keys(defaultFinish),'gloss','coverage','thickness','tatter','ghostlight']){
      if(!plan.armor&&(key==='coverage'||key==='thickness'))continue
      const value=raw.finish?.[key]
      if(Number.isFinite(value))plan.finish[key]=Math.round(Math.min(100,Math.max(0,value)))
    }
    if(['gold','silver','bronze','wood'].includes(raw.finish?.trimMaterial))
      plan.finish.trimMaterial=raw.finish.trimMaterial
  }
  const blend=raw.hullMix
  if(Array.isArray(blend)&&blend.length===3&&blend.every(n=>Number.isInteger(n)&&n>=0&&n<=1000)&&
    blend[0]+blend[1]+blend[2]===1000)plan.hullMix=blend.slice()
  if(plan.type==='galleon'&&Object.hasOwn(namesByRole,raw.role))plan.role=raw.role
  if(typeof raw.callSign==='string'&&/^[一-鿿]{2,6}$/.test(raw.callSign))plan.callSign=raw.callSign
  if([3,4,5,6,7,8,9].includes(raw.paint?.emblem))plan.paint.emblem=raw.paint.emblem
  if(Number.isFinite(raw.deck?.bulwark)&&raw.deck.bulwark>0){
    plan.deck.bulwark=Math.round(Math.min(100,Math.max(1,raw.deck.bulwark)))
    if(raw.deck.portView===1)plan.deck.portView=1
    if(Number.isFinite(raw.deck.oars))plan.deck.oars=Math.round(Math.min(rowingRange(plan.deck)[1],Math.max(0,raw.deck.oars)))
    plan.deck.lanterns=Number.isFinite(raw.deck.lanterns)?Math.round(Math.min(3,Math.max(0,raw.deck.lanterns))):3
    const span=raw.deck.sweepSpan
    plan.deck.sweepSpan=Number.isFinite(span)?Math.round(Math.min(36,Math.max(19,span))):33
  }
  // Optional measured / inferred construction properties. Absence retains
  // the older geometry and the exact representation of saved recipes.
  if(raw.deck?.beak===4)plan.deck.beak=4
  const d=plan.deck
  // A third tier uses the full hull depth. Rowing galleries instead have
  // their own one- or two-tier battery above the oarlocks.
  if(raw.deck?.twin===1)d.twin=1
  else if(raw.deck?.carapace===1)d.carapace=1
  if(raw.deck?.guns===3)d.guns=maxGunDecks(plan)
  // A galleried tower can also sit above an enclosed rowing battery.
  if(raw.deck?.lattice===1&&d.cabin===2&&d.gallery)d.lattice=1
  if(d.beak===2&&Number.isFinite(raw.deck?.neck))d.neck=Math.round(Math.min(55,Math.max(10,raw.deck.neck)))
  if(raw.deck?.thwarts===1&&d.oars&&!d.guns&&!d.cargo&&!d.cabin&&!d.beak&&!d.bulwark&&
    !raw.deck.ram&&!plan.rig.masts.length&&!d.raised&&!d.forward)d.thwarts=1
  for(const [group,key,lo,hi] of [['deck','ram',...spurLimits],['deck','relief',1,100],['rig','sweep',1,100]]){
    const value=raw[group]?.[key]
    if(Number.isFinite(value)&&value>0)plan[group][key]=Math.round(Math.min(hi,Math.max(lo,value)))
  }
  if(plan.rig.sweep)plan.rig.tack=raw.rig?.tack===1?1:-1
  if(plan.deck.relief&&raw.deck?.coronet===1)plan.deck.coronet=1
  plan.paint.border=[0,1,2,3].includes(raw.paint?.border)?raw.paint.border:0
  if(Number.isFinite(raw.paint?.flecks)&&raw.paint.flecks>=1)
    plan.paint.flecks=Math.min(100,Math.round(raw.paint.flecks))
  if(plan.paint.border===3&&/^#[a-f0-9]{6}$/i.test(raw.paint?.stripe))plan.paint.stripe=raw.paint.stripe
  for(const k of ['walk','crest','wings']){
    if(Number.isFinite(raw.deck?.[k]))plan.deck[k]=Math.round(Math.min(100,Math.max(0,raw.deck[k])))
  }
  plan.deck.outfit=Object.hasOwn(outfits,raw.deck?.outfit)?raw.deck.outfit:'none'
  for(const [key,lo,hi,def] of [['battery',0,4,4],['stacks',1,3,2],['tender',75,112,100]]){
    const x=raw.deck?.[key]
    plan.deck[key]=Number.isFinite(x)?Math.round(Math.min(hi,Math.max(lo,x))):def
  }
  if(d.twin){
    // The bridge and steering sweep replace the single-hull equipment.
    Object.assign(d,{guns:0,raised:0,forward:0,gallery:0,cabin:0,cargo:0,beak:0,
      outfit:'none',oars:0,battery:0,shields:0})
    for(const k of ['ram','bulwark','sweepSpan','lanterns','thwarts','lattice'])delete d[k]
    plan.rig.sprit=plan.rig.jib=0
  }else if(d.carapace){
    Object.assign(d,{raised:0,forward:0,gallery:0,cabin:0,cargo:0,battery:0,outfit:d.guns?'war':'none'})
    d.guns=Math.min(1,d.guns)
    d.sweepSpan=Math.min(21,d.sweepSpan??19)
    delete d.ram
    delete d.lattice
    plan.rig.sprit=plan.rig.jib=0
  }
  return plan
}
