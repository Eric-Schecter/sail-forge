// A sailing merchantman carries freight on deck, never from the hoist.
import assert from 'node:assert/strict'
import {workshop} from '../../src/mesh.js'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {normalize} from '../../src/roles/schema.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'
import {shipwright} from '../../src/design/hull.js'
import {outfit} from '../../src/roles/outfit.js'

for(const id of ['cog','east-indiaman','masula']){
  const {baseline}=cards.find(c=>c.id===id)
  const plan=normalize({...baseline,seed:311,loftVersion:2,endVersion:2,deckVersion:2,rigVersion:2})
  const ship=shipwright(workshop({}),plan,reshape(draftSections(plan),plan))
  const shop=workshop({}),tops=new Map()
  let crates=0,stack
  const emit=shop.box
  shop.box=(material,p,w,h,d,...rest)=>{
    emit(material,p,w,h,d,...rest)
    if(material==='hull'){
      shop.inspect((_,key)=>assert.equal(key,'Lashings and hold cargo / hull',id))
      stack=p.x+','+p.z
      const support=tops.get(stack)??ship.deck(p.x/32+.5)
      assert(Math.abs(p.y-h/2-support)<1e-6,id+' unsupported crate')
      tops.set(stack,p.y+h/2)
      crates++
    }else if(stack&&(material==='paint'||material==='hemp')){
      // The next layer rests on the top bands, not the wooden core.
      tops.set(stack,Math.max(tops.get(stack),p.y+h/2))
    }
  }
  const inventory=outfit(shop,ship,plan)
  assert(crates>0&&crates===inventory.crates,id+' cargo count')
  assert.equal(crates>tops.size,id==='east-indiaman',id+' stacked cargo')
  assert.equal(inventory.guns>0,id==='east-indiaman',id+' armed merchantman')
  assert.equal(inventory.derricks,id==='masula'?0:1,id+' oar clearance')
  // Include the actual widths of the slats, tackle and boom in the rail check.
  shop.inspect(batches=>{
    for(const [key,{p}] of batches)for(let i=0;i<p.length;i+=3)
      assert(Math.abs(p[i+2])<=ship.width(p[i]/32+.5),id+' outboard '+key)
  })
  console.log(id,crates,'crates on',tops.size,'deck positions')
}
