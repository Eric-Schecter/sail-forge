// Run against the built atlas. This exercises the public UI, without ?qa.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync} from 'node:fs'
import {chromium} from 'playwright-core'

const base='http://127.0.0.1:'+(process.env.PORT||5198)+'/'
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--force-high-performance-gpu']})
try{
  const errors=[],outside=[]
  const context=await browser.newContext({viewport:{width:1440,height:920},serviceWorkers:'block',acceptDownloads:true})
  await context.route('**/*',route=>{
    const url=route.request().url()
    if(url.startsWith(base))return route.continue()
    outside.push(url)
    return route.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  async function recipe(click){
    if(click)await page.click(click)
    await page.waitForSelector('#error:not(:empty), #brief[aria-busy="false"] #generate:enabled',{timeout:60000})
    assert.equal(await page.textContent('#error'),'')
    assert(await page.isEnabled('#export'))
    assert.equal(await page.textContent('#description'),await page.inputValue('#prompt'))
    const link=await page.getAttribute('#trialRecipe','href')
    return JSON.parse(decodeURIComponent(link.split(',')[1]))
  }
  async function checkExport(name,plan){
    const [file]=await Promise.all([page.waitForEvent('download'),page.click('#export')])
    assert.equal(file.suggestedFilename(),name)
    const bytes=readFileSync(await file.path())
    assert.equal(bytes.toString('ascii',0,4),'glTF')
    assert.equal(bytes.readUInt32LE(8),bytes.length)
    const gltf=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
    assert(gltf.meshes.length>0)
    assert.deepEqual(gltf.nodes.find(n=>n.extras?.pelagos)?.extras.pelagos,plan)
  }
  await page.goto(base+'?mode=mlp&seed=311&model=v1')
  const initial=await recipe()
  assert.equal(initial.seed,311)
  assert.equal(initial.plan.rig.masts.length,2)
  assert(initial.plan.rig.masts.every(m=>m.sail==='lug')&&initial.plan.deck.oars>0)
  assert.equal(await page.textContent('#mode'),'本地 BGE')
  mkdirSync('research/mlp',{recursive:true})
  await page.screenshot({path:'research/mlp/interface.png'})
  await recipe('#viewRaw')
  assert.equal(await page.getAttribute('#viewRaw','aria-pressed'),'true')
  await checkExport('mlp-raw-311.glb',initial.raw)
  await recipe('#viewFinal')
  assert.equal(await page.getAttribute('#viewFinal','aria-pressed'),'true')
  await checkExport('mlp-311.glb',initial.plan)
  let variant=await recipe('#shuffle')
  if(variant.seed===initial.seed)variant=await recipe('#shuffle')
  assert.notEqual(variant.seed,initial.seed)
  const shape=p=>[p.length,p.beam,p.hull,p.rig.masts]
  assert.notDeepEqual(shape(variant.plan),shape(initial.plan))
  const samples=await page.locator('#samples button').count()
  assert(samples>=4)
  for(let i=2;i<=samples;i++){
    const {plan}=await recipe('#samples button:nth-child('+i+')')
    assert.notDeepEqual(shape(plan),shape(initial.plan))
    console.log(await page.inputValue('#prompt'),await page.textContent('#stats'))
  }
  await page.fill('#prompt',await page.getAttribute('#samples button:first-child','data-prompt'))
  assert.deepEqual(await recipe('#generate'),initial)
  const text=await page.inputValue('#prompt')
  await page.click('#compare')
  await page.waitForSelector('.tile')
  assert.equal(await page.inputValue('#query'),text)
  await page.click('.tile')
  await page.waitForSelector('#export:enabled')
  assert(await page.isVisible('#details'))
  assert.equal(await page.getAttribute('#atlasMode','aria-pressed'),'true')
  assert.deepEqual(await recipe('#mlpMode'),initial)
  assert.deepEqual(errors,[])
  assert.deepEqual(outside,[])
  console.log('MLP UI passed:',samples,'samples, repeat, shuffle, both GLBs, retrieval, no external requests')
}finally{await browser.close()}
