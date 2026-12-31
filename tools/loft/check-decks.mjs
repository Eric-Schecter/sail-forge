// Compare the actual workshop triangles with the same V2 sections, not
// screenshots or nominal dimensions of the parts. Run from the worktree root.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,writeFileSync} from 'node:fs'
import {Box3,Line3,Triangle} from 'three'
import {workshop,vec} from '../../src/mesh.js'
import {cards,baselineSeed} from '../../src/roles/archetypes/catalog.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'
import {shipwright,X} from '../../src/design/hull.js'
import {rig} from '../../src/design/rig.js'
import {normalize} from '../../src/roles/schema.js'
import {surfaceProgram,surfaceBuilder} from '../../src/roles/surface-program.js'

const out='research/loft/decks'
const seeds=[baselineSeed,17,2026]
const primary=new Set(['galleon','fuchuan','longship','royal-galley','fluyt','sampan','tekkosen',
  'geobukseon','first-rate','polynesian-catamaran'])
const focused=process.argv.includes('--focus')
const structures=['Quarterdeck','Forecastle','Deck stairs','Sterncastle','Sun canopy','Working deck','Thwarts']
const {min,max}=Math

// Preserve the exact range of each call because one deck batch can
// contain both the main deck and the upper platforms.
function build(plan,sections){
  const shop=workshop({}),calls=[],last=new Map()
  for(const kind of ['grid','endCap','tube','rod','box','bead','rope']){
    const emit=shop[kind]
    shop[kind]=(...args)=>{
      const result=emit(...args)
      shop.inspect((batches,key,note='')=>{
        const [part,mat]=key.split(' / '),b=batches.get(key)
        const {hi=0,end=0}=last.get(key)??{}
        const op={part,mat,note,kind,args,b,lo:hi,hi:b.p.length,start:end,end:b.ix.length}
        last.set(key,op)
        calls.push(op)
      })
      return result
    }
  }
  const ship=shipwright(shop,plan,sections)
  return {calls,ship}
}

function digest(ops){
  assert(ops.length)
  const hash=createHash('sha256')
  for(const {b,lo,hi,start,end} of ops){
    hash.update(Float32Array.from(b.p.slice(lo,hi)))
    hash.update(Uint32Array.from(b.ix.slice(start,end),i=>i-lo/3))
  }
  return hash.digest('hex')
}

function visit(op,fn){
  const {b:{ix,p},start,end}=op
  const tri=new Triangle()
  for(let i=start;i<end;i+=3){
    tri.a.fromArray(p,ix[i]*3)
    tri.b.fromArray(p,ix[i+1]*3)
    tri.c.fromArray(p,ix[i+2]*3)
    if(fn(tri))return true
  }
  return false
}

// Intercept the first spar in each mast group. This picks up the rig's
// exact rake, taper, deck height and main-mast scale, including cut spars.
function lowerMasts(ship,plan){
  const legs=[]
  let pending=false
  rig({flyingJibs:true,part:p=>{pending=p==='Masts'},tube(){},grid(){},rope(){},bead(){},
    rod(m,a,b,r,n=8,end=r){
      if(!pending||m!=='spar')return
      pending=false
      const axis=b.clone().sub(a).normalize(),length=a.distanceTo(b)
      const station=plan.rig.masts[legs.length].x/100
      const foot=vec(X(station),ship.floor(station),0)
      const base=foot.clone().sub(a).dot(axis)
      legs.push({a,b,r,n,end,axis,length,base,foot})
    }
  },ship,plan)
  assert.equal(legs.length,plan.rig.masts.length)
  return legs
}

// Clip to the lower spar, then look along its axis. Dividing x and z by
// the linearly tapered radius maps straight edges to straight edges.
// Test the inscribed circle of the polygonal spar to reject tangent hits.
function throughSpar(tri,leg){
  const {a,axis,r,end,n,base,length}=leg
  let poly=[tri.a,tri.b,tri.c].map(p=>p.clone().sub(a))
  for(const [s,h] of [[1,base+.025],[-1,length]]){
    const src=poly
    poly=[]
    for(let i=0;i<src.length;i++){
      const p=src[i],q=src[(i+1)%src.length]
      const u=(p.dot(axis)-h)*s,v=(q.dot(axis)-h)*s
      if(u>=0)poly.push(p)
      if((u<0)!==(v<0))poly.push(p.clone().lerp(q,u/(u-v)))
    }
    if(poly.length<3)return false
  }
  poly=poly.map(p=>{
    const radius=(r+(end-r)*p.dot(axis)/length)*Math.cos(Math.PI/n)
    return [(p.x*axis.y-p.y*axis.x)/radius,p.z/radius]
  })
  let winding=0
  for(let i=0;i<poly.length;i++){
    const [x,z]=poly[i],[xx,zz]=poly[(i+1)%poly.length],dx=xx-x,dz=zz-z
    const f=max(0,min(1,-(x*dx+z*dz)/(dx*dx+dz*dz||1)))
    if((x+f*dx)**2+(z+f*dz)**2<1-1e-6)return true
    if((z>0)!==(zz>0)&&x-z*dx/dz>0)winding++
  }
  return winding%2===1
}

