import {construct,destroy} from './build.js'
import {icon} from './icons.js'
import {planSteps,numeric} from './trace-data.js'
import {makePanel} from './process-panel.js'
import {processInfo} from './process-info.js'
import {timeline,advance,chapters,pad,clamp,resolveAt} from './trace-timeline.js'
import {processRenderer} from './process-renderer.js'
import {planSeed} from './loft-plan.js'
import {decision} from './decision.js'

const $=id=>document.getElementById(id)
const phases={
  loft:[2,'解码船体型线'],finish:[2,'绘制材质与纹章'],hull:[3,'生成船体与甲板'],
  equipment:[5,'布置甲板装备'],rig:[6,'架设桅帆与索具'],normals:[6,'合并网格与法线'],portrait:[7,'渲染预览图']
}
const roleLabel={war:'战船',trade:'商船',scout:'冒险船'}
const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function processPlayer({nova,view,nameFor,select,fail}){
  const panel=makePanel(),info=processInfo()
  const host=$('constructionScene'),seek=$('flowSeek'),play=$('flowPlay')
  const engine=nova?'Nova · WebGPU':'Three.js · WebGL 2'
  const renderer=processRenderer({host,nova,redraw})
  let intro=document.body.hasAttribute('data-decisions')
  let volume=true,compare=intro,focus,calculation
  const chooseView=(show3D,sideBySide=false)=>{
    volume=show3D;compare=sideBySide;focus=calculation=null
    if(sideBySide&&!task&&playing)go(pos)
    paint()
  }
  $('draftVolume').onclick=()=>chooseView(true)
  $('draftProfile').onclick=()=>chooseView(false)
  $('draftCompare').onclick=()=>chooseView(true,true)
  $('decisionPhases').addEventListener('click',e=>{
    const button=e.target.closest('button[data-calc]')
    if(!button||task||!lastFrame?.choice)return
    calculation={event:lastFrame.events.at(-1),phase:button.dataset.calc}
    focus=null
    go(sequence.position(1,lastFrame.step))
  })
  $('flowInfo').addEventListener('click',e=>{
    const button=e.target.closest('button[data-token]')
    if(!button||task||!lastFrame?.choice)return
    const event=lastFrame.events.at(-1)
    const token=button.dataset.token
    focus=focus?.event===event&&focus.token===token?null:{event,token}
    go(sequence.position(1,lastFrame.step))
  })
  const auto=$('autoProcess')
  try{auto.checked=localStorage.getItem('pelagos.show-process')!=='off'}catch{}
  auto.onchange=()=>{try{localStorage.setItem('pelagos.show-process',auto.checked?'on':'off')}catch{}}
  let task,bank=[],current,chosen=-1,origin=-1,ship,temporary,sequence,steps=[],log
  let pos=0,playing=false,startTime=0,raf=0,ticket=0,elapsed,brief,reference,loading=false
  let requested=false,painting,refreshFrame=0,lastFrame,uiKey
  let setup=Promise.resolve()
  const interrupted=()=>!panel.open||loading||!!task
  function release(){
    renderer.clear()
    if(temporary){destroy(temporary.group);temporary=undefined}
    ship=sequence=log=undefined;steps=[];lastFrame=focus=calculation=undefined
    info.reset();uiKey=undefined
  }
  function stop(){
    playing=false;startTime=0
    cancelAnimationFrame(raf);raf=0
  }
  function close(){
    ticket++;stop()
    cancelAnimationFrame(refreshFrame);refreshFrame=0;requested=false
    if(panel.open)panel.close()
    view.suspend?.(false)
    release()
    $('flowInfo').replaceChildren();$('flowText').replaceChildren()
    bank=[];current=undefined;elapsed=brief=reference=undefined
    loading=false;chosen=origin=-1
  }
  function error(e){
    close();fail(e)
  }
  function show(){
    if(panel.open)return
    view.suspend?.(true)
    panel.showModal()
  }
  function ships(){
    const list=$('flowShips')
    const labels=task?task.tasks.map(t=>roleLabel[t.role]||'图文设计'):bank.map(s=>nameFor(s.p))
    list.replaceChildren()
    if(labels.length<2)return
    for(const [i,name] of labels.entries()){
      const button=document.createElement('button')
      button.innerHTML='<small>'+pad(i+1)+'</small><span></span>'
      button.lastElementChild.textContent=name
      button.title=name
      button.disabled=!!task
      button.onclick=()=>{if(i!==chosen&&!task)load(i,pos,playing)}
      list.append(button)
    }
  }
  function statusUI(frame){
    const live=!!task
    const selected=live?frame.index:chosen
    const key=[live,selected,playing,pos===0,pos===8,loading].join('-')
    if(key!==uiKey){
      uiKey=key
      panel.classList.toggle('live',live)
      for(const [i,b] of [...$('flowShips').children].entries())b.setAttribute('aria-pressed',String(i===selected))
      const label=playing?'暂停':pos===8?'重新播放':'播放'
      const kind=playing?'pauseFlow':pos===8?'replayFlow':'playFlow'
      play.title=label+' · 空格';play.setAttribute('aria-label',label)
      play.innerHTML=icon(kind)
      const disabled=live||loading
      for(const el of [play,seek,$('flowRate'),...$('flowLabels').children])el.disabled=disabled
      $('flowNext').disabled=$('flowEnd').disabled=disabled||pos===8
      $('flowPrev').disabled=disabled||pos===0
      $('flowUse').disabled=loading
      $('flowUse').textContent=live?'后台生成':chosen===origin?'返回造船所':'选用此船'
      $('flowEnd').hidden=pos===8
    }
    const value=live?frame.stage+(frame.buildStage ? .5 : .1):pos
    $('flowProgress').style.setProperty('--position',value*12.5+'%')
    seek.value=value
    seek.setAttribute('aria-valuetext',chapters[frame.stage]+(frame.n?'，'+numeric(frame.n)+' 面':''))
  }
  function snapshot(){
    if(task){
      const {prompt,seed,reference,cache,failed,index,mode,report,buildStage,p}=task
      const events=task.steps[index]||[]
      if(index===0&&mode==='qwen'&&events.length&&!buildStage)task.seen=Math.max(task.seen,events.length)
      const stage=buildStage?phases[buildStage][0]:events.length?1:0
      const progress=report.match(/(\d+)\s*\/\s*(\d+)\s*MB/)
      const bytes=progress?[+progress[1],+progress[2]]:null
      const loading=buildStage?report:events.length?null:bytes?'正在读取模型':report
      const job=task.tasks[index]
      const sketchSeed=task.hullSeed??planSeed(seed,job?.variation)
      return {prompt,seed,reference,active:true,index,events:events.slice(),report,buildStage,loading,bytes,stage,
        volume,sketchSeed,role:job?.role,
        n:0,t:0,cache,failed,mode,p,name:'第 '+(index+1)+' 艘'}
    }
    if(!sequence)return
    const state=sequence.see(pos)
    const events=state.stage===1?steps.slice(0,state.step):[]
    const p=ship.plan
    const mode=log?.steps?.length?log.mode:'plan'
    const loading=state.stage===0?(mode==='plan'?'读取船舶图纸':'读取已保存的设计'):''
    return {...state,events,mode,log,p,ship,engine,loading,elapsed,playing,parts:sequence.parts,
      volume,sketchSeed:p.seed,role:p.role,
      name:nameFor(p),prompt:brief,reference,failed:false}
  }
  function paint(){
    if(!panel.open||loading)return
    requested=true
    if(painting)return
    painting=(async()=>{
      while(requested&&panel.open&&!loading){
        requested=false
        const f=snapshot()
        if(!f)break
        f.comparing=compare&&['qwen','light'].includes(f.mode)
        const design=f.stage===1&&f.volume
        const event=f.events.at(-1)
        if(calculation?.event!==event||f.resolved)calculation=null
        if(design&&f.comparing&&!f.resolved){
          f.choice=decision(event)
          f.phase=calculation?.phase||'draw'
          if(focus?.event===event)f.focus=focus.token
          else focus=null
        }
        // Present a matching choice, annotation and mesh. A worker can
        // finish after closing the dialog or changing to a different ship.
        if(design&&(!await renderer.paint(f)||!panel.open||loading))continue
        lastFrame=f
        if(design)lastFrame.draft=renderer.draftState()
        statusUI(f)
        info.update(f)
        if(!design)await renderer.paint(f)
      }
    })().catch(error).finally(()=>{
      painting=null
      if(requested)paint()
    })
  }
  function redraw(){
    if(refreshFrame||!panel.open)return
    refreshFrame=requestAnimationFrame(()=>{refreshFrame=0;paint()})
  }
  const observer=new ResizeObserver(redraw)
  observer.observe(host)
  function tick(now){
    if(!playing||interrupted())return
    if(startTime)pos=advance(pos,Math.min(.15,(now-startTime)/1000)*Number($('flowRate').value))
    startTime=now
    if(pos>=8)stop()
    paint()
    if(playing)raf=requestAnimationFrame(tick)
  }
  function resume(){
    if(interrupted()||playing)return
    if(pos>=8){pos=0;renderer.reset()}
    playing=true;startTime=0;raf=requestAnimationFrame(tick)
    paint()
  }
  function go(value){
    if(interrupted()||!sequence||!Number.isFinite(value))return
    stop();pos=clamp(value,0,8)
    paint()
  }
  const step=(direction,fine=false)=>{if(sequence)go(sequence.move(pos,direction,fine))}
  function load(index,at,autoplay){
    const id=++ticket
    stop();release()
    loading=true;chosen=index;pos=at
    statusUI({stage:0,n:0})
    setup=(async()=>{
      const entry=bank[index]
      const next=index===origin?current:await construct(entry.p)
      if(!panel.open||id!==ticket){
        if(next!==current)destroy(next.group)
        return
      }
      if(index!==origin)temporary=next
      ship=next;log=entry.log
      steps=log?.steps?.length?log.steps:planSteps(next.plan)
      sequence=timeline(next.construction,steps.length,!!log?.steps?.length)
      renderer.bind(next)
      loading=false;info.reset()
      if(intro){
        intro=false
        // The dedicated demo opens paused on a real disagreement, ready to
        // inspect. Normal shipyard and live inference timing are unaffected.
        const i=steps.findIndex(s=>s.key==='s1'&&s.alphabet?.includes('横')&&s.weights)
        if(i>=0){go(sequence.position(1,i+1));return}
      }
      if(autoplay)resume()
      else paint()
    })().catch(e=>{if(id===ticket)error(e)})
    return setup
  }
  function open(entries,index,initial,at=0,archivedPrompt,inspect=false){
    if(archivedPrompt)brief=archivedPrompt
    if(inspect){intro=false;volume=true;compare=true;calculation=focus=null}
    bank=entries;origin=index;current=initial
    show();ships()
    return load(index,at,!inspect&&!reduced())
  }
  // In live mode only observed callbacks may update the view. In particular
  // no invented progress or guessed model output while WebGPU is busy.
  function begin(opts){
    const {tasks,scope,fresh}=opts
    const mode=scope==='mlp'?'plan':scope==='glm'||scope==='atlas'?scope:scope==='light'?fresh?'light':'plan':fresh?'qwen':'reader'
    task={...opts,mode,index:0,report:'读取设计要求',steps:tasks.map(()=>[]),seen:0}
    if(auto.checked&&!opts.inline)reopen()
  }
  function reopen(){
    if(!task||panel.open)return
    uiKey=undefined;pos=0
    show();ships();info.reset();paint()
  }
  function status(index,report){
    if(!task)return
    if(index!==task.index)info.reset()
    Object.assign(task,{index,report})
    redraw()
  }
  function picked(i,event){
    if(!task)return
    if(i!==task.index)info.reset()
    task.index=i;task.steps[i].push(event)
    // A requestAnimationFrame can land after the next ship's prefill has
    // already replaced the last field. Enqueue geometry now. No awaiting the
    // renderer in the sampler. Synchronous light/WebGL paths stay coalesced.
    if(nova&&volume&&task.mode==='qwen'&&panel.open){
      cancelAnimationFrame(refreshFrame);refreshFrame=0
      paint()
    }else redraw()
  }
  function cached(){
    if(!task)return
    task.cache=true
    status(0,'使用已保存的设计结果')
  }
  function fallback(){
    if(!task)return
    Object.assign(task,{failed:true,steps:task.tasks.map(()=>[]),mode:task.fresh?'light':'plan',seen:0})
    info.reset();status(0,'已切换至本机轻量模型')
  }
  function build(index,phase,p){
    if(!task)return
    task.buildStage=phase;task.p=p
    status(index,phases[phase][1])
  }
  function finish(entries,initial,ms){
    if(!task)return
    const done=task
    task=null
    if(!panel.open)return
    const watched=done.seen>0&&done.seen>=.7*done.steps[0].length
    elapsed=ms;brief=done.prompt;reference=done.reference
    open(entries,0,initial,watched?1+resolveAt+.001:0)
  }
  function cancel(){task=null;if(panel.open)close()}
  $('flowClose').onclick=close
  $('flowExtra').onclick=()=>{
    const expanded=panel.classList.toggle('expanded')
    $('flowExtra').setAttribute('aria-expanded',String(expanded))
    $('flowExtra').textContent=expanded?'收起详情':'展开详情'
    $('flowSide').scrollTop=0
  }
  $('flowUse').onclick=()=>{
    const next=!task&&chosen!==origin?chosen:-1
    close()
    if(next>=0)select(next)
  }
  panel.addEventListener('cancel',ev=>{ev.preventDefault();close()})
  // Replacing candidate buttons can temporarily move focus to document.body.
  // Modal navigation should still work after a pin, tab change or step.
  document.addEventListener('keydown',e=>{
    if(!panel.open||e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey||e.target.tagName==='SELECT'||task)return
    if(e.key===' '&&e.target.closest('#flowDraft,button[data-token],#decisionPhases'))return
    if(['ArrowUp','ArrowDown'].includes(e.key)&&!$('decisionPhases').hidden){
      const list=[...$('decisionPhases').querySelectorAll('button:not([hidden])')]
      const index=list.findIndex(b=>b.getAttribute('aria-pressed')==='true')
      e.preventDefault()
      list[clamp(index+(e.key==='ArrowUp'?-1:1),0,list.length-1)]?.click()
      return
    }
    if(e.key===' '){e.preventDefault();if(!e.repeat)play.click()}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();step(e.key==='ArrowLeft'?-1:1,e.shiftKey)
    }
    if(e.key==='Home'||e.key==='End'){e.preventDefault();go(e.key==='Home'?0:8)}
  })
  play.onclick=()=>playing?go(pos):resume()
  $('flowPrev').onclick=()=>step(-1)
  $('flowNext').onclick=()=>step(1)
  $('flowMinus').onclick=()=>step(-1,true)
  $('flowPlus').onclick=()=>step(1,true)
  $('flowLoft').onclick=()=>{
    if(pos<2)go(sequence.position(1,lastFrame.resolved?steps.length:steps.length+1))
    else go(pos<2.5?sequence.position(2,40):2.4375)
  }
  $('flowEnd').onclick=()=>go(8)
  seek.oninput=()=>go(seek.valueAsNumber)
  for(const button of $('flowLabels').children){
    button.onclick=()=>{
      const chapter=+button.dataset.phase
      go(chapter===7?8:chapter===0?0:chapter===1?1:chapter===2?2.4375:chapter+.5)
    }
  }
  document.addEventListener('visibilitychange',()=>{startTime=0})
  const qa={
    seek:go,step,
    // Frame-accurate capture of the real player, decoupled from screenshot I/O.
    frame(time){
      stop()
      pos=clamp(time,0,8)
      playing=pos<8
      paint()
    },
    face:n=>go(sequence.seekFace(n)),
    async idle(){
      await setup
      if(refreshFrame)await new Promise(r=>requestAnimationFrame(r))
      while(painting)await painting
      await renderer.idle()
    },
    snapshot(){
      if(!lastFrame)return null
      const {n,part,step,stage,events,mode,count,buildStage,layer}=lastFrame
      return {active:!!task,mode,stage,step,part,n,count,buildStage,layer,resolved:lastFrame.resolved,events:events.length,
        last:events.at(-1),index:lastFrame.index??chosen,playing,pos,log,chosen,phase:lastFrame.phase,draft:lastFrame.draft??null,
        spans:ship?.construction.spans.length,cuts:ship?.construction.cuts,total:ship?.construction.total}
    }
  }
  return {open,begin,status,picked,cached,fallback,build,finish,reopen,cancel,qa,get active(){return !!task}}
}
