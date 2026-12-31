// Run node tools/vision/render.mjs, then node tools/vision/render.mjs --extra.
// Use --blind for separate full-ship evaluation and --rig for the paired
// single-mast dataset. Pair rig samples by id, seed and view, in variant order.
// --unified-train adds a separate training set spanning every sail pairing.
// --unified-variants independently varies mast count, sail form and palette.
// --style isolates new visual domains in a separate test/validation/train set.
// --calibration-holdout renders an independent test-only weather preset.
// --contour-masks replays training and validation only, writing raw ID masks.
// --contour-holdout is a separate post-freeze, RGB-only evaluation.
// No user pictures, captures or network requests enter this dataset.
// Each split has its own procedural seeds. Every view of a ship stays in its split.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdirSync,readFileSync,writeFileSync,appendFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {cards,compileCard,baselineSeed} from '../../src/roles/archetypes/catalog.js'
import {setCount,setSail,setGuns,setOars,applyConstraints} from '../../src/roles/mlp/retarget.js'
import {random} from '../../src/mesh.js'
import {styleJobs,styleRuns,calibrationRuns,contourRuns} from './render-style.mjs'
import {replayJobs,writeMask,replayStats} from './render-mask-jobs.mjs'

const masks=process.argv.includes('--contour-masks')
if(masks&&process.argv.length!==3)throw Error('Run --contour-masks separately')
const blind=process.argv.includes('--blind')
const holdout=process.argv.includes('--fusion-holdout')
const unified=process.argv.includes('--unified-train')
const varied=process.argv.includes('--unified-variants')
const calibration=process.argv.includes('--calibration-holdout')
const contour=process.argv.includes('--contour-holdout')
if(contour&&process.argv.length!==3)throw Error('Run --contour-holdout separately')
if(calibration&&process.argv.includes('--style'))throw Error('Run --calibration-holdout separately')
const styled=contour||calibration||process.argv.includes('--style')
if(styled&&(unified||varied||blind||holdout||process.argv.includes('--rig')||process.argv.includes('--extra')))
  throw Error('Use --style on its own')
if((unified||varied)&&(unified&&varied||process.argv.some(arg=>['--blind','--fusion-holdout','--rig','--extra'].includes(arg))))
  throw Error('Choose one training pass at a time')
const rig=unified||holdout||process.argv.includes('--rig')
const out=masks?'research/vision/contour/masks':contour?'research/vision/contour/blind':
  calibration?'research/vision/calibrated/blind':styled?'research/vision/style':varied?'research/vision/unified/variants':unified?'research/vision/unified/pairs':
  holdout?'research/vision/fusion/holdout':rig?'research/vision/rig':blind?'research/vision/blind':'research/vision'
const index=join(out,'frames.jsonl')
mkdirSync(masks?out:join(out,'frames'),{recursive:true})
const saved=new Map()
if(existsSync(index)){
  for(const line of readFileSync(index,'utf8').trim().split('\n').filter(Boolean)){
    const {file}=JSON.parse(line)
    if(saved.has(file))throw Error('Duplicate frame in '+index+': '+file)
    saved.set(file,line)
  }
}
const initial=[['gallery',1631],['train',2819],['train',3797],['train',4583],['train',5381],['val',6367],['test',7481]]
const more=[['train',8573,'sail'],['train',9587,'count'],['val',10607,'both'],['test',11717,'both']]
const blindRuns=[['test',18131,'both']]
const pairs=[['train',21107],['train',22037],['train',23017],['val',24109],['test',25013]]
const extra=styled||varied||rig||blind||process.argv.includes('--extra')
const unseen=[['test',39821]]
const supplemental=[50021,51203,52321,53527,54709,55849].map(seed=>['train',seed])
const variations=[57037,58129,59207,60317].map(seed=>['train',seed])
const runs=contour?contourRuns:calibration?calibrationRuns:styled?styleRuns:varied?variations:unified?supplemental:holdout?unseen:rig?pairs:blind?blindRuns:extra?more:initial
const allSeeds=[...initial,...more,...blindRuns,...pairs,...unseen,...supplemental,...variations,...styleRuns,...calibrationRuns,...contourRuns].map(([,seed])=>seed)
if(new Set(allSeeds.concat(baselineSeed)).size!==allSeeds.length+1)
  throw Error('Each split needs a distinct seed, excluding the demonstration seed')
