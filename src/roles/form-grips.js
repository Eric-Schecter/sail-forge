import {shapeLines,previewLines,changeShape} from './form-lines.js'

const scale=dir=>Math.hypot(dir.x,dir.y)
const diff=(a,b)=>({x:a.x-b.x,y:a.y-b.y})
const cross=(a,b)=>a.x*b.y-a.y*b.x
function solve(delta,a,b){
  const det=b&&cross(a,b)
  if(b&&Math.abs(det)>scale(a)*scale(b)*.16)
    return [cross(delta,b)/det,cross(a,delta)/det]
  return [(delta.x*a.x+delta.y*a.y)/Math.max(1,a.x*a.x+a.y*a.y),0]
}
const glyph=both=>'<svg viewBox="-16 -16 32 32" aria-hidden="true">'+
  '<circle r="7.1"/><circle class="core" r="2.6"/><path d="M-10 -3 -13 0 -10 3M10 -3 13 0 10 3'+
  (both?'M-3 -10 0 -13 3 -10M-3 10 0 13 3 10':'')+'"/></svg>'

export function formGrips(view,commit,fail){
  const host=document.getElementById('viewer')
  const group=document.createElement('div')
  group.id='formGrips'
  host.append(group)
  let active,drag,raf=0
  function clear(){
    cancelAnimationFrame(raf);raf=0
    drag=active=undefined
    group.replaceChildren()
    group.classList.remove('dragging')
  }
  function attach(frame,ship,rigged){
    clear()
    const {plan,construction:{surface}}=ship
    const initial=shapeLines(plan,surface.program,rigged)
    const state=active={frame,plan,surface,rigged}
    const items=new Map()
    for(const h of initial.handles){
      const button=document.createElement('button')
      button.type='button';button.dataset.grip=h.id
      button.setAttribute('aria-label',h.title)
      button.innerHTML=glyph(h.second)
      button.onpointerdown=e=>start(e,h)
      button.onkeydown=e=>{
        if(drag||!['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key))return
        e.preventDefault();e.stopPropagation()
        const step=(e.shiftKey?.005:.018)*plan.length
        const dx=(e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0)*step
        const dy=(e.key==='ArrowDown'?-1:e.key==='ArrowUp'?1:0)*step
        const [u,v]=solve({x:dx*state.unit,y:dy*state.unit},h.axis,h.other)
        commit(changeShape(plan,h,u,v))
      }
      items.set(h.id,button)
      group.append(button)
    }
    function paint(lines,project){
      if(active!==state)return
      const w=host.clientWidth,h=host.clientHeight
      const toScreen=p=>{
        const v=project(p)
        return {x:(v.x+1)*w/2,y:(1-v.y)*h/2,z:v.z}
      }
      for(const grip of lines.handles){
        const b=items.get(grip.id)
        if(!b)continue
        const p=toScreen(grip.p)
        const axis=d=>diff(toScreen(grip.p.clone().add(d)),p)
        grip.axis=axis(grip.first)
        grip.other=grip.second&&axis(grip.second)
        if(grip.id==='keel')state.unit=scale(grip.axis)
        const r=Math.atan2(grip.axis.y,grip.axis.x)
        b.hidden=!!(p.z< -1||p.z>1||p.x<0||p.y<0||p.x>w||p.y>h)
        b.style.transform='translate('+p.x+'px,'+p.y+'px) rotate('+(grip.other?0:r)+'rad)'
        b.style.cursor=grip.other?'move':Math.abs(grip.axis.x)<Math.abs(grip.axis.y)?'ns-resize':'ew-resize'
      }
    }
    state.paint=paint
    frame.presented=(_,project)=>paint(initial,project)
  }
  function start(e,grip){
    if(e.button!==0||drag||!active||!grip.axis)return
    e.stopPropagation();e.preventDefault()
    const el=e.currentTarget
    drag={el,id:e.pointerId,grip,axis:grip.axis,other:grip.other,x:e.clientX,y:e.clientY}
    el.setPointerCapture(e.pointerId)
    el.onpointermove=move;el.onpointerup=finish;el.onpointercancel=cancel;el.onlostpointercapture=cancel
  }
  function move(e){
    if(e.pointerId!==drag?.id)return
    const delta={x:e.clientX-drag.x,y:e.clientY-drag.y}
    if(!drag.delta&&scale(delta)<3)return
    drag.delta=delta
    if(!raf)raf=requestAnimationFrame(redraw)
  }
  function current(){
    const [u,v]=solve(drag.delta,drag.axis,drag.other)
    return changeShape(active.plan,drag.grip,u,v)
  }
  function redraw(){
    raf=0
    if(!active||!drag?.delta)return
    const plan=current()
    const key=JSON.stringify(plan)
    if(key===drag.last)return
    drag.last=key
    group.classList.add('dragging')
    drag.el.classList.add('pulled')
    try{
      const {frame,rigged,surface,paint}=active
      const drawing=previewLines(plan,rigged,drag.grip.id,!!surface.finishes.edged)
      const water={length:plan.length,beam:plan.beam,trim:0,skinCount:0}
      view.showStudy({...frame,field:drawing.field,prefix:new Map(),water,
        presented:(_,project)=>paint(drawing,project)}).catch(fail)
    }catch(e){cancel();fail(e)}
  }
  function finish(e){
    if(e.pointerId!==drag?.id)return
    move(e)
    const result=drag.delta&&current()
    if(!result||JSON.stringify(result)===JSON.stringify(active.plan))return cancel()
    clear()
    commit(result)
  }
  function cancel(){
    if(!drag)return
    drag.el.classList.remove('pulled')
    drag=undefined
    group.classList.remove('dragging')
    cancelAnimationFrame(raf);raf=0
    if(active)view.showStudy(active.frame).catch(fail)
  }
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&drag){e.stopImmediatePropagation();e.preventDefault();cancel()}
  },true)
  return {attach,clear}
}
