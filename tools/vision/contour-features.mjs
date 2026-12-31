// Run the browser profile extraction on train and validation grids.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {basename} from 'node:path'
import {createHash} from 'node:crypto'
import {contourReader} from '../../src/roles/vision/contour.js'
import {spatialGrid} from '../../src/roles/vision/rig.js'
import {tokens} from './tokens.mjs'
import {unpackHalf} from '../../src/roles/vision/network.js'

const root='research/vision/',dir=root+'contour/'
const m=JSON.parse(readFileSync(dir+'readout.json'))
const bytes=readFileSync('models/vision-style.json')
const mlp=JSON.parse(bytes)
assert.equal(createHash('sha256').update(bytes).digest('hex'),m.style)
const decode=b=>unpackHalf(Uint8Array.from(Buffer.from(b,'base64')))
const read=contourReader(m,decode(m.weights),true)
const start=2*384+mlp.context*mlp.ids.length+2*mlp.reg.length
const w=decode(mlp.weights).subarray(start)
const n=384*17*6
const train=[],val=[]
let intersection=0,union=0,ns=0
for(const group of ['unified/pairs','rig','style']){
  const home=root+group+'/'
  const frames=readFileSync(home+'frames.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s))
  for(const f of frames){
    if(f.split!=='train'&&f.split!=='val')continue
    const {vector,patches}=tokens(home+f.file)
    const types=f.plan.rig.masts.map(m=>m.sail)
    const anchors=spatialGrid(vector,patches,w.subarray(0,n),w.subarray(n,n+6))
      .sample(types.length,.066,.108,({x,y})=>({x,y}))
    const {mask,masts}=read(patches,anchors)
    if(f.split==='val'){
      const ids=readFileSync(dir+'masks/'+basename(f.file)+'.bin')
      assert.equal(ids.length,224*224)
      // Compare to hard occupancy at the same 7x7 footprint.
      const occ=new Uint8Array(1024)
      for(let i=0;i<ids.length;i++)if(ids[i])occ[Math.floor(i/1568)*32+Math.floor((i%224)/7)]++
      for(let i=0;i<1024;i++){
        intersection+=Number(mask[i]>=128&&occ[i]>=25)
        union+=Number(mask[i]>=128||occ[i]>=25)
      }
      ns++
    }
    for(const [i,mast] of masts.entries()){
      const row={...mast,truth:types[i],focus:f.focus===i}
      ;(f.split==='train'?train:val).push(row)
    }
  }
  console.log(group,train.length,val.length)
}
assert.equal(ns,696)
const iou={frames:ns,intersection,union,value:intersection/union}
console.log(iou)
writeFileSync(dir+'profiles.json',JSON.stringify({train,val,iou}))