const views=[0,40,-40,89,-89,25,66,-62]
// Reserve disjoint groups for rig changes. A sail replacement on a
// mastless ship would provide no supervision, so draw only eligible cards.
const assignments=new Map()
for(const [split,seed,intervention] of blind?blindRuns:more){
  const rng=random(seed)
  const order=cards.map(c=>({id:c.id,masts:c.centre.stations.length,key:rng()})).sort((a,b)=>a.key-b.key)
  const n=split==='train'?Math.floor(cards.length*.75):Math.floor(cards.length/4)
  const edits=new Map()
  if(intervention!=='count')for(const c of order.filter(c=>c.masts).slice(0,n))edits.set(c.id,'sail')
  if(intervention!=='sail')for(const c of order.filter(c=>!edits.has(c.id)).slice(0,n))edits.set(c.id,'count')
  assignments.set(seed,edits)
}
function changeRig(plan,op,rnd,train){
  const masts=plan.rig.masts
  if(op==='sail'){
    const choices=['gaff','lug','lateen','square1','square2','square3','square4']
      .filter(s=>!masts.some(m=>m.sail===s))
    setSail(plan,choices[Math.floor(rnd()*choices.length)])
  }else{
    const n=masts.length
    const lower=n>1||n===1&&plan.deck.oars
    setCount(plan,n===5||lower&&rnd()<.5?n-1:n+1)
    if(train){
      if(plan.deck.guns)setGuns(plan,0)
      else if(plan.deck.oars&&plan.rig.masts.length)setOars(plan,0)
      else if(plan.length>31&&!plan.deck.twin)setGuns(plan,1)
      else plan.deck.decor=(plan.deck.decor+1)%3
    }
  }
}
// --rig generates matched counterfactuals. Index zero is the aft mast.
// Independent seeds, fixed lighting and an identical camera for each pair.
// A separate seven-form test with a randomized choice of mast, including
// middle masts. Both images share the clearance required by the taller yard.
const shuffle=random(unseen[0][1])
const order=cards.filter(c=>c.centre.stations.length).map(c=>({id:c.id,k:shuffle()})).sort((a,b)=>a.k-b.k)
// Steps of 1, 2 and 3 around a 7-item ring cover all 21 unordered pairs.
// Rotate the target through every mast, independently of the chosen sails.
const labels=['lateen','gaff','lug','square1','square2','square3','square4']
const styleJob=styled&&styleJobs({cards,random,setSail,labels,
  ...(calibration||contour?{styles:runs,shuffleSeed:runs[0][1]}:{})})
const trainShuffle=random(supplemental[0][1])
const trainOrder=cards.filter(c=>c.centre.stations.length)
  .map(c=>({id:c.id,k:trainShuffle(),start:Math.floor(trainShuffle()*c.centre.stations.length)}))
  .sort((a,b)=>a.k-b.k)
function trainingPair(id,n,seed,rnd){
  const pass=supplemental.findIndex(row=>row[1]===seed)
  const rank=trainOrder.findIndex(x=>x.id===id)
  const focus=(trainOrder[rank].start+pass)%n
  const index=(pass*trainOrder.length+rank)%21
  const a=index%7,b=(a+1+Math.floor(index/7))%7
  const variants=[labels[a],labels[b]]
  if(rnd()<.5)variants.reverse()
  return {focus,variants}
}
const sailColors=[['#eedcba','#fff3db','#ddd6bd','#f5ebe1'],['#a33930','#a82c25'],
  ['#4c687a','#245682'],['#d9af5e','#edc25b'],['#9d9c95']]
