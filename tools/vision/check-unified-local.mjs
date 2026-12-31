// Focused intervention on one validation pair. The test holds the CLS
// descriptor (and therefore retrieval) fixed, swapping only 18 of 256 tokens.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {visionNetwork} from '../../src/roles/vision/network.js'
import {imagePlan} from '../../src/roles/vision/design.js'
import {tokens} from './tokens.mjs'

const load=k=>JSON.parse(readFileSync('models/vision-'+k+'.json'))
const style=process.argv.includes('--style')
const index=load('index'),mlp=load(style?'style':'unified')
assert.equal(mlp.version,2)
if(style)assert.equal(mlp.revision,3)
assert.throws(()=>visionNetwork({index,mlp,rig:load('rig')}))
assert.throws(()=>visionNetwork({index,mlp:{...mlp,weights:mlp.weights.slice(4)}}))
const predict=visionNetwork({index,mlp})
const [a,b]=['lateen','square1'].map(s=>tokens('research/vision/rig/frames/val-24109-royal-galley-0-'+s+'.jpg'))
assert.throws(()=>predict(a.vector))
const old=predict(a.vector,a.patches)
assert.deepEqual(old,predict(a.vector,a.patches))
assert.equal(old.count.prediction,2)
// Keep the original V2 intervention window identical across revisions.
// Recomputing it from each model's locator can shift the rows by a token.
const cx=7,cy=7
assert(Math.abs(old.sails[1].x*16-(cx+.5))<1&&Math.abs(old.sails[1].y*16-cy)<1)
const edited=a.patches.slice()
for(let row=cy-3;row<cy+3;row++){
  for(let col=cx-1;col<=cx+1;col++){
    const start=(row*16+col)*384
    edited.set(b.patches.subarray(start,start+384),start)
  }
}
const result=predict(a.vector,edited)
assert.deepEqual(result.references,old.references)
assert.equal(result.choice.id,old.choice.id)
assert.equal(result.count.prediction,old.count.prediction)
const sails=p=>p.plan.rig.masts.map(m=>m.sail)
const before=imagePlan(old,311),after=imagePlan(result,311)
assert.deepEqual(sails(before),['lateen','lateen'])
assert.deepEqual(sails(after),['lateen','square1'])
assert.deepEqual(result.sails.map(s=>s.value),sails(after))
assert.deepEqual(imagePlan(result,311,{rig:true},before.plan).plan.rig,before.plan.rig)
console.log('V'+(mlp.revision??2),'validation pair OK. Same CLS and retrieval, 18 patch tokens changed, only the second sail label switched. Rig lock preserved.')
