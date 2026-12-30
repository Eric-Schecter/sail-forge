// Compare the two ornament passes on the same hull, deck and rig.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,writeFileSync} from 'node:fs'
import {Box3,Ray,Triangle} from 'three'
import {vec,workshop} from '../../src/mesh.js'
import {cards,baselineSeed} from '../../src/roles/archetypes/catalog.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'
import {normalize} from '../../src/roles/schema.js'
import {surfaceProgram} from '../../src/roles/surface-program.js'

const out='research/loft/ornaments'
const focus=new Set(['royal-galley','galleon','ottoman-galleass','longship','fuchuan','ship-of-the-line','east-indiaman','sampan','fluyt','suphannahong','knarr',
  'frigate','bird-junk','baltimore-clipper','great-republic','dromon','sambuk'])
const focused=process.argv.includes('--focus')
const priorOnly=process.argv.includes('--baseline')
const versions={loftVersion:2,endVersion:2,deckVersion:2,rigVersion:2}
const label=o=>[o.id,o.part,o.note,o.kind,o.name].filter(v=>v!=null).join(' ')
const {min,max,floor,round}=Math

// In the original pass the final scrolls were written under Working deck
// without a new note. Find their distinctive leading vine after the gear.
function oldScrollStart(ops){
  return ops.find(o=>o.part==='Working deck'&&o.kind==='tube'&&o.name==='brass'&&
    o.args[1].length===33&&o.args[2]===.048)?.id??Infinity
}
function group(o,start){
  if(o.part==='Figurehead'||o.part==='Carved serpent')return 'bow'
  if(o.part==='Stern gallery')return 'stern'
  if(o.part==='Hull relief'||o.part==='Hull'&&o.note==='舷侧卷草浮雕'||
    o.part==='Working deck'&&o.id>=start||o.part==='Broadside'&&o.note?.endsWith('舷铜饰'))return 'side'
}

// Replay only the workshop calls. No animation tasks or GPU resources are
// needed to compare indexed geometry including the actual sampled grids.
function coreHash(ops){
  const h=createHash('sha256'),shop=workshop()
  for(const o of ops){
    if(o.group)continue
    shop.part(o.part)
    shop[o.kind](...o.args)
  }
  for(const [name,b] of shop.inspect(b=>b))h.update(name).update(Float32Array.from(b.p)).update(Uint32Array.from(b.ix))
  return h.digest('hex')
}

function build(o){
  const shop=workshop()
  shop.part(o.part)
  shop[o.kind](...o.args)
  const {p,ix}=shop.inspect(b=>b.get(o.batch))
  assert.equal(ix.length,o.count*3,label(o))
  const points=[]
  for(let i=0;i<p.length;i+=3){
    const v=vec().fromArray(p,i)
    assert(Number.isFinite(v.x+v.y+v.z),label(o)+' invalid point')
    points.push(v)
  }
  assert(ix.every(i=>Number.isInteger(i)&&i>=0&&i<points.length),label(o)+' invalid index')
  const triangles=[]
  for(let i=0;i<ix.length;i+=3)triangles.push(new Triangle(points[ix[i]],points[ix[i+1]],points[ix[i+2]]))
  return Object.assign(o,{ix,points,triangles,box:new Box3().setFromPoints(points)})
}