function varyRig(plan,card,i,seed,rnd){
  const pass=variations.findIndex(row=>row[1]===seed)
  const n=plan.rig.masts.length
  const rank=trainOrder.findIndex(x=>x.id===card.id)
  const phase=(pass+rank)%variations.length
  // Each masted hull gets at least one same-count sail swap. Distribute
  // the unused slots from mastless hulls across distinct masted designs.
  if(n&&(phase===0||phase===2&&rank<cards.length-trainOrder.length)){
    changeRig(plan,'sail',rnd,false)
  }else{
    // Never remove the last means of propulsion on a ship without oars.
    const lower=n===5||(n>1||n===1&&plan.deck.oars)&&phase!==1
    setCount(plan,n+(lower?-1:1))
    if(!n){
      const mast=plan.rig.masts[0]
      mast.h=35+Math.floor(19*rnd())
      mast.w=26+Math.floor(14*rnd())
      setSail(plan,['square1','lug','lateen'][Math.floor(3*rnd())])
    }
  }
  // Use the actual labelled swatches. Grey has no second swatch.
  const family=(i+pass*2)%sailColors.length
  let shades=sailColors[family].filter(c=>c!==plan.paint.sail)
  if(!shades.length)shades=sailColors[0]
  plan.paint.sail=shades[Math.floor(rnd()*shades.length)]
}
function rigJob(card,i,split,seed){
  const base=compileCard(card,seed)
  const n=base.rig.masts.length
  if(!n)return {shots:[]}
  const rnd=random(seed*103+i)
  let focus,variants
  if(unified){
    const pair=trainingPair(card.id,n,seed,rnd)
    focus=pair.focus
    variants=pair.variants
    const m=base.rig.masts[focus]
    // Share the taller sail's clearance. Do not move the mast stations.
    m.h=Math.max(m.h,31,...variants.map(s=>s.startsWith('square')?15*Number(s.at(-1)):0))
  }else if(holdout){
    const rank=order.findIndex(x=>x.id===card.id)
    focus=Math.floor(rnd()*n)
    variants=[['gaff','lug','lateen'][rank%3],['square1','square2','square3','square4'][rank%4]]
    const m=base.rig.masts[focus]
    m.h=Math.max(31,m.h,15*(1+rank%4))
  }else{
    const pass=pairs.findIndex(row=>row[1]===seed)
    const aft=split==='train'?(i+pass)%3!==2:(i+pass)%2===0
    focus=n===1||aft?0:n===2||rnd()<.5?n-1:1+Math.floor(rnd()*(n-2))
    variants=['lateen',rnd()<.5?'square1':'square2']
  }
  const [plan,other]=variants.map(sail=>{
    const p=structuredClone(base)
    p.rig.masts[focus].sail=sail
    return applyConstraints({...p,loftVersion:2,endVersion:2,deckVersion:2,rigVersion:2,
      ornamentVersion:2,materialVersion:2})
  })
  const shots=[]
  const angles=unified&&rnd()<.5?[45,133,0,180]:[-53,-127,0,180]
  for(const [view,angle] of angles.entries()){
    const az=angle+(rnd()-.5)*(view<2?40:32)
    const el=view<2?-4+rnd()*10:2+rnd()*(unified?28:13)
    const format=['landscape','square','landscape','portrait'][Math.floor(rnd()*4)]
    for(const [variant,sail] of variants.entries()){
      const file='frames/'+[split,seed,card.id,view,sail].join('-')+'.jpg'
      const shot={file,id:card.id,seed,view,az,el,split,edited:true,format,focus,variant}
      if(saved.has(file)){
        const {boxes,...record}=JSON.parse(saved.get(file))
        if(!boxes||JSON.stringify(record)!==JSON.stringify({...shot,plan:variant?other:plan}))throw Error('Rig recipe changed: '+file)
        if(existsSync(join(out,file)))continue
      }
      shots.push(shot)
    }
  }
  return {plan,other,shots,randomSeed:seed*313+i,extra:true}
}
function job(card,i,split,seed){
  if(rig)return rigJob(card,i,split,seed)
  const rnd=random(seed*103+i)
  const plan=compileCard(card,seed)
  if(styled){
    const shots=styleJob(plan,card.id,split,seed,rnd)
    return ready(plan,shots,seed*313+i)
  }
  // edited marks assignment to the intervention, which may leave a field
  // unchanged after constraints. Train on the resulting plan in either case.
  const operation=assignments.get(seed)?.get(card.id)
  const edited=extra?varied||!!operation:split==='train'?seed===4583||seed===5381&&i%2===0:split!=='gallery'&&i%4===seed%4
  if(varied)varyRig(plan,card,i,seed,rnd)
  else if(operation)changeRig(plan,operation,rnd,split==='train')
  else if(edited){
    const count=plan.rig.masts.length
    const op=Math.floor(rnd()*5)
    if(op<2||!count)setCount(plan,!count?1:count===5||count>1&&rnd()<.5?count-1:count+1)
    else if(op===2)setSail(plan,['gaff','lug','square2','lateen','square1','square3'][Math.floor(rnd()*6)])
    else if(op===3)setOars(plan,plan.deck.oars?0:12)
    else setGuns(plan,plan.deck.guns?0:1)
  }
  if(!varied&&split!=='gallery'&&rnd()<.33)plan.paint.sail=['#a33930','#4c687a','#d9af5e','#ddd6bd','#f5ebe1'][Math.floor(rnd()*5)]
  const ref=split==='gallery'
  const shots=views.slice(0,ref?8:6).map((base,view)=>{
    const az=ref?base:base+(rnd()-.5)*(Math.abs(base)>75?16:34)
    const el=ref?(view===5?49:15):view===5?32+rnd()*24:4+rnd()*22
    const file='frames/'+[split,seed,card.id,view].join('-')+'.jpg'
    const format=ref?(view%2?'landscape':'square'):['square','landscape','portrait','square','landscape'][Math.floor(rnd()*5)]
    return {file,id:card.id,seed,view,az,el,split,edited,format}
  })
  return ready(plan,shots,seed*313+i)
}
function ready(plan,shots,randomSeed){
  const final=applyConstraints({...plan,loftVersion:2,endVersion:2,deckVersion:2,rigVersion:2,
    ornamentVersion:2,materialVersion:2})
  const pending=shots.filter(shot=>{
    if(!saved.has(shot.file))return true
    const {boxes,...record}=JSON.parse(saved.get(shot.file))
    if(JSON.stringify(record)!==JSON.stringify({...shot,plan:final}))
      throw Error('Frame recipe changed. Start a fresh dataset before continuing: '+shot.file)
    return !existsSync(join(out,shot.file))
  })
  return {plan:final,shots:pending,randomSeed,extra}
}

