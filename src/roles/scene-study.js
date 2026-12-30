import {draftBuilder} from './draft-builder.js'
import {createSurfaceStudy} from './surface-view.js'
import {formGrips} from './form-grips.js'
import {draftPlan} from './draft-plan.js'
import {planSeed} from './loft-plan.js'
import {decision,percent} from './decision.js'
import {connections,layerNames} from './decoder-view.js'
import {timeline,clamp} from './trace-timeline.js'
import {describeKey,describeValue,planSteps,numeric} from './trace-data.js'
import {scenePin} from './scene-pin.js'
import {progressNet,loadNet} from './progress-net.js'
import {activationPlot} from './activation-plot.js'
import {designField} from './spatial-field.js'
import {stepEvidence,isolatePath} from './guide-math.js'
import {drawGuide,clearGuide} from './guide-view.js'
import {sightPane} from './sight-pane.js'
import {fixedFraming,modelLayout} from './field-layout.js'
import {liveLoft,liveMesh} from './live-field.js'
import {liveGPU,prepareSlip,yardReview} from './live-gpu.js'
import {yardDuration} from './yard-sequence.js'
import {draftFrame,loftFrame,decoderFrame,buildFrame} from './scene-model.js'

const $=id=>document.getElementById(id)
const stageNames=['design','network','loft','build','ship']
const terms={qwen:'Qwen',structure:'结构',base:'融合',weight:'调整',draw:'抽样'}
const hints={
  qwen:'只按 Qwen 原始得分归一化',structure:'只按结构模型原始得分归一化',
  base:'按温度归一化的权重，尚未计入同批其他船的选择',weight:'计入同批其他船后用于抽样的权重',
  draw:'实际抽样使用的权重与选中项。点击其他项可在当前船上试装。'
}
function button(parent,label,pressed,click){
  const b=document.createElement('button')
  b.textContent=label
  b.setAttribute('aria-pressed',String(pressed))
  b.onclick=click;parent.append(b)
  return b
}
function choicesOf(event,phase,token){
  const d=decision(event)
  const phases=[]
  if(d&&!d.fixed){
    for(const key of ['qwen','structure','base'])if(d.rows[0][key]!=null)phases.push(key)
    if(d.changed)phases.push('weight')
    phases.push('draw')
  }
  if(!phases.includes(phase))phase='draw'
  const metric=phase==='draw'?'weight':phase
  const list=d?.rows.slice().sort((a,b)=>b[metric]-a[metric])||[]
  const row=list.find(r=>r.token===token)||(phase==='draw'?d?.winner:list[0])
  const trial=!!row&&(phase!=='draw'||!row.selected)
  return {d,phases,phase,list,row,trial,metric}
}
function firstField(steps){
  const layers=steps.findIndex(e=>e.key==='s1'&&e.alphabet?.includes('三'))
  const visible=steps.findIndex(e=>e.key==='cloth'||e.key==='帆色'||e.key==='帆布')
  return 1+(layers>=0?layers:visible>=0?visible:Math.max(0,steps.length-1))
}