// Coincident caps of touching tubes may meet face to face. Track these
// separately from two complete duplicated pieces in different materials.
function inspectFaces(pieces,stats){
  const ids=new Map(),faces=new Map(),solids=new Map()
  const radix=pieces.reduce((n,o)=>n+o.points.length,1)
  assert(Number.isSafeInteger(radix**3))
  const id=p=>{
    const k=round(p.x*1e6)+','+round(p.y*1e6)+','+round(p.z*1e6)
    if(!ids.has(k))ids.set(k,ids.size)
    return ids.get(k)
  }
  for(const o of pieces){
    const part=stats[o.group]
    part.vertices+=o.points.length
    part.faces+=o.triangles.length
    part.pieces++
    const vertices=o.points.map(id)
    const solid=vertices.slice().sort((a,b)=>a-b).join(',')
    if(solids.has(solid))stats.duplicates.push([label(solids.get(solid)),label(o)])
    solids.set(solid,o)
    for(let j=0;j<o.ix.length;j+=3){
      if(o.triangles[j/3].getArea()<1e-10)stats.degenerates.push(label(o))
      let a=vertices[o.ix[j]],b=vertices[o.ix[j+1]],c=vertices[o.ix[j+2]]
      if(b<a&&b<c)[a,b,c]=[b,c,a]
      if(c<a&&c<b)[a,b,c]=[c,a,b]
      const key=(a*radix+min(b,c))*radix+max(b,c)
      if(faces.has(key)){
        const prev=faces.get(key)
        if((prev>0)===(b<c))stats.sameFaces++
        else if(o.kind==='box'&&Math.abs(prev)===2)stats.boxJoints++
        else if(cap(o,j)&&Math.abs(prev)===1)stats.capJoints++
        else stats.opposedFaces++
      }else faces.set(key,(b<c?1:-1)*(cap(o,j)?1:o.kind==='box'?2:3))
    }
  }
}
function cap(o,j){
  return o.kind==='rod'&&j>=6*(o.args[4]??8)||
    o.kind==='tube'&&j>=6*(o.args[1].length-1)*(o.args[3]??6)
}

// Test edges against indexed triangles in both directions. This excludes
// empty corners of rotated port bounding boxes and tangent near misses.
const ray=new Ray(),hit=vec()
function edge(a,b,t,minX){
  if(a.x<=minX&&b.x<=minX)return false
  ray.origin.copy(a)
  const len=ray.direction.subVectors(b,a).length()
  if(len<1e-9)return false
  ray.direction.divideScalar(len)
  return ray.intersectTriangle(t.a,t.b,t.c,false,hit)&&a.distanceTo(hit)<=len+1e-8&&hit.x>minX
}
function cut({a,b,c},t,minX){return edge(a,b,t,minX)||edge(b,c,t,minX)||edge(c,a,t,minX)}
function touches(a,b,minX=-Infinity,triangles=b.triangles){
  if(triangles.length>16){
    triangles=triangles.filter(t=>a.box.intersectsTriangle(t))
    if(!triangles.length)return false
  }
  for(const t of a.triangles){
    if(!b.box.intersectsTriangle(t))continue
    for(const u of triangles)if(cut(t,u,minX)||cut(u,t,minX))return true
  }
  return false
}

// A small casting can sit completely inside a larger solid without
// crossing its surface. Only use containment on closed, convex primitives.
const normal=vec(),delta=vec()
function enclosed(p,o){
  if(!o.box.containsPoint(p)||!['rod','box','bead'].includes(o.kind))return false
  const center=o.kind==='rod'?o.args[1].clone().lerp(o.args[2],.5):o.args[1]
  for(const t of o.triangles){
    t.getNormal(normal)
    if(delta.subVectors(center,t.a).dot(normal)*delta.subVectors(p,t.a).dot(normal)<-1e-10)return false
  }
  hit.copy(p)
  return true
}
function contact(a,b){
  return a.box.intersectsBox(b.box)&&(touches(a,b)||enclosed(a.points[0],b)||enclosed(b.points[0],a))
}