function setup({T,construct,destroy,random,stylize,createMaskPass}){
  const render=new T.WebGLRenderer({preserveDrawingBuffer:true,antialias:true})
  render.setSize(224,224)
  const context=render.getContext()
  const debug=context.getExtension('WEBGL_debug_renderer_info')
  const camera=new T.PerspectiveCamera(28,1,.08,2000)
  const scene=new T.Scene()
  const sun=new T.DirectionalLight('#fff0d8',2)
  const fill=new T.HemisphereLight('#ecf5ff','#a8a296',1.6)
  scene.add(sun,fill)
  const bg=document.createElement('canvas')
  bg.width=bg.height=224
  const ctx=bg.getContext('2d')
  const texture=new T.CanvasTexture(bg)
  texture.colorSpace=T.SRGBColorSpace
  scene.background=texture
  const styles=[['#7ab5e9','#c3dce6','#acd0df','#4383a0'],['#7bbae6','#dfefef','#699eba','#1d566d'],
    ['#5d9cc8','#eee3cf','#a8b7be','#557c96'],['#89b2d1','#bee1e8','#bddae6','#8cb7c9'],
    ['#859fc9','#ecb48c','#907a78','#24465a'],['#80878e','#aab6bd'],['#ecebe7','#fbf7f6']]
  const offshore=[['#4779a6','#d5e3f1','#8cc1db','#205d81'],['#527fcb','#cfe2fa','#7fbacb','#396986'],
    ['#6689ba','#add4e9','#577b98','#29485d'],['#9bc3dc','#daf3f8','#b5d4df','#819aaa']]
  function background(rnd,el,reference,extra){
    const style=extra?offshore[Math.floor(rnd()*offshore.length)]:styles[reference?0:Math.floor(rnd()*styles.length)]
    const horizon=Math.round(Math.max(0,112-224*(el/28)))
    const grad=ctx.createLinearGradient(0,0,0,224)
    if(style.length===2){
      grad.addColorStop(0,style[0])
      grad.addColorStop(1,style[1])
    }else{
      if(horizon){
        grad.addColorStop(0,style[0])
        grad.addColorStop((horizon-.5)/224,style[1])
      }
      grad.addColorStop(horizon/224,style[2])
      grad.addColorStop(1,style[3])
    }
    ctx.fillStyle=grad
    ctx.fillRect(0,0,224,224)
    if(style.length===4){
      for(let n=0;n<1200;n++){
        ctx.fillStyle=rnd()<.45?'#ebfaff22':'#20546615'
        ctx.fillRect(rnd()*224,horizon+rnd()*(224-horizon),2+rnd()*14,.2+rnd())
      }
    }
    texture.needsUpdate=true
  }
  // Fit to projected points instead of the box of the whole ship, including end-on views.
  function frame(samples,center,az,el,scale,sx,sy){
    const a=az*Math.PI/180,e=el*Math.PI/180
    const dir=new T.Vector3(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e))
    const right=new T.Vector3(Math.cos(a),0,-Math.sin(a))
    const up=new T.Vector3().crossVectors(dir,right)
    let left=Infinity,bottom=Infinity,top=-Infinity,maxX=-Infinity
    for(const point of samples){
      const x=point.dot(right),y=point.dot(up)
      left=Math.min(x,left);maxX=Math.max(maxX,x)
      bottom=Math.min(bottom,y);top=Math.max(top,y)
    }
    const pivot=center.clone().addScaledVector(right,(left+maxX)*.5).addScaledVector(up,(top+bottom)*.5)
    const x0=(left+maxX)*.5,y0=(top+bottom)*.5
    let dist=0
    const k=1/Math.tan(camera.fov*Math.PI/360)/scale
    for(const p of samples)dist=Math.max(dist,p.dot(dir)+k*Math.max(Math.abs(p.dot(right)-x0)/sx,Math.abs(p.dot(up)-y0)/sy))
    camera.position.copy(pivot).addScaledVector(dir,dist)
    camera.lookAt(pivot)
  }
  // Normalized left/top/right/bottom projection of each mast's mesh, in
  // plan order. Includes its platform, without a visibility/occlusion test.
  function mastBoxes({group,construction,plan}){
    const boxes=plan.rig.masts.map(()=>[1,1,0,0])
    const v=new T.Vector3()
    for(const span of construction.spans){
      if(span.part!=='Masts')continue
      const slot=Number(span.detail?.match(/^第 (\d+) 桅/)?.[1])-1
      const b=boxes[slot]
      if(!b)continue
      const geometry=group.getObjectByName(span.name).geometry
      for(let k=3*span.first;k<3*(span.first+span.count);k++){
        v.fromBufferAttribute(geometry.attributes.position,geometry.index.array[k]).project(camera)
        const x=.5+.5*v.x,y=.5-.5*v.y
        b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y)
        b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y)
      }
    }
    if(boxes.some(([l,t,r,b])=>l>=r||t>=b))throw Error('Incomplete mast geometry')
    return boxes.map(box=>box.map(x=>+x.toFixed(5)))
  }
  let prepare
  globalThis.shoot=async ({plan,other,shots,randomSeed,extra,masks})=>{
    const ships=[await construct(plan)]
    if(other)ships.push(await construct(other))
    const groups=ships.map(ship=>ship.group)
    const styling=shots[0].style&&stylize({T,group:groups[0],plan,style:shots[0].style,sun,fill,camera,ctx,texture})
    if(masks)prepare??=createMaskPass(T,render,scene,camera)
    const labels=masks&&ships.map(prepare)
    const bounds=new T.Box3()
    for(const item of groups)bounds.expandByObject(item,true)
    const center=bounds.getCenter(new T.Vector3())
    const samples=[]
    // SailForge models use world Y=0 for the water surface. Match it for
    // the additional views without incurring a full ocean simulation.
    if(extra)render.clippingPlanes=[new T.Plane(new T.Vector3(0,1,0),0)]
    for(const item of groups)for(const mesh of item.children){
      const pos=mesh.geometry.attributes.position
      const step=Math.ceil(pos.count/360)
      for(let i=0;i<pos.count;i+=step){
        if(!extra||pos.getY(i)>=0)samples.push(new T.Vector3().fromBufferAttribute(pos,i).sub(center))
      }
    }
    const images=[]
    for(const shot of shots){
      const {view,az,el,split,format,variant=0}=shot
      scene.add(groups[variant])
      const ref=split==='gallery'
      const rnd=random(randomSeed*11+view)
      if(styling)styling.light(shot,rnd)
      else{
        background(rnd,el,ref,extra)
        sun.position.set(rnd()*2-1,.8+rnd(),rnd()*2-.6)
        sun.intensity=(extra?2.3:1.1)+rnd()*1.8
        fill.intensity=(extra?1.7:1.2)+rnd()*1.2
      }
      const x=shot.px??(format==='portrait'?28:0),y=shot.py??(format==='landscape'?28:0)
      const coverage=shot.coverage??(ref ? .88 : other ? .81+rnd()*.126 : .71+rnd()*.234)
      frame(samples,center,az,el,coverage,1-x/112,1-y/112)
      let jpeg
      if(!masks||shot.verify){
        render.setClearColor(0x808080)
        render.setScissorTest(false)
        render.clear()
        render.setScissor(x,y,224-2*x,224-2*y)
        render.setScissorTest(true)
        render.render(scene,camera)
        jpeg=render.domElement.toDataURL('image/jpeg',.94).split(',')[1]
      }
      const mask=masks?labels[variant](x,y):undefined
      if(context.isContextLost())throw Error('WebGL context lost')
      images.push({jpeg,mask,
        boxes:other||styling&&plan.rig.masts.length?mastBoxes(ships[variant]):undefined})
      scene.remove(groups[variant])
    }
    styling?.release()
    for(const item of groups)destroy(item)
    return images
  }
  return debug&&context.getParameter(debug.UNMASKED_RENDERER_WEBGL)
}

