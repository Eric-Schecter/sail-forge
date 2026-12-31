// Run from the repository root after freezing both models. All URLs are
// intercepted locally. Each image passes through the real Chrome worker once.
// --style compares V2 to the style-augmented successor, adding a fifth split
// and writing a separate report. --calibrated reuses one V3 prediction
// for both fusion paths and checks it against the previous --style run.
// Add --candidate to --calibrated to keep a follow-up run separate.
// --contour compares the calibrated V3 with and without the contour model.
// --fresh selects only the independent split for the chosen mode.
// --bundle-only never launches Chrome.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {seed,groupsFor,describe,summarize,formatScores} from './unified-scores.mjs'
import {calibrationStats,checkReplay} from './calibration-scores.mjs'

const {values:args}=parseArgs({options:{
  transfer:{type:'boolean'},style:{type:'boolean'},calibrated:{type:'boolean'},contour:{type:'boolean'},
  candidate:{type:'boolean'},fresh:{type:'boolean'},references:{type:'boolean'},'bundle-only':{type:'boolean'}
}})
const {style=false,transfer=false,calibrated=false,contour=false}=args
assert([style,transfer,calibrated,contour].filter(Boolean).length<=1,'Choose one comparison mode')
assert(!args.candidate||calibrated,'--candidate requires --calibrated')
assert(!args.fresh||(calibrated||contour)&&!args.candidate,'--fresh requires --calibrated or --contour')
assert(!args.references||contour&&!args.fresh,'--references requires --contour without --fresh')
const extended=style||calibrated||contour
const root='research/vision',unified=root+'/unified',crossStyle=root+'/style'
const calibrationDir=root+'/calibrated'+(args.candidate?'/candidate':'')
const home=contour?root+'/contour':calibrated?calibrationDir:style?crossStyle:unified
const keys=calibrated||contour?['index','style']:style?['index','unified','style']:['index','mlp','rig','unified']
if(contour)keys.push('contour')
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const body=`
import {assetJSON} from './src/roles/archetypes/assets.js'
import {encodePhoto} from './src/roles/vision/encoder.js'
import {visionNetwork} from './src/roles/vision/network.js'
import {imagePlan} from './src/roles/vision/design.js'
import {describe,seed} from './tools/vision/unified-scores.mjs'
const style=${style},calibrated=${calibrated||contour}
const {index,mlp,rig,unified,style:candidate,contour}=Object.fromEntries(await Promise.all(
  ${JSON.stringify(keys)}.map(async k=>[k,await assetJSON('vision-'+k+'.json')])))
const valid=calibrated ? candidate.revision===3 :
  unified.version===2&&(style ? [2,3].includes(candidate.version) : mlp.version===1)
if(!valid)throw Error('Unexpected vision model format')
const before=contour?visionNetwork({index,mlp:candidate,calibrated:true}):
  calibrated?null:visionNetwork(style?{index,mlp:unified}:{index,mlp,rig})
const after=visionNetwork({index,mlp:style||calibrated?candidate:unified,calibrated,contour})
window.run=async (i,reference=false)=>{
  const response=await fetch('sample/'+i)
  if(!response.ok)throw Error('Missing frame '+i)
  const {vector,patches,sample}=await encodePhoto(await response.blob())
  if(sample?.rgba?.length!==224*224*4||patches.length!==256*384)throw Error('Missing worker output')
  function project(p){
    const {plan,fields}=imagePlan(p,seed)
    const result={...describe(p.choice.id,plan),inspiration:!!p.inspiration}
    if(style||calibrated)Object.assign(result,{length:plan.length,beam:plan.beam,oars:plan.deck.oars})
    if(calibrated)result.masts=result.rig.map((_,j)=>fields['rig.masts.'+j+'.sail']??null)
    // The MLP's top class can differ from the selected retrieval anchor.
    // Keep its confidence beside its own ID and separate from cosine scores.
    if((style||calibrated)&&reference)Object.assign(result,{
      top3:p.references.slice(0,3),support:p.support,mlpId:p.heads?.card.value??null,
      confidence:p.heads?.card.confidence??null,fields
    })
    return result
  }
  const p=after(vector,patches,sample)
  if(!calibrated)return {before:project(before(vector,patches,sample)),after:project(p)}
  if(!p.inspiration&&!p.calibrated)throw Error('Missing calibrated prediction')
  if(contour){
    const base=before(vector,patches,sample)
    const shape=p.contour
    if(p.sails?.length&&p.sails.length!==shape?.masts.length)throw Error('Missing contour output')
    const detail=shape?{size:shape.size,masts:shape.masts}:null
    if(reference&&shape){
      const {x,y,w,h}=sample
      detail.mask=Array.from(shape.mask)
      detail.crop={x,y,w,h}
      detail.anchors=base.sails.map(p=>[p.x,p.y])
    }
    return {before:project(base),after:project(p),contour:detail}
  }
  return {before:project({...p,calibrated:false}),after:project(p),sails:p.sails??[]}
}
`
const built=await build({stdin:{resolveDir:resolve('.'),contents:body},
  bundle:true,write:false,platform:'browser',format:'esm',target:'es2022'})
