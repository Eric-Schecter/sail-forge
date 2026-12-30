// Run against the locally built atlas. Each row uses one MLP prediction,
// then two decoders, end treatments (--ends), sets of deckwork (--decks)
// sets of spars, sails and lines (--rig), reliefs and carvings (--ornaments)
// or the same fitted hull with two surface treatments (--materials).
// Every image comes from a validated GLB opened in Nova.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {validateBytes} from 'gltf-validator'
import {riggingParts} from '../../src/atlas/deck-view.js'
import {chromium} from 'playwright-core'
import {build} from 'vite'
import {cards,baselineSeed as seed} from '../../src/roles/archetypes/catalog.js'

const smoke=process.argv.includes('--smoke')
const ends=process.argv.includes('--ends')
const deckMode=process.argv.includes('--decks')
const rigMode=process.argv.includes('--rig')
const ornamentMode=process.argv.includes('--ornaments')
const materialMode=process.argv.includes('--materials')
const finishes=[
  {age:5,craft:96,care:98},
  {age:52,craft:72,care:46},
  {age:94,craft:40,care:12}
]
const multiView=rigMode||ornamentMode||materialMode
const outfitting=deckMode||multiView
assert([ends,deckMode,rigMode,ornamentMode,materialMode].filter(Boolean).length<=1,'Select one comparison at a time')
const out='research/loft/'+(materialMode?'materials':ornamentMode?'ornaments':rigMode?'rig':deckMode?'decks':ends?'ends':'v2')+(smoke?'/smoke':'')
const base='http://127.0.0.1:'+(process.env.PORT||5198)+'/'
const fifth=ornamentMode||materialMode?'east-indiaman':rigMode?'schooner':'fluyt'
const samples=outfitting?(smoke?['galleon']:['galleon','royal-galley','longship','fuchuan',fifth]):
  ends?(smoke?['longship']:['longship','fluyt','fuchuan','royal-galley','shachuan']):
  smoke?['fluyt']:['royal-galley','fluyt','longship','fuchuan','clipper']
const w=576,h=356,gap=4,head=82,band=59
const navy='#0d2936',pine='#194843',ivory='#faf8eb',ice='#c9dcd9',gold='#ffd48a',mint='#a5eed6'
const versions=ends||outfitting?['原版','新版']:['V1','V2']
const labels=kind=>versions.map(v=>kind+'   /   '+v)
const cols=[...labels('裸船体'),...labels('整船')]
const angles={front:[90,5],side:[0,5],back:[-90,5],quarter:[45,16]}
const titles=['正面','侧面','背面','45°']
mkdirSync(out,{recursive:true})

function plate(title,columns,rows,subtitle,height=h,scale=1){
  const row=height+band
  const width=columns.length*(w+gap)-gap
  const c=createCanvas(width*scale,(head+row*rows)*scale),ctx=c.getContext('2d')
  ctx.scale(scale,scale)
  function fill(color,x,y,b,d){
    ctx.fillStyle=color
    ctx.fillRect(x,y,b,d)
  }
  function label(s,x,y,size,color=ivory,bold=false,end=false,font='"Microsoft YaHei"'){
    ctx.font=(bold?'bold ':'')+size+'px '+font+', sans-serif'
    ctx.fillStyle=color
    ctx.textBaseline='middle'
    ctx.textAlign=end?'right':'left'
    const span=ctx.measureText(s).width
    assert(end?span<x:x+span<width,'Caption too long '+s)
    ctx.fillText(s,x,y)
  }
  fill(navy,0,0,width,c.height/scale)
  label('SailForge',24,head/2,36,gold,true,false,'Georgia')
  label(title,222,head/2,30,ivory,true)
  label(subtitle,width-22,head/2,23,ice,false,true)
  function cell(i,j,caption,im){
    const x=j*(w+gap),y=head+i*row
    fill(j%2?pine:'#213f50',x,y,w,band)
    label(columns[j],x+19,y+band/2,24,j%2?mint:ivory,true)
    label(caption,x+w-18,y+band/2,21,ice,false,true)
    const cut=(h-height)/2*im.height/h
    ctx.drawImage(im,0,cut,im.width,im.height-2*cut,x,y+band,w,height)
    let dark=0
    const data=ctx.getImageData(x*scale,(y+band)*scale,w*scale,height*scale).data
    for(let p=0;p<data.length;p+=4)if(data[p]+data[p+1]+data[p+2]<375)dark++
    assert(dark>500,'Empty frame '+caption)
    return data
  }
  function save(name){writeFileSync(out+'/'+name+'.jpg',c.toBuffer('image/jpeg',95))}
  return {cell,save}
}
const fixed='CVAE 2   ·   种子 '+seed+'   ·   同机位 GLB 回读'
const deckNote='同机位 GLB 回读   ·   特写隐藏帆装'
const main=outfitting?plate(materialMode?'整船材质':ornamentMode?'整船雕饰':rigMode?'整船帆装':'整船对照',labels('整船'),samples.length,fixed,h,ornamentMode||materialMode?2:1):
  plate(ends?'船首与船尾':'船体模型对照',cols,samples.length,'MLP 3   ·   '+(ends?'CVAE 2   ·   ':'')+'种子 '+seed+'   ·   每对锁定同一相机   ·   Nova 载入 GLB')
const featured=ends?samples.filter(id=>['longship','fluyt','shachuan'].includes(id)):samples.slice(0,3)
const highlights=(materialMode?[
  ['galleon','wood','外板与水线'],
  ['longship','cloth','帆布与拼缝'],
  ['royal-galley','metal','鎏金雕像'],
  ['east-indiaman','rigging','绳股与桅座'],
  ['fuchuan','deck','甲板木纹']
]:ornamentMode?[
  ['galleon','stern','艉廊雕刻'],
  ['royal-galley','figurehead','胜利女神'],
  ['longship','figurehead','龙首'],
  ['fuchuan','figurehead','龙首'],
  ['east-indiaman','relief','舷侧浮雕']
]:[
  ['galleon','tops','桅盘与横桁'],
  ['longship','shrouds','舷侧支索与桨位'],
  ['royal-galley','sails','拉丁帆'],
  ['fuchuan','sails','硬帆与帆骨']
]).filter(([id])=>samples.includes(id))
const gallery=materialMode?plate('材质与风化',versions,highlights.length,'同机位 GLB 回读   ·   首雕及甲板特写隐藏帆装'):
  multiView?plate(ornamentMode?'船首、船尾与舷侧雕饰':'桅杆、船帆与索具',versions,highlights.length,ornamentMode?deckNote:fixed):
  deckMode?plate('甲板与楼体',versions,featured.length,deckNote):
  plate(ends?'船首与船尾':'裸船体对照',cols.slice(0,2),featured.length,ends?fixed:'固定造型、种子和相机   ·   GLB 回读')
