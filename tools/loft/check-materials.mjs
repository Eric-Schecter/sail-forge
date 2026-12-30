// Run from the checkout with node tools/loft/check-materials.mjs.
// CPU canvas bytes, mesh frames and the nominal waterline. No GPU or lighting test.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,writeFileSync} from 'node:fs'
import {createCanvas,Path2D} from '@napi-rs/canvas'
import {cards,baselineSeed as seed} from '../../src/roles/archetypes/catalog.js'
import {construct,materials,destroy} from '../../src/roles/build.js'
import {normalize,defaultFinish} from '../../src/roles/schema.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'
import {immersion,plankingUV} from '../../src/design/ship-timber.js'
import {shipwright} from '../../src/design/hull.js'
import {workshop} from '../../src/mesh.js'

globalThis.document={createElement:()=>createCanvas(1,1),documentElement:{hasAttribute:key=>key==='data-form'}}
globalThis.Path2D=Path2D
const versions={loftVersion:2,endVersion:2,deckVersion:2,rigVersion:2,ornamentVersion:2}
const profile={age:92,craft:8,care:99}
const legacy=card=>normalize({...card.baseline,seed,...versions})
const current=card=>normalize({...legacy(card),materialVersion:2})

function schema(){
  const old=legacy(cards[0]),plan=current(cards[0])
  assert.ok(!('finish' in old)&&!('materialVersion' in old))
  for(const materialVersion of [undefined,1,'2',3]){
    assert.deepEqual(normalize({...old,materialVersion,finish:profile}),old)
  }
  assert.deepEqual(plan,{...old,materialVersion:2,finish:defaultFinish})
  const check=finish=>normalize({...plan,finish}).finish
  assert.deepEqual(check({age:-12,craft:215,care:32.6,extra:7}),{age:0,craft:100,care:33})
  assert.deepEqual(check({age:'23',craft:Infinity,care:NaN}),defaultFinish)
  assert.deepEqual(check({age:0}),{...defaultFinish,age:0})
  return {defaults:defaultFinish,strictVersion:true,finiteOnly:true,roundClamp:true,knownFieldsOnly:true}
}

function waterline(){
  const result={basis:'Grid intersection at y=0 vs immersion, before decorative salt/fouling offsets',
    cards:cards.length,sideColumns:0,endColumns:0,maxVerticalErrorM:0,maxUVErrorPx:0}
  assert.ok(cards.length>=60)
  for(const card of cards){
    const plan=current(card),sections=reshape(draftSections(plan),plan)
    const target=immersion(plan,sections)
    // Read the generated hull itself. No materials or unrelated fittings are needed.
    const shop=workshop({hull:{map:true,project:plankingUV}})
    shipwright(shop,plan,sections,undefined,{bare:true})
    const {p,uv}=shop.inspect(batches=>batches.get('Hull / hull'))
    const y=k=>Math.fround(Math.fround(p[3*k+1])*(plan.length/32))
    const coord=(k,axis)=>Math.fround(uv[2*k+axis])
    function column(index,station,u){
      let j=0
      while(j<31&&y(index(j+1))<0)j++
      const lo=index(j),hi=index(j+1),a=y(lo),b=y(hi)
      assert.ok(a<=0&&b>=0&&a<b,card.id+' missing waterline at station '+station)
      const t=-a/(b-a),v=target[station]
      const error=Math.abs(a+(b-a)*(32*v-j))
      const interpolate=axis=>coord(lo,axis)*(1-t)+coord(hi,axis)*t
      // The atlas has 2 px of inset, 128 px of dry trim and 192 px per end board.
      const px=Math.max(Math.abs(2048*interpolate(0)-u),Math.abs(640*interpolate(1)-(2+508*v)))
      assert.ok(error<1e-5&&px<.001,card.id+' station '+station+' error '+error+' m / '+px+' px')
      result.maxVerticalErrorM=Math.max(result.maxVerticalErrorM,error)
      result.maxUVErrorPx=Math.max(result.maxUVErrorPx,px)
    }
    for(let side=0;side<2;side++){
      for(let i=0;i<=64;i++){
        column(row=>(side*33+row)*65+i,i,194+1660*i/64)
        result.sideColumns++
      }
      const cap=2*65*33+side*(1+32*13)
      for(let i=0;i<=12;i++){
        column(row=>row?cap+1+(row-1)*13+i:cap,side*64,side*1856+2+188*i/12)
        result.endColumns++
      }
    }
  }
  return result
}

const hash=()=>createHash('sha256')
function geometry(group){
  const digest=hash()
  let uvVertices=0,tangents=0,maxLengthError=0,maxDot=0
  for(const {name,geometry,material} of group.children){
    const {position,normal,uv,tangent}=geometry.attributes
    digest.update(name).update(position.array).update(geometry.index.array)
    assert.ok(position.array.every(Number.isFinite)&&normal.array.every(Number.isFinite),name)
    if(!material.map)continue
    assert.ok(uv?.count===position.count&&uv.itemSize===2&&uv.array.every(Number.isFinite),name+' UV')
    uvVertices+=uv.count
    if(!material.normalMap)continue
    assert.ok(tangent?.count===normal.count&&tangent.itemSize===4&&tangent.array.every(Number.isFinite),name+' tangents')
    tangents+=tangent.count
    for(let i=0;i<tangent.count;i++){
      const x=tangent.getX(i),y=tangent.getY(i),z=tangent.getZ(i)
      maxLengthError=Math.max(maxLengthError,Math.abs(1-Math.sqrt(x*x+y*y+z*z)))
      maxDot=Math.max(maxDot,Math.abs(normal.getX(i)*x+normal.getY(i)*y+normal.getZ(i)*z))
      assert.equal(Math.abs(tangent.getW(i)),1)
    }
  }
  assert.ok(maxLengthError<.0001&&maxDot<.0005,'tangent length error '+maxLengthError+' / dot '+maxDot)
  return {positionsAndIndices:digest.digest('hex'),uvVertices,tangents,maxLengthError,maxDot}
}

