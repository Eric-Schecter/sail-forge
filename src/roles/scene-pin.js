import {nodeName} from './decoder-view.js'
import {describeKey,describeValue} from './trace-data.js'
import {guideSigns} from './guide-signs.js'
import {sightSigns} from './sight-signs.js'

const signed=v=>(v>0?'+':'')+v.toFixed(6)
const context=['航速','运载','战斗','装饰','尺度','航程','隐蔽','纵帆倾向','战船','商船','冒险船']
function probes(spec){
  const f=spec.field
  if(spec.nodes)return spec.nodes.map(node=>({...node,
    title:nodeName(node.layer,node.index),line:'CVAE　'+signed(node.value)}))
  if(!f)return []
  if(f.live){
    // Live views accept no input. Only project the three readouts for
    // the submitted prefix, never next-step data from the worker queue.
    const t=spec.evidence
    if(!t||t.none)return []
    const points=[{id:t.id,p:t.source},{output:t.term.index,p:t.term.p}]
    for(const incoming of t.inputEdges.slice(0,f.summary.pictorial?2:1))points.push({input:incoming.from,p:incoming.point})
    return points
  }
  const key=f.summary.key
  const tracked=f.summary.pathId??f.summary.track
  const trace=spec.evidence
  const contribution=(path,edge)=>path+' · '+(edge?'权重 '+signed(edge.weight)+' · 贡献 '+signed(edge.product):'贡献 0')
  const result=[]
  for(const [id,p] of f.source.entries()){
    if(f.summary.path&&id!==f.summary.pathId)continue
    const top=trace?.id===id&&trace.out||f.edges.filter(e=>e.from===id).sort((a,b)=>Math.abs(b.product)-Math.abs(a.product))[0]
    result.push({p,id,title:'计算节点 H'+(id+1)+'　激活 '+signed(f.hidden[id]),
      line:top?contribution(describeValue(key,top.channel),top):'点击跟踪该节点的全部连接'})
  }
  for(const t of f.terms){
    const via=tracked??(trace?.term===t?trace.id:undefined)
    result.push({p:t.p,output:t.index,
      title:describeValue(key,t.token)+' · 结构得分 '+signed(t.score),
      line:via!=null?contribution('来自 H'+(via+1),f.edges.find(e=>e.to===t.index&&e.from===via)):
        '各节点的贡献相加，再加上偏置 '+signed(t.bias)})
  }
  for(const {p,index,channel,value} of f.inputs){
    const via=tracked??(trace?.inputEdges?.some(e=>e.from===index)?trace.id:undefined)
    result.push({p,input:index,
      title:(channel?describeKey(channel.key)+' · '+describeValue(channel.key,channel.token):context[index])+'　'+signed(value),
      line:via!=null?contribution('传给 H'+(via+1),f.incoming.find(e=>e.from===index&&e.to===via)):
        (channel?'先前选择':'条件输入')+' · 点圆点可查看连接贡献'})
  }
  return result
}

