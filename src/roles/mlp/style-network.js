import {denseHead} from './edit-network.js'
import {styleRevision,styleInputs,styleContext,stylePhrases} from './style-input.js'
import {compositionClasses,compositionReg,compositionRevision,identityContext,meanClauses} from './composition-input.js'

const heads={
  surface:['keep','wood','dark','copper','iron','steel'],
  trim:['keep','wood','bronze','silver','gold'],
  style:['keep','light','regal','grim','mighty'],
  age:['keep','new','old'],gloss:['keep','matte','polished'],grade:['keep','light','heavy']
}
const measures=['coverage','thickness','shine','wear','strength']
const wearHeads={
  canvas:['keep','torn','intact'],light:['keep','jade','off'],
  profile:['keep','tall'],patina:['keep','ashen']
}
const wearMeasures=['tatter','ghostlight','rise','tiers']

export function styleNetwork(model){
  const {version,encoder,features,inputs,hidden,outputs,reg,classes}=model
  if(version!==4||encoder!=='Xenova/bge-small-zh-v1.5'||features!==styleRevision||
     inputs!==styleInputs||hidden!==128||outputs!==30||
     JSON.stringify(classes)!==JSON.stringify(heads)||JSON.stringify(reg)!==JSON.stringify(measures))
    throw Error('材质与风格模型版本不匹配')
  const run=classify(model)
  if(!model.wear)return run  // V4 checkpoints from before the optional wear head.
  const w=model.wear
  if(w.features!=='sea-wear-1'||w.inputs!==512||w.hidden!==64||w.outputs!==14||
     JSON.stringify(w.classes)!==JSON.stringify(wearHeads)||JSON.stringify(w.reg)!==JSON.stringify(wearMeasures))
    throw Error('帆布与灯光模型版本不匹配')
  const predictWear=classify(w)
  const predict=(vector,context)=>{
    const result=run(vector,context)
    const {fields,confidence}=predictWear(vector,[])
    Object.assign(result.fields,fields)
    Object.assign(result.confidence,confidence)
    return result
  }
  const c=model.composition
  if(c){
    if(c.features!==compositionRevision||c.inputs!==521||c.hidden!==96||c.outputs!==20||
       JSON.stringify(c.classes)!==JSON.stringify(compositionClasses)||
       JSON.stringify(c.reg)!==JSON.stringify(compositionReg))throw Error('组合设计模型版本不匹配')
    const mix=classify(c)
    predict.compose=(vectors,plan)=>mix(meanClauses(vectors),identityContext(plan))
  }
  return predict
}

function classify(model){
  const {reg,classes}=model
  const run=denseHead(model)
  return (vector,context)=>{
    const {fields,scores}=run(vector,context)
    const confidence={}
    let at=reg.length
    for(const [key,opts] of Object.entries(classes)){
      const best=scores[at+opts.indexOf(fields[key])]
      let sum=0
      for(let i=0;i<opts.length;i++)sum+=Math.exp(scores[at+i]-best)
      confidence[key]=1/sum
      at+=opts.length
    }
    for(const k of reg)fields[k]=Math.max(0,Math.min(100,Math.round(fields[k])))
    return {fields,scores,confidence}
  }
}
export function combineStyle(parts){
  const chosen={}
  for(const part of parts){
    const {fields,confidence}=part
    for(const key of Object.keys(wearHeads)){
      if(!fields[key]||fields[key]==='keep'||confidence[key]<.86)continue
      // Separate orders can override characteristics implied by the overall look.
      const optOut=fields[key]==='off'||fields[key]==='intact'
      const priority=confidence[key]+(optOut?2:fields.patina==='keep'?1:0)
      if(!chosen[key]||chosen[key].priority<=priority)chosen[key]={priority,fields}
    }
    for(const key of Object.keys(heads)){
      // Unsolicited armour changes both silhouette and finish. Use a
      // stricter acceptance gate on hull material than on styling.
      const threshold=key==='surface'?.965:key==='gloss'?.90:.63
      if(fields[key]==='keep'||confidence[key]<threshold)continue
      // A dedicated material clause outranks an implied choice attached
      // to a mood. This also works in the opposite sentence order.
      const implied=key==='surface'||key==='trim'
      const priority=confidence[key]+(implied&&fields.style==='keep'?1:0)
      if(!chosen[key]||chosen[key].priority<=priority)chosen[key]={priority,fields}
    }
  }
  const result={}
  for(const [key,{fields}] of Object.entries(chosen))result[key]=fields[key]
  const metal=chosen.grade??(['steel','iron','copper'].includes(result.surface)&&chosen.surface)
  if(metal){
    result.coverage=metal.fields.coverage
    result.thickness=metal.fields.thickness
  }
  if(chosen.gloss)result.shine=chosen.gloss.fields.shine
  if(chosen.age)result.wear=chosen.age.fields.wear
  if(chosen.style)result.strength=chosen.style.fields.strength
  if(result.canvas==='torn')result.tatter=chosen.canvas.fields.tatter
  if(result.light==='jade')result.ghostlight=chosen.light.fields.ghostlight
  if(result.profile==='tall'){
    result.rise=chosen.profile.fields.rise
    result.tiers=chosen.profile.fields.tiers
  }
  return result
}
export async function artDirection(sentence,ref,embed,run){
  const parts=[],vectors=[]
  const context=styleContext(ref?.card.baseline)
  for(const text of stylePhrases(sentence)){
    const v=await embed(text)
    vectors.push(v)
    const {fields,confidence}=run(v,context)
    parts.push({fields,confidence})
  }
  const decision=combineStyle(parts)
  if(!ref||ref.kind==='semantic'||!vectors.length||!run.compose)return {parts,decision}
  const {fields,confidence}=run.compose(vectors,ref.card.baseline)
  const composition={fields,confidence}
  // Keep single-purpose and negative instructions authoritative. The second
  // stage may recover a mood obscured by a material in the same phrase.
  if(confidence.mood>.94&&fields.mood==='spectral'){
    decision.patina='ashen'
    if(!decision.canvas)decision.canvas='torn'
    if(!decision.light)decision.light='jade'
    const strength=(prior,v)=>prior==null?v:Math.round(.5*(v+prior))
    const specific=key=>parts.some(({fields:f})=>f.patina==='keep'&&f[key]!=='keep')
    if(decision.canvas==='torn'&&!specific('canvas'))decision.tatter=strength(decision.tatter,fields.tatter)
    if(decision.light==='jade'&&!specific('light'))decision.ghostlight=strength(decision.ghostlight,fields.ghostlight)
  }
  if(confidence.device>.82&&fields.device!=='keep'&&(decision.patina||decision.style))
    decision.device=fields.device
  if(confidence.shell>.94&&fields.shell!=='keep'&&(decision.patina||decision.style)){
    const metal=['steel','iron','copper'].includes(fields.shell)
    if(!decision.surface||['dark',fields.shell].includes(decision.surface))
      decision.surface=fields.shell
    if(metal&&decision.surface===fields.shell&&!decision.grade){
      decision.coverage=fields.coverage
      decision.thickness=fields.thickness
      if(!decision.gloss)decision.metalShine=fields.shine
    }
  }
  return {parts,decision,composition}
}
