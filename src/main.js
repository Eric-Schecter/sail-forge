import { studio } from './studio.js'
import { buildShip,binary,families,destroy } from './generator.js'
import { paints } from './paint.js'

const $=id=>document.getElementById(id)
const all=selector=>Array.from(document.querySelectorAll(selector))
const paths={
  cube:'M12 2 2.8 7v10L12 22l9.2-5V7ZM3 7l9 5 9-5m-9 5v10',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  reset:'M4 5v6h6M4.5 10A8.5 8.5 0 1 1 5 16',
  plus:'M5 12h14m-7-7v14',minus:'M5 12h14',
  expand:'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',
  mouse:'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0ZM12 6v4',
  dice:'M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3ZM7.5 7.5h.5m8 0h.5M12 12h.5m-5 4h.5m8 0h.5',
  check:'M5 12l4 4L19 6'
}
function icon(key) {
  return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(key==='dice'?2:1.7)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>'
}
for (const el of all('[data-icon]'))el.innerHTML=icon(el.dataset.icon)
function silhouette(type){
  const hull=type==='galleon'?'M6 38L20 39 22 44 54 44 59 41 71 41 82 35 69 48Q68 55 58 56L20 56Q9 55 6 38':'M6 42L17 42 23 46 59 46 76 41Q69 55 60 56L19 56Q10 55 6 42'
  let canvas='<path d="'+hull+'"/>'
  const masts=type==='caravel'?[[23,13,0],[48,3,0]]:type==='fluyt'?[[18,19,0],[38,6,2],[58,14,2]]:[[15,17,0],[35,2,3],[59,8,3]]
  for (const [x,y,n] of masts){
    canvas+='<path d="M'+x+' '+y+'v45h1V'+y+'l10 1-10 2Z"/>'
    if(!n){
      canvas+='<path transform="translate('+x+' '+y+')" d="M-10 5Q-6 14-11 '+(39-y)+'L11 '+(41-y)+'Z"/>'
    } else for(let j=0;j<n;j++){
      const span=6+j*(n===3?2:3),h=(37-y)/n
      canvas+='<path transform="translate('+x+' '+(y+5+j*h)+') scale('+span+' '+(h-1)+')" d="M-0.83 0H.82Q1.22 .5 1 1Q0 .8 -1 1Q-1.2 .5 -.83 0"/>'
    }
  }
  return '<svg viewBox="0 0 84 60" fill="currentColor">'+canvas+'</svg>'
}
const preset=type=>({type,...families[type],mode:'free'})
let params=preset('galleon'), revision=0,ready=-1,timer,active,busy=false
for(const [type,{name}] of Object.entries(families)){
  const b=document.createElement('button')
  b.dataset.type=type;b.innerHTML=silhouette(type)+name
  $('types').append(b)
  b.onclick=()=>{params=preset(type); refresh()}
}
paints.forEach(([name,m,ink,w],index)=>{
  const b=document.createElement('button')
  b.title=name;b.setAttribute('aria-label',name)
  b.style.background='linear-gradient(135deg,'+m+' 48%,#ecc483 49% 55%,'+w+' 56%)'
  b.onclick=()=>{params.paint=index;refresh()}
  $('swatches').append(b)
})
let app
function notify(text=''){
  $('notice').hidden=!text
  $('notice').textContent=text
}
function select(attribute,value) {
  for(const b of all('[data-'+attribute+']')) b.setAttribute('aria-pressed',String(b.dataset[attribute]===value))
}
function updateFields(){
  const {type,length,beam,rig,paint,seed,mode}=params
  select('type',type);select('rig',rig)
  all('#swatches button').forEach((b,i)=>{
    b.setAttribute('aria-pressed',String(i===paint));b.innerHTML=i===paint?icon('check'):''
  })
  $('color').textContent=paints[paint][0]
  $('seed').value=seed;$('mode').value=mode
  $('beam').min=Math.max(5,Math.ceil(length/5*10)/10)
  $('beam').max=Math.min(15,Math.floor(length/2.8*10)/10)
  params.beam=Math.min(+$('beam').max,Math.max(+$('beam').min,beam))
  for(const key of ['length','beam']){
    const el=$(key)
    el.value=params[key]
    el.style.setProperty('--fill',(el.value-el.min)/(el.max-el.min)*100+'%')
    $(key==='length'?'len':'wid').textContent=params[key].toFixed(1)+' m'
  }
}
async function generate(number){
  const options={...params}
  try{
    const ship=await buildShip(options)
    if(number!==revision){destroy(ship.group);return}
    app.show(ship.group)
    active=ship
    ready=number
    const s=ship.stats
    $('identifier').textContent=families[params.type].english
    $('name').textContent=families[params.type].name
    $('summary').textContent=s.masts+' 桅  ·  '+s.sails+' 帆  ·  '+params.length.toFixed(1)+' m'
    $('device').lastElementChild.textContent='AI · '+s.backend
    $('device').title='本地条件变分自编码器生成船体型线，帆装与索具按参数构建。模型推理 '+s.inference.toFixed(1)+' ms'
    $('metrics').textContent=s.triangles.toLocaleString('en-US')+' 三角面　/　生成 '+Math.round(s.build)+' ms'
    $('export').disabled=busy
    notify()
    return s
  }catch(err){
    console.error(err);notify('生成失败，请重试或重置船型')
    throw err
  }
}
function refresh(delay=0){
  updateFields()
  $('export').disabled=true
  const number=++revision
  clearTimeout(timer)
  if(delay)timer=setTimeout(()=>generate(number),delay)
  else return generate(number)
}
for(const k of ['length','beam'])$(k).oninput=e=>{params[k]=Number(e.target.value);refresh(95)}
$('seed').onchange=()=>{
  params.seed=Math.min(4294967295,Math.max(0,Math.floor(Number($('seed').value))))
  refresh()
}
$('mode').onchange=()=>{params.mode=$('mode').value;refresh()}
for(const b of all('[data-rig]'))b.onclick=()=>{params.rig=b.dataset.rig;refresh()}
$('reset').onclick=()=>{params=preset(params.type);setView('hero');refresh()}
$('shuffle').onclick=()=>{
  const pick=n=>Math.floor(Math.random()*n)
  const type=Object.keys(families)[pick(3)],seed=crypto.getRandomValues(new Uint32Array(1))[0]
  const base=preset(type)
  const length=Math.round((.83+Math.random()*.4)*base.length*2)/2
  params={...base,seed,length,mode:params.mode,beam:+(length/(2.88+Math.random()*1.44)).toFixed(1),
    rig:pick(4)?base.rig:['lateen','mixed','full'][pick(3)],paint:pick(paints.length)}
  refresh()
}
function setView(angle){
  app.view(angle);select('angle',angle)
}
for(const b of all('[data-angle]'))b.onclick=()=>setView(b.dataset.angle)
$('minus').onclick=()=>app.zoom(1.21)
$('plus').onclick=()=>app.zoom(1/1.21)
$('expand').onclick=async()=>{
  if(document.fullscreenElement)await document.exitFullscreen()
  else await document.querySelector('.stage').requestFullscreen()
}
$('export').onclick=async()=>{
  busy=true;$('export').disabled=true
  const label=$('export').innerHTML
  $('export').textContent='导出中…'
  try{
    const group=active.group
    const data=await binary(group)
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([data],{type:'model/gltf-binary'}))
    link.download=group.name.replace(' ','-')+'.glb';link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }catch(error){
    console.error(error);notify('GLB 导出失败，请重试')
  }finally{
    busy=false
    $('export').innerHTML=label
    $('export').disabled=ready!==revision
  }
}
try{
  app=studio($('viewer'))
  app.orbit.addEventListener('start',()=>select('angle',''))
  select('angle','hero')
  refresh()
  if(new URLSearchParams(location.search).has('qa')) {
    window.shipTest={app,preset,generate:o=>{params={...preset(o.type),...o};return refresh()},get current(){return active},setView,binary:()=>binary(active.group),
      async reload(bytes){
        const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js')
        const {scene}=await new GLTFLoader().parseAsync(bytes,'')
        scene.traverse(m=>{if(m.isMesh)m.castShadow=m.receiveShadow=true})
        app.show(scene)
      }}
  }
}catch(err){
  notify('预览需要 WebGL 2，请启用浏览器硬件加速')
  console.error(err)
}
