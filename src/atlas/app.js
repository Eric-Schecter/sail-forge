import {cards,readSlots,compileCard,baselineSeed,familyNames} from '../roles/archetypes/catalog.js'
import {forms,outfits,defaultFinish} from '../roles/schema.js'
import {retriever,selection} from '../roles/archetypes/search.js'
import {preview} from '../roles/preview.js'
import {construct,binary,destroy} from '../roles/build.js'
import {predict} from '../roles/mlp/predict.js'
import {inferHull,draftSections} from '../loft/index.js'
import {constructBare} from './hull.js'
import {deckView,exportSource} from './deck-view.js'
import {focusShip} from './detail-view.js'

const $=id=>document.getElementById(id)
const params=new URLSearchParams(location.search)
const qa=params.has('qa')
const finder=retriever(cards)
const featured=[...cards].sort((a,b)=>b.edition-a.edition)
const group=$('group')
for(const [id,title] of Object.entries(familyNames))group.add(new Option(title,id))
if(params.has('group'))group.value=params.get('group')
if(group.selectedIndex<0)group.selectedIndex=0
const filtered=()=>featured.filter(c=>!group.value||(group.value==='new'?c.edition===2:c.family===group.value))
function report(e){
  console.error(e)
  $('error').textContent=e.message||String(e)
}
const studio=preview($('viewer'),report,params)
// A close-up extends beyond the clear rectangle. Fade it out behind the
// text at either edge without scaling the renderer or hiding rig meshes.
new ResizeObserver(()=>{
  const {top,bottom}=$('framing').getBoundingClientRect()
  $('viewer').style.setProperty('--frame-top',top+'px')
  $('viewer').style.setProperty('--frame-bottom',bottom+'px')
}).observe($('framing'))
let revision=0,current,seed,queryRevision=0
let trialMode=false,result,showingRaw=false,exporting=false,rendered=0,encoderFailed=false
const modelButtons=[$('modelV1'),$('modelV2'),$('modelV3')]
const modelFile=v=>v===1?'mlp':'mlp-v'+v
let modelVersion=modelButtons.findIndex((_,i)=>params.get('model')==='v'+(i+1))+1||3
const versionParam=key=>params.get(key)==='v2'?2:1
const focusButtons=[...$('focusControls').querySelectorAll('[data-focus]')]
const finishInputs=[...$('finishControls').querySelectorAll('input')]
function readFinish(){
  const finish={...defaultFinish}
  for(const key of Object.keys(defaultFinish)){
    const value=params.get(key)?.trim()
    if(value&&Number.isFinite(+value))finish[key]=Math.min(100,Math.max(0,Math.round(+value)))
  }
  return finish
}
function showFinish(finish){
  for(const input of finishInputs){
    input.value=finish[input.id]
    input.nextElementSibling.value=input.value
  }
}
let finishTimer,pendingFinish
let previewMode={
  loft:versionParam('loft'),ends:versionParam('ends'),decks:versionParam('decks'),rig:versionParam('rig'),
  ornaments:versionParam('ornaments'),
  materials:versionParam('materials'),finish:readFinish(),
  bare:params.get('bare')==='1',
  inspect:params.get('inspect')==='deck'&&params.get('bare')!=='1'
}
if(!previewMode.bare&&!previewMode.inspect)
  previewMode.focus=focusButtons.find(b=>b.dataset.focus===params.get('focus'))?.dataset.focus