function inspect(plan,sections){
  const {calls,ship}=build(plan,sections)
  const legs=lowerMasts(ship,plan)
  const shellOps=calls.filter(op=>op.part==='Hull'&&op.mat==='hull'&&['grid','endCap'].includes(op.kind))
  assert.equal(shellOps.length,4,'single hull with end caps or four canoe sides required')
  assert.equal(shellOps.filter(o=>o.kind==='endCap').length,plan.deck.twin?0:2)
  const shell=digest(shellOps)
  const decking=calls.filter(op=>op.part==='Hull'&&op.mat==='deck'&&op.kind==='grid')
  const base=decking[0]
  if(plan.deck.twin)assert.deepEqual(decking.map(o=>o.note),['左舟铺板','右舟铺板','纵向桅座承板'])
  else assert.equal(base?.note,'主甲板铺板')
  const planking=digest(plan.deck.twin?decking:[base])
  const supports=[],treads=[],stringers=[],obstacles=[],surfaces=[base]
  const terrace=[],ladder=[],rungs=[],gatePosts=[]
  const metrics={faces:0,masts:legs.length,steps:0,groups:{},degenerates:{},conflicts:[],misses:[]}
  for(const op of calls){
    const {part,mat,kind,note,b,lo,hi,start,end,args}=op
    const box=new Box3()
    op.bounds=box
    const p=vec()
    for(let i=lo;i<hi;i+=3){
      p.fromArray(b.p,i)
      assert(Number.isFinite(p.x+p.y+p.z),part+' invalid vertex')
      box.expandByPoint(p)
    }
    assert.equal((end-start)%3,0)
    for(let i=start;i<end;i++)assert(Number.isInteger(b.ix[i])&&b.ix[i]*3>=lo&&b.ix[i]*3<hi,part+' invalid index')
    metrics.faces+=(end-start)/3
    const revised=structures.includes(part)
    if(revised){
      metrics.groups[part]=(metrics.groups[part]??0)+(end-start)/3
      visit(op,tri=>{
        if(tri.getArea()<1e-10){
          const key=part+' '+note+' '+mat
          metrics.degenerates[key]=(metrics.degenerates[key]??0)+1
        }
      })
    }
    if(kind==='grid'&&mat==='deck'&&['Hull','Quarterdeck','Forecastle'].includes(part)&&op!==base)surfaces.push(op)
    if(kind==='grid'&&part==='Carapace'&&mat==='cannon')surfaces.push(op)
    if(note==='艉楼顶层与围栏'){
      if(kind==='grid'&&mat==='deck')terrace.push(op)
      if(kind==='rod'&&mat==='walnut')gatePosts.push(new Line3(args[1],args[2]))
    }
    if(note==='艉楼顶梯'&&kind==='rod'){
      const [,a,b,radius]=args
      if(mat==='walnut'){
        ladder.push(new Line3(a,b))
        supports.push({note:'顶梯底脚',pt:a,radius})
        supports.push({note:'顶梯上端',pt:b,radius})
      }else if(mat==='oak')rungs.push([a,b])
    }
    if(kind==='rod'&&['舱楼支柱','桨座支柱'].includes(note))supports.push({note,pt:args[1],radius:args[3]})
    if(kind==='box'&&part==='Working deck'&&(
      (mat==='walnut'&&['货舱围板与分块舱盖','通风舱口与木格栅'].includes(note))||
      (mat==='oak'&&note==='艏楼起锚绞盘')
    )){
      const [,center,,h,,,angle=0]=args
      const pt=center.clone().add(vec(Math.sin(angle)*h/2,-Math.cos(angle)*h/2,0))
      supports.push({note:'座脚',pt,radius:.04})
    }
    if(part==='Working deck'&&note==='箍桶与桶盖'&&kind==='rod'&&mat==='spar'&&args[3]===.292)
      supports.push({note:'木桶',pt:args[1],radius:.04})
    if(part==='Working deck'&&note==='舵轮'&&kind==='box'&&mat==='walnut')
      supports.push({note:'舵轮',pt:args[1].clone().sub(vec(0,args[3]/2,0)),seat:box})
    if(part==='Deck stairs'&&kind==='rod'&&mat==='walnut'&&note==='舷梯扶手与斜梁'){
      stringers.push(op)
      supports.push({note:'梯脚',pt:args[1],radius:args[3]})
      supports.push({note:'梯顶',pt:args[2],radius:args[3]})
    }
    const step=kind==='box'&&(note==='登舷踏步'||note.includes('平台与舷梯')&&mat==='oak')
    if(step)treads.push(box)
    const oldGear=part==='Deck fittings'&&note==='甲板舱口与绞盘'
    const stairs=part==='Deck stairs'||note.includes('平台与舷梯')&&kind==='rod'
    const gangway=part==='Thwarts'&&note==='中央走道与纵向围板'&&kind==='grid'&&['oak','spar'].includes(mat)
    if(gangway)continue
    const bulkhead=kind==='box'&&(['Quarterdeck','Forecastle'].includes(part)||note.includes('平台与舷梯')&&mat==='walnut')
    if(['Sterncastle','Sun canopy','Thwarts'].includes(part)||step||stairs||oldGear||bulkhead||
       (part==='Working deck'&&note!=='桅座与箍环'))obstacles.push(op)
  }
  metrics.steps=treads.length
  metrics.cabinPosts=supports.filter(x=>x.note==='舱楼支柱').length
  metrics.thwartPosts=supports.filter(x=>x.note==='桨座支柱').length
  metrics.stairEnds=supports.filter(x=>x.note==='梯顶'||x.note==='梯脚').length
  metrics.ladderStringers=ladder.length
  metrics.ladderRungs=rungs.length
  if(terrace.length||ladder.length||rungs.length){
    assert(terrace.length===1&&ladder.length===2&&rungs.length>0,'open terrace needs a ladder')
    const on=(line,pt)=>line.closestPointToPoint(pt,true,vec()).distanceTo(pt)<1e-6
    for(const {end} of ladder)if(!gatePosts.some(line=>on(line,end)))
      metrics.misses.push({note:'顶梯与栏门',pt:end.toArray()})
    for(const rung of rungs)for(const [side,pt] of rung.entries())if(!on(ladder[side],pt))
      metrics.misses.push({note:'顶梯横档',pt:pt.toArray()})
  }
  metrics.coamingAndWindlassSeats=supports.filter(x=>x.note==='座脚').length
  metrics.caskAndWheelSeats=supports.filter(x=>x.note==='木桶'||x.note==='舵轮').length
  if(plan.deckVersion===2)for(const tread of treads){
    const hits=stringers.filter(op=>tread.intersectsBox(op.bounds)&&visit(op,t=>tread.intersectsTriangle(t)))
    if(hits.length<2)metrics.misses.push({note:'踏步支撑',pt:tread.getCenter(vec()).toArray(),hits:hits.length})
  }
  for(const tread of treads)tread.expandByScalar(-.01)
  const conflicts=new Set()
  for(const op of obstacles){
    const {part,note,bounds:{min:lo,max:hi}}=op
    const tag=part+' '+note
    for(const [index,leg] of legs.entries()){
      const {a,b,r,foot}=leg
      if(hi.z< -r||lo.z>r||hi.x<min(a.x,b.x)-r||lo.x>max(a.x,b.x)+r||hi.y<=foot.y+.02)continue
      if(visit(op,tri=>throughSpar(tri,leg)))conflicts.add('mast '+(index+1)+' vs '+tag)
    }
    if(['Sterncastle','Sun canopy','Working deck','Thwarts','Deck fittings'].includes(part))for(const box of treads){
      if(box.intersectsBox(op.bounds)&&visit(op,t=>box.intersectsTriangle(t)))conflicts.add('tread vs '+tag)
    }
  }
  metrics.conflicts=[...conflicts]
  const contact=({note,pt,radius,seat})=>{
    if(seat){
      if(!surfaces.some(op=>seat.intersectsBox(op.bounds)&&visit(op,t=>seat.intersectsTriangle(t))))
        metrics.misses.push({note,pt:pt.toArray()})
      return
    }
    let nearest=Infinity
    const q=vec()
    for(const op of note==='顶梯上端'?terrace:surfaces){
      if(note==='桨座支柱'&&op!==base)continue
      if((note==='舱楼支柱'||note==='顶梯底脚')&&surfaces.some(s=>s.part==='Quarterdeck')&&op.part!=='Quarterdeck')continue
      if(op.bounds.distanceToPoint(pt)>nearest)continue
      visit(op,t=>{nearest=min(nearest,t.closestPointToPoint(pt,q).distanceTo(pt))})
    }
    if(nearest>radius+1e-4)metrics.misses.push({note,pt:pt.toArray(),distance:nearest,radius})
  }
  supports.forEach(contact)
  for(const {foot,r} of legs)contact({note:'mast',pt:foot,radius:min(r,.05)})
  return {shell,planking,metrics}
}

