import {design} from './family.js'
import {mastCount} from './planning.js'
import {normalize} from './schema.js'

// These dimensions close an under-constrained loft. There are no hull,
// rig or ornament assets here. Missing optional components stay absent.
const support={
  beam:'中',stem:'直',free:'中',stern:'中',aft:'中',fore:'平',house:'露',guns:'无',
  count:'零',height:'中',span:'中',jib:'无',beak:'短',detail:'简',walk:'无',
  cloth:'米',paint:'木',symbol:'素',edge:'素',lights:'单',crest:'低',wings:'平'
}
const readerMap={用途:'role',大小:'size',船身:'beam',船尾:'stern',桅杆:'count',主帆:'sails',
  帆布:'cloth',船身颜色:'paint',武装:'guns',装饰:'detail'}

// Only the observed prefix is available here. No completed recipe, sampled
// alternatives or prerecorded mesh is passed to the live builder.
export function livePlan(job,events){
  const structured=!!(job.structured||job.architect)
  const last=events.at(-1)
  const key=structured?last.key:readerMap[last.key]
  const fields=Object.fromEntries(events.map(e=>[structured?e.key:readerMap[e.key],e.value]))
  const {locks={}}=job
  let plan
  if(job.architect){
    const ratios=Object.fromEntries(events.filter(e=>Number.isFinite(e.audit?.fraction)).map(e=>[e.key,e.audit.fraction]))
    plan=design({...job,program:fields,ratios})
  }else if(structured){
    const program={...support,...fields}
    for(let i=0;i<mastCount(program);i++){
      const k='s'+i
      if(!fields[k]||fields[k]==='横')program[k]='裸'
    }
    plan=design({...job,live:true,program})
  }else{
    const answer=events.map(e=>e.key+'：'+e.value).join('\n')
    plan=design({...job,live:true,answer,intent:last.intent})
  }
  const done=structured?key==='wings':key==='detail'
  if(done)return {plan,fields,key,done}
  const {deck:d,hull:h,rig:r,paint:c}=plan
  if(!locks.hull){
    if(structured&&!fields.stem){h.entry=0;h.rake=0;h.bow=0}
    if(structured&&!fields.free)h.mid=0
    if(!fields.stern)h.tail=0
  }
  if(!locks.deck){
    if(!fields.stern)d.raised=0
    if(!fields.guns){d.guns=0;d.battery=0;d.cargo=0;d.outfit='none'}
    if(structured){
      if(!fields.fore)d.forward=0
      if(!fields.house)d.cabin=0
      if(!fields.lights)d.gallery=0
      if(!fields.walk)d.walk=0
      if(!fields.crest)d.crest=0
      if(!fields.wings)d.wings=0
    }else if(!fields.stern){d.forward=0;d.cabin=0;d.gallery=0}
    if(!(structured?fields.beak:fields.detail))d.beak=0
    if(!fields.detail){d.decor=0;if(d.bulwark)d.lanterns=0;delete d.relief}
  }
  if(!locks.rig){
    if(!fields.count)r.masts=[]
    for(const [i,m] of r.masts.entries()){
      const value=fields['s'+i]
      if(structured?(!value||value==='横'):!fields.sails)m.sail='bare'
    }
    if(!(structured?fields.jib:fields.sails))r.jib=r.sprit=0
    if(!fields.detail)r.flags=0
  }
  if(!locks.paint){
    if(!fields.cloth)c.sail='#e7e1d3'
    if(!fields.paint)c.trim=c.ink='#694332'
    if((job.architect||d.bulwark)&&!fields.paint)c.wood='#62412c'
    if(!(structured?fields.symbol:fields.detail))c.emblem=0
    if(!(structured?fields.edge:fields.detail))c.border=0
  }
  const phase=locks.hull?'outfit':!fields.beam?'keel':['beam','balance','bottom','depth'].includes(key)?'ribs':key==='stem'?'shell':'outfit'
  return {plan:normalize(plan),fields,key,done,phase,reader:!structured,
    stationsOnly:structured&&!fields.height&&!locks.rig,
    foreReady:!!(fields.jib||fields.sails||locks.deck||locks.rig),
    widthPending:structured&&fields.span&&!locks.rig}
}