const viewOptions=[
  ['loftV1','loft',1],['loftV2','loft',2],
  ['endsV1','ends',1],['endsV2','ends',2],
  ['decksV1','decks',1],['decksV2','decks',2],
  ['rigV1','rig',1],['rigV2','rig',2],
  ['ornamentsV1','ornaments',1],['ornamentsV2','ornaments',2],
  ['materialsV1','materials',1],['materialsV2','materials',2],
  ['fullShip','bare',false],['bareHull','bare',true]
]
function withLoft(plan,mode){
  const recipe={...plan}
  if(mode.loft===2)recipe.loftVersion=2
  if(mode.ends===2)recipe.endVersion=2
  if(mode.decks===2)recipe.deckVersion=2
  if(mode.rig===2)recipe.rigVersion=2
  if(mode.ornaments===2)recipe.ornamentVersion=2
  if(mode.materials===2){
    recipe.materialVersion=2
    recipe.finish={...mode.finish}
  }
  return recipe
}
const variant=()=> (previewMode.loft===2?'-cvae2':'')+(previewMode.ends===2?'-ends2':'')+
  (previewMode.decks===2?'-decks2':'')+(previewMode.rig===2?'-rig2':'')+
  (previewMode.ornaments===2?'-ornaments2':'')+(previewMode.materials===2?'-materials2':'')+(previewMode.bare?'-bare':'')
function showVersion(){
  modelButtons.forEach((button,i)=>button.setAttribute('aria-pressed',String(modelVersion===i+1)))
  for(const [id,key,value] of viewOptions)$(id).setAttribute('aria-pressed',String(previewMode[key]===value))
  for(const button of focusButtons)button.setAttribute('aria-pressed',String(previewMode.focus===button.dataset.focus))
  $('finishControls').hidden=$('finishReset').hidden=previewMode.materials!==2
  showFinish(previewMode.finish)
  document.body.toggleAttribute('data-closeup',trialMode&&!!previewMode.focus)
}
showVersion()
const promptInput=$('prompt')
const initialSeed=Number(params.get('seed'))
const startSeed=params.has('seed')&&Number.isInteger(initialSeed)&&initialSeed>=0&&initialSeed<=4294967295?initialSeed:baselineSeed
const randomSeed=()=>crypto.getRandomValues(new Uint16Array(1))[0]
function showEncoderError(){
  $('mode').textContent=trialMode?'BGE 不可用':'仅船名与关键词'
}
const ready=(async()=>{
  let data
  if(!qa){
    try {
      const res=await fetch('./index-vectors.json')
      if(res.ok)data=await res.json()
    }catch{/* Re-encode the catalog locally. */}
  }
  const index=await finder.ready(data)
  $('mode').textContent='本地 BGE'
  return index
})().catch(e=>{
  console.warn('Embedding unavailable',e)
  encoderFailed=true
  showEncoderError()
  return null
})

