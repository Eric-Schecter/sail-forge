import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {retriever} from '../../src/roles/archetypes/search.js'
import {selectReferences} from '../../src/roles/mlp/references.js'
import {editRequest,inputRevision} from '../../src/roles/mlp/edit-input.js'

const dir='research/mlp/v3/'
const held=new Set(JSON.parse(readFileSync('research/mlp/training.json')).heldOutBases)
const train=cards.filter(c=>!held.has(c.id))
const narrow=retriever(train),full=retriever(cards)
const rows=readFileSync(dir+'edits.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s))
const all=new Set(rows.map(r=>r.text))
assert.equal(rows.length,all.size)
for(const r of rows){
  assert.equal(r.split,held.has(r.base)?'test':'train')
  if(r.donor)assert.equal(held.has(r.donor),held.has(r.base))
}
// Contrast examples teach when to ask the general V2 generator for a new
// concept. A pure semantic match never routes to the editing head.
for(const [i,a] of train.entries()){
  const b=train[(i+17)%train.length]
  for(const text of [
    '融合'+a.name+'和'+b.name+'的风格，设计一艘新船',
    '结合'+b.name+'与'+a.name+'的优点，重新设计一艘远洋商船',
    '以'+a.name+'为灵感自由想象，不用照搬原型',
    '从零设计有点像'+a.name+'的新式战船',
    '参考'+b.name+'和'+a.name+'的轮廓，大胆创新',
    '把'+a.name+'和'+b.name+'混合成一艘新的探险船',
    '别照原样，重新构思一艘'+a.name,
    '有'+a.name+'感觉的幻想帆船，随意创作'
  ]){
    if(all.has(text))continue
    rows.push({text,split:'train',kind:'free'})
    all.add(text)
  }
}
const info=[],features=[],missed=[]
for(const {text,split,kind,base,donor} of rows){
  // Named matches outrank all other hits. Offline extraction does not need
  // vectors for tiebreaking. The live evaluation reruns the full ranker.
  const ranked=(split==='train'?narrow:full).rank(text,null)
  const refs=selectReferences(ranked,text)
  const request=editRequest(text,ranked,refs)
  const ids=refs.map(r=>r.card.id)
  if(split==='train')assert(ids.every(id=>!held.has(id)))
  if(!request||base&&!ids.includes(base)||donor&&!ids.includes(donor)){
    missed.push({text,ids,kind,split})
    continue
  }
  info.push({text,ids,sentence:request.sentence,kind,split})
  features.push(request.extra)
}
const data=new Float32Array(features.length*features[0].length)
features.forEach((v,i)=>data.set(v,i*v.length))
writeFileSync(dir+'extra.f32',Buffer.from(data.buffer))
writeFileSync(dir+'features.json',JSON.stringify({info,missed,inputRevision,
  trainCards:Object.fromEntries(train.map(c=>[c.id,c.baseline]))}))
console.log('Matched',info.length,'missed',missed.length,missed.slice(0,3))
