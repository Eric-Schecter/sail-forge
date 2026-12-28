import {random} from '../mesh.js'
import {rigInstructions} from '../design/features.js'
import {normalize,makeMast,clip,colors,digest} from './schema.js'
import {condition,mastCount} from './planning.js'

// These are dye swatches, independent of the hull, rig, house and device.
export const cloth={米:'#f4d89b',白:'#fff2d7',红:'#b83229',灰:'#9cacc0',蓝:'#205999',青:'#237f82',
  金:'#e2a13b',墨:'#353245',紫:'#73447e',绿:'#397051'}
export const rail={红:'#882b2b',蓝:'#183c66',黑:'#25222b',青:'#145457',绿:'#20503b',紫:'#522c52',木:'#73381d'}
const woods=['#8d4927','#9f552d','#833a22','#b06939','#6e351d']
const metal=['#fdcf77','#ffdc9e','#efb659','#dcd7bb']
const choose=(v,letters,values)=>values[letters.indexOf(v)]
const decodeSail=k=>({角:'lateen',斜:'gaff',硬:'lug',裸:'bare'})[k]||'square'+('一二三四'.indexOf(k)+1)

// Work in percent of hull length. A mast stepped on a raised deck already
// has a head start. Share excessive changes in truck height between neighbours
// instead of making a short gaff carry a ribbon of cloth up to the main truck.
function fairMastheads(p){
  const {rig:{masts},deck:d,hull:h}=p
  if(masts.length<3)return
  const levels=masts.map(({x})=>{
    const t=x/100
    const castle=x<d.aft?d.raised:x>100-d.fore?d.forward:0
    return (castle+Math.max(0,1-2*t)**2*h.tail*.22+Math.max(0,2*t-1)**2*h.bow*.19)*p.beam/p.length
  })
  const limits=masts.map(m=>m.sail.startsWith('square')?Math.max(50,15*+m.sail.at(-1)):36)
  const caps=masts.map(m=>m.h+(m.sail.startsWith('square')?3:Math.min(14,m.w*.86)))
  for(let pass=0;pass<5;pass++)for(let i=1;i<masts.length;i++){
    const span=masts[i].x-masts[i-1].x
    const delta=masts[i].h+levels[i]-masts[i-1].h-levels[i-1]
    const gap=Math.abs(delta)-(1.17*span+6)
    if(gap<=0)continue
    const high=delta>0?i:i-1,low=delta>0?i-1:i
    const up=Math.min(gap*.56,caps[low]-masts[low].h)
    masts[low].h+=up
    masts[high].h=Math.max(limits[high],masts[high].h-gap+up)
  }
}