function list(results,nextSeed=baselineSeed){
  const items=results||filtered().map(card=>({card}))
  group.hidden=!!results
  $('all').hidden=!results
  $('count').textContent=results?'最接近的 '+items.length+' 艘':(group.value?'已筛选 ':'共 ')+items.length+' 艘'
  $('list').replaceChildren(...items.map(({card,alias,cosine})=>{
    const tile=document.createElement('button')
    tile.className='tile'
    tile.dataset.id=card.id
    tile.setAttribute('aria-pressed',String(current?.id===card.id))
    const img=document.createElement('img')
    img.alt=''
    if(!qa)img.src='./ships/'+card.id+'.webp'
    const title=document.createElement('strong'),note=document.createElement('em')
    title.textContent=card.name
    note.textContent=results?alias?'船名命中':cosine!=null?'语义相似度 '+cosine.toFixed(2):'关键词匹配':card.use
    tile.append(img,title,note)
    tile.onclick=()=>{queryRevision++;select(card,nextSeed)}
    return tile
  }))
  $('list').scrollTop=$('list').scrollLeft=0
}
function stats(plan){
  const row=[plan.length.toFixed(1)+' × '+plan.beam.toFixed(1)+' m']
  if(trialMode&&previewMode.bare)row.push('长宽比 '+(plan.length/plan.beam).toFixed(2))
  else{
    row.push(plan.rig.masts.length?plan.rig.masts.length+' 桅':'无桅')
    if(plan.deck.oars)row.push(plan.deck.oars+' 对桨')
    if(plan.deck.guns)row.push(plan.deck.guns+' 层炮列')
  }
  $('stats').textContent=[...row,'种子 '+plan.seed].join('  ·  ')
}
function updateUrl(){
  if(qa)return
  const url=new URL(location.href)
  url.searchParams.delete('loft')
  url.searchParams.delete('ends')
  url.searchParams.delete('decks')
  url.searchParams.delete('rig')
  url.searchParams.delete('ornaments')
  url.searchParams.delete('materials')
  for(const key of Object.keys(defaultFinish))url.searchParams.delete(key)
  url.searchParams.delete('focus')
  url.searchParams.delete('bare')
  url.searchParams.delete('inspect')
  if(trialMode){
    url.searchParams.set('mode','mlp')
    url.searchParams.set('model','v'+modelVersion)
    if(previewMode.loft===2)url.searchParams.set('loft','v2')
    if(previewMode.ends===2)url.searchParams.set('ends','v2')
    if(previewMode.decks===2)url.searchParams.set('decks','v2')
    if(previewMode.rig===2)url.searchParams.set('rig','v2')
    if(previewMode.ornaments===2)url.searchParams.set('ornaments','v2')
    if(previewMode.materials===2){
      url.searchParams.set('materials','v2')
      for(const [key,value] of Object.entries(previewMode.finish))url.searchParams.set(key,value)
    }
    if(previewMode.focus)url.searchParams.set('focus',previewMode.focus)
    if(previewMode.bare)url.searchParams.set('bare','1')
    if(previewMode.inspect)url.searchParams.set('inspect','deck')
    url.searchParams.delete('ship')
    url.searchParams.delete('group')
    // Do not copy private descriptions into address bars and browser history.
    if(url.searchParams.get('prompt')!==result?.text)url.searchParams.delete('prompt')
    if(result)url.searchParams.set('seed',String(result.seed))
  }else{
    url.searchParams.delete('mode')
    url.searchParams.delete('model')
    url.searchParams.delete('prompt')
    if(current){
      url.searchParams.set('ship',current.id)
      url.searchParams.set('seed',String(seed))
    }
    if(group.value)url.searchParams.set('group',group.value)
    else url.searchParams.delete('group')
  }
  history.replaceState(null,'',url)
}
async function comparisonView(view,{bare,inspect,focus}=previewMode){
  if(focus)return focusShip(view,focus,$('framing'))
  // A broadside comparison avoids switching to the stern camera when
  // only one of the two predictions includes a covered rowing bank.
  const a=22*Math.PI/180,e=(inspect?43:bare?27:12)*Math.PI/180
  const vector=view.cam.position.clone().set(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e))
  return view.view('hero',{vector,pan:vector.clone().set(0,0,0)})
}
async function draw(recipe,job,retain=false,mode={}){
  const engine=await studio
  if(job!==revision)return
  const built=await (mode.bare?constructBare:construct)(recipe)
  if(job!==revision){destroy(built.group);return}
  const keep=retain&&engine.view.object
  // Material edits and ornament comparisons share one exact camera, even
  // after manual pan/zoom. Changes in hull proportions can still be refit.
  const detailChange=mode.ornaments!==previewMode.ornaments||mode.materials!==previewMode.materials||mode.finish!==previewMode.finish
  const preserve=keep&&(detailChange&&mode.bare===previewMode.bare?true:'orbit')
  await engine.show(mode.inspect||mode.focus?deckView(built.group):built.group,preserve)
  if(job===revision&&trialMode&&!keep)await comparisonView(engine.view,mode)
  if(job!==revision)return
  rendered=job
  return built.plan
}
async function select(card,nextSeed=baselineSeed){
  const job=++revision
  $('error').textContent=''
  $('export').disabled=true
  try{
    const plan=await draw(compileCard(card,nextSeed),job)
    if(!plan)return
    current=card
    seed=nextSeed
    updateUrl()
    for(const tile of $('list').children)tile.setAttribute('aria-pressed',String(tile.dataset.id===card.id))
    $('name').textContent=card.name
    $('en').textContent=card.en
    $('description').textContent=card.description
    stats(plan)
    $('source').href=card.source
    $('details').disabled=false
    $('source').hidden=false
    $('export').disabled=exporting
    $('shuffle').disabled=false
  }catch(e){if(job===revision)report(e)}
}
async function search(nextSeed=baselineSeed){
  const id=++queryRevision
  const text=$('query').value.trim()
  if(!text){list();return}
  await ready
  if(id!==queryRevision)return
  const results=await finder.search(text)
  if(id!==queryRevision)return
  if(!results.length){list();return}
  group.value=''
  list(results,nextSeed)
  const choice=selection(results)
  if(choice!=='single'){
    $('count').textContent=choice==='multiple'?'提到多种船型，请选一艘查看':'匹配较弱，请手动选择'
    return
  }
  await select(results[0].card,nextSeed)
}
group.onchange=()=>{
  queryRevision++
  $('query').value=''
  list()
  const ships=filtered()
  select(ships.includes(current)?current:ships[0],ships.includes(current)?seed:baselineSeed)
}
$('all').onclick=()=>{group.value='';group.onchange()}
document.querySelector('.search form').onsubmit=e=>{e.preventDefault();search().catch(report)}
$('query').oninput=()=>{queryRevision++;if(!$('query').value.trim())list()}
for(const b of document.querySelectorAll('.examples button'))b.onclick=()=>{
  $('query').value=b.textContent
  search().catch(report)
}
$('shuffle').onclick=()=>trialMode?generate(result.text,randomSeed(),showingRaw):current&&select(current,randomSeed())
async function moveCamera(focus){
  const {view}=await studio
  if(!trialMode)return view.view('hero')
  if(!view.object||rendered!==revision)return
  // Only entering or leaving detail mode changes the display hierarchy.
  // Reuse the prediction and keep the original ship as the GLB source.
  if(!!focus!==!!previewMode.focus)
    return generate(result.text,result.seed,showingRaw,result,modelVersion,{...previewMode,focus})
  previewMode.focus=focus
  showVersion()
  updateUrl()
  await comparisonView(view)
}
$('reset').onclick=()=>moveCamera().catch(report)
for(const button of focusButtons)button.onclick=()=>moveCamera(button.dataset.focus).catch(report)
$('export').onclick=async()=>{
  const name=trialMode?modelFile(modelVersion)+variant()+(showingRaw?'-raw':''):current.id
  const tag=trialMode?result.seed:seed
  const job=revision
  exporting=true
  $('export').disabled=true
  try{
    const {view}=await studio
    if(job!==revision)return
    const glb=await binary(exportSource(view.object))
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([glb],{type:'model/gltf-binary'}))
    a.download=name+'-'+tag+'.glb'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }catch(e){report(e)}finally{
    exporting=false
    if(rendered===revision)$('export').disabled=false
  }
}
const labels='尺度 宽窄 最宽处 底形 吃水 船首 干舷 舷侧 尾型 尾楼 舱楼 首楼 用途 炮层 桨列 圆盾 帆装 桅高 帆宽 桅距 桅倾 艏帆 撞角 首饰 装饰 帆色 船色 徽记 帆边 舷窗 尾灯 尾廊 山花 尾翼'.split(' ')
$('details').onclick=()=>{
  if(!current)return
  const dialog=document.querySelector('dialog')
  dialog.querySelector('h2').textContent=current.name
  const {baseline:p,ranges,context,note,family}=current
  $('context').textContent=familyNames[family]+' · '+context
  $('note').textContent=note||''
  $('limits').textContent='基准 '+p.length+' × '+p.beam+' m　·　船长 '+ranges.length.join('–')+' m　·　长宽比 '+ranges.aspect.map(v=>v.toFixed(2)).join('–')
  $('stations').textContent=p.rig.masts.length?'从船尾起，桅位和桅高按船长百分比标注。\n'+p.rig.masts.map(m=>
    m.x+'%　'+forms[m.sail]+'　桅高 '+m.h+'%　帆宽 '+m.w+'%').join('\n'):'无桅　·　'+p.deck.oars+' 对桨'
  $('recipe').download=current.id+'.json'
  $('recipe').href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(current,null,2))
  dialog.querySelector('dl').replaceChildren(...Object.values(readSlots(current)).map((v,i)=>{
    const pair=document.createElement('div')
    const term=document.createElement('dt'),value=document.createElement('dd')
    term.textContent=labels[i];value.textContent=v
    pair.append(term,value)
    return pair
  }))
  dialog.querySelector('details').open=false
  dialog.showModal()
}

