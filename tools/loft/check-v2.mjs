// CPU loft audit. Compare existing plans, changing only decoder version and
// (in a separate experiment) latent seed. No images or model training here.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {cards,baselineSeed} from '../../src/roles/archetypes/catalog.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'

const target='research/loft/v2'
const seeds=[baselineSeed,0,17,1139,2026,65535]
const versions=['v1','v2']
const fixed=cards.map(({id,name,baseline})=>({id,name,plan:baseline}))
const clipped=p=>p.length<18||p.length>52||p.length/p.beam>5.3||p.length/p.beam<2.3
const average=xs=>xs.reduce((sum,n)=>sum+n,0)/xs.length
function stats(values){
  if(!values.length)return null
  const s=[...values].sort((a,b)=>a-b)
  assert(s.every(Number.isFinite))
  const quantile=q=>s[Math.round((s.length-1)*q)]
  return {n:s.length,mean:average(s),min:s[0],median:quantile(.5),p95:quantile(.95),max:s.at(-1)}
}

// Normalised geometric coordinates. Convert each half breadth to units of
// full beam. Sample the same underwater surface formula as shipwright.skin.
function profile(rows){
  return rows.flatMap(s=>[s.rise,-s.keel,s.width/2,s.belly/2,
    s.belly/2*Math.sin(.25/.57*Math.PI/2)**(1.35-s.fullness)])
}
function distance(a,b){
  let sum=0
  for(let i=0;i<a.length;i++)sum+=(a[i]-b[i])**2
  return Math.sqrt(sum/a.length)
}
const diff=xs=>xs.slice(1).map((x,i)=>x-xs[i])
const absMax=xs=>Math.max(...xs.map(Math.abs))
function inspect(rows,id){
  assert.equal(rows.length,65,id)
  for(const [i,s] of rows.entries()){
    assert([s.width,s.rise,s.keel,s.belly,s.fullness].every(v=>Number.isFinite(v)&&v>0),id+' bad station '+i)
    assert(s.width<=s.belly+1e-7&&s.fullness<1,id+' invalid breadth/fullness at '+i)
  }
  const w=rows.map(s=>s.belly)
  assert(Math.abs(Math.max(...w)-1)<1e-6,id+' unnormalised beam')
  const step=diff(w),bend=diff(step)
  // For a single-peaked waterplan, total variation equals the two rises
  // to the global peak. Count the excess once, ignoring float residue.
  const reverse=Math.max(0,(step.reduce((a,b)=>a+Math.abs(b),0)-(2-w[0]-w[64]))/2)
  const mid=rows[32],maxWidthBend=absMax(bend)
  const riseStep=diff(rows.map(s=>s.rise))
  return {stern:w[0],bow:w[64],halfBeamAtMid:mid.belly/2,midRise:mid.rise,midKeel:mid.keel,
    sternRise:rows[0].rise,bowRise:rows[64].rise,
    planArea:(w.reduce((a,b)=>a+b,0)-(w[0]+w[64])/2)/64,
    wideRun:w.filter(v=>v>=.9999).length,
    maxWidthStep:absMax(step),maxWidthBend,reverse,
    bendStation:1+bend.findIndex(v=>Math.abs(v)===maxWidthBend),
    riseStep:absMax(riseStep),riseBend:absMax(diff(riseStep)),keelStep:absMax(diff(rows.map(s=>s.keel)))}
}
function run(p,version,id){
  const plan=version==='v1'?p:{...p,loftVersion:2}
  const raw=draftSections(plan)
  const final=reshape(raw,plan)
  const again=draftSections(plan)
  assert.deepEqual(raw,again,id+' unstable decoder')
  assert.deepEqual(final,reshape(again,plan),id+' unstable shaping')
  inspect(raw,id+' raw')
  return {raw:profile(raw),final:profile(final),metrics:inspect(final,id)}
}
function pair({id,name,plan},seed){
  assert(!Object.hasOwn(plan,'loftVersion'),id+' requires an unversioned input')
  const p={...plan,seed}
  const v1=run(p,'v1',id+'/'+seed+'/v1'),v2=run(p,'v2',id+'/'+seed+'/v2')
  return {id,name,seed,clipped:clipped(p),v1,v2,
    rawChange:distance(v1.raw,v2.raw),finalChange:distance(v1.final,v2.final)}
}
const rows=seeds.flatMap(seed=>fixed.map(c=>pair(c,seed)))
const center=rows.filter(r=>r.seed===baselineSeed)
const metrics=['stern','bow','halfBeamAtMid','midRise','midKeel','planArea','wideRun','maxWidthStep',
  'maxWidthBend','reverse','sternRise','bowRise','riseStep','riseBend','keelStep']