const focus=multiView?'galleon':ends?'longship':'fluyt'
const detail=!deckMode&&plate(cards.find(c=>c.id===focus).name,labels(multiView?'整船':'裸船体'),4,ends||multiView?fixed:'四视角   ·   种子 '+seed+'   ·   GLB 回读')
const decks=!outfitting&&plate('俯视对照',labels('甲板'),samples.length,ends?'艉端外板宽   ·   '+fixed:'船中甲板宽   ·   种子 '+seed+'   ·   GLB 回读',224)
const sides=ends&&plate('侧视对照',labels('船侧'),samples.length,fixed,248)
const prows=ends&&plate('船首对照',labels('艏斜视'),samples.length,fixed)
const cutaways=outfitting&&Object.fromEntries(Object.entries(multiView?{
  front:'船首正视',side:'船侧轮廓',back:'船尾正视',quarter:'45° 斜视',
  ...(materialMode?{wood:'船壳木纹与水线',cloth:'帆布与拼缝',metal:'金属与首雕',rigging:'索具与桅座',deck:'甲板木纹'}:
    ornamentMode?{figurehead:'船首雕像',stern:'船尾雕刻',relief:'舷侧浮雕'}:
    {tops:'桅杆与帆桁',shrouds:'支索与绳梯',sails:'帆面剪裁'})
}:{
  decks:'甲板俯视',stern:'船尾与艉楼',aft:'后甲板与舷梯',bow:'前甲板与艏楼',waist:'中部甲板'
}).map(([id,text])=>{
  // Keep native device pixels for inspecting tiny cuts, rivets and fillets
  // in the detail sheets. The summary remains at preview resolution.
  const closeup=(ornamentMode||materialMode)&&!Object.hasOwn(angles,id)
  const omitRig=deckMode||ornamentMode&&closeup||materialMode&&['metal','deck'].includes(id)
  return [id,plate(text,versions,samples.length,omitRig?deckNote:fixed,h,closeup?2:1)]
}))

// End shaping changes the X position of the raked posts, too. Inspect the
// actual 65 x 33 outer skin grid, which is baked in metres before GLB export.
function skinProfile(bytes,plankingOnly=false){
  const n=bytes.readUInt32LE(12)
  const doc=JSON.parse(bytes.subarray(20,20+n))
  const hull=doc.nodes.find(m=>m.name==='Hull / hull')
  const position=doc.meshes[hull.mesh].primitives[0].attributes.POSITION
  const acc=doc.accessors[position],view=doc.bufferViews[acc.bufferView]
  assert(acc.componentType===5126&&acc.type==='VEC3'&&acc.count>=65*33*2)
  assert.equal(view.byteStride??12,12)
  const offset=28+n+(view.byteOffset??0)+(acc.byteOffset??0)
  const data=bytes.subarray(offset,offset+acc.count*12)
  if(plankingOnly)return {
    vertexCount:65*33*2,
    positionSHA256:createHash('sha256').update(data.subarray(0,65*33*2*12)).digest('hex')
  }
  const vertex=k=>[0,4,8].map(d=>data.readFloatLE(12*k+d))
  const xyz=(i,j)=>vertex(i+j*65)
  const edge=i=>Array.from({length:33},(_,j)=>xyz(i,j))
  const run=j=>Array.from({length:65},(_,i)=>xyz(i,j))
  const deck=run(32),keel=run(0),aft=edge(0),fore=edge(64)
  // Each cap starts at the keel, followed by 32 rows of either two
  // vertices (legacy) or 13 (curved). Capture the centre of the camber.
  const start=2*65*33,perCap=(acc.count-start)/2,row=(perCap-1)/32
  assert(row===2||row===13,'Recheck the end cap layout')
  const post=k=>[vertex(start+k*perCap),...Array.from({length:32},(_,j)=>
    vertex(start+k*perCap+1+j*row+Math.floor(row/2)))]
  const mirror=(points,axis)=>points.concat(points.map(p=>p.map((v,i)=>i===axis?-v:v)).reverse())
  const breadth=face=>2*Math.max(...face.map(p=>Math.abs(p[2])))
  return {
    positionSHA256:createHash('sha256').update(data).digest('hex'),
    sternWidth:breadth(aft),bowWidth:breadth(fore),
    aftSetback:keel[0][0]-deck[0][0],foreSetback:deck[64][0]-keel[64][0],
    curves:[
      mirror(deck.map(([x,,z])=>[x,z]),1),
      deck.concat(post(1).reverse(),keel.reverse(),post(0)).map(([x,y])=>[x,y]),
      mirror(aft.map(([,y,z])=>[z,y]),0)
    ]
  }
}

