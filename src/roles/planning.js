import {random} from '../mesh.js'
import {parse} from '../design/brief.js'
import {clip,digest} from './schema.js'

// Grammar of individual operations supported by the builder, in dependency
// order. Each mast has its own decision. There is no ID for a complete ship.
const sails='角斜硬一二三四'
export const fields=[
  ['size','规模','小中大巨'],['beam','船宽','窄中宽'],['stem','艏','尖直圆翘'],
  ['free','舷','低中高'],['stern','尾楼','低中高峻'],['aft','楼长','短中长'],
  ['house','舱','露拱塔篷'],['fore','首楼','平中高'],['guns','炮','无单双'],
  ['count','桅','二三四五'],['height','桅高','矮中高'],['span','帆幅','窄中阔'],
  ...Array.from('甲乙丙丁戊',(k,i)=>['s'+i,k,sails]),
  ['jib','艏帆','无双方单'],['beak','首像','短卷鹰龙'],['detail','雕','简雅繁'],
  ['cloth','帆色','米白红灰蓝青金墨紫绿'],['paint','舷色','红蓝黑青绿紫木'],
  ['symbol','徽','素星日锚翼月花盾'],['edge','饰边','素线菱条'],
  ['lights','尾窗','单双'],['walk','外廊','无浅深'],['crest','中冠','低中高'],['wings','两肩','平翘耸']
]
export const mastCount=x=>'零一二三四五'.indexOf(x.count)
export const intentWords={war:'战船',trade:'商船',scout:'冒险船'}
export function condition(job){
  const {prompt='',role,seed=2026,variation=0,locks={},current}=job
  const e=parse(prompt),fixed={}
  const mast=locks.rig?current.rig.masts.length:e.masts
  if(mast!=null)fixed.count='零一二三四五'[clip(mast,0,5)]
  if(e.length||e.size)fixed.size=e.length?(e.length<37?'小':e.length<46?'中':e.length<55?'大':'巨'):
    ({small:'小',large:'大',giant:'巨'})[e.size]
  if(e.width)fixed.beam=e.width==='slim'?'窄':'宽'
  if(e.aft)fixed.stern=e.aft==='high'?'高':'低'
  if(e.fore!==undefined)fixed.fore=e.fore?'高':'平'
  if(e.guns!==undefined)fixed.guns='无单双'[clip(e.guns,0,2)]
  if(e.jib!==undefined)fixed.jib='无单双'[e.jib]
  if(e.beak!==undefined)fixed.beak='短卷鹰龙'[e.beak]
  if(e.decor!==undefined)fixed.detail='简雅繁'[e.decor]
  if(e.emblem!==undefined)fixed.symbol='素星日'[e.emblem]
  if(/龙首|龙头|海蛇|dragon/i.test(prompt))fixed.beak='龙'
  if(/高舷|高干舷|高船舷/.test(prompt))fixed.free='高'
  if(/低舷|低干舷|低船舷/.test(prompt))fixed.free='低'
  if(/高耸的桅|高桅|高帆/.test(prompt))fixed.height='高'
  if(/矮桅|低桅|短桅/.test(prompt))fixed.height='矮'
  if(/飞檐|亭阁|中式舱/.test(prompt))fixed.house='塔'
  if(/拱顶|西式舱|圆顶/.test(prompt))fixed.house='拱'
  if(/遮阳|船篷|乌篷|华盖/.test(prompt))fixed.house='篷'
  if(/平甲板|露天|无舱|无船舱|不要舱|无尾楼/.test(prompt))fixed.house='露'
  if(/月牙|月轮|新月/.test(prompt))fixed.symbol='月'
  if(/飞翼|双翼|翼徽/.test(prompt))fixed.symbol='翼'
  if(/蔷薇|百合|花徽/.test(prompt))fixed.symbol='花'
  if(/盾徽|盾形纹/.test(prompt))fixed.symbol='盾'
  if(/锚印|锚徽|船锚|商会徽记/.test(prompt))fixed.symbol='锚'
  if(/无饰边|不要饰边|素帆|纯色/.test(prompt))fixed.edge='素'
  if(/条纹|条帆/.test(prompt))fixed.edge='条'
  if(/菱纹/.test(prompt))fixed.edge='菱'
  if(/双层尾窗|双层尾廊|两层尾窗/.test(prompt))fixed.lights='双'
  if(/单层尾窗|单层尾廊/.test(prompt))fixed.lights='单'
  if(/无外廊|无阳台|无尾廊|平尾板/.test(prompt))fixed.walk='无'
  if(/大阳台|宽阳台|宽外廊|深外廊|挑台|挑廊/.test(prompt))fixed.walk='深'
  if(/中央高冠|高耸尾冠|高尾冠/.test(prompt))fixed.crest='高'
  if(/双尖塔|双塔|高挑两翼/.test(prompt))fixed.wings='耸'
  if(/平尾冠|平顶尾廊/.test(prompt)){fixed.crest='低';fixed.wings='平'}
  const single=/主桅|后桅|尾桅|前桅|艏桅|中桅|第[一二三四五1-5]桅/.test(prompt)
  const rng=random((digest('shipwright 1/'+role+'/'+prompt)^seed^Math.imul(variation,0x9e3779b1))>>>0)
  return {fixed,e,single,rng,role,observe:job.observe}
}
export function available([key,,abc],x,state){
  const {fixed,e,single,role}=state
  if(fixed[key])return fixed[key]
  if(key==='guns'&&role==='war')return '单双'
  if(key==='count')return x.size==='小'?'二三':x.size==='巨'?'三四五':'二三四'
  if(key==='jib'&&(e.sail==='bare'||!mastCount(x)))return '无'
  if(key==='lights'&&x.stern==='低')return '单'
  if(/^s\d$/.test(key)){
    const i=+key[1],n=mastCount(x)
    if(i>=n)return ''
    let f=!single&&e.sail
    if(f==='mixed')f=i||n===1?'square':'lateen'
    if(f==='square')return e.tiers?'一二三四'[e.tiers-1]:'一二三四'
    if(f)return {lateen:'角',gaff:'斜',lug:'硬',bare:'裸'}[f]||abc
    if(i===0&&n>=4)return '角斜硬一二'
  }
  return abc
}
// Seeded categorical sampling. Cool repeated shapes within a batch, but
// never prevent the model from reusing a feature of an earlier design.
export function weightsFor(key,alphabet,scores,others,temperature){
  const hi=Math.max(...scores)
  return Array.from(alphabet,(val,i)=>{
    const repeat=others.filter(prev=>prev[key]===val).length
    const penalty=/^(count|cloth|symbol|stern|s\d)$/.test(key)?2.75:
      /^(size|beam|height|house|aft)$/.test(key)?2.35:1.40
    const similar=key==='stern'&&'高峻'.includes(val)?others.filter(p=>'高峻'.includes(p.stern)).length:0
    return Math.exp((scores[i]-hi)/temperature-repeat*penalty-similar*1.24)
  })
}

