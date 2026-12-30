import assert from 'node:assert/strict'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {assembleEdit} from '../../src/roles/mlp/predict.js'
import {normalize} from '../../src/roles/schema.js'

// Pass through all learned edit gates, so these cases isolate the
// explicit directives applied after prediction. The browser test exercises
// retrieval, model inference, construction and the actual GLB together.
const fields={source:1}
for(const key of ['length','beam','count','sail','height','guns','outfit','rowing','cloth'])fields[key]='keep'
const royal=cards.find(c=>c.id==='royal-galley')
function plan(sentence,card=royal){
  return assembleEdit(fields,[{card}],{sentence:'甲船，'+sentence},311).plan
}
const start=plan('')
const actual=plan('钢铁装甲，霸气些')
assert.equal(actual.armor,'steel')
assert(actual.beam>start.beam&&actual.hull.mid>start.hull.mid&&actual.deck.ram>start.deck.ram)
assert.equal(actual.deck.oars,start.deck.oars)
assert.deepEqual(actual.rig.masts.map(m=>m.sail),start.rig.masts.map(m=>m.sail))
assert.deepEqual(normalize(JSON.parse(JSON.stringify(actual))),actual)
assert.equal(normalize({...start,armor:'other'}).armor,undefined)
assert.deepEqual(plan('钢铁装甲，霸气些，保持帆装不变').rig,start.rig)
assert.equal(plan('霸气些，帆色不变').paint.sail,start.paint.sail)
assert.equal(plan('铁甲，霸气些，蓝帆，低舷，不要炮').paint.sail,plan('蓝帆').paint.sail)
assert(plan('铁甲，霸气些，低舷').hull.mid<0)
assert.equal(plan('霸气些').armor,undefined)
assert.deepEqual(plan('不要太霸气'),start)
assert.deepEqual(plan('不要重装甲'),start)
for(const s of ['不装甲板炮','不要钢铁装甲','钢铁色的帆','没有铁甲','钢铁装甲，去掉装甲','no steel armour','iron cannon'])
  assert.equal(plan(s).armor,undefined,s)
for(const card of cards){
  const base=plan('',card)
  for(const [s,metal] of [['钢铁装甲','steel'],['铁甲','iron']]){
    const out=plan(s,card)
    assert.equal(out.armor,metal)
    for(const key of ['length','beam','deck','hull','rig'])assert.deepEqual(out[key],base[key],card.id+' '+key)
    assert.equal(out.paint.sail,base.paint.sail)
  }
}
console.log('Armour and style directives passed across '+cards.length+' reference ships')