// For decoder comparisons, plot the 65 final stations before projecting
// the stems. For end comparisons use actual, projected GLB profiles.
function lines(rows){
  const width=1500,ht=196,top=133
  const sheet=createCanvas(width,top+rows.length*ht+56),ctx=sheet.getContext('2d')
  const ink='#193746',a='#b34f21',b='#007e80'
  function label(s,x,y,px,color=ink,align='left'){
    ctx.textAlign=align
    ctx.font='600 '+px+'px "Microsoft YaHei", sans-serif'
    ctx.fillStyle=color
    ctx.textBaseline='middle'
    ctx.fillText(s,x,y)
  }
  ctx.fillStyle=navy
  ctx.fillRect(0,0,width,82)
  label('SailForge    /    船体线型',30,41,31,ivory)
  label((ends?'GLB 外板顶点':'65 截面')+'   ·   每对同一比例尺',440,41,22,ice)
  for(const [x,color,tag] of [[1080,'#ffb384',versions[0]],[1304,'#76e2da',versions[1]]]){
    ctx.strokeStyle=color
    ctx.lineWidth=4
    ctx.beginPath();ctx.setLineDash(tag===versions[0]?[9,6]:[])
    ctx.moveTo(x,41);ctx.lineTo(x+69,41);ctx.stroke()
    label(tag,x+88,41,26,color)
  }
  ctx.fillStyle='#dce8e7'
  ctx.fillRect(0,82,width,top-82)
  const labels=ends?['甲板俯视','船侧轮廓','最艉截面']:['每站最大宽度','舷缘与龙骨高度','船中横截面']
  const areas=[[246,482],[764,482],[1276,206]]
  areas.forEach(([x,w],i)=>label(labels[i],x+w/2,108,22,ink,'center'))
  for(const [i,{name,plan,bare}] of rows.entries()){
    const y=top+ht*i,cy=y+ht/2
    ctx.fillStyle=i%2?'#eaf2f0':'#fcf9ef'
    ctx.fillRect(0,y,width,ht)
    label(name,22,cy-14,24)
    label(plan.length+' × '+plan.beam+' m',22,cy+21,20,'#506c73')
    const channels=['v2','v1'].map(key=>{
      if(ends)return bare[key].skin.curves
      const s=bare[key].sections,ratio=plan.length/plan.beam
      const span=s.map((p,k)=>[ratio*(k/64-.5),p.belly/2])
      const upper=s.map((p,k)=>[span[k][0],p.rise])
      const lower=s.map((p,k)=>[span[k][0],-p.keel])
      const mid=s[32],cross=Array.from({length:33},(_,k)=>{
        const t=k/32
        const z=t>.57?mid.belly+(mid.width-mid.belly)*((t-.57)/.43)**1.5:
          mid.belly*Math.sin(t/.57*Math.PI/2)**(1.35-mid.fullness)
        return [z/2,(mid.keel+mid.rise)*t-mid.keel]
      })
      return [span.concat(span.map(([x,y])=>[x,-y]).reverse()),upper.concat(lower.reverse()),
        cross.concat(cross.map(([x,y])=>[-x,y]).reverse())]
    })
    for(const [j,[x,w]] of areas.entries()){
      const points=channels.flatMap(c=>c[j])
      const maxX=Math.max(...points.map(p=>Math.abs(p[0])))
      const maxY=Math.max(...points.map(p=>Math.abs(p[1])))
      const scale=Math.min((w-12)/(2*maxX),(ht-28)/(2*maxY))
      ctx.lineWidth=1;ctx.setLineDash([]);ctx.strokeStyle='#afc6c5'
      ctx.beginPath()
      ctx.moveTo(x,cy);ctx.lineTo(x+w,cy)
      ctx.moveTo(x+w/2,y+12);ctx.lineTo(x+w/2,y+ht-12)
      ctx.stroke()
      for(const [v,c] of channels.entries()){
        ctx.beginPath();ctx.strokeStyle=v?a:b;ctx.lineWidth=v?2.6:3.6
        ctx.setLineDash(v?[8,5]:[])
        for(const [dx,dy] of c[j])ctx.lineTo(x+w/2+dx*scale,cy-dy*scale)
        ctx.closePath();ctx.stroke()
      }
    }
  }
  ctx.fillStyle=navy;ctx.fillRect(0,sheet.height-56,width,56)
  label(ends?'从左到右为船尾到船首。轮廓取自实际外板网格，含艏艉倾斜，不含装具。':
    '按船体截面站位绘制，纵向图从左至右为船尾到船首。未计艏艉柱倾斜和外围装具。',22,sheet.height-28,20,ice)
  writeFileSync(out+'/lines.png',sheet.toBuffer('image/png'))
}

// Check the actual indexed meshes independently of the plan's version fields.
// Separate the figurehead, gallery and frieze from deck fittings and spars.
function rigProfile(bytes){
  const n=bytes.readUInt32LE(12)
  const doc=JSON.parse(bytes.subarray(20,20+n))
  const wind=doc.animations?.find(clip=>clip.name==='SailWind')
  assert(wind?.channels.length&&wind.channels.every(c=>c.target.path==='weights'),
    'The wind clip should animate morph weights only')
  const deckwork=new Set(['Quarterdeck','Forecastle','Sterncastle','Deck stairs','Thwarts','Working deck'])
  const carvings={'Carved serpent':'figurehead',Figurehead:'figurehead','Stern gallery':'stern','Hull relief':'relief'}
  const keys=ornamentMode?['deck','rig','figurehead','stern','relief']:['deck','rig']
  const byKey=fn=>Object.fromEntries(keys.map(k=>[k,fn()]))
  const groups=byKey(()=>new Set())
  const hashes=byKey(()=>createHash('sha256'))
  const triangles=byKey(()=>0)
  for(const node of doc.nodes){
    if(node.mesh==null)continue
    const part=node.name.split(' / ')[0]
    const group=deckwork.has(part)||node.name==='Hull / deck'?'deck':riggingParts.has(part)?'rig':
      ornamentMode?carvings[part]:null
    if(!group)continue
    groups[group].add(part)
    const hash=hashes[group]
    hash.update(node.name)
    for(const p of doc.meshes[node.mesh].primitives){
      triangles[group]+=doc.accessors[p.indices].count/3
      for(const key of [p.attributes.POSITION,p.indices]){
        const a=doc.accessors[key],v=doc.bufferViews[a.bufferView]
        const stride=a.type==='VEC3'?12:({5121:1,5123:2,5125:4})[a.componentType]
        assert(stride&&(a.byteOffset??0)+stride*a.count<=v.byteLength)
        assert.equal(v.byteStride??stride,stride)
        const start=28+n+(v.byteOffset??0)+(a.byteOffset??0)
        hash.update(bytes.subarray(start,start+a.count*stride))
      }
    }
  }
  assert(groups.deck.has('Hull')&&groups.rig.has('Masts')&&groups.rig.has('Standing rigging'))
  return Object.fromEntries(Object.entries(hashes).map(([k,v])=>[k,{
    groups:[...groups[k]],triangles:triangles[k],geometrySHA256:v.digest('hex')
  }]))
}

