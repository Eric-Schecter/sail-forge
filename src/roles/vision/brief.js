import {editOrders} from '../mlp/edit-orders.js'
import {applyEditFields,proportions} from '../mlp/edit-plan.js'
import {applyOrders,changes} from '../mlp/predict.js'
import {appearance} from '../mlp/appearance.js'
import {weatherProfile} from '../mlp/style-plan.js'
import {applyConstraints} from '../mlp/retarget.js'
import {finishDesign} from '../archetypes/main.js'

// A preservation clause describes the photograph. Never give its colours,
// quantities or sail names to the text model as new targets.
export function imageInstructions(prompt){
  const keep=[],edit=[]
  for(const part of prompt.normalize('NFKC').trim().split(/[,。;!\n]|但是|同时|并且|不过|(?=只把|只将)|(?<=不变|照旧|原样)(?=把|将|换|改|加)/)){
    const s=part.trim()
    if(!s)continue
    const preserve=/不改|别改|别动|不要动|不要改|不用改|不要换|保持|维持|不变|照旧|原样|保留(?![零一二三四五两双\d])|(?:不要|别)(?:再)?加(?:装)?(?:火炮|炮|桨)|\b(?:keep|preserve|unchanged)\b/i
    if(preserve.test(s))keep.push(s)
    else edit.push(s)
  }
  return {text:edit.join('，'),keep:keep.join('，')}
}

// A confident recognition resists speculative changes. Explicit edits are
// applied separately and never have to beat a visual classification score.
function proposals(text,visual,command,{fields,confidence}){
  const {fixed:f,e}=command
  const relative=proportions(text)
  const gates={
    length:[/加长|缩短|长些|长一点|更长|更短|长一些|lengthen|shorten/i,!e.length&&!relative.length,'aspect'],
    beam:[/加宽|收窄|更宽|更窄|宽一点|细长|宽些|wider|narrower/i,!e.beam&&!relative.beam,'aspect'],
    height:[/桅.{0,5}[高低矮]|taller mast|shorter mast/i,!f.height&&!relative.height,'rig.height'],
    count:[/增桅|减桅|多桅|桅杆.{0,4}[多少]|more masts|fewer masts/i,e.masts==null,'rig.masts.length'],
    sail:[/帆型|帆形|帆装|rigging/i,!e.sail&&!e.tiers&&!/前桅|主桅|后桅|第.桅/.test(text),'rig.masts.0.sail'],
    cloth:[/帆.{0,5}色|色.{0,3}帆|sail colou?r/i,!f.cloth,'paint.sail'],
    rowing:[/桨|划船|划手|oars?|rowing/i,!f.oars,'rowing'],
    guns:[/炮|武装|武器|artillery|cannons?/i,!f.guns,'deck.guns'],
    outfit:[/货|商贸|运输|勘探|探险|cargo|scout/i,!f.use,'deck.outfit']
  }
  const accepted=[],y={...fields}
  for(const [key,[topic,implicit,path]] of Object.entries(gates)){
    const field=visual[path]
    const trust=field?.mask?field.confidence:0
    if(fields.source!==1||fields[key]==null||fields[key]==='keep'||!implicit||!topic.test(text)||
       !(confidence[key]>=.80+.17*trust))y[key]='keep'
    else accepted.push(key)
  }
  return {y,accepted}
}

function surface(p,text,cmd,decision){
  const {fixed:f,e}=cmd
  const style=structuredClone(p)
  // V4 can reshape a freely designed ship. For a photograph, take only
  // its surface treatment and ornaments. Geometry requires an edit order.
  // Heavy plating is a material request. Don't let the general "heavy"
  // mood keyword repaint the sails or crest by itself.
  const look=text.replace(/重装(?=(?:钢铁|钢|铁|金属)?装甲)/g,'')
  appearance(style,look,f,e,decision,true)
  weatherProfile(style,text,decision,p,f,e)
  p.paint=style.paint
  if(style.armor)p.armor=style.armor
  else delete p.armor
  const {finish}=style
  if(!decision.age&&decision.patina!=='ashen'){
    finish.age=p.finish.age
    finish.care=p.finish.care
  }
  p.finish={...p.finish,...finish,craft:p.finish.craft}
  if(decision.light==='off')delete p.finish.ghostlight
  if(decision.canvas==='intact')delete p.finish.tatter
  if(decision.style||decision.trim){
    p.deck.decor=style.deck.decor
    if(style.deck.relief!=null)p.deck.relief=style.deck.relief
  }
}

