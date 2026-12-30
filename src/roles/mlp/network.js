import {referenceEncoder,contextSize,featureVersion} from './references.js'

// Both versions predict the same set of geometric fields. In V2 the
// retrieved properties enter the first dense layer along with the text.
export function network(model){
  const {version,inputs,outputs,hidden,reg,classes,encoder,weights}=model
  const groups=Object.entries(classes)
  const conditioned=version===2&&model.features===featureVersion
  if(!(version===1||conditioned)||encoder!=='Xenova/bge-small-zh-v1.5'||
    inputs!==512+(conditioned?contextSize(outputs):0)||hidden!==(conditioned?320:192)||
    !reg.includes('length')||!reg.includes('aspect')||!classes.count||!classes.sail0||
    outputs!==reg.length+groups.reduce((n,[,v])=>n+v.length,0))
    throw new Error('不兼容的船型预测模型')
  const bytes=Uint8Array.from(atob(weights),s=>s.charCodeAt(0))
  const values=new Float32Array(bytes.buffer)
  let offset=0
  function take(n){const block=values.subarray(offset,offset+n);offset+=n;return block}
  const mean=take(512),sd=take(512),center=take(reg.length),scale=take(reg.length)
  const context=conditioned?referenceEncoder(model,center,scale):null
  const w=take(inputs*hidden),b=take(hidden),u=take(hidden*outputs),d=take(outputs)
  if(values.length!==offset||!values.every(Number.isFinite)||sd.some(x=>x<=0))
    throw new Error('船型预测权重损坏')
  function dense(x,matrix,bias){
    const y=Float64Array.from(bias)
    let k=0
    for(const f of x)for(let j=0;j<y.length;j++)y[j]+=f*matrix[k++]
    return y
  }
  return (vector,refs=[])=>{
    if(vector.length!==512||!vector.every(Number.isFinite))throw new Error('无效的 BGE 向量')
    const x=conditioned?new Float32Array(inputs):new Float64Array(inputs)
    if(context)x.set(context(refs),512)
    for(let i=0;i<512;i++)x[i]=(vector[i]-mean[i])/sd[i]
    if(conditioned&&x[513]===1)for(let i=0;i<512;i++)x[i]*=.20
    const h=dense(x,w,b)
    const scores=dense(h.map(f=>Math.max(f,.05*f)),u,d)
    const fields=Object.create(null)
    for(let i=0;i<reg.length;i++)fields[reg[i]]=scores[i]*scale[i]+center[i]
    let at=reg.length
    for(const [name,choices] of groups){
      let best=0
      for(let j=1;j<choices.length;j++)if(scores[at+j]>scores[at+best])best=j
      fields[name]=choices[best]
      at+=choices.length
    }
    return {fields,scores}
  }
}
