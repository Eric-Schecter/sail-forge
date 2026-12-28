import {signalGraph} from './structure.js'
import {percent} from './decision.js'
import {modelLayout} from './field-layout.js'
import {activationLight,scoreLight,contributionLight} from './signal-light.js'

const ns='http://www.w3.org/2000/svg'
const plus='#ffc778',minus='#66e0e1'
const color=value=>value<0?minus:plus
const put=(parent,tag,attrs,content)=>{
  const el=document.createElementNS(ns,tag)
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value)
  if(content!=null)el.textContent=content
  parent.append(el)
  return el
}

// Only the structural model exposes this hidden layer. Qwen supplies a
// separate score vector, never a hidden layer or a stream of thoughts.
export function activationPlot(host,s,design){
  host.hidden=true
  host.replaceChildren()
  if(!design||design.choice.phase==='qwen')return
  const {event,choice}=design
  const signal=event.signal||s.log?.signals?.[s.n-1]
  const graph=signalGraph(event,signal)
  if(!graph)return
  const {rows,hidden}=graph
  host.hidden=false
  const header=document.createElement('div')
  header.className='signalMeta'
  const name=document.createElement('span'),source=document.createElement('span')
  name.textContent='结构模型 · '+hidden.length
  source.textContent='结构偏好'
  header.append(name,source)
  host.append(header)
  const h=Math.max(78,rows.length*13)
  const svg=put(host,'svg',{viewBox:'0 0 224 '+h,'aria-label':'隐藏层激活和结构候选相对权重'})
  const lines=put(svg,'g',{fill:'none'})
  const dots=put(svg,'g',{})
  const output=put(svg,'g',{})
  const legend=document.createElement('output')
  const note=(s.live?'实时采集':s.log?.recomputed?'校验重算':'历史记录')
  host.dataset.source=note
  const reset=()=>{
    legend.innerHTML='<span>● 正值</span>　<span>● 负值</span>　'+note
  }
  reset()
  host.append(legend)
  const pos=i=>[5+(i%14)*7.65,h/2+(Math.floor(i/14)-3.5)*9]
  const {rms}=modelLayout()
  const markers=[]
  for(const [j,item] of rows.entries()){
    const v=choice.d.rows[j]
    const y=h/2+(j-(rows.length-1)*.5)*Math.min(20,h/rows.length)
    const x=153
    // For a grouped square rig show each tier's largest terms. Do not
    // attribute the combined log-sum-exp to a single neuron.
    for(const [k,channel] of item.sources.entries()){
      const dest=y+3.8*(k-(item.sources.length-1)/2)
      for(const {from,product} of channel.edges){
        const [a,b]=pos(from)
        put(lines,'path',{d:'M'+a+' '+b+' L'+x+' '+dest,
          'stroke-width':1,stroke:color(product),opacity:contributionLight(product,rms)})
      }
      put(output,'circle',{cx:x,cy:dest,r:item.sources.length>1?1.7:3.2,
        fill:color(channel.score),opacity:scoreLight(channel.score)})
    }
    const tone='#d4e6ed'
    put(output,'text',{x:164,y:y+3.4,fill:tone,'font-size':10.8},item.token)
    put(output,'text',{x:223,y:y+3.5,fill:tone,'text-anchor':'end','font-size':11.6,'font-family':'Consolas, monospace'},percent(v.structure))
    const hit=put(output,'rect',{x:146,y:y-6,width:78,height:12,fill:'transparent'})
    const show=()=>{legend.textContent=v.label+' · 结构得分 '+v.rawStructure.toFixed(5)}
    hit.onpointerenter=hit.onclick=show
    hit.onpointerleave=reset
  }
  for(const [i,value] of hidden.entries()){
    const [cx,cy]=pos(i)
    put(dots,'circle',{cx,cy,r:2.65,fill:color(value),opacity:activationLight(value),'data-hidden':i})
    markers.push({cx,cy,i,value})
  }
  for(const {cx,cy,i,value} of markers){
    const hit=put(dots,'rect',{x:cx-3.8,y:cy-4.5,width:7.6,height:9,fill:'transparent'})
    const show=()=>{legend.textContent='隐藏节点 '+(i+1)+'　'+(value>0?'+':'')+value.toFixed(6)}
    hit.onpointerenter=hit.onclick=show
    hit.onpointerleave=reset
  }
}
