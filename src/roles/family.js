import {vary} from './variants.js'
import {sketch} from './structure.js'
import {loftPlan} from './loft-plan.js'
import {openLoft} from './open-loft.js'
import {design as invent,examples as other} from '../design/ideas.js'
import {developIdentity} from './identity.js'
import {parse} from '../design/brief.js'
import {oarSpelling} from '../design/rowing.js'
import {rigInstructions} from '../design/features.js'
import {random,mix} from '../mesh.js'
import {normalize,clip,makeMast,colors,digest} from './schema.js'

export const first='我要类似盖伦设计感的帆船，战船、商船、冒险三种'
export const examples=[
  ['盖伦三型',first],['战斗盖伦','我要一艘盖伦风格的战船'],['商用盖伦','我要一艘盖伦风格的商船'],
  ['冒险盖伦','我要一艘盖伦风格的冒险船'],['武装商船','盖伦风格的武装商船，单层炮，宽体，绿舷墙，米白色帆布'],other[4],...other.filter((_,i)=>i!==4)
]
const labels={war:'战船',trade:'商船',scout:'冒险船'}
const tests={
  war:/战斗舰|战斗型?|战列舰|战舰|战船|军舰|军用|军船|护卫舰|炮舰|作战|海战|武装型|warship|naval|military|combat|war\b/i,
  trade:/商船|商用|商业|货运|货船|贸易|运输|通商|商贸|经商|merchant|cargo|trader|trading/i,
  scout:/冒险|探险|探索|探测|勘探|勘测|考察|测绘|寻找新航路|发现新大陆|远征|expedition|scout|explor\w*|adventur\w*/i
}
const roles=Object.keys(labels)
const find=text=>roles.filter(key=>tests[key].test(text))
const reject=/(?:不(?:想|需要|用|要|是|做|带)|排除|去掉|不要做成|并非|除去)\s*(?:的)?\s*$/
const three=/(?:[三3](?:类|种|艘|个|款|型)|全系列|各一|每种|分别|对照|对比|全都|三者|(?:all )?three\b)/i
// Preserve shared clauses, but do not ask a single-label classifier to choose
// between explicitly requested siblings. Each sibling gets its own model call.
export function routeBrief(prompt='',reference=null,singleByDefault=false){
  prompt=oarSpelling(prompt)
  const s=prompt.normalize('NFKC').replace(/蓋倫|盖侖|加里昂|加莱昂|加利恩/g,'盖伦')
  if(!/盖伦|galleon/i.test(s))return [{prompt}]
  const clauses=s.split(/[,、;。！!?？\n/]+/).map(t=>t.trim()).filter(Boolean)
  const selected=[],shared=[],parts={war:[],trade:[],scout:[]}
  for(const clause of clauses){
    const accepted=find(clause).filter(k=>!reject.test(clause.slice(0,clause.search(tests[k]))))
    for(const k of accepted)if(!selected.includes(k))selected.push(k)
    if(accepted.length===1){
      const key=accepted[0]
      parts[key].push(clause.replace(/(?:[三3](?:类|种|艘|个|款|型)|各一艘|分别|三者|对比|对照)/g,''))
    }else if(!accepted.length&&!find(clause).length){
      shared.push(clause.replace(/^(?:但是|分成|分为|各一艘|分别|[三3](?:类|种|型|艘|款)|对比|对照)(?:都|均|要|为)?/,''))
    }else if(accepted.length>1){
      // A compact list, e.g. 战船和商船及冒险船, may still carry common edits.
      let remainder=clause
      for(const k of accepted)remainder=remainder.replace(tests[k],'')
      shared.push(remainder.replace(/[和及与兼船]|[三3](?:类|种|艘|个|款|型)/g,''))
    }
  }
  if(selected.length===1)return [{role:selected[0],prompt:s}]
  // A generic galleon brief requests one open design in Live. Keep
  // the complete rig grammar without imposing three separate roles.
  if(singleByDefault&&!reference&&!find(s).length&&!three.test(s))return [{prompt:s,openGalleon:true}]
  const batch=(selected.length===3||(!selected.length&&!reference&&!find(s).length))&&
    (three.test(s)||selected.length===0||clauses.length>1||/和|与|及|and\b/.test(s))
  if(batch)return roles.map(role=>{
    const modifiers=[...shared,...parts[role]].map(t=>t.trim()).filter(t=>t&&!/^的?$|^(?:船|型|为|战船|商船|冒险船|冒险|探险船|战斗|商用|但是|、)$/.test(t))
    return {role,prompt:['盖伦风格的'+labels[role],...modifiers].join('，')}
  })
  // A request like "保护商船的战舰" still has just one primary role.
  const subject=s.match(/(?:的|一艘)(战舰|战船|商船|冒险船|探险船|货船)(?:[，,。]|$)/)
  return [{prompt:s,role:subject?find(subject[1])[0]:undefined}]
}

