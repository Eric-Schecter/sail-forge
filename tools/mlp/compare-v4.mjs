// Capture the text-only Pages build at PORT. Run --before while V3 is still
// available, then --after on V4. Add --render to reuse the validated exports,
// or --fast for stills when the full construction animation has been tested.
import assert from 'node:assert/strict'
import {cpSync,existsSync,lstatSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,sep} from 'node:path'
import {chromium} from 'playwright-core'
import {validateBytes} from 'gltf-validator'
import {createCanvas,loadImage} from '@napi-rs/canvas'

const flags=['--before','--after'].filter(f=>process.argv.includes(f))
assert.equal(flags.length,1,'Select one of --before or --after')
const after=flags[0]==='--after',tag=after?'v4':'v3',seed=311
const prompts=[
  ['royal','皇家加莱船，霸气些'],
  ['fortress','西班牙盖伦，像一座海上移动堡垒，令人望而生畏'],
  ['merchant','荷兰商船，包铜船底，旧得满是风霜，青铜装饰'],
  ['steel','皇家加莱船，钢铁装甲，霸气些'],
  ['viking','维京长船，黑檀木船身，银质装饰，神秘冷峻']
]
const out='research/mlp/v4/visual',site=resolve(out,'v3-site')
mkdirSync(out,{recursive:true})
if(!after&&!existsSync(site)){
  assert(existsSync('dist/pages/ship-mlp-v3.json')&&!existsSync('dist/pages/ship-mlp-v4.json'))
  cpSync('dist/pages',site,{recursive:true,errorOnExist:true,force:false,
    filter:path=>!path.endsWith('.lab')&&!lstatSync(path).isSymbolicLink()})
}
const origin='http://127.0.0.1:'+(process.env.PORT||5201)
const file=(name,version=tag)=>out+'/'+version+'-'+name
const save=(key,value)=>writeFileSync(file(key+'.json'),JSON.stringify(value,null,2)+'\n')
const versions=after?['v3','v4']:['v3']
const exportsMap=new Map()
for(const [id] of prompts)for(const ver of versions)exportsMap.set('/compare/'+ver+'-'+id+'.glb',file(id+'.glb',ver))

async function generate(page,id,prompt){
  await page.fill('#prompt',prompt)
  const fast=process.argv.includes('--fast')
  await page.evaluate(async({seed,fast})=>{
    document.getElementById('seed').value=String(seed)
    const qa=window.shipQA
    // Only skip the cinematic once the actual final mesh is available.
    const timer=fast&&setInterval(()=>{
      const yard=qa.view.study?.yard
      if(yard?.final)yard.skip=true
    },40)
    try{await qa.generate({rebuild:true,shuffle:false})}
    finally{if(timer)clearInterval(timer)}
  },{seed,fast})
  const info=await page.evaluate(()=>{
    const {ship,result,view}=window.shipQA
    return {reading:result.readings[0],plan:ship.plan,triangles:ship.stats.triangles,buildMs:ship.stats.build,
      construction:result.construction,atSea:view.atSea,seed:+document.getElementById('seed').value}
  })
  save(id+'-design',{prompt,...info})
  assert.equal(info.seed,seed)
  assert.equal(info.plan.seed,seed)
  assert.deepEqual(info.reading.plan,info.plan)
  assert.equal(info.construction.length,1)
  if(!fast)assert(!info.construction[0].skipped)
  assert(info.atSea)
  console.log(tag,id,info.reading.network,info.plan.length,info.plan.beam,info.plan.armor)
  const [download]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>document.getElementById('export').click())])
  await download.saveAs(file(id+'.glb'))
}
async function validate(id,prompt,version){
  const {plan,reading,prompt:text}=JSON.parse(readFileSync(file(id+'-design.json',version),'utf8'))
  assert.equal(text,prompt)
  assert.equal(plan.seed,seed)
  assert.equal(reading.version,Number(version.slice(1)))
  const bytes=readFileSync(file(id+'.glb',version))
  const report=await validateBytes(new Uint8Array(bytes),{maxIssues:40})
  if(version===tag)save(id+'-validation',report)
  assert.equal(report.issues.numErrors,0)
  const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  assert.deepEqual(doc.nodes.find(n=>n.extras?.pelagos)?.extras.pelagos,plan)
  assert(doc.images.every(im=>im.bufferView!=null&&!im.uri))
  const animations=doc.animations.map(a=>a.name)
  for(const name of ['SailWind','LowerSails','RaiseSails'])assert(animations.includes(name),name)
  if(plan.deck.oars)assert(animations.includes('Rowing'))
  return {bytes:bytes.length,errors:report.issues.numErrors,warnings:report.issues.numWarnings,
    model:reading.model,network:reading.network,materials:doc.materials.map(m=>m.name),animations}
}

