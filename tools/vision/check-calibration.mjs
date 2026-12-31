// Sanity checks without screenshots or a second DINO inference.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {sailDecision} from '../../src/roles/vision/fusion.js'
import {visionNetwork} from '../../src/roles/vision/network.js'
import {imagePlan} from '../../src/roles/vision/design.js'
import {family} from './unified-scores.mjs'

function patch(x,p){
  return {x,y:.45,value:p>.5?'gaff':'lateen',probabilities:{gaff:p,lateen:1-p}}
}
const scene=patch(.25,.06)
const ctx={calibrated:true,lead:.93,support:1,spars:1,similarity:.8,
  heads:{sail0:scene,sail1:scene,view:{probabilities:{end:0}}},
  rows:[{weight:1,p:{rig:{masts:[{sail:'lateen'},{sail:'lateen'}]}}}]}
const read=(center,other,near,far,settings={})=>{
  const pair=p=>[patch(.25,p),patch(.75,other)]
  return sailDecision({...ctx,probes:{narrow:pair(near),wide:pair(far)},...settings},pair(center),0,2,'lateen')
}
const changed=read(.99,.01,.995,.995),unstable=read(.99,.01,.01,.01)
const repeated=read(.99,.99,.995,.995)
assert.equal(changed.prediction,'gaff','strong single-mast edits survive')
assert(changed.localConfidence>unstable.localConfidence)
assert(changed.weights.local>repeated.weights.local)
assert.equal(unstable.prediction,'lateen')
assert.equal(read(.99,.01,.995,.995,{heads:{...ctx.heads,view:{probabilities:{end:1}}}}).weights.local,0)
assert.equal(sailDecision(ctx,null,0,2,'lateen').weights.local,0)
assert.deepEqual(read(.99,.01,.995,.995,{probes:null}),read(.99,.01,.995,.995,{calibrated:false}))

const load=k=>JSON.parse(readFileSync('models/vision-'+k+'.json'))
const index=load('index'),mlp=load('style')
const before=visionNetwork({index,mlp}),after=visionNetwork({index,mlp,calibrated:true})
assert.throws(()=>visionNetwork({index,mlp:load('unified'),calibrated:true}))
const d=index.dimensions
const buf=Buffer.from(index.rows,'base64')
const v=new Int8Array(buf.buffer,buf.byteOffset,d),len=Math.hypot(...v)
const hit=Float32Array.from(v,x=>x/len),miss=hit.map(x=>-x)
const patches=Float32Array.from({length:256*d},(_,i)=>hit[i%d])
const sample={rgba:new Uint8ClampedArray(224*224*4).fill(255),x:0,y:0,w:224,h:224}
assert.ok(before(miss,patches,sample).inspiration)
assert.deepEqual(before(miss,patches,sample),after(miss,patches,sample))
const old=before(hit,patches),now=after(hit,patches)
for(const field of ['sails','choice','heads','references','count'])assert.deepEqual(old[field],now[field])
const current=imagePlan(old,311).plan
assert.deepEqual(imagePlan(now,498,{rig:true},current).plan.rig,current.rig)
assert.deepEqual(imagePlan({...now,calibrated:false},311),imagePlan(old,311))
console.log('OK: crop disagreement, repeated conflicts, single edits, end views, fallback, locks, inspiration')

if(process.argv.includes('--validation')){
  const {data}=JSON.parse(readFileSync('research/vision/calibrated/validation.json'))
  let n=0
  for(const {prediction:p} of data){
    const a=imagePlan({...p,calibrated:false},311),b=imagePlan(p,311)
    assert.equal(a.plan.rig.masts.length,b.plan.rig.masts.length)
    for(let i=0;i<b.plan.rig.masts.length;i++){
      const key='rig.masts.'+i+'.sail'
      const x=a.fields[key],y=b.fields[key]
      assert(y.calibrated)
      for(const value of [y.localConfidence,y.confidence,y.stability])assert(value>=0&&value<=1)
      const weights=Object.values(y.weights)
      assert(weights.every(w=>w>=0&&w<=1))
      assert(Math.abs(weights.reduce((s,w)=>s+w,0)-1)<1e-9)
      if(family(x.prediction)==='square'&&family(y.prediction)==='square'){
        assert.equal(y.prediction,x.prediction)
        assert.deepEqual(y.tierWeights,x.tierWeights)
      }
      n++
    }
  }
  console.log('Validation replay',data.length,'images',n,'predicted masts')
}
