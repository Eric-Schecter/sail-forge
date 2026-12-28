import {parse} from '../design/brief.js'
import {oarRequest} from '../design/rowing.js'
import {rigInstructions} from '../design/features.js'
import {fitQuarter} from './quarter-fit.js'
import {random,mix} from '../mesh.js'
import {digest,makeMast,clip} from './schema.js'

// Naval role and visual tradition are separate. A republic's gun galley,
// an Ottoman dispatch galley and a French parade galley share no livery.
const name=/加[莱雷来](?:赛|塞|瑟|斯|萨)(?:斯|型|式)?|加利亚斯|加里亚斯|加里赛|加利赛|\b(?:gal{1,2}eass(?:es)?|gal{1,2}eas|galeazz[ae]|galeasse|galeaza|mavna)\b/
const place=/奥斯曼|鄂图曼|鄂圖曼|奧斯曼|土耳其|苏丹|苏莱曼|伊斯坦布尔|君士坦丁堡|金角湾|\b(?:ottoman|osmanli|turkish|sultan|istanbul|turkiye|turkey)\b/
const cannon=/火炮|大炮|炮门|炮位|炮塔|炮列|重炮|炮舰|炮战|炮甲板|炮台|炮口|武装|火力|火器|炮船|炮艇|炮击|炮火|炮轰|轰击|铁球|投射弹丸|cannons?|\bguns?\b|artillery|broadside/
const mass=/厚重|重装|重型|重武装|重炮|坚厚|宽厚|宽阔|坚固|庞大|大型|城堡|堡垒|要塞|坚船|高舷|宽体|肥厚|高大|巨型|巨舰|巨船|巨大的|broad|large|massive|heavy|fortress/
const sweeps=/桨|划手|划水|划行|划船|划动|摇橹|橹手|排排坐|向后拨水|人力|鼓点|\boars?\b|rowed|rowers|galleys?|加[莱雷](?:战|式|型)?船/
const sea=/加[莱雷]|地中海|热那亚|威尼斯|马赛|克里特|爱琴海|勒班陀|亚得里亚|mediterranean|venetian|venice|galley/
const other=/维京|中式|东亚|北欧|古希腊|古罗马|三列桨|双列桨|福船|宝船|viking|longship|trireme|皇家加莱船|\bla\s*reale\b/
const negative='(?:不要|不带|不装|不设|别加|去掉|取消|无|没有|移除|去除|禁止|免去|不用|不需要|without |no )'
const omit=(s,term)=>new RegExp(negative+'[^,，、。;；\\n]{0,6}(?:'+term+')').test(s)

export function fleetEvidence(s){
  const named=name.test(s)&&!omit(s,name.source)
  const ottoman=place.test(s)&&!omit(s,'奥斯曼|土耳其|ottoman')
  const weight=mass.test(s),guns=cannon.test(s),row=sweeps.test(s),basin=sea.test(s)||ottoman
  const cadence=/百人|鼓声|敲鼓|分坐两侧|两舷坐|水手.*发力|双手.*后推|借风.*人力|随鼓/.test(s)
  const hybrid=!other.test(s)&&(row||cadence)&&(weight&&guns||basin&&(weight||guns))
  return {named,ottoman,weight,guns,row,basin,hybrid,
    probe:named||ottoman||hybrid||basin&&guns&&/鼓|水手|重装|大型|重型/.test(s)}
}

export function fleetQuestions(f,view){
  const questions={}
  if(f.probe||view){
    questions.armament='文字中的船是否强调炮战、舰炮或重火力？'
    questions.mass='用户是否强调厚重结实的大船体、宽船或堡垒式高舷？'
    if(!f.named)questions.bank='这艘船是否兼用风帆和人力长桨推进？'
    if(!f.ottoman)questions.ottoman='这艘船是否明确属于奥斯曼苏丹或土耳其海军？'
  }
  return questions
}
export function fleetContext(f,view){
  const facts=[]
  if(f.named)facts.push('加莱赛船 Galleass 是重型桨帆炮舰，注重宽厚船身、高艉楼、舷炮和成排长桨；区别于狭长的加莱快船。')
  if(f.ottoman)facts.push('这里的帝国指奥斯曼，采用新月、深绿漆木与象牙色帆的美术方向。')
  if(view)facts.push('斜后方照片测得深色高艉、分层横帆和彩绘舷侧。被遮挡的桅杆数是估计值。')
  else if(f.named&&f.ottoman)facts.push('本项目中此型默认以三桅分层横帆表现。')
  return facts
}