// Convert model measurements to metres and fit component joints. The
// decoder is given an operation per mast, not a prescribed rig family.
export const planSeed=(seed=2026,variation=0)=>(seed+Math.imul(variation,0x9e3779b9))>>>0
export function loftPlan(base,job,x,{nominal=false}={}){
  const {seed=2026,variation=0,prompt='',role,locks={},current,wide}=job
  const {e,single}=condition(job)
  const war=role==='war',trade=role==='trade',scout=role==='scout'
  const p=base,h=p.hull,d=p.deck,r=p.rig
  p.type='galleon'
  p.role=role
  if(job.name)p.callSign=job.name
  p.seed=planSeed(seed,variation)
  // A live hull must be reproducible from its prefix alone. Keep the
  // original sampler for saved studies and split the live random streams
  // at dependency boundaries so late trim never re-rolls beam or deck.
  const stream=part=>random(p.seed^digest([prompt,role,part].join('|')))
  let roll=job.live?stream('hull'):random(p.seed^digest(prompt+Object.values(x).join('')))
  // Sketches use the centre of each dimensional range. Sampling with only
  // part of the program would shuffle the hull on every unrelated edit.
  const jitter=nominal?a=>a:(a,v)=>a+(2*roll()-1)*v*(wide?1.28:1)
  const value=(a,s,v,spread=0)=>jitter(choose(a,s,v),spread)
  const size='小中大巨'.indexOf(x.size)
  const mass=size-1.5
  const ratio=value(x.beam,'窄中宽',scout?[5.05,4.34,3.82]:trade?[3.66,3.18,2.73]:[4.4,3.67,3.13],.19)
  p.length=e.length??(e.beam&&!e.size?e.beam*ratio:jitter([33,41,50,59][size]+(scout?-3:war?2:0),3.1))
  p.beam=e.beam??p.length/ratio
  if(locks.hull||locks.size){p.length=current.length;p.beam=current.beam}
  // Keep direct shape instructions handled by the common text parser.
  const fullness=(3.7-ratio)*57
  h.peak=jitter(45+fullness*.07,6)
  if(!/尖头|尖艏|船头尖|尖锐|圆头|圆艏|钝头|钝艏|尖.*船首/.test(prompt)){
    h.entry=value(x.stem,'尖直圆翘',[-78,-24,68,-41],13)
    h.rake=value(x.stem,'尖直圆翘',[66,-82,-34,89],9)
  }
  if(!/翘头|船首上翘|高船首|高船头|首尾上翘/.test(prompt))h.bow=value(x.stem,'尖直圆翘',[32,5,20,84],17)
  h.round=jitter(fullness+mass*8,28)
  h.waist=jitter(fullness+(trade?22:0),26)
  h.tuck=jitter(8+mass*14,37)
  if(!/宽尾|收尾|窄尾|方尾|尖尾/.test(prompt))h.stern=jitter(fullness*.66+28+mass*10,29)
  if(!/吃水|浅水|深龙骨|浅滩/.test(prompt))h.draft=jitter(fullness*.46+mass*26,19)
  if(!/平底|龙骨|船底|flat[ -]/i.test(prompt))h.rocker=jitter(-fullness*.88-mass*10,39)
  h.mid=value(x.free,'低中高',[-55,0,61],14)
  h.tail=value(x.stern,'低中高峻',[-41,7,57,88],13)
  d.raised=e.aft==='none'?0:value(x.stern,'低中高峻',[9,19,31,42],3)
  d.aft=/短尾楼|尾楼后移/.test(prompt)?11:/长尾楼/.test(prompt)?34:value(x.aft,'短中长',[15,23,31],2.4)
  d.cabin='露拱塔篷'.indexOf(x.house)
  d.forward=x.fore==='平'?0:value(x.fore,'中高',[8,18],2.8)
  d.fore=jitter(15+d.forward*.23,3)
  if(job.live)roll=stream('bow')
  d.sprit=/长艏斜桅|长船首斜桅|长斜桅/.test(prompt)?30:jitter(({无:14,单:21,双:28,方:20})[x.jib],2.5)
  d.decor='简雅繁'.indexOf(x.detail)
  d.beak='短卷鹰龙'.indexOf(x.beak)
  d.gallery=e.aft==='none'||/无尾廊|不要尾廊|无尾窗/.test(prompt)?0:x.lights==='双'?2:1
  if(d.gallery===2&&!e.aft)d.raised=Math.max(d.raised,Math.ceil(5.8*p.length/p.beam))
  d.walk=x.walk==='无'?0:value(x.walk,'浅深',[37,90],9)
  if(job.live)roll=stream('transom')
  d.crest=value(x.crest,'低中高',[12,48,91],8)
  d.wings=value(x.wings,'平翘耸',[6,46,89],7)
  d.guns=e.guns??'无单双'.indexOf(x.guns)
  d.ports=e.ports??Math.round(jitter(p.length/4.25,1))
  d.battery=/无甲板炮|不要甲板炮|不装甲板炮/.test(prompt)?0:clip(Math.round(jitter(3+mass*.55,1)),1,4)
  d.outfit=role??(d.guns?'war':'none')
  d.cargo=trade?2:scout?1:0
  d.stacks=/轻载|少量货|一层货/.test(prompt)?1:/满载|满舱|装满|三层货/.test(prompt)?3:clip(1+size,1,3)
  d.tender=/大型小艇|大号勘探艇/.test(prompt)?112:/小号勘探艇|小型勘探艇/.test(prompt)?76:Math.round(jitter(97,12))
  if(/空载|清空货物|不要货物|无货|不装货|不带货/.test(prompt)){d.cargo=0;if(trade)d.outfit='none'}
  if(/配备勘探艇|带小艇|附带勘探艇|带有小艇|加装勘探艇/.test(prompt))d.outfit='scout'
  if(/配备吊杆|加装吊杆|加装货吊/.test(prompt))d.outfit='trade'
  if(/(?:不[要带挂]?|去掉|无|取消|移除)(?:舷外|随船)?(?:甲板装备|甲板设备|附加装备|小艇|勘探艇|勘察艇|吊架|吊杆|甲板吊机)|仅船壳/.test(prompt))d.outfit='none'
  if(job.live)roll=stream('rig')
  const count=mastCount(x)
  const forms=Array.from({length:count},(_,i)=>decodeSail(x['s'+i]))
  const longitudinal=k=>['lateen','gaff','lug'].includes(k)
  const lo=clip(jitter(count>3?12:count===3?17:30,2.3),d.cabin?14:10,35)
  const hi=jitter(count===2?69:count>=4?80:76,2.3)
  const targets=Array.from({length:count},(_,i)=>count===1?49:lo+(hi-lo)*i/(count-1)+
    (i&&i<count-1?jitter(i/(count-1)<.55?-2.1:0,1.45):0))
  const rank=targets.map((x,i)=>Math.abs(x-46)+(longitudinal(forms[i])?23:0))
  const main=rank.indexOf(Math.min(...rank))
  const tall=value(x.height,'矮中高',[73,91,106],5)
  const width=value(x.span,'窄中阔',[.86,.99,1.14],.04)
  const rake=jitter(x.stem==='尖'?4:1,1.8)
  r.masts=targets.map((pos,i)=>{
    if(job.live)roll=stream('mast'+i)
    const kind=forms[i]
    const spacing=i?pos-targets[i-1]:Infinity
    const reach=pos>targets[main]?1:.89
    const factor=i===main?1:clip(jitter((1-.0056*Math.abs(targets[main]-pos))*reach,.04),.46,.92)
    let w=width*(count>3?36:40)*(.54+.46*factor)
    let rise=tall*factor
    if(longitudinal(kind)){
      const next=i+1<count?targets[i+1]-pos:Infinity
      // A gaff reaches aft of its own mast. A lateen yard straddles its
      // station. Shorten crowded topmasts rather than stretching the sail
      // into a narrow ribbon. Aft-most sails have the stern overhang free.
      const space=kind==='lateen'?Math.min(spacing,next):spacing
      w=width*Math.min(52,space*.97,i?50:count>2?30:41)
      const projected=kind==='lateen'?Math.min(w,space*.92):
        Math.min(w,Math.max(6,spacing-1.75)*.8)
      rise=Math.min(rise,Math.max(39,projected*(kind==='lateen'?3.0:3.35)))
    }
    return makeMast(pos,rise,kind,w,rake+jitter(0,1))
  })
  fairMastheads(p)
  if(job.live)roll=stream('wind')
  r.flags=e.flags??(d.decor===2?2:1)
  r.yaw=jitter(25,6)
  r.puff=jitter(84,16)
  r.jib=e.jib??({无:0,单:1,双:2,方:0})[x.jib]
  r.sprit=+(x.jib==='方')
  if(!count||e.sail==='bare'||/不要额外的帆|只有主帆|只要主帆/.test(prompt)){r.jib=0;r.sprit=0}
  if(single)rigInstructions(p,prompt)
  if(job.live)roll=stream('dye')
  const paint=colors(Math.floor(roll()*5))
  paint.sail=e.cloth??cloth[x.cloth]
  paint.trim=e.trim??rail[x.paint]
  paint.wood=e.wood??woods[Math.floor(roll()*woods.length)]
  paint.gilt=e.gilt??metal[Math.floor(roll()*metal.length)]
  paint.ink=e.ink??(x.cloth==='白'||x.cloth==='米'||x.cloth==='灰'?paint.trim:paint.sail)
  paint.emblem='素星日锚翼月花盾'.indexOf(x.symbol)
  paint.border='素线菱条'.indexOf(x.edge)
  p.paint=paint
  if(locks.hull){p.hull=structuredClone(current.hull);p.seed=current.seed}
  for(const key of ['deck','rig','paint'])if(locks[key])p[key]=structuredClone(current[key])
  return normalize(p)
}
