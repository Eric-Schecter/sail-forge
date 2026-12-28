import {shipHistory} from './ship-history.js'
import {openEditor} from './online.js'
import {refitContext,verifiedLayout} from './refit-layout.js'
import {revise} from './refit.js'
import {makeLog} from './trace-data.js'
import {processPlayer} from './process.js'
import {sceneStudy} from './scene-study.js'
import {comparison} from './compare.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {namesByRole,names,forms,plain,brief,normalize,clip} from './schema.js'
import {icon} from './icons.js'
import {design,examples,first,routeBrief} from './family.js'
import {readIdentity} from './identity.js'
import {sharedOrders,singleTier} from './arsenal.js'
import {oarRequest} from '../design/rowing.js'
import {author} from './author.js'
import {architect,splitDesigns} from './architect.js'
import {glmDesign} from './glm.js'
import {notebook,subject} from './notebook.js'
import {sketch,sketchSteps} from './structure.js'
import {liveSession,displayTurn} from './live-session.js'
import {parse} from '../design/brief.js'
import {readReference} from './reference.js'
import {interpret,unload,connectFolder,folderReady,reusesModel,weightSet} from '../design/qwen.js'
import {construct,binary,destroy} from './build.js'
import {preview} from './preview.js'
import {display,bind} from './controls.js'
import {bindPartSelection} from './part-select.js'
import {partStrip} from './part-strip.js'
import {sign} from './part-drawings.js'
const $=id=>document.getElementById(id)
const $$=q=>[...document.querySelectorAll(q)]
const query=new URLSearchParams(location.search)
if(query.has('form'))document.documentElement.setAttribute('data-form','')
const live=document.documentElement.hasAttribute('data-live')||query.has('live')
const glm=live&&document.documentElement.hasAttribute('data-glm')
const opening=live?examples[1][1]:first
const starter=live&&!query.has('compose')
const finalView=live?{stage:'ship',progress:1}:undefined
let liveTrace
const form=document.documentElement.hasAttribute('data-form')
const autoSurface=()=>!live&&form&&!query.has('still')&&!matchMedia('(prefers-reduced-motion: reduce)').matches
// A standalone review may contain the text model's saved interpretations.
// They are used on first open only. Regular generation always uses the active inference source.
const replay=$('pelagos-review')?JSON.parse($('pelagos-review').textContent):null
const local=query.has('local')&&location.hostname==='127.0.0.1'
const labels={size:'尺寸',hull:'船体',rig:'桅帆',deck:'甲板',paint:'配色'}
const locks={}
const samples=examples.slice(0,6)
const catalogue=shipHistory()
const sleepFrame=()=>new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)))
const rand=()=>crypto.getRandomValues(new Uint32Array(1))[0]
const randomItem=arr=>arr[rand()%arr.length]
let originalImage,inputReference,sourceCanvas,flipped=false
let bank=[],current=plain(),placement,selected=0,history=[],future=[],dirty=false
let running=false,toastTimer,shown,queue,working=false,lastInterpret,requestId=0
let derived=false,generated=false,defaultBrief=true
const nameFor=p=>{
  if(p.callSign)return p.callSign+'号'
  if(p.role&&p.deck.crest!=null)return ['无','单','双','三','四','五'][p.rig.masts.length]+'桅'+namesByRole[p.role]
  if(namesByRole[p.role])return namesByRole[p.role]
  const main=p.rig.masts.reduce((a,b)=>a&&a.h>b.h?a:b,null)
  const rig=main?.sail
  const n=p.rig.masts.length
  const count=['无','单','双','三','四','五'][n]+'桅'
  if(p.hullMix){
    if(!n)return p.deck.oars?'划桨船':'木船'
    if(p.deck.oars)return count+(p.deck.guns?'桨帆战舰':'桨帆船')
    if(p.deck.outfit==='trade')return count+'商船'
    if(p.deck.outfit==='scout')return count+'探险船'
  }
  if(!p.hullMix&&p.deck.bulwark)return count+'加莱赛船'
  if(!p.hullMix&&p.rig.sweep&&p.deck.ram)return (p.paint.emblem===8?'皇家':count)+'加莱船'
  if(p.deck.oars)return p.rig.masts.some(m=>m.sail!=='bare')?count+'桨帆船':'桨船'
  if(!n)return names[p.type]+'船体'
  if(rig==='bare')return count+'裸桅船'
  const usage=p.deck.guns===2?'战舰':p.deck.guns?'武装船':p.deck.cargo>=3?'商船':p.length<21?'小帆船':p.length/p.beam>4.36?'快船':'帆船'
  if(rig==='lug')return count+'硬帆船'
  if(rig==='gaff')return count+'纵帆船'
  if(rig==='lateen')return count+(usage==='快船'?'快船':'三角帆船')
  return count+usage
}
function toast(text){
  $('toast').textContent=text;clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').textContent='',3700)
}
function showError(e){
  console.error(e)
  $('message').textContent='未完成这一步。'+e.message.slice(0,190)
  toast('操作未完成，请查看输入框上方提示')
}
for(const el of $$('[data-i]'))el.innerHTML=icon(el.dataset.i)
// Live keeps only the weight location as form state. Older workbench
// builds still need their independent inference settings.
const legacyInference=$('legacyInference')
if(!live){
  $('source').replaceWith(legacyInference.content)
  if(local){
    $('source').prepend(new Option('本地 Qwen 3.5 · 0.8B','local'))
    $('source').value='local'
  }
}
legacyInference?.remove()
const openDesign=source=>live&&source!=='light'&&(glm||!query.has('classic'))&&!replay
// The original image is always authoritative. A saved observation can
// supply the missing picture only for a matching title and model mode.
const notes=notebook(()=>localStorage)
let lastSurvey,rememberTitle
window.addEventListener('storage',()=>{lastInterpret=null;refreshNote()})
function refreshNote(){
  const enabled=openDesign($('source').value)
  const name=enabled&&subject($('prompt').value)
  const stored=name&&notes.read(name)
  const attach=!!originalImage
  const btn=$('noteButton')
  const pending=name&&rememberTitle===name.keys[0]
  btn.hidden=!name||!attach
  if(!btn.hidden){
    btn.textContent=pending?'生成后记住':stored?'更新此型':'记住此型'
    btn.setAttribute('aria-pressed',String(!!pending))
    btn.title='只在本机记住「'+name.title+'」的图像测量和模型描述，不保存原图。下次输入同名时沿用，点 × 可删除。'
  }
  $('refNote').hidden=attach||!stored
  $('noteName').textContent=!attach&&stored?'沿用本机参考 · '+name.title:''
}
function keepSurvey(name){
  if(notes.put(name,inputReference,lastSurvey)){
    toast('已记住「'+name.title+'」的参考特征 · 仅本机')
  }else toast('浏览器无法保存参考，下次请重新附图')
  rememberTitle=null
  refreshNote()
}
$('noteButton').onclick=()=>{
  if(running)return
  const name=subject($('prompt').value)
  if(!name||!originalImage)return
  if(lastSurvey)keepSurvey(name)
  else{
    rememberTitle=rememberTitle===name.keys[0]?null:name.keys[0]
    refreshNote()
  }
}
$('forgetNote').onclick=()=>{
  if(running)return
  if(notes.forget(subject($('prompt').value))){
    lastInterpret=null
    refreshNote()
    toast('已删除本机参考')
  }else toast('浏览器无法删除参考')
}
// Use the same 2B model for design and edits. Probe only the local
// launcher's manifest, never load the weights to render the opening ship.
const availableModels=live&&local&&!glm?fetch(new URL('models.json',location.href),{cache:'no-store'})
  .then(r=>r.ok?r.json():[]).then(sizes=>{
    if(sizes.includes('2B'))$('source').value='local2'
  }).catch(()=>{}):Promise.resolve()
