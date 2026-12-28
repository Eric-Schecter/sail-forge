import {Vector3} from 'three'
import {signalGraph,inputGraph} from './structure.js'
import {modelLayout} from './field-layout.js'
import {activationLight,scoreLight,contributionLight} from './signal-light.js'

const V=(x,y,z)=>new Vector3(x,y,z)
const plus=[1,.703,.257],minus=[.128,.91,1]
const color=v=>v<0?minus:plus

// A record is exactly three vec4s. Opacity is the only luminance input.
// Controls are constant across the whole inspection, never normalised to
// an individual frame. Positive/negative contributions can have a different
// sign than their source activation when the model weight is negative.
export const record=(a,r,b,kind,c,opacity)=>[a.x,a.y,a.z,r,b.x,b.y,b.z,kind,...c,opacity]
const circle=1,diamond=2
const line=(a,b,value,light)=>record(a,.385+.63*light,b,0,color(value),light)
const dot=(p,value,light,kind=circle)=>record(p,kind===circle?3.25:kind===diamond?6.6:4.2,p,kind,color(value),light)
const pack=(lines,dots)=>{
  const buffer=new Float32Array(lines.length+dots.length)
  buffer.set(lines);buffer.set(dots,lines.length)
  return buffer
}

// A raw logit is always one destination. The aggregated "square" button
// is a later log-sum-exp, never a fifth neuron. Painting a trial or a
// sampled winner must not change the GPU values.
export function spatialField(frame,{length:L,key,graph,upstream,choice,live=false,all=false,track}){
  if(!graph)return
  const layout=modelLayout()
  const metres=p=>p.clone().multiplyScalar(L)
  const source=layout.hidden.map(metres)
  const {hidden}=graph
  const lines=[],dots=[],edges=[],terms=[]
  for(const [id,value] of hidden.entries())dots.push(...dot(source[id],value,activationLight(value)))
  const incoming=(upstream?.links||[]).filter(edge=>track==null||edge.to===track),inputs=[]
  let nonzero=upstream?.nonzero||0
  if(upstream){
    const positions=new Map()
    for(const [index,value] of upstream.entries){
      const p=metres(layout.inputs[index])
      positions.set(index,p)
      inputs.push({index,value,p,channel:layout.channels[index-layout.contextSize]})
      dots.push(...dot(p,value,activationLight(value),3))
    }
    for(const {from,to,product} of incoming){
      const light=contributionLight(product,layout.inputRms)
      lines.push(...line(positions.get(from),source[to],product,light))
    }
  }
  for(const row of graph.rows)for(const channel of row.sources){
    const {token,index,score,bias}=channel
    const p=metres(layout.targets[index])
    const selected=row.token===choice?.token
    terms.push({index,p,score,bias,token,parent:row.token,selected})
    nonzero+=channel.nonzero
    for(const {from,product,weight} of channel.edges){
      if(track!=null&&from!==track)continue
      const light=contributionLight(product,layout.rms)
      lines.push(...line(source[from],p,product,light))
      edges.push({from,to:index,token:row.token,channel:token,weight,product,selected})
    }
    dots.push(...dot(p,score,scoreLight(score),diamond))
  }
  const buffer=pack(lines,dots)
  const summary={stage:'design',key,anchor:frame.anchor?.toArray(),nodes:dots.length/12,
    hidden:hidden.length,outputs:terms.length,inputs:inputs.length,links:edges.length+incoming.length,
    incoming:incoming.length,outgoing:edges.length,nonzero,all,track,
    selected:edges.filter(e=>e.selected).length,lines:lines.length/12,bytes:buffer.byteLength}
  return {buffer,source,hidden,terms,edges,inputs,incoming,summary,length:L,live}
}

export function designField(frame,input,events,state,log,n,live,all=false,track){
  const {choice,event}=state
  if(choice.phase==='qwen')return
  const signal=event.signal||log?.signals?.[n-1]
  const full=all||track!=null
  const graph=signalGraph(event,signal,full?Infinity:3)
  const upstream=inputGraph(signal,graph,full)
  return spatialField(frame,{length:input.plan.length,key:input.key,graph,upstream,choice:choice.row,live,all,track})
}

// The four decoder layers are a separate model. They do not inherit any
// structure-network nodes, and the selected spline region is displayed
// on the hull itself. It is not a decoder edge.
export function decoderField(net,n,L,region){
  const {layers,links}=net
  const nodes=[],planes=[],edges=[],dots=[],lines=[]
  for(const [layer,values] of layers.entries()){
    const plane=planes[layer]=[]
    for(const [index,value] of values.entries()){
      let p
      if(layer===3){
        const u=index%11/5-1,t=(Math.floor(index/11)-2)*.72
        p=V(u*.551,.148+.114*Math.cos(t)+.043*u*u,.265*Math.sin(t))
      }else{
        const t=2*Math.PI*(index+.39)/values.length+.28*layer
        const y=[.623,.49,.354][layer]
        const r=[.365,.493,.566][layer]
        p=V(r*Math.cos(t),y+.036*Math.cos(2*t+.75*layer),(.19+.053*layer)*Math.sin(t))
      }
      const node={p:p.multiplyScalar(L),number:nodes.length+1,index,layer,value}
      nodes.push(node);plane.push(node)
      const intensity=layer===0||layer===3?scoreLight(value):activationLight(value)
      dots.push(...dot(node.p,value,intensity,layer===3?diamond:circle))
    }
  }
  const focus=nodes[n-1]
  for(let k=1;k<layers.length;k++){
    for(const {from,to,value,weight} of links[k]){
      if(!value)continue
      const a=planes[k-1][from],b=planes[k][to]
      edges.push({from,to,layer:k,weight,product:value})
      lines.push(...line(a.p,b.p,value,contributionLight(value,net.rms[k])))
    }
  }
  const buffer=pack(lines,dots)
  const summary={stage:'network',key:'cvae',anchor:focus.p.toArray(),index:n,layer:focus.layer,
    nodes:nodes.length,hidden:layers[1].length+layers[2].length,links:edges.length,
    nonzero:net.nonzero,all:net.full,station:region.peak<0?null:1+region.peak,clamped:!!region.clamped,
    lines:lines.length/12,bytes:buffer.byteLength}
  return {buffer,summary,nodes,focus,edges,length:L}
}
