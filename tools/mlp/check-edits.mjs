import assert from 'node:assert/strict'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {retriever} from '../../src/roles/archetypes/search.js'
import {network} from '../../src/roles/mlp/network.js'
import {editNetwork} from '../../src/roles/mlp/edit-network.js'
import {editRequest} from '../../src/roles/mlp/edit-input.js'
import {selectReferences} from '../../src/roles/mlp/references.js'
import {assemble,assembleEdit} from '../../src/roles/mlp/predict.js'
import {normalize} from '../../src/roles/schema.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'
import {scoreEdits,editFeatures} from './edit-metrics.mjs'

const dir='research/mlp/v3/'
const read=f=>readFileSync(dir+f)
const json=f=>JSON.parse(read(f))
const hash=f=>createHash('sha256').update(read(f)).digest('hex')
const stats=json('training.json')
assert.equal(hash('edits.jsonl'),stats.datasetSHA256)
assert.equal(hash('ship-mlp-v3.json'),stats.modelSHA256)
assert.equal(hash('../rag/ship-mlp-v2.json'),stats.v2SHA256)
assert.equal(hash('../ship-mlp.json'),json('../rag/training.json').v1SHA256)
const v1=network(json('../ship-mlp.json')),v2=network(json('../rag/ship-mlp-v2.json'))
const v3=editNetwork(json('ship-mlp-v3.json'))
const finder=retriever(cards)
const path='dist/atlas/index-vectors.json'
const built=existsSync(path)&&JSON.parse(readFileSync(path))
if(built?.signature===finder.signature)finder.useIndex(built)
else{
  const {documents,vectors}=json('eval-index.json')
  assert.deepEqual(documents,finder.documents)
  finder.useIndex({signature:finder.signature,vectors})
}
const rows=read('edits.jsonl').toString('utf8').trim().split('\n').map(s=>JSON.parse(s))
const tests=rows.filter(r=>r.split==='test')
const held=new Set(json('../training.json').heldOutBases)
const bases=new Map(cards.map(c=>[c.id,c.baseline]))
const features=json('features.json')
assert.equal(tests.length,stats.test)
assert.equal(held.size,6)
for(const r of features.info)for(const id of r.ids)assert.equal(held.has(id),r.split==='test')
const testInfo=features.info.filter(r=>r.split==='test')
const fixtures=new Map(json('fixtures.json').map(f=>[f.i,f.scores]))
function vectors(file,keys){
  const data=new Float32Array(Uint8Array.from(read(file)).buffer)
  assert.equal(data.length,keys.length*512)
  return new Map(keys.map((k,i)=>[k,data.subarray(512*i,512*(i+1))]))
}
const masked=vectors('masked-test.f32',testInfo.map(r=>r.text))
const original=vectors('eval.f32',json('eval-text.json'))
const indices=new Map(testInfo.map((r,i)=>[r.text,i]))
const names=['v1','v2','v3']
let worst=0,checked=0,anchors=0,borrowed=0,retrieved=0
const samples=[]
const geometry=new Set()
for(const row of tests){
  const {text,kind,base,donor,plan}=row
  const vector=original.get(text)
  assert(vector)
  const ranked=finder.rank(text,vector)
  const refs=selectReferences(ranked,text)
  const request=editRequest(text,ranked,refs)
  const runs=[assemble(v1(vector,[]).fields,text),assemble(v2(vector,refs).fields,text)]
  let edit,fields
  if(request&&masked.has(text)){
    const i=indices.get(text)
    assert.equal(request.sentence,testInfo[i].sentence)
    assert.deepEqual(refs.map(r=>r.card.id),testInfo[i].ids)
    const out=v3(masked.get(text),request.extra)
    fields=out.fields
    if(fixtures.has(i)){
      checked++
      worst=Math.max(worst,...fixtures.get(i).map((x,j)=>Math.abs(out.scores[j]-x)))
    }
    edit=assembleEdit(fields,refs,request)
    if(refs[fields.source-1]?.card.id===base)anchors++
    if(refs.some(r=>r.card.id===base)&&(!donor||refs.some(r=>r.card.id===donor)))retrieved++
    if(edit?.inheritance.borrowed.length)borrowed++
  }
  runs.push(edit??runs[1])
  for(const p of [runs[2].raw,runs[2].plan]){
    const key=JSON.stringify(p)
    if(geometry.has(key))continue
    geometry.add(key)
    assert.deepEqual(normalize(p),p)
    assert(p.deck.oars<=16||p.deck.bulwark)
    const sections=reshape(draftSections(p),p)
    assert(sections.length===65&&sections.every(s=>Object.values(s).every(x=>Number.isFinite(x)&&x>0)))
  }
  samples.push({text,kind,base:bases.get(base),plan,runs,fields})
}
assert.equal(checked,fixtures.size)
assert(worst<.0001,'Browser decoder mismatch '+worst)
const score=get=>scoreEdits(samples.map(({base,plan,kind,runs})=>({base,plan,kind,predicted:get(runs,base)})))
const results={copy:score((_,p)=>p)}
for(const [i,k] of names.entries())results[k]={
  raw:score(r=>r[i].raw),final:score(r=>r[i].plan),
  corrected:samples.filter(s=>s.runs[i].overrides.length).length
}
const report={seed:311,sampleType:'synthetic, named edits, held-out designs available for retrieval',
  editFeatures,
  heldOut:[...held],test:tests.length,retrieved,anchors,borrowed,checked,worst,uniqueV3Plans:geometry.size,
  modelSHA256:stats.modelSHA256,results}
writeFileSync(dir+'evaluation.json',JSON.stringify(report,null,2))
const failures=samples.flatMap(s=>{
  const row={...s,predicted:s.runs[2].plan}
  if(scoreEdits([row]).strict===1)return []
  const {text,kind,fields}=s
  return [{text,kind,fields,overrides:s.runs[2].overrides,expected:s.plan,actual:row.predicted}]
})
writeFileSync(dir+'failures.json',JSON.stringify(failures,null,2))
console.log('tests',tests.length,'retrieved',retrieved,'anchors',anchors,'borrowed',borrowed,'unique V3 plans',geometry.size,'logit error',worst)
for(const [k,v] of Object.entries(results)){
  for(const [part,s] of (k==='copy'?[['copy',v]]:[['raw',v.raw],['final',v.final]]))
    console.log(k,part,...['requested','untouched','strict'].map(name=>(s[name]*100).toFixed(2)+'%'))
}
for(const [k,s] of Object.entries(results.v3.final.byKind))console.log(k,s.requests,s.requested,s.untouched,s.strict)
