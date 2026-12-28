import {normalize as normalizePlan} from '../design/schema.js'
export * from '../design/schema.js'
export const namesByRole={war:'战斗盖伦',trade:'商用盖伦',scout:'冒险盖伦'}
export const outfits={none:'标准甲板',war:'舷炮与炮车',trade:'货垛与吊杆',scout:'勘探艇与吊架'}
export const beaks=['短艏','卷首','鎏金飞鸟','木雕龙首','鎏金胜利女神']
export const emblems=['无纹章','罗盘','日轮','商会锚印','双翼','星月','百合','盾徽','王冠双狮盾','新月花章']
export const rowingRange=deck=>[0,deck?.bulwark?28:16]
export const spurLimits=[8,60]
export function normalize(raw){
  const plan=normalizePlan(raw)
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
  for(const [group,key,lo,hi] of [['deck','ram',...spurLimits],['deck','relief',1,100],['rig','sweep',1,100]]){
    const value=raw[group]?.[key]
    if(Number.isFinite(value)&&value>0)plan[group][key]=Math.round(Math.min(hi,Math.max(lo,value)))
  }
  if(plan.rig.sweep)plan.rig.tack=raw.rig?.tack===1?1:-1
  if(plan.deck.relief&&raw.deck?.coronet===1)plan.deck.coronet=1
  plan.paint.border=[0,1,2,3].includes(raw.paint?.border)?raw.paint.border:0
  if(plan.paint.border===3&&/^#[a-f0-9]{6}$/i.test(raw.paint?.stripe))plan.paint.stripe=raw.paint.stripe
  for(const k of ['walk','crest','wings']){
    if(Number.isFinite(raw.deck?.[k]))plan.deck[k]=Math.round(Math.min(100,Math.max(0,raw.deck[k])))
  }
  plan.deck.outfit=Object.hasOwn(outfits,raw.deck?.outfit)?raw.deck.outfit:'none'
  for(const [key,lo,hi,def] of [['battery',0,4,4],['stacks',1,3,2],['tender',75,112,100]]){
    const x=raw.deck?.[key]
    plan.deck[key]=Number.isFinite(x)?Math.round(Math.min(hi,Math.max(lo,x))):def
  }
  return plan
}
