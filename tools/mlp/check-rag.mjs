import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {network} from '../../src/roles/mlp/network.js'
import {selectReferences} from '../../src/roles/mlp/references.js'
import {assemble} from '../../src/roles/mlp/predict.js'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {retriever} from '../../src/roles/archetypes/search.js'
import {normalize} from '../../src/roles/schema.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'

const read=file=>readFileSync('research/mlp/'+file)
const hash=file=>createHash('sha256').update(read(file)).digest('hex')
const json=file=>JSON.parse(read(file))
const stats=json('rag/training.json')
assert.equal(stats.v1SHA256,hash('ship-mlp.json'))
assert.equal(stats.datasetSHA256,hash('dataset.jsonl'))
assert.equal(stats.modelSHA256,hash('rag/ship-mlp-v2.json'))
assert.deepEqual(stats.reports.v1.all.mae,json('training.json').mae)
const v1=network(json('ship-mlp.json'))
const v2=network(json('rag/ship-mlp-v2.json'))
const finder=retriever(cards)
const maxError=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])))
const fixtures=json('rag/fixtures.json')
const used=new Set()
let worst=0
for(const {text,vector,refs,scores,without} of fixtures){
  const picks=refs.map(r=>({...r,card:cards.find(c=>c.id===r.id)}))
  const actual=v2(vector,picks)
  const empty=v2(vector,[])
  worst=Math.max(worst,maxError(scores,actual.scores),maxError(without,empty.scores))
  const path=picks.length>1?'multiple':picks[0]?.kind||'empty'
  used.add(path)
  if(path==='exact'){
    const selected=selectReferences(finder.rank(text,null),text)
    assert.equal(selected[0].card.id,picks[0].card.id)
    assert.equal(selected[0].kind,'exact')
    // Counterfactual at fixed BGE: the same prompt with another reference
    // must change the actual network outputs before the decoder runs.
    const other=[{...picks[0],card:cards.find(c=>c.id!==picks[0].card.id)}]
    assert(maxError(v2(vector,other).scores,actual.scores)>.01)
    assert.deepEqual(v1(vector,other),v1(vector,picks))
  }
  if(picks.length){
    assert(maxError(actual.scores,empty.scores)>.01)
    if(picks.length>1)assert(maxError(actual.scores,v2(vector,picks.slice(0,1)).scores)>.01)
  }else assert.deepEqual(actual,empty)
  const {raw,plan}=assemble(actual.fields,text,311)
  for(const p of [raw,plan]){
    assert.deepEqual(p,normalize(p))
    const loft=reshape(draftSections(p),p)
    assert(loft.length===65&&loft.every(row=>Object.values(row).every(x=>Number.isFinite(x)&&x>0)))
    assert(p.rig.masts.every((m,i)=>!i||m.x-p.rig.masts[i-1].x>=14))
    if(p.deck.guns&&p.deck.oars)assert(p.deck.bulwark&&p.deck.battery===2)
  }
}
assert(worst<.0001)
assert.deepEqual(used,new Set(['multiple','empty','alias','semantic','exact']))
assert.deepEqual(selectReferences([{card:cards[0],cosine:.33,score:.37}],'unknown'),[])
assert.deepEqual(stats.reports.v2.empty,stats.reports.v2NoReference.empty)
console.log({cases:fixtures.length,maxScoreError:worst,paths:[...used]})
