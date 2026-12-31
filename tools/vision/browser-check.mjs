// Local HTTP benchmark. --screens DIR expects {turtle,rate,twin}/{plan.json,<view>.png}.
// No external requests. A new browser context starts with an empty Cache API.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,extname} from 'node:path'
import {gzipSync} from 'node:zlib'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {imagePlan} from '../../src/roles/vision/design.js'
import {cards} from '../../src/roles/archetypes/catalog.js'

const dir='dist/pages',out='research/vision/'
mkdirSync(out,{recursive:true})
const args=process.argv.slice(2)
const opt=flag=>args.includes(flag)?args[args.indexOf(flag)+1]:null
const screens=opt('--screens'),runs=Number(opt('--runs')??2)
const pairs={turtle:'geobukseon',rate:'first-rate',twin:'polynesian-catamaran'}
const shots=[]
const rig=p=>p.rig.masts.map(m=>m.sail)
if(screens){
  for(const [key,id] of Object.entries(pairs)){
    const truth=rig(JSON.parse(readFileSync(join(screens,key,'plan.json'))).plan)
    for(const view of ['side','quarter','aft','front','rear','high'])
      shots.push({label:key+'-'+view,id,truth,file:join(screens,key,view+'.png')})
  }
}
const inputs=screens?shots:['geobukseon','first-rate','polynesian-catamaran'].map(id=>({
  file:out+'frames/test-7481-'+id+'-0.jpg',id
}))
const files=new Map(),requests=[],errors=[]
const site=readFileSync(join(dir,'index.html'),'utf8')
const pins=JSON.parse(site.match(/<script type="application\/json" id="ship-assets">(.*?)<\/script>/)[1])
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript','.js':'text/javascript',
  '.wasm':'application/wasm','.onnx':'application/octet-stream','.json':'application/json'}
for(const path of ['index.html',...Object.keys(pins)]){
  const body=gzipSync(readFileSync(join(dir,path)),{level:6})
  files.set(path,{body,type:mime[extname(path)]})
}
const prefix='/sail-forge/'
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  if(path==='/favicon.ico')return res.writeHead(204).end()
  const key=path.slice(prefix.length)||'index.html',asset=files.get(key)
  if(!asset||!path.startsWith(prefix)||req.method!=='GET'){
    errors.push('unexpected '+req.method+' '+path)
    return res.writeHead(404).end()
  }
  requests.push({file:key,bytes:asset.body.length})
  res.writeHead(200,{'Content-Encoding':'gzip','Content-Type':asset.type,
    'Content-Length':asset.body.length,'Cache-Control':'no-store'}).end(asset.body)
})
const legacy=await build({entryPoints:['src/roles/reference.js'],bundle:true,format:'iife',
  globalName:'RefCheck',target:'es2022',write:false})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const origin='http://127.0.0.1:'+server.address().port
const report={mbps:20,latency:40,samples:[],comparison:[]}
let browser
async function open(ctx,limit){
  const start=requests.length
  const page=await ctx.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  const cdp=await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled',{cacheDisabled:true})
  if(limit)await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:report.latency,
    downloadThroughput:report.mbps*1e6/8,uploadThroughput:report.mbps*1e6/8})
  page.setDefaultTimeout(60000)
  await page.goto(origin+prefix+'?qa',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.shipQA&&!document.body.hasAttribute('data-opening'))
  const ready=await page.evaluate(()=>performance.now())
  assert.deepEqual(requests.slice(start).map(r=>r.file),['index.html'])
  await page.evaluate(()=>{
    document.querySelector('#photo').addEventListener('change',()=>{
      window.started=performance.now()
      window.previous=shipQA.vision
    },true)
    new MutationObserver(()=>{
      if(document.querySelector('#recognition').dataset.state==='ready')window.ended=performance.now()
    }).observe(document.querySelector('#recognition'),{attributes:true,attributeFilter:['data-state']})
  })
  return {page,ready}
}
async function upload(page,file){
  const start=requests.length
  await page.setInputFiles('#photo',file)
  await page.waitForFunction(()=>shipQA.vision!==window.previous&&
    ['ready','error'].includes(document.querySelector('#recognition').dataset.state))
  const data=await page.evaluate(async()=>({pred:await shipQA.vision,elapsed:window.ended-window.started}))
  const entries=requests.slice(start)
  const bytes=entries.reduce((s,r)=>s+r.bytes,0)
  return {...data,entries,bytes}
}
async function step(ctx,run,pass){
  const {page,ready}=await open(ctx,true)
  const a=await upload(page,inputs[0].file)
  const b=await upload(page,inputs[1].file)
  assert.equal(b.bytes,0)
  assert.equal(a.bytes===0,pass==='cached')
  assert(!a.entries.some(r=>/bge|transformers|ship-mlp|index-vectors/.test(r.file)))
  const sample={run,pass,readyMs:Math.round(ready),firstMs:Math.round(a.elapsed),nextMs:Math.round(b.elapsed),
    bytes:a.bytes,first:a.pred.timings,next:b.pred.timings,entries:a.entries}
  report.samples.push(sample)
  console.log(pass,sample.readyMs,sample.firstMs,sample.nextMs,sample.bytes)
  await page.close()
}
function save(){
  writeFileSync(out+'browser.json',JSON.stringify(report,null,2)+'\n')
}
try{
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--force-high-performance-gpu']})
  report.chrome=browser.version()
  for(let i=0;i<Math.max(1,runs);i++){
    const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'})
    await ctx.route('**/*',route=>{
      if(new URL(route.request().url()).origin===origin)return route.continue()
      errors.push('external request blocked')
      return route.abort()
    })
    if(runs){
      await step(ctx,i,'cold')
      await step(ctx,i,'cached')
    }
    if(i===0&&screens){
      const {page}=await open(ctx,false)
      await page.addScriptTag({content:legacy.outputFiles[0].text})
      for(const {label,id,truth,file} of shots){
        const {pred,elapsed}=await upload(page,file)
        const old=await page.evaluate(async payload=>{
          const img=new Image()
          img.src='data:image/png;base64,'+payload
          await img.decode()
          const start=performance.now()
          const {m}=RefCheck.readReference(img,false,true)
          return {valid:!!m.valid,rig:m.masts?.map(m=>m.sail)??[],ms:performance.now()-start}
        },readFileSync(file).toString('base64'))
        const {plan,fields}=imagePlan(pred,311)
        const top=pred.references[0].id
        const match=pred.choice.id
        const nearest=rig(cards.find(c=>c.id===top).baseline),output=rig(plan)
        report.comparison.push({label,id,truth,old,top,nearest,match,output,elapsed,fields,pred})
        console.log(label,old.rig.join('/'),top,match,output.join('/'))
      }
      const rows=report.comparison
      report.correct={valid:rows.filter(r=>r.old.valid).length}
      for(const key of ['old','nearest','output']){
        const value=r=>key==='old'?r.old.rig:r[key]
        report.correct[key]={count:rows.filter(r=>r.truth.length===value(r).length).length,
          rig:rows.filter(r=>r.truth.join()===value(r).join()).length}
      }
      report.correct.top=rows.filter(r=>r.top===r.id).length
      report.correct.match=rows.filter(r=>r.match===r.id).length
      console.log(report.correct)
    }
    assert.deepEqual(errors,[])
    save()
    await ctx.close()
  }
}finally{
  await browser?.close()
  server.close()
}
