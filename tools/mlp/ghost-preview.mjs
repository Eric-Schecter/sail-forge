// Exercise the already built text-only Pages app on a temporary loopback origin.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright-core'
import {validateBytes} from 'gltf-validator'
import {serveGLM} from '../roles/glm-local.mjs'

const stage=process.argv[2]
if(stage&&!['before','after'].includes(stage))throw Error('Expected before or after')
const prompt=stage?'皇家加莱幽灵船，钢铁装甲':'幽灵船'
const folder=stage?'composition/'+stage:'ghost-trained'
const out=fileURLToPath(new URL('../../research/mlp/v4/'+folder+'/',import.meta.url))
mkdirSync(out,{recursive:true})
const blocked=[],errors=[]
const server=await serveGLM({retrieval:true})
let browser
try{
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--force-high-performance-gpu']})
  const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block'})
  await context.route('**/*',route=>{
    const request=route.request(),url=new URL(request.url())
    if(url.origin===server.origin&&['GET','HEAD'].includes(request.method())&&!url.pathname.startsWith('/api/'))return route.continue()
    blocked.push(url.origin+url.pathname)
    return route.abort()
  })
  const page=await context.newPage()
  page.setDefaultTimeout(60000)
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto(server.origin+'/?qa')
  await page.waitForFunction(()=>window.shipQA&&!document.body.hasAttribute('data-opening'))
  await page.fill('#prompt',prompt)
  const design=await page.evaluate(async prompt=>{
    document.querySelector('#autoProcess').checked=true
    document.querySelector('#seed').value='311'
    await window.shipQA.generate({shuffle:false})
    const {result,ship,view}=window.shipQA
    if(!ship||!result?.readings?.length)throw Error(document.querySelector('#message').textContent||'Missing generated ship')
    return {prompt,reading:result.readings[0],plan:ship.plan,triangles:ship.stats.triangles,atSea:view.atSea}
  },prompt)
  writeFileSync(out+'design.json',JSON.stringify(design,null,2)+'\n')
  assert.equal(design.plan.seed,311)
  if(!stage){
    assert(design.plan.finish.tatter>60&&design.plan.finish.ghostlight>60)
    assert.equal(design.plan.deck.oars,0)
    assert(design.plan.rig.masts.some(m=>/^square[234]$/.test(m.sail)))
  }else if(stage==='after'){
    const {plan:p,reading}=design
    assert.equal(reading.inheritance.base,'皇家加莱船')
    assert.equal(p.deck.oars,16)
    assert.deepEqual(p.rig.masts.map(m=>m.sail),['lateen','lateen'])
    assert.equal(p.armor,'steel')
    assert.equal(p.paint.emblem,8)
    assert(p.finish.tatter>60&&p.finish.ghostlight>60&&p.finish.coverage>=75)
  }
  assert(design.atSea&&design.triangles>0)
  const shot=async name=>{
    await page.waitForFunction(()=>window.shipQA.view.atSea&&!document.querySelector('#sceneSwitch[aria-busy=true]'))
    await page.waitForTimeout(2000)
    await page.screenshot({path:out+name+'.png'})
  }
  await shot('day')
  const [download]=await Promise.all([
    page.waitForEvent('download'),page.evaluate(()=>document.querySelector('#export').click())
  ])
  await download.saveAs(out+'ghost.glb')
  const bytes=readFileSync(out+'ghost.glb')
  const report=await validateBytes(new Uint8Array(bytes),{maxIssues:40})
  const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  const animations=doc.animations?.map(clip=>clip.name)??[]
  console.log({out,model:design.reading.model,triangles:design.triangles,bytes:bytes.length,
    animations,errors:report.issues.numErrors,warnings:report.issues.numWarnings})
  assert.equal(report.issues.numErrors,0,JSON.stringify(report.issues.messages))
  assert(animations.includes('SailWind'),'Missing SailWind animation')
  if(stage)assert(['RaiseSails','LowerSails','Rowing'].every(name=>animations.includes(name)))
  assert(doc.animations.find(a=>a.name==='SailWind').channels.every(c=>c.target.path==='weights'))
  if(stage!=='before')assert(doc.materials.some(({emissiveFactor:e})=>e&&e[1]>.2&&e[1]>2*e[0]&&e[1]>e[2]),'Missing green emission')
  const night=page.locator('#sceneSwitch [data-scene]').filter({hasText:/月夜|夜晚/})
  await night.click()
  await shot('night')
  assert.equal(await night.getAttribute('aria-pressed'),'true')
  assert.deepEqual(blocked,[])
  assert.deepEqual(errors,[])
}finally{
  try{await browser?.close()}finally{server.close()}
}
