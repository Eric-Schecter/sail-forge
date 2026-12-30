// Exercise the real atlas UI against the locally built models without ?qa.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync} from 'node:fs'
import {chromium} from 'playwright-core'

const base='http://127.0.0.1:'+(process.env.PORT||5198)+'/'
const out='research/mlp/v2'
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--force-high-performance-gpu']})
try{
  const context=await browser.newContext({viewport:{width:1440,height:920},serviceWorkers:'block',acceptDownloads:true})
  const errors=[],outside=[]
  await context.route('**/*',r=>{
    const url=r.request().url()
    if(url.startsWith(base))return r.continue()
    outside.push(url)
    return r.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  const click=selector=>page.click(selector)
  async function current(version,selector){
    if(selector)await click(selector)
    await page.waitForSelector('#error:not(:empty), #brief[aria-busy="false"] #generate:enabled',{timeout:60000})
    assert.equal(await page.textContent('#error'),'')
    assert.equal(await page.getAttribute('#modelV'+version,'aria-pressed'),'true')
    assert.equal(await page.textContent('#description'),await page.inputValue('#prompt'))
    assert.equal(new URL(page.url()).searchParams.get('model'),'v'+version)
    const link=await page.getAttribute('#trialRecipe','href')
    const recipe=JSON.parse(decodeURIComponent(link.split(',')[1]))
    assert.equal(recipe.version,version)
    assert.equal(recipe.plan.seed,recipe.seed)
    assert.equal(recipe.raw.seed,recipe.seed)
    const text=await page.textContent('#references')
    assert(!text.includes('undefined'))
    if(version===1){
      assert.equal(recipe.references.length,0)
      assert(text.includes('仅使用文字'))
    }else if(recipe.references.length){
      for(const ref of recipe.references)assert(text.includes(ref.name))
    }else assert(text.includes('未找到可靠母版'))
    return recipe
  }
  await page.goto(base+'?mode=mlp&model=v2&seed=311')
  const first=await current(2)
  assert.equal(first.seed,311)
  await page.screenshot({path:out+'/interface.png'})
  for(const name of ['澳门中葡帆船','轻型加莱船']){
    const v2=await current(2,'#samples [data-prompt="'+name+'"]')
    assert(v2.references.some(r=>r.name===name&&r.kind==='exact'))
    console.log(name,await page.textContent('#references'),await page.textContent('#stats'))
    await current(2,'#viewRaw')
    const v1=await current(1,'#modelV1')
    assert.equal(v1.seed,v2.seed)
    assert.notDeepEqual(v1.fields,v2.fields)
    assert.equal(await page.getAttribute('#viewRaw','aria-pressed'),'true')
    assert.deepEqual(await current(2,'#modelV2'),v2)
    assert.equal(await page.getAttribute('#viewRaw','aria-pressed'),'true')
    await current(2,'#viewFinal')
  }
  let random=await current(2,'#shuffle')
  if(random.seed===311)random=await current(2,'#shuffle')
  assert.notEqual(random.seed,311)
  assert.equal((await current(1,'#modelV1')).seed,random.seed)
  assert.deepEqual(await current(2,'#modelV2'),random)
  const [glb]=await Promise.all([page.waitForEvent('download'),click('#export')])
  assert.equal(glb.suggestedFilename(),'mlp-v2-'+random.seed+'.glb')
  const bytes=readFileSync(await glb.path())
  assert.equal(bytes.toString('ascii',0,4),'glTF')
  const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  assert.deepEqual(doc.nodes.find(n=>n.extras?.pelagos)?.extras.pelagos,random.plan)
  await click('#compare')
  await page.waitForSelector('#details:enabled')
  assert.equal(await page.inputValue('#query'),'轻型加莱船')
  assert.deepEqual(await current(2,'#mlpMode'),random)
  await page.fill('#prompt','一艘来自漂浮云层的虚构星际穿梭器')
  const weak=await current(2,'#generate')
  assert.equal(weak.references.length,0)
  console.log('Weak prompt',await page.textContent('#references'),weak.references.length)
  assert(!new URL(page.url()).searchParams.has('prompt'))
  await page.setViewportSize({width:390,height:844})
  await current(2,'#samples [data-prompt="澳门中葡帆船"]')
  await page.locator('aside').evaluate(panel=>panel.scrollTo(0,0))
  assert(await page.locator('aside').evaluate(panel=>panel.scrollWidth<=panel.clientWidth+1))
  await page.screenshot({path:out+'/mobile.png'})
  assert.deepEqual(errors,[])
  assert.deepEqual(outside,[])
  console.log('V1/V2 UI, identical seed and prompt, references, raw, export, atlas roundtrip, mobile, local requests passed')
}finally{await browser.close()}
