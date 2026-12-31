import assert from 'node:assert/strict'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {assembleEdit} from '../../src/roles/mlp/predict.js'
import {normalize} from '../../src/roles/schema.js'
import {stylePhrases} from '../../src/roles/mlp/style-input.js'
import {retriever} from '../../src/roles/archetypes/search.js'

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
assert.deepEqual(stylePhrases('甲船，铁甲船，钢甲船，乙船，装甲船'),['铁甲船','钢甲船','装甲船'])
const finder=retriever(cards)
for(const phrase of ['铁甲战舰','欧洲铁甲船','铁甲船身','钢铁装甲船'])
  assert(!finder.rank(phrase,null).some(r=>r.alias&&r.card.id==='tekkosen'),phrase)
const plated=cards.find(c=>c.id==='tekkosen')
assert.equal(plated.baseline.armor,'iron')
assert.equal(cards.find(c=>c.id==='atakebune').baseline.rig.masts.length,0)
for(const seed of [311,17,2026]){
  const edit=(sentence,art={})=>assembleEdit(fields,[{card:plated}],{sentence:'甲船，'+sentence},seed,art).plan
  const p=edit('')
  assert.equal(p.armor,'iron')
  assert.equal(p.deck.lattice,1)
  assert.equal(p.deck.outfit,'war')
  assert.equal(p.deck.oars,24)
  assert.deepEqual(p.rig.masts.map(m=>m.sail),['square1'])
  assert.equal(edit('钢铁装甲').armor,'steel')
  assert.equal(edit('霸气些',{surface:'steel'}).armor,'iron')
  const wood=edit('去掉铁甲')
  assert.equal(wood.armor,undefined)
  assert.deepEqual(wood.deck,p.deck)
  assert.deepEqual(wood.rig,p.rig)
}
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
