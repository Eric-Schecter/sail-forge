import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {names,forms,plain,brief,normalize,clip} from './schema.js'
import {icon} from './icons.js'
import {design,examples} from './ideas.js'
import {parse} from './brief.js'
import {measure,pixels} from './vision.js'
import {interpret,unload,connectFolder,folderReady} from './qwen.js'
import {construct,binary,destroy} from './build.js'
import {preview} from './view.js'
import {display,bind} from './controls.js'
const $=id=>document.getElementById(id)
const $$=q=>[...document.querySelectorAll(q)]
const query=new URLSearchParams(location.search)
const local=query.has('local')&&location.hostname==='127.0.0.1'
const labels={size:'尺寸',hull:'船体',rig:'桅帆',deck:'甲板',paint:'配色'}
const locks={}
const samples=examples
const first='一艘远洋护卫舰，深蓝舷墙，金色雕花，主帆上有罗盘徽记。'
const id=i=>String(i+1).padStart(2,'0')
const sleepFrame=()=>new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)))
const rand=()=>crypto.getRandomValues(new Uint32Array(1))[0]
const randomItem=arr=>arr[rand()%arr.length]
let originalImage,reference,sourceCanvas,flipped=false
let bank=[],current=plain(),selected=0,history=[],future=[],dirty=false
let running=false,activePose='hero',toastTimer,shown,queue,working=false,lastInterpret,requestId=0
let derived=false,generated=false
const nameFor=p=>{
  const main=p.rig.masts.reduce((a,b)=>a&&a.h>b.h?a:b,null)
  const rig=main?.sail
  const n=p.rig.masts.length
  const count=['无','单','双','三','四','五'][n]+'桅'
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
  toast('操作未完成，请查看侧栏提示')
}
for(const el of $$('[data-i]'))el.innerHTML=icon(el.dataset.i)
if(local){
  const m=document.createElement('option')
  m.value='local';m.textContent='本地 Qwen 3.5 · 0.8B'
  $('source').prepend(m)
  $('source').value='local'
}
function modelNote(){
  const source=$('source').value
  $('siteFolder').hidden=source!=='folder'
  $('disclosure').textContent=source==='folder'?'选择 Qwen3.5-0.8B-ONNX-OPT 目录。仅在本机读取匹配的模型文件，不会上传。':source==='light'?'本机识别常用造船描述与侧视图，CVAE 生成型线。图片不上传。':source==='local'?'使用电脑中已下载的权重，图文在浏览器内处理。首次加载稍慢。':'首次生成会下载约 808 MB 权重，浏览器会尝试缓存。图片和文字只在本机处理。'
}
modelNote()
$('source').onchange=()=>{modelNote();lastInterpret=null;unload().catch(()=>{})}
$('folder').onchange=()=>{
  try{
    if(!$('folder').files.length)return
    connectFolder($('folder').files)
    unload().catch(()=>{});lastInterpret=null
    $('siteFolder').querySelector('span').textContent='权重目录已就绪 · 重新选择'
    $('message').textContent=''
  }catch(e){showError(e)}
  finally{$('folder').value=''}
}
const {view,show,portrait}=preview($('viewer'))
function refresh(){
  $('export').disabled=!shown||running||working
  $('save').disabled=$('export').disabled
  $('undo').disabled=!history.length||running
  $('redo').disabled=!future.length||running
  $('go').disabled=$('more').disabled=$('random').disabled=running
  for(const el of $$('[data-lock]'))el.disabled=running
  for(const el of $$('[data-card]'))el.disabled=running
  for(const el of $$('[data-tab],#source,#prompt,#seed,#read,#photo,#folder,#flip,#sample,#clear,#remove,#unlock,.chips button'))el.disabled=running
  $('controls').inert=running
  $('revert').disabled=running||!bank[selected]
  $('go').querySelector('span').textContent=running?'正在设计…':'生成 3 个方案'
}
function busy(v){$('wait').hidden=!v;$('wait').textContent=v??''}
function remember(old=current){
  if(!history.length||JSON.stringify(old)!==JSON.stringify(history.at(-1)))history.push(structuredClone(old))
  if(history.length>65)history.shift()
  future=[]
}
function setHeading(plan,stats){
  $('title').textContent=nameFor(plan)
  $('plateid').textContent='DESIGN   /   '+(selected<0?'OPEN':id(selected))+(dirty?'  •  已调整':'')
  $('spec').textContent=brief(plan).join(' · ')
  $('quality').textContent='CVAE · '+stats.backend+'   /   '+stats.triangles.toLocaleString('en-US')+' 三角面　'+Math.round(stats.build)+' ms'
  $$('[data-card]').forEach((el,i)=>el.classList.toggle('on',i===selected))
}
function present(ship,preserve=false){
  shown=ship
  show(ship.group,preserve)
  setHeading(ship.plan,ship.stats)
}
function controls(keep=true){
  const open=$$('#controls details[open]').map(d=>d.dataset.group)
  display($('controls'),current,keep&&open.length?open:['hull'])
}
function update(p,{preserve=true,manual=true,redraw=true}={}){
  current=normalize(p)
  dirty=manual
  if(redraw)controls()
  const ticket=++requestId
  queue={p:current,preserve,ticket}
  if(!working)drain()
}
async function drain(){
  working=true;refresh()
  try{
    while(queue){
      const req=queue;queue=null
      const ship=await construct(req.p)
      if(req.ticket!==requestId)destroy(ship.group)
      else present(ship,req.preserve)
    }
  }catch(e){showError(e)}
  finally{working=false;refresh()}
}
bind($('controls'),()=>current,(p,old,key)=>{
  remember(old||current)
  update(p,{redraw:false,preserve:!['length','beam','rig.masts'].includes(key)})
})
function restore(from,to){
  if(!from.length||running)return
  to.push(current)
  const prior=from.pop()
  selected=bank.findIndex(x=>JSON.stringify(x.p)===JSON.stringify(prior))
  update(prior,{manual:selected<0,preserve:false})
}
$('undo').onclick=()=>restore(history,future)
$('redo').onclick=()=>restore(future,history)
$('revert').onclick=()=>{if(bank[selected])choose(selected)}
function choose(index) {
  if(running)return
  const next=bank[index]
  if(!next)return
  remember()
  selected=index
  update(next.p,{preserve:false,manual:false})
  $('why').textContent=next.why
  $('result').hidden=false
}
function paintCards(){
  $('lineup').replaceChildren()
  bank.forEach(({p,image},i)=>{
    const spec=brief(p)
    const el=document.createElement('button')
    el.className='card'+(i===selected?' on':'')
    el.dataset.card=i
    el.innerHTML='<em>'+id(i)+'</em><img alt=""><div><strong>'+nameFor(p)+'</strong><p>'+spec[1]+' · '+spec[2]+'</p><small>'+spec[0]+'</small></div>'
    el.querySelector('img').src=image
    el.onclick=()=>choose(i)
    $('lineup').append(el)
  })
  $('counter').textContent=' / '+String(bank.length).padStart(2,'0')
}
function selectTab(key){
  $$('[data-tab]').forEach(b=>b.classList.toggle('on',b.dataset.tab===key))
  for(const k of ['dream','detail'])$(k).hidden=k!==key
  $('sidebar').scrollTop=0
}
for(const b of $$('[data-tab]'))b.onclick=()=>selectTab(b.dataset.tab)
function pose(key){
  activePose=key
  view.view(key)
  $$('[data-angle]').forEach(b=>b.classList.toggle('on',b.dataset.angle===key))
}
for(const b of $$('[data-angle]'))b.onclick=()=>pose(b.dataset.angle)
$('in').onclick=()=>view.zoom(.79)
$('out').onclick=()=>view.zoom(1.23)
$('fit').onclick=()=>pose(activePose)
view.orbit.addEventListener('start',()=>$$('[data-angle]').forEach(b=>b.classList.remove('on')))
function setPrompt(value){
  $('prompt').value=value
  highlight()
}
function highlight(){
  $$('#examples button').forEach((b,i)=>b.classList.toggle('on',samples[i][1]===$('prompt').value))
}
$('prompt').oninput=highlight
$('clear').onclick=()=>{setPrompt('');$('prompt').focus()}
samples.forEach(([key,value])=>{
  const b=document.createElement('button')
  b.textContent=key
  b.onclick=()=>{setPrompt(value);$('prompt').focus()}
  $('examples').append(b)
})
function showLocks(){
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

function updateReference(){
  reference=null;sourceCanvas=null;lastInterpret=null
  $('ref').hidden=!originalImage
  $('drop').hidden=!!originalImage
  if(!originalImage)return
  const img=pixels(originalImage,flipped)
  sourceCanvas=img
  const m=measure(img)
  reference=m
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
    details.forEach(p=>{
      draw([[p.x,p.railAt],[p.x1,p.tip]],'#18e2bd')
      c.fillStyle='#037765'
      c.beginPath();c.arc(p.x1,p.tip,5,0,Math.PI*2);c.fill()
    })
    $('recognition').textContent='测得 '+m.masts.length+' 桅 · '+m.masts.map(o=>forms[o.sail]).join('、')+'。点击图片查看标注。'
  }else $('recognition').textContent=m.reason
  $('refbig').src=$('overlay').src=display.toDataURL('image/png')
}
async function useFile(file){
  if(!file||running)return
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024**2)throw Error('请使用 20 MB 以内的 JPG、PNG 或 WebP 图片。')
  const img=await createImageBitmap(file)
  if(img.width*img.height>44e6){img.close();throw Error('图片过大，请缩小到 4400 万像素以内。')}
  originalImage?.close?.()
  originalImage=img;flipped=false
  if($('prompt').value===first)setPrompt('')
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
  $('drop').classList.toggle('drag',type==='dragover')
  if(type==='drop'&&!running){
    const f=ev.dataTransfer.files[0]
    if(f?.name.match(/\.(glb|json)$/i))openPlan(f).catch(showError)
    else {selectTab('dream');useFile(f).catch(showError)}
  }
})
document.addEventListener('paste',ev=>{
  const f=ev.clipboardData.files[0]
  if(f&&f.type.startsWith('image/')){ev.preventDefault();selectTab('dream');useFile(f).catch(showError)}
})
function diagnostics(prompt,scene,engine,recognition,intent){
  const {plan:p,stats}=scene
  const d=p.deck
  const lines=[engine+' · '+names[p.type]+'型线。']
  if(intent)lines.push('推断用途为'+intent.name+'。')
  const mastStr=p.rig.masts.map(m=>forms[m.sail]).join('、')
  const marks=parse(prompt)
  if(recognition?.valid)lines.push('侧视图测得 '+recognition.masts.length+' 桅，船宽为估算。')
  if(mastStr)lines.push('从尾到首依次为'+mastStr+'。')
  if(d.gallery&&d.gallery!==stats.levels)lines.push('尾楼较低，尾廊采用 '+stats.levels+' 层窗。')
  if(marks.masts!==undefined&&marks.masts!==p.rig.masts.length||marks.guns!==undefined&&marks.guns!==p.deck.guns||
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
  gap+=.5*Math.abs(a.deck.guns-b.deck.guns)+1.8*Math.abs(a.rig.masts.length-b.rig.masts.length)
  for(let i=0;i<Math.min(a.rig.masts.length,b.rig.masts.length);i++){
    const x=a.rig.masts[i],y=b.rig.masts[i]
    gap+=(x.sail===y.sail?0:.68)+Math.abs(x.h-y.h)*.018+Math.abs(x.x-y.x)*.021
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

async function generate({initial=false,shuffle=false}={}){
  if(running)return
  if(!initial&&locks.hull&&locks.deck&&locks.rig&&locks.paint){
    toast('所有部件均已保留，请先解除一项');return
  }
  let prompt=$('prompt').value.trim()
  if(!prompt&&!originalImage){
    setPrompt(randomItem(examples)[1])
    prompt=$('prompt').value
  }
  if(shuffle)$('seed').value=rand()
  const seed=clip(Math.round(Number($('seed').value))||0,0,4294967295)
  $('seed').value=seed
  $('message').textContent=''
  const scope=initial?'light':$('source').value
  if(scope==='folder'&&!folderReady()){
    toast('先选择权重目录，或切换到本机轻量模型')
    return
  }
  if(scope==='light'&&reference&&!reference.valid){
    $('message').textContent=reference.reason+' 也可以移除图片后用文字生成。'
    toast('这张图未识别出可靠的侧面轮廓')
    return
  }
  const t0=performance.now()
  running=true
  refresh()
  busy(initial?'唤醒造船所…':'读取设计要求…')
  const builds=[]
  const staged=[]
  try{
    while(working)await sleepFrame()
    let answer='',engine='轻量模型',intent
    if(scope!=='light'){
      try{
        if(!lastInterpret||lastInterpret.prompt!==prompt||lastInterpret.source!==scope){
          const raw=await interpret({prompt,image:sourceCanvas,source:scope,report:busy})
          lastInterpret={...raw,source:scope,prompt}
        }
        answer=lastInterpret.answer
        intent=lastInterpret.intent
        engine='Qwen 3.5 + CVAE'
      }catch(e){
        console.warn('Qwen unavailable',e)
        if(reference&&!reference.valid)throw Error('图文模型未能运行，且图片无法提取轮廓。请换一张清晰侧视图。')
        $('message').textContent='Qwen 加载失败，已用本机轻量模型生成。'+e.message.slice(0,105)
        toast('Qwen 未就绪，本次使用本机轻量模型')
      }
    }
    if(reference?.valid)engine+=' + 图像测量'
    else if(reference)engine+=' · 仅图文推断'
    const choices=diverse({prompt,answer,intent,seed,reference,locks,current})
    for(const [index,p] of choices.entries()){
      busy('建造候选船　'+(index+1)+' / '+choices.length)
      const ship=await construct(p)
      builds.push(ship)
      const why=diagnostics(prompt,ship,engine,reference,intent)
      staged.push({p,image:portrait(ship.group),why})
      if(index>0)destroy(ship.group)
    }
    if(!initial)remember()
    selected=0;bank=staged;dirty=false
    current=bank[selected].p
    present(builds[0])
    paintCards()
    controls()
    $('result').hidden=false
    $('why').textContent=bank[0].why
    generated=true
    derived={elapsed:performance.now()-t0,engine,answer,intent,load:lastInterpret?.loadMs,ms:lastInterpret?.ms}
    const seconds=(derived.elapsed/1000).toFixed(2)
    if(!initial){
      const status=engine+' · 3 个方案 · '+seconds+' 秒'
      if(!$('message').textContent)toast(status)
      if(innerWidth<=850)$('bench').scrollIntoView({behavior:'smooth',block:'start'})
      else if($('detail').hidden===false)selectTab('dream')
    }
  }catch(e){
    if(builds[0]&&builds[0]!==shown)destroy(builds[0].group)
    showError(e)
  }finally{running=false;busy();refresh()}
}
$('go').onclick=()=>generate()
$('more').onclick=()=>generate({shuffle:true})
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
$('save').onclick=()=>save(new Blob([JSON.stringify(current,null,2)],{type:'application/json'}),'SailForge-'+current.seed+'.json')
$('export').onclick=async()=>{
  if(running||working||!shown)return
  running=true;refresh();busy('封装模型与纹理…')
  try{
    const bytes=await binary(shown.group)
    save(new Blob([bytes],{type:'model/gltf-binary'}),'SailForge-'+current.seed+'.glb')
    toast('GLB 已导出，包含纹理和可编辑参数')
  }catch(e){showError(e)}
  finally{running=false;refresh();busy()}
}
async function openPlan(file){
  if(!file||running)return
  if(file.size>30*1024**2)throw Error('文件太大，请打开本版导出的图纸或 GLB。')
  let raw
  if(file.name.toLowerCase().endsWith('.glb')){
    const head=new DataView(await file.slice(0,20).arrayBuffer())
    const length=head.getUint32(12,true)
    if(head.getUint32(0,true)!==0x46546c67||length>2**21||length+20>file.size||head.getUint32(16,true)!==0x4e4f534a)throw Error('无法读取 GLB 的图纸。')
    const json=JSON.parse(await file.slice(20,20+length).text())
    raw=json.nodes?.find(node=>node.extras?.pelagos)?.extras.pelagos
  }else{
    if(file.size>100000)throw Error('请打开本版保存的 JSON 图纸。')
    raw=JSON.parse(await file.text())
  }
  if(raw?.v!==2||!raw.hull||!raw.rig||!raw.deck||!raw.paint||!Array.isArray(raw.rig.masts))throw Error('请选择自由设计版导出的 GLB 或图纸文件。')
  remember()
  selected=-1
  update(raw,{preserve:false,manual:false})
  $('result').hidden=true
  selectTab('detail')
  toast('已按保存的参数重建船只')
}
$('read').onchange=()=>{openPlan($('read').files[0]).catch(showError);$('read').value=''}
document.addEventListener('keydown',ev=>{
  if((ev.ctrlKey||ev.metaKey)&&ev.key==='Enter'){ev.preventDefault();generate()}
  if(ev.target.matches('input,textarea,select'))return
  if(ev.ctrlKey||ev.metaKey){
    if(ev.key.toLowerCase()==='z'){ev.preventDefault();$(ev.shiftKey?'redo':'undo').click()}
    if(ev.key.toLowerCase()==='y'){ev.preventDefault();$('redo').click()}
  }
})
setPrompt(first)
generate({initial:true})
if(query.has('qa')){
  window.shipQA={
    ready:()=>generated&&!working&&!running,
    get ship(){return shown},get result(){return derived},get choices(){return bank.map(b=>b.p)},
    get input(){return reference},view,generate,choose,update,design,pose,
    reload:async bytes=>{const asset=await new GLTFLoader().parseAsync(bytes,'');show(asset.scene);return asset.scene.name},
    bytes:()=>binary(shown.group)
  }
}