// New textures may change accessor numbering and buffer offsets. Compare
// the payloads themselves, including morph target deltas and keyframe data.
function materialProfile(bytes){
  const n=bytes.readUInt32LE(12)
  const doc=JSON.parse(bytes.subarray(20,20+n))
  const shape=createHash('sha256'),motion=createHash('sha256'),paint=createHash('sha256')
  const field=(hash,record)=>hash.update(JSON.stringify(record))
  const buffer=view=>{
    const v=doc.bufferViews[view],at=28+n+(v.byteOffset??0)
    assert.equal(v.buffer,0)
    assert(at+v.byteLength<=bytes.length)
    return bytes.subarray(at,at+v.byteLength)
  }
  function accessor(hash,index){
    const a=doc.accessors[index]
    const view=doc.bufferViews[a.bufferView],start=a.byteOffset??0
    const element=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4})[a.type]*({5121:1,5123:2,5125:4,5126:4})[a.componentType]
    assert(element&&!a.sparse)
    const data=buffer(a.bufferView),stride=view.byteStride??element
    assert(start+(a.count-1)*stride+element<=data.length)
    field(hash,[a.type,a.componentType,a.count])
    if(stride===element)hash.update(data.subarray(start,start+a.count*element))
    else for(let i=0;i<a.count;i++)hash.update(data.subarray(start+i*stride,start+i*stride+element))
  }
  for(const node of doc.nodes){
    field(shape,[node.name,node.matrix,node.rotation,node.translation,node.scale,node.children])
    if(node.mesh==null)continue
    const mesh=doc.meshes[node.mesh]
    field(motion,[node.name,node.weights,mesh.weights,mesh.extras?.targetNames])
    for(const p of mesh.primitives){
      field(shape,p.mode??4)
      accessor(shape,p.attributes.POSITION)
      accessor(shape,p.indices)
      for(const target of p.targets??[])for(const k of Object.keys(target).sort()){
        field(motion,k)
        accessor(motion,target[k])
      }
    }
  }
  for(const clip of doc.animations){
    field(motion,[clip.name,clip.channels])
    for(const s of clip.samplers){
      field(motion,s.interpolation??'LINEAR')
      accessor(motion,s.input)
      accessor(motion,s.output)
    }
  }
  assert(doc.images?.length&&doc.buffers.length===1&&!doc.buffers[0].uri)
  field(paint,[doc.materials,doc.textures,doc.samplers])
  const images=doc.images.map(i=>{
    assert(i.uri===undefined&&i.bufferView!==undefined&&i.mimeType.startsWith('image/'),'Expected embedded image')
    const data=buffer(i.bufferView)
    assert(data.length)
    paint.update(data)
    return {type:i.mimeType,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')}
  })
  const materials=doc.materials.map(m=>({
    name:m.name,base:m.pbrMetallicRoughness?.baseColorTexture?.index,
    roughness:m.pbrMetallicRoughness?.roughnessFactor,metallic:m.pbrMetallicRoughness?.metallicFactor,
    metalRough:m.pbrMetallicRoughness?.metallicRoughnessTexture?.index,normal:m.normalTexture?.index
  }))
  return {geometrySHA256:shape.digest('hex'),animationSHA256:motion.digest('hex'),finishSHA256:paint.digest('hex'),images,materials}
}
function checkFinish(before,after){
  const a=before.surface,b=after.surface
  assert.equal(before.triangles,after.triangles,after.file)
  assert.equal(a.geometrySHA256,b.geometrySHA256,'Material change moved geometry '+after.file)
  assert.equal(a.animationSHA256,b.animationSHA256,'Material change altered motion '+after.file)
  assert.notEqual(a.finishSHA256,b.finishSHA256,'Identical materials '+after.file)
  assert.notDeepEqual(a.images,b.images,'Identical textures '+after.file)
  for(const name of ['hull','deck','paint','gold','brass','cord','hemp','spar']){
    const m=b.materials.find(mat=>mat.name===name)
    assert(m?.base!=null,'Missing embedded finish '+name+' in '+after.file)
    if(name==='deck'||name==='hull')assert(m.normal!=null,'Missing timber normals '+after.file)
    if(['hull','deck','gold','brass'].includes(name))assert(m.metalRough!=null,'Missing PBR map '+name+' in '+after.file)
  }
  const sails=b.materials.filter(m=>['rose','canvas','Woven bands'].includes(m.name))
  assert(sails.length&&sails.every(m=>m.base!=null),'Missing sail cloth '+after.file)
}

// Score the visible image cells without their labels before JPEG encoding.
// The result only catches unchanged renders; it does not grade art quality.
function visualChange(a,b){
  assert.equal(a.length,b.length)
  let delta=0,changed=0
  for(let i=0;i<a.length;i+=4){
    const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])
    if(d>=18)changed++
    delta+=d
  }
  return {pixels:a.length/4,changed,meanAbsoluteRGB:delta*4/(3*a.length)}
}

// Every pair comes from one prediction. Only the feature under test varies.
async function exportGLB(page,files,id,plan,bare,variant){
  const tag=materialMode?(plan.materialVersion===2?'after':'before'):
    ornamentMode?(plan.ornamentVersion===2?'after':'before'):
      rigMode?(plan.rigVersion===2?'after':'before'):deckMode?(plan.deckVersion===2?'after':'before'):
      ends?(plan.endVersion===2?'after':'before'):'v'+(plan.loftVersion??1)
  const file=variant??(id+'-'+(bare?'bare':'ship')+'-'+tag+'.glb')
  const path=out+'/'+file,url=base+'loft-comparison/'+file
  const [download,meta]=await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(async({plan,bare,file})=>{
      const a=window.atlasQA
      const {group,stats,sections}=await (bare?a.constructBare:a.construct)(plan)
      try{
        const link=document.createElement('a')
        link.href=URL.createObjectURL(new Blob([await a.binary(group)],{type:'model/gltf-binary'}))
        link.download=file
        link.click()
        setTimeout(()=>URL.revokeObjectURL(link.href),3000)
        return {sections,triangles:stats.triangles,backend:stats.backend,buildMs:stats.build,loftMs:stats.ms}
      }finally{a.destroy(group)}
    },{plan,bare,file})
  ])
  await download.saveAs(path)
  await download.delete()
  const bytes=readFileSync(path)
  const {issues}=await validateBytes(new Uint8Array(bytes),{maxIssues:25})
  assert.equal(issues.numErrors,0,file+' '+JSON.stringify(issues.messages))
  assert.equal(meta.sections.length,65)
  if(ends||outfitting)meta.skin=skinProfile(bytes,outfitting)
  if(multiView)meta.structure=rigProfile(bytes)
  if(materialMode)meta.surface=materialProfile(bytes)
  files.set(url,path)
  return {file,url,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),...meta,validation:issues}
}

// Joint perspective fit, using both versions' world-space vertices. For
// each frame intersect upper and lower bounds on the eye's x and y. Read
// the real camera back after rendering, including OrbitControls clamps.
async function readPair({urls,angles,deckStudy=false,omit=[]}){
  const studio=await window.atlasQA.studio
  const {view}=studio
  const {cam}=view
  const scenes=[],loaded=[]
  const rad=Math.PI/180
  const ky=Math.tan(rad*cam.fov/2)/1.14,kx=ky*cam.aspect
  const fits=Object.fromEntries(Object.entries(angles).map(([name,[az,el,region]])=>{
    const a=rad*az,e=rad*el
    const dir=cam.position.clone().set(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e))
    const right=dir.clone().crossVectors(cam.up,dir).normalize()
    return [name,{region,right,up:dir.clone().cross(right),dir,l:Infinity,r:-Infinity,b:Infinity,t:-Infinity}]
  }))
  // Regions constrain the camera fit, never the actual depth test. Retain
  // everything outside them, including overhanging balconies and oars.
  function within(v,r,label){
    if(r?.parts&&!r.parts.includes(label))return false
    const a=r?.parts?r.bounds:r
    return !a||v.x>=a[0]&&v.x<=a[1]&&v.y>=a[2]&&Math.abs(v.z)<=a[3]&&
      (a[4]===undefined||v.y<=a[4])&&(a[5]===undefined||v.z>=a[5]&&v.z<=a[6])
  }
  const rigging=new Set(omit)
  for(const url of urls){
    const bytes=await (await fetch(url)).arrayBuffer()
    const {scene,animations}=await new window.LoftGLTF.GLTFLoader().parseAsync(bytes,'')
    scenes.push(scene)
    scene.updateMatrixWorld(true)
    let recipe,triangles=0,textures=0
    const hidden=[],parts={}
    const v=cam.position.clone(),all=Object.values(fits)
    scene.traverse(m=>{
      recipe??=m.userData.pelagos
      if(!m.isMesh)return
      const g=m.geometry,pos=g.attributes.position
      const label=(m.userData.name??m.name).split(' / ')[0]
      if(deckStudy&&rigging.has(label)){
        hidden.push(m)
        return
      }
      if(deckStudy)parts[label]=(parts[label]??0)+(g.index?.count??pos.count)/3
      triangles+=(g.index?.count??pos.count)/3
      if(m.material.map?.image?.width)textures++
      for(let i=0;i<pos.count;i++){
        v.fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld)
        for(const f of all){
          if(!within(v,f.region,label))continue
          const x=f.right.dot(v),y=f.up.dot(v),z=f.dir.dot(v)
          f.l=Math.min(f.l,x-kx*z);f.r=Math.max(f.r,x+kx*z)
          f.b=Math.min(f.b,y-ky*z);f.t=Math.max(f.t,y+ky*z)
        }
      }
    })
    // This second, transient parse is never exported. Only the named rig
    // groups are omitted from deck and carving details. The original downloads
    // and first full-ship readback retain every part and animation.
    for(const mesh of hidden)mesh.removeFromParent()
    const omitted=[...new Set(hidden.map(m=>m.userData.name.split(' / ')[0]))]
    loaded.push({recipe,triangles,textures,animations:animations.map(c=>c.name),omitted,parts})
  }
  const cameras={}
  for(const [name,f] of Object.entries(fits)){
    const distance=Math.max((f.r-f.l)/(2*kx),(f.t-f.b)/(2*ky))
    if(!Number.isFinite(distance))throw Error('No geometry near '+name)
    const aim=f.right.multiplyScalar((f.r+f.l)/2).addScaledVector(f.up,(f.t+f.b)/2)
    const eye=aim.clone().addScaledVector(f.dir,distance)
    if(eye.y<2.5)eye.addScaledVector(f.dir,(2.51-eye.y)/f.dir.y)
    cameras[name]={position:eye.toArray(),target:aim.toArray(),fov:cam.fov,aspect:cam.aspect,...(f.region?{region:f.region}:{})}
  }
  window.loftPair={scenes,cameras,within}
  return {loaded,cameras}
}

