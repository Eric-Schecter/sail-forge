import {inputRevision,inputSize} from './edit-input.js'

// A small edit head for V3. The general V2 network remains frozen and
// available for free designs, including prompts without a usable anchor.
export function editNetwork(model){
  const {version,encoder,features,inputs,hidden,outputs,reg,classes}=model
  const groups=Object.entries(classes)
  if(version!==3||encoder!=='Xenova/bge-small-zh-v1.5'||features!==inputRevision||
     inputs!==inputSize||hidden!==128||!classes.source||!classes.transfer||
     reg.length+groups.reduce((n,[,opts])=>n+opts.length,0)!==outputs)
    throw Error('改造模型版本不匹配')
  return classifiedHead(model)
}

// The predicted class and its softmax score share the exact same logit
// offsets for the edit, style and wear heads. Keep regressions unrounded.
export function classifiedHead(model){
  const run=denseHead(model)
  return (vector,context)=>{
    const {fields,scores}=run(vector,context)
    const confidence={}
    let at=model.reg.length
    for(const [key,opts] of Object.entries(model.classes)){
      const best=scores[at+opts.indexOf(fields[key])]
      let sum=0
      for(let i=0;i<opts.length;i++)sum+=Math.exp(scores[at+i]-best)
      confidence[key]=1/sum
      at+=opts.length
    }
    return {fields,scores,confidence}
  }
}

// V3 and V4 share the same normalized two-layer topology and binary
// layout. Each caller verifies its own feature revision and output schema.
export function denseHead({inputs,hidden,outputs,reg,classes,weights}){
  const groups=Object.entries(classes)
  const data=new Float32Array(Uint8Array.from(atob(weights),s=>s.charCodeAt(0)).buffer)
  let pos=0
  const read=n=>data.subarray(pos,pos+=n)
  const mu=read(inputs),sd=read(inputs),center=read(reg.length),scale=read(reg.length)
  const W=read(inputs*hidden),b=read(hidden),U=read(hidden*outputs),d=read(outputs)
  if(pos!==data.length||!data.every(Number.isFinite)||sd.some(x=>x<=0)||scale.some(x=>x<=0))
    throw Error('改造模型权重损坏')
  function dense(x,w,bias){
    const y=Float64Array.from(bias)
    let j=0
    for(const f of x)for(let k=0;k<y.length;k++)y[k]+=w[j++]*f
    return y
  }
  return (vector,extra)=>{
    if(vector.length!==512||extra.length!==inputs-512||
      !vector.every(Number.isFinite)||!extra.every(Number.isFinite))throw Error('改造输入无效')
    const x=new Float32Array(inputs)
    x.set(vector);x.set(extra,512)
    for(let i=0;i<x.length;i++)x[i]=(x[i]-mu[i])/sd[i]
    const h=dense(x,W,b)
    const scores=dense(h.map(v=>Math.max(v,.05*v)),U,d)
    const fields={}
    let at=0
    for(const name of reg){
      fields[name]=center[at]+scale[at]*scores[at]
      at++
    }
    for(const [name,options] of groups){
      let best=0
      for(let i=1;i<options.length;i++)if(scores[at+i]>scores[at+best])best=i
      fields[name]=options[best]
      at+=options.length
    }
    return {fields,scores}
  }
}