// Derive captions from the constructed ship, even if the network diverges
// from the brief. Repeated sail types read as one group in the comparison.
function rigging({rig}){
  const rows=[]
  for(const {sail} of rig.masts){
    const last=rows.at(-1)
    if(last?.sail===sail)last.count++
    else rows.push({sail,count:1})
  }
  return rows.map(({sail,count})=>forms[sail]+(count>1?' × '+count:'')).join('、')||'无桅'
}
function hullName({rig,deck}){
  const prefix=['无桅','单桅','双桅','三桅','四桅','五桅'][rig.masts.length]
  const role={war:'战船',trade:'商船',scout:'探险船'}[deck.outfit]
  return prefix+(role||(deck.oars?rig.masts.length?'桨帆船':'桨船':rig.masts.length?'帆船':'船体'))
}
function comparison({raw,plan,overrides,seed,fields,version,references=[],inheritance}){
  const kind={exact:'船名命中',alias:'名称匹配',semantic:'语义相近'}
  $('references').textContent=version===1?'仅使用文字描述':
    references.length?'参考 '+references.map(r=>r.name+'（'+kind[r.kind]+'）').join('、'):
    '未找到可靠母版，按描述生成'
  const notes=$('inheritance')
  notes.hidden=version!==3
  if(version===3){
    if(inheritance?.active){
      const {base,changed,borrowed}=inheritance
      const donor=references.find(r=>r.name!==base)
      const summary=['继承 '+base]
      if(changed.length)summary.push('调整 '+changed.join('、'))
      if(borrowed.length)summary.push('借用 '+(donor?donor.name+'的':'')+borrowed.join('、'))
      notes.textContent=summary.join(' · ')
    }else notes.textContent='自由设计 · 沿用 MLP 2 预测'
  }
  const rows=[
    ['船长 × 宽',p=>p.length+' × '+p.beam+' m'],
    ['帆装',rigging],
    ['甲板用途',p=>outfits[p.deck.outfit]],
    ['船桨',p=>p.deck.oars?p.deck.oars+' 对':'无桨'],
    ['舷炮',p=>p.deck.guns?p.deck.guns+' 层':'无炮'],
    ['帆色',p=>p.rig.masts.some(m=>m.sail!=='bare')?p.paint.sail:'—'],
    ['舷板',p=>p.paint.trim]
  ]
  $('predictions').replaceChildren(...rows.map(([label,describe])=>{
    const tr=document.createElement('tr')
    const key=document.createElement('th')
    key.scope='row'
    key.textContent=label
    tr.append(key)
    const values=[describe(raw),describe(plan)]
    for(const value of values){
      const cell=document.createElement('td')
      cell.textContent=value
      if(/^#[a-f0-9]{6}$/i.test(value)){
        cell.className='tone'
        cell.style.setProperty('--tone',value)
      }
      tr.append(cell)
    }
    tr.classList.toggle('changed',values[0]!==values[1])
    return tr
  }))
  $('overrides').textContent=overrides.length?overrides.join(' · '):'明确指令未改变预测造型。'
  const recipe={version,references,inheritance,seed,raw:withLoft(raw,previewMode),plan:withLoft(plan,previewMode),overrides,fields}
  if(previewMode.bare)recipe.bareHull=true
  $('trialRecipe').href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(recipe,null,2))
  $('trialRecipe').download=modelFile(version)+variant()+'-'+seed+'.json'
  $('results').hidden=false
}
async function infer(text,tag,version=1){
  if(!await ready)throw Error('本地 BGE 加载失败，暂时无法试造。请刷新重试，或切换到船型检索。')
  return predict(text,tag,finder,version)
}
function trialBusy(active){
  $('brief').setAttribute('aria-busy',String(active))
  for(const button of document.querySelectorAll('#trial button'))button.disabled=active
  $('trialRecipe').inert=active
  $('finishReset').disabled=active||!result
  for(const input of finishInputs)input.disabled=!result||(active&&!pendingFinish)
  // The bare hull retains the deck choice but has no superstructure to compare.
  for(const [id,key] of viewOptions)$(id).disabled=active||!result||(key==='decks'&&previewMode.bare)
  $('deckChoice').title=previewMode.bare?'切换到整船后可对比甲板、艏楼和艉楼':''
  $('inspectDeck').hidden=previewMode.bare
  $('inspectDeck').disabled=active||!result
  $('inspectDeck').textContent=previewMode.inspect?'恢复帆装':'俯看甲板'
  $('focusControls').hidden=previewMode.bare||previewMode.inspect
  for(const button of focusButtons)button.disabled=active||!result
  $('shuffle').disabled=$('compare').disabled=active||!result
  $('export').disabled=exporting||active||!result
}
async function generate(text,tag,raw=false,cached,version=modelVersion,mode=previewMode){
  if(!text){promptInput.focus();return}
  const job=++revision
  trialBusy(true)
  $('error').textContent=''
  $('progress').textContent=cached?'正在建模…':'正在预测…'
  try{
    const next=cached||{text,seed:tag,...await infer(text,tag,version)}
    if(job!==revision)return
    $('progress').textContent=mode.finish!==previewMode.finish?'正在更新材质…':'正在建模…'
    const recipe=withLoft(raw?next.raw:next.plan,mode)
    const keep=result?.text===text&&result.seed===tag&&mode.inspect===previewMode.inspect&&mode.focus===previewMode.focus
    const plan=await draw(recipe,job,keep,mode)
    if(!plan)return
    result=next
    modelVersion=next.version
    previewMode=mode
    showVersion()
    showingRaw=raw
    comparison(next)
    $('viewRaw').setAttribute('aria-pressed',String(raw))
    $('viewFinal').setAttribute('aria-pressed',String(!raw))
    $('en').textContent=modelButtons[modelVersion-1].textContent+'   /   '+(raw?'原始预测':'最终成品')
    $('name').textContent=mode.bare?'裸船体':hullName(plan)
    stats(plan)
    $('description').textContent=text
    $('progress').textContent=Number.isFinite(next.ms)?'预测 '+Math.round(next.ms)+' ms':'已生成'
    updateUrl()
  }catch(e){
    if(job===revision){
      if(!result)$('name').textContent='暂时无法试造'
      $('progress').textContent=result?'保留上次结果':'生成失败'
      report(e)
    }
  }finally{
    if(job===revision){
      if(mode.finish!==previewMode.finish)showFinish(previewMode.finish)
      trialBusy(false)
    }
  }
}
// Show the numeric change synchronously. Only submit the last value after
// a drag or burst of keyboard edits, using the current prediction and seed.
function queueFinish(){
  pendingFinish=Object.fromEntries(finishInputs.map(input=>[input.id,input.valueAsNumber]))
  clearTimeout(finishTimer)
  trialBusy(true)
  finishTimer=setTimeout(function apply(){
    if(finishInputs.some(input=>input.matches(':active'))){
      finishTimer=setTimeout(apply,80)
      return
    }
    const finish=pendingFinish
    pendingFinish=null
    if(finishInputs.every(input=>finish[input.id]===previewMode.finish[input.id]))return trialBusy(false)
    generate(result.text,result.seed,showingRaw,result,modelVersion,{...previewMode,finish})
  },135)
}
for(const input of finishInputs)input.oninput=()=>{
  input.nextElementSibling.value=input.value
  queueFinish()
}
$('finishReset').onclick=()=>{
  showFinish(defaultFinish)
  queueFinish()
}
const samples=[...document.querySelectorAll('#samples button')]
modelButtons.forEach((button,i)=>{
  button.onclick=()=>{
    if(modelVersion===i+1)return
    generate(promptInput.value.trim(),result?.seed??startSeed,showingRaw,null,i+1)
  }
})
for(const b of samples)b.onclick=()=>{
  promptInput.value=b.dataset.prompt
  generate(promptInput.value,startSeed)
}
$('brief').onsubmit=e=>{
  e.preventDefault()
  generate(promptInput.value.trim(),startSeed)
}
promptInput.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!$('generate').disabled){
    e.preventDefault()
    $('brief').requestSubmit()
  }
}
for(const [id,raw] of [['viewRaw',true],['viewFinal',false]]){
  $(id).onclick=()=>{if(raw!==showingRaw)generate(result.text,result.seed,raw,result)}
}
// Compare the same recipe even when a different prompt is being composed.
// Geometry switches reuse the current prediction and preserve the orbit.
for(const [id,key,value] of viewOptions){
  $(id).onclick=()=>{
    // A rig comparison needs the whole ship. Carvings are visible in the
    // deck inspection too, but require leaving bare mode.
    const restore=key==='rig'&&(previewMode.bare||previewMode.inspect||previewMode.focus)||key==='ornaments'&&previewMode.bare
    if(!result||previewMode[key]===value&&!restore)return
    const mode={...previewMode,[key]:value}
    if(restore){mode.bare=mode.inspect=false;mode.focus=undefined}
    if(mode.bare){mode.inspect=false;mode.focus=undefined}
    generate(result.text,result.seed,showingRaw,result,modelVersion,mode)
  }
}
$('inspectDeck').onclick=()=>generate(result.text,result.seed,showingRaw,result,modelVersion,
  {...previewMode,inspect:!previewMode.inspect,focus:undefined})
