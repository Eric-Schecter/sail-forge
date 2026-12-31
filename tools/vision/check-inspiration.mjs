// node tools/vision/check-inspiration.mjs — exercise routing and assembly without ONNX.
import assert from 'node:assert/strict'
import {normalize} from '../../src/roles/schema.js'
import {visionNetwork} from '../../src/roles/vision/network.js'
import {imagePlan} from '../../src/roles/vision/design.js'
import {readFileSync} from 'node:fs'

const models=Object.fromEntries(['index','mlp','rig'].map(key=>
  [key,JSON.parse(readFileSync('models/vision-'+key+'.json'))]))
const predict=visionNetwork(models)
const dim=models.index.dimensions
const bytes=Buffer.from(models.index.rows,'base64')
const row=new Int8Array(bytes.buffer,bytes.byteOffset,dim)
const norm=Math.hypot(...row)
const hit=Float32Array.from(row,x=>x/norm),miss=hit.map(x=>-x)
const patches=Float32Array.from({length:256*dim},(_,i)=>hit[i%dim])

function sample(w,h,color){
  const rgba=new Uint8ClampedArray(224*224*4).fill(255)
  for(let y=(224-h)/2;y<(224+h)/2;y++)
    for(let x=(224-w)/2;x<(224+w)/2;x++)rgba.set(color,4*(224*y+x))
  return {rgba,x:0,y:0,w:224,h:224}
}
const red=[203,40,36,255],blue=[31,80,205,255]
const wide=sample(192,48,red)
const original=predict(hit,patches),strong=predict(hit,patches,wide)
assert.ok(!strong.inspiration)
assert.deepEqual(strong,original)
const current=imagePlan(original,311).plan
assert.deepEqual(imagePlan(strong,311).plan,current)

function inspired(pixels){
  const pred=predict(miss,patches,pixels)
  assert.ok(pred.inspiration,'weak match should use the inspiration path')
  assert.ok(pred.references.length&&pred.references.every(r=>r.id))
  const {plan}=imagePlan(pred,311)
  assert.ok(plan.length>plan.beam&&plan.beam>0&&plan.rig.masts.length>0)
  assert.deepEqual(plan,normalize(plan))
  assert.deepEqual(imagePlan(predict(miss,patches,pixels),311).plan,plan)
  return plan
}
const blank=inspired(sample(0,0))
assert.equal(blank.paint.flecks,undefined)
const stars=sample(224,224,[12,15,21,255])
for(let y=13;y<214;y+=21)for(let x=13;x<214;x+=21)
  stars.rgba.set([255,248,202,255],4*(224*y+x))
const night=inspired(stars)
assert(night.paint.flecks>0&&night.paint.flecks<=100)
assert.equal(normalize(night).paint.flecks,night.paint.flecks)
const narrow={...stars,x:111,w:1}
const limited=predict(miss,patches,narrow)
assert.equal(limited.inspiration.traits.reliability,0)
assert(Object.values(imagePlan(limited,311).fields).every(f=>!f.mask))
const long=inspired(wide),high=inspired(sample(48,192,red))
const cool=inspired(sample(192,48,blue))
const hull=p=>[p.length,p.beam,p.hull,p.hullMix]
const colors=p=>[p.paint.sail,p.paint.trim,p.paint.wood,p.paint.ink]
assert.notDeepEqual(hull(long),hull(high),'changing aspect should affect the hull')
assert(long.length/long.beam>high.length/high.beam,'wider silhouette should favor a slender hull')
assert.notDeepEqual(colors(long),colors(cool),'changing pigment should affect the palette')

const locks={hull:true,rig:true,paint:true,deck:true}
const {plan}=imagePlan(predict(miss,patches,wide),916,locks,current)
assert.deepEqual(plan,normalize(plan))
for(const key of ['length','beam','seed','hull','hullMix','rig','paint','deck'])
  assert.deepEqual(plan[key],current[key],key+' lock')
console.log('Vision routing, inspiration, determinism and locks OK')
