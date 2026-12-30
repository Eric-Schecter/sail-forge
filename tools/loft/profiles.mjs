// Export design covariates only. There are no decoder samples, lines or
// measurements in this interface, even for the held-out evaluation group.
import {cards} from '../../src/roles/archetypes/catalog.js'
import {features,hullConditions} from '../../src/loft/conditions.js'
import assert from 'node:assert/strict'

const held=new Set(['galliot','round-caravel','lorcha','bird-junk','skipjack','skuldelev-6'])
const designs=cards.map(c=>{
  const p=c.baseline
  const x=hullConditions(p,p.hullMix.map(v=>v/1000))
  assert(x.every(v=>Math.abs(v)<=1))
  return {id:c.id,split:held.has(c.id)?'test':'train',x:[...x]}
})
assert.equal(designs.filter(c=>c.split==='test').length,held.size)
process.stdout.write(JSON.stringify({features,designs}))
