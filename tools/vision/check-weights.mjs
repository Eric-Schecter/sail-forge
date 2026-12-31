// Fast checks for conditional weighting. No model, image cache or GPU required.
import assert from 'node:assert/strict'
import {attribute,sailDecision} from '../../src/roles/vision/fusion.js'

const ctx={
  rows:[{weight:1,p:{rig:{masts:[{sail:'lug'},{sail:'lug'}]}}}],
  heads:{
    sail0:{value:'lug',probabilities:{lug:.95,square1:.05}},
    count:{value:2,confidence:.96,probabilities:{2:.96,3:.04}},
    view:{probabilities:{end:0}}
  },
  lead:1,support:1,side:1,spars:1
}
const patch={x:.3,y:.4,value:'square2',probabilities:{square2:.99,lateen:.01}}
const neighbor={x:.7,y:.4,value:'lug',probabilities:{lug:1}}
const read=(sails,c=ctx)=>sailDecision(c,sails,0,2,'lug')
const strong=read([patch,neighbor])
const weak=read([{...patch,probabilities:{square2:.36,lateen:.33,gaff:.31}},neighbor])
const overlap=read([patch,{...neighbor,x:.32}])
const aligned=read([patch,{...patch,x:.32}])
const end=read([patch,neighbor],{...ctx,heads:{...ctx.heads,view:{probabilities:{end:1}}}})
const absent=read()
const count=attribute(ctx,'count')

assert.equal(count.weights.local,0)
assert.equal(absent.weights.local,0)
assert.equal(absent.prediction,'lug')
assert.equal(end.weights.local,0)
assert.equal(strong.prediction,'square2')
assert(strong.weights.local>weak.weights.local)
assert(strong.weights.local>aligned.weights.local)
assert(aligned.weights.local>overlap.weights.local)
assert.equal(aligned.tiersInferred,true)
assert.equal(aligned.prediction,'square1')
assert.equal(aligned.tierWeights,undefined)
const tierCtx={...ctx,heads:{...ctx.heads,sail0:{value:'square3',probabilities:{square3:1}}}}
const sharedTier=read([patch,{...patch,x:.32}],tierCtx)
assert.equal(sharedTier.tierWeights.local,0)
assert.equal(sharedTier.prediction,'square3')
for(const output of [strong,weak,overlap,aligned,end,absent,count,sharedTier]){
  assert(output.confidence>=0&&output.confidence<=1)
  for(const weights of [output.weights,output.tierWeights].filter(Boolean)){
    const a=Object.values(weights)
    assert(a.every(x=>x>=0&&x<=1))
    assert(Math.abs(a.reduce((x,y)=>x+y,0)-1)<1e-9)
  }
}
console.log('OK: dynamic weights, missing input, foreshortening, disagreement and tier overlap')
