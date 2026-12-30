import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {styleNetwork,artDirection} from '../../src/roles/mlp/style-network.js'
import {assembleEdit} from '../../src/roles/mlp/predict.js'
import {normalize} from '../../src/roles/schema.js'

const dir='research/mlp/v4/'
const read=name=>readFileSync(dir+name)
const data=read('sea-wear.json'),{rows}=JSON.parse(data)
const {wear}=JSON.parse(read('training.json'))
assert.equal(createHash('sha256').update(data).digest('hex'),wear.datasetSHA256)
const vectors=new Float32Array(Uint8Array.from(read('sea-wear.f32')).buffer)
assert.equal(vectors.length,rows.length*512)
const lookup=new Map(rows.map(({text},i)=>[text,vectors.subarray(i*512,(i+1)*512)]))
assert.equal(lookup.size,rows.length)
const model=JSON.parse(read('ship-mlp-v4.json'))
const run=styleNetwork(model)
const predict=async(text,card)=>(await artDirection(text,card&&{card},t=>{
  assert(lookup.has(t),t)
  return lookup.get(t)
},run)).decision
const tests=rows.filter(r=>r.split==='test')
const axes=Object.keys(model.wear.classes)
assert.equal(tests.length,wear.test)
const errors=[]
for(const {text,labels} of tests){
  const out=await predict(text)
  const missing=axes.filter(k=>out[k]!==labels[k])
  if(missing.length)errors.push({text,missing})
}
console.log('Sea wear held-out decisions',tests.length-errors.length,'/',tests.length,errors)
assert(errors.length<=2)
for(const s of ['幽灵船','幽靈船','幽灵舰队先锋','大航海时代传说幽灵船']){
  const a=await predict(s)
  assert(a.tatter>=60&&a.ghostlight>=60&&a.rise>=30&&a.tiers>=2&&a.patina==='ashen',s)
}
for(const s of ['皇家加莱船，霸气些','黑帆海盗船','不要幽灵船','神秘冷峻','普通商船','黑檀木船身，银质装饰']){
  const a=await predict(s)
  assert(axes.every(k=>!a[k]),s)
}
for(const s of ['幽灵船，不要破帆','帆布完整，幽灵船']){
  const a=await predict(s)
  assert(!a.tatter&&a.ghostlight>60,s)
}
const dark=await predict('幽灵船，不要绿光')
assert(dark.tatter>60&&!dark.ghostlight)
assert(!(await predict('破帆')).ghostlight)
assert(!(await predict('鬼火')).tatter)
const royal=cards.find(c=>c.id==='royal-galley')
const fields={source:1}
for(const key of ['length','beam','count','sail','height','guns','outfit','rowing','cloth'])fields[key]='keep'
const sentence='甲船，幽灵船，保留帆装'
const edit=art=>assembleEdit(fields,[{card:royal}],{sentence},311,art).plan
const a=edit(await predict('幽灵船',royal)),b=edit()
assert.deepEqual(a.rig.masts,b.rig.masts)
assert.equal(a.deck.oars,b.deck.oars)
assert(a.finish.tatter>60&&a.finish.ghostlight>60)
assert.deepEqual(normalize(JSON.parse(JSON.stringify(a))),a)
console.log('Opt-outs, unrelated requests, inherited rig/oars and save/load passed')