export function sharedOrders(s){
  // A local order for the first mast is neither an instruction to remove
  // the others nor an instruction to change every other sail.
  const general=s.replace(/(?:第[一二三四五1-5]|[主前后首艏尾艉中])桅(?!杆?数量)[^,，、。;；\n]*/g,'')
  const e=parse(s)
  if(general!==s){
    const shared=parse(general)
    e.masts=parse(s.replace(/第[一二三四五1-5]桅/g,'该桅')).masts
    e.sail=shared.sail
    e.tiers=shared.tiers
  }
  return e
}

export function fleetOrder(s,options){
  const f=fleetEvidence(s),view=options.reference?.quarter
  const v=options.intent?.identity?.votes||{}
  if(!view&&!f.probe)return
  const e=sharedOrders(s),order=oarRequest(s)
  const row=order.pairs!==0&&(order.requested||options.intent?.drive?.rowing||(f.row||/鼓|划|发力|人力|水手|船员|推水|拨水/.test(s))&&(v.rowed>.45||v.bank>.46))
  const armed=e.guns!==0&&(f.guns||v.armament>.54)
  const weight=f.weight||v.mass>.54
  const different=e.type||omit(s,name.source)||other.test(s)
  const narrow=/轻型|轻巧|轻装|轻快|快艇|轻便|轻盈|light galley/.test(s)
  const fortress=f.basin&&/重型|重装|厚重|城堡|堡垒|要塞|heavy|fortress/.test(s)
  const combined=!narrow&&row&&(fortress||armed&&weight&&(f.guns||f.weight&&v.armament>.65))
  const battery=!different&&(f.named||combined||view&&!narrow&&!/加[莱雷]船|galley\b/.test(s))
  const regional=f.ottoman||v.ottoman>1&&/博斯普鲁斯|新月|禁卫军|帕夏|安纳托利亚/.test(s)
  const livery=regional||!!view&&!/威尼斯|西班牙|法国|马耳他|venetian|french|spanish/.test(s)
  if(!battery&&!livery)return
  return {battery:!!battery,livery:!!livery,regional,view,e,order,v,s}
}

// Give the token decoder the design envelope *before* it emits its first
// field. A singleton is an explicit construction constraint, not a model
// prediction. Keep the raw purpose scores and the allowed words for audit.
export const singleTier=s=>/[单一1](?:层|排|列)(?:重|大|火|船|侧舷|甲板|舷)?炮|single (?:row|deck)/i.test(s)
export function fleetLimits(s,reference,votes){
  const order=fleetOrder(s,{reference,intent:{identity:{votes}}})
  if(!order?.battery)return
  const {e,livery,view}=order
  const allow={}
  if(e.guns!==0&&!/贸易|贩运|运输|使节|侦察|探险|商船|货船|merchant|transport/.test(s)){
    allow.用途=/王室|皇家|御座|旗舰|flagship/.test(s)?['战舰','皇家旗舰']:['战舰']
  }
  allow.武装=e.guns===0?['无炮']:e.guns===2?['双层炮']:singleTier(s)?['单层炮']:['单层炮','双层炮']
  allow.船身=e.width==='slim'?['细长']:e.width==='wide'?['宽大']:['适中','宽大']
  allow.船尾=e.aft==='low'||e.aft==='none'?['低尾楼']:e.aft==='high'||view?.castle>32?['高尾楼']:['中尾楼','高尾楼']
  const size={small:'小型',giant:'巨型',large:'大型'}[e.size]
  if(size)allow.大小=[size]
  else if(!e.length)allow.大小=['中型','大型']
  const count=e.masts??(livery||view?view?.count??3:undefined)
  const label=['无桅','单桅','双桅','三桅','四桅','五桅'][count]
  allow.桅杆=label?[label]:['双桅','三桅','四桅']
  const kind={square:'横帆',mixed:'混合帆',gaff:'纵帆',lateen:'三角帆',lug:'中式硬帆',bare:'无帆'}[e.sail]
  allow.主帆=count===0?['无帆']:kind?[kind]:livery||view?['横帆']:['横帆','混合帆','三角帆']
  if(livery&&!e.cloth)allow.帆布=['白帆','米色帆']
  if(livery&&!e.wood&&!e.trim)allow.船身颜色=['绿色']
  allow.装饰=e.decor===0?['朴素']:e.decor===2?['华丽']:['精致','华丽']
  return allow
}