// A separate diagnostic. Keep bowsprit fittings and the socket out of
// this test. Count each pair once, retaining its first intersection.
const rigParts=new Set(['Standing rigging','Stays','Headsails','Spritsail','Yards'])
function forwardLimit({args:a,kind}){
  if(kind==='rope')return max(a[0].x,a[1].x)+(a[2]??.023)
  if(kind==='rod')return max(a[1].x,a[2].x)+max(a[3],a[5]??0)
  if(kind==='tube')return max(...a[1].map(p=>p.x))+max(a[2],a[4]??0)
  if(kind==='bead')return a[1].x+a[2]
  return Infinity
}
function bowRig(ops,bow){
  const hits=[]
  const body=bow.filter(o=>o.note!=='首雕座榫')
  const bounds=new Box3()
  for(const piece of body)bounds.union(piece.box)
  for(const op of ops){
    if(!(rigParts.has(op.part)||op.part==='Beakhead'&&(op.kind==='rope'||op.name==='spar')))continue
    const minX=op.part==='Yards'?16:-Infinity
    if(forwardLimit(op)<max(bounds.min.x,minX))continue
    const target=build(op)
    if(!target.box.intersectsBox(bounds))continue
    const triangles=target.triangles.filter(t=>bounds.intersectsTriangle(t))
    if(!triangles.length)continue
    for(const piece of body){
      if(!piece.box.intersectsBox(target.box)||!touches(piece,target,minX,triangles))continue
      hits.push({figure:label(piece),target:label(target),part:op.part,material:op.name,point:hit.toArray()})
    }
  }
  return hits
}

// Check each new relief as an assembly. A tail curl fastens to the old
// post on a double-ended hull. Other mountings belong on the stern gallery.
function sternMounts(ops,pieces,stats){
  const stern=pieces.filter(o=>o.group==='stern')
  const carved=o=>o.note?.startsWith('艉雕')
  const panels=stern.filter(carved)
  if(!panels.length)return
  const posts=ops.filter(o=>o.part==='Hull'&&o.kind==='bead'&&o.args[1].x<-15.5).map(build)
  const backing=stern.filter(o=>!carved(o)&&!['window','lamp','cannon','black'].includes(o.name))
  const guns=stern.filter(o=>o.name==='cannon'||o.name==='black'||o.note==='艉楼炮窗')
  for(const note of new Set(panels.map(o=>o.note))){
    const family=panels.filter(o=>o.note===note)
    const seat=note.includes('尾柱')?posts:note.includes('珠冠')?panels.filter(o=>o.note!==note):backing
    stats.mounts++
    if(!family.some(o=>seat.some(s=>contact(o,s))))stats.misses.push('No support for '+note)
    for(const o of family)for(const gun of guns)if(contact(o,gun))stats.contacts.push([label(o),label(gun),hit.toArray()])
  }
}

// Spatial bins over the actual paint grids keep the distance test local.
// Measure the closest vertex of each casting. This flags isolated pieces
// well clear of the wood, while allowing raised tips and stacked details.
const tolerance=.15
function backing(ops){
  const index=new Map()
  const key=(x,y,z)=>[x,y,z].join(',')
  const bounds=new Box3()
  for(const o of ops)for(const t of (o.triangles??build(o).triangles)){
    bounds.setFromPoints([t.a,t.b,t.c]).expandByScalar(tolerance*2)
    const {min:a,max:b}=bounds
    for(let x=floor(a.x);x<=b.x;x++)for(let y=floor(a.y);y<=b.y;y++)for(let z=floor(a.z);z<=b.z;z++){
      const k=key(x,y,z)
      if(!index.has(k))index.set(k,[])
      index.get(k).push(t)
    }
  }
  const q=vec()
  return o=>{
    let best=2*tolerance
    for(const p of o.points){
      const nearby=index.get(key(floor(p.x),floor(p.y),floor(p.z)))??[]
      for(const t of nearby){
        best=min(best,t.closestPointToPoint(p,q).distanceTo(p))
        if(best<1e-6)return 0
      }
    }
    return best
  }
}

