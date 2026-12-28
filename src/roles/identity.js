import {parse} from '../design/brief.js'
import {oarRequest,oarSpelling,fittedPairs} from '../design/rowing.js'
import {rigInstructions} from '../design/features.js'
import {random,mix} from '../mesh.js'
import {clip,digest,makeMast} from './schema.js'
import {fleetLimits,sharedOrders,fleetEvidence,fleetQuestions,fleetContext,fleetOrder,applyFleet} from './arsenal.js'

// A name can establish a tradition, never lengths, mast locations or meshes.
// Keep the class, ceremonial use, heraldry and woodcarving independent.
const folded=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/萊/g,'莱').replace(/賽/g,'赛').replace(/奧/g,'奥').replace(/艦/g,'舰')
const title=/\bla\s*reale\b|皇家加[莱雷]船|加莱皇家号|皇家加莱号|雷亚尔号|雷阿尔号/
const Mediterranean=/加[莱雷](?!昂|恩)(?:式|型|桨帆|帆桨|桨|战|军|快|长|帆)?[船舰艇号]|加[莱雷](?:$|[，,。\s])|加莱式|\b(?:galleys?|galeres?|galeras?|galea)\b/
const basin=/地中海|热那亚|威尼斯|马赛|法兰西|法国|奥斯曼|马耳他|西班牙|mediterranean|venice|marseille|venetian/
const ceremony=/皇家|王家|御驾|皇室|王室|王权|国王|君主|御座|女王|苏丹|太阳王|路易十[四五]|royal|du roi|sun king|king.s|regal/
const blazon=/王冠|纹章|紋章|家徽|王徽|盾徽|百合徽|coat of arms|herald|armoiries|blazon/
const victory=/胜利女神|有翼女神|持矛女神|翼神像|winged victory/
const carving=/浮雕|雕刻|雕花|卷草|鎏金|镀金|镂雕|金饰|雕饰|reliefs?|carv(?:ed|ing)|gilded|ornate/
const ram=/冲角|撞角|长(?:艏|船首|船头)(?!的?斜桅|的?帆)|eperon|\bram\b/
const opposed=/维京|中式|东亚|北欧|古希腊|三列桨|双列桨|明轮|帆板|福船|宝船|viking|longship|trireme/
const clues=/桨|划手|划水|长船|向后拨水|狭长|细长|双排|两侧坐|两舷坐|两边坐|拉丁帆|三角帆|排排坐|划行|\boars?\b|\browers?\b|lateen/
const inquiry=/皇|王|帝|主君|陛下|元首|御|仪仗|权威|授勋|加冕|登基|君临|宫廷|宫殿|华盖|华贵|尊贵|勋章|百合|太阳神|荣耀|盛典|巡幸|出巡|礼遇|礼仪|贵族|礼船|祭典|徽记|ceremon|crown|coronation|pomp/
const negative='(?:不要|没有|取消|移除|不用|不加|不带|不装|去掉|去除|无|别加|不需要|避免|without |no )'
const omit=(s,terms)=>new RegExp(negative+'(?:(?!保留|但是|改成|加上|换成|只要|只留|仍要)[^,，、。;；\\n]){0,7}(?:'+terms+')').test(s)
function signals(raw){
  const s=folded(oarSpelling(raw))
  const named=title.test(s),galley=named||Mediterranean.test(s)
  const place=basin.test(s),regal=named||ceremony.test(s)
  const court=regal||inquiry.test(s)
  const heraldic=blazon.test(s),carved=carving.test(s),spur=ram.test(s)
  const fleet=fleetEvidence(s)
  const consider=galley||heraldic||carved||spur||court||victory.test(s)||place&&clues.test(s)||fleet.probe
  return {s,named,galley,place,regal,court,heraldic,carved,spur,consider,fleet}
}

