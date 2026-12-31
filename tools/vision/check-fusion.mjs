// From the repository root. Use --before <copy of src/roles/vision> to
// compare a frozen baseline to current source, sharing the very same weights,
// image features and geometry dependencies. No browser or network is needed.
// --baseline scores the snapshot only. --holdout <directory> adds a further
// paired frames.jsonl with cached DINOv2 features (see patches.py).
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'
import {build} from 'esbuild'
import {tokens} from './tokens.mjs'

const {values:args}=parseArgs({options:{
  before:{type:'string',default:'research/vision/fusion/before-src'},
  baseline:{type:'boolean'},holdout:{type:'string'}
}})
const seed=311,root='research/vision',out=root+'/fusion'
const hash=data=>createHash('sha256').update(data).digest('hex')
const hashes={}
const models=Object.fromEntries(['mlp','rig','index'].map(key=>{
  const bytes=readFileSync('models/vision-'+key+'.json')
  hashes[key]=hash(bytes)
  return [key,JSON.parse(bytes)]
}))
assert.equal(readFileSync(root+'/tokens/encoder.sha256','utf8').trim(),models.index.digest)

// Bundle the copied files in memory. Imports outside vision/ resolve to the
// same current modules used by the candidate, including the card catalog.
async function snapshot(){
  const dir=resolve(args.before)
  const result=await build({
    stdin:{resolveDir:dir,contents:`export {visionNetwork} from './network.js'
      export {imagePlan} from './design.js'`},
    bundle:true,write:false,platform:'node',format:'esm',
    plugins:[{name:'shared-dependencies',setup(b){
      b.onResolve({filter:/^\.\.\//},({path})=>({
        path:pathToFileURL(resolve('src/roles/vision',path)).href,external:true
      }))
    }}]
  })
  const bytes=result.outputFiles[0].contents
  hashes.snapshot=hash(bytes)
  return import('data:text/javascript;base64,'+Buffer.from(bytes).toString('base64'))
}
const old=await snapshot()
const current=args.baseline?null:{
  ...await import('../../src/roles/vision/network.js'),
  ...await import('../../src/roles/vision/design.js')
}

const family=s=>s.startsWith('square')?'square':s
const paint={'#a33930':'red','#a82c25':'red','#4c687a':'blue','#245682':'blue',
  '#d9af5e':'gold','#edc25b':'gold','#9d9c95':'grey'}
function shape(id,p){
  return {id,rig:p.rig.masts.map(m=>m.sail),rowing:p.deck.oars>0,guns:p.deck.guns,
    color:paint[p.paint.sail]??'ivory'}
}
function reader({visionNetwork,imagePlan}){
  const network=visionNetwork(models)
  return ({vector,patches})=>{
    const data=network(vector,patches)
    const {plan,fields}=imagePlan(data,seed)
    return {plan:shape(data.choice.id,plan),fields}
  }
}
const before=reader(old),after=current&&reader(current)

function marks(truth,p,focus){
  const count=truth.rig.length===p.rig.length
  const exact=(s,i)=>s===truth.rig[i],same=(s,i)=>family(s)===family(truth.rig[i])
  return {card:truth.id===p.id,count,full:count&&p.rig.every(exact),shapes:count&&p.rig.every(same),
    rowing:truth.rowing===p.rowing,guns:truth.guns===p.guns,
    ...(truth.rig.length?{color:p.rig.length>0&&p.color===truth.color}:{}),
    ...(focus!=null?{
      targetShape:count&&same(p.rig[focus],focus),targetExact:count&&exact(p.rig[focus],focus),
      otherMasts:count&&p.rig.every((s,i)=>i===focus||exact(s,i)),
    }:{})}
}
function tally(rows,paired){
  const stats={n:rows.length,unchangedCard:rows.filter(r=>r.before.id===r.after.id).length}
  function record(label,old,next){
    const m=stats[label]??={n:0,before:0,after:0,gains:0,losses:0}
    m.n++
    if(old)m.before++
    if(next)m.after++
    if(!old&&next)m.gains++
    if(old&&!next)m.losses++
  }
  const pairs=new Map()
  for(const r of rows){
    const a=marks(r.truth,r.before,r.focus),b=marks(r.truth,r.after,r.focus)
    for(const key in a)record(key,a[key],b[key])
    if(!paired)continue
    const key=[r.id,r.seed,r.view].join('/')
    if(!pairs.has(key))pairs.set(key,[])
    pairs.get(key).push({r,a,b})
  }
  for(const pair of pairs.values()){
    assert.equal(pair.length,2)
    const [{r:x},{r:y}]=pair
    assert.equal(x.focus,y.focus)
    assert.notEqual(x.truth.rig[x.focus],y.truth.rig[y.focus])
    assert.deepEqual(x.truth.rig.filter((_,i)=>i!==x.focus),y.truth.rig.filter((_,i)=>i!==x.focus))
    record('pairHits',pair.every(p=>p.a.targetShape),pair.every(p=>p.b.targetShape))
  }
  return stats
}

const groups=[['rig',root+'/rig',440,true],['blind',root+'/blind',384],['original',root,768]]
if(args.holdout)groups.push(['holdout',args.holdout,440,true])
const report={seed,hashes,groups:{}}
for(const [name,dir,size,paired] of groups){
  const raw=readFileSync(dir+'/frames.jsonl','utf8')
  const inputs=raw.trim().split('\n').map(s=>JSON.parse(s)).filter(f=>f.split==='test')
  assert.equal(inputs.length,size,name)
  // Match check.mjs for pre-existing fixtures. Paired fixtures store both
  // CLS and patches in the token grid, just as in check-rig.mjs.
  const vectors=paired?null:new Map(JSON.parse(readFileSync(dir+'/test.json')).map(({file,vector})=>
    [file,new Float32Array(Uint8Array.from(Buffer.from(vector,'base64')).buffer)]))
  const results=inputs.map(f=>{
    const path=dir+'/'+f.file
    const x=tokens(path)
    if(vectors)x.vector=vectors.get(f.file)
    const a=before(x),b=after?after(x):a
    const weights={}
    if(after)for(const [key,field] of Object.entries(b.fields)){
      if(!field.weights)continue
      const values=['rag','global','local'].map(k=>field.weights[k])
      assert(values.every(v=>v>=0&&v<=1)&&Math.abs(values.reduce((a,b)=>a+b)-1)<1e-5,key+' weights')
      weights[key]=field.weights
    }
    return {path,id:f.id,seed:f.seed,view:f.view,focus:f.focus,variant:f.variant,
      truth:shape(f.id,f.plan),before:a.plan,after:b.plan,weights}
  })
  const summary=tally(results,paired)
  const multi=paired?tally(results.filter(r=>r.truth.rig.length>1),true):undefined
  if(after)assert(results.some(r=>Object.keys(r.weights).length>0),'Missing fusion weights')
  report.groups[name]={framesHash:hash(raw),summary,multi,results}
  const scores=Object.entries(summary).filter(([,v])=>v?.n).map(([k,v])=>k+' '+v.before+'→'+v.after+'/'+v.n)
  console.log(name,scores.join(', '),'unchanged ID',summary.unchangedCard)
}
mkdirSync(out,{recursive:true})
writeFileSync(out+(args.baseline?'/baseline.json':'/scores.json'),JSON.stringify(report)+'\n')