async function pose({j,name}){
  const studio=await window.atlasQA.studio
  const {scenes,cameras,within}=window.loftPair
  const {view}=studio,{orbit,cam}=view
  if(view.object!==scenes[j])await studio.show(scenes[j])
  const shot=cameras[name]
  orbit.minDistance=.1
  orbit.maxDistance=3500
  orbit.target.fromArray(shot.target)
  cam.position.fromArray(shot.position)
  orbit.update()
  await view.render()
  await view.idle()
  const actual=view.screenCamera
  actual.updateMatrixWorld()
  const vertex=cam.position.clone()
  let edge=0,vertical=0
  scenes[j].traverse(m=>{
    if(!m.isMesh)return
    const label=(m.userData.name??m.name).split(' / ')[0]
    const pos=m.geometry.attributes.position
    for(let i=0;i<pos.count;i++){
      vertex.fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld)
      if(!within(vertex,shot.region,label))continue
      vertex.project(actual)
      edge=Math.max(edge,Math.abs(vertex.x),Math.abs(vertex.y))
      vertical=Math.max(vertical,Math.abs(vertex.y))
    }
  })
  return {position:actual.position.toArray(),rotation:actual.quaternion.toArray(),edge,vertical}
}

function rigViews(id,plan,sections){
  // The mast foot is amidships on these five vessels. Interpolate the
  // actual sheer like the hull builder. Dimensions below are metres.
  const m=plan.rig.masts.reduce((best,p)=>p.h>best.h?p:best)
  const L=plan.length,B=plan.beam,H=L*m.h/100,t=m.x/100
  const j=Math.floor(t*64),v=t*64-j
  const foot=B*(sections[j].rise*(1-v)+sections[j+1].rise*v)
  const rake=Math.tan(Math.PI*m.rake/180)
  const x=h=>L*(t-.5)-H*h*rake
  const span=L*m.w/100
  const region=(a,b,low,high,z,...side)=>[a,b,foot+H*low,z,foot+H*high,...side]
  const square=m.sail.startsWith('square')
  const windward=plan.rig.tack===-1||square
  const [z0,z1]=windward?[.14*B,.65*B]:[-.65*B,-.14*B]
  const shrouds=[windward?(square?-22:-11):202,plan.deck.oars?16:11,
    region(x(0)-.147*L,x(0)+.012*L,-.029,.148,.65*B,z0,z1)]
  const h={galleon:.475,longship:.845,'royal-galley':.629,fuchuan:.77,schooner:.672}[id]
  const tops=[windward?-41:221,18,region(x(h)-.074*L,x(h)+.074*L,h-.093,h+.093,.09*L)]
  const cut={
    galleon:[36,7,region(x(.3)-.19*span,x(.3)+.26*span,.135,.514,.58*span)],
    longship:[49,7,region(x(.5)-.19*span,x(.5)+.27*span,.134,1.1,.58*span)],
    'royal-galley':[169,9,region(x(.5)-.55*span,x(.5)+.64*span,.071,1.22,.34*span)],
    fuchuan:[-8,8,region(x(.5)-.85*span,x(.5)+.23*span,.121,1.15,.38*span)],
    schooner:[-19,8,region(x(.5)-span,x(.5)+.06*span,.12,1.15,.42*span)]
  }[id]
  return {hero:square?[32,12]:id==='royal-galley'?[169,12]:[-21,12],...angles,tops,shrouds,sails:cut}
}

function ornamentStudy(id,{length:L,beam:B},sections){
  const narrow=id==='longship'
  const galley=id==='royal-galley'
  const y=i=>sections[i].rise*B
  // Fit both sculptures including their outstretched wings, spears and
  // crests. The open longship has a rising sternpost instead of a gallery.
  const az=galley?21:id==='east-indiaman'?51:32
  const figurehead=[az,9,{parts:['Figurehead','Carved serpent']}]
  const stern=narrow?[-45,15,[-.58*L,-.41*L,y(6)-.4*B,.4*B]]:
    [-74,10,{parts:['Stern gallery']}]
  // Include the aft panel above the frieze, stopping short of the first
  // shields aboard the longship. Do not hide oars, shrouds or gun barrels.
  const relief=[-18,8,[-.48*L,(narrow?-.33:-.14)*L,y(narrow?9:20)-.18*B,
    .6*B,y(2)+(narrow?.07:.27)*B,0,.6*B]]
  return {figurehead,stern,relief}
}

