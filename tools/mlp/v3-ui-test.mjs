// Exercise the user-facing page, its downloadable recipe and GLB files.
// From the worktree root, run after building the atlas and starting 5198.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync} from 'node:fs'
import {chromium} from 'playwright-core'

const base='http://127.0.0.1:'+(process.env.PORT||5198)+'/'
const out='research/mlp/v3'
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--force-high-performance-gpu']})
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:920},acceptDownloads:true,serviceWorkers:'block'})
  const errors=[],outside=[]
  await ctx.route('**/*',route=>{
    const url=route.request().url()
    if(url.startsWith(base))return route.continue()
    outside.push(url)
    return route.abort()
  })
  const page=await ctx.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  const sample=name=>'#samples [data-prompt="'+name+'"]'
  async function result(version,selector){
    if(selector)await page.click(selector)
    await page.waitForSelector('#error:not(:empty), #brief[aria-busy="false"] #generate:enabled',{timeout:60000})
    assert.equal(await page.textContent('#error'),'')
    assert.equal(await page.getAttribute('#modelV'+version,'aria-pressed'),'true')
    assert.equal(new URL(page.url()).searchParams.get('model'),'v'+version)
    assert.equal(await page.textContent('#description'),await page.inputValue('#prompt'))
    assert.equal(await page.isVisible('#inheritance'),version===3)
    const link=await page.getAttribute('#trialRecipe','href')
    const data=JSON.parse(decodeURIComponent(link.split(',')[1]))
    assert.equal(data.version,version)
    assert.equal(data.seed,data.raw.seed)
    assert.equal(data.seed,data.plan.seed)
    const refs=await page.textContent('#references')
    for(const {name} of data.references)assert(refs.includes(name))
    if(version===3){
      const note=await page.textContent('#inheritance')
      assert(note&&!note.includes('undefined'))
      const {active,base,changed,borrowed}=data.inheritance
      if(active){
        assert(base&&note.includes(base))
        for(const label of [...changed,...borrowed])assert(note.includes(label))
      }else assert(note.includes('MLP 2'))
      console.log(await page.textContent('#description'),note,await page.textContent('#stats'))
    }
    return data
  }
  async function exportAndCheck(recipe,raw){
    const [file]=await Promise.all([page.waitForEvent('download'),page.click('#export')])
    assert.equal(file.suggestedFilename(),'mlp-v3-'+(raw?'raw-':'')+recipe.seed+'.glb')
    const bytes=readFileSync(await file.path())
    assert.equal(bytes.toString('ascii',0,4),'glTF')
    const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
    assert.deepEqual(doc.nodes.find(n=>n.extras?.pelagos)?.extras.pelagos,raw?recipe.raw:recipe.plan)
  }
  await page.goto(base+'?mode=mlp&seed=311')
  const initial=await result(3)
  assert.equal(initial.seed,311)
  const royal=await result(3,sample('皇家加莱船，改成三桅，适合远洋探险'))
  assert.equal(royal.inheritance.base,'皇家加莱船')
  assert.equal(royal.plan.rig.masts.length,3)
  assert(royal.plan.deck.oars>0)
  await page.screenshot({path:out+'/interface.png'})
  await exportAndCheck(royal,false)
  assert.deepEqual(await result(3,'#viewRaw'),royal)
  await exportAndCheck(royal,true)
  for(const version of [1,2,3]){
    const r=await result(version,'#modelV'+version)
    assert.equal(r.seed,royal.seed)
    assert.equal(await page.getAttribute('#viewRaw','aria-pressed'),'true')
    if(version===3)assert.deepEqual(r,royal)
  }
  await result(3,'#viewFinal')
  const borrowed=await result(3,sample('维京长船换上福船的帆装'))
  assert.equal(borrowed.references.length,2)
  assert.equal(borrowed.inheritance.base,'维京长船')
  assert(borrowed.inheritance.borrowed.length)
  const recolored=await result(3,sample('澳门中葡帆船，只把帆改为蓝色'))
  assert.equal(recolored.inheritance.base,'澳门中葡帆船')
  let random=await result(3,'#shuffle')
  if(random.seed===311)random=await result(3,'#shuffle')
  assert.notEqual(random.seed,311)
  assert.equal((await result(2,'#modelV2')).seed,random.seed)
  assert.deepEqual(await result(3,'#modelV3'),random)
  await page.fill('#prompt','一艘来自漂浮云层的虚构星际穿梭器')
  const novel=await result(3,'#generate')
  assert.equal(novel.inheritance.active,false)
  assert.deepEqual((await result(2,'#modelV2')).plan,novel.plan)
  assert(!new URL(page.url()).searchParams.has('prompt'))
  await page.setViewportSize({width:390,height:844})
  await result(3,'#modelV3')
  await result(3,sample('维京长船换上福船的帆装'))
  await page.locator('aside').evaluate(el=>el.scrollTo(0,0))
  assert(await page.locator('aside').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await page.screenshot({path:out+'/mobile.png'})
  assert.deepEqual(errors,[])
  assert.deepEqual(outside,[])
  console.log('V3 UI passed: model switching, raw, both GLBs, seeds, fallback, desktop/mobile, local requests.')
}finally{await browser.close()}