export function design(options={}){
  if(options.architect&&options.program)return openLoft(options,options.program)
  const {prompt='',role,locks={},current,reference}=options
  // Newly authored galleons get their own variable-length plan. The image
  // measurement and earlier saved interpretation paths retain their fit.
  if((Object.hasOwn(labels,role)||options.openGalleon)&&!reference&&(!options.answer||options.program)&&
    !(locks.hull&&current.type!=='galleon')){
    const program=options.program??sketch(options)
    const base=invent({...options,answer:'',intent:undefined})
    return normalize(developIdentity(loftPlan(base,options,program),options))
  }
  const p=invent(options)
  // The base designer only knows the common rig schema. A locked Live
  // rig also carries the brace and tack used by the long lateen yards.
  if(locks.rig)p.rig=structuredClone(current.rig)
  if(!Object.hasOwn(labels,role)||(locks.hull&&p.type!=='galleon')){
    if(locks.deck)p.deck=structuredClone(current.deck)
    if(locks.paint)p.paint=structuredClone(current.paint)
    return normalize(developIdentity(p,options))
  }
  p.type='galleon'
  p.role=role
  const {hull:h,deck:d,rig:g}=p
  const war=role==='war',trade=role==='trade',scout=role==='scout'
  const e=parse(prompt),image=reference?.valid
  const r=random((p.seed^digest(role+' '+prompt))>>>0)
  const roll=(a,b)=>mix(a,b,r())
  const int=(a,b)=>Math.floor(roll(a,b+1))
  const value=(a,b,c)=>war?a:trade?b:c
  const range=(a,b,c)=>roll(...value(a,b,c))
  // The language/image model provides the free design. Nudge it toward a
  // use-dependent envelope; the CVAE still decodes each hull independently.
  if(!locks.hull){
    if(!locks.size){
      const ratio=p.length/p.beam
      if(!e.size&&!e.length&&!e.beam){
        const length=range([44,55],[36,46],[30,40])
        p.length=mix(length,p.length,image?.77:.29)
      }
      if(!e.beam){
        const target=range([3.4,3.95],[2.67,3.01],[4.45,5.05])
        const weight=image?.64:.23
        p.beam=p.length/(e.width?ratio:mix(target,clip(ratio,target-.66,target+.66),weight))
      }
    }
    const bias=(k,mean,locked=false,weight=.58)=>{
      if(!locked)h[k]=mix(h[k],mean+roll(-19,19),image?weight*.46:weight)
    }
    const stem=/尖头|尖艏|船头尖|尖锐|圆头|圆艏|钝头|钝艏|圆船头/.test(prompt)
    bias('entry',value(-11,74,-80),stem)
    bias('rake',value(16,-40,69),stem)
    bias('waist',value(16,79,-41))
    bias('round',value(12,84,-45))
    bias('stern',value(62,54,-20),/窄尾|收尾|尖尾|方尾|宽尾/.test(prompt))
    bias('tail',value(69,44,12),!!e.aft)
    bias('mid',value(58,42,-40),/[高低](?:船舷|舷|干舷)/.test(prompt))
    bias('draft',value(28,75,-29),/吃水|浅滩|浅水|深龙骨/.test(prompt))
    bias('rocker',value(-36,-95,28),/龙骨|平底|船底|keel/i.test(prompt))
  }
  if(!locks.deck){
    d.outfit=/(?:不要|取消|去掉|无)(?:甲板装备|甲板设备|附加装备)|仅船壳/.test(prompt)?'none':role
    if(!image&&!e.aft){
      d.raised=range([33,42],[22,30],[15,24])
      d.gallery=war?2:1
      if(!/尾楼后移|[长短]尾楼/.test(prompt))d.aft=range([24,30],[19,25],[16,21])
    }
    if(!image&&e.fore===undefined){
      d.fore=range([16,21],[13,18],[12,17])
      d.forward=range([10,15],[5,10],[3,8])
    }
    if(!image&&!/长艏斜桅|长船首斜桅|长斜桅/.test(prompt))d.sprit=range([17,23],[11,16],[26,31])
    d.guns=e.guns??(war?2:0)
    d.ports=e.ports??Math.round(clip(p.length/4+roll(-1.5,1),5,14))
    d.cargo=/空载|清空货物|不要货物|无货|不装货|不带货/.test(prompt)?0:trade?int(2,3):scout?1:0
    if(!d.cargo&&trade)d.outfit='none'
    if(/(?:不[要带挂]?|去掉|无|取消)(?:舷外|随船)?(?:小艇|勘探艇|勘察艇|吊架|吊杆|甲板吊机)/.test(prompt))d.outfit='none'
    if(/配备勘探艇|带小艇|附带勘探艇|带有小艇|加装勘探艇/.test(prompt)&&!/不带小艇/.test(prompt))d.outfit='scout'
    if(/配备吊杆|加装吊杆|带吊杆|加装货吊/.test(prompt)&&!/不带吊杆/.test(prompt))d.outfit='trade'
    if(/无甲板炮|不要甲板炮|不装甲板炮/.test(prompt)){d.battery=0;if(war)d.guns=2}
    if(/大型小艇|大号勘探艇|大型勘探艇/.test(prompt))d.tender=112
    if(/小号勘探艇|小型勘探艇/.test(prompt))d.tender=76
    if(/满载|满舱|装满|三层货/.test(prompt))d.stacks=3
    if(/轻载|少量货|一层货/.test(prompt))d.stacks=1
    if(!image)d.decor=e.decor??(trade?1:2)
    if(e.beak===undefined)d.beak=d.decor===0?0:trade?1:2
    if(!/飞檐|中式|华盖|宫殿|遮阳|敞篷|王室|露天甲板|不要舱|无舱|不要尾舱|平甲板|无船舱/.test(prompt))
      d.cabin=(!scout&&d.raised>=12)?1:0
    if(!d.raised)d.cabin=0
  }else p.deck=structuredClone(current.deck)
  // Mizzen lateen and two square-rigged masts tie the family together.
  // Restore explicit user rigging after shaping. Respect measured spars.
  if(!locks.rig){
    if(!image&&(e.masts===undefined||e.masts===3)){
      const full=range([89,104],[70,85],[93,108])
      const high=/高桅|高耸的桅|高大的桅|桅杆.{0,3}高|高帆/.test(prompt)
      const low=/矮桅|短桅|低桅|桅杆.{0,3}矮/.test(prompt)
      const height=high?114:low?55:mix(full,clip(Math.max(0,...g.masts.map(m=>m.h)),full-15,full+15),.28)
      const slope=range([0,3],[-1,2],[3,6])
      const mid=trade?int(40,45):int(43,49)
      const aft=clip(d.aft*.65,11,18)
      const mizzen=Math.min(height*roll(.58,.72),height-13)
      const single=/主桅|前桅|后桅|尾桅|艏桅|中桅|第[一二三四五1-5]桅/.test(prompt)
      const form=single?'mixed':e.sail??'mixed'
      const tiers=single?undefined:e.tiers
      const sail=(i,n)=>form==='square'||(form==='mixed'&&i)?'square'+(tiers??n):form==='mixed'?'lateen':form
      const mainTiers=war?(r()<.24?4:3):trade?(r()<.23?3:2):3
      const foreTiers=trade?(r()<.15?1:2):war?(r()<.57?3:2):(r()<.68?2:3)
      const wide=range([39,46],[40,48],[32,40])
      g.masts=[makeMast(aft,mizzen,sail(0,2),roll(27,33),slope+1),
        makeMast(mid,height,sail(1,mainTiers),wide,slope),
        makeMast(int(72,80),height*roll(.76,.89),sail(2,foreTiers),wide*roll(.77,.91),slope-1)]
      g.yaw=range([20,30],[19,31],[26,36])
      g.jib=e.jib??value(1,0,2)
      g.sprit=trade&&d.sprit>11?1:0
      if(e.sail==='bare'||/不要额外的帆|只有主帆|只要主帆/.test(prompt))g.jib=g.sprit=0
      g.flags=e.flags??(trade?1:2)
    }
  }
  vary(p,options,e)
  if(!locks.rig&&!image&&(e.masts===undefined||e.masts===3))rigInstructions(p,prompt)
  if(!locks.paint&&!image){
    const index=value(1,2,4)
    const color=colors(index)
    const palette=war?['#862326','#ab3031','#732432']:trade?['#115b50','#34623d','#31675a']:['#1b5682','#1c6589','#226883']
    color.trim=e.trim??palette[int(0,2)]
    color.ink=e.ink??value('#bf3024','#ca6b16','#205d95')
    color.wood=e.wood??value('#985434','#b87640','#ac6943')
    color.sail=e.cloth??value('#b83630','#ffe0a5','#fff2d3')
    color.gilt=e.gilt??(d.decor?value('#ffcf67','#ffd28b','#ffd476'):'#bd8550')
    color.emblem=e.emblem??(/商会锚印|商会徽记|锚徽|锚印/.test(prompt)?3:d.decor?value(2,3,1):0)
    color.border=/(?:无|没有|不[要带]?|去掉)(?:滚边|饰边|镶边)|纯色|素帆|白帆|黑帆|空白|无图案/.test(prompt)?0:d.decor?value(2,1,1):0
    p.paint=color
  }
  if(locks.paint)p.paint=structuredClone(current.paint)
  return normalize(developIdentity(p,options))
}