// Project only after the same camera and ocean transform have been submitted.
export function scenePin(select,pick,fail,track,sight){
  const root=document.getElementById('studyPin'),label=root.querySelector('div')
  const host=document.getElementById('viewer'),framing=document.getElementById('framing')
  const clamp=(x,l,h)=>Math.max(l,Math.min(h,x))
  const tip=document.createElement('div')
  tip.id='spatialTip';tip.hidden=true
  const heading=document.createElement('b'),text=document.createElement('span')
  tip.append(heading,text);host.append(tip)
  const reading=document.createElement('output')
  reading.id='trackedNode';reading.hidden=true
  host.append(reading)
  const signs=(sight?sightSigns:guideSigns)(host,pick,fail)
  let targets=[],start,field,hover=0,request,epoch=0,hovered
  function hide(){
    tip.hidden=true;hovered=undefined;hover++
    host.classList.remove('overNode')
    if(request)cancelAnimationFrame(request)
    request=0
  }
  function clear(){root.hidden=reading.hidden=true;targets=[];start=field=null;epoch++;hide();signs.clear()}
  function attach(spec,{title,subtitle,trial}){
    clear()
    if(!spec.anchor)return
    targets=probes(spec)
    field=spec.field
    const tracked=field?.summary.track
    const watched=tracked==null||field?.summary.path?null:targets.find(t=>t.id===tracked)
    const sync=!document.documentElement.hasAttribute('data-form')&&signs.bind(spec,targets)
    if(watched)reading.textContent='H'+(tracked+1)+'  '+signed(field.hidden[tracked])
    root.classList.toggle('inWorld',!!spec.field||spec.stage==='design')
    let measured,side,corner
    const trace=spec.evidence
    const marked=trace&&!trace.none?targets.filter(t=>t.id===trace.id||t.output===trace.term.index||
      t.input!=null&&trace.inputEdges.some(e=>e.from===t.input)):[]
    spec.presented=(p,project)=>{
      const w=host.clientWidth,h=host.clientHeight
      for(const node of targets){
        const v=project(node.p)
        node.x=(1+v.x)*w/2;node.y=(1-v.y)*h/2;node.z=v.z
      }
      if(sight){
        if(sync)sync(framing.getBoundingClientRect())
        return
      }
      if(watched){
        const {x,y,z}=watched
        reading.hidden=x<0||y<0||x>w||y>h||z< -1||z>1
        reading.style.transform='translate('+clamp(x-59,6,w-132)+'px,'+(y>40?y-33:y+12)+'px)'
      }
      if(hovered&&Math.hypot(hovered.node.x-hovered.x,hovered.node.y-hovered.y)>11)hide()
      const x=(1+p.x)*w/2,y=(1-p.y)*h/2
      const guided=root.classList.contains('guided')
      if(!guided&&(p.z< -1||p.z>1||x<0||y<0||x>w||y>h)){root.hidden=true;return}
      root.hidden=false
      if(!measured||measured.w!==w||measured.h!==h||measured.lh!==label.offsetHeight||Math.abs(measured.rect.height-framing.clientHeight)>1){
        const rect=framing.getBoundingClientRect()
        const caption=guided&&spec.guideCaption?spec.guideCaption:subtitle
        label.querySelector('small').textContent=rect.width<640?caption.replace(/^(.*?草模) · .* · /,'$1 · ').replace(/^(已选|实时|预览) · /,''):caption
        label.querySelector('b').textContent=title
        root.classList.toggle('trial',!!trial)
        measured={w,h,rect,lw:label.offsetWidth,lh:label.offsetHeight}
        side=corner=undefined
      }
      const {rect,lw,lh}=measured
      const space=w<680?28:Math.min(204,rect.width*.237)
      const left=rect.left+5,right=rect.right-5
      const top=rect.top+3,bottom=rect.bottom-3
      if(!side)side=x<w*.5?-1:1
      const widePlot=lh>95,narrow=rect.width<640
      let tx,ty
      if(guided){
        tx=left
        const up=top+(rect.height>430?13:2)
        ty=up
        // Keep the readout off all four explained endpoints. Decide once
        // per layout, so camera motion cannot make the card switch sides.
        if(marked.length){
          const corners=[[left,up],[right-lw,up],[left,bottom-lh-2],[right-lw,bottom-lh-2]]
          if(corner==null){
            const cost=corners.map(([x,y],i)=>{
              const overlap=marked.filter(t=>t.x>x-16&&t.x<x+lw+16&&t.y>y-19&&t.y<y+lh+19)
              return overlap.length*10+i
            })
            corner=cost.indexOf(Math.min(...cost))
          }
          ;[tx,ty]=corners[corner]
        }
        if(w<=509||w<=760&&h>=576){
          tx=(w-lw)*.5
          ty=rect.top-49
        }
      }else if((spec.field||spec.stage==='design')&&!widePlot){
        // Keep the readout outside the geometry; the graph owns no leader lines.
        tx=side<0?left:right-lw
        const shifted=y-top>lh+94
        ty=narrow?(shifted?top+5:bottom-lh-5):clamp(y+(shifted?-lh-102:82),top,bottom-lh)
      }else if(widePlot){
        // Keep the large activation diagram in the outer margin, never in
        // front of the main mast. At bow and stern, clear the anchor by
        // moving vertically on the same side instead of crossing the ship.
        if(side<0&&x>right-lw-32)side=1
        if(side>0&&x<left+lw+32)side=-1
        tx=side>0?right-lw:left
        const near=x>tx-54&&x<tx+lw+54
        const above=clamp(y-lh-56,top,bottom-lh)
        const below=clamp(y+56,top,bottom-lh)
        if(!spec.rigged||near){
          ty=y-top>=lh+20||bottom-y<lh+20?above:below
          if(!spec.rigged&&ty===above)ty=top+4
          if(near&&y>ty-13&&y<ty+lh+13){side*=-1;tx=side>0?right-lw:left}
        }else ty=clamp(y-lh*.76,top,bottom-lh)
      }else{
        if(side<0&&x-left<lw+26&&right-x>lw+64)side=1
        if(side>0&&right-x<lw+26&&x-left>lw+64)side=-1
        tx=narrow?(side>0?right-lw:left):clamp(x+(side===1?space:-space-lw),left,right-lw)
        const above=y-top>lh+(w<680?44:65)
        ty=narrow?(y-top>lh+20?top+5:bottom-lh-5):clamp(y+(above?-lh-57:56),top,bottom-lh)
      }
      tx=Math.round(tx);ty=Math.round(ty)
      const dx=clamp(x,tx+5,tx+lw-5)-x,dy=clamp(y,ty+3,ty+lh-3)-y
      root.style.transform='translate('+x+'px,'+y+'px)'
      root.style.setProperty('--dir',Math.atan2(dy,dx)+'rad')
      root.style.setProperty('--stem',Math.hypot(dx,dy)+'px')
      label.style.transform='translate('+(tx-x)+'px,'+(ty-y)+'px)'
      sync?.(rect,{left:tx,top:ty,right:tx+lw,bottom:ty+lh},reading.hidden?null:reading.getBoundingClientRect())
    }
  }
  function candidates(x,y,r){
    if(field?.live||document.body.classList.contains('clean'))return []
    const distance=node=>Math.hypot(node.x-x,node.y-y)
    return targets.filter(n=>n.z>=-1&&n.z<=1&&distance(n)<r)
      .sort((a,b)=>distance(a)-distance(b)||a.z-b.z)
  }
  async function inspect(x,y,tap=false,target){
    const ticket=++hover,version=epoch
    const labelHit=signs.hit(target)
    const list=labelHit?[labelHit]:candidates(x,y,tap?13:9)
    if(!list.length)return hide()
    const hit=await pick(field,list)
    if(version!==epoch||!tap&&ticket!==hover)return
    if(!hit)return hide()
    if(tap&&hit.number)return select(hit.number)
    if(tap&&hit.id!=null)return track(hit.id)
    if(sight){
      if(tap)sight.follow(field,hit)
      else host.classList.toggle('overNode',!!hit.number||hit.id!=null||hit.output!=null||field?.inputs?.some(e=>e.index===hit.input&&e.channel))
      return
    }
    hovered={node:hit,x:hit.x,y:hit.y}
    heading.textContent=hit.title;text.textContent=hit.line;tip.hidden=false
    host.classList.toggle('overNode',!!hit.number||hit.id!=null)
    const left=clamp(x+15,8,host.clientWidth-tip.offsetWidth-8)
    const top=y>tip.offsetHeight+16?y-tip.offsetHeight-12:y+12
    tip.style.transform='translate('+left+'px,'+top+'px)'
  }
  host.addEventListener('pointermove',e=>{
    if(e.buttons||e.pointerType==='touch'||!targets.length)return
    if(sight&&field?.summary.path){
      sight.illuminate(field,signs.hit(e.target))
      return
    }
    if(request)cancelAnimationFrame(request)
    request=requestAnimationFrame(()=>{
      request=0
      inspect(e.clientX,e.clientY,false,e.target).catch(fail)
    })
  })
  const leave=()=>{hide();sight?.illuminate(field)}
  host.addEventListener('pointerleave',leave)
  host.addEventListener('wheel',leave,{passive:true})
  host.addEventListener('pointerdown',e=>{
    hide()
    if(e.button===0&&targets.length&&!document.body.classList.contains('clean'))start={x:e.clientX,y:e.clientY}
  })
  host.addEventListener('pointercancel',()=>{start=null;hide()})
  host.addEventListener('pointerup',e=>{
    const a=start;start=null
    if(!a||Math.hypot(a.x-e.clientX,a.y-e.clientY)>4)return
    inspect(e.clientX,e.clientY,true,e.target).catch(fail)
  })
  return {clear,attach,get targets(){return targets}}
}
