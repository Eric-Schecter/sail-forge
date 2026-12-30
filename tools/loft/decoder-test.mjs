// Check the packed NumPy export, seed pairing and (when requested) the
// real WebGPU path on the same browser and inputs as the local atlas.
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {decodeControls,inferHull,draftSections} from '../../src/loft/index.js'
import {normalize} from '../../src/roles/schema.js'

const out='research/loft/v2/'
const json=name=>JSON.parse(readFileSync(out+name+'.json'))
const sha=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const training=json('training')
assert.equal(sha('src/loft/weights-v2.js'),training.decoderSHA256)
assert.equal(sha(out+'lofts.npz'),training.dataSHA256)
const fixtures=json('fixtures')
const difference=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])))
const cpuMax=Math.max(...fixtures.map(r=>difference(r.outputs,decodeControls(r.inputs,2))))
assert(cpuMax<1e-5)
const cases=[]
for(const card of cards){
  const p=card.baseline, v2=normalize({...p,loftVersion:2})
  assert.deepEqual(normalize({...p,loftVersion:1}),p)
  assert.deepEqual(v2,{...p,loftVersion:2})
  const [a,b]=await Promise.all([inferHull(p),inferHull(v2)])
  assert.deepEqual(a.vectors.input.slice(-6),b.vectors.input.slice(-6))
  assert.deepEqual(a.sections,draftSections(p))
  assert.deepEqual(b.sections,draftSections(v2))
  cases.push({plan:p,expected:a.vectors.output},{plan:v2,expected:b.vectors.output})
}
const report={weights:training.decoderSHA256,numpyFixtures:fixtures.length,maxCPUError:cpuMax,
  pairedSeeds:cards.length,browser:null}
if(process.argv.includes('--gpu')){
  const {chromium}=await import('playwright-core')
  const base='http://127.0.0.1:'+(process.env.PORT||5198)+'/'
  const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--force-high-performance-gpu']})
  try{
    const ctx=await browser.newContext({serviceWorkers:'block'})
    const errors=[]
    await ctx.route('**/*',r=>{
      if(r.request().url().startsWith(base))return r.continue()
      errors.push(r.request().url())
      return r.abort()
    })
    const page=await ctx.newPage()
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(base+'?qa')
    await page.waitForFunction(()=>!!window.atlasQA?.inferHull)
    report.browser=await page.evaluate(async cases=>{
      const {inferHull,draftSections}=window.atlasQA
      const info=await navigator.gpu?.requestAdapter()
      const device=info?.info
      const rows=[]
      for(let i=0;i<cases.length;i+=8){
        const batch=cases.slice(i,i+8)
        // Interleave both models to catch stale bind groups or readbacks.
        const values=await Promise.all(batch.map(r=>inferHull(r.plan)))
        for(const [j,{sections,backend,vectors,ms}] of values.entries()){
          const {plan,expected}=batch[j],cpu=draftSections(plan)
          rows.push({backend,ms,model:plan.loftVersion??1,
            maxLogit:Math.max(...expected.map((x,k)=>Math.abs(x-vectors.output[k]))),
            maxSection:Math.max(...sections.flatMap((s,i)=>Object.keys(s).map(k=>Math.abs(s[k]-cpu[i][k]))))})
        }
      }
      return {adapter:device&&[device.vendor,device.architecture,device.description].filter(Boolean).join(' '),rows}
    },cases)
    assert.deepEqual(errors,[])
    for(const v of [1,2]){
      const rows=report.browser.rows.filter(r=>r.model===v)
      const worst=Math.max(...rows.map(r=>Math.max(r.maxLogit,r.maxSection)))
      const backends=[...new Set(rows.map(r=>r.backend))]
      assert(worst<.0001,'browser max error '+worst)
      console.log('V'+v,rows.length,backends,'max deviation',worst)
    }
    console.log('Adapter',report.browser.adapter)
  }finally{await browser.close()}
}
writeFileSync(out+(report.browser?'gpu.json':'decoder.json'),JSON.stringify(report,null,2)+'\n')
console.log('Paired seeds',report.pairedSeeds,'NumPy max error',report.maxCPUError)