// Hash full uncompressed pixels. Keep a sparse RGB sample for reporting effect size.
function snapshot(m,keys){
  const digest=hash(),samples={}
  for(const key of keys){
    const mat=m[key]
    assert.ok(mat.roughness>=0&&mat.roughness<=1&&mat.metalness>=0&&mat.metalness<=1,key)
    digest.update(JSON.stringify([key,mat.color,mat.roughness,mat.metalness]))
    for(const slot of ['map','normalMap','roughnessMap']){
      const tex=mat[slot]
      if(!tex)continue
      const {width:w,height:h}=tex.image
      const data=tex.image.getContext('2d').getImageData(0,0,w,h).data
      digest.update(JSON.stringify([slot,w,h,tex.colorSpace,tex.flipY])).update(data)
      if(slot==='map'){
        const sample=[]
        for(let i=0;i<data.length;i+=4*67)sample.push(data[i],data[i+1],data[i+2])
        samples[key]=sample
      }
    }
  }
  return {sha256:digest.digest('hex'),samples}
}

async function compare(card){
  const old=await construct(legacy(card)),before=old.construction.surface.finishes
  const cloth=['rose','edged','canvas'].find(k=>old.group.children.some(mesh=>mesh.material===before[k]))
  assert.ok(cloth,card.id+' missing sails')
  const keys=['hull','deck','paint','spar',cloth,'gold','cord']
  const original=snapshot(before,keys)
  const ship=await construct(current(card)),m=ship.construction.surface.finishes
  const {plan,sections}=ship
  const main=plan.rig.masts.reduce((a,b)=>a&&a.h>=b.h?a:b,null)
  const prior=geometry(old.group),mesh=geometry(ship.group)
  assert.equal(prior.positionsAndIndices,mesh.positionsAndIndices,card.id+' geometry')
  assert.ok(!prior.tangents&&mesh.tangents>0)
  assert.ok(ship.group.children.some(mesh=>mesh.material===m[cloth]))
  assert.deepEqual([m.hull.map.image.width,m.hull.map.image.height],[2048,640])
  assert.deepEqual([m[cloth].map.image.width,m[cloth].map.image.height],[768,768])
  for(const k of keys)assert.equal(m[k].map.colorSpace,'srgb',k)
  for(const k of ['hull','deck','gold']){
    assert.equal(m[k].roughnessMap,m[k].metalnessMap)
    assert.equal(m[k].roughnessMap.colorSpace,'')
    if(k!=='gold')assert.equal(m[k].normalMap.colorSpace,'')
  }
  assert.equal(m[cloth].map.flipY,before[cloth].map.flipY)
  const reference=snapshot(m,keys)
  assert.notEqual(original.sha256,reference.sha256)
  function render(config){
    const palette=materials(plan.paint,main?.sail,plan.deck.bulwark,config,sections)
    const image=snapshot(palette,keys)
    for(const mat of Object.values(palette))mat.dispose()
    return image
  }
  assert.equal(render(plan).sha256,reference.sha256,card.id+' repeat')
  const changes={}
  for(const [key,value] of Object.entries(profile)){
    const changed=render({...plan,finish:{...plan.finish,[key]:value}})
    const deltas={}
    for(const k of keys){
      const a=reference.samples[k],b=changed.samples[k]
      const delta=a.reduce((sum,x,i)=>sum+Math.abs(x-b[i]),0)/a.length
      if(k!=='cord'||key!=='craft')assert.ok(delta>0,card.id+' '+key+' did not affect '+k)
      deltas[k]=+delta.toFixed(3)
    }
    changes[key]=deltas
  }
  assert.equal(snapshot(before,keys).sha256,original.sha256,card.id+' legacy cache')
  assert.equal(render().sha256,original.sha256,card.id+' legacy palette without a plan')
  destroy(old.group);destroy(ship.group)
  return {id:card.id,triangles:ship.stats.triangles,mesh,geometryUnchanged:true,
    legacySHA256:original.sha256,legacyUnchanged:true,repeatSHA256:reference.sha256,repeatIdentical:true,
    meanAbsRGB:changes}
}

const report={seed,versions,sliderTargets:profile,schema:schema(),waterline:waterline(),
  method:'Node CPU canvas. SHA-256 over selected full RGBA maps and material properties. Mean absolute RGB change uses every 67th texel (0–255), one slider changed at a time.',
  examples:[]}
console.log(report.waterline)
for(const id of ['galleon','royal-galley','east-indiaman','longship','fuchuan']){
  const result=await compare(cards.find(c=>c.id===id))
  report.examples.push(result)
  console.log(id,result.triangles,'triangles,',result.mesh.tangents,'tangents')
}
const out=new URL('../../research/loft/materials/',import.meta.url)
mkdirSync(out,{recursive:true})
writeFileSync(new URL('checks.json',out),JSON.stringify(report,null,2)+'\n')
