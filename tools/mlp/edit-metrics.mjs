// Score the geometry before or after literal instructions with one rubric.
// Only the two reference plans define the expected change mask. A model's
// declared intent, predicted source, and row.kind never define that mask.
import {namedPaint} from '../../src/design/brief.js'
import {swatches} from '../../src/roles/orders.js'

const dyes=new Map()
for(const [name,hex] of Object.entries(swatches)){
  // The literal parser and the network have slightly different swatches
  // for the same named dye. Do not merge unrelated colours or all darks.
  dyes.set(hex,name)
  const literal=namedPaint(name+'色')?.value
  if(literal)dyes.set(literal,name)
}
const sailColor=p=>dyes.get(p.paint.sail)??p.paint.sail
const same=(a,b)=>a===b
const keys=(group,fields)=>(a,b)=>fields.every(k=>a[group][k]===b[group][k])
const sequence=(a,b,eq)=>a.length===b.length&&a.every((v,i)=>eq(v,b[i],i))
const masts=p=>p.rig.masts
const compareMasts=fn=>(a,b,base)=>sequence(masts(a),masts(b),(m,n,i)=>fn(m,n,masts(base)[i]??n))
// Length, beam and mast height allow a 2.5 percentage point difference
// relative to the unedited dimension. A 10% change cannot pass at 0%.
const close=(a,b,base)=>Math.abs(a-b)<=.025*base+1e-8
const dim=key=>(a,b,base)=>close(a[key],b[key],base[key])
const onSails=(p,q)=>masts(p).length>0||masts(q).length>0
const rules=[
  ['船长',dim('length')],
  ['船宽',dim('beam')],
  ['船型与混合比例',(a,b)=>a.type===b.type&&sequence(a.hullMix??[],b.hullMix??[],(x,y)=>Math.abs(x-y)<=25)],
  ['船体曲线',(a,b)=>Object.keys(b.hull).every(k=>Math.abs(a.hull[k]-b.hull[k])<=3)],
  ['桅数',(a,b)=>masts(a).length===masts(b).length],
  ['各桅帆种与层数',compareMasts((m,n)=>same(m.sail,n.sail)),onSails],
  ['各桅高度',compareMasts((m,n,src)=>close(m.h,n.h,src.h)),onSails],
  ['桅位倾角与帆宽',compareMasts((m,n)=>Math.abs(m.x-n.x)<=2&&Math.abs(m.rake-n.rake)<=1&&Math.abs(m.w-n.w)<=2),onSails],
  ['艏帆与旗帜',keys('rig',['sprit','jib','flags'])],
  ['桨对数',keys('deck',['oars'])],
  ['舷炮层数',keys('deck',['guns'])],
  ['甲板用途',keys('deck',['outfit'])],
  ['货物布置',keys('deck',['cargo'])],
  ['首尾楼高度',keys('deck',['raised','forward'])],
  ['舱楼与尾廊',keys('deck',['cabin','gallery'])],
  ['艏饰与撞角',keys('deck',['beak','ram'])],
  ['雕饰与盾牌',keys('deck',['decor','shields'])],
  ['帆色',(a,b)=>sailColor(a)===sailColor(b),onSails],
  ['木色与舷板色',keys('paint',['wood','trim'])],
  ['纹章',keys('paint',['emblem']),onSails],
  ['帆边与条纹',keys('paint',['border','stripe']),onSails],
  ['纹样底色与鎏金',keys('paint',['ink','gilt'])]
]
export const editFeatures=Object.freeze(rules.map(([name])=>name))

function summarize(rows){
  let changedRequests=0,fulfilled=0,retained=0,intact=0,strict=0
  for(const {base,plan,predicted} of rows){
    let required=0,misses=0,damage=0
    for(const [,matches,applicable] of rules){
      if(applicable&&!applicable(base,plan))continue
      const ok=matches(predicted,plan,base)
      if(!matches(base,plan,base)){
        required++
        if(!ok)misses++
      }else{
        intact++
        if(ok)retained++
        else damage++
      }
    }
    if(required){
      changedRequests++
      if(!misses)fulfilled++
    }
    if(!misses&&!damage)strict++
  }
  const ratio=(n,d)=>d?n/d:null
  // No requested edit exists on a keep-only group. Its hit rate is null.
  return {requests:rows.length,changedRequests,requested:ratio(fulfilled,changedRequests),
    untouched:ratio(retained,intact),strict:ratio(strict,rows.length)}
}
export function scoreEdits(rows){
  const groups=Object.groupBy(rows,r=>r.kind)
  const byKind=Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,summarize(v)]))
  return {...summarize(rows),byKind}
}