const counter=()=>({pieces:0,vertices:0,faces:0})
function inspect(plan,sections){
  const {ops,total}=surfaceProgram(plan,sections,false,true)
  const start=oldScrollStart(ops)
  for(const o of ops)o.group=group(o,start)
  const pieces=ops.filter(o=>o.group).map(build)
  const stats={total,bow:counter(),stern:counter(),side:counter(),sameFaces:0,opposedFaces:0,capJoints:0,boxJoints:0,
    duplicates:[],degenerates:[],misses:[],contacts:[],maxGap:0,stacked:0,arms:0,mounts:0,bowRig:[]}
  inspectFaces(pieces,stats)
  sternMounts(ops,pieces,stats)
  const bow=pieces.filter(o=>o.group==='bow')
  if(bow.length){
    stats.bowRig=bowRig(ops,bow)
    const seat=ops.findLast(o=>o.part==='Beakhead'&&
      (plan.deck.ram?o.kind==='rod'&&o.name==='walnut':o.kind==='bead'&&o.name==='gold'))
    assert(seat,'No figurehead seat')
    build(seat)
    const socket=bow.filter(o=>o.note==='首雕座榫')
    if(plan.ornamentVersion===2){
      assert(socket.length,'Missing socket')
      // A raised socket can span several pieces. Follow a continuous path
      // from the original timber through the knees to the carved body.
      const connected=[seat]
      for(const timber of connected)for(const piece of socket){
        if(!connected.includes(piece)&&contact(piece,timber))connected.push(piece)
      }
      const fitted=connected.slice(1)
      if(!fitted.length)stats.misses.push('Socket clear of '+label(seat))
      else if(!bow.some(o=>!socket.includes(o)&&fitted.some(s=>contact(o,s))))stats.misses.push('Figure clear of socket')
    }else if(!bow.some(o=>contact(o,seat)))stats.misses.push('No contact with '+label(seat))
  }
  const side=pieces.filter(o=>o.group==='side')
  if(side.length){
    const gap=backing(ops.filter(o=>o.kind==='grid'&&o.name==='paint'&&['Hull','Quarterdeck','Forecastle','Broadside'].includes(o.part)))
    const guns=ops.filter(o=>o.part==='Broadside'&&o.note?.includes('炮')&&!o.note.includes('炮墙')&&o.kind!=='bead').map(build)
    stats.arms=guns.length
    let seated=[],raised=[]
    for(const o of side){
      const d=gap(o)
      stats.maxGap=max(stats.maxGap,d)
      if(d>tolerance)raised.push(o)
      else seated.push(o)
      for(const gun of guns)if(contact(o,gun))stats.contacts.push([label(o),label(gun),hit.toArray()])
    }
    // Raised heraldry can be proud of the planking. Trace such pieces
    // back to a grounded casting, never to another unsupported cluster.
    while(raised.length){
      const base=backing(seated.filter(o=>o.note==='舷饰 · 艉楼侧板'))
      const next=[],unsupported=[]
      for(const o of raised){
        if(base(o)<=.06||seated.some(s=>contact(o,s)))next.push(o)
        else unsupported.push(o)
      }
      if(!next.length){
        for(const o of unsupported)stats.misses.push([label(o),gap(o)])
        break
      }
      stats.stacked+=next.length
      seated=next
      raised=unsupported
    }
  }
  return {hash:coreHash(ops),stats}
}

