import {draftPlan} from './draft-plan.js'
import {describeValue} from './trace-data.js'

// The model scores are unnormalised and the two models have different scales.
// Normalising each source separately is only for visual comparison. The
// production sampler combines the original scores, NOT these percentages.
const relative=a=>{
  if(!a)return
  const max=Math.max(...a),w=a.map(v=>Math.exp(v-max))
  const sum=w.reduce((a,b)=>a+b,0)
  return w.map(v=>v/sum)
}
export const percent=(p,places=1)=>p===0?'0%':p>0&&p<.001?'<0.1%':(p*100).toFixed(places)+'%'

export function decision(event){
  if(!event?.weights||!event.alphabet||event.alphabet.length!==event.weights.length)return
  const {alphabet,weights,key,audit}=event
  const qwen=relative(audit?.qwen),structure=relative(audit?.structure)
  let from=0
  const rows=Array.from(alphabet,(token,i)=>{
    const weight=weights[i]
    const row={token,i,label:describeValue(key,token),selected:token===event.value,
      qwen:qwen?.[i],structure:structure?.[i],base:audit?.base?.[i],
      rawQwen:audit?.qwen?.[i],rawStructure:audit?.structure?.[i],
      weight,from,to:from+weight}
    from=row.to
    return row
  })
  const changed=rows.some(r=>r.base!=null&&Math.abs(r.base-r.weight)>1e-8)
  const ranked=rows.slice().sort((a,b)=>b.weight-a.weight)
  return {key,rows,ranked,winner:rows.find(r=>r.selected),fixed:rows.length===1,
    draw:audit?.draw,temperature:audit?.temperature,changed}
}

export function comparisonSteps(choice){
  if(!choice||choice.fixed||choice.temperature==null)return []
  return ['score','blend',...(choice.changed?['batch']:[]),'draw']
}
export const phaseMetric=(choice,phase)=>phase==='score'?(choice.rows[0].qwen==null?'structure':'qwen'):
  phase==='blend'?'base':'weight'

// An earlier calculation must not reveal the later draw (even through order,
// tie breaking or the choice of which models fit into the available slots).
export function orderedOptions(choice,phase){
  const metric=phaseMetric(choice,phase)
  return choice.rows.slice().sort((a,b)=>b[metric]-a[metric])
}
// At the draw, always retain the sampled option. Include Qwen's preferred
// alternative if it differs from the combined ranking and space allows.
export function visibleOptions(choice,focus,capacity,phase='draw'){
  const ranked=orderedOptions(choice,phase)
  const pinned=ranked.find(o=>o.token===focus)
  const topQwen=ranked[0].qwen==null?null:ranked.reduce((a,b)=>a.qwen>=b.qwen?a:b)
  const topStructure=ranked[0].structure==null?null:ranked.reduce((a,b)=>a.structure>=b.structure?a:b)
  const keep=phase==='draw'?[choice.winner,pinned,ranked[0],topQwen]:
    phase==='score'?[pinned,ranked[0],topStructure]:[pinned,ranked[0]]
  const kept=new Set([...keep,...ranked].filter(Boolean))
  const items=[...kept].slice(0,capacity)
  return ranked.filter(o=>items.includes(o))
}

// These are counterfactual drafts built from the SAME prefix. They never enter
// the design sampler, the export, the final plan, or a subsequent decision.
export function trialInput({events,mode,role,sketchSeed},option){
  const trial=events.slice()
  trial[trial.length-1]={key:trial.at(-1).key,value:option.token}
  return {...draftPlan({events:trial,mode,role,seed:sketchSeed}),comparison:true}
}
