import {details} from './features.js'
import {oarSpelling} from './rowing.js'
import {random,mix} from '../mesh.js'
import {clip,makeMast,colors,normalize,plain,digest} from './schema.js'
import {inferBrief,parse} from './brief.js'

export const examples=[
  ['岛间信使','一艘在岛屿间送急信的双桅快船，船身细长，低尾楼，三角帆，不装炮。'],
  ['王室护航','国王的四桅战舰，三层横帆，双层炮，高尾楼像金色宫殿，深蓝船身，主帆上有太阳。'],
  ['东方商旅','东亚海上丝路的宽体商船，三桅，朱红色硬帆，装满货物，不带炮。'],
  ['夜航私掠','一艘在夜里伏击商队的海盗船，黑帆，斜桁纵帆，红旗，单层炮。'],
  ['北海长船','一艘细长的北欧维京船，木雕龙首，单桅方帆，红色帆布，舷侧挂圆盾，十对船桨。'],
  ['沿岸渔舟','带遮阳篷的沿海小渔船，单桅纵帆，白帆，低尾楼，朴素，没有武装。']
]
export function analyze(prompt='',answer='',intent){
  const explicit=parse(prompt),hint=parse(answer)
  const natural=inferBrief(prompt)
  const inferred=inferBrief(answer)
  // Infer continuous functional properties of a role instead of assigning
  // the user a particular ship. User-specified details retain priority.
  const role=intent?.name
  const activity=role&&inferBrief(({传信快船:'传信快船 快艇 轻便',海盗船:'海盗船 私掠',中式帆船:'中式 帆船 海贸'})[role]||role)
  const axes={}
  for(const k of Object.keys(natural)){
    const w=answer?(prompt?(.58-.44*Math.abs(natural[k])):.8):0
    const guess=mix(natural[k],inferred[k],w)
    const weight=activity?clip(.79+Math.min(.09,intent.margin*.09)-Math.abs(natural[k])*.58,.18,.9):0
    axes[k]=activity?mix(guess,activity[k],weight):guess
  }
  return {explicit,hint,axes}
}
function distribute(count,span,centre,r){
  if(!count)return []
  if(count===1)return [clip(centre+12*r()-6,38,66)]
  const l=clip(centre-span/2,9,90-14*(count-1))
  const actual=clip(span,14*(count-1),90-l)
  const spare=actual-14*(count-1)
  const gaps=Array.from({length:count-1},()=>.54+.92*r())
  const sum=gaps.reduce((a,b)=>a+b,0)
  const positions=[l]
  for(const g of gaps)positions.push(positions.at(-1)+14+spare*g/sum)
  return positions
}
function defaultTier(height,size,r){
  return clip(Math.round(height/36+.3+size*.45+(r()-.5)*.96),1,4)
}
export function design({prompt='',answer='',intent,reference=null,seed=2026,variation=0,locks={},current=plain(),live=false}={}){
  prompt=oarSpelling(prompt)
  const plan=plain()
  // In a live reader answer only the first four fields condition the hull.
  // Later fields are local instructions, not new sources of hull variation.
  const structure=live?answer.split('\n').slice(0,4).join('\n'):answer
  const {explicit:e,hint,axes:z}=analyze(prompt,structure,intent)
  const q=live&&answer?parse(answer):hint
  if(live&&answer&&!reference?.valid){
    for(const k of ['size','width','aft','masts','sail','cloth','trim','guns','decor'])e[k]??=q[k]
  }
  const signature=digest(prompt+' '+(live?'':answer)+(reference?.signature??''))
  const r=random((seed^signature^Math.imul(variation+1,0xc9721f39))>>>0)
  const rand=(a,b)=>a+(b-a)*r()
  const j=(amount)=>rand(-amount,amount)
  const pick=a=>a[Math.floor(r()*a.length)]
  const soft=(v,n=.21)=>clip(v+j(n),-1,1)
  const rough=variation===0?.45:1
  let speed=soft(z.speed,.31*rough)
  let hold=soft(z.hold,.36*rough)
  let size=soft(z.size,.42*rough)
  const force=soft(z.combat,.28*rough)
  const richness=soft(z.ornate,.34*rough)
  const reach=soft(z.reach,.31*rough)
  const night=soft(z.stealth,.3*rough)
  const foreaft=soft(z.foreaft,.57*rough)
  if(e.width==='slim'){speed=.97;hold=Math.min(hold,-.3)}
  if(e.width==='wide'){speed=-.73;hold=.97}
  if(e.size)size=({small:-.93,giant:1,large:.68})[e.size]+j(.05)
  plan.seed=(seed+Math.imul(variation,0x9e3779b9))>>>0
  const length=32+size*14+reach*3.4+j(4.2)*rough
  const ratio=clip(3.78+speed*.97-hold*.57+j(.33)*rough,2.58,6.29)
  plan.length=e.length??(e.beam?e.beam*ratio:length)
  plan.beam=e.beam??(plan.length/ratio)
  const civilian=/商船|快递|运货|货船|渔船|运输船|运送|货运|传信|送信|送急信|fishing|cargo|trader/.test(prompt)&&!/护卫舰|战舰|炮舰|掠夺|袭击|海盗|伏击|海军/.test(prompt)
  plan.type=e.type??(civilian&&hold>.21?'fluyt':force>.35||richness>.49?'galleon':hold>.31?'fluyt':'caravel')
  const {hull:h,deck:d,rig:g}=plan
  h.peak=46+hold*4+speed*4+j(12)*rough
  h.stern=hold*24+richness*27-speed*43+j(31)
  h.entry=hold*62-speed*47+j(37)
  h.waist=hold*51-speed*47+j(45)
  h.tail=richness*43+force*29-speed*19+j(41)*rough
  h.bow=reach*31+force*21+hold*20+j(49)*rough
  h.mid=hold*36-speed*32+force*26+size*13+j(30)*rough
  h.round=hold*56-speed*49+j(35)
  h.draft=reach*32+hold*31-speed*33+j(27)*rough
  h.tuck=hold*34-size*19+j(43)
  h.rake=speed*46-hold*43+j(39)
  h.rocker=clip(speed*54-hold*65-size*24,-93,86)
  d.aft=18+richness*7+size*4+j(5)
  d.raised=15+richness*11+force*9+size*5+j(6)
  d.fore=15+force*4+reach*3+j(5)
  d.forward=Math.max(0,3+force*5+richness*4+reach*4+j(5))
  d.sprit=15+reach*4+speed*5+size*3+j(5)
  d.cargo=hold>0?Math.round(1+4*hold):r()<.6?1:0
  d.guns=e.guns??(civilian?0:force>.71?2:force>.17?1:force<-.23?0:q.guns??0)
  d.ports=e.ports??Math.round(4+plan.length*.112+force*2+j(1.7))
  d.decor=e.decor??(richness>.37?2:richness<-.3?0:1)
  d.gallery=d.raised<6?0:d.raised>24&&d.decor===2?2:1
  d.beak=e.beak??(d.decor===2?2:d.decor)
  const aft=e.aft??(intent?(richness>.54||force>.72?'high':size<-.33||speed>.58?'low':null):(answer?q.aft:null))
  if(aft==='low'||aft==='none'){
    d.raised=aft==='none'?0:rand(3,8);d.aft=rand(10,17);d.gallery=0
    h.tail=rand(-76,-27)
  }else if(aft==='high'){
    d.raised=rand(28,43);d.aft=rand(21,34);d.gallery=2
    h.tail=rand(27,86)
  }
  if(e.fore!==undefined)d.forward=e.fore?rand(15,24):0
  const expected=2.43+size*(intent?1.2:.86)+reach*.37-foreaft*.36+j(.77)*rough
  const intended=clip(Math.round(expected),1,5)
  const suggested=!variation&&q.masts!==undefined?(intent?Math.round(mix(expected,q.masts,.16)):q.masts):null
  const count=clip(e.masts??suggested??intended,0,5)
  function sailPlan(){
    if(!variation&&intent){
      if(intent.name==='中式帆船')return 'lug'
      if(hold>.43||force>.48||foreaft<-.21)return count>2&&r()<.61?'mixed':'square'
      if(foreaft>.19||size<-.31||speed>.41)return q.sail==='gaff'||r()<.49?'gaff':'lateen'
      if(q.sail)return q.sail
    }
    if(!variation)return foreaft>.31?pick(['lateen','gaff']):foreaft<-.35||force>.53?'mixed':pick(['gaff','lateen','mixed','square','lug'])
    const options=[
      ['lateen',foreaft*.87+speed*.42-size*.49],
      ['gaff',foreaft*.95+speed*.69],
      ['mixed',-foreaft*.68+force*.68+reach*.65],
      ['square',-foreaft*.86+size*.47+force*.54],
      ['lug',hold*.77+foreaft*.17-.24]
    ]
    const total=options.reduce((a,[,s])=>a+Math.exp(s),0)
    let u=r()*total
    return options.find(([,s])=>(u-=Math.exp(s))<=0)?.[0]||'mixed'
  }
  const orient=e.sail??(variation===0&&!intent?q.sail:null)??sailPlan()
  const centre=48+(orient==='gaff'?8:0)+j(6)
  const span=count===2?rand(32,49):rand(58,76)
  const xs=distribute(count,span,centre,r)
  const primary=count<2?0:count===2?(orient==='gaff'?0:1):Math.floor((count-1)*.53)
  const high=/高桅|高耸的桅|高大的桅|桅杆.{0,3}高|高帆/.test(prompt)
  const low=/矮桅|短桅|低桅|桅杆.{0,3}矮/.test(prompt)
  const maxH=high?114:low?53:clip(83+speed*4+reach*7+richness*6+force*4+j(14),57,111)
  g.puff=98+j(40)
  g.yaw=rand(17,32)
  g.flags=e.flags??(richness<-.47?1:2)
  const lean=rand(-1,4)+speed*1.7
  g.masts=xs.map((x,i)=>{
    const h=maxH*(i===primary?1:(.91-.156*Math.abs(i-primary)/Math.max(1,count-2)+j(.099)))
    const tier=e.tiers??defaultTier(h,size,r)
    let form=orient
    if(orient==='mixed')form=i===0&&count>1?pick(['lateen','gaff']):'square'
    if(form==='square')form='square'+tier
    const width=(form==='lateen'?Math.min(58,102/count):form==='lug'?Math.min(55,73/count):form==='gaff'?Math.min(55,72/count):37)*(.62+.38*h/91)+j(4)
    return makeMast(x,h,form,width,lean+j(1.7))
  })
  g.jib=e.jib??(orient==='gaff'?count===1?2:1:orient==='mixed'&&reach+speed>0?1:0)
  g.sprit=orient==='mixed'&&hold>.22&&d.sprit>11?1:0
  if(e.sail==='bare'||e.masts===0||/不要额外的帆|只有主帆|只要主帆/.test(prompt)){g.jib=0;g.sprit=0}
  plan.paint=colors(night>.46?3:richness>.45?0:hold>.28?2:pick([0,1,2,4]))
  if(night>(intent ? .46 : .78))plan.paint.sail='#443e43'
  if(richness<-.42)plan.paint.emblem=0
  if(!reference&&answer&&(!intent||richness>.57&&night<.3)){
    if(q.cloth)plan.paint.sail=q.cloth
    if(q.trim)plan.paint.trim=q.trim
  }
  if(reference?.valid){
    applyImage(plan,reference,e,{variation,r,ratio})
    if(high||low){
      const ratio=maxH/Math.max(1,...g.masts.map(item=>item.h))
      for(const m of g.masts)m.h*=ratio
    }
  }
  details(plan,prompt,{r,richness,hold,explicit:e,variation,reference:reference?.valid,intent})
  // Keep an explicit edit authoritative even when a reference or style suggests otherwise.
  if(/浅吃水|吃水浅|浅水|浅滩/.test(prompt))h.draft=rand(-97,-75)
  if(/深吃水|吃水深|深龙骨/.test(prompt))h.draft=rand(65,96)
  if(/直龙骨|平龙骨|龙骨平直|平底|船底平坦|flat keel|flat.bottom/i.test(prompt))h.rocker=-100
  if(/弧形龙骨|弯龙骨|龙骨弯曲|船底弯曲|弧形船底|curved keel/i.test(prompt))h.rocker=100
  if(/高船舷|高舷|高干舷/.test(prompt))h.mid=rand(60,98)
  if(/低船舷|低舷|低干舷/.test(prompt))h.mid=rand(-98,-61)
  if(/尖头|尖艏|尖[削细]的船[首头]|尖锐|尖船头|船头尖/.test(prompt)){h.entry=-91;h.rake=75}
  if(/圆头|圆艏|钝头|钝艏|圆船头/.test(prompt)){h.entry=86;h.rake=-66}
  if(/翘头|船首上翘|船头上翘|高船首|高船头|首尾上翘/.test(prompt))h.bow=93
  if(/平甲板|无艏楼/.test(prompt))d.forward=0
  if(/尾楼后移|短尾楼/.test(prompt))d.aft=11
  if(/长尾楼/.test(prompt))d.aft=34
  if(/窄尾|收尾|尖尾/.test(prompt))h.stern=-99
  if(/宽尾|方尾/.test(prompt))h.stern=92
  if(/长艏斜桅|长船首斜桅|长斜桅/.test(prompt))d.sprit=29
  const color=plan.paint
  if(e.cloth)color.sail=e.cloth
  if(e.ink)color.ink=e.ink
  if(e.trim)color.trim=e.trim
  if(e.wood)color.wood=e.wood
  if(e.emblem!==undefined)color.emblem=e.emblem
  if(e.gilt)color.gilt=e.gilt
  else if(d.decor===0)color.gilt='#cf9963'
  if(/无炮|不装炮|不带炮/.test(prompt))d.guns=0
  const o=normalize(plan)
  // Pin entire groups. Hull locks include the seed & size as the decoder depends on them.
  const keys={hull:['type','hull','length','beam','seed'],deck:['deck'],rig:['rig'],paint:['paint'],size:['length','beam']}
  for(const [k,fields] of Object.entries(keys))if(locks[k])for(const key of fields)o[key]=structuredClone(current[key])
  return normalize(o)
}
function applyImage(p,img,e,{variation,r,ratio}){
  if(!img.valid)return
  const {deck:d,hull:h,rig:g}=p
  const delta=()=>variation?(r()-.5)*2:0
  if(!e.type)p.type=img.form
  if(!e.length&&!e.size)p.length=img.length+delta()*4.8
  if(!e.beam)p.beam=p.length/(e.width?ratio:img.aspect+.23*delta())
  if(e.guns===undefined)d.guns=img.guns
  if(e.decor===undefined)d.decor=img.ornate
  if(!e.aft){d.raised=img.raised+delta()*7;d.aft=img.aft+delta()*4;d.gallery=d.raised>25?2:d.raised>8?1:0;h.tail=img.tail*.42}
  if(e.fore===undefined){d.forward=img.forward;d.fore=img.fore;h.bow=img.bow}
  h.mid=img.mid+delta()*17;h.draft=img.draft+delta()*24
  h.entry=img.entry+delta()*32;h.stern=img.stern+delta()*31
  h.rocker=img.rocker+delta()*22;h.rake=img.rake+delta()*17
  d.sprit=img.sprit+delta()*3
  if(e.masts===undefined||e.masts===img.masts.length){
    g.masts=img.masts.map((m,i)=>{
      let kind=e.sail||m.sail
      if(kind==='mixed')kind=i?'square2':'lateen'
      if(kind==='square'||(kind.startsWith('square')&&e.tiers))kind='square'+(e.tiers||2)
      return makeMast(m.x+delta()*2.5,m.h+delta()*8,kind,m.w+delta()*4,m.rake)
    })
    if(e.jib===undefined)g.jib=0
    g.sprit=0
    if(g.masts.some(m=>m.sail.startsWith('square')))g.yaw=38+delta()*8
  }
  if(img.trim)p.paint.trim=img.trim
  if(img.sail)p.paint.sail=img.sail
  if(img.ink)p.paint.ink=img.ink
  p.paint.emblem=img.emblem
}
