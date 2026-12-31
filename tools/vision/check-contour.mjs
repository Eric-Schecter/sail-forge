// Select mixing weights only on the established 1464 validation images.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {unpackHalf,visionNetwork} from '../../src/roles/vision/network.js'
import {imagePlan} from '../../src/roles/vision/design.js'
import {contourReader} from '../../src/roles/vision/contour.js'
import {evidence,sailDecision} from '../../src/roles/vision/fusion.js'
import {family} from './unified-scores.mjs'
import {tokens} from './tokens.mjs'
import {cards} from '../../src/roles/archetypes/catalog.js'

const root='research/vision/',dir=root+'contour/'
const {data,sha}=JSON.parse(readFileSync(root+'calibrated/validation.json'))
const bytes=readFileSync('models/vision-contour.json')
const model=JSON.parse(bytes)
const hash=b=>createHash('sha256').update(b).digest('hex')
assert.equal(sha,hash(readFileSync('models/vision-style.json')))
assert.equal(sha,model.style)
assert.equal(data.length,1464)
const weights=unpackHalf(Uint8Array.from(Buffer.from(model.weights,'base64')))
const read=contourReader(model,weights)
assert.throws(()=>contourReader(model,weights.slice(1)))
const index=JSON.parse(readFileSync('models/vision-index.json'))
const mlp=JSON.parse(readFileSync('models/vision-style.json'))
const old=visionNetwork({index,mlp,calibrated:true})
const after=visionNetwork({index,mlp,calibrated:true,contour:model})
assert.throws(()=>visionNetwork({index,mlp,contour:model}))
assert.throws(()=>visionNetwork({index,mlp,calibrated:true,contour:{...model,digest:''}}))
{
  const {vector,patches}=tokens(root+'rig/'+data.find(x=>x.group==='rig').file)
  assert.deepEqual(read(patches,[]).masts,[])
  const a=old(vector,patches),b=after(vector,patches)
  for(const key of ['references','choice','count','heads','probes','sails'])assert.deepEqual(a[key],b[key])
  const other=vector.map(x=>-x)
  const pad={rgba:new Uint8ClampedArray(224*224*4).fill(255),x:0,y:0,w:224,h:224}
  assert.ok(after(other,patches,pad).inspiration)
  assert.deepEqual(after(other,patches,pad),old(other,patches,pad))
  const prior=imagePlan(a,311)
  assert.deepEqual(imagePlan(b,498,{rig:true},prior.plan).plan.rig,prior.plan.rig)
  const empty=structuredClone(b)
  for(const m of empty.contour.masts)m.area=0
  assert.deepEqual(imagePlan(empty,311),prior)
}
const rows=[]
for(const {truth,file,group,prediction:p,focus} of data){
  assert(file.includes('/val-'))
  if(!p.sails.length||p.sails.length!==truth.length)continue
  const {patches}=tokens(root+(group==='original'?'':group+'/')+file)
  const contour=read(patches,p.sails)
  for(const m of contour.masts){
    for(const d of [m.shape,m.tiers]){
      const p=Object.values(d)
      assert(p.every(v=>v>=0&&v<=1))
      assert(Math.abs(p.reduce((s,x)=>s+x,0)-1)<1e-8)
    }
  }
  const base=cards[p.choice.i].baseline.rig.masts
  const ctx=evidence({...p,contour})
  const results=truth.map((t,i)=>{
    const run=()=>sailDecision(ctx,p.sails,i,truth.length,base[i]?.sail??'')
    const mast=contour.masts[i]
    const shape=Object.keys(mast.shape).sort((a,b)=>mast.shape[b]-mast.shape[a])[0]
    return {t,shape,run,focus:i===focus}
  })
  rows.push({results,contour,ctx})
}
function score(w,t){
  const scores={w,t,shape:0,exact:0,all:0,target:0,local:0,n:0,nll:0}
  for(const {results,contour,ctx} of rows){
    ctx.contour=w===null?undefined:contour
    contour.shapeWeight=w
    contour.tierWeight=t
    let all=true
    for(const item of results){
      const r=item.run()
      for(const weights of [r.weights,r.tierWeights].filter(Boolean)){
        const parts=Object.values(weights)
        assert(parts.every(v=>v>=0&&v<=1))
        assert(Math.abs(parts.reduce((s,x)=>s+x,0)-1)<1e-8)
      }
      const ok=family(item.t)===family(r.prediction)
      scores.n++
      scores.local+=Number(family(item.t)===item.shape)
      scores.shape+=Number(ok)
      scores.exact+=Number(r.prediction===item.t)
      scores.target+=Number(item.focus&&r.prediction===item.t)
      scores.nll-=Math.log(Math.max(.0001,ok?r.confidence:1-r.confidence))
      all&&=r.prediction===item.t
    }
    scores.all+=Number(all)
  }
  scores.nll=Number((scores.nll/scores.n).toFixed(4))
  return scores
}
const grid=[0,.15,.3,.4,.5,.6,.7,.8,.9,1]
const baseline=score(null,null)
console.log('Without contour',baseline)
const first=grid.map(w=>score(w,0))
console.table(first)
const best=first.slice().sort((a,b)=>b.shape-a.shape||a.nll-b.nll)[0]
const second=grid.map(t=>score(best.w,t))
console.table(second)
writeFileSync(dir+'validation-sweep.json',JSON.stringify({model:hash(bytes),baseline,first,second},null,2))