function modelNote(){
  refreshNote()
  if(live)return
  const source=$('source').value,variant=weightSet(source)
  $('siteFolder').hidden=source!=='folder'
  const size=variant.label==='2B'?'1.60 GB':'808 MB'
  $('disclosure').textContent=source==='folder'?'选择完整的 Qwen3.5 0.8B 或 2B ONNX-OPT 目录，图文仅在本机处理。':source==='light'?
    '轻量模式使用原有分类与规则。要按图片和描述推断新结构，请选 Qwen 图文模型。':source.startsWith('local')?
    '本机 Qwen 与结构模型联合设计。':
    '首次生成会下载约 '+size+' 权重，浏览器会尝试缓存。图片和文字仅在本机处理。'
}
modelNote()
if(!live)$('folder').onchange=()=>{
  try{
    if(!$('folder').files.length)return
    connectFolder($('folder').files)
    unload().catch(()=>{});lastInterpret=null
    modelNote()
    $('siteFolder').querySelector('span').textContent='权重目录已就绪 · 重新选择'
    $('message').textContent=''
  }catch(e){showError(e)}
  finally{$('folder').value=''}
}
async function launch(){
$('dream').inert=true
$('wait').textContent='正在启动三维预览…'
const {nova,view,show,portrait}=await preview($('viewer'),showError,query)
$('dream').inert=false
if(nova)document.title=document.title+' · Nova WebGPU'
const scenes=$$('#sceneSwitch [data-scene]')
$('sceneSwitch').hidden=!nova
const engine=nova?nova.stats.engine+' · WebGPU · 4× MSAA':'Three.js · WebGL 2 兼容模式'
if($('viewer').dataset.fallback)toast('当前浏览器无法启用 WebGPU，已使用 WebGL 兼容模式')
const compare=comparison({nova,select:i=>{if(!dirty||i!==selected)choose(i)},nameFor,fail:showError,save})
const flow=processPlayer({nova,view,nameFor,select:i=>choose(i),fail:showError})
const study=nova&&sceneStudy({nova,view,fail:showError,yardMode,edit:(p,resume)=>{
  if(working||running)return
  remember()
  update(p,{preserve:'orbit',resume})
}})
const compact=()=>document.body.classList.contains('compact')
let editing=null,lastRevision,strip
// Attachments belong to the next request. Adjustments belong to the
// selected ship and must leave that request (including its image) intact.
function simpleFallback(on){
  if(!live||study&&!on)return
  for(const key of ['sight','compact'])document.body.classList.toggle(key,on)
  $('simpleReturn').hidden=on
}
const editHint=$('editPrompt')?.placeholder
function editSession(){return {start:current,layout:placement,dirty,failed:false,inline:true}}
function textDraft(){
  if(!shown||running||working||editing)return
  strip.hide()
  editing=editSession()
  $('shipAsk').hidden=false
  $('editPrompt').value='';$('editPrompt').placeholder=editHint
  editMessage();refresh()
  $('editPrompt').focus({preventScroll:true})
}
function selectPart(p,hit,sliding){
  if(!shown||running||editing?.failed)return
  // Merely inspecting a part never creates an edit or a history item.
  editing??=editSession()
  editing.part=hit
  editing.last=null
  editMessage()
  update(p,{redraw:false,preserve:true,sliding})
}
if(live){
  const hoist=$('sailHoist')
  if(view.sails){
    view.sails.changed=()=>{
      const stowing=!!view.sails.target
      hoist.classList.toggle('stowing',stowing)
      hoist.querySelector('span').textContent=stowing?'升帆':'降帆'
      hoist.title=stowing?'升起全部船帆':'降下全部船帆'
    }
    hoist.onclick=()=>{
      strip.hide()
      view.sails.toggle()
    }
  }
  $('prompt').placeholder='描述你想要的船…'
  $('simpleReturn').onclick=()=>{selectTab('dream');simpleFallback(true)}
  $('briefMore').onclick=()=>$('photo').click()
  strip=partStrip({get:()=>current,select:selectPart,
    cancel:()=>finishEdit('cancel'),commit:()=>finishEdit('save'),download:()=>$('export').click()})
  bindPartSelection(view,()=>{
    if(!shown||running||working||editing?.failed||view.object!==shown.group||
      document.body.matches('.clean,[data-opening]')||$('sceneSwitch').hasAttribute('aria-busy'))return
    if(!editing&&(!compact()||study?.active&&view.study?.stage!=='ship'))return
    return shown
  },(hit,x,y,bounds)=>{
    if(editing)editing.part=hit
    strip.open(hit,x,y,bounds)
  },showError)
  $('partActions').prepend($('shipAsk'))
  $('shipRefit').onclick=textDraft
  $('shipImport').onclick=()=>$('read').click()
  $('shipDelete').onclick=askDelete
  $('shipExport').onclick=()=>$('export').click()
  $('editPrompt').oninput=editButtons
  let composing=false
  $('editPrompt').oncompositionstart=()=>{composing=true}
  $('editPrompt').oncompositionend=()=>{composing=false}
  $('shipAsk').onsubmit=ev=>{
    ev.preventDefault()
    if(!composing)applyRevision()
  }
  $('editUndo').onclick=async()=>{
    if(!editing?.last||working||running)return
    const last=editing.last
    editing.last=null;editMessage()
    await update(last.p,{layout:last.layout??null,preserve:'orbit'})
    if(editing&&!editing.failed)editMessage('已撤销上次文字修改')
  }
  $('shipOnline').onclick=async()=>{
    if(!shown||running||working||editing)return
    const ship=shown
    running=true;refresh();toast('正在连接 Nova Editor…')
    try{
      await openEditor(()=>binary(ship.group),ship.plan.seed)
      toast('已发送当前船只到 Nova Editor')
    }catch(e){showError(e)}
    finally{running=false;refresh()}
  }
  for(const [id,glyph,label] of [['editApply','apply','应用'],['editUndo','undo','撤销']]){
    const el=$(id);el.title=label;el.setAttribute('aria-label',label);el.innerHTML=sign(glyph)
  }
}
function editMessage(text='',error=false,undo=false){
  const status=$('editResponse')
  status.hidden=!text
  status.toggleAttribute('data-error',error)
  $('editStatus').textContent=text
  $('editUndo').hidden=!undo
}
function editButtons(){
  $('editPrompt').disabled=running
  $('editApply').disabled=running||working||editing?.failed||!$('editPrompt').value.trim()
  $('editUndo').disabled=running||working
}
async function applyRevision(){
  const text=$('editPrompt').value.trim()
  if(!editing||!text||working||running||editing.failed)return
  const source=glm?'light':$('source').value
  if(source==='folder'&&!folderReady())return editMessage('请先在完整编辑器中选择本机权重目录。',true)
  const session=editing
  const before={p:current,layout:placement}
  const context=refitContext(shown)
  const start=performance.now()
  lastRevision=null
  running=true;refresh();closePopup()
  editMessage('核对调整范围…')
  try{
    const result=await revise(shown.plan,text,{source,keepClear:context.keepClear,
      report:label=>editMessage(label.replace('读取设计要求','读取修改要求'))})
    if(session!==editing||before.p!==current)return
    lastRevision={...result.log,keys:result.keys}
    if(!result.changes.length){
      editMessage(result.message,false,!!session.last)
      return
    }
    editMessage('更新三维预览…')
    const layout=result.layoutNeeded?context.layout:placement
    await update(result.plan,{layout:layout??null,preserve:'orbit'})
    if(session.failed){
      await update(before.p,{layout:before.layout??null,preserve:'orbit'})
      throw Error('无法完成这次建模，请调整描述后重试。')
    }
    session.last=before
    lastRevision.elapsed=performance.now()-start
    $('editPrompt').value=''
    $('editPrompt').placeholder='继续描述修改…'
    const label=result.log.engine==='指定参数'?'':result.log.engine+' · '
    editMessage(label+result.message,false,true)
  }catch(e){editMessage(e.message,true,!!session.last)}
  finally{running=false;refresh()}
}
function resetEdit(){
  if(!editing||running)return
  editing.last=null;editMessage()
  return update(editing.start,{manual:editing.dirty,preserve:editing.inline,layout:editing.layout??null})
}
async function finishEdit(action){
  if(!editing||running||working)return
  strip.hide()
  closePopup()
  try{
    if(action==='cancel'&&(editing.failed||current!==editing.start))await resetEdit()
    if(editing.failed)return
    running=true;refresh()
    if(action==='save'&&dirty){
      // This is a manual revision. Keep the source and its AI log intact.
      const entry={p:current,layout:placement,image:await portrait(shown.group),caption:equipment(current,shown.stats),
        why:'由本机历史中的船只局部调整后另存。'}
      const next=[entry]
      const saved=await catalogue.add(next).then(()=>true,()=>false)
      remember(editing.start,editing.layout??null)
      useBatch(next);selected=0;dirty=false
      $('why').textContent=entry.why
      $('result').hidden=false
      paintCards()
      setHeading(shown.plan,shown.stats)
      if(!saved)$('message').textContent='浏览器无法保存历史，调整后的副本仅在此页保留。请导出 GLB。'
    }else if(action!=='cancel'&&current!==editing.start)remember(editing.start,editing.layout??null)
    editing=null
    $('shipAsk').hidden=true
    strip.sync(false);controls()
    if(study)await study.open(shown,dirty?null:bank[selected]?.log,finalView)
    else simpleFallback(true)
  }catch(e){showError(e)}
  finally{running=false;refresh()}
}
$('sceneStudy').hidden=!study
$('sceneStudy').onclick=()=>{
  if(study?.active)return study.close()
  if(!study||!shown||working||running)return
  selectTab('dream')
  return study.open(shown,dirty?null:bank[selected]?.log,finalView)
}
$('showProcess').onclick=()=>{
  closePopup()
  study?.stopReview()
  if(flow.active){study?.close();return flow.reopen()}
  if(!shown||working||running)return
  const at=study?.time()||0
  if(dirty||selected<0)flow.open([{p:shown.plan}],0,shown,at,undefined,!!at)
  else flow.open(bank,selected,shown,at,replay?.sets?.some(batch=>batch.some(item=>item.p.callSign===current.callSign&&item.p.seed===current.seed))?replay.prompt:undefined,!!at)
}
$('openFleet').onclick=()=>{
  $('fleetTitle').textContent=derived?.replay&&!replay?.sets?'盖伦三型 · 回看':'三船对照'
  compare(bank.map((entry,i)=>i===selected&&dirty?{p:current,caption:equipment(current,shown.stats)}:entry))
}
function refresh(){
  document.body.toggleAttribute('data-empty',live&&!shown&&!creating)
  const inline=!!editing?.inline
  strip?.sync(inline,dirty,running||working,editing?.failed)
  $('sceneStudy').disabled=live&&running||!study?.active&&(!shown||working||running)
  $('showProcess').disabled=!flow.active&&(!shown||working||running)
  sceneControls()
  $('openFleet').disabled=running||working||bank.length!==3
  $('export').disabled=!shown||running||working
  $('save').disabled=$('export').disabled
  $('undo').disabled=!history.length||running
  $('redo').disabled=!future.length||running
  document.querySelector('.history').hidden=!history.length&&!future.length
  $('go').disabled=$('more').disabled=$('random').disabled=running||inline
  $('briefMore').disabled=running
  $('noteButton').disabled=$('forgetNote').disabled=$('remove').disabled=$('flip').disabled=running
  if(editing)editButtons()
  for(const el of $$('.shipActions,#shipMenu button,#emptyImport'))el.disabled=running||working||inline
  $('simpleReturn').disabled=running
  for(const el of $$('[data-lock]'))el.disabled=running
  for(const el of $$('[data-card]'))el.disabled=running||inline
  for(const el of $$('[data-tab],#source,#prompt,#wide,#seed,#read,#photo,#folder,#flip,#sample,#clear,#remove,#unlock,.chips button'))el.disabled=running
  $('controls').inert=running
  badge()
  $('revert').disabled=running||(editing?!editing.failed&&current===editing.start:!bank[selected])
  generateLabel()
}
function busy(v){$('wait').hidden=!v;$('wait').textContent=v??''}
function remember(old=current,layout=placement){
  if(live&&!shown)return
  const item={p:old,layout:layout??undefined}
  if(!history.length||JSON.stringify(item)!==JSON.stringify(history.at(-1)))history.push(structuredClone(item))
  if(history.length>65)history.shift()
  future=[]
}
function equipment(plan,stats){
  const e=stats.equipment
  if(e.boats)return '勘探艇 · 观测镜'
  if(e.derricks)return '吊杆 · '+e.crates+' 箱货'
  if(e.crates)return e.crates+' 箱货'
  if(e.deckGuns)return '舷炮 '+e.guns+' · 甲板炮 '+e.deckGuns
  return ''
}
function setHeading(plan,stats){
  $('title').textContent=nameFor(plan)
  $('inspected').textContent=nameFor(plan)+(dirty?' · 已调整':'')
  const summary=brief(plan)
  $('spec').textContent=summary.slice(0,2).join('  ·  ')+(dirty?'  ·  已调整':'')
  $('measurements').textContent=[...summary,equipment(plan,stats)].filter(Boolean).join(' · ')
  $('quality').textContent=engine+'　/　CVAE · '+stats.backend+'   /   '+stats.triangles.toLocaleString('en-US')+' 三角面　'+Math.round(stats.build)+' ms'
  const row=catalogue.find(bank[selected]?.p,bank[selected]?.layout)?.row
  for(const el of $$('#lineup .on')){
    el.classList.remove('on')
    el.setAttribute('aria-pressed','false')
  }
  const active=$('lineup').querySelector('[data-card="'+row+'"]')
  if(active){
    active.classList.add('on')
    active.setAttribute('aria-pressed','true')
    const list=$('lineup'),box=list.getBoundingClientRect(),item=active.getBoundingClientRect()
    const step=(lo,hi)=>Math.min(0,item[lo]-box[lo])+Math.max(0,item[hi]-box[hi])
    list.scrollBy(step('left','right'),step('top','bottom'))
  }
}
async function present(ship,preserve=false){
  await show(ship.group,preserve)
  shown=ship
  setHeading(ship.plan,ship.stats)
}
function controls(keep=true){
  const open=$$('#controls details[open]').map(d=>d.dataset.group)
  display($('controls'),current,keep&&open.length?open:['hull'])
}
function update(p,{preserve=true,manual=true,redraw=true,resume,layout=placement,sliding=false}={}){
  if(editing?.inline)study?.close(true)
  else if(form&&resume&&study?.active)study.hold()
  else{
    if(resume&&document.documentElement.hasAttribute('data-sight'))document.body.setAttribute('data-opening','')
    study?.close()
  }
  current=normalize(p)
  placement=verifiedLayout(layout)
  if(editing&&JSON.stringify(current)===JSON.stringify(editing.start)){
    current=editing.start;placement=editing.layout
  }
  dirty=editing?editing.dirty||current!==editing.start:manual
  if(redraw)controls()
  const ticket=++requestId
  queue={p:current,layout:placement,preserve,ticket,resume,sliding}
  if(!working)return drain()
}
async function drain(){
  working=true;refresh()
  try{
    while(queue){
      const req=queue;queue=null
      const ship=await construct(req.p,undefined,req.layout)
      // A continuous drag can outpace meshing. Show the last finished
      // preview while the newest value waits, never an obsolete command.
      if(req.ticket!==requestId&&!(req.sliding&&queue?.sliding))destroy(ship.group)
      else{
        await present(ship,req.preserve)
        if(editing)editing.failed=false
        if(req.ticket===requestId&&req.resume&&study)await study.open(ship,dirty?null:bank[selected]?.log,req.resume)
      }
    }
  }catch(e){if(editing)editing.failed=true;if(form)study?.close(!!editing?.inline);strip?.hide();showError(e)}
  finally{working=false;refresh();document.body.removeAttribute('data-opening')}
}
bind($('controls'),()=>current,(p,old,key)=>{
  if(!editing)remember(old||current)
  else{editing.last=null;editMessage()}
  update(p,{redraw:false,preserve:!['length','beam','rig.masts'].includes(key)})
})
function useBatch(ships){
  if(bank!==ships)$('seed').value=ships[0].p.seed
  bank=ships
}
function restore(from,to){
  if(!from.length||running)return
  to.push({p:current,layout:placement})
  const {p:prior,layout}=from.pop()
  const entry=catalogue.find(prior,layout)
  selected=entry?.index??-1
  if(entry){
    useBatch(entry.ships)
    $('why').textContent=entry.entry.why
  }
  $('result').hidden=!entry
  update(prior,{manual:selected<0,preserve:false,layout:layout??null,resume:form?study?.position():undefined})
}
$('undo').onclick=()=>restore(history,future)
$('redo').onclick=()=>restore(future,history)
$('revert').onclick=()=>{if(editing)return resetEdit();if(bank[selected])choose(selected)}
function choose(index,ships=bank) {
  if(running)return
  const next=ships[index]
  if(!next)return
  remember()
  useBatch(ships)
  selected=index
  update(next.p,{preserve:false,manual:false,layout:next.layout??null,resume:study?.position()})
  $('why').textContent=next.why
  $('result').hidden=false
}
function paintCards(){
  const list=$('lineup'),rows=catalogue.rows()
  const fragment=document.createDocumentFragment()
  $('shipCount').textContent=rows.length
  list.setAttribute('aria-label','生成历史，共 '+rows.length+' 艘，最新生成的船排在前面')
  for(const {ships,index,entry:{p,image,caption},created,row} of rows){
    const spec=brief(p),name=nameFor(p)
    const el=document.createElement('button')
    el.className='card'
    el.dataset.card=row
    el.innerHTML='<img alt="" loading="lazy"><span><strong></strong><small></small></span>'
    el.querySelector('strong').textContent=name
    el.querySelector('small').textContent=spec[0]
    el.setAttribute('aria-label',name+' · '+spec[0])
    el.title=[name,spec[0],caption||spec[1],'种子 '+p.seed,new Date(created).toLocaleString()].join(' · ')
    el.setAttribute('aria-pressed','false')
    el.querySelector('img').src=image
    el.onclick=()=>choose(index,ships)
    if(live){
      const slot=document.createElement('div')
      slot.className='shipSlot'
      const more=document.createElement('button')
      more.type='button';more.className='shipActions';more.dataset.pop='shipMenu'
      more.setAttribute('aria-label',name+' · 更多操作');more.title='更多操作'
      more.setAttribute('aria-expanded','false');more.setAttribute('aria-controls','shipMenu')
      more.innerHTML='<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><circle cx="4" cy="10" r="1.65"/><circle cx="10" cy="10" r="1.65"/><circle cx="16" cy="10" r="1.65"/></svg>'
      more.onclick=()=>openShipMenu(more,ships[index])
      el.oncontextmenu=ev=>{ev.preventDefault();more.click()}
      el.onkeydown=ev=>{if(ev.key==='Delete'){ev.preventDefault();askDelete(ships[index])}}
      el.onclick=()=>el.classList.contains('on')?more.click():choose(index,ships)
      slot.append(el,more)
      fragment.append(slot)
    }else fragment.append(el)
  }
  if(live&&!rows.length){
    const load=document.createElement('button')
    load.type='button';load.id='emptyImport';load.textContent='打开设计'
    load.onclick=()=>$('read').click();fragment.append(load)
  }
  list.replaceChildren(fragment)
  list.scrollTop=list.scrollLeft=0
}
let actionEntry,pendingRemoval
function openShipMenu(button,entry){
  if(!live||running||working||editing)return
  const closing=opener===button
  closePopup()
  if(closing)return
  strip.hide()
  opener=button;actionEntry=entry
  const menu=$('shipMenu')
  const selectedCard=button.parentElement.querySelector('.card').classList.contains('on')
  for(const id of ['shipRefit','shipOnline','shipExport','shipImport'])$(id).hidden=!selectedCard
  menu.hidden=false
  const rect=button.parentElement.getBoundingClientRect()
  const w=menu.offsetWidth,h=menu.offsetHeight
  const horizontal=getComputedStyle($('lineup')).flexDirection==='row'
  menu.style.left=Math.max(8,Math.min(innerWidth-w-8,horizontal?rect.left:rect.right+9))+'px'
  const top=horizontal?(rect.top>h+16?rect.top-h-8:rect.bottom+8):rect.top
  menu.style.top=Math.max(8,Math.min(innerHeight-h-8,top))+'px'
  button.setAttribute('aria-expanded','true')
  menu.querySelector('button:not([hidden])').focus({preventScroll:true})
}
$('shipMenu').addEventListener('click',ev=>{if(ev.target.closest('button'))closePopup()})
for(const [target,event] of [[window,'resize'],[$('lineup'),'scroll']]){
  target.addEventListener(event,()=>{if(opener?.dataset.pop==='shipMenu')closePopup()})
}
function askDelete(target){
  if(!live||running||working||editing)return
  const entry=target?.p?target:actionEntry
  if(!entry)return
  pendingRemoval=entry
  closePopup()
  $('deleteImage').src=entry.image
  $('deleteName').textContent=nameFor(entry.p)+' · '+brief(entry.p)[0]
  $('deleteShip').returnValue='cancel'
  $('deleteShip').showModal()
}
$('deleteShip').onclose=async()=>{
  const target=pendingRemoval
  pendingRemoval=null
  $('deleteImage').removeAttribute('src')
  if(!target||$('deleteShip').returnValue!=='delete'||running||working||editing)return
  const old=catalogue.find(target.p,target.layout)
  if(!old)return
  const active=bank[selected]
  const removingActive=old===catalogue.find(active?.p,active?.layout)
  const keep=item=>old!==catalogue.find(item.p,item.layout)
  const earlier=history.filter(keep),later=future.filter(keep)
  running=true;refresh();strip.hide()
  try{
    if(!await catalogue.remove(target))return
    history=earlier;future=later;actionEntry=null
    const rows=catalogue.rows()
    paintCards()
    if(!rows.length){
      await setScene('dock')
      study?.close(true)
      view.clearShip()
      shown=placement=lastInterpret=undefined
      derived=false;dirty=false;generated=false
      current=plain();selected=-1;bank=[];history=[];future=[]
      $('result').hidden=true
      simpleFallback(true)
    }else{
      const row=(!removingActive&&catalogue.find(active?.p,active?.layout))||rows[Math.min(old.row,rows.length-1)]
      useBatch(row.ships);selected=row.index
      if(removingActive){
        await update(row.entry.p,{preserve:false,manual:false,layout:row.entry.layout??null,resume:finalView})
        $('why').textContent=row.entry.why
        derived={engine:'本机生成历史',cached:true}
        simpleFallback(true)
      }else setHeading(shown.plan,shown.stats)
    }
    toast('已删除记录')
  }catch(e){showError(e)}
  finally{running=false;refresh()}
}

function selectTab(key){
  closePopup()
  const open=key!=='dream'
  if(open)study?.close()
  $('drawer').hidden=!open
  document.querySelector('main').classList.toggle('editing',open)
  for(const k of ['settings','detail']){
    $(k).hidden=k!==key
    const b=document.querySelector('[data-tab="'+k+'"]')
    b.classList.toggle('on',k===key)
    b.setAttribute('aria-expanded',String(k===key))
  }
  $('panelTitle').textContent=key==='settings'?'生成设置':'局部调整'
  $('sidebar').scrollTop=0
}
for(const b of $$('[data-tab]'))b.onclick=()=>editing?finishEdit('cancel'):selectTab($(b.dataset.tab).hidden?b.dataset.tab:'dream')

let opener=null
function closePopup(refocus=false){
  if(!opener)return
  const button=opener
  opener=null
  $(button.dataset.pop).hidden=true
  button.setAttribute('aria-expanded','false')
  if(refocus)button.focus({preventScroll:true})
}
for(const b of $$('[data-pop]'))b.onclick=()=>{
  const last=opener
  closePopup()
  if(last===b)return
  opener=b
  $(b.dataset.pop).hidden=false
  b.setAttribute('aria-expanded','true')
}
document.addEventListener('pointerdown',ev=>{
  if(opener&&!opener.contains(ev.target)&&!$(opener.dataset.pop).contains(ev.target))closePopup()
})
document.addEventListener('click',ev=>{
  if(ev.target.closest('.popup button,.popup label'))closePopup()
})
document.addEventListener('focusin',ev=>{
  if(opener&&!opener.contains(ev.target)&&!$(opener.dataset.pop).contains(ev.target))closePopup()
})
$('readButton').onkeydown=ev=>{
  if(ev.target===$('readButton')&&['Enter',' '].includes(ev.key)){ev.preventDefault();$('read').click();closePopup()}
}
function fitBrief(){
  const field=$('prompt')
  field.style.height='auto'
  field.style.height=field.scrollHeight+'px'
  $('clear').hidden=!field.value
}
let priorWidth=0
new ResizeObserver(([entry])=>{
  if(entry.contentRect.width!==priorWidth){priorWidth=entry.contentRect.width;fitBrief()}
}).observe($('prompt'))
$('prompt').onkeydown=ev=>{
  if(ev.key==='Enter'&&!ev.isComposing&&ev.keyCode!==229&&!ev.shiftKey&&!ev.ctrlKey&&!ev.metaKey&&!ev.altKey){
    ev.preventDefault();$('go').click()
  }
}
function badge(){
  const n=Object.values(locks).filter(Boolean).length
  $('options').classList.toggle('changed',$('wide').checked||n>0)
  $('options').title='生成设置'+(n?' · 已锁定 '+n+' 项':'')+($('wide').checked?' · 扩大盖伦变化':'')
  $('unlock').disabled=running||!n
}
$('wide').onchange=badge
async function pose(key){return view.view(key)}
const requestedScene=query.get('scene')??query.get('ocean')
const entryScene=scenes.some(b=>b.dataset.scene===requestedScene)?requestedScene:(query.has('ocean')?'breeze':'dock')
const yardEntry=live&&!!study&&query.get('study')==='yard'
let scene='dock',sceneRevision=0,cleanPointer
let waterScene=entryScene==='dock'?'calm':entryScene
let creating=false,reviewOrigin
function sceneControls(){
  const locked=creating||reviewOrigin!=null
  $('sailHoist').hidden=!live||!view.sails||locked||running||working||!!editing||!shown?.stats?.sails
  $('sceneSwitch').toggleAttribute('data-building',locked)
  for(const b of scenes)b.disabled=locked||!shown||(running&&!study?.live)||working
}
// One destination per page. A temporary return to the shipyard never
// overwrites the last sea selected by the user.
function yardMode(on,finished=false){
  if(on===(reviewOrigin!=null))return
  const prior=reviewOrigin
  reviewOrigin=on?scene:null
  sceneControls()
  if(creating)return
  return setScene(on?'dock':finished?waterScene:prior,finished)
}
function selectScene(name){
  scene=name
  for(const b of scenes)b.setAttribute('aria-pressed',String(b.dataset.scene===name))
}
async function setScene(name,depart=false){
  if(!nova||!shown||name===scene)return
  const ticket=++sceneRevision
  selectScene(name)
  $('sceneSwitch').setAttribute('aria-busy','true')
  try{
    // Requests use the same preview surface. A newer click can supersede a
    // pending first-time pipeline compilation without resetting the editor.
    await view.voyage(name==='dock'?null:name,{depart})
    if(ticket===sceneRevision)await view.idle()
  }catch(error){
    if(ticket!==sceneRevision)return
    selectScene('dock')
    await view.voyage(null).catch(()=>{})
    showError(error)
  }finally{
    if(ticket===sceneRevision)$('sceneSwitch').removeAttribute('aria-busy')
  }
}
for(const b of scenes)b.onclick=()=>{
  if(creating||reviewOrigin!=null)return
  if(b.dataset.scene!=='dock')waterScene=b.dataset.scene
  return setScene(b.dataset.scene)
}
function clean(on){
  strip?.hide()
  if(on)study?.stopReview()
  document.body.classList.toggle('clean',on)
  if(study?.active)view.render().catch(showError)
  if(on){
    closePopup()
    toast('轻点画面或按 Esc 恢复界面')
  }else $('toast').textContent=''
}
$('viewer').ondblclick=()=>pose('hero').catch(showError)
$('viewer').addEventListener('pointerdown',ev=>{
  if(document.body.classList.contains('clean'))cleanPointer=[ev.clientX,ev.clientY]
})
$('viewer').addEventListener('pointerup',ev=>{
  if(cleanPointer&&Math.hypot(ev.clientX-cleanPointer[0],ev.clientY-cleanPointer[1])<5)clean(false)
  cleanPointer=null
})
function setPrompt(value){
  defaultBrief=false
  $('prompt').value=value
  highlight()
}
function generateLabel(){
  const batch=openDesign($('source').value)?splitDesigns($('prompt').value):routeBrief($('prompt').value,inputReference,live)
  if(!running||!study?.constructing)$('go').querySelector('span').textContent=running?'生成中':'生成'
  $('go').title=(batch.length===3?'生成三艘船':live?'生成一艘新船':batch[0].role?'生成 3 艘'+namesByRole[batch[0].role]:'生成 3 个方案')+' · Enter'
  if(live&&$('source').value==='hf2')$('go').title+=' · 首次使用会下载约 1.6 GB，浏览器可缓存'
}
function highlight(){
  fitBrief()
  refreshNote()
  generateLabel()
  $$('#examples button').forEach((b,i)=>b.classList.toggle('on',samples[i][1]===$('prompt').value))
}
$('prompt').oninput=()=>{defaultBrief=false;highlight()}
$('clear').onclick=()=>{setPrompt('');$('prompt').focus()}
samples.forEach(([key,value])=>{
  const b=document.createElement('button')
  b.textContent=key
  b.onclick=()=>{setPrompt(value);$('prompt').focus()}
  $('examples').append(b)
})
function showLocks(){
  badge()
  $$('[data-lock]').forEach(b=>{
    const k=b.dataset.lock
    const locked=!!locks[k]||k==='size'&&locks.hull
    b.classList.toggle('on',!!locked)
    b.setAttribute('aria-pressed',String(!!locked))
    b.innerHTML=(locked?icon('lock'):'')+labels[k]
  })
}
for(const [k,n] of Object.entries(labels)){
  const b=document.createElement('button')
  b.dataset.lock=k
  b.title='保留当前'+n+(k==='hull'?'、尺寸与船体种子':'')
  b.onclick=()=>{
    if(k==='size'&&locks.hull){locks.hull=false;locks.size=false}
    else locks[k]=!locks[k]
    showLocks()
  }
  $('locks').append(b)
}
$('unlock').onclick=()=>{for(const k in locks)locks[k]=false;showLocks()}
showLocks()

$('source').onchange=()=>{
  modelNote()
  if(originalImage)updateReference()
  lastInterpret=null
  unload().catch(()=>{})
  generateLabel()
}
function updateReference(){
  inputReference=null;sourceCanvas=null;lastInterpret=null
  lastSurvey=null;rememberTitle=null
  refreshNote()
  $('briefMore').title=originalImage?'更换参考图':'添加参考图'
  $('briefMore').setAttribute('aria-label',$('briefMore').title)
  $('ref').hidden=!originalImage
  $('drop').hidden=!!originalImage
  if(!originalImage)return
  const {img,m,source}=readReference(originalImage,flipped,openDesign($('source').value))
  sourceCanvas=source
  inputReference=m
  const display=document.createElement('canvas')
  display.width=img.width;display.height=img.height
  const c=display.getContext('2d')
  c.drawImage(img,0,0)
  if(m.valid){
    c.lineCap='round';c.lineJoin='round'
    const {bx0,bx1,points,lower,details}=m.debug
    const draw=(seq,col)=>{
      c.beginPath()
      for(let i=0;i<seq.length;i++)c[i?'lineTo':'moveTo'](...seq[i])
      for(const [width,color] of [[6,'#0a1d2db3'],[3,col]]){
        c.lineWidth=width;c.strokeStyle=color;c.stroke()
      }
    }
    draw(points.map((y,i)=>[bx0+(bx1-bx0)*(i+.5)/points.length,y]),'#ffc65e')
    draw(lower.map((y,i)=>[bx0+(bx1-bx0)*i/(lower.length-1),y]),'#ffc65e')
    if(m.quarter){
      const {yard,clothBounds:[l,,r]}=m.quarter.projection
      draw([l,r].map(x=>[x,yard.y-yard.slope*(x-(l+r)/2)]),'#c4e9ff')
    }
    for(const row of m.sketch?.battery?.rows??[]){
      draw([row.left,row.right].map(x=>[x,row.y+(x-(bx0+bx1)/2)*row.slope]),'#e8beff')
    }
    if(m.sketch?.strokes){
      const {x,end,y}=m.sketch.strokes
      draw([[x,y],[end,y]],'#c4e9ff')
    }
    details.forEach(p=>{
      draw([[p.x,p.railAt],[p.x1,p.tip]],'#18e2bd')
      for(const [l,y,r,b]of p.raw?.exposed?.panels??[]){
        draw([[l,y],[r,y]],'#c4e9ff')
        draw([[l,b],[r,b]],'#c4e9ff')
      }
      for(const beam of p.mast?.yard?[p.mast.yard,...(p.mast.yard.others??[])]:[]){
        const {level,tilt}=beam
        const x=p.x+(p.x1-p.x)*level/100,y=m.debug.rail-(m.debug.rail-p.tip)*level/100
        const span=p.mast.w*(p.mast.yard.others ? .62 : 1)*(beam.percent??100)/100
        draw([-1,1].map(s=>{const d=s*span*(bx1-bx0)/200;return [x+d,y-d*Math.tan(tilt*Math.PI/180)]}),'#c4e9ff')
      }
      c.fillStyle='#037765'
      c.beginPath();c.arc(p.x1,p.tip,5,0,Math.PI*2);c.fill()
    })
    if(m.quarter)$('recognition').textContent='斜后方视图 · '+m.quarter.tiers+' 层横帆 · 桅数与长宽比按遮挡情况估计。'
    else $('recognition').textContent=(m.pair?'双视角测得 ':m.sketch?'线稿估计 ':m.debug.details.some(p=>p.raw?.reading)?'识别到 ':'测得 ')+m.masts.length+' 桅'+(m.masts.length?' · '+m.masts.map(o=>o.stump?'短桅':o.yard?.rolled?'束帆':o.yard?'空桁':forms[o.sail]).join('、'):'')+(m.sketch?.strokes?' · 检出桨列':'')+'。点击图片查看标注。'
  }else $('recognition').textContent=openDesign($('source').value)?'轮廓不清，将由图文模型估计结构。':m.reason
  $('refbig').src=$('overlay').src=display.toDataURL('image/png')
}
async function useFile(file){
  if(!file||running)return
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024**2)throw Error('请使用 20 MB 以内的 JPG、PNG 或 WebP 图片。')
  const img=await createImageBitmap(file)
  if(img.width*img.height>44e6){img.close();throw Error('图片过大，请缩小到 4400 万像素以内。')}
  originalImage?.close?.()
  originalImage=img;flipped=false
  if(defaultBrief&&$('prompt').value===opening)setPrompt('')
  updateReference()
  $('message').textContent=''
}
$('photo').onchange=()=>{useFile($('photo').files[0]).catch(showError);$('photo').value=''}
$('drop').onkeydown=ev=>{if(['Enter',' '].includes(ev.key)){ev.preventDefault();$('photo').click()}}
$('flip').onclick=()=>{flipped=!flipped;updateReference()}
$('remove').onclick=()=>{originalImage?.close?.();originalImage=null;updateReference()}
$('enlarge').onclick=()=>$('dialog').showModal()
$('close').onclick=()=>$('dialog').close()
$('sample').onclick=async()=>{
  try{
    const res=await fetch('__EXAMPLE_IMAGE__')
    await useFile(await res.blob())
  }catch(e){showError(e)}
}
for(const type of ['dragover','dragleave','drop'])document.addEventListener(type,ev=>{
  if(!ev.dataTransfer.types.includes('Files'))return
  ev.preventDefault()
  if(editing)return
  $('drop').classList.toggle('drag',type==='dragover')
  if(type==='drop'&&!running){
    const f=ev.dataTransfer.files[0]
    if(f?.name.match(/\.(glb|json)$/i))openPlan(f).catch(showError)
    else {selectTab('dream');useFile(f).catch(showError)}
  }
})
document.addEventListener('paste',ev=>{
  if(editing)return
  const f=ev.clipboardData.files[0]
  if(f&&f.type.startsWith('image/')){ev.preventDefault();selectTab('dream');useFile(f).catch(showError)}
})
function diagnostics(prompt,scene,engine,recognition,intent){
  const {plan:p,stats}=scene
  const d=p.deck
  const lines=[engine+' · '+(p.hullMix?'连续混合型线':d.bulwark?'加莱赛船（'+names[p.type]+'型线基础）':p.rig.sweep?'加莱船（'+names[p.type]+'型线基础）':names[p.type]+'型线')+'。']
  if(d.bulwark){
    lines.push('长宽比 '+(p.length/p.beam).toFixed(2)+'，'+(d.oars?'每侧 '+d.oars+' 支桨':'无桨')+'，'+(d.guns?d.guns+' 层舷炮':'无炮')+'。')
    if(stats.levels)lines.push('阶梯艉楼，'+d.lanterns+' 盏艉灯。')
    if(p.paint.emblem===9)lines.push('帆面绘新月花章。')
  }else if(p.role){
    lines.push(namesByRole[p.role]+'，长宽比 '+(p.length/p.beam).toFixed(2)+'。')
    const feature=equipment(p,stats)
    if(feature)lines.push(feature+'。')
  }else if(p.rig.sweep){
    if(d.ram)lines.push('冲角前伸船长的 '+d.ram+'%。')
    if(d.oars)lines.push('两舷共 '+d.oars+' 对桨。')
    if(p.paint.emblem===8)lines.push('帆面饰王冠双狮盾。')
  }
  else if(intent?.name)lines.push('推断用途为'+intent.name+'。')
  const mastStr=p.rig.masts.map(m=>forms[m.sail]).join('、')
  const marks=d.bulwark?sharedOrders(prompt):parse(prompt)
  const {pairs}=oarRequest(prompt)
  if(pairs!=null&&d.oars!==pairs)lines.push('本船可用的桨位和调整限制下，实际安装 '+d.oars+' 对桨。')
  const layersRequested=marks.guns!==undefined&&(!d.bulwark||marks.guns!==1||singleTier(prompt))
  if(recognition?.quarter)lines.push('斜后方视图，舷色与帆层来自图像，桅数、武备和比例为推测。')
  else if(recognition?.valid)lines.push('侧视图测得 '+recognition.masts.length+' 桅，船宽为估算。')
  if(mastStr)lines.push('从尾到首依次为'+mastStr+'。')
  if(!d.bulwark&&stats.levels&&d.crest!=null){
    const shape=d.wings>d.crest+25?'两侧高挑':d.crest>65?'中央高拱':d.crest<25?'低冠':'弧形尾冠'
    lines.push(shape+'，'+stats.levels+' 层尾窗'+(d.walk>65?'，带宽挑廊':d.walk?'，带窄挑廊':'')+'。')
  }
  if(!d.bulwark&&d.gallery&&d.gallery!==stats.levels)lines.push('尾楼较低，尾廊采用 '+stats.levels+' 层窗。')
  if(marks.masts!==undefined&&marks.masts!==p.rig.masts.length||layersRequested&&marks.guns!==p.deck.guns||
    marks.length&&marks.length!==p.length||marks.beam&&marks.beam!==p.beam)lines.push('部分要求与锁定项或可用范围冲突，以上方实际参数为准。')
  const pinned=Object.keys(locks).filter(k=>locks[k]).map(k=>labels[k])
  if(pinned.length)lines.push('保留'+pinned.join('、')+'。')
  return lines.join('')
}
function score(a,b){
  let gap=0
  for(const k of ['length','beam'])gap+=Math.abs(a[k]-b[k])/(k==='length'?25:9)
  for(const k of Object.keys(a.hull))gap+=Math.min(.4,Math.abs(a.hull[k]-b.hull[k])*.004)
  for(const k of ['aft','raised','fore','forward','sprit'])gap+=Math.abs(a.deck[k]-b.deck[k])*.026
  gap+=(a.deck.cabin===b.deck.cabin?0:.86)+(a.deck.oars===b.deck.oars?0:.3)
  if(a.deck.ram&&b.deck.ram)gap+=Math.abs(a.deck.ram-b.deck.ram)*.061
  gap+=.5*Math.abs(a.deck.guns-b.deck.guns)+1.8*Math.abs(a.rig.masts.length-b.rig.masts.length)
  for(let i=0;i<Math.min(a.rig.masts.length,b.rig.masts.length);i++){
    const x=a.rig.masts[i],y=b.rig.masts[i]
    gap+=(x.sail===y.sail?0:.68)+Math.abs(x.h-y.h)*.018+Math.abs(x.x-y.x)*.021
  }
  if(a.role&&a.role===b.role){
    gap+=.75*Math.abs(a.rig.jib-b.rig.jib)+.43*Math.abs(a.rig.sprit-b.rig.sprit)
    gap+=Math.abs(a.length/a.beam-b.length/b.beam)*.86
    gap+=Math.abs(a.deck.raised-b.deck.raised)*.035
  }
  return gap
}
function diverse(opts){
  const picks=[design(opts)]
  const pool=Array.from({length:14},(_,i)=>design({...opts,variation:i+1}))
  for(let j=0;j<2;j++){
    let best=-1,chosen
    for(const p of pool){
      const distance=Math.min(...picks.map(o=>score(o,p)))
      if(distance>best){best=distance;chosen=p}
    }
    picks.push(chosen)
    pool.splice(pool.indexOf(chosen),1)
  }
  return picks
}

