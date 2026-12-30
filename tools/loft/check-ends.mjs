// Compare end geometry while leaving CVAE 2, the seed and the design unchanged.
// Run from the worktree root with node tools/loft/check-ends.mjs.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {Triangle} from 'three'
import {workshop,vec} from '../../src/mesh.js'
import {cards,baselineSeed} from '../../src/roles/archetypes/catalog.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'
import {shipwright} from '../../src/design/hull.js'
import {normalize} from '../../src/roles/schema.js'
import {surfaceProgram,surfaceBuilder} from '../../src/roles/surface-program.js'

const seeds=[baselineSeed,17,2026]
const oldOnly=process.argv.includes('--baseline-only')
const target='research/loft/ends'
const min=Math.min,max=Math.max,abs=Math.abs
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length

// Inspect the actual production triangles, including UV seams between materials.
// Float32 is also how the position attribute is packed before scaling the mesh.
function shell(batches){
  const weld=new Map(),points=[],triangles=[]
  let degenerates=0,volume=0
  for(const [name,{p,ix}] of batches){
    assert(p.every(Number.isFinite)&&ix.length%3===0&&ix.every(i=>Number.isInteger(i)&&i>=0&&3*i<p.length),name)
    if(name!=='Hull / hull'&&name!=='Hull / deck')continue
    const ids=[]
    for(let i=0;i<p.length;i+=3){
      const pt=vec(Math.fround(p[i]),Math.fround(p[i+1]),Math.fround(p[i+2]))
      const key=pt.x+','+pt.y+','+pt.z
      if(!weld.has(key)){
        pt.id=points.length
        weld.set(key,pt)
        points.push(pt)
      }
      ids.push(weld.get(key))
    }
    for(let i=0;i<ix.length;i+=3){
      const a=ids[ix[i]],b=ids[ix[i+1]],c=ids[ix[i+2]]
      const n=vec().subVectors(b,a).cross(vec().subVectors(c,a))
      const area2=n.length()
      if(area2<1e-10)degenerates++
      volume+=a.dot(n)/6
      triangles.push({a,b,c,n:n.normalize(),
        x0:min(a.x,b.x,c.x),x1:max(a.x,b.x,c.x),
        y0:min(a.y,b.y,c.y),y1:max(a.y,b.y,c.y),
        z0:min(a.z,b.z,c.z),z1:max(a.z,b.z,c.z)})
    }
  }
  assert(points.length&&triangles.length&&Number.isFinite(volume)&&volume>0,'invalid signed volume')
  return {points,triangles,degenerates}
}

// The old transom and deck have coincident but differently subdivided edges.
// Distinguish a collinear T-junction from an actual open seam.
function topology({triangles,points}){
  const edges=new Map()
  function add(a,b,map=edges){
    const id=min(a.id,b.id)*points.length+max(a.id,b.id)
    const item=map.get(id)
    if(!item)map.set(id,{a,b,count:1,net:1})
    else{item.count++;item.net+=item.a===a?1:-1}
  }
  for(const {a,b,c} of triangles){add(a,b);add(b,c);add(c,a)}
  const unmatched=[]
  let nonManifold=0,winding=0
  for(const edge of edges.values()){
    if(edge.count===1)unmatched.push(edge)
    else if(edge.count>2)nonManifold++
    else if(edge.net)winding++
  }
  const boundary=new Set(unmatched.flatMap(({a,b})=>[a,b]))
  const split=new Map()
  for(const {a,b} of unmatched){
    const dir=vec().subVectors(b,a),len2=dir.lengthSq()
    const chain=[{p:a,t:0},{p:b,t:1}]
    for(const p of boundary){
      if(p===a||p===b)continue
      const r=vec().subVectors(p,a),t=r.dot(dir)/len2
      if(t>0&&t<1&&r.addScaledVector(dir,-t).lengthSq()<1e-12)chain.push({p,t})
    }
    chain.sort((p,q)=>p.t-q.t)
    for(let i=1;i<chain.length;i++)add(chain[i-1].p,chain[i].p,split)
  }
  const open=[...split.values()].filter(e=>e.net||e.count!==2).length
  return {rawBoundaryEdges:unmatched.length,open,nonManifold,winding,
    euler:points.length-edges.size+triangles.length}
}

