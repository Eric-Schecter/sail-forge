import {random} from '../mesh.js'
import {clip,digest,makeMast} from './schema.js'

// A continuous set of alternatives to the centred family design. These
// changes precede construction, including the neural hull decoder.
export function vary(p,opts,e){
  const {hull:h,deck:d,rig:g,role}=p
  const {prompt='',locks={},variation=0,reference}=opts
  if(reference?.valid||(!variation&&!opts.wide)||!role)return
  const merchant=role==='trade',explorer=role==='scout',war=role==='war'
  const r=random(p.seed^digest(prompt+' / '+role+' / lines'))
  const f=(a,b)=>a+(b-a)*r()
  // Volume, height of the castles, and amount of sail need not covary.
  const volume=f(-1,1),castle=f(-1,1),canvas=f(-1,1)
  const canAdd=!locks.rig&&!e.sail&&!/第[一二三四五1-5]桅/.test(prompt)&&e.masts===undefined
  const extra=canAdd&&r()<.39
  if(!locks.hull){
    if(!locks.size){
      const ratio=p.length/p.beam
      if(!e.length&&!e.size&&!e.beam)p.length*=1+volume*.18+f(-.068,.068)
      if(!e.beam)p.beam=p.length/(e.width?ratio:clip(ratio*(1-volume*.12),merchant?2.52:explorer?3.93:3.08,merchant?3.42:explorer?5.6:4.46))
    }
    h.peak+=f(-8,8)
    h.round+=volume*34
    h.waist+=f(-38,38)+volume*15
    h.tuck+=f(-42,42)
    if(!e.aft)h.tail+=castle*39
    if(!/吃水|浅滩|浅水|深龙骨/.test(prompt))h.draft+=volume*29
    if(!/低干舷|高干舷|[高低]舷|[高低]船舷/.test(prompt))h.mid+=volume*23
  }
  if(!locks.deck){
    if(!e.aft&&!/长尾楼|短尾楼|尾楼后移/.test(prompt)){
      d.raised=clip((war?29:merchant?24:18)+castle*14+f(-2,2),10,45)
      d.aft=clip((extra?25:20)+castle*7+f(-4,4),14,33)
      d.gallery=d.raised>=27?2:1
    }
    if(!/飞檐|中式|华盖|宫殿|遮阳|敞篷|王室|露天|舱|平甲板/.test(prompt)){
      d.cabin=d.raised>16&&castle>.04?1:0
    }
    if(e.fore===undefined){
      d.fore=f(11,21)
      d.forward=clip(d.forward+f(-7,9),0,21)
    }
    if(!/长艏斜桅|长船首斜桅|长斜桅/.test(prompt))d.sprit=clip(d.sprit+f(-6,8),10,31)
    if(e.guns===undefined&&war)d.guns=volume<-.21?1:2
    if(!e.ports)d.ports=clip(d.ports+Math.round(volume*2),4,14)
    if(merchant&&!/载|舱|货物|层货/.test(prompt))d.stacks=volume>.43?3:volume<-.59?1:2
  }
  if(locks.rig||g.masts.length!==3||e.sail&&e.sail!=='mixed'&&e.sail!=='square')return
  const [mizzen,main,fore]=g.masts
  if(!/高桅|低桅|短桅|矮桅|桅杆|高帆/.test(prompt)){
    main.h=clip(main.h*(1+canvas*.191),57,118)
    fore.h=main.h*f(.69,.92)
    mizzen.h=main.h*f(.52,.76)
  }
  if(!e.tiers){
    main.sail='square'+clip(Math.round((merchant?2.42:2.95)+canvas*1.29),2,4)
    fore.sail='square'+clip(Math.round((merchant?1.89:2.33)+canvas*.94+f(-.48,.48)),1,3)
  }
  if(e.jib===undefined&&!/不要额外的帆|只有主帆|只要主帆/.test(prompt)){
    g.jib=explorer?(r()<.6?2:1):r()<(war?.61:.49)?0:r()<.73?1:2
    g.sprit=!g.jib&&d.sprit>11&&r()<.76?1:0
  }
  if(extra){
    mizzen.x=f(27,31)
    mizzen.w=f(21,29)
    main.x=f(49,53)
    fore.x=f(76,81)
    g.masts.unshift(makeMast(f(9,12),main.h*f(.39,.51),'lateen',f(16,22),f(0,4)))
  }else{
    mizzen.x=clip(d.aft*.68,12,19)
    main.x=f(39,48)
    fore.x=f(70,81)
  }
  g.yaw=f(15,37)
  main.w*=f(.87,1.15);fore.w*=f(.85,1.12)
}