const jobs=masks?replayJobs(out,cards):runs.flatMap(([split,seed])=>cards.map((card,i)=>({split,seed,i,card,params:job(card,i,split,seed)})))
if(!jobs.some(job=>job.params.shots.length)){
  if(masks)console.log('All requested contour masks already exist at the expected byte length.')
  else console.log('Already rendered this pass. Total frames in the index:',saved.size)
  process.exit(0)
}
const bundle=await build({stdin:{contents:`
  import * as T from 'three'
  import {construct,destroy} from './src/roles/build.js'
  import {random} from './src/mesh.js'
  import {stylize} from './tools/vision/render-style.mjs'
  import {createMaskPass} from './tools/vision/render-masks.mjs'
  globalThis.renderer=(${setup.toString()})({T,construct,destroy,random,stylize,createMaskPass})`,resolveDir:process.cwd()},
  bundle:true,write:false,format:'iife',target:'es2022'})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--force-high-performance-gpu']})
const start=Date.now()
let n=0
const queue=jobs.values()
async function worker(){
  const page=await browser.newPage()
  await page.route('**/*',r=>r.abort())
  page.on('pageerror',e=>console.error(e))
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  console.log(await page.evaluate(()=>globalThis.renderer))
  for(const {split,seed,i,card,params,dir} of queue){
    if(!params.shots.length)continue
    const images=await page.evaluate(cfg=>globalThis.shoot(cfg),params)
    for(const [j,shot] of params.shots.entries()){
      if(masks){
        writeMask(out,dir,shot,images[j])
        n++
        continue
      }
      writeFileSync(join(out,shot.file),Buffer.from(images[j].jpeg,'base64'))
      if(!saved.has(shot.file))appendFileSync(index,JSON.stringify({...shot,plan:shot.variant?params.other:params.plan,boxes:images[j].boxes})+'\n')
      n++
    }
    if(i%16===0||i===cards.length-1)console.log(split,seed,card.id,n,((Date.now()-start)/1000).toFixed(1)+'s')
  }
}
try{
  await Promise.all(Array.from({length:masks?3:rig||varied||styled?2:1},worker))
  if(masks)console.log(replayStats())
  console.log('Rendered',n,'frames in',((Date.now()-start)/1000).toFixed(1)+'s')
}finally{await browser.close()}