// Sweep the shell in x, cull disjoint bounds and require a proper crossing
// through both triangle planes. Coplanar contacts are outside this test.
function cutsPlane(t,n,d){
  const a=t.a.dot(n)-d,b=t.b.dot(n)-d,c=t.c.dot(n)-d
  return min(a,b,c)<-1e-8&&max(a,b,c)>1e-8
}
const face=new Triangle(),p=vec()
function pierces(a,b,n,d){
  const s=a.dot(n)-d,t=b.dot(n)-d
  if(s*t>=0||min(abs(s),abs(t))<=1e-8)return false
  return face.containsPoint(p.lerpVectors(a,b,s/(s-t)))
}
function cutsFace(t,u,d){
  face.set(u.a,u.b,u.c)
  return pierces(t.a,t.b,u.n,d)||pierces(t.b,t.c,u.n,d)||pierces(t.c,t.a,u.n,d)
}
function crossings(tris){
  tris.sort((a,b)=>a.x0-b.x0)
  let count=0
  for(let i=0;i<tris.length;i++){
    const a=tris[i],da=a.n.dot(a.a)
    for(let j=i+1;j<tris.length;j++){
      const b=tris[j]
      if(b.x0>a.x1)break
      if(a.y1<b.y0||a.y0>b.y1||a.z1<b.z0||a.z0>b.z1)continue
      if(!cutsPlane(b,a.n,da))continue
      const db=b.n.dot(b.a)
      if(cutsPlane(a,b.n,db)&&(cutsFace(a,b,db)||cutsFace(b,a,da)))count++
    }
  }
  return count
}

// Check the shell against the actual centrelines of the keel and posts.
// A straight segment may leave a curved end between two contact points.
function attachments(tris,contacts){
  let misses=0,worst=0
  for(const {q,r} of contacts){
    let d=Infinity
    for(const t of tris){
      if(t.x0>q.x+r)break
      if(t.x1<q.x-r||t.y0>q.y+r||t.y1<q.y-r||t.z0>q.z+r||t.z1<q.z-r)continue
      const hit=face.set(t.a,t.b,t.c).closestPointToPoint(q,p)
      d=min(d,hit.distanceTo(q))
      if(d<1e-8)break
    }
    if(d>r)misses++
    else worst=max(worst,d/r)
  }
  return {probes:contacts.length,misses,maxRadiusUsed:worst}
}

// The bare build omits steering gear. Inspect attachment locations emitted
// by the normal, complete build against the same bare outer surface.
function steering(plan,sections,triangles){
  const shop=workshop({}),contacts=[]
  const {rod,part}=shop
  let label,kind
  shop.note=name=>{label=name}
  shop.part=name=>{label=undefined;part(name)}
  shop.rod=(m,a,b,r,n,r2=r)=>{
    if(label==='侧舵支架'||label==='尾舵支架'){
      kind=label
      contacts.push({q:b,r:r2})
    }
    return rod(m,a,b,r,n,r2)
  }
  shipwright(shop,plan,sections)
  shop.inspect(batches=>{
    for(const [name,{p}] of batches)assert(p.every(Number.isFinite),name)
  })
  if(!plan.deck.thwarts)assert(contacts.length>0,'no rudder mount probes')
  return {kind,...attachments(triangles,contacts)}
}