// Orthogonal frame basis and frustum distances for the union of both ships.
// This uses all rest pose mesh vertices including the mast tips and pennants.
async function load(page,id,version){
  return page.evaluate(async url=>{
    const qa=window.shipQA,view=qa.view
    view.suspend(true)
    const response=await fetch(url)
    if(!response.ok)throw Error('Missing export '+url)
    await qa.reload(await response.arrayBuffer())
    await view.view('waterline')
    await view.idle()
    const {cam,object}=view
    // Undo the shipyard's aim offset for the normally visible prompt box.
    const offset=cam.quaternion.clone().invert().multiply(view.screenCamera.quaternion)
    window.neutralAim=offset.invert()
    object.updateMatrixWorld(true)
    const yaw=25*Math.PI/180,elevation=13*Math.PI/180
    const dir=cam.position.clone().set(Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),Math.cos(yaw)*Math.cos(elevation))
    const right=dir.clone().set(dir.z,0,-dir.x).normalize(),up=dir.clone().cross(right)
    const ky=Math.tan(cam.fov*Math.PI/360)*.89,kx=ky*cam.aspect
    let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity
    const p=cam.position.clone()
    object.traverse(m=>{
      if(!m.isMesh)return
      const attr=m.geometry.attributes.position
      for(let i=0;i<attr.count;i++){
        p.fromBufferAttribute(attr,i).applyMatrix4(m.matrixWorld)
        const x=p.dot(right),y=p.dot(up),z=p.dot(dir)
        l=Math.min(l,x-kx*z);r=Math.max(r,x+kx*z)
        b=Math.min(b,y-ky*z);t=Math.max(t,y+ky*z)
      }
    })
    return {l,r,b,t,kx,ky,dir:dir.toArray(),right:right.toArray(),up:up.toArray()}
  },'/compare/'+version+'-'+id+'.glb')
}

function frame(bounds,plans){
  const {kx,ky,right,up,dir}=bounds[0]
  const l=Math.min(...bounds.map(f=>f.l)),r=Math.max(...bounds.map(f=>f.r))
  const b=Math.min(...bounds.map(f=>f.b)),t=Math.max(...bounds.map(f=>f.t))
  const d=Math.max((r-l)/(2*kx),(t-b)/(2*ky))
  const target=right.map((x,i)=>(x*(r+l)+up[i]*(t+b))/2)
  const length=Math.max(...plans.map(p=>p.length)),beam=Math.max(...plans.map(p=>p.beam))
  return {
    whole:{target,eye:target.map((v,i)=>v+d*dir[i])},
    detail:{target:[-length*.055,beam*.18,beam*.4],eye:[length*.14,beam*.18+length*.12,beam*.4+length*.79]}
  }
}
async function capture(page,id,version,poses){
  const cameras={}
  // Keep the first V3-only evidence intact when the paired framing changes.
  const prefix=after&&version==='v3'?'pair-v3':version
  for(const [label,pose] of Object.entries(poses)){
    const camera=await page.evaluate(async({target,eye})=>{
      const view=window.shipQA.view
      const {cam,orbit,screenCamera}=view
      orbit.minDistance=.1;orbit.maxDistance=999
      orbit.target.fromArray(target);cam.position.fromArray(eye);orbit.update()
      cam.quaternion.multiply(window.neutralAim)
      await view.render();await view.idle()
      screenCamera.updateMatrixWorld()
      const v=cam.position.clone()
      let edge=0
      view.object.traverse(m=>{
        if(!m.isMesh)return
        const p=m.geometry.attributes.position
        for(let i=0;i<p.count;i++){
          v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).project(screenCamera)
          edge=Math.max(edge,Math.abs(v.x),Math.abs(v.y))
        }
      })
      return {position:screenCamera.position.toArray(),rotation:screenCamera.quaternion.toArray(),
        fov:screenCamera.fov,aspect:screenCamera.aspect,target:orbit.target.toArray(),edge}
    },pose)
    const {edge,...actual}=camera
    if(label==='whole'){
      console.log(id,version,'projected edge',edge.toFixed(4))
      assert(edge<.96&&edge>.5,'Check frame '+id+' '+edge)
    }
    cameras[label]=actual
    const shot=await page.screenshot({path:file(id+'-'+label+'.png',prefix)})
    const sample=createCanvas(144,92).getContext('2d')
    sample.drawImage(await loadImage(shot),0,0,144,92)
    const pixels=sample.getImageData(0,0,144,92).data
    assert(pixels.some((v,i)=>i%4===0&&v>100),'Empty shipyard capture')
  }
  return cameras
}
async function compare(page,id,prompt){
  const bounds=[],plans=[],models={}
  for(const ver of versions){
    models[ver]=await validate(id,prompt,ver)
    plans.push(JSON.parse(readFileSync(file(id+'-design.json',ver),'utf8')).plan)
    bounds.push(await load(page,id,ver))
  }
  const poses=frame(bounds,plans)
  const cameras=await capture(page,id,tag,poses)
  if(after){
    await load(page,id,'v3')
    const before=await capture(page,id,'v3',poses)
    for(const key of Object.keys(cameras)){
      const a=Object.values(before[key]).flat(),b=Object.values(cameras[key]).flat()
      assert(a.every((x,i)=>Math.abs(x-b[i])<1e-9),'Camera drift '+id+' '+key)
    }
  }
  return {id,prompt,cameras,models}
}
async function sheet(name,preview=false){
  const w=720,h=460,gap=4,header=66,band=50
  const rows=preview?prompts.filter(([id])=>['fortress','merchant','viking'].includes(id)):prompts
  const canvas=createCanvas(w*2+gap,header+rows.length*(h+band))
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#0c2531';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.textBaseline='middle'
  ctx.font='bold 30px Georgia';ctx.fillStyle='#ffd494';ctx.fillText('SailForge',24,header/2)
  ctx.font='bold 23px "Microsoft YaHei"';ctx.fillStyle='#fffbf3'
  ctx.fillText(name==='whole'?'整船轮廓':'船体材质与装饰',194,header/2)
  ctx.font='20px "Microsoft YaHei"';ctx.fillStyle='#b9d4d1';ctx.textAlign='right'
  ctx.fillText('主页面生成   ·   GLB 同机位回读   ·   种子 '+seed,canvas.width-24,header/2)
  ctx.textAlign='left'
  for(const [i,[id,prompt]] of rows.entries())for(const [j,ver] of versions.entries()){
    const x=j*(w+gap),y=header+i*(h+band)
    const image=await loadImage(file(id+'-'+name+'.png',ver==='v3'?'pair-v3':ver))
    assert.equal(image.width*h,image.height*w)
    ctx.fillStyle=j?'#14463f':'#1c3d54';ctx.fillRect(x,y,w,band)
    ctx.fillStyle=j?'#a1f6dd':'#f6deaf';ctx.font='bold 24px Georgia'
    ctx.fillText(ver.toUpperCase(),x+20,y+band/2)
    ctx.font='bold 20px "Microsoft YaHei"';ctx.fillStyle='#fffbf3'
    ctx.fillText(prompt,x+88,y+band/2)
    ctx.drawImage(image,x,y+band,w,h)
  }
  const stem=preview?'preview':name==='whole'?'comparison':'details'
  writeFileSync(out+'/'+stem+'.jpg',canvas.toBuffer('image/jpeg',96))
}