async function generate({initial=false,shuffle=false,rebuild=false}={}){
  if(editing)return
  strip?.hide()
  if(running)return
  closePopup()
  const warn=text=>{
    if(compact())$('message').textContent=text
    else toast(text)
  }
  if(!initial&&locks.hull&&locks.deck&&locks.rig&&locks.paint){
    warn('所有部件均已保留，请在完整编辑器的设置中解除一项');return
  }
  let prompt=initial&&starter&&defaultBrief&&!replay?opening:$('prompt').value.trim()
  if(!prompt&&!originalImage){
    setPrompt(randomItem(live?examples.slice(1):examples)[1])
    prompt=$('prompt').value
  }
  if(shuffle)$('seed').value=rand()
  const seed=clip(Math.round(Number($('seed').value))||0,0,4294967295)
  $('seed').value=seed
  $('message').textContent=''
  const scope=initial&&(glm||!(live&&local&&query.has('compose')))?'light':$('source').value
  const title=openDesign(scope)&&subject(prompt)
  const note=!originalImage&&title?notes.read(title):null
  const reference=note?.ref||inputReference
  const image=sourceCanvas
  if(scope==='folder'&&!folderReady()){
    warn('先选择权重目录，或切换到本机轻量模型')
    return
  }
  if(scope==='light'&&reference&&!reference.valid){
    $('message').textContent=reference.reason+' 也可以移除图片后用文字生成。'
    toast('这张图未识别出可靠的侧面轮廓')
    return
  }
  const origin=reviewOrigin??scene
  creating=live&&!!nova
  // Hold the previous sea image until the new berth owns the viewport.
  // Never draw the old, finished ship on the incoming empty dock.
  const swapping=creating&&shown&&!working
  if(swapping)view.hold(true)
  study?.close(compact())
  clearTimeout(toastTimer);$('toast').textContent=''
  const t0=performance.now()
  running=true
  refresh()
  busy(initial?'唤醒造船所…':'读取设计要求…')
  const builds=[]
  const staged=[]
  const construction=[]
  let stream
  try{
    while(working)await sleepFrame()
    if(creating){
      try{await setScene('dock')}
      finally{if(swapping)view.hold(false)}
    }
    const open=openDesign(scope)
    const requests=open?splitDesigns(prompt):routeBrief(prompt,reference,live)
    const wide=$('wide').checked
    const fresh=!open&&!reference&&requests.every(task=>task.role||task.openGalleon)&&!(initial&&replay)&&!(locks.hull&&current.type!=='galleon')
    const batch=!live||/[三3]\s*(?:艘|条|款|个方案)/.test(prompt)
    const tasks=fresh&&batch&&requests.length===1?[0,1,2].map(variation=>({...requests[0],variation})):requests
    let captured=tasks.map(()=>[])
    const observe=i=>event=>{
      captured[i].push(event)
      flow.picked(i,event)
      if(stream)stream.accept(i,event)
      else study?.picked(i,event)
    }
    const settings=task=>({...task,seed,note,reference,locks,current,wide,live,architect:open})
    const base=task=>{
      const i=tasks.indexOf(task)
      return {...settings(task),observe:observe(i),flush:stream?.flush,onName:name=>stream?.named(i,name)}
    }
    const inline=!!study&&(rebuild||$('autoProcess').checked)&&!query.has('process')&&!document.body.hasAttribute('data-process')
    const streaming=live&&inline&&(fresh||scope!=='light')&&!(initial&&query.get('study')==='yard')
    // Restoring the catalogue and opening the lightweight starter should
    // not send a new ship down the slip. A new brief always starts here.
    const constructing=creating&&inline&&(!initial||!starter&&!yardEntry&&!replay)
    async function finish(ship,index){
      if(!study?.constructing)return
      const ready=performance.now()-t0
      const label=$('go').querySelector('span')
      label.textContent=tasks.length>1?'建造 '+(index+1)+'/'+tasks.length:'建造中'
      const {ended,skipped}=await study.finishConstruction(ship)
      construction.push({index,ready,finished:ended-t0,skipped})
      label.textContent=index+1<tasks.length?'设计 '+(index+2)+'/'+tasks.length:'下水中'
    }
    function connect(){
      stream=liveSession({study,started:t0,qa:query.has('qa'),jobs:tasks.map(task=>({
        ...settings(task),structured:fresh||open
      }))})
      liveTrace=stream.trace
    }
    liveTrace=undefined
    if(streaming)connect()
    if(!initial||streaming){
      const opts={prompt,seed,tasks,scope,fresh:fresh||open,reference,wide,hullSeed:locks.hull?current.seed:undefined,inline,stream:streaming,constructing}
      if(inline){
        selectTab('dream')
        study.begin({...opts,finishes:shown?.construction?.surface?.finishes,
          loadingModel:scope!=='light'&&scope!=='glm'&&!reusesModel(scope)})
        if(streaming)document.body.removeAttribute('data-opening')
      }
      if(!initial)flow.begin(opts)
      refresh()
    }
    const signature=(fresh||open)?JSON.stringify([seed,wide,!!note,locks.rig?current.rig.masts.length:null]):null
    let readings=[],engine='轻量模型',cached=false,fallback=false
    const reviewing=initial&&replay?.readings?.length===tasks.length
    if(reviewing){readings=replay.readings;engine='Qwen 3.5 回看 + CVAE';cached=true}
    else if(scope!=='light'){
      let inYard=false
      try{
        if(stream||scope==='glm'||!lastInterpret||lastInterpret.prompt!==prompt||lastInterpret.source!==scope||lastInterpret.signature!==signature){
          const values=[]
          for(const [i,task] of tasks.entries()){
            const report=(m,loading)=>{
              busy(tasks.length>1?(i+1)+' / '+tasks.length+'　'+m:m)
              flow.status(i,m);study?.status(i,m,loading)
            }
            if(fresh||open)report('构思新船')
            if(scope==='glm')values.push(await glmDesign({...base(task),image},report))
            else if(open)values.push(await architect({...base(task),image},scope,report,values))
            else if(fresh)values.push(await author(base(task),scope,report,values))
            else values.push(await interpret({prompt:task.prompt,image:sourceCanvas,source:scope,report,observe:observe(i),
              readIdentity:readIdentity(task.prompt,reference),
              flush:stream?.flush}))
            if(stream){
              inYard=true
              await finish(stream.ships[i],i)
              inYard=false
            }
          }
          lastInterpret={values,source:scope,prompt,signature,captured}
        }else{
          cached=true;captured=lastInterpret.captured
          flow.cached();study?.cached(captured)
        }
        readings=lastInterpret.values
        engine=scope==='glm'?'GLM-4.6V-Flash · 图文设计 + CVAE':open?'Qwen 3.5 '+readings[0].model+' · 图文设计 + CVAE':fresh?'Qwen 3.5 + 结构模型 + CVAE':'Qwen 3.5 + CVAE'
      }catch(e){
        // A construction error must be reported, never masquerade as a
        // language model failure or trigger a second, hidden generation.
        if(inYard)throw e
        await stream?.flush()
        if(open){
          console.warn('Ship design unavailable',e)
          throw Error('图文设计未完成，本次未生成新船。'+String(e.message||e).slice(0,125))
        }
        console.warn('Qwen unavailable',e)
        fallback=true
        captured=tasks.map(()=>[])
        flow.fallback();study?.fallback()
        if(stream){
          stream.dispose()
          construction.length=0
          stream=liveTrace=undefined
          if(fresh)connect()
        }
        if(reference&&!reference.valid)throw Error('图文模型未能运行，且图片无法提取轮廓。请换一张清晰侧视图。')
        $('message').textContent='Qwen 加载失败，已用本机轻量模型生成。'+e.message.slice(0,105)
        toast('Qwen 未就绪，本次使用本机轻量模型')
      }
    }
    if(note)engine+=' + 本机参考'
    else if(reference?.valid)engine+=' + 图像测量'
    else if(reference)engine+=' · 仅图文推断'
    if(fresh&&!readings.length){
      engine='轻量结构模型 + CVAE'
      for(const task of tasks){
        const start=performance.now()
        const prior=readings.map(r=>r.program)
        let program
        if(stream){
          const steps=sketchSteps(base(task),prior)
          for(;;){
            const result=steps.next()
            if(result.done){program=result.value;break}
            await stream.flush()
            await displayTurn()
          }
        }else program=sketch(base(task),prior)
        readings.push({program,ms:performance.now()-start,loadMs:0})
        if(stream)await finish(stream.ships[readings.length-1],readings.length-1)
      }
    }
    const jobs=tasks.map((task,i)=>({...base(task),...readings[i]}))
    if(stream&&jobs.some((_,i)=>!stream.ships[i]))throw Error('模型未送出完整的设计参数')
    const choices=stream?stream.ships.map(ship=>ship.plan):
      !open&&jobs.length===1&&batch?diverse(jobs[0]):jobs.map(job=>design(job))
    const active=stream?choices.length-1:0
    for(const [index,p] of choices.entries()){
      busy('建造候选船　'+(index+1)+' / '+choices.length)
      study?.status(index,'建造候选船 '+(index+1)+' / '+choices.length)
      const ship=stream?stream.ships[index]:await construct(p,(stage,geometry)=>{
        if(stage!=='deck')flow.build(index,stage,p)
        return study?.build(index,stage,choices.length,p,geometry)
      })
      builds.push(ship)
      if(!stream&&index===active)await finish(ship,index)
      const job=jobs.length===1?jobs[0]:jobs[index]
      const why=diagnostics(job.prompt,ship,engine,reference,job.intent)
      const i=jobs.length===1?0:index
      const mode=scope==='glm'?'glm':open?'qwen':fresh?(engine.includes('Qwen')?'qwen':'light'):captured[i].length?'reader':'plan'
      const log=makeLog(mode,captured[i],readings[i],ship.stats,{cached,reference,fallback,locked:Object.values(locks).some(Boolean)})
      flow.build(index,'portrait',p)
      if(!stream)study?.build(index,'portrait',choices.length,p)
      staged.push({p,log,image:await portrait(ship.group),why,caption:equipment(p,ship.stats)})
      if(index!==active&&!stream)destroy(ship.group)
    }
    if(!initial)remember()
    const reopen=stream||form&&!initial&&study&&(rebuild||$('autoProcess').checked)&&!query.has('process')
    if(reopen&&study.active)study.hold()
    else study?.close()
    await show(builds[active].group,stream||construction.length?'live':false)
    selected=active;bank=staged;dirty=false
    current=bank[selected].p;placement=bank[selected].layout
    shown=builds[active]
    if(stream)for(const ship of builds)if(ship!==shown)destroy(ship.group)
    const saved=catalogue.add(bank,!reviewing).then(()=>true,()=>false)
    paintCards()
    setHeading(shown.plan,shown.stats)
    controls()
    $('result').hidden=false
    $('why').textContent=bank[selected].why
    generated=true
    derived={replay:reviewing,elapsed:performance.now()-t0,construction,engine,readings,tasks,cached,wide,load:cached?0:readings.reduce((s,a)=>s+a.loadMs,0),ms:cached?0:readings.reduce((s,a)=>s+a.ms,0)}
    if(!initial)flow.finish(bank,shown,derived.elapsed)
    if(reopen){
      await study.open(shown,bank[selected].log,finalView,autoSurface())
    }
    // Launch only the committed ship, once for the complete batch. A
    // direct time-lapse URL will signal its own completion on the last frame.
    if(creating&&open&&shown.plan.hullMix)await pose('hero')
    if(creating&&!(initial&&yardEntry))await setScene(waterScene,true)
    if(reviewing)$('why').textContent+=' 这是已保存的设计。再次生成会使用设置中选定的模型。'
    const seconds=(derived.elapsed/1000).toFixed(2)
    if(!initial){
      const status='已生成 '+bank.length+' 艘船 · '+seconds+' 秒'+(cached?' · 复用上次设计':live?'':
        study&&$('autoProcess').checked&&!readings.some(r=>r.choices?.length)?' · 点「场景推演」逐项回看':'')
      if(!$('message').textContent)toast(status)
      if(!$('drawer').hidden)selectTab('dream')
    }
    if(open&&image&&image===sourceCanvas&&readings[0]?.visual){
      lastSurvey=readings[0]
      if(rememberTitle&&title?.keys[0]===rememberTitle)keepSurvey(title)
    }
    if(!await saved)toast('浏览器无法保存历史，本次生成的船只仅在此页保留')
  }catch(e){
    if(stream&&!stream.ships.includes(shown))stream.dispose()
    else if(!stream&&builds[0]&&builds[0]!==shown)destroy(builds[0].group)
    study?.close();flow.cancel()
    if(creating&&shown)await setScene(origin)
    showError(e)
  }finally{creating=false;running=false;busy();refresh();if(form&&!initial)document.body.removeAttribute('data-opening')}
}
$('go').onclick=()=>{
  // The one-click action varies a design. The full editor still allows
  // exact reproduction with an explicit seed.
  const quick=live&&compact()
  if(quick)$('prompt').blur()
  return generate({shuffle:quick,rebuild:quick&&!!study})
}
$('more').onclick=()=>generate({shuffle:true})
if($('formNew'))$('formNew').onclick=()=>generate({shuffle:true,rebuild:true})
$('random').onclick=()=>{
  const theme=randomItem(['寻找新航路的探险船','在外海捕鲸的渔船','送急件的信使船','一艘沿岸巡逻舰','横跨大洋的战列舰','为女王护航的旗舰','运送香料的荷兰商船','暗夜出航的私掠船'])
  const detail=randomItem(['华丽金边','高船首','浅吃水','船尾上翘','平甲板','宽尾','尖艏'])
  if(!originalImage)setPrompt(theme+'，'+detail+'，'+randomItem(['混合帆','横帆','三角帆','纵帆','硬帆'])+'。')
  generate({shuffle:true})
}
function save(blob,filename){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob);a.download=filename;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),8000)
}
const fileBase=()=>'SailForge-'+(current.role?current.role+'-':'')+current.seed
$('save').onclick=()=>save(new Blob([JSON.stringify({...current,pelagosLayout:placement},null,2)],{type:'application/json'}),fileBase()+'.json')
$('export').onclick=async()=>{
  if(running||working||!shown)return
  running=true;refresh();busy('封装模型与纹理…')
  if(compact())$('go').querySelector('span').textContent='导出中'
  try{
    const bytes=await binary(shown.group)
    save(new Blob([bytes],{type:'model/gltf-binary'}),fileBase()+'.glb')
    toast(study?.active?'已导出原成品 GLB，不含试装和标记':'GLB 已导出，包含纹理和可编辑参数')
  }catch(e){showError(e)}
  finally{running=false;refresh();busy()}
}
async function openPlan(file){
  if(!file||running)return
  if(file.size>30*1024**2)throw Error('文件太大，请打开本版导出的图纸或 GLB。')
  let raw,layout
  if(file.name.toLowerCase().endsWith('.glb')){
    const head=new DataView(await file.slice(0,20).arrayBuffer())
    const length=head.getUint32(12,true)
    if(head.getUint32(0,true)!==0x46546c67||length>2**21||length+20>file.size||head.getUint32(16,true)!==0x4e4f534a)throw Error('无法读取 GLB 的图纸。')
    const json=JSON.parse(await file.slice(20,20+length).text())
    const extras=json.nodes?.find(node=>node.extras?.pelagos)?.extras
    raw=extras?.pelagos;layout=extras?.pelagosLayout
  }else{
    if(file.size>100000)throw Error('请打开本版保存的 JSON 图纸。')
    raw=JSON.parse(await file.text())
  }
  if(raw?.v!==2||!raw.hull||!raw.rig||!raw.deck||!raw.paint||!Array.isArray(raw.rig.masts))throw Error('请选择自由设计版导出的 GLB 或图纸文件。')
  remember()
  selected=-1
  if(live){
    closePopup();strip.hide()
    const previous=shown
    await update(raw,{preserve:false,manual:false,layout:layout??raw.pelagosLayout??null,resume:finalView})
    if(!shown||shown===previous){simpleFallback(true);return}
    running=true;refresh()
    try{
      const entry={p:current,layout:placement,image:await portrait(shown.group),caption:equipment(current,shown.stats),why:'从设计文件打开'}
      useBatch([entry]);selected=0;generated=true
      const saved=await catalogue.add(bank).then(()=>true,()=>false)
      paintCards();setHeading(shown.plan,shown.stats);simpleFallback(true)
      toast(saved?'已打开船只设计':'已打开，当前浏览器未能保存历史')
    }finally{running=false;refresh()}
    return
  }
  update(raw,{preserve:false,manual:false,layout:layout??raw.pelagosLayout??null})
  $('result').hidden=true
  selectTab('detail')
  toast('已按保存的参数重建船只')
}
$('read').onchange=()=>{openPlan($('read').files[0]).catch(showError);$('read').value=''}
document.addEventListener('keydown',ev=>{
  if($('deleteShip').open||$('fleet').open||$('process').open||$('dialog').open||ev.isComposing)return
  if(ev.key==='Escape'){
    if(strip?.visible)strip.hide()
    else if(opener)closePopup(true)
    else if(editing)finishEdit('cancel')
    else if(document.body.classList.contains('clean'))clean(false)
    else if(ev.target===$('prompt'))$('prompt').blur()
    else if(compact()){
      if(!running&&reviewOrigin!=null)$('sight-ship').click()
    }
    else if(study?.active)study.close()
    else if(!$('drawer').hidden){const back=$('settings').hidden?'customize':'options';selectTab('dream');$(back).focus()}
    return
  }
  if(editing)return
  if((ev.ctrlKey||ev.metaKey)&&ev.key==='Enter'&&ev.keyCode!==229){ev.preventDefault();$('go').click()}
  if(ev.target.matches('input,textarea,select'))return
  if(ev.key.toLowerCase()==='h'&&!ev.repeat&&!ev.ctrlKey&&!ev.altKey&&!ev.metaKey){
    clean(!document.body.classList.contains('clean'))
    return
  }
  if(ev.ctrlKey||ev.metaKey){
    if(ev.key.toLowerCase()==='z'){ev.preventDefault();$(ev.shiftKey?'redo':'undo').click()}
    if(ev.key.toLowerCase()==='y'){ev.preventDefault();$('redo').click()}
  }
})
setPrompt(replay?.prompt||(starter?'':opening))
defaultBrief=true
if(replay)$('seed').value=replay.seed
if(form)$('seed').value=query.has('seed')?Number(query.get('seed')):rand()
async function start(){
  running=true;refresh()
  try{
    await availableModels
    const latest=await catalogue.open()
    // Only the separately labelled offline sample review embeds finished
    // recipes. They stay out of persistent history and the generation path.
    let initialBatch=latest
    if(replay?.sets){
      for(const source of replay.sets.slice().reverse()){
        initialBatch=source.map(({p,image,caption,log})=>({p:normalize(p),image,caption,log,
          why:'本机 Qwen 与结构模型生成的样船。从船尾到船首依次为'+p.rig.masts.map(m=>forms[m.sail]).join('、')+'。换一批会重新设计。'}))
        await catalogue.add(initialBatch,false)
      }
    }
    if(initialBatch&&(!replay||replay.sets)&&!(form&&query.has('seed'))){
      const ship=await construct(initialBatch[0].p,undefined,initialBatch[0].layout)
      bank=initialBatch;current=bank[0].p;placement=bank[0].layout
      paintCards()
      await present(ship)
      controls()
      $('result').hidden=false
      $('why').textContent=bank[0].why
      $('seed').value=current.seed
      generated=true
      derived={engine:replay?.sets?'Qwen 样船回看':'本机生成历史',replay:!!replay?.sets,cached:true}
    }
  }catch(e){console.warn('Cannot restore local ships',e)}
  finally{running=false;busy();refresh()}
  if(!generated&&live&&catalogue.wasCleared&&!replay&&!query.has('seed')){
    paintCards();simpleFallback(true);refresh();return
  }
  if(!generated)await generate({initial:true})
}
start().then(async()=>{
  // A shared brief is plain text in the fragment, never a command or a
  // request to run inference, replace the active ship or write history.
  if(starter&&!replay&&!$('prompt').value){
    const text=new URLSearchParams(location.hash.slice(1)).get('brief')
    if(text?.trim())setPrompt(text.trim().slice(0,$('prompt').maxLength))
  }
  if(live&&!shown){simpleFallback(true);return}
  if(query.has('process')||document.body.hasAttribute('data-process')){$('showProcess').click();return}
  simpleFallback(true)
  if(study&&(form||query.has('study')||document.body.hasAttribute('data-insitu'))){
    if(form&&shown){
      const play=autoSurface()&&(query.get('study')==='design'?'design':true)
      if(!live||!study.active)await study.open(shown,bank[selected]?.log,finalView,play)
    }
    else $('sceneStudy').click()
    if(query.has('neuron'))study.watch(Number(query.get('neuron')))
    // Only an explicit review URL plays the recorded choices on entry.
    if(!form&&query.get('study')==='replay'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const play=()=>{if(study.active&&!study.live&&!document.hidden)$('studyReplay').click()}
      if(document.hidden)document.addEventListener('visibilitychange',play,{once:true})
      else play()
    }
  }
  if(query.has('scene')||query.has('ocean')){
    if(!nova&&entryScene!=='dock'){toast('海洋场景需要支持 WebGPU 的浏览器');return}
    if(!yardEntry&&(!live||derived?.cached))await setScene(entryScene)
  }else if((replay&&!replay.sets)||query.has('fleet'))$('openFleet').click()
  if(yardEntry)await study.timeLapse()
}).finally(()=>document.body.removeAttribute('data-opening'))
if(query.has('qa')){
  window.shipQA={
    get liveTrace(){return liveTrace},
    get revision(){return lastRevision},
    engine,get gpu(){return nova?.stats},ready:()=>generated&&!working&&!running,
      get ship(){return shown},get result(){return derived},get choices(){return bank.map(b=>b.p)},
      get logs(){return bank.map(b=>b.log)},
    get input(){return inputReference},view,generate,choose,update,design,pose,process:flow.qa,study:study?.qa,
    reload:async bytes=>{const asset=await new GLTFLoader().parseAsync(bytes,'');await show(asset.scene);return asset.scene.name},
    bytes:()=>binary(shown.group)
  }
}
}
launch().catch(error=>{document.body.removeAttribute('data-opening');$('dream').inert=false;$('wait').hidden=true;showError(error)})
