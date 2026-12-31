// Hold the global prediction constant, then compare the plan with and without local evidence.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {visionNetwork} from '../../src/roles/vision/network.js'
import {imagePlan} from '../../src/roles/vision/design.js'
import {tokens} from './tokens.mjs'
const models=Object.fromEntries(['index','mlp','rig'].map(k=>[k,JSON.parse(readFileSync('models/vision-'+k+'.json'))]))
const predict=visionNetwork(models)
const asRig=plan=>plan.rig.masts.map(m=>m.sail)
const family=s=>s?.startsWith('square')?'square':s
const correct=(a,b)=>a.length===b.length&&a.every((s,i)=>s===b[i])
const report={}
const root='research/vision/'
for(const group of ['rig','blind','original']){
  const dir=root+(group==='original'?'':group+'/')
  const frames=readFileSync(dir+'frames.jsonl','utf8').trim().split('\n').map(line=>JSON.parse(line))
  const results=[]
  for(const f of frames.filter(r=>r.split==='test'&&r.plan.rig.masts.length)){
    const {vector,patches}=tokens(dir+f.file)
    const data=predict(vector,patches)
    const truth=asRig(f.plan)
    const base=imagePlan({...data,sails:undefined},311).plan
    const {plan,fields}=imagePlan(data,311)
    const old=asRig(base),next=asRig(plan)
    assert.equal(old.length,next.length)
    assert.deepEqual(base.hull,plan.hull)
    if(!correct(old,next)){
      assert.deepEqual(imagePlan(data,311,{rig:true},base).plan.rig,base.rig)
      assert(next.some((v,i)=>v!==old[i]&&fields['rig.masts.'+i+'.sail']?.weights.local>0))
    }
    results.push({file:f.file,id:f.id,seed:f.seed,view:f.view,focus:f.focus,variant:f.variant,truth,old,next})
  }
  function metrics(rows){
    const result={n:rows.length,changed:rows.filter(r=>!correct(r.old,r.next)).length}
    for(const key of ['old','next']){
      const count=pred=>rows.filter(r=>pred(r,r[key])).length
      result[key]={
        full:count((r,p)=>correct(p,r.truth)),
        shapes:count((r,p)=>correct(p.map(family),r.truth.map(family))),
        ...(group==='rig'?{
          targetShape:count((r,p)=>p.length===r.truth.length&&family(p[r.focus])===family(r.truth[r.focus])),
          targetExact:count((r,p)=>p.length===r.truth.length&&p[r.focus]===r.truth[r.focus]),
          otherMasts:count((r,p)=>p.length===r.truth.length&&p.every((s,i)=>i===r.focus||s===r.truth[i]))
        }:{})
      }
    }
    return result
  }
  const stats=report[group]={all:metrics(results)}
  if(group==='rig'){
    assert.equal(results.length,440)
    const groups=new Map()
    for(const r of results){
      const k=r.id+'-'+r.view
      if(!groups.has(k))groups.set(k,[])
      groups.get(k).push(r)
    }
    const pairs=Array.from(groups.values())
    assert.equal(pairs.length,220)
    for(const pair of pairs)assert(pair.length===2&&pair[0].focus===pair[1].focus&&pair[0].variant!==pair[1].variant)
    stats.aftMulti=metrics(results.filter(r=>r.focus===0&&r.truth.length>1))
    stats.square=metrics(results.filter(r=>r.variant===1))
    stats.lateen=metrics(results.filter(r=>r.variant===0))
    stats.pairHits=Object.fromEntries(['old','next'].map(key=>[key,pairs.filter(pair=>pair.every(r=>
      r[key].length===r.truth.length&&family(r[key][r.focus])===family(r.truth[r.focus]))).length]))
    assert(stats.all.next.targetShape>stats.all.old.targetShape)
  }
  console.log(group,JSON.stringify(stats))
}
writeFileSync(root+'rig/check.json',JSON.stringify(report,null,2)+'\n')