function dispersion(group,version){
  const across=[],within=[],nearest=[]
  for(const seed of seeds){
    const subset=group.filter(p=>p.seed===seed)
    const shortest=subset.map(()=>Infinity)
    for(const [i,a] of subset.entries())for(let j=0;j<i;j++){
      const d=distance(a[version].final,subset[j][version].final)
      across.push(d)
      shortest[i]=Math.min(shortest[i],d)
      shortest[j]=Math.min(shortest[j],d)
    }
    if(subset.length>1)nearest.push(...shortest)
  }
  for(const subset of Object.values(Object.groupBy(group,r=>r.id))){
    for(const [i,a] of subset.entries())for(let j=0;j<i;j++)
      within.push(distance(a[version].final,subset[j][version].final))
  }
  const measures=Object.fromEntries(metrics.map(k=>[k,stats(group.map(p=>p[version].metrics[k]))]))
  const worst={}
  for(const key of ['maxWidthStep','maxWidthBend','reverse','wideRun','riseStep','riseBend']){
    const top=group.toSorted((a,b)=>b[version].metrics[key]-a[version].metrics[key])
    worst[key]=top.slice(0,4).map(r=>({id:r.id,seed:r.seed,value:r[version].metrics[key],
      station:key==='maxWidthBend'?r[version].metrics.bendStation:undefined}))
  }
  return {acrossCardsAtSameSeed:stats(across),nearestCardAtSameSeed:stats(nearest),
    sameCardAcrossSeeds:stats(within),measures,
    widthReverseOverOnePercent:group.filter(p=>p[version].metrics.reverse>.01).length,worst}
}
const both=fn=>Object.fromEntries(versions.map(v=>[v,fn(v)]))
function summarize(group){
  return {plans:group.length,rawChange:stats(group.map(r=>r.rawChange)),finalChange:stats(group.map(r=>r.finalChange)),
    ...both(v=>dispersion(group,v))}
}

// Change one conditioning variable within a formerly saturated range, with
// deck, hull edits, mix and seed frozen. Measure pre-reshape to isolate CVAE.
const probes={}
for(const [key,a,b] of [
  ['shortAtAspect4',[12,3],[17,4.25]],['longAtAspect4',[54,13.5],[68,17]],
  ['slenderAtLength39',[39,7.2],[39,6]]]){
  probes[key]=both(version=>stats(fixed.map(({plan})=>{
    const decode=([length,beam])=>profile(draftSections({...plan,length,beam,
      ...(version==='v2'?{loftVersion:2}:{})}))
    return distance(decode(a),decode(b))
  })))
}
const detail=({id,name,seed,clipped,rawChange,finalChange,v1,v2})=>
  ({id,name,seed,clipped,rawChange,finalChange,v1:v1.metrics,v2:v2.metrics})
const mlpFile='research/mlp/v3/results.json'
const mlp=existsSync(mlpFile)?JSON.parse(readFileSync(mlpFile,'utf8')).results.map(({id,text,v3})=>
  detail(pair({id,name:text,plan:v3.plan},v3.plan.seed))):[]
const report={
  decoderSourceSha256:both(v=>createHash('sha256').update(readFileSync(
    v==='v1'?'src/loft/weights.js':'src/loft/weights-v2.js')).digest('hex')),
  method:{
    seeds,source:'Catalogue baselines at seed 311, same plan except for seed. Optional saved MLP V3 outputs reported separately.',
    counts:'Pairs use all distinct cards at each fixed seed. Same-card distances change only decoder seed.',
    distance:'RMS per full beam across 65 stations at fixed length fractions: rise, keel, half deck breadth, maximum and lower quarter half breadth.',
    units:'Breadth, rise and keel per full beam. Plan area divided by beam*length. Width step and bend are absolute first and second differences at 1/64 length.',
    reverse:'Sum of departures from a single-peak breadth curve per beam. Over 1% is a review flag, not a rejection.',
    wideRun:'Count of breadth samples within 0.01% of maximum. A long flat can be intentional.',
    clipped:'V1 ratio outside [2.3,5.3] or length in metres outside [18,52]. Not a training/test split.',
    scope:'Actual CPU spline and reshaping paths. Shape dispersion describes variation, not fidelity, seaworthiness, or mesh validity.'
  },
  cards:center.length,clippedCards:center.filter(r=>r.clipped).length,profiles:rows.length*2,
  profilesRepeatedExactly:rows.length*2,stationCount:65,probes,
  canonical:summarize(center),all:summarize(rows),outside:summarize(rows.filter(r=>r.clipped)),
  inside:summarize(rows.filter(r=>!r.clipped)),canonicalDetails:center.map(detail),mlp
}
assert(rows.some(r=>r.rawChange>1e-8),'Decoder versions produced identical profiles on all plans. Check routing.')
mkdirSync(target,{recursive:true})
writeFileSync(target+'/geometry.json',JSON.stringify(report,(_,x)=>typeof x==='number'?+x.toFixed(8):x,2)+'\n')
console.log('Cards',report.cards,'V1 clipped',report.clippedCards,'stable profiles',report.profiles)
for(const [k,r] of Object.entries({canonical:report.canonical,all:report.all,outside:report.outside,inside:report.inside})){
  console.log(k,'mean paired RMS',r.finalChange.mean)
  console.table(versions.map(v=>({version:v,across:r[v].acrossCardsAtSameSeed.mean,
    nearest:r[v].nearestCardAtSameSeed.mean,within:r[v].sameCardAcrossSeeds?.mean,
    reverseFlags:r[v].widthReverseOverOnePercent,p95Step:r[v].measures.maxWidthStep.p95,
    p95Bend:r[v].measures.maxWidthBend.p95})))
}
console.log('Raw sensitivity in previously clipped intervals',Object.fromEntries(Object.entries(probes)
  .map(([k,p])=>[k,[p.v1.mean,p.v2.mean]])))