export function sceneStudy({nova,view,fail,edit,yardMode}){
  const form=document.documentElement.hasAttribute('data-form')
  const livePage=document.documentElement.hasAttribute('data-live')||new URLSearchParams(location.search).has('live')
  const effect=new URLSearchParams(location.search).get('effect')
  const reduce=view.reduceMotion
  const grips=form?formGrips(view,p=>edit(p,position()),fail):null
  const panel=$('studyPanel'),toggle=$('sceneStudy'),seek=$('studySeek')
  const field=$('studyField'),metrics=$('studyMetrics'),note=$('studyNote'),rows=$('studyRows')
  const route=progressNet($('studyStages'),(key,n)=>stage(key,n))
  const replay=$('studyReplay'),density=$('studyEdges')
  const pathToggle=$('guideToggle')
  let all=false
  const sight=document.documentElement.hasAttribute('data-sight')?sightPane({
    stage,follow,back,illuminate,focus:()=>setFocus(!focused)
  }):null
  const pathMode=new URLSearchParams(location.search).get('path')
  let focused=pathMode==null?!!sight:pathMode==='1'
  const firstMeasure=steps=>Math.max(1,1+steps.findIndex(e=>['size','尺寸','大小'].includes(e.key)))
  const trail=[]
  // Inspect a previously sampled feature on this same partial hull. It
  // changes one material binding, never the choice, topology or network.
  function illuminate(field,node){
    const s=session
    if(!s||s.live||reviewing||s.stage!=='design'||!focused||!field?.summary.path||view.study?.field!==field)return
    const item=field.inputs.find(e=>e.index===node?.input)
    const key=item?.channel?.key
    if(key===s.via?.key)return
    const edge=field.incoming.find(e=>e.from===item?.index)
    s.via=key&&edge?{key,index:item.index,color:edge.product<0?'#20e8ff':'#ffb342'}:null
    return request(true)
  }
  function back(){
    if(!session||session.live||!trail.length)return
    stopReview()
    Object.assign(session,trail.pop())
    return request()
  }
  function follow(field,node){
    const s=session
    if(!s||s.live||s.stage!=='design'||view.study?.field!==field)return
    const dest=field.terms.find(t=>t.index===node.output)
    if(dest){
      const d=decision(s.steps[s.n-1])
      if(!d||d.fixed)return
      const i=d.rows.findIndex(r=>r.token===dest.parent)
      if(!field.summary.path&&dest.selected)return setFocus(true)
      if(i>=0)return trial(field.summary.path?d.rows[(i+1)%d.rows.length].token:dest.parent)
    }
    const input=field.inputs.find(e=>e.index===node.input)?.channel
    if(!input)return
    const previous=s.steps.slice(0,s.n-1).findLastIndex(e=>e.key===input.key&&e.value===input.token)
    if(previous<0)return
    const {stage,n,token,phase}=s
    trail.push({stage,n,token,phase})
    s.track=undefined
    return move(previous+1)
  }
  function setFocus(enable){
    if(!session||session.live)return
    stopReview()
    focused=enable
    if(enable&&sight)session.track=undefined
    if(enable&&document.body.classList.contains('studyDetails'))$('studyData').click()
    return request()
  }
  pathToggle.onclick=()=>setFocus(!focused)
  $('pathNote').onclick=e=>{if(e.target.closest('button'))setFocus(!focused)}
  function track(id){
    if(!session||session.live||session.stage!=='design')return
    if(focused&&view.study?.field?.summary.pathId===id){
      focused=false
      session.track=id
      return request()
    }
    session.track=session.track===id?undefined:id
    return request()
  }
  function controlsForEdges(summary){
    density.hidden=!summary?.nonzero||!!summary.path
    if(density.hidden)return
    density.disabled=!!session?.live
    if(summary.track!=null){
      const id=summary.track
      density.setAttribute('aria-pressed','true')
      density.textContent='H'+(id+1)+' · '+summary.links+' 条 ×'
      density.title='显示该节点的所有非零输入与输出。点击停止跟踪。'
      const value=view.study.field.hidden[id]
      label('激活值 '+(value>0?'+':'')+value.toFixed(6),'输入 '+summary.incoming+' 条，输出 '+summary.outgoing+' 条')
      return
    }
    density.setAttribute('aria-pressed',String(summary.all))
    density.textContent=(summary.all?'全部 ':'主要 ')+summary.links+' / '+summary.nonzero
    density.title=summary.all?'显示全部非零贡献，点击只看主要贡献':'每个结构输出取前三项，各回溯两条最强输入。CVAE 每个节点取前两项。点击看全部非零贡献'
  }
  density.onclick=()=>{
    if(!session||session.live)return
    stopReview()
    if(session.stage==='design'&&session.track!=null)return track(session.track)
    all=!all
    session.net=connections(session.ship.construction.vectors,all?Infinity:2)
    request()
  }
  const loading=loadNet($('loadNet'))
  const pin=scenePin(n=>{if(session?.stage==='network')move(n)},view.pick,fail,track,sight)
  const builder=draftBuilder(nova)
  let session,queued,painting=false,revision=0,idle=Promise.resolve(),briefRetained=false
  let liveFrames=0,liveEvents=0,checkpoints=[]
  const label=(message,tip=message)=>{note.textContent=message;note.title=tip}
  function display(on,live=false,keepBrief=false){
    briefRetained=!on&&keepBrief
    document.body.classList.toggle('studying',on)
    document.body.classList.toggle('studyLive',live)
    sight?.display(on||keepBrief)
    panel.hidden=!on
    toggle.setAttribute('aria-pressed',String(on))
    const simple=livePage&&sight
    toggle.querySelector('span').textContent=on?'退出推演':simple?'简洁模式':'场景推演'
    toggle.title=on?'退出推演，返回成品':simple?'返回简洁模式':'在当前场景查看设计选择和建造过程'
    toggle.setAttribute('aria-label',toggle.querySelector('span').textContent)
    $('dream').inert=on&&!simple
    $('export').title=on?'仅导出原成品，不含临时试装和标记':'导出 GLB'
    if(!on){
      trail.length=0
      clearGuide()
      controlsForEdges()
      loading.clear()
      pin.clear();route.clear()
      $('signalPlot').hidden=true
      $('signalPlot').replaceChildren()
    }
  }
  // Leave the last submitted drawing visible across a shape change.
  // Neither the old finished hull nor a blank editor should flash up.
  function hold(){
    stopReview()
    panel.inert=true
    view.hold(true)
  }
  function close(keepBrief=false){
    if(!session){
      // A quick edit kept the compact layout after releasing the 3D study.
      // The pencil still needs to release that layout to reveal its panel.
      if(briefRetained&&!keepBrief){
        sight?.display(false)
        briefRetained=false
      }
      return
    }
    stopReview()
    grips?.clear()
    document.body.classList.remove('assembling')
    session.surface?.dispose()
    session.yard?.dispose()
    session=queued=null;revision++
    // Keep the composer in place while the active scene returns to the dock.
    display(false,false,keepBrief)
    builder.stop()
    const closing=view.showStudy(null).catch(fail)
    yardMode(false)
    if(panel.inert){view.hold(false);panel.inert=false}
    return closing
  }
  function count(s){
    if(s.stage==='yard')return yardDuration
    if(s.surface&&s.stage==='build')return s.surface.last
    return {design:s.steps.length,network:s.count,loft:65,build:s.ship?.construction.total,ship:1}[s.stage]||1
  }
  function position(){
    if(!session||session.live)return
    const {stage,n,steps}=session
    const key=steps[n-1]?.key
    const mark=session.sculpt&&stage==='build'?session.surface.bookmark(n):null
    return {stage,n,key,track:session.track,sculpt:session.sculpt,
      occurrence:steps.slice(0,n).filter(s=>s.key===key).length,progress:n/count(session),mark}
  }
  function open(ship,log,resume,play=false){
    close()
    const hasLog=!!log?.steps?.length
    const steps=hasLog?log.steps:planSteps(ship.plan)
    const net=connections(ship.construction.vectors,all?Infinity:2)
    const seq=timeline(ship.construction,steps.length,hasLog)
    const d=ship.construction.cuts,stops=[d.deck,d.detail,d.rig,d.final]
    session={ship,log,net,seq,steps,stops,mode:hasLog?log.mode:'plan',role:ship.plan.role,seed:ship.plan.seed,
      track:resume?.track,count:net.layers.flat().length,stage:resume?.stage||'design',n:firstField(steps),phase:'draw',positions:{}}
    if(ship.construction.surface){
      session.surface=createSurfaceStudy(nova,ship)
      session.sculpt=!!resume?.sculpt
      if(!resume){
        session.stage=play==='design'?'design':'build'
        session.n=play==='design'?firstMeasure(steps):play?1:session.surface.preview
        session.previewOnly=!play
      }
    }
    if(resume){
      if(resume.stage==='design'){
        const match=steps.flatMap((e,i)=>e.key===resume.key?[i+1]:[])
        session.n=match[resume.occurrence-1]||match[0]||session.n
      }else{
        const exact=resume.mark&&session.surface?.locate(resume.mark)
        session.n=exact||clamp(Math.round(count(session)*resume.progress),1,count(session))
      }
    }
    display(true)
    if(!session.surface)builder.warmup()
    if(play&&session.surface)return startReview()
    return request()
  }
  // Optional, user-initiated review. Each item is an actual choice, a
  // decoder neuron, a group of existing sections, or a recorded mesh cut.
  // These dwell times have no bearing on inference or ocean animation.
  let reviewing,timer
  function stopReview(){
    if(!reviewing)return
    clearTimeout(timer)
    if(reviewing.frame)cancelAnimationFrame(reviewing.frame)
    reviewing=null
    replay.setAttribute('aria-pressed','false')
    replay.setAttribute('aria-label','回看全程')
    replay.querySelector('span').textContent='回看全程'
    if(!sight)replay.title='按步骤回看设计记录和网格，回看速度与实际耗时无关'
  }
  // Re-evaluate the program on demand. The slider represents review
  // time, while arrow keys still advance individual modelling operations.
  function playDesign(s){
    const run=reviewing={}
    replay.setAttribute('aria-pressed','true')
    replay.setAttribute('aria-label','暂停草图')
    let n=s.n>=s.steps.length?firstMeasure(s.steps):s.n
    async function next(){
      if(reviewing!==run||session!==s)return
      if(n>s.steps.length){
        s.positions.design=s.n
        return playSurface(s)
      }
      await setNumber(n++)
      if(reviewing===run&&session===s)timer=setTimeout(next,350)
    }
    return next()
  }
  function playSurface(s){
    s.sculpt=false
    grips.clear()
    const program=s.surface
    const n=s.stage==='build'&&s.n<program.last&&!s.previewOnly?s.n:1
    s.previewOnly=false
    s.stage='build'
    const run=reviewing={}
    replay.setAttribute('aria-pressed','true')
    replay.setAttribute('aria-label','暂停重建')
    let start
    async function next(now){
      if(reviewing!==run||session!==s)return
      start??=now-program.time(n)
      const end=program.seek(now-start)
      if(end!==s.n)await setNumber(end)
      if(reviewing!==run||session!==s)return
      if(end===program.last)stopReview()
      else run.frame=requestAnimationFrame(next)
    }
    return setNumber(n).then(()=>{
      if(reviewing===run)run.frame=requestAnimationFrame(next)
    })
  }
  // This clock exists only for an explicit time-lapse of the selected ship.
  // A live inference session neither enters nor waits for this routine.
  function playYard(s){
    const run=reviewing={}
    replay.setAttribute('aria-pressed','true')
    replay.setAttribute('aria-label','暂停造船回看')
    let start
    async function next(now){
      if(reviewing!==run||session!==s)return
      start??=now-s.n
      const n=Math.min(yardDuration,Math.round(now-start))
      // Avoid rebuilding the draw list 200+ times/s on high-refresh
      // displays. Playback always follows the original wall clock.
      if(n-s.n<15&&n<yardDuration){
        run.frame=requestAnimationFrame(next)
        return
      }
      if(n!==s.n)await setNumber(n)
      if(reviewing!==run||session!==s)return
      if(n===yardDuration)return stage('ship')
      run.frame=requestAnimationFrame(next)
    }
    const first=s.n>=yardDuration?1:s.n
    return setNumber(first).then(async()=>{
      // The first frame allocates its own model view and shadow map.
      // Start the optional clock after that upload reaches the GPU so a
      // cold device cannot skip the first keel sections. Live edits do
      // not pass through here.
      if(reviewing===run&&first<=1)await nova.wait()
      if(reviewing===run)run.frame=requestAnimationFrame(next)
    })
  }
  function startReview(){
    const s=session
    if(!s||s.live)return
    if(reviewing)return stopReview()
    if(s.stage==='yard')return playYard(s)
    if(s.surface&&s.stage==='design')return playDesign(s)
    if(s.surface)return playSurface(s)
    const list=s.steps.map((_,i)=>['design',i+1,530])
    let offset=1
    for(const layer of s.net.layers){
      const magnitudes=layer.map(Math.abs)
      list.push(['network',offset+magnitudes.indexOf(Math.max(...magnitudes)),620])
      offset+=layer.length
    }
    for(let i=13;i<=65;i+=13)list.push(['loft',i,300])
    let previous=0
    for(const end of s.stops){
      if(end<=previous)continue
      for(let i=1;i<=3;i++)list.push(['build',previous+Math.ceil((end-previous)*i/3),240])
      previous=end
    }
    list.push(['ship',1])
    reviewing=list
    replay.setAttribute('aria-pressed','true')
    replay.setAttribute('aria-label','停在此步')
    replay.querySelector('span').textContent='停在此步'
    if(!sight)replay.title='正在按步骤回看，点击停在此步'
    async function advance(){
      if(reviewing!==list||session!==s)return
      const [key,n,wait]=list.shift()
      s.stage=key
      await setNumber(n)
      if(reviewing!==list)return
      if(list.length)timer=setTimeout(advance,wait)
      else stopReview()
    }
    advance()
  }
  replay.onclick=startReview
  if(form)$('formShape').onclick=()=>{
    if(!session?.surface||session.live)return
    stopReview()
    const s=session
    s.sculpt=!s.sculpt
    if(s.stage==='yard'){s.yard?.dispose();s.yard=null}
    if(s.sculpt){
      if(s.stage==='build'){
        const {plank}=s.ship.construction.surface.program.landmarks
        if(s.n<plank)s.n=plank
      }else {s.stage='ship';s.n=1}
    }
    return request()
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopReview()})
  function stage(key,n){
    const s=session
    if(!s||s.live||!(stageNames.includes(key)||key==='yard'&&s.surface&&livePage))return
    stopReview()
    if(s.stage==='yard'&&key!=='yard'){s.yard?.dispose();s.yard=null}
    s.sculpt=false
    s.positions[s.stage]=s.n
    s.stage=key
    if(key==='yard'){
      s.n=n??(reduce()?Math.round(yardDuration*.28):1)
      return n!=null||reduce()?move(s.n):playYard(s)
    }
    const def={design:form?firstMeasure(s.steps):firstField(s.steps),network:s.count-54,loft:44,build:s.surface?.preview??s.stops[2],ship:1}
    return move(n??s.positions[key]??def[key])
  }
  function move(n){
    stopReview()
    if(session?.stage==='yard'&&n>=yardDuration)return stage('ship')
    if(session){session.previewOnly=false;session.sculpt=false}
    return setNumber(n)
  }
  function setNumber(n){
    if(!session||session.live||!Number.isFinite(n))return
    session.n=clamp(Math.round(n),1,count(session))
    session.token=null;session.phase='draw'
    return request()
  }
  function step(delta,fine=false){
    const s=session
    if(!s||s.live)return
    if(s.stage==='yard')return move(s.n+delta*(fine?33:520))
    const n=s.n+delta
    if(n<1||n>count(s)){
      const next=stageNames[stageNames.indexOf(s.stage)+delta]
      if(next)stage(next,delta===1?1:Number.MAX_SAFE_INTEGER)
    }else if(s.stage==='build'&&!fine&&s.surface){
      move(s.surface.step(s.n,delta))
    }else if(s.stage==='build'&&!fine){
      const span=s.ship.construction.spans.find(p=>p.at+p.count>=s.n)
      move(delta<0?Math.max(1,span.at):Math.min(count(s),span.at+span.count+1))
    }else move(n)
  }
  function metric(phase){
    if(!session||session.live)return
    stopReview()
    session.phase=phase;session.token=null;return request()
  }
  function trial(token){
    if(!session||session.live)return
    stopReview()
    session.token=token;return request()
  }
  function info(...values){
    if(sight)return
    for(const value of values){
      const span=document.createElement('span')
      span.textContent=value;rows.append(span)
    }
  }
  function controlsFor(s){
    const max=count(s),n=s.n
    if(!form)route.paint(s)
    const plot=$('signalPlot')
    plot.hidden=true
    if(s.stage!=='design')plot.replaceChildren()
    const prev=$('studyPrev'),next=$('studyNext')
    prev.disabled=!!s.live||s.stage==='design'&&n<=1
    next.disabled=!!s.live||s.stage==='ship'
    seek.disabled=!!s.live||max<2
    seek.max=max;seek.value=n
    if(s.stage==='yard'){rows.replaceChildren();return}
    if(s.stage==='build'&&s.surface){
      seek.max=Math.ceil(s.surface.weight)
      seek.value=Math.ceil(s.surface.time(n))
      rows.replaceChildren()
      return
    }
    if(s.live&&s.n)$('studyCount').dataset.ship='第 '+(s.index+1)+' 艘'
    else delete $('studyCount').dataset.ship
    $('studyCount').textContent=s.live?(s.n?'第 '+s.n+' 项':'第 '+(s.index+1)+' 艘'):
      s.stage==='ship'?'完成':s.stage==='build'?numeric(n)+' 面':n+' / '+max
    rows.replaceChildren();metrics.replaceChildren()
    panel.classList.remove('trial')
    if(s.stage==='design')return
    const {ship,stage}=s
    if(stage==='network'){
      field.textContent='CVAE 解码'
      let start=0
      for(const [i,layer] of s.net.layers.entries()){
        const lo=start+1
        const selected=n>start&&n<=start+layer.length
        const strongest=layer.map(Math.abs).indexOf(Math.max(...layer.map(Math.abs)))
        button(metrics,layerNames[i],selected,()=>move(lo+strongest))
        start+=layer.length
      }
      label('金色为正 · 青色为负','亮度随绝对值单调增加。连线按上一层数值乘权重计算，不含偏置。')
    }else if(stage==='loft'){
      field.textContent='船体剖面'
      label('从船尾到船首 · 读取成品网格','依次展示实际网格的 65 条剖面。顺序仅用于查看，不代表 65 次推理。')
    }else if(stage==='build'){
      field.textContent='网格写入'
      const selected=s.stops.findIndex(v=>n<=v)
      for(const [i,text] of ['船壳','甲板','装备','桅帆'].entries()){
        const end=s.stops[i],start=i?s.stops[i-1]:0
        if(end>start)button(metrics,text,i===selected,()=>move(Math.ceil(start+(end-start)*.74)))
      }
      label(numeric(n)+' / '+numeric(count(s))+' 面','按真实写入顺序读取。左右键切换写入段，Shift 加方向键逐面移动。')
    }else{
      field.textContent='成品模型'
      label('导出只包含成品模型')
      info('船长 '+ship.plan.length+' m','船宽 '+ship.plan.beam+' m',ship.plan.rig.masts.length+' 根桅杆',numeric(ship.stats.triangles)+' 面')
    }
  }
  function designState(s){
    const event=s.steps[s.n-1]
    if(!event)return
    const choice=choicesOf(event,s.phase,s.token)
    const {d,phase,row,trial:testing,metric:key}=choice
    const value=row?.label||describeValue(event.key,event.value)
    const prob=row&&!d.fixed?' · '+percent(row[key]):''
    const status=testing?(s.token!=null?'临时试装':terms[phase]+' 首选'):s.mode==='atlas'?'母版参数':d?.fixed?'约束确定':s.mode==='plan'?'图纸参数':'模型已选'
    const flag=s.live?'实时':s.mode==='plan'&&!s.log?.network?'手动':'回看'
    const subtitle=flag+'草模 · '+describeKey(event.key)+' · '+status
    return {event,choice,status,value,tag:{title:value+prob,subtitle,trial:testing}}
  }
  function designUI(s,state){
    if(form)return
    if(!state){
      field.textContent=s.cache?'已复用设计':'等待设计参数'
      label(s.report||'读取设计要求')
      info(s.mode==='atlas'?'正在读取母版参数':s.cache?'本次沿用上次的设计记录，不重复推理':'模型尚未返回可以绘制的尺寸')
      return
    }
    const {event,choice,status,value}=state
    if(!sight)activationPlot($('signalPlot'),s,state)
    const {d,phases,phase,list,row,trial:testing,metric:key}=choice
    field.textContent=describeKey(event.key)
    panel.classList.toggle('trial',testing)
    if(!s.live&&!sight)for(const p of phases){
      const b=button(metrics,p==='base'&&d.rows[0].qwen==null?'温度':terms[p],p===phase,()=>metric(p))
      b.title=hints[p];b.dataset.metric=p
    }
    const archived=s.mode==='atlas'?'本地船型库':s.mode==='plan'?'图纸':s.mode==='reader'?'识图':s.mode==='light'?'结构模型':s.mode==='glm'?'GLM-4.6V-Flash':'Qwen'
    const more=s.log?.locked?' · 含锁定项':s.log?.reference!=null?' · 含参考图':''
    const draw=d?.draw!=null&&phase==='draw'?'抽样值 '+d.draw.toFixed(4):''
    // A decoder status can refer to a different mast by the time its
    // worker frame arrives. Every caption here belongs to this event.
    const origin=s.mode==='qwen'?'Qwen + 结构模型':archived
    const liveNote=d?.fixed?'约束确定':origin+(draw?' · '+draw:'')
    const detailed=document.body.classList.contains('studyDetails')
    const hint=detailed?draw:!$('signalPlot').hidden?focused?'箭头指向接收分数的一端':'点圆点跟踪不同节点':d?.fixed?'约束确定':'无结构读数'
    label(s.live?liveNote:phase==='qwen'?'Qwen 仅有得分':phase!=='draw'?'相对权重 · 试装':testing?'试装不影响成品':hint||archived+more,
      '方块对应输入，圆点对应固定隐藏节点，菱形对应原始输出。连线亮度取决于源数值乘权重的绝对值。试装不改变数据。'+more)
    if(!list.length||d.fixed)info(archived+' · '+status,value)
    else for(const option of sight?d.rows:list){
      const b=button(rows,'',option===row,()=>trial(option.token))
      b.dataset.option=option.token;b.disabled=!!s.live
      b.style.setProperty('--fill',option[key]*100+'%')
      b.classList.toggle('chosen',phase==='draw'&&option.selected)
      if(sight){sight.illustrate(b,event.key,option);continue}
      const text=document.createElement('span'),p=document.createElement('small')
      text.textContent=option.label;p.textContent=percent(option[key])
      b.append(text,p)
      b.title=option.label+' · '+percent(option[key],3)+(phase==='draw'&&option.selected?' · 已选':' · 点击试装')
    }
    const active=rows.querySelector('[aria-pressed=true]')
    if(active)rows.scrollLeft=Math.max(0,active.offsetLeft-rows.offsetLeft+active.offsetWidth*.5-rows.clientWidth*.5)
  }
  // There is at most one worker job in flight. During inference, present
  // its completed prefix even if a longer one was requested meanwhile:
  // otherwise a busy worker can starve the preview for the entire rig.
  // Never present a stale seek, previous ship, fallback or completed batch.
  function mayPaint(s,ticket){
    if(!session)return false
    if(!s.live)return ticket===revision
    return session.live&&!session.building&&session.parts===s.parts&&s.index===session.index&&
      session.cache===s.cache&&(s.n>0||ticket===revision)
  }
  async function render(s,ticket){
    let frame,tag,showInfo
    const {stage,n,ship}=s
    if(stage==='design'){
      const design=designState(s)
      const events=s.steps.slice(0,n)
      if(design?.choice.row){
        events[events.length-1]={key:design.event.key,value:design.choice.row.token}
        tag=design.tag
      }else tag=design?.tag
      const input=events.length&&draftPlan({events,mode:s.mode,role:s.role,seed:s.seed,plan:s.mode==='plan'?ship?.plan:undefined})
      if(input){
        input.scene=true
        if(form)input.contours=true
        if(s.via)input.via=s.via
        input.accent=tag?.trial?'#43eddd':'#ffb53c'
        const model=await builder.build(input)
        if(!model)return
        if(!mayPaint(s,ticket)){model.free?.();return}
        frame=draftFrame(model,input)
        if(s.via)frame.via=s.via
        if(['qwen','glm','atlas','light'].includes(s.mode))Object.assign(frame,fixedFraming(input.plan.length))
        frame.field=designField(frame,input,events,design,s.log,n,!!s.live,all,s.track)
        if(frame.field){
          frame.evidence=stepEvidence(frame.field,design.choice)
          if(focused&&(!s.live||sight)){
            frame.field=isolatePath(frame.field,frame.evidence)
            if(sight&&frame.field.summary.path)frame.field.summary.pictorial=true
          }
        }
        if(model.contours){
          const graph=frame.field
          if(!graph)tag=undefined
          const buffer=new Float32Array(model.contours.length+(graph?.buffer.length||0))
          buffer.set(model.contours)
          if(graph)buffer.set(graph.buffer,model.contours.length)
          const summary={stage:'design',key:input.key,links:0,nodes:0,...graph?.summary,
            contourCount:model.contours.length/12,layers:model.layers,bytes:buffer.byteLength}
          frame.field={...graph,buffer,summary,length:input.plan.length}
        }
      }else{
        frame={prefix:new Map(),water:{...view.water,skinCount:0},floor:{y:0,radius:0}}
      }
      showInfo=()=>{
        designUI(s,design)
        if(!input&&design)label('尚无船体尺寸')
        if(input?.guides?.length)label(input.key==='span'?'虚线表示帆幅':'虚线横桁 · 层数待定')
        if(input?.stationsOnly&&input.plan.rig.masts.length)label('虚线桅位 · 高度待定')
      }
    }else if(stage==='network'){
      frame=decoderFrame(ship,s.net,n)
      showInfo=()=>{
        const band=frame.region
        info(frame.title,'数值 '+frame.caption,...frame.inputs.map(({from,value})=>'节点 '+(from+1)+' 贡献 '+value.toFixed(4)))
        if(band?.clamped)label('船宽输出已被几何约束覆盖')
        else if(band?.peak>=0)label('样条权重峰值 · 剖面 '+(band.peak+1),'亮起的肋线为该控制点的样条影响范围，后续还会修形和限制尺寸。')
      }
      tag={title:frame.caption,subtitle:frame.title+' · CVAE'}
    }else if(stage==='loft'){
      frame=loftFrame(ship,n)
      showInfo=()=>info(...frame.details)
      tag={title:frame.caption,subtitle:frame.title+' · 型线'}
    }else if(stage==='yard'){
      await yardMode(true)
      if(!mayPaint(s,ticket))return
      session.yard??=yardReview(nova,ship)
      frame=session.yard.frame(1000*n/yardDuration)
    }else if(stage==='build'&&s.surface){
      frame=s.surface.frame(n)
    }else if(stage==='build'){
      frame=buildFrame(ship,n,view.water)
      tag={title:frame.caption,subtitle:frame.title}
      showInfo=()=>info(frame.title,'本段 '+numeric(n-frame.span.at)+' / '+numeric(frame.span.count)+' 面','Shift + ← / → 逐面查看')
    }else frame={group:ship.group}
    if(!mayPaint(s,ticket)){frame?.free?.();return}
    // Publish the labels, candidates and draw list together. If a newer
    // camera frame supersedes the upload it will invoke this same callback.
    frame.stage=stage;frame.number=n;frame.tag=tag
    if(grips&&!s.sculpt)grips.clear()
    frame.presented=(point,project)=>{
      frame.presented=undefined
      if(!mayPaint(s,ticket))return
      controlsFor(s)
      showInfo?.()
      controlsForEdges(frame.field?.summary)
      if(sight)sight.paint(s,frame.field,trail.length>0)
      else drawGuide(frame,s)
      if(tag)pin.attach(frame,tag)
      else pin.clear()
      if(s.sculpt)grips.attach(frame,ship,s.surface.scope(stage==='ship'?s.surface.last:n))
      frame.presented?.(point,project)
      frame.submittedAt=performance.now()
      if(s.live&&frame.box){
        liveFrames++
        session.previewIndex=s.index
        session.previewNumber=s.n
      }
    }
    await view.showStudy(frame)
    if(stage!=='yard'&&mayPaint(s,ticket))await yardMode(false,stage==='ship')
  }
  function request(inspection=false){
    const s=session
    if(!s)return
    if(!inspection)s.via=null
    const ticket=++revision
    queued={s:{...s,steps:s.steps.slice()},ticket}
    panel.setAttribute('aria-busy','true')
    if(!painting){
      painting=true
      idle=(async()=>{
        try{
          while(queued){
            const job=queued;queued=null
            try{await render(job.s,job.ticket)}
            catch(e){if(job.ticket===revision){close();fail(e)}}
          }
        }finally{painting=false;panel.removeAttribute('aria-busy')}
      })()
    }
    return idle
  }
  function begin({scope,tasks,fresh,seed,hullSeed,stream=false,constructing=false,finishes,loadingModel}){
    close()
    const mode=scope==='mlp'?'plan':scope==='glm'||scope==='atlas'?scope:scope==='light'?fresh?'light':'plan':fresh?'qwen':'reader'
    // Live construction is the requested output, independent of ambient motion.
    const cinematic=constructing&&effect!=='light'&&effect!=='scan'
    liveEvents=liveFrames=0
    checkpoints=[]
    session={live:true,stream,cinematic,mode,tasks,total:tasks.length,index:0,stage:'design',n:0,steps:[],parts:tasks.map(()=>[]),fresh,
      phase:'draw',baseSeed:seed,hullSeed,report:'读取设计要求'}
    display(true,true)
    controlsFor(session);designUI(session)
    sight?.paint(session)
    if(cinematic){
      const frame=prepareSlip(nova,seed,finishes)
      if(loadingModel)frame.yard.progress(0)
      $('go').querySelector('span').textContent=loadingModel?'加载中':tasks.length>1?'设计 1/'+tasks.length:'设计中'
      view.showStudy({...frame,...fixedFraming(frame.water.length),starting:true}).catch(fail)
      return
    }
    if(stream){
      if(view.object)view.showStudy({prefix:new Map(),water:{...view.water,skinCount:0},floor:{y:0,radius:0}}).catch(fail)
      return
    }
    builder.warmup()
    request()
  }
  function picked(i,event){
    const s=session
    if(!s?.live||!s.parts[i])return
    if(!s.parts[i].length){
      loading.clear()
      if(s.cinematic)$('go').querySelector('span').textContent=s.total>1?'生成 '+(i+1)+'/'+s.total:'生成中'
    }
    const steps=s.parts[i];steps.push(event)
    liveEvents++
    Object.assign(s,{steps,n:steps.length,index:i,role:s.tasks[i].role,seed:s.hullSeed??planSeed(s.baseSeed,s.tasks[i].variation)})
    if(!s.stream&&!s.cinematic)request()
  }
  // The active Nova viewport consumes the actual indexed buffers compiled
  // from this prefix. The final group is handed directly to show()/GLB.
  async function revise(i,event,input,ship){
    const s=session
    if(!s?.stream)throw Error('实时建模会话已关闭')
    picked(i,event)
    const frame={liveMesh:true,group:ship.group,free:ship.free,stage:'design',number:s.n,
      ...fixedFraming(ship.plan.length),starting:s.cinematic&&s.n===1&&!view.study?.yard?.vacant}
    if(s.n===1)s.arena=liveGPU(nova,s.cinematic?'construction':
      reduce()||effect==='light'?'light':effect==='scan'?'scan':'yard')
    const {handle,focus,scan,yard}=s.arena.update(ship,input)
    frame.handle=handle
    frame.yard=yard
    frame.focus=focus
    frame.scan=scan
    if(scan)scan.metrics=ship.change.scan={axis:scan.axis,span:scan.span,lo:scan.lo,ms:scan.duration,frames:0}
    if(input.done)s.arena=null
    // The inspector still reads the recorded model activations. During
    // construction the only strokes are submerged frame centre lines.
    if(ship.underwater&&!yard){
      const buffer=ship.underwater
      frame.field={buffer,length:ship.plan.length,
        summary:{stage:'design',key:input.key,links:0,nodes:0,waterLines:buffer.length/12,bytes:buffer.byteLength}}
    }
    frame.presented=()=>{
      frame.presented=undefined
      frame.submittedAt=performance.now()
      liveFrames++
      s.previewIndex=i;s.previewNumber=s.n
      sight?.paint(s,frame.field)
    }
    // An orbit/resize frame can supersede a pending upload. In this case
    // the same callback travels with the replacement frame.
    await view.showStudy(frame)
    if(!frame.submittedAt&&view.study===frame)await view.idle()
    if(!frame.submittedAt&&view.study===frame)await view.render()
    if(!frame.submittedAt)throw Error('实时建模画面未提交')
    ship.change.drawn=nova.stats.triangles
    ship.change.links=nova.stats.spatial?.links||0
    ship.change.highlighted=nova.stats.highlighted||0
    ship.change.grains=nova.stats.grains||0
    ship.change.waterLines=view.atSea?frame.field?.summary.waterLines||0:0
    ship.change.atSea=view.atSea||!!nova.stats.atSea
    ship.change.oceanFrames=nova.stats.oceanFrames||0
    return frame.submittedAt
  }
  async function finishConstruction(ship){
    const s=session
    if(!s?.live||!s.cinematic)return
    if(!s.stream){
      // A measured silhouette or a rule-based brief has no intermediate
      // text decisions. Draw its actual construction program once without
      // synthesizing any model choices or showing a finished hull first.
      const {program,finishes}=ship.construction.surface
      const arena=liveGPU(nova,'construction')
      const {handle,yard}=arena.update({...ship,finishes,skins:program.skins,change:{}},{done:true})
      await view.showStudy({group:ship.group,handle,liveMesh:true,yard,...fixedFraming(ship.plan.length),starting:true})
    }
    const {group,yard}=view.study
    if(group!==ship.group||!yard?.final)throw Error('当前船坞与待下水的设计不一致')
    await view.finishYard()
    const {last,ended}=yard.stats
    if(last.t!==1000||last.works||last.model!==ship.stats.triangles)throw Error('船坞尚未完成全部装配')
    return {ended,skipped:!!yard.skip}
  }
  function status(i,message,transfer){
    const s=session
    if(!s?.live)return
    s.report=message
    if(!s.n)label(message)
    if(transfer&&!s.n&&!s.cache&&!s.building){
      const yard=view.study?.yard
      if(yard?.vacant){
        const sum=a=>a.reduce((x,y)=>x+y,0)
        const fraction=sum(transfer.files)/sum(transfer.sizes)
        if(yard.progress(fraction))view.render().catch(fail)
        $('go').querySelector('span').textContent=transfer.phase==='ready'?'设计中':
          transfer.phase==='setup'?'准备中':'加载中'
      }else loading.update(transfer)
    }
    if(i!==s.index&&!s.building)label('准备第 '+(i+1)+' 艘')
  }
  function cached(captured){
    if(!session?.live)return
    session.cache=true
    session.parts=captured
    status(0,'使用已保存的设计结果')
    request()
  }
  function build(index,phase,total,plan,geometry){
    const s=session
    if(!s?.live)return
    if(s.cinematic)return true
    // Keep the active decoder preview stable while the other history
    // entries are evaluated. Don't flash three completed models before
    // the viewer has seen even the first section of the chosen hull.
    if(form&&index>0)return true
    if(!s.building){
      loading.clear()
      s.building=true
      clearGuide()
      controlsForEdges()
      delete $('studyCount').dataset.ship
      queued=null;revision++
      if(view.study)view.study.presented=undefined
      pin.clear()
      $('signalPlot').hidden=true
      metrics.replaceChildren();rows.replaceChildren()
      panel.classList.remove('trial')
    }
    const steps=s.parts[s.parts.length===1?0:index]||[]
    const phases={
      loft:['network',0,'解码船体型线'],finish:['loft',0,'生成剖面与材质'],
      hull:['build',0,'铺设船壳'],deck:['build',1,'搭建甲板'],equipment:['build',2,'布置甲板装备'],
      rig:['build',3,'架设桅帆与索具'],normals:['build',3,'合并网格与法线'],portrait:['ship',0,'渲染缩略图']
    }
    const [stage,part,text]=phases[phase]
    route.paint({...s,index,total,steps,stage,part,n:1})
    sight?.paint({...s,stage})
    field.textContent=text
    label(s.cache?'复用上次设计':'按实际建造回调更新')
    $('studyCount').textContent='第 '+(index+1)+' / '+total+' 艘'
    // A fast series of synchronous primitives can finish within one
    // refresh. Submit only completed data and allow Nova to coalesce it.
    // Clear the previous ship before waiting for this one's decoder.
    let frame
    if(phase==='loft'){
      frame={prefix:new Map(),water:{length:plan.length,beam:plan.beam,trim:0,skinCount:0},
        floor:{y:0,radius:0},caption:'等待当前船的船体曲线'}
    }else if(phase==='finish')frame=liveLoft(plan,geometry,livePage)
    else if(!form&&geometry?.inspect&&phase!=='hull')frame=liveMesh(plan,geometry.inspect)
    if(frame){
      if(frame.field){
        const sample={...frame.field.summary,index,phase,drawn:false}
        frame.field.summary=sample
        checkpoints.push(sample)
        frame.presented=()=>{sample.drawn=true;frame.presented=undefined}
      }
      rows.replaceChildren()
      info(frame.caption)
      view.showStudy(frame).catch(fail)
    }
    return true
  }
  function fallback(){
    if(!session?.live)return
    loading.clear()
    const s=session
    Object.assign(s,{stream:s.stream&&s.fresh,parts:s.tasks.map(()=>[]),steps:[],n:0,mode:s.fresh?'light':'plan',report:'切换至本机轻量模型'})
    if(!s.stream&&!s.cinematic)request()
  }
  const details=$('studyData')
  details.onclick=()=>{
    const on=document.body.classList.toggle('studyDetails')
    details.setAttribute('aria-pressed',String(on))
    details.title=on?'收起节点读数和工序进度':'展开节点读数和工序进度'
    if(session?.stage==='design'&&!session.live&&session.n){
      if(on)focused=false
      return request()
    }
    if(session?.stage==='network'&&!session.live&&view.study)drawGuide(view.study,session)
    view.render().catch(fail)
  }
  $('studyClose').onclick=()=>close()
  seek.oninput=()=>move(session?.stage==='build'&&session.surface?session.surface.seek(+seek.value):+seek.value)
  $('studyPrev').onclick=e=>step(-1,e.shiftKey)
  $('studyNext').onclick=e=>step(1,e.shiftKey)
  document.addEventListener('keydown',e=>{
    if(!session||session.live||e.defaultPrevented||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||
        e.target.closest?.('#dream,#partStrip')||
        document.querySelector('dialog[open]')||document.body.classList.contains('clean'))return
    const delta=['ArrowLeft','ArrowUp'].includes(e.key)?-1:['ArrowRight','ArrowDown'].includes(e.key)?1:0
    if(!delta)return
    if(sight&&['ArrowUp','ArrowDown'].includes(e.key)&&session.stage==='design'){
      const b=Array.from(rows.querySelectorAll('button'))
      if(b.length)b[(b.findIndex(x=>x.getAttribute('aria-pressed')==='true')+b.length+delta)%b.length].click()
    }else if(['ArrowUp','ArrowDown'].includes(e.key)&&session.stage==='design'){
      const {phases}=choicesOf(session.steps[session.n-1],session.phase,session.token)
      if(phases.length)metric(phases[clamp(phases.indexOf(session.phase)+delta,0,phases.length-1)])
    }else step(delta,e.shiftKey)
    e.preventDefault()
  })
  function time(){
    if(!session||session.live)return 0
    const {stage,n,seq,net}=session
    if(stage==='build')return seq.seekFace(session.surface?session.ship.construction.surface.program.tasks[n-1].op.at+1:n)
    if(stage==='network'){
      let end=0
      return 2+(net.layers.findIndex(l=>(end+=l.length)>=n)+.5)/8
    }
    return seq.position({design:1,loft:2,ship:7}[stage],n)
  }
  function watch(number){
    if(!Number.isInteger(number)||number<1||number>modelLayout().H)return
    if(session?.track!==number-1)return track(number-1)
  }
  return {open,close,hold,begin,watch,status,picked,revise,finishConstruction,fallback,cached,build,time,position,stopReview,startReview,
    get constructing(){return !!session?.cinematic},
    timeLapse:()=>stage('yard'),
    get active(){return !!session},get live(){return !!session?.live},
    qa:{stage,move,metric,trial,close,step,progress:route.summary,get surface(){return session?.surface},get targets(){return pin.targets},get state(){
      return session&&{n:session.n,phase:session.phase,token:session.token,stage:session.stage,live:!!session.live}
    },get sample(){return {liveFrames,liveEvents,checkpoints}},async idle(){await idle;await view.idle()}}}
}