// Zoom on timber below a gunport, the main sail, and the foot of the
// shrouds. The bounds select vertices to fit; they never remove meshes.
function materialViews(id,plan,sections){
  const {length:L,beam:B}=plan
  const mast=plan.rig.masts.reduce((a,b)=>a.h>b.h?a:b)
  const x=(mast.x/100-.5)*L,y=B*sections[Math.round(mast.x*.64)].rise,H=L*mast.h/100
  const hull={parts:['Hull'],bounds:[-.198*L,.086*L,-.206*B,.56*B,.326*B,.217*B,.56*B]}
  if(plan.deck.oars)hull.bounds=[.241*L,.425*L,-.152*B,.56*B,.485*B,.089*B,.56*B]
  const canvas=id==='royal-galley'?[166,8,{parts:['Lateen'],bounds:[x-.19*L,x+.099*L,y+.12*H,.67*B,y+.43*H]}]:
    id==='fuchuan'?[-7,7,{parts:['Battened sails'],bounds:[x-.229*L,x+.021*L,y+.223*H,.53*B,y+.48*H]}]:
      [48,5,{parts:['Square sails'],bounds:[x-.046*L,x+.138*L,y+.135*H,L,y+.353*H,-.044*L,.195*L]}]
  const az=id==='fuchuan'?205:-23
  const side=id==='fuchuan'?[-.63*B,-.183*B]:[.183*B,.63*B]
  const shrouds={parts:['Standing rigging'],bounds:[x-.156*L,x+.021*L,y-.024*L,.63*B,y+.088*L,...side]}
  return {
    hero:id==='longship'?[21,13]:id==='royal-galley'?[162,11]:[-33,10],
    ...angles,wood:[plan.deck.oars?26:-22,10,hull],cloth:canvas,rigging:[az,18,shrouds]
  }
}
function materialStudy(id,plan,sections){
  const {length:L,beam:B}=plan
  const deck={parts:['Hull'],bounds:[-.093*L,.193*L,.184*B,.34*B,.691*B,-.194*B,.34*B]}
  return {metal:ornamentStudy(id,plan,sections).figurehead,deck:[-22,57,deck]}
}

async function outfittingPair(page,files,{id,name,plan},i){
  const key=materialMode?'materialVersion':ornamentMode?'ornamentVersion':rigMode?'rigVersion':'deckVersion'
  const plans=[plan,{...plan,[key]:2,...(materialMode?{finish:finishes[1]}:{})}]
  const glbs=[]
  for(const p of plans)glbs.push(await exportGLB(page,files,id,p,false))
  assert.deepEqual(glbs[0].sections,glbs[1].sections,id+' different sections')
  assert.deepEqual(glbs[0].skin,glbs[1].skin,id+' different outer planking')
  const L=plan.length,B=plan.beam
  const zone=(left,right,depth=0,side=.6)=>[(left-.5)*L,(right-.5)*L,depth*B,side*B]
  // The bow, stern and waist limits use design stations so the paired
  // frames do not drift towards dangling ropes or a projecting ram.
  const hero=id==='longship'?[20,14]:['galleon','fluyt'].includes(id)?[25,15]:[-28,13]
  const views=materialMode?materialViews(id,plan,glbs[0].sections):
    ornamentMode?{hero:id==='longship'?[21,13]:id==='royal-galley'?[162,11]:[-33,10],...angles}:
    rigMode?rigViews(id,plan,glbs[0].sections):{hero}
  const study=materialMode?materialStudy(id,plan,glbs[0].sections):ornamentMode?ornamentStudy(id,plan,glbs[0].sections):{
    decks:[-14,64,zone(-.06,1.08,0,.66)],
    stern:[-48,27,zone(-.12,.37,-.08)],
    aft:[36,38,zone(-.04,.41,.15)],
    bow:[-31,41,zone(.63,1.063,.12)],
    waist:[-7,60,zone(.19,.78,.12)]
  }
  const feature=multiView?highlights.find(([key])=>key===id)?.slice(1):{
    'galleon':['aft','后甲板与艉楼'],
    'royal-galley':['stern','船尾与艉楼'],
    'longship':['waist','中部甲板']
  }[id]
  const urls=glbs.map(g=>g.url),cameras={}
  const batches=[[views,false]]
  if(deckMode||ornamentMode||materialMode)batches.push([study,true])
  for(const [frames,deckStudy] of batches){
    const pair=await page.evaluate(readPair,{urls,angles:frames,deckStudy,omit:[...riggingParts]})
    const reference={}
    Object.assign(cameras,pair.cameras)
    for(const [j,g] of glbs.entries()){
      const {recipe,triangles,textures,animations,omitted,parts}=pair.loaded[j]
      assert.deepEqual(recipe,plans[j],'Changed plan in '+g.file)
      assert(triangles>0&&textures>0,g.file)
      if(deckStudy){
        assert(omitted.includes('Masts')&&parts.Hull,'Review rigging groups in '+g.file)
        assert(triangles<g.triangles)
        g.study={triangles,omitted,parts}
      }else{
        assert.equal(omitted.length,0)
        assert.equal(g.triangles,triangles)
        Object.assign(g,{readbackTriangles:triangles,textures,animations})
        delete g.url
      }
      for(const key of Object.keys(frames)){
        const {position,rotation,edge}=await page.evaluate(pose,{j,name:key})
        assert(edge>0&&edge<.99,'Frame clipped '+g.file+' '+key+' '+edge)
        if(!j)cameras[key].observed={position,rotation}
        else assert.deepEqual({position,rotation},cameras[key].observed,'Different cameras for '+g.file)
        const im=await loadImage(await page.screenshot({type:'png'}))
        const caption=name+'   ·   '+L+' × '+B+' m'
        const pixels=(key==='hero'?main:cutaways[key]).cell(i,j,caption,im)
        if(materialMode){
          if(!j)reference[key]=pixels
          else{
            const delta=visualChange(reference[key],pixels)
            cameras[key].difference=delta
            assert(delta.changed>0,'Identical material renders '+id+' '+key)
          }
        }
        if(multiView&&id===focus&&Object.hasOwn(angles,key)){
          const row=Object.keys(angles).indexOf(key)
          detail.cell(row,j,titles[row],im)
        }
        if(key===feature?.[0]){
          const row=multiView?highlights.findIndex(([sample])=>id===sample):featured.indexOf(id)
          gallery.cell(row,j,name+'   ·   '+feature[1],im)
        }
      }
    }
  }
  const [before,after]=glbs
  assert.deepEqual(before.animations,after.animations,'Animation clips changed for '+id)
  if(multiView){
    if(materialMode){
      assert.deepEqual(before.structure,after.structure,'Different deck or rig '+id)
      checkFinish(before,after)
    }else if(ornamentMode){
      assert.deepEqual(before.structure.rig,after.structure.rig,'Different rigs '+id)
      assert(!before.structure.relief.triangles&&after.structure.relief.triangles,'Missing hull relief '+id)
      for(const group of id==='longship'?['figurehead']:['figurehead','stern']){
        assert(after.structure[group].triangles,'Missing '+group+' '+id)
        assert.notEqual(before.structure[group].geometrySHA256,after.structure[group].geometrySHA256,
          'Unchanged '+group+' '+id)
      }
    }else{
      assert.deepEqual(before.structure.deck,after.structure.deck,'Different decks '+id)
      assert.notEqual(before.structure.rig.geometrySHA256,after.structure.rig.geometrySHA256,'Unchanged rig '+id)
    }
    for(const clip of ['SailWind','RaiseSails','LowerSails',...(plan.deck.oars?['Rowing']:[])])
      assert(after.animations.includes(clip),'Missing animation '+clip+' '+id)
  }else{
    const parts=after.study.parts
    assert(!before.study.parts['Working deck']&&parts['Working deck']>0,'Unchanged deck groups '+id)
    if(parts.Sweeps)assert(parts.Thwarts>0,'Missing rowing benches '+id)
    if(parts.Quarterdeck)assert(parts['Deck stairs']>0,'Missing deck stairs '+id)
  }
  for(const g of glbs)console.log(g.file,g.triangles,'triangles',g.validation.numWarnings,'warnings')
  return {cameras,v1:glbs[0],v2:glbs[1]}
}

