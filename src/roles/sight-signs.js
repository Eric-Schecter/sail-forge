import {activationLight} from './signal-light.js'
import {stamp,motif,sourceMotif} from './sight-icon.js'

const warm='#ffb342',cool='#20e8ff'
const tint=x=>x<0?cool:warm

// The two arcs partition the entire signed input (including bias). The centre
// is the measured post-tanh activation. The displayed arrows are only a subset.
function balance(t){
  const total=t.positive+t.negative
  const arc=(start,amount,color)=>amount>0?'<circle cx="32" cy="32" r="26" fill="none" pathLength="1" stroke="'+color+'" stroke-width="5" stroke-linecap="butt" stroke-dasharray="'+amount+' 1" stroke-dashoffset="'+(-start)+'" transform="rotate(-90 32 32)"/>':''
  return stamp((total?arc(0,t.positive/total,warm)+arc(t.positive/total,t.negative/total,cool):'')+
    '<circle cx="32" cy="32" r="14.5" fill="'+tint(t.value)+'" opacity="'+activationLight(t.value)+'"/>')
}
export function sightSigns(host,pick,fail){
  const layer=document.createElement('div')
  layer.id='sightNodes';layer.setAttribute('aria-hidden','true');host.append(layer)
  const lookup=new WeakMap()
  let version=0
  function clear(){version++;layer.replaceChildren()}
  function hit(target){
    const element=target?.closest('.sightNode')
    if(element?.isConnected)return lookup.get(element)
  }
  function bind(spec,targets){
    const ticket=++version
    const f=spec.field,t=spec.evidence
    if(!f?.terms||!t||t.none)return
    const single=f.summary.path
    const entries=[]
    function put(node,kind,icon,value,intensity,diameter,interactive){
      if(!node)return
      const el=document.createElement('div')
      el.className='sightNode '+kind
      if(node.input!=null){
        el.dataset.input=node.input
        if(spec.via?.index===node.input)el.classList.add('pointed')
      }
      el.innerHTML=icon
      el.style.setProperty('--hue',tint(value))
      el.style.setProperty('--energy',intensity)
      if(interactive&&!f.live)el.classList.add('pickable')
      el.style.visibility='hidden'
      layer.append(el)
      lookup.set(el,node)
      entries.push({node,el,diameter})
    }
    // Rims repeat the incident term. Expanding the graph keeps the same
    // endpoints identifiable. A grouped sail has no chosen tier yet, so
    // depict the parent option at the real contributing channel's position.
    const opacity=i=>f.buffer[12*i+11]
    put(targets.find(n=>n.output===t.term.index),'out',motif(f.summary.key,t.token),
      t.out.product,opacity(f.incoming.length+f.edges.indexOf(t.out)),68,true)
    put(targets.find(n=>n.id===t.id),'hub',balance(t),t.value,activationLight(t.value),38,true)
    for(const edge of t.inputEdges){
      const item=f.inputs.find(x=>x.index===edge.from)
      if(item)put(targets.find(n=>n.input===item.index),'in',sourceMotif(item),edge.product,
        opacity(f.incoming.findIndex(e=>e.from===item.index)),50,!!item.channel)
    }
    if(!entries.length)return
    const nodes=entries.map(e=>e.node)
    let last=[],stampAt=0,visible=new Set(),busy=false,clip
    function place(){
      if(!clip)return
      const factor=Math.max(.63,Math.min(1.13,Math.min(clip.width/.98,clip.height)/610))*(single?1:.78)
      const occupied=[]
      for(const {node,el,diameter} of entries){
        if(!visible.has(node)){el.style.visibility='hidden';continue}
        const {x,y}=node
        // Preserve the exact projected centre. When two centres coincide
        // keep the destination and let the smaller underlying GPU mark show.
        let size=diameter*factor
        for(const other of occupied){
          const distance=Math.hypot(x-other.x,y-other.y)
          size=Math.min(size,2*distance-other.size-5)
        }
        if(size<diameter*.49||x<clip.left-4||y<clip.top-4||x>clip.right+4||y>clip.bottom+4){
          el.style.visibility='hidden';continue
        }
        occupied.push({x,y,size})
        el.style.width=el.style.height=size+'px'
        el.style.transform='translate3d('+(x-size/2)+'px,'+(y-size/2)+'px,0)'
        el.style.visibility='visible'
      }
    }
    return rect=>{
      clip=rect
      const now=performance.now()
      const changed=nodes.some(({x,y,z},i)=>!last[i]||Math.hypot(x-last[i].x,y-last[i].y)>2||Math.abs(z-last[i].z)>.0001)
      if(!busy&&(changed||now-stampAt>350)){
        busy=true;stampAt=now
        last=nodes.map(({x,y,z})=>({x,y,z}))
        pick(f,nodes,true).then(result=>{
          if(ticket!==version||!result)return
          visible=new Set(result);place()
        }).catch(fail).finally(()=>{busy=false})
      }
      place()
    }
  }
  return {clear,bind,hit}
}
