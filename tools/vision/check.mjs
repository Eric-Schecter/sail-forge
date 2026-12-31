// Replay held-out CLS features and patch tokens through the published heads.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {cards,compileCard} from '../../src/roles/archetypes/catalog.js'
import {imagePlan} from '../../src/roles/vision/design.js'
import {visionNetwork} from '../../src/roles/vision/network.js'
import {tokens} from './tokens.mjs'
const dir=process.argv.includes('--blind')?'research/vision/blind/':'research/vision/'
const json=f=>JSON.parse(readFileSync(f))
const index=json('models/vision-index.json'),mlp=json('models/vision-mlp.json')
const predict=visionNetwork({index,mlp,rig:json('models/vision-rig.json')})
assert.throws(()=>visionNetwork({index,mlp:{...mlp,ids:[]}}))
const records=new Map(readFileSync(dir+'frames.jsonl','utf8').trim().split('\n').map(line=>{
  const f=JSON.parse(line)
  return [f.file,f]
}))
const rig=p=>p.rig.masts.map(m=>m.sail)
const same=(a,b)=>a.join(',')===b.join(',')
const card=id=>cards.find(c=>c.id===id)
const result=[]
for(const {file,vector,retrieved:expected} of json(dir+'test.json')){
  const f=records.get(file)
  assert.equal(f.split,'test')
  const v=new Float32Array(Uint8Array.from(Buffer.from(vector,'base64')).buffer)
  const pred=predict(v,tokens(dir+file).patches)
  const retrieved=pred.references[0].id
  if(expected)assert.equal(retrieved,expected)
  const {plan,fields}=imagePlan(pred,311)
  assert(Object.values(fields).every(f=>f.confidence>=0&&f.confidence<=1&&f.visibility>=0&&f.visibility<=1))
  assert.equal(plan.loftVersion,2)
  assert(plan.rig.masts.every(m=>m.h>=31))
  assert.deepEqual(imagePlan(pred,311).plan,plan)
  const truth=rig(f.plan),diff=!same(rig(card(f.id).baseline),truth)
  const score=(id,p)=>({card:id===f.id,count:rig(p).length===truth.length,rig:same(rig(p),truth),
    rowing:!!p.deck.oars===!!f.plan.deck.oars,guns:p.deck.guns===f.plan.deck.guns,
    aspectError:Math.abs(p.length/p.beam-f.plan.length/f.plan.beam)})
  const baseline=compileCard(card(retrieved),311)
  result.push({file,actual:f.id,id:pred.choice.id,retrieved,diff,truth,output:rig(plan),
    top3:pred.references.some(r=>r.id===f.id),retrieval:score(retrieved,baseline),visual:score(pred.choice.id,plan)})
  if(result.length===1){
    const locked=imagePlan(pred,645,{rig:true,paint:true},plan)
    assert.deepEqual(locked.plan.rig,plan.rig)
    assert.deepEqual(locked.plan.paint,plan.paint)
    assert.equal(locked.fields['rig.masts.length'].source,'locked')
  }
}
assert.equal(new Set(result.map(r=>r.actual)).size,cards.length)
const report={}
for(const [group,items] of Object.entries({overall:result,modifiedRig:result.filter(r=>r.diff),standardRig:result.filter(r=>!r.diff)})){
  const summary={n:items.length,top3:items.filter(r=>r.top3).length}
  for(const model of ['retrieval','visual']){
    const row=summary[model]={}
    for(const key of Object.keys(items[0][model])){
      const total=items.reduce((n,r)=>n+Number(r[model][key]),0)
      row[key]=key==='aspectError'?Number((total/items.length).toFixed(3)):total
    }
  }
  report[group]=summary
}
console.log(JSON.stringify(report))
writeFileSync(dir+'results.json',JSON.stringify({report,result},null,2))
