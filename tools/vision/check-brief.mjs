// Offline fusion unit tests only. Compiled plans stand in for image predictions
// and the V3/V4 proposals are synthetic. This does not measure recognition.
import assert from 'node:assert/strict'
import {cards,compileCard} from '../../src/roles/archetypes/catalog.js'
import {finishDesign} from '../../src/roles/archetypes/main.js'
import {advancePassage} from '../../src/roles/propulsion.js'
import {fuseBrief,imageInstructions} from '../../src/roles/vision/brief.js'

const card=id=>finishDesign(compileCard(cards.find(c=>c.id===id),311),{})
const base=card('royal-galley')
const photo={plan:base,fields:{'rig.masts.0.sail':{mask:true,confidence:.95}}}
// Confident, unrelated proposals must not change the image's identity.
const fields={source:1,transfer:'borrowHull',count:5,sail:'square3',cloth:'#312f36',
  guns:2,outfit:'trade',rowing:'add',pairs:28,beam:'more',beamDelta:.1}
const confidence=Object.fromEntries(Object.keys(fields).map(k=>[k,.99]))
const edit={fields,confidence,art:{decision:{}}}
const ghost={...edit,art:{decision:{profile:'tall',patina:'ashen',canvas:'torn',
  light:'jade',tatter:69,ghostlight:82,surface:'steel',coverage:93,thickness:77}}}
const snapshot=structuredClone({photo,edit,ghost})
const run=(text,proposal=edit,image=photo)=>fuseBrief(image,imageInstructions(text),proposal)
const sails=p=>p.rig.masts.map(m=>m.sail)

for(const text of ['', '保留原来的白帆，桅杆不变', '不要改成三桅']){
  const cmd=imageInstructions(text)
  assert.equal(cmd.text,'')
  assert.deepEqual(fuseBrief(photo,cmd).plan,base)
}
const spectral='改成三桅，钢铁装甲，幽灵风格'
const armored=run(spectral,ghost).plan
assert.deepEqual(sails(armored),['lateen','lateen','lateen'])
assert.equal(armored.armor,'steel')
for(const key of ['coverage','thickness','tatter','ghostlight'])
  assert.equal(armored.finish[key],ghost.art.decision[key],key)
for(const key of ['seed','type','hullMix','length','beam','hull','deck'])
  assert.deepEqual(armored[key],base[key],key)
assert.equal(run('幽灵风格',ghost).plan.armor,base.armor)
assert.deepEqual(run('重装钢铁装甲').plan.deck,base.deck)

const repaint='改成红色船帆，去掉划桨，保留原来的桅杆和帆型'
assert.deepEqual(imageInstructions(repaint),{text:'改成红色船帆，去掉划桨',keep:'保留原来的桅杆和帆型'})
const red=run(repaint).plan
assert.deepEqual(red,{...base,deck:{...base.deck,oars:0},paint:{...base.paint,sail:'#a82c25',ink:'#ffda84'}})
assert.deepEqual(run('改成三桅，保留原来的桅杆').plan,base)
const current=card('galleon')
const locked=fuseBrief(photo,imageInstructions(repaint),edit,{paint:true,deck:true},current).plan
assert.deepEqual(locked.paint,current.paint)
assert.deepEqual(locked.deck,current.deck)
assert.deepEqual(locked.rig,base.rig)

assert.deepEqual(run('所有桅杆改为三角帆').plan,base)
assert.deepEqual(sails(run('改成三层横帆').plan),['square3','square3'])
assert.deepEqual(sails(run('第一桅改成横帆').plan),['square2','lateen'])
assert.equal(run('增加一根桅杆').plan.rig.masts.length,3)
const implicit='更改帆型'
const lower={...edit,confidence:{...confidence,sail:.86}}
assert.deepEqual(run(implicit,lower).plan,base)
assert.deepEqual(run(implicit,{...edit,fields:{...fields,source:2}}).plan,base)
const high=run(implicit)
assert.deepEqual(high.fusion.accepted,['sail'])
assert.deepEqual(sails(high.plan),['square3','square3'])
assert.deepEqual(sails(run(implicit,lower,{plan:base,fields:{}}).plan),['square3','square3'])

// With canvas stowed, the same vessel can only move under oars.
function travel(plan){
  const sea={time:10}
  advancePassage(sea,{length:plan.length,rigged:true,pairs:plan.deck.oars},9.2,1)
  return sea.distance
}
assert(travel(base)>0)
assert.equal(travel(red),0)
const sampan={plan:card('sampan'),fields:{}}
for(const text of ['去掉划桨','无桅，去掉划桨']){
  const drift=run(text,edit,sampan).plan
  assert.equal(drift.deck.oars,0)
  assert.equal(drift.rig.masts.length,0)
}
assert.deepEqual({photo,edit,ghost},snapshot,'Fusion mutated its inputs')
console.log('Image + text fusion unit tests passed (synthetic decisions, no inference)')