const code=Buffer.from(built.outputFiles[0].contents)
if(args['bundle-only']){
  console.log('Compiled Chrome harness',code.length,'bytes. No browser or evaluation started.')
  process.exit(0)
}

const files=new Map(),hashes={}
const encoder='models/Xenova/dinov2-small/onnx/model_quantized.onnx'
const runtime=[encoder,'runtime/vision-worker.mjs','runtime/ort.wasm.min.mjs',
  'runtime/ort-wasm-simd-threaded.wasm','runtime/ort-wasm-simd-threaded.mjs']
const site=['dist/pages',unified+'/before'].find(dir=>runtime.every(file=>existsSync(dir+'/'+file)))
assert(site,'Need the local Pages worker, runtime and DINOv2')
for(const file of runtime)files.set(file,site+'/'+file)
for(const k of keys){
  const file='vision-'+k+'.json'
  files.set(file,transfer&&k==='unified'?home+'/transfer.json':'models/'+file)
}
const manifest=Object.fromEntries([...files].map(([file,path])=>[file,hash(readFileSync(path))]))
for(const k of keys)hashes[k]=manifest['vision-'+k+'.json']
if(style)assert.notEqual(hashes.unified,hashes.style,'V2 and V3 are identical files')
assert.equal(manifest[encoder],JSON.parse(readFileSync(files.get('vision-index.json'))).digest)
const html='<script type="application/json" id="ship-assets">'+JSON.stringify(manifest)+
  '</script><script type="module" src="/run.mjs"></script>'
const origin='http://127.0.0.1:58639/'
const groups=args.fresh?[['fresh',home+'/blind',256]]:groupsFor(root,'test')
if(extended&&!args.fresh)groups.push(['style',crossStyle,512])
if(contour&&!args.fresh)groups.push(['overcast',calibrationDir+'/blind',256])
function priorRun(file){
  const data=JSON.parse(readFileSync(file))
  assert.equal(data.seed,seed)
  for(const key of ['index','style'])assert.equal(data.hashes[key],hashes[key],key)
  assert.equal(data.manifest[encoder],manifest[encoder])
  return data
}
let previous
if(!args.fresh&&(calibrated||contour)){
  previous=priorRun((contour?calibrationDir:crossStyle)+'/browser.json')
  if(contour)previous.groups.overcast=priorRun(calibrationDir+'/fresh.json').groups.fresh
}
mkdirSync(home,{recursive:true})
const samples=[]
const browser=await chromium.launch({channel:'chrome',headless:true,
  args:['--disable-renderer-backgrounding','--disable-background-timer-throttling']})
const start=Date.now()
const report={seed,split:'test',chrome:browser.version(),site,hashes,manifest,bundleHash:hash(code),groups:{}}
const elapsed=()=>Math.round((Date.now()-start)/1000)
const save=(name,data)=>writeFileSync(home+'/'+(args.fresh?name.replace('browser','fresh'):name)+
  (transfer?'-transfer':'')+'.json',JSON.stringify(data)+'\n')