// Ask the resident language model for independent yes/no logits. A single
// choice between a royal flagship and a rowed ship loses one of the two.
export function readIdentity(prompt,reference){
  const signal=signals(prompt)
  const observed=reference?.marine
  const quarter=reference?.quarter
  if(!signal.consider&&!observed&&!quarter)return
  return async(ask,report)=>{
    const facts=fleetContext(signal.fleet,quarter)
    if(signal.named){
      facts.push('法国王室仪仗用的加莱桨帆船，船身狭长，有长冲角、双桅拉丁三角帆、金色浮雕尾廊和皇家盾徽。')
      if(!observed&&!parse(signal.s).cloth)facts.push('本项目的美术风格偏好金黄色帆布。')
    }
    else if(signal.galley&&!signal.fleet.hybrid&&!signal.fleet.named)facts.push('加莱船是细长低舷、带前伸冲角、长桨和拉丁三角帆的桨帆船。')
    if(observed){
      const [r,g,b]=observed.dye
      facts.push('图像测得前伸的细长船首和'+reference.masts.length+'面斜挂三角帆。'+
        (r>b*1.5&&g>b*1.4?'帆布偏金黄。':'')+(reference.emblem===8?'帆面内有红色徽记。':''))
    }
    const votes={}
    if(prompt){
      report(signal.fleet.probe||quarter?'核对船体、划桨、火力与地区特征':'核对推进方式、帆装与仪仗装饰')
      const questions={galley:'这段话是否在描述地中海式加莱桨帆船？',
        court:'文字是否表达了王权、君王或王室的尊贵身份？',
        device:'如果为船帆设计图案，用户想在上面用皇家纹章表示君主身份吗？',
        stern:'是否要求在船尾布置华丽的雕刻装饰？'}
      if(!signal.galley)questions.rowed='这段描述是否提及船桨、桨手、划手或划船？'
      Object.assign(questions,fleetQuestions(signal.fleet,quarter))
      for(const [k,q] of Object.entries(questions)){
        votes[k]=await ask('阅读文字，直接回答问题，用一个字，不要解释。\n'+prompt+'\n'+q+'回答是或否。')
      }
    }
    // The optional context is given to the regular reader only after the
    // votes. Never feed a retrieved fact back into its own evidence.
    const context=facts.length?'结构参考（服从用户的具体修改）：'+facts.join(''):''
    const limits=fleetLimits(signal.s,reference,votes)
    return limits?{votes,context,limits}:{votes,context}
  }
}

export function resolveIdentity({prompt='',reference,intent}){
  const {s,named,galley,place,regal,court,heraldic,carved,spur,consider,fleet}=signals(prompt)
  const image=reference?.marine
  if(!consider&&!image)return
  const e=sharedOrders(s),oars=oarRequest(s)
  const votes=intent?.identity?.votes??{}
  const explicitHull=e.type||opposed.test(s)||omit(s,'加莱船|加雷船|galley')
  // National affiliation alone gives no licence to infer Bourbon arms.
  const ceremonial=!fleet.ottoman&&!fleet.named&&(!/帝国|empire/.test(s)||regal)&&
    !omit(s,'(?:皇家|皇室|王室|贵族|王家|royal)(?!的?(?:纹章|徽|盾|图案|百合|旗| crest))')&&
    (regal||court&&votes.court>.46||image&&reference.emblem===8)
  const rowed=oars.requested||votes.rowed>.5||intent?.drive?.rowing
  const inferred=clues.test(s)&&(place||ceremonial||spur)&&
    (rowed&&(votes.galley>.26||spur||place&&(/桨帆|帆桨/.test(s)||votes.court>.8))||spur&&votes.galley>.3)
  const long=!explicitHull&&!!(galley||image||inferred||ceremonial&&place&&/桨帆|帆桨/.test(s))
  const plain=e.decor===0&&!/plain sails?/.test(s)||omit(s,'装饰|金饰|ornament')
  const uncarved=omit(s,'浮雕|雕刻|雕饰|雕花|carvings?|reliefs?')
  const bare=/素帆|纯色|空白|无图案|plain sails?/.test(s)||e.emblem===0&&!heraldic||
    omit(s,'(?:纹章|图案|徽记|徽章|王徽|徽标|家徽|盾徽|百合|徽|crest|coat of arms|emblem)')
  const official=ceremonial&&(long||heraldic||carved||votes.device>.39||votes.stern>.44||
    court&&votes.court>.56&&rowed)
  const shield=!bare&&(heraldic||official||image&&reference.emblem===8)
  const relief=!plain&&!uncarved&&(carved||official||votes.stern>.5||
    long&&!ceremonial&&e.decor===2)
  if(!long&&!shield&&!relief&&!spur&&!victory.test(s))return
  return {long,named,ceremonial:!!ceremonial,shield:!!shield,relief:!!relief,plain,bare,
    ram:(long||spur)&&!omit(s,'(?:撞角|冲角|长艏|船首延伸|ram)'),image,e,oars,s,votes}
}