export function combineScores(key,values,structural){
  const rig=/^s\d$/.test(key)
  const scale=Math.max(1,(Math.max(...values)-Math.min(...values))/(rig?2.3:2.65))
  return values.map((y,i)=>y/scale+structural[i]*(rig?.96:.5))
}
// Kept separately from the final distribution so a replay can show both
// source scores and the effect of the batch without drawing a second number.
export function scoreRecord(key,alphabet,scores,temperature,raw){
  if(alphabet.length<2)return
  const unpenalized=weightsFor(key,alphabet,scores,[],temperature)
  const total=unpenalized.reduce((a,b)=>a+b,0)
  return {qwen:raw?.scores,structure:raw?.structural??scores,temperature,
    base:unpenalized.map(w=>w/total)}
}
export function pick(key,alphabet,scores,state,others,temperature,raw){
  if(alphabet.length===1){
    state.observe?.({key,alphabet,value:alphabet,weights:[1]})
    return alphabet
  }
  const weights=weightsFor(key,alphabet,scores,others,temperature)
  const total=weights.reduce((a,b)=>a+b,0)
  const u=state.rng()
  let draw=u*total
  const value=alphabet[weights.findIndex(w=>(draw-=w)<=0)]??alphabet.at(-1)
  state.observe?.({key,alphabet,value,weights:weights.map(w=>w/total),signal:raw?.signal,
    audit:{...scoreRecord(key,alphabet,scores,temperature,raw),draw:u}})
  return value
}
