// Grouped validation of the calibration stage. The frozen base MLP already
// saw these validation inputs during temperature and checkpoint selection.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {evidence,mastPrior,sailDecision} from '../../src/roles/vision/fusion.js'
import {basis,mastEvidence,outlines,reliability} from '../../src/roles/vision/sail-calibration.js'
import {family} from './unified-scores.mjs'
import {cards} from '../../src/roles/archetypes/catalog.js'

const home='research/vision/calibrated/'
const {sha,data}=JSON.parse(readFileSync(home+'validation.json'))
assert.equal(createHash('sha256').update(readFileSync('models/vision-style.json')).digest('hex'),sha)
assert.equal(data.length,1464)
const folds=4
const records=data.map(({id,file,group,truth,prediction})=>{
  assert(file.includes('/val-'))
  const {sails,choice}=prediction,ctx=evidence({...prediction,calibrated:false})
  const row={file,group,fold:cards.findIndex(c=>c.id===id)%folds,truth}
  if(sails.length===truth.length){
    const base=cards[choice.i].baseline.rig.masts
    row.masts=truth.map((target,i)=>{
      const rag=mastPrior(ctx.rows,i,sails.length)
      const candidate=base[i]?.sail??''
      const e=mastEvidence(ctx,sails,i,rag)
      const before=sailDecision(ctx,sails,i,sails.length,candidate)
      const predict=params=>sailDecision({...ctx,calibrated:true},sails,i,sails.length,candidate,params)
      return {e,shape:outlines.indexOf(family(target)),before,predict}
    })
  }
  return row
})
// Ridge-regularized logistic regression with a zero baseline logit for the
// binary model. The multinomial model has non-negative coefficients
// so a vote cannot count as evidence against its own distribution.
function fit(points,positive){
  const n=points.length,k=points[0].matrix.length,d=points[0].matrix[0].length
  const a=new Float64Array(n*k*d)
  const y=points.map(p=>p.label)
  let z=0
  for(const p of points)for(const row of p.matrix)for(const v of row)a[z++]=v
  const w=new Float64Array(d),m=w.slice(),v=w.slice(),grad=w.slice(),p=new Float64Array(k)
  for(let step=1;step<=240;step++){
    grad.fill(0)
    let j=0
    for(let i=0;i<n;i++){
      let total=0
      for(let c=0;c<k;c++){
        let x=0
        for(let t=0;t<d;t++)x+=a[j++]*w[t]
        total+=p[c]=Math.exp(x)
      }
      j-=k*d
      for(let c=0;c<k;c++){
        const residual=p[c]/total-Number(y[i]===c)
        for(let t=0;t<d;t++)grad[t]+=a[j++]*residual
      }
    }
    const rate=.04*(1-.97*step/240)*Math.sqrt(1-.999**step)/(1-.9**step)
    for(let t=0;t<d;t++){
      const g=grad[t]/n+(.002*w[t])
      m[t]=.9*m[t]+.1*g
      v[t]=.999*v[t]+.001*g*g
      w[t]-=rate*m[t]/(Math.sqrt(v[t])+1e-9)
      if(positive)w[t]=Math.max(w[t],0)
    }
  }
  assert(w.every(Number.isFinite))
  return Array.from(w,x=>+x.toFixed(6))
}

function train(set){
  const rows=set.flatMap(d=>d.masts??[])
  const local=fit(rows.map(({e,shape})=>({
    label:Number(e.c===shape),matrix:[e.predictors.map(()=>0),e.predictors]
  })),false)
  function learn(){
    let sizes
    const points=rows.map(m=>{
      const block=basis(m.e,reliability(m.e,local))
      sizes=block.map(b=>b.input.length)
      const matrix=outlines.map((_,i)=>block.flatMap(b=>b.input.map(v=>v*b.logs[i])))
      return {label:m.shape,matrix}
    })
    const beta=fit(points,true)
    return sizes.map(size=>beta.splice(0,size))
  }
  return {local,shape:learn()}
}

const results=[]
for(let fold=0;fold<folds;fold++){
  const params=train(records.filter(r=>r.fold!==fold))
  for(const r of records.filter(r=>r.fold===fold)){
    const row={group:r.group,file:r.file,fold,before:false,after:false,truth:r.truth}
    if(r.masts){
      row.votes=r.masts.map(({e,shape,before,predict})=>{
        const after=predict(params)
        return {hit:shape===e.c,raw:e.sources[2].shape[e.c],p:after.localConfidence,
          oldConfidence:before.confidence,newConfidence:after.confidence,
          oldHit:family(before.prediction)===outlines[shape],newHit:family(after.prediction)===outlines[shape],
          before:before.prediction,after:after.prediction}
      })
      for(const key of ['before','after'])row[key]=row.votes.every((v,i)=>v[key]===r.truth[i])
    }
    results.push(row)
  }
}
for(const group of ['original','rig','style','all']){
  const set=results.filter(r=>group==='all'||r.group===group)
  const votes=set.flatMap(r=>r.votes??[])
  const brier=(key,target='hit')=>votes.reduce((s,v)=>s+(v[key]-v[target])**2,0)/votes.length
  console.log(group,set.filter(r=>r.before).length,'→',set.filter(r=>r.after).length,
    '/',set.length,'mast votes',votes.length,'local Brier',brier('raw').toFixed(4),'→',brier('p').toFixed(4),
    'final Brier',brier('oldConfidence','oldHit').toFixed(4),'→',brier('newConfidence','newHit').toFixed(4))
}
const params=train(records)
console.log(JSON.stringify(params))
if(process.argv.includes('--write')){
  writeFileSync(home+'cross-validation.json',JSON.stringify({sha,folds,results})+'\n')
  writeFileSync('src/roles/vision/sail-coefficients.js',
    '// Fitted on V3 validation views by tools/vision/fit-sail-calibration.mjs.\n'+
    'export const calibration='+JSON.stringify(params).replaceAll('],','],\n  ').replaceAll(',"',',\n  "')+'\n')
}
