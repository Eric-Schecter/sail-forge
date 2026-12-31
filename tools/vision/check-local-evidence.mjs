// Diagnostic only. Keep the encoder, V3 weights, scene query and retrieved
// cards fixed. Remove the mast-query votes from the final fusion step.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {tokens} from './tokens.mjs'
import {visionNetwork} from '../../src/roles/vision/network.js'
import {imagePlan} from '../../src/roles/vision/design.js'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {seed,describe,summarize} from './unified-scores.mjs'
const out='research/vision/style'
const load=file=>JSON.parse(readFileSync(file))
const index=load('models/vision-index.json'),mlp=load('models/vision-style.json')
const network=visionNetwork({index,mlp})
const compare=prediction=>{
  const before=imagePlan(prediction,seed).plan
  const after=imagePlan({...prediction,sails:undefined},seed).plan
  assert.equal(before.rig.masts.length,after.rig.masts.length)
  return {before:describe(prediction.choice.id,before),after:describe(prediction.choice.id,after)}
}
const report={localOn:'before',localOff:'after',references:{},validation:{}}
for(const key of ['royal','ottoman']){
  const {reading,plan}=load(out+'/visual/'+key+'/after/plan.json')
  assert.equal(reading.vision.version,3)
  const i=cards.findIndex(c=>c.id===reading.vision.anchor)
  assert(i>=0)
  const pair=compare({...reading.vision,references:reading.references,choice:{i,id:cards[i].id}})
  assert.deepEqual(pair.before,describe(cards[i].id,plan))
  report.references[key]=pair
  console.log(key,pair.before.prediction,'without regional votes',pair.after.prediction)
}
for(const [key,dir] of [['rig','research/vision/rig'],['original','research/vision'],['style',out]]){
  const rows=readFileSync(dir+'/frames.jsonl','utf8').trim().split('\n').map(JSON.parse)
    .filter(f=>f.split==='val').map(f=>{
      const path=dir+'/'+f.file
      const {vector,patches}=tokens(path)
      return {...compare(network(vector,patches)),truth:describe(f.id,f.plan),id:f.id,
        path,seed:f.seed,view:f.view,focus:f.focus}
    })
  const {summary}=summarize(rows,key==='rig')
  report.validation[key]=summary
  console.log(key,summary.full.before,'without regional votes',summary.full.after,'of',summary.n)
}
writeFileSync(out+'/ablation.json',JSON.stringify(report,null,2)+'\n')
