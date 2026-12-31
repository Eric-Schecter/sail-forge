import assert from 'node:assert/strict'
import {cards,compileCard} from '../../src/roles/archetypes/catalog.js'
import {normalize} from '../../src/roles/schema.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'
import {surfaceProgram,surfaceBuilder} from '../../src/roles/surface-program.js'
import {assembly,groupWork} from '../../src/roles/yard-sequence.js'
import {buildingBerth} from '../../src/roles/yard-works.js'

for(const id of ['polynesian-catamaran','geobukseon','first-rate','royal-galley']){
  const card=cards.find(c=>c.id===id)
  const p=normalize({...compileCard(card,311),endVersion:2,deckVersion:2,ornamentVersion:2,rigVersion:2,loftVersion:2,materialVersion:2})
  const program=surfaceProgram(p,reshape(draftSections(p),p),false)
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(p))),p)
  const {ops,skins,info}=program
  assert.equal(skins.length,p.deck.twin?4:2)
  if(id==='polynesian-catamaran'){
    assert.equal(p.deck.twin,1)
    assert.equal(info.equipment.guns,0)
    // Two separate keels and no hull skin across the water channel.
    for(let i=0;i<=64;i++)for(let j=0;j<=32;j++){
      const [l,r,a,b]=skins.map(op=>op.args[3](i/64,j/32)[0])
      assert(l.z<=a.z&&a.z<0&&b.z>0&&b.z<=r.z)
      if(!j||!i||i===64)assert(l.equals(a)&&r.equals(b))
      if(i===32&&j===32)assert(b.z-a.z>p.beam*32/p.length*.3)
    }
  }else if(id==='geobukseon'){
    assert.equal(p.deck.carapace,1)
    const top=ops.find(o=>o.part==='Carapace'&&o.name==='cannon'&&o.kind==='grid').args[3]
    assert(top(.5,.5).y>top(.5,0).y+1)
    assert.equal(info.equipment.crates,0)
    assert.equal(info.equipment.guns,16)
    assert.equal(program.pins.length,20)
  }else if(id==='first-rate'){
    assert.equal(p.deck.guns,3)
    const lids=ops.filter(op=>op.part==='Broadside'&&op.kind==='box'&&op.name==='red')
    assert.equal(lids.length,2*(14+13+12))
    assert.equal(info.equipment.guns,lids.length)
    for(const sign of [-1,1]){
      const rows=[0,1,2].map(j=>lids.filter(o=>Math.sign(o.args[1].z)===sign&&o.note.includes('下中上'[j]+'层')))
      assert.deepEqual(rows.map(r=>r.length),[14,13,12])
      const heights=rows.map(row=>row.map(o=>o.args[1]).sort((a,b)=>Math.abs(a.x)-Math.abs(b.x))[0].y)
      assert(heights[0]>0&&heights[1]-heights[0]>.5&&heights[2]-heights[1]>.5)
    }
  }
  const mats=Object.fromEntries(program.materials.map(k=>[k,{}]))
  const writer=surfaceBuilder(program,mats)
  writer.advance(program.tasks.length)
  const group=writer.finish(p.length/32)
  const berth=buildingBerth(p,program.skins,{...mats,cannon:{},lamp:{},tar:{},black:{},gold:{},paint:{},hull:{},steel:{}})
  let vertices=0
  const parts=group.children.map(mesh=>{
    const firstVertex=vertices,vertexCount=mesh.geometry.index.count
    vertices+=vertexCount
    return {mesh,firstVertex,vertexCount}
  })
  const plan=assembly(parts,groupWork(program.ops),p,berth,vertices,true,{})
  let prev=0
  for(let t=0;t<=1000;t++){
    const {ranges,model}=plan.sample(t,false)
    assert(Number.isInteger(model)&&model>=prev&&model<=program.total)
    prev=model
    let end=0
    for(const {firstVertex,vertexCount} of ranges){
      assert(firstVertex>=end&&vertexCount>0)
      assert(firstVertex%3===0&&vertexCount%3===0)
      end=firstVertex+vertexCount
      assert(end<=vertices+berth.vertices.length/20)
    }
  }
  assert.equal(prev,program.total)
  console.log(id,prev,'triangles. 1001 frames in range')
}
