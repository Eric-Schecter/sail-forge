import {signed} from './guide-view.js'

// All tags are tied to existing model coordinates. Never use invisible
// proxy dots or route a decorative leader line across the hull.
export function guideSigns(host,pick,fail){
  const layer=document.createElement('div')
  layer.id='pathLabels';layer.setAttribute('aria-hidden','true');host.append(layer)
  let version=0
  const tags=new WeakMap()
  function hit(element){
    const tag=element?.closest('.pathLabel')
    if(tag&&tag.isConnected)return tags.get(tag)
  }
  function clear(){version++;layer.replaceChildren()}
  function bind(spec,targets){
    const key=++version
    const field=spec.field,t=spec.evidence
    if(!t||t.none||field.summary.all||document.body.classList.contains('studyDetails'))return
    const solo=field.summary.path
    const entries=[]
    function mark(node,title,type,num){
      if(!node)return
      const el=document.createElement('div')
      el.className='pathLabel';el.dataset.kind=type
      tags.set(el,node)
      if(!field.live)el.dataset.inspect=type==='ci'?'track':'read'
      const glyph=document.createElement('i')
      glyph.className=type
      el.append(glyph,document.createTextNode(title))
      if(solo&&num!=null){
        const read=document.createElement('span')
        read.className=num<0?'neg':'pos'
        read.textContent=type==='di'?signed(num)+' 分':signed(num)
        el.append(read)
      }
      el.style.visibility='hidden'
      layer.append(el)
      entries.push({el,node})
    }
    if(field.summary.track==null||solo)mark(targets.find(n=>n.id===t.id),'H'+(t.id+1),'ci',t.value)
    mark(targets.find(n=>n.output===t.term.index),t.name,'di',t.out.product)
    for(const e of t.inputEdges.slice(0,solo?2:1))mark(targets.find(n=>n.input===e.from),e.name,'sq',e.product)
    if(!entries.length)return
    const nodes=entries.map(e=>e.node)
    let blocked=[],clip,visible=new Set(),last=[],depthBusy=false,viewStamp=0
    function layout(){
      if(!clip)return
      const taken=blocked.slice()
      for(const e of entries){
        const {el,node}=e
        el.style.visibility='hidden'
        if(!visible.has(node))continue
        const {x,y}=node
        const w=e.w,h=e.h,g=10
        const top=[x-w/2,y-h-g],bottom=[x-w/2,y+g]
        const l=[x-w-g,y-h/2],r=[x+g,y-h/2]
        const sides=el.dataset.kind==='ci'?[top,l,r,bottom]:el.dataset.kind==='di'?[r,top,bottom,l]:[l,r,bottom,top]
        let best,cost=1e6
        for(const [i,[a,b]] of sides.entries()){
          if(a<clip.left||a+w>clip.right||b<clip.top||b+h>clip.bottom)continue
          if(taken.some(d=>a<d.right+4&&a+w>d.left-4&&b<d.bottom+4&&b+h>d.top-4))continue
          let c=i
          for(const q of targets){
            if(q===node||q.x<a-6||q.x>a+w+6||q.y<b-6||q.y>b+h+6)continue
            c+=nodes.includes(q)?100:q.output!=null?9:1
          }
          if(c<cost){best=[a,b];cost=c}
        }
        if(!best||cost>=100)continue
        const [a,b]=best
        el.style.transform='translate('+Math.round(a)+'px,'+Math.round(b)+'px)'
        el.style.visibility='visible'
        taken.push({left:a,top:b,right:a+w,bottom:b+h})
      }
    }
    function sync(rect,card,readout){
      clip=rect
      blocked=[card,readout].filter(Boolean)
      for(const e of entries)if(!e.w||e.frameWidth!==rect.width){
        e.w=e.el.offsetWidth;e.h=e.el.offsetHeight;e.frameWidth=rect.width
      }
      const now=performance.now()
      const changed=nodes.some(({x,y,z},i)=>!last[i]||Math.hypot(x-last[i].x,y-last[i].y)>2||Math.abs(z-last[i].z)>.0001)
      // One small async depth probe for every label together. No CPU
      // waits on the render loop. The dock does no work while stationary.
      if(!depthBusy&&(changed||now-viewStamp>350)){
        depthBusy=true
        last=nodes.map(({x,y,z})=>({x,y,z}))
        viewStamp=now
        pick(field,nodes,true).then(result=>{
          if(key!==version||!result)return
          visible=new Set(result);layout()
        }).catch(fail).finally(()=>{depthBusy=false})
      }
      layout()
    }
    return sync
  }
  return {clear,bind,hit}
}
