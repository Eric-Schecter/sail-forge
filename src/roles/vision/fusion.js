import {cards} from '../archetypes/catalog.js'
import {calibratedOutline} from './sail-calibration.js'
import {blendOutline,sharedShape} from './contour.js'

// Global predictions already depend on the retrieved context. Use a linear
// pool, so correlated votes cannot reinforce one another as independent odds.
const baselines=new Map()
function baseline(i){
  if(!baselines.has(i))baselines.set(i,cards[i].baseline)
  return baselines.get(i)
}
const add=(scores,key,amount)=>{scores[key]=(scores[key]??0)+amount}
const peak=scores=>Math.max(0,...Object.values(scores))
const mass=scores=>Object.values(scores).reduce((a,b)=>a+b,0)
const family=v=>v.startsWith('square')?'square':v
const color=v=>({'#a82c25':'red','#245682':'blue','#edc25b':'gold','#9d9c95':'grey'}[v]??'ivory')
const weightNames=['rag','global','local']

// Pool conditional distributions. A missing source has exactly zero weight.
// A partial distribution carries less mass (e.g. only two cards have a mast).
function pool(distributions,strengths){
  const scores={},weights={}
  let total=0
  for(const [i,d] of distributions.entries()){
    const strength=strengths[i]
    const w=strength*mass(d)
    weights[weightNames[i]]=w
    if(!w)continue
    total+=w
    for(const [key,p] of Object.entries(d))add(scores,key,p*strength)
  }
  if(!total)return null
  for(const k of weightNames)weights[k]/=total
  const confidence=peak(scores)
  const value=Object.keys(scores).find(k=>scores[k]===confidence)
  const probabilities=Object.fromEntries(Object.entries(scores).map(([k,v])=>[k,v/total]))
  return {value,confidence:confidence/total,weights,probabilities}
}

export function evidence({references,choice,heads,support,calibrated,probes,contour}){
  const anchor=heads.card.value===choice.id?heads.card.confidence:0
  const rows=references.map(r=>({p:baseline(r.i),weight:r.weight*(1-anchor)}))
  if(anchor)rows.push({p:baseline(choice.i),weight:anchor})
  const v=heads.view.probabilities
  return {rows,heads,support,calibrated,probes,contour,similarity:references[0].cosine,lead:.4+.6*references[0].weight,
    side:1-.62*v.end-.18*v.high,spars:1-.38*v.end-.15*v.high}
}

// Relative prior strength per attribute, selected on the two validation
// splits. Local sail patches have no independent count, deck or color output.
const categories={
  count:[p=>p.rig.masts.length,.2],
  rowing:[p=>Number(p.deck.oars>0),.65],
  guns:[p=>p.deck.guns,.75],
  color:[p=>color(p.paint.sail),.3]
}
export function attribute(ctx,name){
  const {rows,heads,lead,support,side,spars}=ctx
  const visibility=name==='guns'?side:name==='rowing'?1-.22*heads.view.probabilities.end:spars
  const [get,prior]=categories[name],rag={},h=heads[name]
  for(const {p,weight} of rows)add(rag,get(p),weight)
  const result=pool([rag,h.probabilities,{}],[prior*lead*peak(rag),h.confidence*visibility,0])
  const prediction=name==='color'?result.value:Number(result.value)
  return {prediction,global:h.value,weights:result.weights,confidence:result.confidence*visibility*support,
    visibility,evidence:'fusion',source:prediction===h.value?'vision':'template'}
}

function group(probabilities){
  const shape={},tiers={}
  for(const [key,p] of Object.entries(probabilities)){
    const kind=family(key)
    add(shape,kind,p)
    if(kind==='square')tiers[key]=p
  }
  return {shape,tiers}
}

export function mastPrior(rows,index,count){
  const rag={}
  for(const {p,weight} of rows){
    const m=p.rig.masts
    if(!m.length)continue
    // A donor with a different number of masts is only a weak prior.
    const j=count===1?0:Math.round(index*(m.length-1)/(count-1))
    add(rag,m[j].sail,weight*(m.length===count?1:.35))
  }
  return rag
}

export function sailDecision(ctx,sails,index,count,base,coeff){
  const {heads,rows,lead,support,spars}=ctx
  const h=heads['sail'+index],rag=mastPrior(rows,index,count)
  const local=sails?.length===count?sails[index]:null
  const neighbors=local?sails.filter((p,j)=>j!==index&&Math.hypot(local.x-p.x,local.y-p.y)<.085):[]
  const overlap=neighbors.length>0
  const conflict=neighbors.some(p=>family(p.value)!==family(local.value))
  const [r,g,l]=[rag,h.probabilities,local?.probabilities??{}].map(group)
  const end=heads.view.probabilities.end
  const patchVisibility=(1-end)*(conflict ? .25 : overlap ? .8 : 1)
  const wr=lead*peak(r.shape)
  const wg=spars*support*peak(g.shape)
  const wl=patchVisibility*peak(l.shape)**1.5*support
  // Vote on outline first. Splitting the square vote across four heights
  // here would make the nearest single triangular alternative win too often.
  const calibrated=ctx.calibrated&&local&&ctx.probes?.narrow?.[index]&&ctx.probes.wide?.[index]
  const original=calibrated?calibratedOutline(ctx,sails,index,rag,coeff):
    pool([r.shape,g.shape,l.shape],[.75*wr,wg,6*wl])
  const mast=calibrated&&ctx.contour?.masts.length===count&&ctx.contour.masts[index]
  const shape=mast?blendOutline(original,mast,original.probabilities,mast.shape,ctx.contour.shapeWeight,
    sharedShape(ctx,mast)):original
  let prediction=shape.value,tiersInferred=false,tier
  if(prediction==='square'){
    // Overlapping patches can agree on shape while seeing another mast's
    // upper sails. Let the full view and the donor resolve the yard count.
    tier=pool([r.tiers,g.tiers,l.tiers],[(overlap ? .6 : 3)*wr,wg,overlap?0:6*wl])
    tiersInferred=overlap&&family(h.value)!=='square'&&family(base)!=='square'
    if(mast&&tier){
      tier=blendOutline(tier,mast,tier.probabilities,mast.tiers,ctx.contour.tierWeight,
        original.value!=='square'?1:0)
      if(tier.weights.contour>.3&&tier.confidence>.6)tiersInferred=false
    }
    prediction=tiersInferred||!tier?'square1':tier.value
  }
  const supported=family(h.value)===shape.value||local&&family(local.value)===shape.value
  const visibility=(1-shape.weights.local)*spars+shape.weights.local*patchVisibility
  return {prediction,global:h.value,local:local?.value,weights:shape.weights,
    confidence:calibrated?shape.confidence:shape.confidence*visibility*support,
    ...(calibrated?{localConfidence:shape.localConfidence,stability:shape.stability,calibrated:true}:{}),
    visibility,source:supported||shape.value!==original.value?'vision':'template',
    evidence:'fusion',overlap,tiersInferred,
    ...(tier&&!tiersInferred?{tierWeights:tier.weights,tierConfidence:tier.confidence*visibility*support}:{})}
}
