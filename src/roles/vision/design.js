import {cards,compileCard} from '../archetypes/catalog.js'
import {finishDesign,imageBrief} from '../archetypes/main.js'
import {imageInstructions,fuseBrief} from './brief.js'
import {planSeed} from '../loft-plan.js'
import {applyConstraints,setCount,setGuns,setOars,setSail} from '../mlp/retarget.js'
import {encodePhoto,loadVisionModels} from './encoder.js'
import {visionNetwork} from './network.js'
import {evidence,attribute,sailDecision} from './fusion.js'
import {inspirationPlan} from './inspiration.js'

const cache=new WeakMap()
let network
export function prepareImage(file){
  if(!cache.has(file)){
    const start=performance.now()
    const task=Promise.all([encodePhoto(file),loadVisionModels()]).then(([encoding,models])=>{
      const t=performance.now()
      const result=(network??=visionNetwork(models))(encoding.vector,encoding.patches,encoding.sample)
      return {...result,timings:{...encoding.timings,designMs:performance.now()-t,totalMs:performance.now()-start}}
    }).catch(error=>{
      cache.delete(file)
      throw Error('本机识图失败，请检查图片或网络后重试。',{cause:error})
    })
    cache.set(file,task)
  }
  return cache.get(file)
}

const palette={ivory:'#eedcba',red:'#a82c25',gold:'#edc25b',blue:'#245682',grey:'#9d9c95'}

// Retain per-source decisions separately from locks and physical constraints.
export function imagePlan(prediction,seed,locks={},current){
  if(prediction.inspiration)return inspirationPlan(prediction,seed,locks,current)
  const {heads:h,choice}=prediction
  const ctx=evidence(prediction)
  const {side,spars}=ctx
  const p=compileCard(cards[choice.i],seed)
  const original=structuredClone(p)
  const fields={}
  function use(path,decision){
    fields[path]={...decision}
    return decision.prediction
  }
  setCount(p,use('rig.masts.length',prediction.count??attribute(ctx,'count')))
  const masts=p.rig.masts
  const types=masts.map((m,i)=>use('rig.masts.'+i+'.sail',
    sailDecision(ctx,prediction.sails,i,masts.length,m.sail)))
  if(types.length&&types.every(s=>s===types[0]))setSail(p,types[0])
  else if(types.length){
    masts.forEach((m,i)=>{
      if(types[i]!==m.sail){
        m.sail=types[i]
        for(const key of ['hoist','yard','bundle','stump'])delete m[key]
      }
    })
    if(!types.includes('lateen')){delete p.rig.sweep;delete p.rig.tack}
    else {p.rig.sweep??=74;p.rig.tack??=-1}
  }
  const rowing=use('rowing',attribute(ctx,'rowing'))
  if(rowing!=null&&!p.deck.twin)setOars(p,rowing?p.deck.oars||Math.min(16,Math.round(p.length/2.7)):0)
  if(!masts.length&&!p.deck.oars&&!p.deck.twin)setOars(p,Math.round(p.length/2.7))
  const guns=use('deck.guns',attribute(ctx,'guns'))
  if(guns!=null)setGuns(p,guns)
  if(masts.length){
    const tone=attribute(ctx,'color')
    // Keep the precise pigment of the base plan for a template fallback.
    const sail=tone.source==='template'&&palette[tone.prediction]==='#eedcba'&&
      ['#fff3db','#eedcba'].includes(p.paint.sail)?p.paint.sail:palette[tone.prediction]
    p.paint.sail=use('paint.sail',{...tone,prediction:sail})
    p.paint.ink=['blue','red'].includes(tone.prediction)?'#ffda84':'#762925'
  }
  // Restrict regression to small adjustments around a structurally valid hull.
  function adjust(key,head,base,visibility,limit){
    const {value,confidence,tolerance}=h[head]
    const global=confidence*visibility
    fields[key]={prediction:value,confidence:global,visibility,tolerance,source:'vision',
      evidence:'fusion',weights:{rag:1-global,global,local:0}}
    const delta=Math.max(-limit,Math.min(limit,value-base))
    return base+delta*global
  }
  p.beam=p.length/adjust('aspect','aspect',p.length/p.beam,side,.23)
  for(const key of ['raised','forward']){
    const k='deck.'+key
    p.deck[key]=adjust(k,key,p.deck[key],side,12)
  }
  if(masts.length){
    for(const [key,head] of [['h','height'],['w','width']]){
      const value=Math.max(...masts.map(m=>m[key]))
      const scale=adjust('rig.'+head,head,value,spars,10)/value
      for(const m of masts)m[key]*=scale
    }
  }
  const plan=finishDesign(applyConstraints(p),locks,current)
  const locked=key=>key==='aspect'?locks.size||locks.hull:locks[key==='rowing'?'deck':key.split('.')[0]]
  for(const [path,f] of Object.entries(fields)){
    f.value=value(plan,path)
    f.baseline=value(original,path)
    if(locked(path))f.source='locked'
    else if(!f.tolerance&&f.prediction!==f.value)f.source='constraint'
    f.mask=f.source==='vision'
  }
  return {plan,fields}
}

function value(plan,path){
  if(path==='aspect')return plan.length/plan.beam
  if(path==='rowing')return Number(plan.deck.oars>0)
  if(path==='rig.height')return Math.max(0,...plan.rig.masts.map(m=>m.h))
  if(path==='rig.width')return Math.max(0,...plan.rig.masts.map(m=>m.w))
  return path.split('.').reduce((o,k)=>o?.[k],plan)??null
}

export async function designImage({file,variation,prompt=''},seed,locks={},current){
  const prediction=await prepareImage(file)
  const {references,choice,timings,heads,support,inspiration}=prediction
  const mixed=!!prompt.trim()
  const image=imagePlan(prediction,planSeed(seed,variation),mixed?{}:locks,current)
  let {plan,fields}=image
  const changed=Object.keys(fields).filter(k=>(fields[k].mask||fields[k].source==='derived')&&fields[k].value!==fields[k].baseline)
  let edit,fusion
  if(mixed){
    const instructions=imageInstructions(prompt)
    if(instructions.text)edit=await imageBrief(instructions.text,plan)
    const result=fuseBrief(image,instructions,edit,locks,current)
    plan=result.plan
    fusion=result.fusion
    for(const [key,f] of Object.entries(fields)){
      const final=value(plan,key)
      const locked=key==='aspect'?locks.size||locks.hull:locks[key==='rowing'?'deck':key.split('.')[0]]
      if(!locked&&f.value===final)continue
      f.imageValue=f.value
      f.value=final
      f.source=locked?'locked':'text'
      f.mask=false
    }
  }
  const version=prediction.version??1
  const network=inspiration?'图像灵感 · 母版改造':'视觉 MLP V'+version
  return {version,model:'DINOv2 Small',network:edit?network+' + BGE · MLP V4':network,plan,references,
    ...(mixed?{fusion,overrides:fusion.overrides}:{}),
    inheritance:{active:true,base:choice.name,changed,borrowed:[]},
    retrieval:{id:choice.id,match:inspiration?'inspiration':'image',cosine:choice.cosine},
    vision:{version,modality:mixed?'image+text':'image',support,heads,fields,timings,anchor:choice.id,sails:prediction.sails,
      ...(prediction.contour?{contour:prediction.contour.masts}:{}),inspiration},
    ms:timings.totalMs-timings.loadMs+(edit?.ms??0),loadMs:timings.loadMs+(edit?.loadMs??0)}
}