// Plane intersections are measured on the actual shell, in metres. A deck
// outline alone hides the effect of rake, round counters and the forefoot.
function outline(triangles,plan){
  const scale=plan.length/32,profile=[0,.05,.1,.9,.95,1].map(t=>({x:t*32-16,w:0}))
  let stern=Infinity,bow=-Infinity
  function edge(a,b){
    if(a.y!==b.y&&a.y*b.y<=0){
      const x=a.x-a.y*(b.x-a.x)/(b.y-a.y)
      stern=min(stern,x);bow=max(bow,x)
    }
    if(a.x===b.x)return
    for(const bin of profile)if(bin.x>=min(a.x,b.x)&&bin.x<=max(a.x,b.x)){
      bin.w=max(bin.w,abs(a.z+(bin.x-a.x)*(b.z-a.z)/(b.x-a.x)))
    }
  }
  for(const {a,b,c} of triangles){edge(a,b);edge(b,c);edge(c,a)}
  assert(Number.isFinite(stern)&&Number.isFinite(bow)&&stern<bow)
  return {breadths:profile.map(b=>b.w*2*scale),sternSetback:(16+stern)*scale,bowSetback:(16-bow)*scale}
}

function audit(plan,raw){
  const sections=reshape(raw,plan)
  for(const section of sections){
    assert(Object.values(section).every(Number.isFinite))
    assert(section.width>=0&&section.width<=section.belly+1e-6&&section.keel>0&&section.rise>0)
  }
  const breadth=sections.map(s=>s.belly)
  const variation=breadth.slice(1).reduce((sum,w,i)=>sum+abs(w-breadth[i]),0)
  const reversal=max(0,(variation+breadth[0]+breadth.at(-1))/2-max(...breadth))
  const shop=workshop({}),contacts=[]
  let posts=0
  const tube=shop.tube
  shop.tube=(m,pts,r,...rest)=>{
    if(m==='walnut'&&pts.every(q=>abs(q.z)<1e-6)){
      // A carved return extends freely above the after gunwale.
      // Only its foot touches the shell, unlike the keel and both stems.
      const extension=pts.every(q=>q.y>0)
      if(!extension)posts++
      for(let i=0;i<(extension?1:pts.length);i++){
        contacts.push({q:pts[i],r})
        if(i)contacts.push({q:pts[i-1].clone().lerp(pts[i],.5),r})
      }
    }
    return tube(m,pts,r,...rest)
  }
  shipwright(shop,plan,sections,null,{bare:true})
  assert(posts>=3,'keel or post probes missing')
  const mesh=shop.inspect(shell)
  const {triangles,degenerates}=mesh
  const topo=topology(mesh)
  const count=crossings(triangles)
  const result={...outline(triangles,plan),endSections:[breadth[0],breadth.at(-1)],reversal,
    triangles:triangles.length,degenerates,...topo,crossings:count,anchors:attachments(triangles,contacts)}
  if(plan.endVersion===2)result.steering=steering(plan,sections,triangles)
  return result
}

