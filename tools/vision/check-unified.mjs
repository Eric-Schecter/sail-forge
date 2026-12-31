// Compare the dual V1 and unified V2 plans from identical cached features.
// --val uses only validation frames. --self-check uses V1 on both sides of
// validation and writes nothing. Reserve the default test run for frozen models.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {parseArgs} from 'node:util'
import {visionNetwork} from '../../src/roles/vision/network.js'
import {imagePlan} from '../../src/roles/vision/design.js'
import {tokens} from './tokens.mjs'
import {seed,groupsFor,describe,summarize,formatScores} from './unified-scores.mjs'

const {values:args}=parseArgs({options:{
  val:{type:'boolean'},style:{type:'boolean'},model:{type:'string'},'self-check':{type:'boolean'}
}})
const self=args['self-check'],split=args.val||self?'val':'test'
assert(!(self&&args.model),'--self-check does not take a candidate model')
const root='research/vision',out=root+(args.style?'/style':'/unified')
const hash=data=>createHash('sha256').update(data).digest('hex')
const hashes={}
function load(key,path='models/vision-'+key+'.json'){
  const bytes=readFileSync(path)
  hashes[key]=hash(bytes)
  return JSON.parse(bytes)
}
const index=load('index')
const baseline=args.style?{index,mlp:load('unified')}:{index,mlp:load('mlp'),rig:load('rig')}
assert.equal(readFileSync(root+'/tokens/encoder.sha256','utf8').trim(),index.digest)
const candidate=self?baseline:{index,mlp:load(args.style?'style':'unified',args.model)}
assert.equal(candidate.mlp.version,self?baseline.mlp.version:2)
if(args.style&&!self)assert.equal(candidate.mlp.revision,3)

function reader(models){
  const network=visionNetwork(models)
  return ({vector,patches})=>{
    const data=network(vector,patches)
    return describe(data.choice.id,imagePlan(data,seed).plan)
  }
}
const before=reader(baseline),after=reader(candidate)

const groups=groupsFor(root,split)
if(args.style)groups.push(['style',out,split==='val'?256:512])
const report={seed,split,hashes,groups:{}}
for(const [name,dir,size,paired] of groups){
  const inputs=readFileSync(dir+'/frames.jsonl','utf8').trim().split('\n')
    .map(line=>JSON.parse(line)).filter(f=>f.split===split)
  assert.equal(inputs.length,size,name)
  assert.equal(new Set(inputs.map(f=>f.file)).size,size,name+' duplicate files')
  // Preserve the original and blind test fixtures' full-precision CLS.
  // Validation and paired frames use the normalized CLS from the token grid.
  const vectors=split==='test'&&!paired&&name!=='style'?new Map(JSON.parse(readFileSync(dir+'/test.json'))
    .map(({file,vector})=>[file,new Float32Array(Uint8Array.from(Buffer.from(vector,'base64')).buffer)])):null
  if(vectors)assert.equal(vectors.size,size)
  const results=inputs.map(f=>{
    const path=dir+'/'+f.file,x=tokens(path)
    if(vectors){
      assert(vectors.has(f.file),path)
      x.vector=vectors.get(f.file)
    }
    const a=before(x),b=after(x)
    if(self)assert.deepEqual(a,b,path)
    return {path,id:f.id,seed:f.seed,view:f.view,focus:f.focus,variant:f.variant,style:f.style,
      truth:describe(f.id,f.plan),before:a,after:b}
  })
  const {summary,multi}=summarize(results,paired)
  report.groups[name]={framesHash:hash(JSON.stringify(inputs)),summary,multi,results}
  console.log(split,name,formatScores(summary),'unchanged ID',summary.unchangedCard)
}
if(!self){
  mkdirSync(out,{recursive:true})
  writeFileSync(out+(split==='val'?'/val.json':'/scores.json'),JSON.stringify(report)+'\n')
}
