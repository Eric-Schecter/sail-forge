import weights from './structure-weights.js'
import {fields,condition,available,pick} from './planning.js'
import {inferBrief} from '../design/brief.js'

// Small masked autoregressive network. Since the mask is causal, each
// accepted operation can add its own row to the hidden preactivation.
const {size:H}=weights
const [input,bias,output,offset]=weights.tensors.map(([scale,raw])=>
  Float32Array.from(atob(raw),s=>(s.charCodeAt(0)<<24>>24)*scale))
const N=offset.length
if(fields.map(([k,,s])=>k+'='+s).join('/')!==weights.slots.join('/'))
  throw Error('结构模型词表已变化，请重新训练')

export function predictor(job){
  const traits=inferBrief(job.prompt)
  const context=['speed','hold','combat','ornate','size','reach','stealth','foreaft']
    .map(k=>traits[k]).concat(['war','trade','scout'].map(k=>+(job.role===k)))
  const h=bias.slice(),activation=new Float32Array(H),active=[]
  function add(row,w){
    if(w)active.push([row,w])
    for(let i=0;i<H;i++)h[i]+=w*input[row*H+i]
  }
  context.forEach((w,i)=>add(i,w))
  let start=0
  return {
    score([,,all],alphabet){
      for(let i=0;i<H;i++)activation[i]=Math.tanh(h[i])
      return Array.from(alphabet,c=>{
        const k=start+all.indexOf(c)
        if(alphabet.length<=1)return 0
        let y=offset[k]
        for(let j=0;j<H;j++)y+=activation[j]*output[j*N+k]
        return y
      })
    },
    // Copy at the score boundary, before accept() changes the next input.
    // No text prompt, Qwen hidden states or model weights are stored.
    signal(allowed){return {hidden:Array.from(activation),allowed,inputs:active.slice()}},
    accept([,,all],v){
      const i=v?all.indexOf(v):-1
      if(i!==-1)add(context.length+start+i,1)
      start+=all.length
    }
  }
}
// The consumer chooses when to request the next conditional distribution.
// Nothing after the yield is scored until the consumer asks for it.
export function* sketchSteps(job,prior=[]){
  const state=condition(job),model=predictor(job)
  const program={}
  for(const field of fields){
    const [key]=field
    const alphabet=available(field,program,state)
    if(alphabet){
      const scores=model.score(field,alphabet)
      program[key]=pick(key,alphabet,scores,state,prior,job.wide?1.32:1,
        state.observe?{signal:model.signal(alphabet)}:undefined)
    }
    model.accept(field,program[key])
    if(alphabet)yield key
  }
  return program
}
export function sketch(job,prior=[]){
  const steps=sketchSteps(job,prior)
  let result
  do{result=steps.next()}while(!result.done)
  return result.value
}

// Recompute a recorded output from its actual hidden vector. Reject traces
// from a different vocabulary/weight revision rather than displaying guesses.
export function signalGraph(event,signal,limit=3){
  const scores=event?.audit?.structure
  if(!scores||signal?.hidden?.length!==H||!signal.allowed||!signal.hidden.every(v=>Number.isFinite(v)&&Math.abs(v)<=1))return
  const {hidden,allowed}=signal
  let start=0,alphabet
  for(const [key,,abc] of fields){
    if(key===event.key){alphabet=abc;break}
    start+=abc.length
  }
  if(!alphabet||typeof allowed!=='string'||new Set(allowed).size!==allowed.length||
      Array.from(allowed).some(c=>!alphabet.includes(c)))return
  const channels=Array.from(allowed,token=>{
    const k=start+alphabet.indexOf(token)
    let score=offset[k]
    const edges=[]
    for(let j=0;j<H;j++){
      const weight=output[j*N+k],product=hidden[j]*weight
      score+=product
      if(product)edges.push({from:j,weight,product})
    }
    edges.sort((a,b)=>Math.abs(b.product)-Math.abs(a.product))
    return {token,index:k,bias:offset[k],score,edges:edges.slice(0,limit),nonzero:edges.length}
  })
  const rows=Array.from(event.alphabet,(token,i)=>{
    // A square rig has up to four possible tier logits. The live sampler
    // aggregates exactly those channels into the conditional '横' option.
    const sources=channels.filter(c=>token==='横'?/[一二三四]/.test(c.token):c.token===token)
    const value=token==='横'?Math.log(sources.reduce((s,c)=>s+Math.exp(c.score),0)):sources[0]?.score
    if(!Number.isFinite(value)||!Number.isFinite(scores[i])||Math.abs(value-scores[i])>1e-7)return
    return {token,value,sources}
  })
  if(rows.some(r=>!r))return
  return {hidden,rows,first:start}
}

const contextSize=11
// Check the sparse, causal input against ALL recorded tanh outputs. A
// pre-existing trace with no inputs can still show its verified logits.
export function inputGraph(signal,graph,all=false){
  const entries=signal?.inputs
  if(!entries?.length||!graph||!Array.isArray(entries))return
  const h=bias.slice()
  let previous=-1
  for(const entry of entries){
    if(!Array.isArray(entry)||entry.length!==2)return
    const [row,x]=entry
    if(!Number.isInteger(row)||row<=previous||row>=contextSize+graph.first||
      !Number.isFinite(x)||!x||row>=contextSize&&x!==1)return
    previous=row
    for(let j=0;j<H;j++)h[j]+=x*input[row*H+j]
  }
  if(h.some((x,i)=>Math.abs(Math.fround(Math.tanh(x))-graph.hidden[i])>1e-7))return
  const relevant=new Set(graph.rows.flatMap(r=>r.sources.flatMap(c=>c.edges.map(e=>e.from))))
  const links=[]
  let nonzero=0
  for(let to=0;to<H;to++){
    const row=[]
    for(const [from,x] of entries){
      const weight=input[from*H+to],product=x*weight
      if(!product)continue
      nonzero++
      if(all||relevant.has(to))row.push({from,to,weight,product})
    }
    if(all)links.push(...row)
    else links.push(...row.sort((a,b)=>Math.abs(b.product)-Math.abs(a.product)).slice(0,2))
  }
  return {entries,links,nonzero,contextSize}
}

// Return a detached snapshot for the fixed, model-wide placement. No
// prompt, current selection or activation can change this matrix.
export function structureMatrix(){
  return {H,N,contextSize,input:input.slice(),bias:bias.slice(),output:output.slice(),offset:offset.slice(),channels:fields.flatMap(([key,,alphabet])=>
    Array.from(alphabet,(token,index)=>({key,token,index,count:alphabet.length})))}
}