try{
  const context=await browser.newContext({serviceWorkers:'block'})
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url()),file=url.pathname.slice(1)
    if(!url.href.startsWith(origin))return route.abort()
    if(!file)return route.fulfill({contentType:'text/html',body:html})
    if(file==='run.mjs')return route.fulfill({contentType:'text/javascript',body:code})
    if(files.has(file))return route.fulfill({path:files.get(file)})
    if(/^sample\/\d+$/.test(file)&&samples[+file.slice(7)])
      return route.fulfill({path:samples[+file.slice(7)]})
    return route.abort()
  })
  const pages=await Promise.all(Array.from({length:4},async (_,worker)=>{
    const page=await context.newPage()
    page.on('pageerror',err=>console.error(worker,err.message.slice(0,250)))
    await page.goto(origin,{waitUntil:'commit'})
    await page.waitForFunction(()=>typeof window.run==='function')
    return page
  }))
  const refs=[]
  for(const name of args.fresh?[]:['royal','ottoman']){
    const path=unified+'/visual/'+name+'/input.png'
    if(!extended&&!existsSync(path))continue
    assert(existsSync(path),path)
    const i=samples.push(path)-1
    const output=await pages[0].evaluate(j=>window.run(j,true),i)
    refs.push({name,...(extended?{path,sha256:hash(readFileSync(path))}:{}),...output})
    console.log('Reference',name,output.before.id,output.before.prediction,'→',output.after.id,output.after.prediction)
  }
  report.references=refs
  if(extended&&!args.references)save('browser-partial',report)
  if(previous)checkReplay(refs,previous.references)
  for(const [name,dir,size,paired] of args.references?[]:groups){
    const inputs=readFileSync(dir+'/frames.jsonl','utf8').trim().split('\n')
      .map(line=>JSON.parse(line)).filter(f=>f.split==='test')
    assert.equal(inputs.length,size,name)
    assert.equal(new Set(inputs.map(f=>f.file)).size,size,name+' duplicate files')
    const base=samples.length
    const results=inputs.map(f=>{
      const path=dir+'/'+f.file
      samples.push(path)
      return {path,id:f.id,seed:f.seed,view:f.view,focus:f.focus,variant:f.variant,
        style:extended?f.style:undefined,truth:describe(f.id,f.plan)}
    })
    const group=report.groups[name]={framesHash:hash(JSON.stringify(inputs)),results}
    let next=0,done=0
    await Promise.all(pages.map(async (page,worker)=>{
      if(name===groups[0][0]&&worker)await new Promise(r=>setTimeout(r,worker*1300))
      while(next<size){
        const i=next++
        Object.assign(results[i],await page.evaluate(j=>window.run(j),base+i))
        done++
        if(done===1||done%100===0){
          console.log(name,done+'/'+size,elapsed()+'s')
          save('browser-partial',{...report,progress:{name,done,size}})
        }
      }
    }))
    assert.equal(done,size)
    Object.assign(group,summarize(results,paired))
    if(previous){
      const prior=previous.groups[name]
      assert.equal(group.framesHash,prior.framesHash,name+' frames')
      group.replayed=checkReplay(results,prior.results)
    }
    if(args.calibrated)group.calibration=calibrationStats(results)
    if(name==='style'){
      const styles=[...new Set(results.map(r=>r.style))]
      assert(styles.length===2&&styles.every(Boolean),'Expected two held-out render styles')
      group.byStyle=Object.fromEntries(styles.map(s=>[s,summarize(results.filter(r=>r.style===s),false).summary]))
    }
    group.inspiration=results.filter(r=>r.before.inspiration||r.after.inspiration).length
    save('browser-partial',{...report,progress:{name,done,size}})
    console.log(name,elapsed()+'s',formatScores(group.summary),'inspiration',group.inspiration)
  }
  report.elapsedSeconds=elapsed()
  save(args.references?'references':'browser',report)
}finally{await browser.close()}