async function activate(mlp,compare=false){
  const job=++revision
  queryRevision++
  clearTimeout(finishTimer)
  pendingFinish=null
  trialMode=mlp
  document.body.toggleAttribute('data-mlp',mlp)
  $('section').textContent=mlp?'MLP 试造':'船型图鉴'
  document.title=$('section').textContent+' · SailForge'
  $('atlasMode').setAttribute('aria-pressed',String(!mlp))
  $('mlpMode').setAttribute('aria-pressed',String(mlp))
  $('trial').hidden=$('trialFoot').hidden=$('compare').hidden=$('loftControls').hidden=!mlp
  $('atlasFoot').hidden=$('details').hidden=mlp
  $('inspectDeck').hidden=!mlp||previewMode.bare
  $('focusControls').hidden=!mlp||previewMode.bare||previewMode.inspect
  showVersion()
  $('export').disabled=$('compare').disabled=$('details').disabled=$('shuffle').disabled=true
  $('source').hidden=true
  for(const id of ['en','stats','description','error'])$(id).textContent=''
  $('name').textContent=compare?'请选择一艘母版':'正在准备船坞'
  document.querySelector('aside').scrollTop=0
  if(mlp)trialBusy(true)
  if(encoderFailed)showEncoderError()
  const {view}=await studio
  if(job!==revision)return
  if(view.object)view.clearShip()
  if(mlp){
    const sample=modelVersion===3?$('samples').querySelector('[data-edit-default]'):samples[0]
    const text=$('query').value.trim()||promptInput.value.trim()||params.get('prompt')?.slice(0,320).trim()||sample.dataset.prompt
    promptInput.value=text
    const saved=result?.text===text?result:null
    result=saved
    $('results').hidden=!saved
    await generate(text,saved?.seed??startSeed,false,saved)
  }else if(compare){
    current=null
    group.value=''
    $('query').value=result.text
    updateUrl()
    await search(result.seed)
  }else{
    $('query').value=''
    list()
    const initial=filtered()
    await select(current||initial.find(c=>c.id===params.get('ship'))||initial[0],current?seed:startSeed)
  }
}
$('atlasMode').onclick=()=>{if(trialMode)activate(false).catch(report)}
$('mlpMode').onclick=()=>{if(!trialMode)activate(true).catch(report)}
$('compare').onclick=()=>activate(false,true).catch(report)
if(qa){
  globalThis.atlasQA={cards,ready,studio,construct,constructBare,inferHull,draftSections,binary,destroy,compileCard,select,selection,search:finder.search,predict:infer}
}else activate(params.get('mode')==='mlp').catch(report)