// Reuse the middle V2 export from the main pair. The two additional
// downloads and their measurements stay separate from the paired study.
async function compareCondition(page,files,{id,name,plan,ship}){
  const {wood,cloth,rigging}=materialViews(id,plan,ship.v2.sections)
  const angles={wood,cloth,rigging}
  const titles=['船壳与水线','主帆','舷侧索具']
  const sheet=plate(name+'   /   三种表面状态',['新造','服役中','长期失养'],titles.length,
    '船龄   /   工艺   /   维护      ·      固定船型与相机      ·      GLB 回读')
  const plans=finishes.map(finish=>({...plan,materialVersion:2,finish}))
  mkdirSync(out+'/states',{recursive:true})
  const glbs=[await exportGLB(page,files,id,plans[0],false,'states/'+id+'-new.glb'),ship.v2,
    await exportGLB(page,files,id,plans[2],false,'states/'+id+'-worn.glb')]
  const {loaded,cameras}=await page.evaluate(readPair,{urls:glbs.map(g=>base+'loft-comparison/'+g.file),angles})
  const reference={}
  for(const [j,g] of glbs.entries()){
    if(j!==1)checkFinish(ship.v2,g)
    assert.deepEqual(loaded[j].recipe,plans[j])
    assert.deepEqual(loaded[j].animations,ship.v2.animations)
    assert.equal(loaded[j].triangles,g.triangles)
    assert(loaded[j].textures>0)
    const {age,craft,care}=finishes[j]
    for(const [i,key] of Object.keys(angles).entries()){
      const {position,rotation,edge}=await page.evaluate(pose,{j,name:key})
      assert(edge>0&&edge<.99,'Frame clipped '+g.file+' '+key+' '+edge)
      if(!j)cameras[key].observed={position,rotation}
      else assert.deepEqual({position,rotation},cameras[key].observed)
      const im=await loadImage(await page.screenshot({type:'png'}))
      const pixels=sheet.cell(i,j,titles[i]+'    ·    '+[age,craft,care].join(' / '),im)
      if(j){
        const delta=visualChange(reference[key],pixels)
        assert(delta.changed>0,'Unchanged finish states '+key)
        cameras[key].adjacentDifferences??=[]
        cameras[key].adjacentDifferences.push(delta)
      }
      reference[key]=pixels
    }
    delete g.url
  }
  sheet.save('condition')
  return {id,cameras,states:glbs.map(({file,bytes,sha256,triangles,surface,validation},i)=>({
    file,finish:finishes[i],bytes,sha256,triangles,surface,validation
  }))}
}

async function pair(page,files,result,bare,i){
  const {id,plan}=result
  const plans=[plan,ends?{...plan,endVersion:2}:{...plan,loftVersion:2}]
  const glbs=[]
  for(const p of plans)glbs.push(await exportGLB(page,files,id,p,bare))
  const shipView=ends&&id==='shachuan'?[42,13]:ends&&id!=='longship'?[-23,11]:[21,12]
  const bareView=ends?(id==='fluyt'?[-42,44]:[-43,21]):[-26,23]
  const views={hero:bare?bareView:shipView,
    ...(bare?{deck:[0,86]}:{}),...(ends&&bare?{side:angles.side,quarter:angles.quarter}:{}),
    ...(id===focus&&bare?angles:{})}
  const {loaded,cameras}=await page.evaluate(readPair,{urls:glbs.map(g=>g.url),angles:views})
  const projections={}
  for(const [j,g] of glbs.entries()){
    const {recipe,triangles,textures,animations}=loaded[j]
    assert.deepEqual(recipe,plans[j],'Changed plan in '+g.file)
    assert.equal(g.triangles,triangles)
    assert(triangles>0&&textures>0,g.file)
    Object.assign(g,{readbackTriangles:triangles,textures,animations})
    delete g.url
    for(const name of Object.keys(views)){
      const {position,rotation,edge,vertical}=await page.evaluate(pose,{j,name})
      assert(edge<.99,'Frame clipped '+g.file+' '+name+' '+edge)
      if(!j)projections[name]={position,rotation}
      else assert.deepEqual({position,rotation},projections[name],'Different cameras for '+g.file)
      const image=await loadImage(await page.screenshot({type:'png'}))
      const caption=bare?result.name+'   ·   '+plan.length+' × '+plan.beam+' m':
        result.name+'   ·   '+plan.rig.masts.length+' 桅'
      const highlight=ends&&id==='shachuan'?'quarter':'hero'
      if(bare&&name===highlight&&featured.includes(id)){
        const fore=id==='shachuan'
        const measure=ends?result.name+'   ·   '+(fore?'艏宽 ':'艉宽 ')+
          (fore?g.skin.bowWidth:g.skin.sternWidth).toFixed(2)+' m':caption
        gallery.cell(featured.indexOf(id),j,measure,image)
      }
      if(name==='hero'){
        main.cell(i,(bare?0:2)+j,caption,image)
      }else if(name==='deck'){
        assert(vertical*h<222,'Clipped deck '+g.file)
        const width=(ends?g.skin.sternWidth:g.sections[32].width*plan.beam).toFixed(2)
        decks.cell(i,j,result.name+'   ·   '+width+' m',image)
      }else{
        if(ends&&name==='side'){
          assert(vertical*h<246,'Clipped side '+g.file)
          sides.cell(i,j,result.name,image)
        }
        if(ends&&name==='quarter')prows.cell(i,j,result.name,image)
        if(id===focus){
          const index=Object.keys(angles).indexOf(name)
          detail.cell(index,j,titles[index],image)
        }
      }
    }
    console.log(g.file,triangles,'triangles',g.validation.numWarnings,'warnings')
  }
  if(ends)assert.notEqual(glbs[0].skin.positionSHA256,glbs[1].skin.positionSHA256,'Identical hulls '+id)
  else assert.notDeepEqual(glbs[0].sections,glbs[1].sections,'Identical lofts '+id)
  return {views,cameras,v1:glbs[0],v2:glbs[1]}
}

