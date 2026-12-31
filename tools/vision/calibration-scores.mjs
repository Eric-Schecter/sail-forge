import assert from 'node:assert/strict'
import {family} from './unified-scores.mjs'

// Compare exactly the fields present in the V3 replay, before adding
// per-mast diagnostics. Never infer equality of the underlying meshes.
const planKeys=['id','rig','prediction','rowing','guns','color','inspiration','length','beam','oars']
export function checkReplay(rows,previous){
  assert.equal(rows.length,previous.length)
  for(const [i,r] of rows.entries()){
    const old=previous[i]
    assert.equal(r.path,old.path)
    if(r.sha256)assert.equal(r.sha256,old.sha256)
    assert.deepEqual(r.truth,old.truth,r.path)
    for(const key of planKeys)assert.deepEqual(r.before[key],old.after[key],r.path+' '+key)
  }
  return rows.length
}

// Local confidence is defined for the most probable family after pooling
// square tiers. Its mode can differ from the most probable individual tier.
export function localFamily(region){
  if(!region?.probabilities)return null
  const values={lateen:0,gaff:0,lug:0,square:0}
  for(const [s,p] of Object.entries(region.probabilities))values[family(s)]+=p
  const entries=Object.entries(values)
  assert(Math.abs(entries.reduce((n,[,p])=>n+p,0)-1)<1e-5)
  const [value,confidence]=entries.reduce((a,b)=>a[1]>=b[1]?a:b)
  return {value,confidence}
}

function distribution(){
  const bins=Array.from({length:10},()=>({n:0,hits:0,sum:0}))
  let hits=0,n=0,squared=0
  return {
    add(correct,p){
      assert(Number.isFinite(p)&&p>=0&&p<=1+1e-6,'Invalid confidence '+p)
      p=Math.min(1,p)
      const bin=bins[Math.min(9,Math.floor(10*p))]
      bin.n++
      bin.hits+=Number(correct)
      bin.sum+=p
      hits+=Number(correct)
      squared+=(p-Number(correct))**2
      n++
    },
    score(){
      const error=bins.reduce((v,b)=>v+Math.abs(b.sum-b.hits),0)
      return {n,hits,brier:n?squared/n:null,ece:n?error/n:null,bins}
    }
  }
}

// One observation per mast, never per image. Each source uses a shared
// mask across versions. A missing region does not erase a final prediction.
export function calibrationStats(rows){
  const local=[distribution(),distribution()],final=[distribution(),distribution()]
  const stats={n:rows.length,empty:0,wrongCount:0,images:0,masts:0,missingLocal:0,missingFinal:0}
  for(const r of rows){
    const count=r.truth.rig.length
    if(!count){stats.empty++;continue}
    const versions=[r.before,r.after]
    if(versions.some(v=>v.rig.length!==count)){stats.wrongCount++;continue}
    stats.images++
    for(const [i,sail] of r.truth.rig.entries()){
      stats.masts++
      const truth=family(sail)
      const region=localFamily(r.sails[i])
      const adjusted=r.after.masts[i]?.localConfidence
      if(region&&adjusted!=null){
        local[0].add(truth===region.value,region.confidence)
        local[1].add(truth===region.value,adjusted)
      }else stats.missingLocal++
      if(versions.some(v=>v.masts[i]?.confidence==null)){stats.missingFinal++;continue}
      versions.forEach((v,j)=>final[j].add(truth===family(v.rig[i]),v.masts[i].confidence))
    }
  }
  const pair=([a,b])=>({before:a.score(),after:b.score()})
  return {...stats,local:pair(local),final:pair(final)}
}