// Only determine fields supported by a structural or stylistic decision.
// Start from the live CVAE design. No candidate mesh is selected here.
export function applyFleet(p,options,traits){
  const {battery,livery,view,s,e,order,v}=traits
  const {deck:d,rig:g,hull:h,paint:c}=p
  const {locks={}}=options
  const advice=parse(options.answer)
  const limits=options.intent?.identity?.limits
  const favouredRig=!livery&&!view&&limits?advice.sail:null
  const rng=random((p.seed^digest(s)^0xa5329c2b)>>>0)
  const roll=(a,b)=>mix(a,b,rng())
  const pick=(a,b)=>Math.round(roll(a,b))
  const span=clip((v.mass??0)*.1,-.15,.16)
  const fire=clip(v.armament??0,-1,2)
  const height=e.aft==='none'?0:e.aft==='low'?pick(12,18):e.aft==='high'?pick(38,44):
    view?view.castle:pick(33,40)+(advice.aft==='high'?3:0)
  if(battery&&!locks.hull){
    delete p.role
    p.type='galleon'
    if(!locks.size){
      const size=e.size??(limits?advice.size:undefined)
      const scale=size==='small'?roll(26,38):size==='giant'?roll(59,67):size==='large'?roll(48,58):view?view.length:roll(41,56)
      const ratio=e.width==='wide'?roll(2.86,3.24):e.width==='slim'?roll(4.42,5.06):
        view?view.aspect:roll(3.37,3.98)-span+(advice.width==='wide'?-.06:0)
      p.length=e.length??(e.beam?clip(e.beam*ratio,12,68):scale)
      p.beam=e.beam??p.length/ratio
    }
    h.peak=pick(40,51)
    h.waist=pick(34,80)
    h.round=pick(33,82)
    if(!/尖尾|窄尾|收尾/.test(s))h.stern=view?view.stern:pick(58,99)
    if(!/圆头|尖头|尖艏/.test(s))h.entry=pick(5,58)
    if(!/低舷|低干舷|干舷低/.test(s))h.mid=pick(26,77)
    h.tail=e.aft==='low'||e.aft==='none'?pick(0,19):pick(29,67)
    if(!/翘头|高艏|高船头/.test(s))h.bow=pick(-10,34)
    if(!/吃水|浅水|浅滩/.test(s))h.draft=pick(2,46)
    h.rocker=pick(-46,2);h.rake=pick(-34,5)
  }
  if(battery&&!locks.deck){
    // Separate gun and rowing decks share the actual aftercastle limits.
    d.bulwark=view?view.wall:pick(51,87)+Math.round(4*fire)
    d.sweepSpan=/短桨|短划桨/.test(s)?22:/长桨|大长桨/.test(s)?36:Math.round(28+d.bulwark*.064+(view?clip((view.bankScale-1)*18,-2,3):0))
    if(view?.left===false)d.portView=1
    d.raised=height
    d.aft=height?pick(19,26):12
    d.forward=e.fore===0?0:e.fore?pick(15,22):pick(6,13)
    d.fore=pick(11,16)
    d.gallery=height?omit(s,'尾廊|走廊')?0:height>24?2:1:0
    d.crest=pick(38,86);d.walk=pick(36,85);d.wings=pick(21,71)
    d.cabin=/飞檐/.test(s)?2:/华盖|遮阳篷/.test(s)?3:/拱顶舱/.test(s)?1:0
    d.decor=e.decor??(limits&&advice.decor===2?2:limits&&options.answer?.includes('装饰：精致')?1:livery?2:pick(1,2))
    d.sprit=/长斜桅|长艏斜桅/.test(s)?19:pick(4,10)
    d.guns=e.guns===0?0:e.guns===2?2:singleTier(s)?1:limits&&advice.guns?advice.guns:e.guns??(fire>1.15?2:1)
    d.ports=e.ports??Math.round(clip(p.length/5.55+roll(-1,1)+fire*.52,6,14))
    d.outfit=d.guns?'war':'none';d.battery=d.guns?pick(1,2):0
    d.shields=0
    if(!/货物|货桶|货舱/.test(s))d.cargo=0
    d.beak=e.beak??(/龙首|龙头|dragon/.test(s)?3:0)
    d.lanterns=omit(s,'灯|lantern')||!height||!d.gallery?0:/单灯|一盏/.test(s)?1:/双灯|两盏/.test(s)?2:3
    const run=p.length*(.965-.01*(d.aft+d.fore))
    d.oars=order.pairs??Math.round(clip(run/roll(1.06,1.38),8,28))
    if(view&&order.pairs==null)d.oars=Math.round(clip(d.oars*view.bankScale,8,28))
  }
  if(battery&&!locks.rig){
    const count=e.masts??view?.count??(!livery&&limits?advice.masts??3:3)
    const low=/短桅|低桅|矮桅/.test(s),high=/长桅|高桅/.test(s)
    const tall=high?109:low?60:view?view.height:pick(75,86)
    const aft=pick(14,21),fore=pick(75,84)
    const offset=roll(-.065,.06)
    g.masts=Array.from({length:count},(_,i)=>{
      const u=count===1?.5:i/(count-1)
      const station=count===1?pick(45,55):mix(aft,fore,u)+4*u*(1-u)*offset*100
      const scale=1-(u<.5?roll(.29,.36):roll(.103,.17))*Math.abs(2*u-1)
      const requested=e.sail??favouredRig??'square'
      const kind=requested==='mixed'?i?'square':'lateen':requested
      const tiers=e.tiers??(view?.tiers||(count===3&&i===1&&rng()<.28&&!livery?3:2))
      const width=(count<=2?roll(46,55):count===3?roll(35,41):roll(107,128)/count)*(1-.12*Math.abs(2*u-1))
      return makeMast(station,tall*scale,kind==='square'?'square'+tiers:kind,
        width*(view?.widthScale||1),pick(-1,3))
    })
    g.yaw=view?view.yaw:pick(6,18)
    g.flags=e.flags??2;g.jib=e.jib??0;g.sprit=0;g.puff=pick(74,115)
    if(view&&!locks.hull&&!locks.deck&&!e.aft&&!low&&!high&&
        !/桅高|桅杆高度|桅杆高|桅杆低|翘尾|平尾|尾楼|艉楼|短帆|高帆|低帆|高艉|低艉/.test(s)){
      fitQuarter(p,view)
    }
    rigInstructions(p,s)
  }
  if(!locks.paint&&(livery||battery)){
    const bare=omit(s,'纹章|徽记|新月|月牙|图案|星月|emblem|crescent')||/素帆|纯色帆|空白帆|plain sails?/.test(s)||e.emblem===0&&!/新月|月牙|星月|crescent/.test(s)
    c.index=0
    if(livery){
      c.trim=e.trim??view?.trim??['#0f4336','#0e422a','#0c482e'][pick(0,2)]
      c.wood=e.wood??view?.wood??['#163e31','#0c3829','#1a3b2b'][pick(0,2)]
      c.ink=e.ink??'#11724b'
      c.gilt=e.gilt??'#d6ad5c'
      c.sail=e.cloth??view?.linen??(limits&&advice.cloth?(options.answer?.includes('米色帆')?'#eee1c4':'#f7f1e7'):
        ['#f2e8d2','#f8f1df','#e9e2cf'][pick(0,2)])
    }else{
      c.trim=e.trim??'#782a24';c.wood=e.wood??'#784425'
      c.sail=e.cloth??'#f1dfb7';c.ink=e.ink??'#983328'
    }
    c.border=bare?0:1
    c.emblem=(bare||view&&!view.pattern&&!/新月|月牙|星月|crescent/.test(s))?0:/双狮盾/.test(s)?8:/罗盘/.test(s)?1:/太阳|日轮/.test(s)?2:
      /新月|月牙|星月|crescent/.test(s)||livery?9:e.emblem??3
  }
  return p
}