function summary(rows,version){
  const data=rows.map(r=>r[version])
  const sum=fn=>data.reduce((s,r)=>s+fn(r),0)
  const parts=k=>({ships:sum(s=>Number(!!s[k].pieces)),pieces:sum(s=>s[k].pieces),
    vertices:sum(s=>s[k].vertices),faces:sum(s=>s[k].faces)})
  return {ships:data.length,total:sum(s=>s.total),bow:parts('bow'),stern:parts('stern'),side:parts('side'),
    bowRigShips:sum(s=>Number(!!s.bowRig.length)),bowRigPairs:sum(s=>s.bowRig.length),
    sameFaces:sum(s=>s.sameFaces),opposedFaces:sum(s=>s.opposedFaces),duplicates:sum(s=>s.duplicates.length),
    boxJoints:sum(s=>s.boxJoints),capJoints:sum(s=>s.capJoints),
    degenerates:sum(s=>s.degenerates.length),arms:sum(s=>s.arms),mounts:sum(s=>s.mounts),contacts:sum(s=>s.contacts.length),
    misses:sum(s=>s.misses.length),maxGap:max(...data.map(s=>s.maxGap)),stacked:sum(s=>s.stacked)}
}
const rows=[],seeds=focused||priorOnly?[baselineSeed]:[baselineSeed,17,2026]
for(const seed of seeds)for(const {id,baseline} of cards){
  if(focused&&!focus.has(id))continue
  const plan=normalize({...baseline,seed,...versions})
  const sections=reshape(draftSections(plan),plan)
  const before=inspect(plan,sections)
  const row={id,seed,coreHash:before.hash,before:before.stats}
  if(!priorOnly){
    const next=normalize({...plan,ornamentVersion:2})
    assert.deepEqual(next,{...plan,ornamentVersion:2})
    assert.deepEqual(reshape(draftSections(next),next),sections)
    const after=inspect(next,sections)
    assert.equal(after.hash,before.hash,id+' hull/deck/rig mismatch')
    row.after=after.stats
    assert.equal(!!row.after.side.faces,!!plan.deck.decor,id+' side relief request')
    assert.equal(!!row.after.bow.faces,!!plan.deck.beak,id+' figurehead request')
  }
  rows.push(row)
  const s=row.after??row.before
  if(focused||process.argv.includes('--details'))for(const [v,stage] of [['before',row.before],['after',row.after]]){
    if(stage?.bowRig.length)console.log(id,seed,v,stage.bowRig.length,[...new Set(stage.bowRig.map(o=>o.target))],stage.bowRig[0])
  }
  if(s.misses.length||s.contacts.length||s.duplicates.length||s.degenerates.length||s.sameFaces){
    console.log(id,seed,s.misses.length,s.contacts.length,s.duplicates.length,s.degenerates.length,s.sameFaces)
    if(focused||process.argv.includes('--details'))for(const v of [s.misses,s.contacts,s.duplicates,s.degenerates])if(v.length)console.log(v.slice(0,3))
  }
}
const report={method:{seeds,...versions,ornamentVersion:'original absent; revised 2',
  core:'Equal sections and SHA-256 of material batches, positions and indices for every non-ornament part.',
  scope:'Figurehead and Carved serpent, entire Stern gallery including architecture, Hull relief and legacy side ornaments.',
  geometry:'Finite indexed vertices. Area below 1e-10, coincident faces by winding and identical vertex multisets at 1e-6 in L/32 units. Opposing cap and box joints counted separately.',
  contacts:'Two-way edge-triangle intersection and convex containment checks. Bow to timber or boss via socket. Side ornaments vs broadside gun frames, lids and barrels.',
  mounts:'Each new stern carving group must touch the gallery, sternpost or shield below, clear of stern gun ports and barrels.',
  bowRig:'Figurehead except socket vs Beakhead spar and ropes, standing rigging, stays, headsails, spritsail and yards forward of x=16. First edge crossing per primitive pair at rest.',
  maxGap:'Worst nearest vertex-to-triangle gap per side casting against adjacent painted planking, capped at 0.30. Above 0.15 require contact with a seated casting or a gap up to 0.06 to a grounded quarter panel layer. Static meshes only.'},
  before:summary(rows,'before')}
if(!priorOnly)report.after=summary(rows,'after')
console.log(report.before,report.after)
if(!focused&&!priorOnly){
  mkdirSync(out,{recursive:true})
  writeFileSync(out+'/geometry.json',JSON.stringify({...report,rows},(_,v)=>typeof v==='number'?+v.toFixed(6):v,2)+'\n')
}
if(!priorOnly)for(const k of ['duplicates','degenerates','contacts','misses','sameFaces','opposedFaces','bowRigPairs'])assert.equal(report.after[k],0,k)