function stages(plan,sections){
  const program=surfaceProgram(plan,sections,false)
  const materials=Object.fromEntries(program.materials.map(k=>[k,{}]))
  const writer=surfaceBuilder(program,materials)
  for(const cut of [...Object.values(program.phases),program.tasks.length])writer.advance(cut)
  const group=writer.finish(plan.length/32)
  assert.equal(program.total,writer.faces)
  for(const m of group.children){
    assert(m.geometry.attributes.position.array.every(Number.isFinite))
    m.geometry.dispose()
  }
  return writer.faces
}

const rows=[],staged=[]
for(const {id,baseline} of cards)for(const seed of seeds){
  if(focused&&(seed!==baselineSeed||!primary.has(id)))continue
  const plan=normalize({...baseline,seed,loftVersion:2,endVersion:2})
  const next=normalize({...plan,deckVersion:2})
  assert.equal(plan.deckVersion,undefined)
  assert.equal(plan.loftVersion,2)
  assert.equal(plan.endVersion,2)
  assert.deepEqual(next,{...plan,deckVersion:2})
  const sections=reshape(draftSections(plan),plan)
  assert.deepEqual(reshape(draftSections(next),next),sections)
  const before=inspect(plan,sections),after=inspect(next,sections)
  assert.equal(after.shell,before.shell,id+' hull changed')
  assert.equal(after.planking,before.planking,id+' main deck changed')
  if(seed===baselineSeed&&primary.has(id)){
    const m=after.metrics
    if(id==='galleon')assert(m.groups.Forecastle&&m.groups.Quarterdeck&&m.stairEnds&&m.steps&&m.cabinPosts)
    if(id==='longship')assert(m.thwartPosts)
    if(id==='fluyt')assert(m.coamingAndWindlassSeats)
    staged.push({id,before:stages(plan,sections),after:stages(next,sections)})
  }
  rows.push({id,seed,before:before.metrics,after:after.metrics})
}
assert.equal(staged.length,primary.size)
assert.equal(rows.length,focused?primary.size:cards.length*seeds.length)
function summary(version){
  const ms=rows.map(r=>r[version])
  const sum=fn=>ms.reduce((x,m)=>x+fn(m),0)
  return {ships:ms.length,masts:sum(m=>m.masts),steps:sum(m=>m.steps),
    cabinPosts:sum(m=>m.cabinPosts),thwartPosts:sum(m=>m.thwartPosts),stairEnds:sum(m=>m.stairEnds),
    terraceLadders:ms.filter(m=>m.ladderStringers).length,ladderStringers:sum(m=>m.ladderStringers),ladderRungs:sum(m=>m.ladderRungs),
    coamingAndWindlassSeats:sum(m=>m.coamingAndWindlassSeats),caskAndWheelSeats:sum(m=>m.caskAndWheelSeats),
    affectedShips:ms.filter(m=>m.conflicts.length).length,
    supportMisses:sum(m=>m.misses.length),conflicts:sum(m=>m.conflicts.length),
    degenerates:sum(m=>Object.values(m.degenerates).reduce((x,y)=>x+y,0)),
    groups:Object.fromEntries(structures.map(k=>[k,ms.filter(m=>m.groups[k]).length]))}
}
const report={method:{seeds,loftVersion:2,endVersion:2,deckVersion:'before unspecified and after 2',
  shell:'Exact Float32 vertex positions and indices in outer planking and end caps, plus the first main-deck grid.',
  supports:'Mast foot to nearest deck triangle within 0.05. V2 only: post feet and both ends of stair stringers to deck within rod radius, coaming, cask and windlass feet within 0.04, wheel stand boxes must intersect the deck. Treads must touch two stringers. Length units are L/32.',
  terrace:'Each open terrace needs two ladder stringers meeting its deck and gate posts, with feet on the supporting deck. Both ends of each rung must meet the stringers.',
  conflicts:'Lower mast inscribed tapered core against cabin, canopy, bulkhead boxes, stairs, thwarts and working-deck triangles above the mast foot, excluding mast collars and gangway planks. Tread interiors against superstructure, thwarts and deck fittings. No test on sail, rigging or dynamic clearance.',
  degenerates:'Structural groups only. Triangle area below 1e-10.'},
  unchangedHullAndMainDeckPairs:rows.length,before:summary('before'),after:summary('after'),staged,rows}
if(!focused){
  mkdirSync(out,{recursive:true})
  writeFileSync(out+'/geometry.json',JSON.stringify(report,(_,x)=>typeof x==='number'?+x.toFixed(6):x,2)+'\n')
}
console.log(report.before,report.after,staged)
const bad=rows.filter(r=>r.after.misses.length||r.after.conflicts.length||Object.keys(r.after.degenerates).length)
if(bad.length)console.dir(bad.slice(0,4).map(({id,seed,after:{misses,conflicts,degenerates}})=>({id,seed,misses:misses.slice(0,1),conflicts,degenerates})),{depth:null})
assert.equal(bad.length,0)
