// node tools/atlas/delivery-bench.mjs <Pages directory> <report name> [rounds]
// Same path, network, prompt and seed for each build. Disable HTTP caching
// so that the new-page run measures the app's own persistent cache.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {extname,join} from 'node:path'
import {gzipSync} from 'node:zlib'
import {chromium} from 'playwright-core'

const [dir='dist/pages',label='current',count='1']=process.argv.slice(2)
assert(/^[a-zA-Z0-9_-]+$/.test(label)&&/^[1-9]\d?$/.test(count))
const prefix='/sail-forge/',out='research/delivery/'+label+'.json'
const config={prompt:'皇家加莱幽灵船，钢铁装甲',seed:311,thinkMs:3000,mbps:20,latencyMs:40}
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript',
  '.wasm':'application/wasm','.onnx':'application/octet-stream','.json':'application/json'}
const assets=new Map()
const folders=['','runtime','models/Xenova/bge-small-zh-v1.5','models/Xenova/bge-small-zh-v1.5/onnx']
const vision='models/Xenova/dinov2-small/onnx'
if(existsSync(join(dir,vision)))folders.push(vision)
for(const folder of folders){
  for(const item of readdirSync(join(dir,folder),{withFileTypes:true})){
    const file=(folder?folder+'/':'')+item.name,type=mime[extname(file)]
    if(!item.isFile()||!type)continue
    if(!folder&&!/^(index\.html|index-vectors\.json|ship-mlp-v[234]\.json|vision-(index|mlp|rig|style|contour)\.json)$/.test(file))continue
    assets.set(file,{type,body:gzipSync(readFileSync(join(dir,file)),{level:6})})
  }
}
const requests=[],errors=[]
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  if(path==='/favicon.ico')return res.writeHead(204).end()
  const name=path.slice(prefix.length)||'index.html'
  const asset=assets.get(name)
  if(!path.startsWith(prefix)||!asset||!['GET','HEAD'].includes(req.method)){
    errors.push('Unexpected request '+path)
    return res.writeHead(404).end()
  }
  const bytes=req.method==='HEAD'?0:asset.body.length
  requests.push({name,bytes})
  res.writeHead(200,{'Content-Type':asset.type,'Content-Length':asset.body.length,
    'Content-Encoding':'gzip','Cache-Control':'no-store'})
  res.end(bytes?asset.body:undefined)
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+server.address().port
const report={config,samples:[]}
let browser
async function measure(ctx,run,pass){
  const page=await ctx.newPage()
  const cdp=await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled',{cacheDisabled:true})
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:config.latencyMs,
    downloadThroughput:config.mbps*1e6/8,uploadThroughput:config.mbps*1e6/8})
  page.setDefaultTimeout(90000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText))
  const start=requests.length
  await page.goto(origin+prefix+'?qa',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.shipQA&&!document.body.hasAttribute('data-opening'))
  assert.equal(await page.locator('html[data-text-only][data-retrieval]').count(),1)
  assert.equal(await page.locator('#lineup [data-card]').count(),0)
  const ready=await page.evaluate(()=>performance.now())
  await page.focus('#prompt')
  await page.fill('#prompt',config.prompt)
  const data=await page.evaluate(async({config,ready})=>{
    const $=id=>document.getElementById(id)
    const qa=window.shipQA
    if(qa.ship||!$('autoProcess').checked)throw Error('Expected empty dock and construction enabled')
    $('seed').value=config.seed
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,ready+config.thinkMs-performance.now())))
    $('prompt').blur()
    let dock
    const watch=new MutationObserver(()=>{
      if(!dock&&$('sceneSwitch').hasAttribute('data-building'))dock=performance.now()
    })
    watch.observe($('sceneSwitch'),{attributes:true,attributeFilter:['data-building']})
    const submit=performance.now()
    await qa.generate({shuffle:false,rebuild:true})
    const sea=performance.now()
    watch.disconnect()
    if(!qa.ready()||!qa.view.atSea||!dock||qa.result?.construction?.[0]?.skipped!==false)
      throw Error($('message').textContent||'Expected a complete launch')
    const reading=qa.result.readings[0]
    const ms=Math.round
    return {readyMs:ms(ready),submittedMs:ms(submit),submitToDockMs:ms(dock-submit),
      submitToSeaMs:ms(sea-submit),navToSeaMs:ms(sea),loadMs:ms(reading.loadMs),model:reading.model,
      triangles:qa.ship.stats.triangles,plan:qa.ship.plan}
  },{config,ready})
  const {plan,...stats}=data
  assert.equal(data.model,'MLP V4')
  assert.equal(plan.seed,config.seed)
  assert.equal(plan.armor,'steel')
  assert.equal(plan.deck.oars,16)
  assert.deepEqual(plan.rig.masts.map(m=>m.sail),['lateen','lateen'])
  const planHash=createHash('sha256').update(JSON.stringify(plan)).digest('hex')
  // Only remove the test context's history so each run starts in an empty dock.
  if(pass==='cold')await page.evaluate(()=>new Promise((resolve,reject)=>{
    const op=indexedDB.deleteDatabase('pelagos-shipyard-v2')
    op.onsuccess=()=>resolve()
    op.onerror=()=>reject(op.error)
    op.onblocked=()=>reject(Error('Cannot reset test history'))
  }))
  await page.close()
  assert.deepEqual(errors,[])
  const files=requests.slice(start)
  assert.deepEqual(files.filter(({name})=>name.startsWith(vision+'/')||name.includes('vision-')||
    name==='runtime/ort.wasm.min.mjs'),[],'Text-only generation downloaded image assets')
  const bytes=files.reduce((n,f)=>n+f.bytes,0)
  const sample={run,pass,bytes,...stats,planHash}
  if(report.samples.length)assert.equal(planHash,report.samples[0].planHash)
  console.log(sample)
  report.samples.push({...sample,files})
  writeFileSync(out,JSON.stringify(report,null,2)+'\n')
}
try{
  mkdirSync('research/delivery',{recursive:true})
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--force-high-performance-gpu']})
  report.chrome=browser.version()
  for(let run=1;run<=Number(count);run++){
    const ctx=await browser.newContext({viewport:{width:1440,height:900}})
    await ctx.route('**/*',route=>{
      const url=new URL(route.request().url())
      if(url.origin===origin)return route.continue()
      errors.push('Unexpected external request '+url.origin)
      return route.abort()
    })
    await measure(ctx,run,'cold')
    await measure(ctx,run,'warm')
    await ctx.close()
  }
}finally{
  await browser?.close()
  server.close()
}