async function sheets(){
  assert(after)
  for(const name of ['whole','detail'])await sheet(name)
  await sheet('whole',true)
}
if(process.argv.includes('--sheets')){
  await sheets()
  process.exit(0)
}
const blocked=[],errors=[]
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--force-high-performance-gpu']})
async function openShipyard(){
  const ctx=await browser.newContext({viewport:{width:1440,height:920},acceptDownloads:true,serviceWorkers:'block'})
  await ctx.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin&&!url.pathname.startsWith('/api/')&&route.request().method()==='GET'){
      if(exportsMap.has(url.pathname))return route.fulfill({path:exportsMap.get(url.pathname)})
      if(after)return route.continue()
      const path=resolve(site,url.pathname==='/'?'index.html':url.pathname.slice(1))
      assert(path.startsWith(site+sep))
      return existsSync(path)?route.fulfill({path}):route.fulfill({status:404,body:''})
    }
    blocked.push(url.origin+url.pathname)
    return route.abort()
  })
  const page=await ctx.newPage()
  page.setDefaultTimeout(45000)
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await page.goto(origin+'/?qa')
  await page.waitForFunction(()=>window.shipQA&&!document.body.hasAttribute('data-opening'))
  assert(await page.locator('[data-text-only]').count())
  return page
}
try{
  if(!process.argv.includes('--render')){
    const page=await openShipyard()
    for(const [id,prompt] of prompts)await generate(page,id,prompt)
    assert.deepEqual(blocked,[])
    assert.deepEqual(errors,[])
    await page.context().close()
  }
  if(!process.argv.includes('--export-only')){
    // Re-open in an isolated QA context. An active shipyard will draw
    // the last construction session over a newly loaded GLB.
    const page=await openShipyard()
    assert(await page.evaluate(()=>!window.shipQA.view.atSea&&!window.shipQA.view.study))
    // QA reload displays an exported GLB without changing the initial
    // history state. Restore viewer visibility when replaying saved GLBs.
    await page.evaluate(()=>{
      document.body.removeAttribute('data-empty')
      document.body.classList.add('clean')
    })
    await page.waitForTimeout(400)
    const results=[]
    for(const [id,prompt] of prompts)results.push(await compare(page,id,prompt))
    assert.deepEqual(blocked,[])
    assert.deepEqual(errors,[])
    save('summary',{seed,blocked,errors,results})
    if(after)await sheets()
  }
}finally{await browser.close()}