const loader=await build({configFile:false,logLevel:'error',publicDir:false,
  build:{write:false,target:'es2022',lib:{entry:fileURLToPath(import.meta.resolve('three/addons/loaders/GLTFLoader.js')),
    formats:['iife'],name:'LoftGLTF',fileName:'loft-loader'}}})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--force-high-performance-gpu']})
try{
  const context=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:2,
    acceptDownloads:true,serviceWorkers:'block'})
  const files=new Map(),errors=[],outside=[]
  await context.route('**/*',r=>{
    const url=r.request().url()
    if(files.has(url))return r.fulfill({body:readFileSync(files.get(url)),contentType:'model/gltf-binary'})
    if(url.startsWith(base))return r.continue()
    outside.push(url)
    return r.abort()
  })
  await context.routeWebSocket('**/*',ws=>{outside.push(ws.url());return ws.close()})
  const page=await context.newPage()
  page.setDefaultTimeout(60000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base+'?qa')
  await page.waitForFunction(()=>!!window.atlasQA)
  await page.addScriptTag({content:[loader].flat()[0].output.find(o=>o.isEntry).code})
  await page.addStyleTag({content:[
    'body{background:radial-gradient(ellipse at 46% 39%,#fbf5df 0%,#d5e4df 49%,#a9c7cb 100%)}',
    'body>*:not(#viewer):not(main),main>*:not(#framing){display:none!important}',
    'main,#viewer,#framing{display:block!important;position:fixed;inset:0;padding:0}'
  ].join('\n')})
  const renderer=await page.evaluate(async()=>{
    const a=window.atlasQA
    if(!await a.ready)throw Error('BGE unavailable')
    const {view}=await a.studio
    if(!a.constructBare)throw Error('Rebuild the atlas with the bare hull constructor')
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    view.suspend(true)
    return document.getElementById('viewer').dataset.renderer
  })
  assert(['nova','nova-webgl'].includes(renderer),renderer)
  const results=[]
  for(const [i,id] of samples.entries()){
    const name=cards.find(c=>c.id===id).name
    const mlp=await page.evaluate(({name,seed})=>window.atlasQA.predict(name,seed,3),{name,seed})
    assert.equal(mlp.version,3)
    assert.equal(mlp.plan.seed,seed)
    assert.equal(mlp.inheritance.base,name)
    assert.equal(mlp.plan.loftVersion,undefined)
    if(ends||outfitting)assert.equal(mlp.plan.endVersion,undefined)
    if(outfitting){
      assert.equal(mlp.plan.deckVersion,undefined)
      assert.equal(mlp.plan.rigVersion,undefined)
      assert.equal(mlp.plan.ornamentVersion,undefined)
      if(materialMode){
        assert.equal(mlp.plan.materialVersion,undefined)
        assert.equal(mlp.plan.finish,undefined)
      }
      const result={id,name,plan:{...mlp.plan,loftVersion:2,endVersion:2,
        ...(multiView?{deckVersion:2}:{}),...(ornamentMode||materialMode?{rigVersion:2}:{}),
        ...(materialMode?{ornamentVersion:2}:{})},mlp}
      result.ship=await outfittingPair(page,files,result,i)
      results.push(result)
      continue
    }
    const result={id,name,plan:ends?{...mlp.plan,loftVersion:2}:mlp.plan,mlp}
    result.bare=await pair(page,files,result,true,i)
    result.ship=await pair(page,files,result,false,i)
    for(const v of ['v1','v2']){
      assert.deepEqual(result.ship[v].sections,result.bare[v].sections)
      if(ends)assert.equal(result.ship[v].skin.positionSHA256,result.bare[v].skin.positionSHA256)
    }
    results.push(result)
  }
  const condition=materialMode?await compareCondition(page,files,results.find(r=>r.id===focus)):undefined
  assert.deepEqual(errors,[])
  assert.deepEqual(outside,[])
  main.save('comparison')
  if(outfitting){
    for(const [key,sheet] of Object.entries(cutaways))sheet.save(key)
    if(multiView)detail.save('views')
  }else{
    detail.save('views')
    decks.save('decks')
    lines(results)
  }
  gallery.save('gallery')
  if(ends){
    prows.save('prows')
    sides.save('sides')
  }
  const comparison=multiView?{loftVersion:2,endVersion:2,deckVersion:2,
    ...(materialMode?{rigVersion:2,ornamentVersion:2,v1:'materialVersion and finish absent',
      v2:{materialVersion:2,finish:finishes[1]},
      difference:'Image cells excluding captions before JPEG encoding. Changed pixels have a sum of absolute RGB channel differences of at least 18, each channel measured on 0-255.',
      surface:'SHA256 of all node transforms, primitive positions and indices, plus a separate digest of animation channels, keyframes and morph targets. All textures embedded.'}:
      ornamentMode?{rigVersion:2,v1:'ornamentVersion absent',v2:'ornamentVersion 2',
      parts:'Fit to the named GLB groups in both versions. A rising post replaces the gallery on a longship.'}:
      {v1:'rigVersion absent',v2:'rigVersion 2'}),
    study:materialMode?'Only metal and deck details use a second GLB parse omitting named rig groups. Condition study reuses the main V2 galleon readback file.':
      ornamentMode?'Only the three detail views use a second GLB parse omitting named rig groups. All complete ship views retain full rigging.':
      'Every image uses the complete GLB with all rigging, deckwork and equipment visible. No clipping planes.',
    skin:'SHA256 of exported Float32 positions for both 65 by 33 outer shell grids.',
    structure:'SHA256 over group names, vertex positions and indices in the named groups. Hull includes only Hull / deck here.',
    region:'Camera fit in metres [min x,max x,min y,max |z|,max y,optional min z,optional max z].'}:
    deckMode?{loftVersion:2,endVersion:2,v1:'deckVersion absent',v2:'deckVersion 2',
    study:'A second parse of each full GLB omits only the listed rigging groups for detail shots. No clipping planes.',
    skin:'SHA256 of exported Float32 positions for both 65 by 33 outer shell grids, excluding deck and fittings.',
    region:'Close-up fit in world metres [min x,max x,min y,max |z|]. Geometry outside the fit remains visible.'}:
    ends?{loftVersion:2,v1:'endVersion absent',v2:'endVersion 2',
    measures:'Metres from exported hull planking, excluding fittings. Width is maximum breadth at the terminal section.'}:undefined
  if(ends)for(const r of results)for(const g of [r.bare.v1,r.bare.v2,r.ship.v1,r.ship.v2])delete g.skin.curves
  writeFileSync(out+'/results.json',JSON.stringify({seed,renderer,comparison,results,condition},null,2)+'\n')
  console.log(renderer,results.length*(outfitting?2:4)+(condition?2:0),'GLBs validated and reopened, no external requests.')
}finally{await browser.close()}