// Apply the strongest evidence for each component separately. Measurements
// govern the silhouette, the brief governs overrides, and seed controls
// missing dimensions. The CVAE still supplies the individual hull sections.
export function developIdentity(plan,options){
  const s=folded(oarSpelling(options.prompt??''))
  const fleet=fleetOrder(s,options)
  if(fleet?.battery)return applyFleet(plan,options,fleet)
  const base=developGalley(plan,options)
  if(fleet)return applyFleet(base,options,fleet)
  if(!options.locks?.paint&&/新月|月牙|星月|crescent/.test(s)&&!/新月湾/.test(s)){
    const bare=omit(s,'新月|月牙|星月|crescent|纹章|图案')||/素帆|纯色帆|plain sails?/.test(s)
    base.paint.emblem=bare?0:9
  }
  return base
}
function developGalley(plan,options){
  const style=resolveIdentity(options)
  if(!style)return plan
  const {e,s,long,named,ceremonial,relief,shield,plain,bare,image,oars,ram,votes}=style
  const {locks={},reference}=options
  // Only use the fields the reader has actually emitted so far. The
  // progressive builder calls this function with each prefix of the answer.
  const advice=parse(options.answer)
  const {deck:d,hull:h,rig:g,paint:p}=plan
  const r=random((plan.seed^digest(s)^0x7ff32aa1)>>>0)
  const between=(a,b)=>mix(a,b,r())
  const range=(a,b)=>Math.round(between(a,b))
  const depth=clip((votes.stern??0)*.12,-.13,.17)
  const royal=long&&ceremonial
  if(long&&!locks.hull){
    plan.type='caravel'
    if(!locks.size){
      let scale=e.size==='small'?between(22,30):e.size==='giant'?between(57,66):
        e.size==='large'?between(47,56):royal?between(41,52):between(30,46)
      let slender=e.width==='wide'?between(3.85,4.8):e.width==='slim'?between(6.2,6.57):
        image?reference.aspect:between(5.65,6.56)
      if(!image&&!e.size&&advice.size)scale=mix(scale,plan.length,.4)
      if(!image&&!e.width&&advice.width)slender=mix(slender,advice.width==='wide'?4.57:6.46,.27)
      plan.length=e.length??(e.beam?clip(slender*e.beam,12,68):image?reference.length:scale)
      plan.beam=e.beam??(plan.length/slender)
    }
    h.peak=mix(range(38,54),h.peak,.23)
    if(!/宽尾|方尾|尖尾|收尾|窄尾/.test(s))h.stern=royal?range(23,65):range(-24,42)
    h.waist=mix(range(-25,38),h.waist,.22)
    if(!/圆头|圆艏|钝头|尖头|尖艏|尖船头/.test(s)){h.entry=range(-85,-43);h.rake=range(47,89)}
    if(!e.aft)h.tail=range(11,38)
    if(!/翘头|高船[首头]|上翘/.test(s))h.bow=range(-41,12)
    if(!/[高低](?:船舷|舷|干舷)/.test(s))h.mid=range(-83,-49)
    if(!/吃水|浅滩|浅水|深龙骨/.test(s))h.draft=range(-67,-32)
    if(!/龙骨|平底|船底|keel/.test(s))h.rocker=range(-11,34)
  }
  const length=between(.87,1.13)
  const extension=image?clip(image.projection*80,15,57):(royal?44:31)*length
  const art=range(63,91)+depth*73+(advice.decor===2?5:advice.decor===0?-12:0)
  const canopy=/华盖|篷|天幕|canopy|dais/.test(s)
  if(!locks.deck){
    if(long){
      if(!e.aft){
        const height=royal?range(17,24):range(9,17)
        d.raised=!image&&advice.aft?mix(height,clip(d.raised,8,29),.26):height
        d.aft=royal?range(15,20):range(13,19)
        d.gallery=relief||royal?1:0
      }
      if(e.fore===undefined){d.forward=range(0,3);d.fore=range(9,15)}
      if(!/拱顶|飞檐|木屋|西式舱|圆顶舱/.test(s))d.cabin=canopy||royal&&!plain&&!image&&r()<.57?3:0
      if(omit(s,'(?:船舱|船篷|舱楼|华盖|顶篷|舱室)')||e.aft==='none'||/露天甲板|不挂华盖|不设华盖/.test(s))d.cabin=0
      d.guns=e.guns??0
      if(!/货物|货桶|载货|cargo/.test(s))d.cargo=0
      d.oars=oars.pairs??fittedPairs(plan,between(1.56,2.16))
      if(plain)d.decor=0
      else d.decor=relief?2:1
    }
    if(ram){
      d.ram=/短冲角|短撞角/.test(s)?range(12,19):/长冲角|长撞角|加长船首/.test(s)?range(49,56):Math.round(extension)
      d.sprit=clip(Math.round(d.ram*.65),3,31)
      if(e.beak===undefined&&!/龙[首头]|海蛇|dragon/.test(s))d.beak=plain?0:royal?4:relief?2:1
    }
    if(omit(s,'船首像|船头雕像|艏像|女神|figurehead'))d.beak=0
    else if(e.beak!==undefined)d.beak=e.beak
    else if(victory.test(s))d.beak=4
    else if(long&&/龙[首头]|海蛇|dragon/.test(s))d.beak=3
    if(relief){
      d.decor=2
      d.relief=clip(Math.round(art),29,100)
      if(ceremonial&&!omit(s,'纹章|徽章|百合|盾徽|王冠|crest|coat of arms'))d.coronet=1
      if(e.aft!=='none'&&!omit(s,'尾廊|尾楼')){
        d.raised=Math.max(d.raised,e.aft==='low'?8:13)
        d.gallery=Math.max(1,d.gallery)
        d.walk=range(23,81)
        d.crest=range(47,96)
        d.wings=range(22,90)
      }
    }
  }
  if(long&&!locks.rig){
    const measured=image?reference.masts:null
    const suggested=!royal&&advice.masts?clip(advice.masts,1,3):null
    const count=clip(e.masts??measured?.length??suggested??(royal?2:plan.length<35?1:r()<.82?2:3),0,5)
    const high=/高桅|高耸的桅|高帆/.test(s),low=/矮桅|短桅|低桅/.test(s)
    const peak=high?91:low?48:range(60,74)
    const aft=range(17,26),fore=range(53,66)
    g.sweep=range(67,97)
    g.tack=image&&!image.left?1:-1
    g.masts=Array.from({length:count},(_,i)=>{
      const last=i===count-1
      const measuredMast=measured?.length===count?measured[i]:null
      const station=count===1?range(44,53):count===2?(last?fore:aft):mix(12,82,i/(count-1))
      const height=peak*(last?1:between(.69,.87))
      const width=count===1?range(54,64):count===2?(last?range(55,64):range(32,45)):range(73,94)/count
      const kind=e.sail==='mixed'?(last?'square':'lateen'):e.sail??'lateen'
      return makeMast(measuredMast?.x??station,high||low?height:measuredMast?.h??height,
        kind==='square'?'square'+(e.tiers??2):kind,measuredMast?.w??width,range(-2,4))
    })
    g.puff=range(69,110)
    g.flags=e.flags??(royal?1:r()<.52?1:2)
    g.jib=count&&e.sail!=='bare'?e.jib??0:0
    g.sprit=0
    rigInstructions(plan,s)
  }
  if(!locks.paint){
    if(royal||long&&image){
      p.sail=e.cloth??(image?reference.sail:named||shield?['#efc451','#efd477','#f4ca5d'][range(0,2)]:'#ffe4af')
      p.trim=e.trim??(r()<.5?'#20283d':'#461f23')
      p.wood=e.wood??(r()<.5?'#6c3921':'#795034')
      p.ink=e.ink??(r()<.72?'#8c2027':'#234266')
      p.index=0
    }
    if(relief)p.gilt=e.gilt??'#ffd16a'
    if(bare||plain&&!/纹章|徽记|勋章|coat of arms/.test(s))p.emblem=0
    else if(shield)p.emblem=/罗盘|指南针|星徽/.test(s)?1:/日轮|太阳徽|太阳纹/.test(s)?2:8
    else if(long)p.emblem=e.emblem??0
  }
  return plan
}
