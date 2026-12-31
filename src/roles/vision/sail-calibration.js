// A shared calibrator for all hulls and masts. Train with
// tools/vision/fit-sail-calibration.mjs, using validation frames only.
import {calibration} from './sail-coefficients.js'

export const outlines=['lateen','gaff','lug','square']
const tiers=['square1','square2','square3','square4']
const best=a=>a.indexOf(Math.max(...a))
const sum=a=>a.reduce((s,p)=>s+p,0)
const unit=x=>Math.max(0,Math.min(1,x))
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
const logit=x=>Math.log((x+.003)/(1.003-x))
function distribution(p){
  const t=tiers.map(k=>p[k]??0)
  const s=[...outlines.slice(0,3).map(k=>p[k]??0),sum(t)]
  const mass=sum(s)
  return {mass,shape:s.map(x=>x/(mass||1))}
}

export function mastEvidence(ctx,sails,i,rag){
  const {heads,probes,similarity}=ctx
  const p=sails[i]
  const sources=[rag,heads['sail'+i].probabilities,p.probabilities,
    probes.narrow[i].probabilities,probes.wide[i].probabilities].map(distribution)
  const [r,g,l,n,w]=sources.map(s=>s.shape)
  const c=best(l),distance=Math.min(1,...sails.map((o,j)=>j===i?1:Math.hypot(p.x-o.x,p.y-o.y)))
  // The diameter of one local crop is about two grid cells. Gradually
  // discount evidence shared by multiple masts in foreshortened views.
  const separation=unit((distance-.025)/.14)
  const side=1-heads.view.probabilities.end
  const stable=1-(Math.abs(l[c]-n[c])+Math.abs(l[c]-w[c]))/2
  const support=unit((similarity-.77)/.14)
  const sameError=sails.some((o,j)=>j!==i&&best(distribution(o.probabilities).shape)===c&&
    best(distribution(heads['sail'+j].probabilities).shape)!==c)
  const opposed=best(g)!==c&&best(g)===best(r)&&sources[0].mass>0
  const repeat=Number(sameError&&best(g)!==c)
  // No class IDs, absolute positions, template IDs or style labels.
  const predictors=[1,logit(l[c]),logit(n[c]),logit(w[c]),logit(g[c]),
    r[c]*sources[0].mass,separation,side,support,stable,repeat,Number(opposed)]
  return {sources,c,predictors,separation,side,support,stable,opposed,repeat}
}

export const reliability=(e,params)=>1/(1+Math.exp(-dot(e.predictors,params)))

// Logarithmic pooling with non-negative, independently fitted coefficients.
// Return the contributions as well as the probabilities for inspection.
export function basis(e,trust){
  const {sources,separation,side,support,stable,opposed,repeat}=e
  const visible=side*separation
  const distinct=1-repeat
  const clear=Number(!opposed)
  return sources.map((s,i)=>{
    const p=s.shape,mass=s.mass
    const strength=i===0?[1,1-support,1-visible]:
      i===1?[1,1-visible,1-support,repeat]:
      [1,visible,trust,stable,support,distinct,clear]
    // If the same contradiction recurs across multiple masts on a weak
    // gallery match, a single shared texture may account for both. Reduce
    // their combined influence without suppressing isolated rig edits.
    const independent=repeat&&opposed ? .5+.5*support:1
    const factor=mass*(i<2?1:side*independent)
    // For repeated disagreements the same local cue can be counted on
    // every mast. Temper its log odds with the estimated correctness.
    const temper=i>=2&&repeat&&opposed&&best(p)===e.c?trust+(1-trust)*support:1
    return {input:strength.map(x=>x*factor*temper),logs:p.map(x=>Math.log(x+.0125))}
  })
}

export function combine(e,trust,params){
  const rows=basis(e,trust)
  const a=rows.map(({input},i)=>dot(input,params[i]))
  const score=outlines.map((_,j)=>rows.reduce((s,r,i)=>s+a[i]*r.logs[j],0))
  const win=best(score)
  const confidence=1/sum(score.map(x=>Math.exp(x-score[win])))
  const total=sum(a)
  const weights=total?{rag:a[0]/total,global:a[1]/total,local:sum(a.slice(2))/total}:
    {rag:0,global:1,local:0}
  const probabilities=Object.fromEntries(outlines.map((name,i)=>[name,confidence*Math.exp(score[i]-score[win])]))
  return {value:outlines[win],confidence,weights,probabilities}
}

export function calibratedOutline(ctx,sails,i,rag,coeff=calibration){
  const e=mastEvidence(ctx,sails,i,rag)
  const localConfidence=reliability(e,coeff.local)
  const shape=combine(e,localConfidence,coeff.shape)
  return {...shape,localConfidence,stability:e.stable}
}
