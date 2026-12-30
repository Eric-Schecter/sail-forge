// Browser diagnostic: only provide the name. For V2, the normal retrieval
// step can see all catalog cards, even those excluded from training.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright-core'

const base='http://127.0.0.1:'+(process.env.PORT||5198)+'/'
const dir='research/mlp/'
const version=process.argv.includes('--rag')?2:1
const {heldOutBases}=JSON.parse(readFileSync(dir+'training.json'))
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
try{
  const page=await browser.newPage({serviceWorkers:'block'})
  const outside=[]
  await page.route('**/*',route=>{
    if(route.request().url().startsWith(base))return route.continue()
    outside.push(route.request().url())
    return route.abort()
  })
  await page.goto(base+'?qa')
  await page.waitForFunction(()=>!!globalThis.atlasQA)
  const results=await page.evaluate(async ({hold,version})=>{
    const api=globalThis.atlasQA
    if(!await api.ready)throw new Error('BGE unavailable')
    const rows=[]
    for(const {id,name,baseline:p} of api.cards){
      const {fields:y,references}=await api.predict(name,311,version)
      const target={count:p.rig.masts.length,rowing:Number(p.deck.oars>0),guns:p.deck.guns,rig:p.rig.masts.map(m=>m.sail)}
      const output={count:y.count,rowing:y.rowing,guns:y['deck.guns'],rig:Array.from({length:y.count},(_,i)=>y['sail'+i])}
      rows.push({id,name,held:hold.includes(id),target,output,...(version===2?{references}:{})})
    }
    return rows
  },{hold:heldOutBases,version})
  if(version===2)assert(results.every(r=>r.references.length===1&&r.references[0].id===r.id&&r.references[0].kind==='exact'))
  assert.deepEqual(outside,[])
  const summary={}
  for(const held of [true,false]){
    const rows=results.filter(r=>r.held===held)
    const stats={n:rows.length}
    for(const k of ['count','rowing','guns','rig']){
      stats[k]=rows.filter(r=>JSON.stringify(r.target[k])===JSON.stringify(r.output[k])).length
    }
    summary[held?'heldOut':'seen']=stats
  }
  writeFileSync(dir+(version===2?'rag/':'')+'names.json',JSON.stringify({summary,results},null,2)+'\n')
  console.log(summary)
  for(const r of results.filter(r=>r.held))console.log(r.name, r.target.rig.join('/'),'=>',r.output.rig.join('/'))
}finally{await browser.close()}