function preserve(p,base,keep){
  if(/帆装|桅杆|桅数|桅位|桅帆|masts?|rigging/i.test(keep))p.rig=structuredClone(base.rig)
  else if(/帆型|帆形|帆面|船帆|sails?/i.test(keep)){
    const src=base.rig.masts,n=p.rig.masts.length
    if(src.length)p.rig.masts.forEach((m,i)=>{
      m.sail=src[Math.round(i*(src.length-1)/Math.max(1,n-1))].sail
    })
  }
  if(/船型|尺寸|比例|轮廓|船身|船体|hull|proportions/i.test(keep)){
    p.length=base.length
    p.beam=base.beam
    p.hull=base.hull
  }
  if(/船长|长度/.test(keep))p.length=base.length
  if(/船宽|宽度/.test(keep))p.beam=base.beam
  if(/材质|材料|护甲|装甲|外壳/.test(keep)){
    if(base.armor)p.armor=base.armor
    else delete p.armor
    for(const k of ['coverage','thickness'])p.finish[k]=base.finish[k]
    p.paint.wood=base.paint.wood
    p.paint.trim=base.paint.trim
  }
  if(/配色|涂装|colou?rs?/i.test(keep))p.paint=structuredClone(base.paint)
  else{
    if(/帆色|帆布颜色|船帆颜色|[金红白蓝黑绿黄紫]色?帆/.test(keep))p.paint.sail=base.paint.sail
    if(/纹章|徽章|图案|emblem/i.test(keep))p.paint.emblem=base.paint.emblem
  }
  if(/桨|oars?/i.test(keep))p.deck.oars=base.deck.oars
  if(/炮|cannons?/i.test(keep)){
    for(const k of ['guns','battery','outfit','cargo'])p.deck[k]=base.deck[k]
  }
}

export function fuseBrief({plan:base,fields},instructions,edit,locks={},current){
  const {text,keep}=instructions
  const p=structuredClone(base)
  const decision={...edit?.art.decision}
  let accepted=[]
  if(text){
    // Keep qualifiers like "一点" out of the absolute metre parser.
    const cmd=editOrders(text.replace(/([宽长高矮低窄])一(?:点|些)(?![零一二三四五六七八九\d])/g,'$1些'),base)
    const {s,fixed:f,e}=cmd
    // The free-design parser can read a sail tier or an ordinal as a total,
    // or infer guns from a heavy material. A photo already fixes these.
    const count=s.replace(/第[一二三四五1-5](?:根|支|号)?桅/g,'该桅').replace(/[一二三四五1-5](?=角|层|级|米|度|%)/g,'')
    if(!/[无零一二三四五两单双0-5](?:根|支|座|个)?桅|桅.{0,6}[一二三四五两1-5]|不要桅|(?:去掉|移除)(?:所有|全部)桅|mast/i.test(count))delete e.masts
    if(/(?:去掉|移除|拆掉)(?:所有|全部)桅|不要桅杆/.test(s))e.masts=0
    if(!/炮|武装|武器|gun|cannon|armed/i.test(s))delete f.guns
    // An oar-only photo can be edited into an unpowered hull. Avoid the
    // text generator's default mast when the owner only removes rowing.
    if(!base.rig.masts.length&&!e.sail&&!e.tiers&&f.oars==='无')e.masts??=0
    const span=s.match(/帆(?:面|布)?(?:再|变得|改得|要|调|改|变|加|收|更|再加)?([宽窄])(?:点|些|一些|一点|点儿)?/)
    const hullText=span?s.replace(span[0],''):s
    if(span&&!/宽|窄/.test(hullText)){
      delete e.beam
      delete f.beam
      delete f.span
      for(const m of p.rig.masts)m.w*=span[1]==='宽'?1.1:.9
    }
    const result=proposals(hullText,fields,cmd,edit)
    accepted=result.accepted
    // For a relative edit use the learned delta, never the absolute
    // wide/slim default for a newly designed hull.
    if(accepted.includes('beam'))delete f.beam
    applyEditFields(p,result.y)
    if(!/金属|钢|铁|铜|甲(?!板)|包覆|metal|iron|steel|copper|armou?r/i.test(s)&&
       ['iron','steel','copper'].includes(decision.surface)){
      for(const k of ['surface','coverage','thickness','metalShine'])delete decision[k]
    }
    surface(p,s,cmd,decision)
    applyOrders(p,s,base,cmd)
    preserve(p,base,keep)
    if(p.paint.sail!==base.paint.sail&&p.paint.ink===base.paint.ink)
      p.paint.ink=['#245682','#a82c25','#312f36','#753e67'].includes(p.paint.sail)?'#ffda84':'#762925'
    if(!p.rig.masts.some(m=>m.sail==='lateen')){
      delete p.rig.sweep
      delete p.rig.tack
    }
  }
  const plan=finishDesign(applyConstraints(p),locks,current)
  return {plan,fusion:{accepted,overrides:changes(base,plan),style:decision}}
}
