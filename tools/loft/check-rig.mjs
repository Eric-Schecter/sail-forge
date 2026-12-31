// Run on the real workshop geometry after fairlead rerouting. All distances
// here are in modelling units (L/32), prior to the uniform export scale.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,writeFileSync} from 'node:fs'
import {Box3,Line3,Ray,Triangle} from 'three'
import {vec} from '../../src/mesh.js'
import {cards,baselineSeed} from '../../src/roles/archetypes/catalog.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'
import {normalize} from '../../src/roles/schema.js'
import {surfaceProgram,surfaceBuilder} from '../../src/roles/surface-program.js'
import {poseRig} from '../../src/roles/sail-pose.js'
import {breeze} from '../../src/roles/export-motion.js'

const out='research/loft/rig'
const focus=new Set(['royal-galley','galleon','longship','fuchuan','schooner','sampan','ship-of-the-line','tekkosen',
  'geobukseon','first-rate','polynesian-catamaran'])
const focused=process.argv.includes('--focus')
const priorOnly=process.argv.includes('--baseline')
const {min,max,abs}=Math
const gap=.08,margin=.15
const label=o=>o.part+' '+(o.station+1)+' #'+o.id

// Read the indexed triangles from this build, including the actual winding
// and subdivisions used by the renderer, rather than a second cloth model.
function visit(op,callback){
  const {ix,p}=op.batchData
  const tri=new Triangle()
  for(let i=op.first;i<op.last;i+=3){
    tri.a.fromArray(p,3*ix[i]);tri.b.fromArray(p,3*ix[i+1]);tri.c.fromArray(p,3*ix[i+2])
    if(callback(tri))return true
  }
  return false
}
function prepare(op,writer,stats){
  const {first,vertex,vertices}=writer.ranges.get(op.id)
  const b=writer.batches.get(op.batch)
  op.batchData=b
  op.first=first*3;op.last=op.first+op.count*3
  const p=vec(),box=new Box3()
  for(let j=vertex;j<vertex+vertices;j++){
    p.fromArray(b.p,3*j)
    assert(Number.isFinite(p.x+p.y+p.z),label(op)+' invalid vertex')
    box.expandByPoint(p)
  }
  op.box=box
  if(!stats)return
  stats.faces+=op.count
  for(let i=op.first;i<op.last;i++){
    const k=b.ix[i]
    assert(Number.isInteger(k)&&k>=vertex&&k<vertex+vertices,label(op)+' invalid index')
  }
  visit(op,t=>{
    if(t.getArea()<1e-10){
      const tag=op.batch+' '+op.kind
      stats.degenerates[tag]=(stats.degenerates[tag]??0)+1
    }
  })
  if(op.sheet){
    const {nx,ny}=op
    assert.equal(vertices,(nx+1)*(ny+1))
    const point=(i,j)=>vec().fromArray(b.p,3*(vertex+i+j*(nx+1)))
    op.point=point
    op.triangles=[]
    visit(op,t=>{op.triangles.push(t.clone())})
    op.border=[]
    for(const j of [0,ny])for(let i=0;i<nx;i++)op.border.push(new Line3(point(i,j),point(i+1,j)))
    for(const i of [0,nx])for(let j=0;j<ny;j++)op.border.push(new Line3(point(i,j),point(i,j+1)))
  }
}

