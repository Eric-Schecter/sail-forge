import {readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {retriever} from '../../src/roles/archetypes/search.js'
import {selectReferences} from '../../src/roles/mlp/references.js'
import {editRequest} from '../../src/roles/mlp/edit-input.js'
import {stylePhrases} from '../../src/roles/mlp/style-input.js'

const dir='research/mlp/v4/'
const read=f=>readFileSync(dir+f)
const json=f=>JSON.parse(read(f))
const model=json('ship-mlp-v4.json'),stats=json('training.json').composition
const data=json('compositions.json')
assert.equal(createHash('sha256').update(read('compositions.json')).digest('hex'),stats.datasetSHA256)
assert(!data.rows.some(r=>data.held.includes(r.card)||['幽灵船','钢铁装甲'].every(s=>r.parts.includes(s))))
const royal='royal-galley'
const cases=[
  ['皇家加莱幽灵船，钢铁装甲',royal,'steel',8],
  ['钢铁装甲，皇家加莱幽灵船',royal,'steel',8],
  ['皇家幽灵加莱船，钢铁装甲',royal,'steel',8],
  ['皇家加莱船，幽灵船，钢铁装甲',royal,'steel',8],
  ['皇家加莱船，覆盖铆接钢板的幽灵船',royal,'steel',8],
  ['皇家加莱船，亡灵战舰，铁甲',royal,'iron',8],
  ['皇家加莱幽灵船，钢铁装甲，不要纹章',royal,'steel',0],
  ['皇家加莱船，幽灵船，不要钢铁装甲',royal,null,8],
  ['皇家加莱幽灵船，钢铁装甲，帆布完整',royal,'steel',8,false,true],
  ['皇家加莱幽灵船，钢铁装甲，不要绿光',royal,'steel',8,true,false],
  ['皇家加莱船，钢铁装甲',royal,'steel',7,false,false],
  ['皇家加莱船，黑帆海盗船，钢铁装甲',royal,'steel',7,false,false],
  ['奥斯曼加莱赛船，幽灵船，钢铁装甲','ottoman-galleass','steel',9],
  ['西班牙幽灵盖伦，钢铁装甲','galleon','steel',8],
  ['维京长幽灵船，钢铁装甲','longship','steel',0],
  ['荷兰福禄特船，幽灵船，铜皮船底','fluyt','copper',0],
  ['维京长船，幽灵船，钢铁装甲','longship','steel',0],
  ['维京长船，钢铁装甲，残帆','longship','steel',0,true,false],
  ['维京长船，钢铁装甲，不要幽灵船','longship','steel',0,false,false]
]
const finder=retriever(cards)
const cache=new Set(finder.documents)
function collect(s){
  const ranked=finder.rank(s),refs=selectReferences(ranked,s)
  const masked=editRequest(s,ranked,refs)?.sentence??s
  for(const k of [s,masked,...stylePhrases(masked)])cache.add(k)
}
for(const [s] of cases){
  collect(s)
  for(const {name,fragment,span} of finder.interrupted(s,finder.rank(s))){
    cache.add(fragment)
    collect(s.replace(span,name+'，'+fragment+'，'))
  }
}
const texts=[...cache]
execFileSync(process.execPath,['tools/mlp/run.mjs','--style-probes'],{input:JSON.stringify({composition:texts})})
const vectors=new Float32Array(Uint8Array.from(read('composition-probes.f32')).buffer)
assert.equal(vectors.length,512*texts.length)
finder.embed=s=>{
  const i=texts.indexOf(s)
  assert(i>=0,'Missing BGE embedding for '+s)
  return vectors.subarray(i*512,i*512+512)
}
finder.useIndex({signature:finder.signature,vectors:finder.documents.map(s=>Array.from(finder.embed(s)))})
const weights={2:json('../rag/ship-mlp-v2.json'),3:json('../v3/ship-mlp-v3.json'),4:model}
globalThis.location={href:'https://shipyard.invalid/'}
globalThis.fetch=async url=>{
  const v=url.pathname.match(/^\/ship-mlp-v([234])\.json$/)?.[1]
  assert(weights[v])
  return {ok:true,json:async()=>weights[v]}
}
async function check(enabled){
  // Isolate the contribution of the fusion network; same frozen heads,
  // design constraints, BGE vectors, and runtime in both measurements.
  weights[4]=enabled?model:{...model,composition:null}
  const {predict}=await import('../../src/roles/mlp/predict.js?composition='+Number(enabled))
  const report=[]
  for(const [s,id,surface,device,torn=true,light=true] of cases){
    const {plan:p,inheritance,art}=await predict(s,311,finder,4)
    const {name,baseline:b}=cards.find(c=>c.id===id)
    const rig=plan=>plan.rig.masts.map(m=>m.sail).join('/')
    const checks={ship:inheritance.base===name,rig:rig(p)===rig(b),oars:p.deck.oars===b.deck.oars,
      metal:(p.armor??null)===surface,device:p.paint.emblem===device,torn:!!p.finish.tatter===torn,
      light:!!p.finish.ghostlight===light}
    const miss=Object.keys(checks).filter(k=>!checks[k])
    if(enabled&&miss.length)console.log(s,miss,inheritance.base,art.decision)
    report.push({s,miss,base:inheritance.base,rig:rig(p),oars:p.deck.oars,armor:p.armor,emblem:p.paint.emblem,finish:p.finish,art:art.decision})
  }
  console.log(enabled?'With mixer':'Without mixer',report.filter(r=>!r.miss.length).length,'/',report.length)
  return report
}
const without=await check(false),withMixer=await check(true)
writeFileSync(dir+'composition-check.json',JSON.stringify({without,withMixer},null,2))
assert(withMixer.every(r=>!r.miss.length))
