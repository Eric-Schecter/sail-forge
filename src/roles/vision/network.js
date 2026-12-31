import {cards} from '../archetypes/catalog.js'
import {rigNetwork,sailPosterior,spatialGrid} from './rig.js'
import {attribute,evidence} from './fusion.js'
import {inspire,useInspiration} from './inspiration.js'
import {contourReader} from './contour.js'

function bytes(text){return Uint8Array.from(atob(text),c=>c.charCodeAt(0))}
// V2 stores little-endian binary16, including the projection and feature
// scales. Decode once without requiring native Float16Array support.
export function unpackHalf(raw){
  const view=new DataView(raw.buffer)
  return Float32Array.from({length:raw.length/2},(_,i)=>{
    const v=view.getUint16(i*2,true),e=(v>>10)&31,f=v&1023
    return (v&32768?-1:1)*(e===31?NaN:e?(1024+f)*2**(e-25):f*2**-24)
  })
}
function check(condition){
  if(!condition)throw Error('视觉模型与船型库版本不符，请刷新重试。')
}
function softmax(values){
  const peak=Math.max(...values)
  const exp=Array.from(values,v=>Math.exp(v-peak))
  const sum=exp.reduce((a,b)=>a+b)
  return exp.map(v=>v/sum)
}

export function visionNetwork({index,mlp,rig,calibrated=false,contour}){
  const unified=mlp.version===2
  check(!calibrated||unified&&mlp.revision===3)
  check(!contour||calibrated&&contour.digest===index.digest&&contour.encoder===index.encoder)
  const contourPass=contour&&contourReader(contour,unpackHalf(bytes(contour.weights)))
  check(!unified||(!rig&&mlp.grid===16&&mlp.temps.region>0))
  const local=rig?rigNetwork(rig):null
  if(rig)check(rig.digest===index.digest&&rig.encoder===index.encoder)
  const dim=384,n=cards.length,{views}=index
  for(const data of [index,mlp]){
    check(data.version===(data===mlp&&unified?2:1)&&data.encoder==='Xenova/dinov2-small'&&data.dimensions===dim&&
      data.ids.length===n&&cards.every((card,i)=>card.id===data.ids[i])&&data.digest===index.digest)
  }
  const table=new Int8Array(bytes(index.rows).buffer)
  check(views>0&&table.length===views*n*dim)
  const norms=Float32Array.from({length:n*views},(_,i)=>{
    const row=table.subarray(i*dim,(i+1)*dim)
    return Math.hypot(...row)
  })
  const {hidden,classes,reg,temps,context}=mlp
  const outputs=Object.values(classes).reduce((total,v)=>total+v.length,reg.length)+(unified?classes.sail0.length:0)
  const raw=bytes(mlp.weights)
  const weights=unified?unpackHalf(raw):new Float32Array(raw.buffer)
  let offset=0
  function take(count){
    const start=offset
    offset+=count
    return weights.subarray(start,offset)
  }
  const mu=take(dim),sd=take(dim),properties=take(context*n),centre=take(reg.length),scale=take(reg.length)
  const spatial=unified&&{locator:take(dim*17*6),bias:take(6),
    mean:take(dim),sd:take(dim),patchMean:take(dim),patchSd:take(dim)}
  if(spatial)check(spatial.sd.every(x=>x>0)&&spatial.patchSd.every(x=>x>0))
  const inputs=dim+context+(unified?dim+5:0)
  const w=take(inputs*hidden),b=take(hidden),u=take(hidden*outputs),d=take(outputs)
  check(offset===weights.length&&weights.every(Number.isFinite)&&sd.every(x=>x>0)&&norms.every(x=>x>0))
  function dense(input,matrix,bias){
    const y=Float64Array.from(bias)
    let i=0
    for(const f of input)for(let j=0;j<y.length;j++)y[j]+=f*matrix[i++]
    return y
  }
  function forward(input){
    return dense(dense(input,w,b).map(f=>Math.max(f,.05*f)),u,d)
  }
  return (vector,patches,sample)=>{
    check(vector.length===dim&&vector.every(Number.isFinite)&&Math.abs(Math.hypot(...vector)-1)<.01)
    let k=0
    const hits=cards.map(({id,name},i)=>{
      let cosine=-Infinity,view
      for(let a=0;a<views;a++){
        let dot=0
        for(let j=0;j<dim;j++)dot+=table[k++]*vector[j]
        const score=dot/norms[i*views+a]
        if(score>cosine){cosine=score;view=a}
      }
      return {i,id,name,cosine,view,kind:'image'}
    })
    const top=[...hits].sort((a,b)=>b.cosine-a.cosine).slice(0,3)
    // The unscaled gallery similarity is still informative below the
    // confidence floor. Skip the ship-only heads for distant images.
    if(sample&&useInspiration(top[0].cosine))return inspire(sample,patches,top[0].cosine)
    const vote=softmax(top.map(r=>r.cosine*55))
    const x=new Float32Array(dim+context)
    for(let i=0;i<dim;i++)x[i]=(vector[i]-mu[i])/sd[i]
    top.forEach((r,j)=>{
      r.weight=vote[j]
      for(let c=0;c<context;c++)x[dim+c]+=r.weight*properties[context*r.i+c]
    })
    // Scene and per-mast queries share both dense matrices. The global
    // query pools the entire grid; the per-mast rows focus on a small area.
    const grid=unified&&spatialGrid(vector,patches,spatial.locator,spatial.bias)
    function query(patch,position){
      const row=new Float32Array(inputs)
      const {mean,sd,patchMean,patchSd}=spatial
      for(let j=0;j<x.length;j++)row[j]=x[j]*(position ? .24 : 1)
      // The transfer run keeps the original scene channels. The region
      // rows still use all input channels and the same learned matrices.
      if(position||!mlp.inheritScene){
        for(let j=0;j<dim;j++)row[x.length+j]=position?(patch[j]-patchMean[j])/patchSd[j]:.42*(patch[j]-mean[j])/sd[j]
      }
      if(position)row.set(position.map(t=>4*t),inputs-5)
      return forward(row)
    }
    const y=unified?query(grid.whole):forward(x)
    const heads={}
    let cursor=0
    // Smoothly attenuate evidence below the validation set's 5th percentile.
    // This is a support heuristic, not a detector of whether the image is a ship.
    const support=Math.max(.15,Math.min(1,1+(top[0].cosine-mlp.quality)*3))
    for(const [name,values] of Object.entries(classes)){
      const probs=softmax(values.map((_,i)=>y[cursor++]/temps[name]+(name==='card'?mlp.prior*hits[i].cosine:0)))
      const best=probs.indexOf(Math.max(...probs))
      heads[name]={value:values[best],confidence:probs[best]*support}
      if(name!=='card')heads[name].probabilities=Object.fromEntries(values.map((v,i)=>[v,probs[i]]))
    }
    reg.forEach((name,i)=>{
      heads[name]={value:y[cursor++]*scale[i]+centre[i],confidence:mlp.reliability[i]*support,tolerance:mlp.tolerances[i]}
    })
    // Retain a distinct visual neighbour when the classifier is uncertain
    // or a single gallery hull has a clear lead across all other cards.
    const choice=heads.card.confidence<.20||top[0].cosine-top[1].cosine>.06?
      top[0]:hits.find(r=>r.id===heads.card.value)
    const prediction={heads,support,references:top,choice}
    // Project the local regions only after deciding the number of masts.
    // The same count is used by the assembler, even if it differs from CLS.
    const count=attribute(evidence(prediction),'count')
    const nMasts=count.prediction
    const region=({x,y,local,i})=>{
      const logits=query(local,[1,(2*i+1)/nMasts-1,nMasts/5,x,y])
      return sailPosterior(x,y,logits.subarray(cursor),classes.sail0,temps.region)
    }
    const sails=unified?grid.sample(nMasts,.066,.108,region):patches&&local?local(vector,patches,nMasts):undefined
    // Probe how stable the local vote is when the crop changes. Both
    // readings reuse the original 16x16 DINO grid and the same MLP.
    const probes=calibrated&&nMasts?{
      narrow:grid.sample(nMasts,.044,.074,region),
      wide:grid.sample(nMasts,.094,.152,region)
    }:undefined
    return {...prediction,count,sails,...(unified?{version:mlp.revision??2}:{}),
      ...(calibrated?{calibrated,probes}:{}),
      ...(contourPass&&nMasts?{contour:contourPass(patches,sails)}:{})}
  }
}
