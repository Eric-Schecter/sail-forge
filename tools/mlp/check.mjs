import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {network} from '../../src/roles/mlp/network.js'
import {assemble} from '../../src/roles/mlp/predict.js'
import {normalize} from '../../src/roles/schema.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'

const read=file=>readFileSync('research/mlp/'+file)
const json=file=>JSON.parse(read(file))
const stats=json('training.json')
const hash=file=>createHash('sha256').update(read(file)).digest('hex')
assert.equal(hash('ship-mlp.json'),stats.modelSHA256)
assert.equal(hash('dataset.jsonl'),stats.datasetSHA256)
const net=network(json('ship-mlp.json'))
assert.throws(()=>net([]))
assert.throws(()=>net(Array(512).fill(NaN)))
let worst=0,checked=0
const fixtures=json('fixtures.json')
for(const {vector,scores,text} of fixtures){
  const {scores:actual,fields}=net(vector)
  assert.equal(scores.length,actual.length)
  scores.forEach((x,i)=>{worst=Math.max(worst,Math.abs(x-actual[i]))})
  const predict=(t,seed=311)=>assemble(fields,t,seed)
  const a=predict(text)
  assert.deepEqual(a,predict(text))
  assert.notDeepEqual(a.raw.hull,predict(text,7132).raw.hull)
  const cases=[
    [text,()=>true],
    ['无桅无炮靠12对桨前进',p=>!p.rig.masts.length&&p.deck.oars===12&&!p.deck.guns],
    ['双桅硬帆，12对桨，双层火炮，长48米，宽10米',p=>p.length===48&&p.beam===10&&
      p.rig.masts.length===2&&p.rig.masts.every(m=>m.sail==='lug')&&p.deck.guns===2&&p.deck.oars===12&&p.deck.bulwark>0],
    ['四桅白帆无炮无桨',p=>p.rig.masts.length===4&&!p.deck.oars&&!p.deck.guns&&p.paint.sail==='#fff7e9'],
    ['五桅蓝色三角帆无炮',p=>p.rig.masts.length===5&&p.rig.masts.every(m=>m.sail==='lateen')&&!p.deck.guns],
    ['不装桅杆也不要桨',p=>!p.rig.masts.length&&!p.deck.oars],
    ['配备划桨和红色硬帆的双桅探险船',p=>p.rig.masts.length===2&&p.deck.outfit==='scout'&&p.deck.oars>0&&p.paint.sail==='#c5382c']
  ]
  for(const [prompt,valid] of cases){
    const {raw,plan}=predict(prompt)
    assert.deepEqual(raw,a.raw)
    assert(valid(plan),prompt+' '+JSON.stringify(plan))
    for(const p of [raw,plan]){
      assert.deepEqual(normalize(p),p)
      const sections=reshape(draftSections(p),p)
      assert(sections.length===65&&sections.every(row=>Object.values(row).every(x=>Number.isFinite(x)&&x>0)))
      assert(p.rig.masts.every((m,i)=>!i||m.x>=p.rig.masts[i-1].x+14))
      if(p.deck.guns&&p.deck.oars)assert(p.deck.bulwark&&p.deck.battery===2)
    }
    checked++
  }
}
assert(worst<.0001)
console.log({fixtures:fixtures.length,maxFloatError:worst,checks:checked})
