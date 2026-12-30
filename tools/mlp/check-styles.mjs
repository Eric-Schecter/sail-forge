import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {styleNetwork,combineStyle,artDirection} from '../../src/roles/mlp/style-network.js'
import {stylePhrases} from '../../src/roles/mlp/style-input.js'
import {cards} from '../../src/roles/archetypes/catalog.js'
const dir='research/mlp/v4/'
const json=file=>JSON.parse(readFileSync(dir+file))
const hash=file=>createHash('sha256').update(readFileSync(dir+file)).digest('hex')
const vectors=(name,keys)=>{
  const data=new Float32Array(Uint8Array.from(readFileSync(dir+name)).buffer)
  assert.equal(data.length,512*keys.length)
  return new Map(keys.map((key,i)=>[key,data.subarray(i*512,i*512+512)]))
}
const stats=json('training.json'),{rows}=json('styles.json')
for(const [file,digest] of [['styles.json',stats.datasetSHA256],['ship-mlp-v4.json',stats.modelSHA256],
  ['../v3/ship-mlp-v3.json',stats.v3SHA256],['../rag/ship-mlp-v2.json',stats.v2SHA256]])assert.equal(hash(file),digest)
const model=json('ship-mlp-v4.json')
const run=styleNetwork(model),lookup=vectors('vectors.f32',json('texts.json'))
const test=rows.filter(r=>r.split==='test')
const train=rows.filter(r=>r.split==='train')
const names=new Set(train.map(r=>r.text))
assert(!test.some(r=>names.has(r.text)||r.card&&!stats.heldOut.includes(r.card)))
let worst=0
for(const {i,scores} of json('fixtures.json')){
  const {context,text}=rows[i]
  assert.equal(rows[i].split,'test')
  const actual=run(lookup.get(text),context).scores
  worst=Math.max(worst,...scores.map((v,j)=>Math.abs(v-actual[j])))
}
assert(worst<1e-3)
const perHead={},failures=[]
let exact=0,neutral=0,untouched=0
for(const {text,context,labels,card} of test){
  const pred=combineStyle([run(lookup.get(text),context)])
  let correct=true
  for(const key of Object.keys(model.classes)){
    const h=perHead[key]??={active:0,hits:0,spurious:0}
    if(labels[key]){h.active++;if(pred[key]===labels[key])h.hits++}
    else if(pred[key])h.spurious++
    if(pred[key]!==labels[key])correct=false
  }
  if(!Object.keys(labels).length){neutral++;if(correct)untouched++}
  if(correct)exact++
  else failures.push({text,card,labels,pred})
}
assert.equal(test.length,stats.test)
const dev=JSON.parse(readFileSync('tools/mlp/style-probes.json'))
const holdout=JSON.parse(readFileSync('tools/mlp/style-holdout.json'))
const probes=dev.concat(holdout)
for(const {text} of holdout)assert(!names.has(text)&&!dev.some(p=>p.text===text))
const examples=['霸气些','像一座海上移动堡垒，令人望而生畏','包铜船底，旧得满是风霜，青铜装饰','钢铁装甲，霸气些','黑檀木船身，银质装饰，神秘冷峻','不要钢铁装甲','轻快的巡河小船，钢制船壳，红帆','三桅战斗盖伦','坚不可摧的海上堡垒','保持船型，改成蓝帆']
const texts=[...new Set([...probes.map(r=>r.text),...examples].flatMap(stylePhrases))]
execFileSync(process.execPath,['tools/mlp/run.mjs','--style-probes'],{input:JSON.stringify(texts)})
const px=vectors('probes.f32',texts)
const group=n=>({passed:0,all:0,complete:0,probes:n})
const development=group(dev.length),blind=group(holdout.length)
const results=[]
for(const [i,{text,expect}] of [...probes,...examples.map(text=>({text}))].entries()){
  const card=cards.find(c=>c.id===(expect?stats.heldOut[i%stats.heldOut.length]:'royal-galley'))
  const {parts,decision}=await artDirection(text,{card},t=>px.get(t),run)
  const errors=[]
  if(expect){
    const score=i<dev.length?development:blind
    for(const [k,v] of Object.entries(expect)){
      score.all++
      if([v].flat().includes(decision[k]??'keep'))score.passed++
      else errors.push(k)
    }
    if(!errors.length)score.complete++
  }
  results.push({text,card:card.id,expect,errors,decision,parts})
  if(!expect||errors.length)console.log(text,JSON.stringify(decision),errors.join(','))
}
const report={model:stats.modelSHA256,worst,exact,test:test.length,perHead,neutral,untouched,development,blind}
writeFileSync(dir+'evaluation.json',JSON.stringify({...report,failures,results},null,2))
console.log(report)
assert(exact>=.65*test.length&&untouched>=neutral*.75,'Unexpected style regression')
