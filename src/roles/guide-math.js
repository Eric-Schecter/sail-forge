import {structureMatrix} from './structure.js'
import {describeKey,describeValue} from './trace-data.js'

const conditions=['航速','运载','战斗','装饰','尺度','航程','隐蔽','纵帆倾向','战船','商船','冒险船']
export function inputName(t){
  if(!t.channel)return conditions[t.index]
  const {key,token}=t.channel
  const label=describeValue(key,token)
  if(/^s\d$/.test(key))return '第'+(+key[1]+1)+'桅'+label
  if(['cloth','paint','edge','symbol','house','wings','crest','stern','fore','size'].includes(key)||
    ['中等','适中','低矮','高起','无','有'].includes(label))return describeKey(key)+'·'+label
  return label
}

const largest=(a,b)=>Math.abs(b.product)-Math.abs(a.product)||a.from-b.from||a.to-b.to
const logSum=xs=>{
  const peak=Math.max(...xs)
  return peak+Math.log(xs.reduce((s,x)=>s+Math.exp(x-peak),0))
}
let weights
// Trace an actual incoming term of the selected raw channel. If several
// sail tiers form one "square" choice, drop only ONE contribution to ONE
// tier in the comparison, then recompute log-sum-exp and softmax.
export function stepEvidence(field,choice){
  const {row,d}=choice||{}
  if(!field?.terms||row?.structure==null||!d?.rows)return
  const key=field.summary.key
  const candidates=field.edges.filter(e=>e.token===row.token).sort(largest)
  const out=candidates[0]
  const tracked=field.summary.track
  if(!out)return tracked==null?undefined:{none:true,id:tracked,option:row.label}
  const term=field.terms.find(t=>t.index===out.to)
  const id=out.from,value=field.hidden[id]
  const inputEdges=field.incoming.filter(e=>e.to===id).sort(largest).slice(0,2).map(edge=>{
    const item=field.inputs.find(v=>v.index===edge.from)
    return {...edge,name:inputName(item),value:item.value,point:item.p}
  })
  const {H,input,bias}=weights??=structureMatrix()
  const restTerms=[]
  let total=0,others=bias[id],positive=Math.max(0,bias[id]),negative=Math.max(0,-bias[id])
  for(const item of field.inputs){
    const x=input[item.index*H+id]*item.value
    if(!x)continue
    total++
    if(x>0)positive+=x
    else negative-=x
    if(!inputEdges.some(e=>e.from===item.index)){
      others+=x
      restTerms.push({index:item.index,value:x})
    }
  }
  const sum=inputEdges.reduce((s,e)=>s+e.product,others)
  const channels=field.terms.filter(t=>t.parent===row.token)
  const logits=channels.map(t=>t.score-(t===term?out.product:0))
  const adjusted=logSum(logits)
  const without=Math.exp(adjusted-logSum(d.rows.map(r=>r===row||r.token===row.token?adjusted:r.rawStructure)))
  const name=describeValue(key,term.token)
  return {id,value,option:row.label,name,grouped:channels.length>1,token:row.token,
    total,others,rest:restTerms.length,sum,bias:bias[id],positive,negative,inputEdges,term,out,withLine:row.structure,
    without,change:row.structure-without,metric:choice.metric,phase:choice.phase,
    current:row[choice.metric],source:field.source[id]}
}

// Filtering copies an exact subset of the original records. No gain,
// geometry or interpolated edge is introduced by the explanation view.
export function isolatePath(field,trace){
  if(!trace||trace.none)return field
  const {id,inputEdges,out,term}=trace
  const incoming=field.incoming.filter(e=>inputEdges.some(t=>t.from===e.from&&t.to===e.to)).sort(largest)
  const inputs=field.inputs.filter(e=>incoming.some(t=>t.from===e.index))
  const n=field.incoming.length,k=n+field.edges.length,h=k+field.hidden.length
  const rows=[...incoming.map(e=>field.incoming.indexOf(e)),n+field.edges.indexOf(out),
    k+id,...inputs.map(e=>h+field.inputs.indexOf(e)),h+field.inputs.length+field.terms.indexOf(term)]
  const buffer=new Float32Array(rows.length*12)
  rows.forEach((row,i)=>buffer.set(field.buffer.subarray(row*12,row*12+12),i*12))
  const summary={...field.summary,path:true,pathId:id,all:false,incoming:incoming.length,outgoing:1,
    hidden:1,inputs:inputs.length,outputs:1,selected:+out.selected,links:incoming.length+1,
    lines:incoming.length+1,nodes:inputs.length+2,bytes:buffer.byteLength}
  return {...field,inputs,incoming,terms:[term],edges:[out],buffer,summary}
}