const scratch=vec(),normal=vec(),hit=vec(),ray=new Ray()
const dist=(p,l)=>l.closestPointToPoint(p,true,scratch).distanceTo(p)
function envelope(p,{args:[,a,b,r,,end=r]}){
  const axis=new Line3(a,b)
  const u=axis.closestPointToPointParameter(p,true)
  return axis.at(u,scratch).distanceTo(p)-r-(end-r)*u
}
function ribSegments({args:[material,pts,r,n,end=r]}){
  const radius=i=>r+(end-r)*i/(pts.length-1)
  return pts.slice(1).map((b,i)=>({args:[material,pts[i],b,radius(i),n,radius(i+1)]}))
}
const inside=(sheet,p)=>!sheet.border.some(l=>dist(p,l)<gap)
function crosses(a,b,sheet,lineStart,lineEnd,other){
  ray.origin.copy(a)
  const len=ray.direction.subVectors(b,a).length()
  if(len<1e-8)return
  ray.direction.divideScalar(len)
  for(const t of sheet.triangles){
    if(!ray.intersectTriangle(t.a,t.b,t.c,false,hit))continue
    const s=a.distanceTo(hit)
    if(s<1e-7||s>len-1e-7||abs(ray.direction.dot(t.getNormal(normal)))<.02)continue
    if(lineStart&&(hit.distanceTo(lineStart)<margin||hit.distanceTo(lineEnd)<margin))continue
    if(!inside(sheet,hit)||other&&!inside(other,hit))continue
    return hit.toArray()
  }
}
// Trace the actual edges, including cell diagonals, both ways. Only proper
// transverse crossings in the interiors of both surfaces count.
function cuts(a,b){
  for(const tri of a.triangles){
    if(!b.box.intersectsTriangle(tri))continue
    const {a:p,b:q,c:r}=tri
    for(const [start,end] of [[p,q],[q,r],[r,p]]){
      const pt=crosses(start,end,b,null,null,a)
      if(pt)return pt
    }
  }
}
function ropeCheck(op,sheet){
  const [a,b,,sag=.12]=op.args
  const n=sag?6:1
  let prev=a
  for(let i=1;i<=n;i++){
    const t=i/n,p=a.clone().lerp(b,t)
    p.y-=sag*4*t*(1-t)
    const pt=crosses(prev,p,sheet,a,b)
    if(pt)return pt
    prev=p
  }
}
function inspect(plan,sections,staged){
  const program=surfaceProgram(plan,sections,false)
  const writer=surfaceBuilder(program,Object.fromEntries(program.materials.map(k=>[k,{}])))
  if(staged)for(const cut of Object.values(program.phases))writer.advance(cut)
  writer.advance(program.tasks.length)
  assert.equal(program.total,writer.faces)
  const stats={faces:0,masts:0,sails:0,squareHeads:0,trusses:0,rungs:0,ropes:0,lateenHeads:0,headGap:0,
    ribs:0,deadeyes:0,degenerates:{},duplicates:[],misses:[],crossings:[]}
  const rigStart=program.tasks[program.phases.rig]?.op.id??program.ops.length
  const rig=program.ops.slice(rigStart)
  const decks=program.ops.filter(o=>o.kind==='grid'&&(
    o.name==='deck'&&['Hull','Quarterdeck','Forecastle'].includes(o.part)||
    o.part==='Carapace'&&o.name==='cannon'))
  for(const op of decks)prepare(op,writer)
  const hash=createHash('sha256')
  for(const [key,b] of writer.batches){
    if(key.startsWith('Hull / ')||key.startsWith('Quarterdeck / ')||key.startsWith('Forecastle / ')){
      hash.update(key).update(Float32Array.from(b.p)).update(Uint32Array.from(b.ix))
    }
  }
  for(const op of rig)prepare(op,writer,stats)
  if(staged){
    const group=writer.finish(plan.length/32)
    const binding=poseRig(group)
    if(binding.panels.length){
      const wind=breeze(binding.panels)
      for(const [t,phase] of [[0,0],[0,Math.PI/2],[.5],[1]]){
        binding.pose(t,phase==null?null:wind(phase))
        for(const {copy} of binding.edits){
          assert(copy.attributes.position.array.every(Number.isFinite))
          assert(copy.attributes.normal.array.every(Number.isFinite))
        }
      }
    }
    binding.dispose()
    for(const mesh of group.children){
      assert(mesh.geometry.attributes.position.array.every(Number.isFinite))
      mesh.geometry.dispose()
    }
  }
  const sails=rig.filter(o=>o.sheet)
  stats.sails=sails.length
  assert.equal(sails.length,program.info.sails)
  const ropes=rig.filter(o=>o.kind==='rope'&&!o.seam)
  stats.ropes=ropes.length
  const lines=new Map()
  for(const op of ropes){
    const [a,b,,sag=.12]=op.args
    const key=[a.toArray().join(','),b.toArray().join(',')].sort().join('|')+'|'+sag
    if(lines.has(key))stats.duplicates.push([label(lines.get(key)),label(op)])
    lines.set(key,op)
  }
  const spars=rig.filter(o=>o.kind==='rod'&&['spar','oak'].includes(o.name)&&o.args[1].distanceTo(o.args[2])>.65)
  function miss(op,kind,p,distance){
    stats.misses.push({op:label(op),kind,point:p.toArray(),distance})
  }
  for(const [station,mast] of plan.rig.masts.entries()){
    const local=rig.filter(o=>o.station===station)
    const spar=local.find(o=>o.part==='Masts'&&o.kind==='rod'&&o.name==='spar')
    assert(spar,'Missing mast '+station)
    stats.masts++
    const [,a,b,r]=spar.args
    let nearest=Infinity
    for(const deck of decks)visit(deck,t=>{
      nearest=min(nearest,t.closestPointToPoint(a,scratch).distanceTo(a))
    })
    // The foot extends slightly *into* the deck. Use actual segment
    // intersections and bound the embed depth by the mast's length.
    const axis=b.clone().sub(a).normalize()
    const foot=new Ray(a,axis)
    const hits=[]
    for(const deck of decks)visit(deck,t=>{
      if(foot.intersectTriangle(t.a,t.b,t.c,false,hit))hits.push(a.distanceTo(hit))
    })
    const depth=min(...hits)
    if(nearest>.05&&depth>mast.h*.32*.025+.05)miss(spar,'mast base',a,nearest)
    if(abs(a.z)>r||abs(a.x-(mast.x*.32-16))>r)miss(spar,'off station',a,r)
    const shrouds=local.filter(o=>o.part==='Standing rigging'&&o.kind==='rope'&&o.name==='tar'&&o.args[3]===0)
      .map(({args:[a,b]})=>new Line3(a,b))
    if(plan.rigVersion===2){
      const eyes=local.filter(o=>o.part==='Standing rigging'&&o.kind==='rod'&&o.name==='walnut')
      for(const line of shrouds){
        if(line.start.y>a.y+mast.h*.32*.28)continue
        const d=min(...eyes.map(o=>envelope(line.start,o)))
        if(d>.005)miss(spar,'shroud foot',line.start,d)
        stats.deadeyes++
      }
    }
    for(const rung of local.filter(o=>o.part==='Standing rigging'&&o.kind==='rope'&&o.name==='cord'&&o.args[2]===.018&&o.args[3]===0)){
      stats.rungs++
      for(const p of rung.args.slice(0,2)){
        const d=min(...shrouds.map(l=>dist(p,l)))
        if(d>.035)miss(rung,'ratline end',p,d)
      }
    }
    const yards=local.filter(o=>o.part==='Yards'&&o.kind==='rod'&&o.name==='spar')
    const collars=local.filter(o=>o.part==='Yards'&&o.kind==='rod'&&o.name==='walnut')
    const shaft=new Line3(a,a.clone().addScaledVector(axis,1.2*mast.h*.32))
    for(const cloth of local.filter(o=>o.sheet&&o.part==='Square sails')){
      stats.squareHeads++
      for(const i of [0,cloth.nx/2,cloth.nx]){
        const p=cloth.point(i,0)
        const distance=min(...yards.map(o=>envelope(p,o)))
        if(distance>.11)miss(cloth,'square head',p,distance)
      }
      if(plan.rigVersion===2){
        const mid=cloth.point(cloth.nx/2,0)
        const pair=yards.filter(({args:[,p,,radius]})=>p.distanceTo(mid)<=radius+.11)
        // Both yardarms and the outboard end of the truss share one sling
        // point. The inboard end must lie on the actual raked mast axis.
        const link=collars.some(({args:[,inner,outer]})=>dist(inner,shaft)<1e-4&&pair.length===2&&
          pair.every(o=>outer.distanceTo(o.args[1])<1e-4))
        if(link)stats.trusses++
        else miss(cloth,'yard truss',mid)
      }
    }
    for(const sail of local.filter(o=>o.sheet&&o.part==='Lateen')){
      const antenna=local.filter(o=>o.part==='Lateen'&&['rod','tube'].includes(o.kind)&&['spar','walnut'].includes(o.name))
        .flatMap(o=>o.kind==='tube'?ribSegments(o):[o])
      stats.lateenHeads++
      for(let i=0;i<=sail.nx;i++){
        const p=sail.point(i,0)
        const d=min(...antenna.map(o=>envelope(p,o)))
        stats.headGap=max(stats.headGap,d)
      }
    }
    if(plan.rigVersion===2)for(const sail of local.filter(o=>o.sheet&&['Battened sails','Gaff sails'].includes(o.part))){
      const ribs=local.filter(o=>o.part===sail.part&&o.kind==='tube'&&['spar','walnut'].includes(o.name))
      assert.equal(ribs.length,sail.part==='Battened sails'?8:2)
      for(const [j,rib] of ribs.entries()){
        const row=j*sail.ny/(ribs.length-1)
        const pts=rib.args[1]
        assert.equal(pts.length,sail.nx+1)
        for(const [i,p] of pts.entries()){
          const d=p.distanceTo(sail.point(i,row))
          if(d>1e-5){miss(rib,'luff/batten',p,d);break}
        }
        stats.ribs++
      }
    }
  }
  for(const [i,sail] of sails.entries()){
    for(const o of spars){
      if(!o.box.intersectsBox(sail.box))continue
      const [,a,b]=o.args
      const p=crosses(a,b,sail,a,b)
      if(p)stats.crossings.push({kind:'spar',from:label(o),to:label(sail),point:p})
    }
    for(const o of ropes){
      if(!o.box.intersectsBox(sail.box))continue
      const p=ropeCheck(o,sail)
      if(p)stats.crossings.push({kind:'line',from:label(o),to:label(sail),point:p})
    }
    for(const other of sails.slice(i+1)){
      if(!other.box.intersectsBox(sail.box))continue
      const p=cuts(sail,other)||cuts(other,sail)
      if(p)stats.crossings.push({kind:'cloth',from:label(other),to:label(sail),point:p})
    }
  }
  return {hash:hash.digest('hex'),stats}
}
function summary(rows,version){
  const all=rows.map(r=>r[version])
  const sum=fn=>all.reduce((n,s)=>n+fn(s),0)
  return {ships:rows.length,masts:sum(s=>s.masts),sails:sum(s=>s.sails),faces:sum(s=>s.faces),squareHeads:sum(s=>s.squareHeads),
    trusses:sum(s=>s.trusses),rungs:sum(s=>s.rungs),ropes:sum(s=>s.ropes),misses:sum(s=>s.misses.length),degenerates:sum(s=>Object.values(s.degenerates).reduce((a,b)=>a+b,0)),
    deadeyes:sum(s=>s.deadeyes),ribs:sum(s=>s.ribs),lateenHeads:sum(s=>s.lateenHeads),headGap:max(...all.map(s=>s.headGap)),
    affected:all.filter(s=>s.crossings.length).length,lines:sum(s=>s.crossings.filter(c=>c.kind==='line').length),
    cloth:sum(s=>s.crossings.filter(c=>c.kind==='cloth').length),
    spars:sum(s=>s.crossings.filter(c=>c.kind==='spar').length),duplicates:sum(s=>s.duplicates.length)}
}
const rows=[],seeds=focused||priorOnly?[baselineSeed]:[baselineSeed,17,2026]
for(const seed of seeds)for(const {id,baseline} of cards){
  if(focused&&!focus.has(id))continue
  const plan=normalize({...baseline,seed,loftVersion:2,endVersion:2,deckVersion:2})
  const sections=reshape(draftSections(plan),plan)
  const staged=seed===baselineSeed&&focus.has(id)
  const before=inspect(plan,sections,staged)
  const row={id,seed,staged,before:before.stats}
  if(!priorOnly){
    const next=normalize({...plan,rigVersion:2})
    assert.deepEqual(next,{...plan,rigVersion:2})
    assert.deepEqual(reshape(draftSections(next),next),sections)
    const after=inspect(next,sections,staged)
    assert.equal(before.hash,after.hash,id+' hull/deck mismatch')
    assert.equal(before.stats.masts,after.stats.masts,id+' mast count changed')
    assert.equal(before.stats.sails,after.stats.sails,id+' sail count changed')
    row.after=after.stats
  }
  rows.push(row)
  const data=row.after??row.before
  if(data.crossings.length||data.misses.length||Object.keys(data.degenerates).length||data.duplicates.length){
    console.log(id,seed,data.misses.length,data.degenerates,data.crossings.length,data.duplicates.length)
    if(focused||process.argv.includes('--details'))console.dir({crossings:data.crossings,misses:data.misses.slice(0,2),duplicates:data.duplicates.slice(0,2)},{depth:4})
  }
}
const report={method:{seeds,loftVersion:2,endVersion:2,deckVersion:2,rigVersion:'original absent; revised 2',
  units:'L/32 before uniform export scale',crossings:'Count each transverse rope or spar axis vs sail and each sail vs sail pair once. Spar rods use spar or oak and length above 0.65. Exclude seams, sail border zone 0.08, line ends 0.15 and near-tangent incidence below 0.02. No dynamic sweep or line thickness.',
  duplicates:'Exact rope endpoint and sag matches, either direction. Excludes seams.',
  sampledPoses:'On staged builds with cloth, verify finite positions and normals at two wind phases, half and full furl. No collision test on these four samples.',
  attachments:'Mast feet seated on planked triangles. Ratline ends within 0.035 of a taut shroud, square sail head corners and centre within 0.11 of the spar envelope. V2 square yard trusses join both half-yards to the mast axis within 0.0001.',
  spars:'headGap measures the largest distance beyond the tapered spars along the lateen head. V2 gaff and batten sections coincide with matching cloth rows to 0.00001. Lower shroud feet land on wood of the deadeye assembly within 0.005.',
  stages:[...focus]},before:summary(rows,'before')}
if(!priorOnly)report.after=summary(rows,'after')
console.log(report.before,report.after)
if(!focused&&!priorOnly){
  mkdirSync(out,{recursive:true})
  writeFileSync(out+'/geometry.json',JSON.stringify({...report,rows},(_,x)=>typeof x==='number'?+x.toFixed(6):x,2)+'\n')
}
if(!priorOnly){
  assert.equal(report.after.misses,0)
  assert(report.after.headGap<1e-5,'Detached lateen head')
  assert.equal(report.after.degenerates,0)
  for(const k of ['lines','cloth','spars','duplicates'])assert.equal(report.after[k],0,k+' regression')
}
