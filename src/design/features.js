import {parse} from './brief.js'
import {clip} from './schema.js'
import {fittedPairs,maxPairs,oarRequest} from './rowing.js'

const tierOf=(s,prior)=>'square'+(s.tiers||(+prior.at(-1)||2))
export function rigInstructions(plan,text){
  const list=plan.rig.masts
  if(!list.length)return
  const main=list.reduce((k,m,i)=>m.h>list[k].h?i:k,0)
  const phrases=text.split(/[，,。；;、\n]|(?=主桅|前桅|后桅|尾桅|艏桅|中桅|第[一二三四五12345]桅)/)
  for(const s of phrases){
    const explicit=s.match(/第([一二三四五12345])桅/)
    const i=explicit?(+explicit[1]||'〇一二三四五'.indexOf(explicit[1]))-1:
      /主桅/.test(s)?main:/前桅|艏桅|首桅/.test(s)?list.length-1:/后桅|尾桅|艉桅/.test(s)?0:/中桅/.test(s)?Math.floor(list.length/2):-1
    if(!list[i])continue
    const m=list[i],term=parse(s)
    if(term.sail&&term.sail!=='mixed')m.sail=term.sail==='square'?tierOf(term,m.sail):term.sail
    if(/高大|高耸|加高|更高|升高/.test(s))m.h+=18
    if(/矮|降低|变短/.test(s))m.h-=19
    if(/倾斜|后倾/.test(s))m.rake=8
    if(/前倾/.test(s))m.rake=-6
    if(/大帆|宽帆|加宽/.test(s))m.w+=12
  }
}
export function details(plan,prompt,{r,richness,hold,explicit:e,variation,reference,intent}){
  const role=intent?.name
  const {rig:g,hull:h,deck:d}=plan
  const norse=/维京|北欧长船|北欧战船|viking|longship/i.test(prompt)
  const eastern=/中式|中国|福船|明代|东方|飞檐|硬帆|宝船|东亚|郑和|戎克|junk|pagoda/i.test(prompt)
  const river=/渔船|摆渡|渡船|篷船|fishing|ferry/i.test(prompt)||role==='渡船'||role==='渔船'
  const palace=/宫殿|王室|皇室|华盖|皇家|国王|royal|palace/i.test(prompt)||role==='皇家旗舰'
  const weapons=/(无|不|不要|没|取消|去掉).{0,2}(盾|圆盾)/.test(prompt)
  const cabin=/(?:不|无|没|移除|取消).{0,3}(?:船舱|舱楼|舱室|顶篷|屋顶)|平甲板|露天甲板/.test(prompt)
  const order=oarRequest(prompt)
  // The independently ranked purpose is available from the first reader
  // event. Do not use a near-tie to add equipment to an unrelated brief.
  const inferred=intent?.drive?.rowing||role==='桨帆船'&&(intent.margin??1)>=.3&&!e.type
  const rowers=order.pairs!==0&&(norse||order.requested||inferred)
  const spacing=rowers?1.43+.47*r():0
  d.shields=!weapons&&(norse||/盾牌|圆盾|shields?/i.test(prompt))?1:0
  if(!reference){
    if(eastern)d.cabin=2
    else if(palace)d.cabin=1
    else if(river)d.cabin=variation&&r()<.4?0:3
    else if(variation)d.cabin=r()<.22?3:r()<.51?1:0
    else if(hold>.61||richness>.57)d.cabin=1
  }
  if(norse){
    if(e.beak===undefined)d.beak=3
    if(e.guns===undefined)d.guns=0
    d.cargo=0;d.sprit=3
    if(!e.aft){d.raised=0;d.aft=10;d.gallery=0}
    if(!e.fore){d.forward=0;d.fore=11}
    if(e.decor===undefined)d.decor=1
    if(!e.width&&!e.beam)plan.beam=plan.length/(5.4+.91*r())
    if(!e.type)plan.type='caravel'
    if(!reference&&e.masts===undefined)g.masts=[{x:49,h:62+15*r(),sail:e.sail&&e.sail!=='square'&&e.sail!=='mixed'?e.sail:'square1',w:46+9*r(),rake:1}]
    if(g.masts.length===1&&(!e.sail||e.sail==='square')){
      const m=g.masts[0]
      m.sail='square'+(e.tiers??1)
      if(!e.tiers){
        m.h=clip(m.h,47,64)
        m.w=clip(m.w+17,49,62)
        g.yaw=clip(g.yaw+7,23,35)
        if(e.emblem===undefined)plan.paint.emblem=0
      }
    }
    if(!e.jib){g.jib=0;g.sprit=0}
    if(!e.aft)h.tail=93
    h.stern=-88;h.entry=-56;h.mid=-48;h.bow=97;h.rake=-68
  }
  if(rowers&&!reference&&!norse&&!eastern&&!e.type&&(order.galley||inferred&&!order.requested)){
    // Leave a working waist for the banks of oars. Here e may already
    // contain reader suggestions, so protect the user's own dimensions.
    const user=parse(prompt)
    plan.type='caravel'
    if(!user.beam&&user.width!=='wide')plan.beam=plan.length/clip(4.5+.28*plan.length/plan.beam+.55*r(),5.35,6.52)
    h.mid=clip(h.mid-47,-93,-24)
    h.entry=clip(h.entry-39,-96,-32)
    h.draft=clip(h.draft-29,-89,-14)
    if(!user.aft){
      d.aft=clip(d.aft,12,19);d.raised=clip(d.raised,5,16)
      d.gallery=d.raised>11?1:0
      h.tail=clip(h.tail,-36,26)
    }
    if(user.fore===undefined){d.fore=clip(d.fore,9,14);d.forward=Math.min(d.forward,6)}
    if(user.guns===undefined)d.guns=0
    if(!/货物|货桶|载货/.test(prompt))d.cargo=0
    if(!palace&&!river)d.cabin=0
    if(!user.jib){g.jib=0;g.sprit=0}
    if(!/高桅|高耸的桅|高大的桅|桅杆.{0,3}高|高帆/.test(prompt)){
      for(const m of g.masts)m.h=Math.max(36,m.h*.79)
    }
  }
  if(rowers)d.oars=clip(Math.round(order.pairs??fittedPairs(plan,spacing)),0,maxPairs)
  if(/龙首|龙头|海蛇|dragon/i.test(prompt))d.beak=3
  if(/遮阳篷|遮阳棚|乌篷|船篷|布篷|雨篷|帆布棚|canopy/i.test(prompt))d.cabin=3
  if(/飞檐|中式舱|中式屋顶|亭阁|pagoda/i.test(prompt))d.cabin=2
  if(/拱顶|西式舱|圆顶舱|木屋|deckhouse/i.test(prompt))d.cabin=1
  if(cabin)d.cabin=0
  if(d.cabin){
    d.aft=Math.max(d.aft,17)
    if(!reference&&g.masts[0]&&g.masts[0].x<16)g.masts[0].x=16
  }
  if(eastern&&!e.sail&&!reference)for(const m of g.masts)m.sail='lug'
  if(eastern&&!e.jib&&!reference){g.jib=0;g.sprit=0}
  if(eastern&&!e.fore&&!reference)d.forward=Math.max(d.forward,6)
  if(/不.{0,2}头帆|无头帆|不.{0,2}艏帆|无艏帆/.test(prompt)){g.jib=0;g.sprit=0}
  rigInstructions(plan,prompt)
}