const rows=[]
for(const {id,baseline} of cards)for(const seed of seeds){
  const plan=normalize({...baseline,seed,loftVersion:2})
  const raw=draftSections(plan)
  const row={id,seed,stern:plan.hull.stern,entry:plan.hull.entry,beam:plan.beam,before:audit(plan,raw)}
  if(!oldOnly){
    const next=normalize({...plan,endVersion:2})
    assert.deepEqual(next,{...plan,endVersion:2})
    assert.deepEqual(draftSections(next),raw)
    row.after=audit(next,raw)
  }
  rows.push(row)
}
const metrics=['degenerates','rawBoundaryEdges','open','nonManifold','winding','crossings']
function summary(version){
  const all=rows.map(row=>row[version])
  return {ships:all.length,...Object.fromEntries(metrics.map(k=>[k,all.reduce((sum,s)=>sum+s[k],0)])),
    eulerNotTwo:all.filter(s=>s.euler!==2).length,reverseFlags:all.filter(s=>s.reversal>.01).length,
    contactMisses:all.reduce((sum,s)=>sum+s.anchors.misses,0),contactTests:all.reduce((sum,s)=>sum+s.anchors.probes,0),
    ...version==='after'?{steeringMisses:all.reduce((sum,s)=>sum+s.steering.misses,0),
      steeringTests:all.reduce((sum,s)=>sum+s.steering.probes,0),
      steeringTypes:Object.fromEntries(Object.entries(Object.groupBy(all,s=>s.steering.kind??'none')).map(([k,a])=>[k,a.length]))}:{},
    endWidthsByStern:[...new Set(rows.map(r=>r.stern))].sort((a,b)=>a-b).map(stern=>{
      const subset=rows.filter(r=>r.stern===stern)
      return {stern,count:subset.length,meanBeamFraction:mean(subset.map(r=>r[version].endSections[0]))}
    })}
}
const report={
  method:{seeds,loftVersion:2,versions:'before has no endVersion, after has endVersion 2',
    scope:'Welded Float32 structural outer hull, caps and main deck. Embellishments and paint excluded.',
    crossings:'Proper, non-coplanar triangle crossings. Not an exhaustive collision test.',
    open:'Unmatched edges after splitting collinear T-junctions. Euler and rawBoundaryEdges are before splitting.',
    breadths:'Maximum full width in metres at 0, 5, 10, 90, 95 and 100 percent of the nominal deck length.',
    endSections:'Maximum breadth at the first and last design station as a fraction of beam, before rake.',
    setback:'Distance in metres between nominal deck end and y=0 waterplane at each end.',
    anchors:'Check keel and stem centrelines at vertices and midpoints against the shell using the tube radius. Above-deck returns attach only at the foot.',
    steering:'New side and stern rudder braces checked at their hull attachment endpoint using the brace radius.',
    reverseFlags:'Accumulated departures from single-peak section breadth above one percent of beam.'},
  before:summary('before'),...oldOnly?{}:{after:summary('after')},rows}
mkdirSync(target,{recursive:true})
writeFileSync(target+(oldOnly?'/baseline.json':'/geometry.json'),JSON.stringify(report,
  (_,x)=>typeof x==='number'?+x.toFixed(7):x,2)+'\n')
console.log('before',report.before)
if(!oldOnly){
  console.log('after',report.after)
  const invalid=rows.filter(({after:s})=>metrics.some(k=>s[k]!==0)||s.euler!==2||s.anchors.misses||s.steering.misses)
  assert.equal(invalid.length,0,JSON.stringify(invalid.slice(0,3)))
  // A watertight copy of the old transom would still fail these checks.
  const examples=rows.filter(r=>r.seed===baselineSeed)
  for(const {id,after,before} of examples){
    const [stern,bow]=after.endSections
    if(id==='longship')assert(stern<.05&&bow<.05&&after.steering.kind==='侧舵支架')
    if(id==='fluyt')assert(stern>.2&&stern<before.endSections[0]&&after.steering.kind==='尾舵支架')
    if(id==='shachuan')assert(bow>.4&&bow>before.endSections[1])
    if(id==='fuchuan')assert(stern>.55&&after.steering.kind==='尾舵支架')
  }
  // The construction animation accounts for every face of the two caps.
  // Exercise its separate staged writer with the actual geometry operations.
  for(const {id,baseline} of cards){
    if(!['longship','fluyt','shachuan','royal-galley','sampan'].includes(id))continue
    for(const endVersion of [1,2]){
      const plan=normalize({...baseline,loftVersion:2,endVersion})
      const program=surfaceProgram(plan,reshape(draftSections(plan),plan),false)
      const materials=Object.fromEntries(program.materials.map(key=>[key,{}]))
      const builder=surfaceBuilder(program,materials)
      for(const phase of [...Object.values(program.phases),program.tasks.length])builder.advance(phase)
      const group=builder.finish(plan.length/32)
      assert.equal(builder.faces,program.total)
      for(const mesh of group.children)mesh.geometry.dispose()
    }
  }
}
