// Run against the built atlas. Exercise the public UI and actual downloaded
// GLBs, including the position stream shared by the full and bare builds.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {PNG} from 'pngjs'

const base='http://127.0.0.1:'+(process.env.PORT||5198)+'/'
const endsOnly=process.argv.includes('--ends')
const decksOnly=process.argv.includes('--decks')
const rigOnly=process.argv.includes('--rig')
const ornamentsOnly=process.argv.includes('--ornaments')
const materialsOnly=process.argv.includes('--materials')
const out='research/loft/'+(materialsOnly?'materials':ornamentsOnly?'ornaments':rigOnly?'rig':decksOnly?'decks':endsOnly?'ends':'v2')
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--force-high-performance-gpu']})
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:920},acceptDownloads:true,serviceWorkers:'block'})
  const errors=[]
  await ctx.route('**/*',route=>{
    const url=route.request().url()
    if(url.startsWith(base))return route.continue()
    errors.push(url)
    return route.abort()
  })
  const page=await ctx.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(60000)
  async function current(version,bare,button,raw=false,model=3,seed=311,ends=1,decks=1,rig=1,ornaments=1){
    if(button)await page.click('#'+button)
    await page.waitForSelector('#error:not(:empty), #brief[aria-busy="false"] #generate:enabled')
    assert.equal(await page.textContent('#error'),'')
    for(const id of ['loftV'+version,bare?'bareHull':'fullShip',raw?'viewRaw':'viewFinal','modelV'+model]){
      assert.equal(await page.getAttribute('#'+id,'aria-pressed'),'true',id)
    }
    for(const n of [1,2]){
      assert.equal(await page.getAttribute('#endsV'+n,'aria-pressed'),String(n===ends))
      assert.equal(await page.getAttribute('#decksV'+n,'aria-pressed'),String(n===decks))
      assert.equal(await page.getAttribute('#rigV'+n,'aria-pressed'),String(n===rig))
      assert.equal(await page.getAttribute('#ornamentsV'+n,'aria-pressed'),String(n===ornaments))
      assert.equal(await page.isDisabled('#decksV'+n),bare)
    }
    const params=new URL(page.url()).searchParams
    assert.equal(params.get('loft'),version===2?'v2':null)
    assert.equal(params.get('ends'),ends===2?'v2':null)
    assert.equal(params.get('decks'),decks===2?'v2':null)
    assert.equal(params.get('rig'),rig===2?'v2':null)
    assert.equal(params.get('ornaments'),ornaments===2?'v2':null)
    assert.equal(params.get('bare'),bare?'1':null)
    const data=JSON.parse(decodeURIComponent((await page.getAttribute('#trialRecipe','href')).split(',')[1]))
    assert.equal(data.version,model)
    if(seed!==null)assert.equal(data.seed,seed)
    assert.equal(String(data.seed),params.get('seed'))
    assert.equal(data.seed,data.raw.seed)
    assert.equal(data.seed,data.plan.seed)
    assert.equal(!!data.bareHull,bare)
    for(const p of [data.plan,data.raw]){
      assert.equal(p.loftVersion,version===2?2:undefined)
      assert.equal(p.endVersion,ends===2?2:undefined)
      assert.equal(p.deckVersion,decks===2?2:undefined)
      assert.equal(p.rigVersion,rig===2?2:undefined)
      assert.equal(p.ornamentVersion,ornaments===2?2:undefined)
    }
    assert.equal((await page.getAttribute('#trialRecipe','download')).includes('-ends2'),ends===2)
    assert.equal((await page.getAttribute('#trialRecipe','download')).includes('-decks2'),decks===2)
    assert.equal((await page.getAttribute('#trialRecipe','download')).includes('-rig2'),rig===2)
    assert.equal((await page.getAttribute('#trialRecipe','download')).includes('-ornaments2'),ornaments===2)
    return data
  }
  function stripView(data){
    const neutral=structuredClone(data)
    delete neutral.bareHull
    delete neutral.raw.loftVersion
    delete neutral.plan.loftVersion
    delete neutral.raw.endVersion
    delete neutral.plan.endVersion
    delete neutral.raw.deckVersion
    delete neutral.plan.deckVersion
    delete neutral.raw.rigVersion
    delete neutral.plan.rigVersion
    delete neutral.raw.ornamentVersion
    delete neutral.plan.ornamentVersion
    for(const p of [neutral.raw,neutral.plan]){
      delete p.materialVersion
      delete p.finish
    }
    return neutral
  }
  async function download(data,raw=false){
    const expected=raw?data.raw:data.plan
    const bare=!!data.bareHull
    const [download]=await Promise.all([page.waitForEvent('download'),page.click('#export')])
    const suffix=(expected.loftVersion===2?'-cvae2':'')+(expected.endVersion===2?'-ends2':'')+
      (expected.deckVersion===2?'-decks2':'')+(expected.rigVersion===2?'-rig2':'')+
      (expected.ornamentVersion===2?'-ornaments2':'')+(expected.materialVersion===2?'-materials2':'')+
      (bare?'-bare':'')+(raw?'-raw':'')
    assert.equal(download.suggestedFilename(),'mlp-v3'+suffix+'-311.glb')
    const bytes=readFileSync(await download.path())
    assert.equal(bytes.toString('ascii',0,4),'glTF')
    const len=bytes.readUInt32LE(12)
    const doc=JSON.parse(bytes.toString('utf8',20,20+len))
    const meta=doc.nodes.find(n=>n.extras?.pelagos).extras
    assert.equal(!!meta.bareHull,bare)
    assert.deepEqual(meta.pelagos,expected)
    const names=doc.animations?.map(c=>c.name)??[]
    if(bare){
      assert.deepEqual(names,[])
      assert(doc.nodes.every(n=>n.mesh==null||n.name.startsWith('Hull')))
    }else{
      for(const clip of ['SailWind','RaiseSails','LowerSails'])assert(names.includes(clip),clip)
      if(expected.deck.oars)assert(names.includes('Rowing'))
    }
    await download.delete()
    function positions(primitive){
      const pos=doc.accessors[primitive.attributes.POSITION]
      assert.equal(pos.componentType,5126)
      assert.equal(pos.type,'VEC3')
      const view=doc.bufferViews[pos.bufferView]
      assert.equal(view.byteStride??12,12)
      const offset=len+28+(view.byteOffset??0)+(pos.byteOffset??0)
      return bytes.subarray(offset,offset+pos.count*12)
    }
    const node=doc.nodes.find(n=>/^Hull.*hull$/i.test(n.name))
    const skin=positions(doc.meshes[node.mesh].primitives[0])
    if(!decksOnly&&!rigOnly&&!ornamentsOnly&&!materialsOnly)return skin
    // Compare vertex data independently of the version stamp in the GLB extras.
    const geometry=createHash('sha256')
    for(const mesh of doc.meshes)for(const p of mesh.primitives)geometry.update(positions(p))
    const result={skin,positions:geometry.digest('hex')}
    if(materialsOnly){
      const images=createHash('sha256')
      assert(doc.images?.length,'Missing textures')
      for(const img of doc.images){
        assert(!img.uri,'External or URI texture without embedded GLB bufferView')
        const v=doc.bufferViews[img.bufferView],pos=len+28+(v.byteOffset??0)
        images.update(bytes.subarray(pos,pos+v.byteLength))
      }
      result.textureHash=images.digest('hex')
    }
    if((rigOnly||ornamentsOnly)&&!bare){
      for(const part of ['Masts','Square sails','Standing rigging','Quarterdeck','Forecastle']){
        const meshes=doc.nodes.filter(n=>n.name?.startsWith(part+' / '))
        assert(meshes.length,part+' missing from export')
        const hash=createHash('sha256')
        for(const n of meshes)for(const p of doc.meshes[n.mesh].primitives)hash.update(positions(p))
        result[part]=hash.digest('hex')
      }
    }
    return result
  }
  async function checkWidths(open){
    for(const width of (rigOnly||ornamentsOnly||materialsOnly?[1280,1000,946,851,720,520,410,390,356,320]:[946,390,320])){
      await page.setViewportSize({width,height:844})
      const bar=page.locator('#studioBar')
      assert(await bar.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Controls overflow at '+width)
      const tops=await page.locator('#loftControls button').evaluateAll(buttons=>
        buttons.map(b=>b.getBoundingClientRect().top))
      const narrow=(await bar.boundingBox()).width<=550
      assert.equal(new Set(tops).size,narrow?2:1,'Unexpected number of rows at '+width)
      assert(await page.locator('#caption').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Caption overflow at '+width)
      if(materialsOnly)assert(await page.locator('#surface').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Slider overflow at '+width)
      if(width===390){
        await open()
        await page.screenshot({path:out+'/mobile-ui.png'})
      }
    }
  }
  const frame=async()=>{
    const {x,y,width,height}=await page.locator('#framing').boundingBox()
    return page.screenshot({clip:{x:x+4,y:y+4,width:width-8,height:height-8}})
  }
  function imageChange(a,b){
    const left=PNG.sync.read(a),right=PNG.sync.read(b)
    assert.equal(left.width,right.width)
    assert.equal(left.height,right.height)
    let changed=0
    for(let i=0;i<left.data.length;i+=4){
      for(let k=i;k<i+3;k++)if(Math.abs(left.data[k]-right.data[k])>4){changed++;break}
    }
    return changed/(left.width*left.height)
  }
  async function checkMaterials(){
    const name='西班牙盖伦',draft='准备换成红色帆布'
    const params='?mode=mlp&model=v3&loft=v2&ends=v2&decks=v2&rig=v2&ornaments=v2&seed=311&prompt='+encodeURIComponent(name)
    const defaults={age:52,craft:72,care:46}
    const open=async(id,finish=defaults,bare=false,raw=false)=>{
      const data=await current(2,bare,id,raw,3,311,2,2,2,2)
      const v=finish?2:1,query=new URL(page.url()).searchParams
      assert.equal(await page.getAttribute('#materialsV'+v,'aria-pressed'),'true')
      assert.equal(await page.isVisible('#finishControls'),!!finish)
      assert.equal(query.get('materials'),finish?'v2':null)
      for(const key of Object.keys(defaults)){
        assert.equal(query.get(key),finish?String(finish[key]):null)
        if(finish){
          assert.equal(await page.inputValue('#'+key),String(finish[key]))
          assert.equal(await page.textContent('output[for="'+key+'"]'),String(finish[key]))
        }
      }
      for(const plan of [data.plan,data.raw]){
        assert.equal(plan.materialVersion,finish?2:undefined)
        assert.deepEqual(plan.finish,finish||undefined)
      }
      assert.equal((await page.getAttribute('#trialRecipe','download')).includes('-materials2'),!!finish)
      return data
    }
    await page.goto(base+params)
    const legacy=await open(null,null),before=await download(legacy)
    const framing=await page.locator('#framing').boundingBox()
    const fresh=await open('materialsV2')
    const after=await download(fresh)
    assert.deepEqual(stripView(fresh),stripView(legacy))
    assert.equal(after.positions,before.positions,'Materials moved geometry')
    assert.notEqual(after.textureHash,before.textureHash,'GLB texture content unchanged')
    assert.deepEqual(await page.locator('#framing').boundingBox(),framing)
    await page.screenshot({path:out+'/full-ui.png'})
    await page.click('button[data-focus=side]')
    await open()
    await page.screenshot({path:out+'/side-ui.png'})
    await page.fill('#prompt',draft)
    await page.mouse.move(410,410)
    await page.mouse.wheel(0,-150)
    await page.waitForTimeout(450)
    const zoomed=await frame()
    // A held drag must update the readout but not commit to the recipe.
    const {x,y,width,height}=await page.locator('#age').boundingBox()
    await page.mouse.move(x+width*.52,y+height/2)
    await page.mouse.down()
    await page.mouse.move(x+width-2,y+height/2,{steps:8})
    await page.waitForTimeout(210)
    assert.equal(await page.textContent('output[for=age]'),'100')
    assert.equal(new URL(page.url()).searchParams.get('age'),'52')
    assert(await page.isDisabled('#export'))
    await page.mouse.up()
    await open(null,{...defaults,age:100})
    const worn={age:100,craft:0,care:0}
    await page.locator('#craft').press('Home')
    await page.locator('#care').press('Home')
    const custom=await open(null,worn)
    assert.equal(await page.inputValue('#prompt'),draft)
    assert.equal(await page.textContent('#description'),name)
    assert.deepEqual(stripView(custom),stripView(fresh))
    const wornGLB=await download(custom)
    assert.equal(wornGLB.positions,after.positions)
    assert.notEqual(wornGLB.textureHash,after.textureHash)
    await page.screenshot({path:out+'/worn-ui.png'})
    const delta=imageChange(zoomed,await frame())
    assert(delta>.01,'Changes did not visibly affect the zoomed view: '+delta)
    assert.deepEqual(await open('materialsV1',null),legacy)
    assert.deepEqual(await open('materialsV2',worn),custom)
    assert.deepEqual(await open('finishReset'),fresh)
    let restored=1
    for(let i=0;i<6&&restored>.001;i++)restored=imageChange(zoomed,await frame())
    assert(restored<=.001,'Restoring the finish changed the camera or material: '+restored)
    console.log('Changed fractions worn / restored',delta,restored)
    await page.locator('#care').press('End')
    const cared={...defaults,care:100}
    const kept=await open(null,cared)
    await page.reload()
    assert.deepEqual(await open(null,cared),kept)
    assert.equal(new URL(page.url()).searchParams.get('focus'),'side')
    assert.deepEqual(await open('viewRaw',cared,false,true),kept)
    assert.deepEqual(await open('viewFinal',cared),kept)
    assert.equal((await download(await open('inspectDeck',cared))).positions,after.positions)
    const bare=await download(await open('bareHull',cared,true))
    const bareLegacy=await download(await open('materialsV1',null,true))
    assert.equal(bare.positions,bareLegacy.positions)
    assert.notEqual(bare.textureHash,bareLegacy.textureHash)
    await open('materialsV2',cared,true)
    await open('fullShip',cared)
    await page.goto(base+params+'&materials=v2&age=102&craft=-3&care=oops')
    await open(null,{age:100,craft:0,care:46})
    await open('finishReset')
    await checkWidths(async()=>{
      await page.locator('#finishControls').scrollIntoViewIfNeeded()
      await page.locator('#care').press('End')
      await open(null,cared)
    })
    await page.click('#atlasMode')
    await page.waitForSelector('#details:enabled')
    assert(!await page.isVisible('#surface'))
    for(const key of ['materials',...Object.keys(defaults)])assert(!new URL(page.url()).searchParams.has(key))
    assert.deepEqual(await open('mlpMode',cared),kept)
    // If the local encoder fails on first load, no ship exists to refinish.
    await page.route('**/runtime/transformers.min.js',route=>route.abort())
    await page.reload()
    await page.waitForSelector('#error:not(:empty)')
    assert.match(await page.textContent('#error'),/BGE/)
    for(const id of [...Object.keys(defaults),'finishReset','export'])assert(await page.isDisabled('#'+id),id)
    assert.deepEqual(errors,[])
    console.log('Materials passed. Checked visible changes, geometry, embedded maps, animations, range input, zoom, focus, reload, raw, draft, inspection, bare, atlas and mobile.')
  }
  async function checkOrnaments(){
    const name='西班牙盖伦'
    const open=(id,version=2,bare=false,raw=false)=>current(2,bare,id,raw,3,311,2,2,2,version)
    await page.goto(base+'?mode=mlp&model=v3&loft=v2&ends=v2&decks=v2&rig=v2&seed=311&prompt='+encodeURIComponent(name))
    const original=await open(null,1)
    const before=await download(original)
    const originalBare=await download(await open('bareHull',1,true))
    assert(!await page.isVisible('#focusControls'))
    assert.deepEqual(await open('ornamentsV1',1),original)
    const draft='尚未提交的雕刻调整'
    await page.fill('#prompt',draft)
    const next=await open('ornamentsV2')
    assert.deepEqual(stripView(next),stripView(original))
    assert.equal(await page.inputValue('#prompt'),draft)
    assert.equal(await page.textContent('#description'),name)
    const after=await download(next)
    assert(before.skin.equals(after.skin),'Ornaments changed the hull skin')
    for(const key of ['Masts','Square sails','Standing rigging','Quarterdeck','Forecastle'])
      assert.equal(before[key],after[key],key+' changed with ornaments')
    assert.notEqual(before.positions,after.positions,'Ornaments did not affect the exported ship')
    assert.deepEqual(await open('viewRaw',2,false,true),next)
    assert.deepEqual(await open('viewFinal'),next)
    await page.reload()
    assert.deepEqual(await open(),next)
    await page.screenshot({path:out+'/full-ui.png'})
    const pose=()=>new URL(page.url()).searchParams.get('focus')
    const focus=async key=>{
      const sel='button[data-focus="'+key+'"]'
      await page.click(sel)
      await page.waitForSelector(sel+'[aria-pressed=true]')
      assert.equal(pose(),key)
    }
    const shots=new Set()
    for(const key of ['bow','stern','side']){
      await focus(key)
      await page.screenshot({path:out+'/'+key+'-ui.png'})
      shots.add(createHash('sha256').update(await frame()).digest('hex'))
    }
    assert.equal(shots.size,3,'Camera did not move between detail angles')
    await page.reload()
    assert.deepEqual(await open(),next)
    assert.equal(pose(),'side')
    const side=await frame()
    await page.mouse.move(410,410)
    await page.mouse.wheel(0,-150)
    await page.waitForTimeout(450)
    const zoomed=await frame()
    assert(imageChange(zoomed,side)>.05,'Zoom must visibly change the framing')
    assert.deepEqual(await open('ornamentsV1',1),original)
    assert.equal(pose(),'side')
    assert.deepEqual(await open('ornamentsV2'),next)
    assert.equal(pose(),'side')
    // Compare visible pixels, allowing minor rasterization differences at
    // triangle edges. Wait for the compositor to display the restored model.
    let delta=1
    for(let i=0;i<6&&delta>.001;i++)delta=imageChange(zoomed,await frame())
    assert(delta<=.001,'Changing the ornaments moved the close-up camera: '+delta)
    console.log('Changed fraction after restoring zoomed view:',delta)
    assert.equal((await download(next)).positions,after.positions,'Close-up changed the exported ship')
    assert.deepEqual(await open('reset'),next)
    assert.equal(pose(),null)
    assert.equal((await download(next)).positions,after.positions,'Reset did not restore the full ship')
    await focus('bow')
    assert.deepEqual(await open('rigV2'),next)
    assert.equal(pose(),null)
    await focus('stern')
    assert.deepEqual(await open('inspectDeck'),next)
    assert.equal(pose(),null)
    assert(!await page.isVisible('#focusControls'))
    assert.equal((await download(next)).positions,after.positions,'Inspection changed the exported ship')
    assert.deepEqual(await open('inspectDeck'),next)
    await focus('bow')
    const bare=await download(await open('bareHull',2,true))
    assert.equal(pose(),null)
    assert.equal(bare.positions,originalBare.positions,'Bare geometry changed with ornaments')
    assert.deepEqual(await open('ornamentsV1',1),original)
    assert.equal((await download(original)).positions,before.positions,'Original model was not restored')
    await checkWidths(async()=>{
      assert.deepEqual(await open('ornamentsV2'),next)
      await focus('stern')
    })
    await page.click('#atlasMode')
    await page.waitForSelector('#details:enabled')
    assert(!await page.isVisible('#focusControls'))
    assert(!new URL(page.url()).searchParams.has('ornaments'))
    assert.equal(pose(),null)
    assert.deepEqual(await open('mlpMode'),next)
    assert.equal(pose(),'stern')
    assert.deepEqual(errors,[])
    console.log('Ornament comparison passed. Checked geometry, GLB metadata and clips, UI, focus, zoom, reload, raw, draft, inspection, bare hull, atlas and mobile.')
  }
  async function checkRig(){
    const name='西班牙盖伦'
    const open=(id,rig=2,bare=false,decks=2,ends=2,version=2,raw=false)=>current(version,bare,id,raw,3,311,ends,decks,rig)
    await page.goto(base+'?mode=mlp&model=v3&loft=v2&ends=v2&decks=v2&seed=311&prompt='+encodeURIComponent(name))
    const original=await open(null,1)
    const before=await download(original)
    const bareBefore=await download(await open('bareHull',1,true))
    assert.deepEqual(await open('rigV1',1),original)
    const draft='改成红白条纹帆'
    await page.fill('#prompt',draft)
    const next=await open('rigV2')
    assert.deepEqual(stripView(next),stripView(original))
    assert.equal(await page.inputValue('#prompt'),draft)
    assert.equal(await page.textContent('#description'),name)
    const after=await download(next)
    assert(before.skin.equals(after.skin),'Rig changed the outer shell')
    for(const key of ['Quarterdeck','Forecastle'])assert.equal(before[key],after[key],key+' changed')
    for(const key of ['Masts','Square sails','Standing rigging'])assert.notEqual(before[key],after[key],key+' unchanged')
    await open('decksV1',2,false,1)
    await open('endsV1',2,false,1,1)
    await open('loftV1',2,false,1,1,1)
    await open('loftV2',2,false,1,1)
    await open('endsV2',2,false,1)
    assert.deepEqual(await open('decksV2'),next)
    assert.deepEqual(await open('viewRaw',2,false,2,2,2,true),next)
    assert.deepEqual(await open('viewFinal'),next)
    assert.equal(await page.inputValue('#prompt'),draft)
    await page.reload()
    assert.deepEqual(await open(),next)
    await page.screenshot({path:out+'/full-ui.png'})
    assert.deepEqual(await open('inspectDeck'),next)
    assert.equal(new URL(page.url()).searchParams.get('inspect'),'deck')
    assert.equal((await download(next)).positions,after.positions,'Inspection changed the exported rig')
    assert.deepEqual(await open('rigV2'),next)
    assert(!new URL(page.url()).searchParams.has('inspect'))
    const bareAfter=await download(await open('bareHull',2,true))
    assert.equal(bareAfter.positions,bareBefore.positions,'Rig switch changed bare mesh')
    const restored=await open('rigV1',1)
    assert.deepEqual(restored,original)
    assert.equal((await download(restored)).positions,before.positions)
    await checkWidths(async()=>assert.deepEqual(await open('rigV2'),next))
    await page.click('#atlasMode')
    await page.waitForSelector('#details:enabled')
    assert(!await page.isVisible('#loftControls'))
    assert(!new URL(page.url()).searchParams.has('rig'))
    assert.deepEqual(await open('mlpMode'),next)
    assert.deepEqual(errors,[])
    console.log('Rig comparison passed. Masts, square sails and standing rigging changed. Hull and castles matched.',
      'Checked export animations, inspection, bare mode, restore, switches, draft, reload, JSON, atlas and mobile layout.')
  }
  async function checkDecks(){
    const name='维京长船'
    const open=(id,decks=2,bare=false,ends=2,version=2,raw=false)=>current(version,bare,id,raw,3,311,ends,decks)
    await page.goto(base+'?mode=mlp&model=v3&loft=v2&ends=v2&seed=311&prompt='+encodeURIComponent(name))
    const original=await open(null,1)
    const before=await download(original)
    const standardBare=await download(await open('bareHull',1,true))
    assert.deepEqual(await open('fullShip',1),original)
    const draft='在甲板放两只小艇，保留原帆装'
    await page.fill('#prompt',draft)
    const next=await open('decksV2')
    assert.deepEqual(stripView(next),stripView(original))
    assert.equal(await page.inputValue('#prompt'),draft)
    assert.equal(await page.textContent('#description'),name)
    const after=await download(next)
    assert(before.skin.equals(after.skin),'Deck choice changed the outer shell')
    assert.notEqual(before.positions,after.positions,'Deck choice did not alter the complete ship')
    assert.deepEqual(await open('viewRaw',2,false,2,2,true),next)
    assert.deepEqual(await open('viewFinal'),next)
    await open('endsV1',2,false,1)
    await open('loftV1',2,false,1,1)
    await open('endsV2',2,false,2,1)
    assert.deepEqual(await open('loftV2'),next)
    assert.equal(await page.inputValue('#prompt'),draft)
    await page.reload()
    assert.deepEqual(await open(),next)
    await page.screenshot({path:out+'/full-ui.png'})
    assert.deepEqual(await open('inspectDeck'),next)
    assert.equal(new URL(page.url()).searchParams.get('inspect'),'deck')
    await page.reload()
    assert.deepEqual(await open(),next)
    assert.equal(await page.textContent('#inspectDeck'),'恢复帆装')
    assert.equal((await download(next)).positions,after.positions,'Inspection changed the exported ship')
    await page.screenshot({path:out+'/inspect-ui.png'})
    assert.deepEqual(await open('decksV1',1),original)
    assert.deepEqual(await open('decksV2'),next)
    assert.equal(new URL(page.url()).searchParams.get('inspect'),'deck')
    await open('inspectDeck')
    assert(!new URL(page.url()).searchParams.has('inspect'))
    const nextBare=await download(await open('bareHull',2,true))
    assert(!await page.isVisible('#inspectDeck'))
    assert(nextBare.skin.equals(after.skin))
    assert.equal(nextBare.positions,standardBare.positions,'Bare geometry changed with deck version')
    assert.deepEqual(await open('fullShip'),next)
    const restored=await open('decksV1',1)
    assert.deepEqual(restored,original)
    assert.equal((await download(restored)).positions,before.positions)
    await checkWidths(async()=>assert.deepEqual(await open('decksV2'),next))
    await page.click('#atlasMode')
    await page.waitForSelector('#details:enabled')
    assert(!await page.isVisible('#loftControls'))
    assert(!new URL(page.url()).searchParams.has('decks'))
    assert(!await page.isVisible('#inspectDeck'))
    assert.deepEqual(await open('mlpMode'),next)
    assert.deepEqual(errors,[])
    console.log('Deck comparison passed. The same plan and shell yielded different outfitted ships and identical bare hulls.',
      'Checked deck inspection, complete GLB, legacy restore, CVAE and ends switches, draft, reload, JSON, GLB metadata, animations, atlas and mobile layout.')
  }
  async function checkEnds(){
    const name='维京长船'
    const open=(id,bare=true,version=2,raw=false)=>current(version,bare,id,raw,3,311,2)
    await page.goto(base+'?mode=mlp&model=v3&loft=v2&bare=1&seed=311&prompt='+encodeURIComponent(name))
    const prior=await current(2,true)
    const skin=await download(prior)
    const draft='更换船帆，保留其他部件'
    await page.fill('#prompt',draft)
    const next=await open('endsV2')
    const reference=stripView(prior)
    assert.deepEqual(stripView(next),reference)
    assert.equal(await page.inputValue('#prompt'),draft)
    assert.equal(await page.textContent('#description'),name)
    const revised=await download(next)
    assert(!revised.equals(skin),'The new ends did not change the GLB hull')
    assert.deepEqual(stripView(await open('loftV1',true,1)),reference)
    assert.deepEqual(await open('loftV2'),next)
    assert.deepEqual(await open('viewRaw',true,2,true),next)
    assert.deepEqual(await open('viewFinal'),next)
    assert.equal(await page.inputValue('#prompt'),draft)
    await page.reload()
    assert.deepEqual(await open(),next)
    assert.equal(await page.inputValue('#prompt'),name)
    await page.screenshot({path:out+'/bare-ui.png'})
    const full=await open('fullShip',false)
    assert.deepEqual(stripView(full),reference)
    assert((await download(full)).equals(revised),'New ends differ between full and bare hulls')
    await page.screenshot({path:out+'/full-ui.png'})
    assert((await download(await current(2,false,'endsV1'))).equals(skin),'Original ends failed to restore')
    await current(2,true,'bareHull')
    await checkWidths(async()=>assert.deepEqual(await open('endsV2'),next))
    await page.click('#atlasMode')
    await page.waitForSelector('#details:enabled')
    assert(!await page.isVisible('#loftControls'))
    assert(!new URL(page.url()).searchParams.has('ends'))
    assert.deepEqual(await open('mlpMode'),next)
    assert.deepEqual(errors,[])
    console.log('Ends UI passed. Same prediction, different hulls. Old and new full/bare GLBs agree.',
      'Checked CVAE switches, draft, reload, JSON, GLB metadata, animations, atlas and mobile layout.')
  }
  async function checkLoft(){
    await page.goto(base+'?mode=mlp&model=v3&loft=v2&bare=1&seed=311')
    const v2=await current(2,true)
    const reference=stripView(v2)
    const v2Skin=await download(v2)
    await page.screenshot({path:out+'/bare-ui.png'})
    const original=await page.inputValue('#prompt')
    const unsent='尚未提交的新设计，白帆单桅'
    await page.fill('#prompt',unsent)
    const v1=await current(1,true,'loftV1')
    assert.deepEqual(stripView(v1),reference)
    assert.equal(await page.inputValue('#prompt'),unsent)
    assert.equal(await page.textContent('#description'),original)
    const v1Skin=await download(v1)
    assert.equal(v2Skin.length,v1Skin.length)
    assert(!v2Skin.equals(v1Skin),'Hull vertices were unchanged across CVAE versions')
    const complete=await current(1,false,'fullShip')
    assert.deepEqual(complete,reference)
    assert((await download(complete)).equals(v1Skin),'V1 full and bare outer skin differ')
    const upgrade=await current(2,false,'loftV2')
    assert.deepEqual(stripView(upgrade),reference)
    assert((await download(upgrade)).equals(v2Skin),'V2 full and bare outer skin differ')
    await page.fill('#prompt',original)
    await page.screenshot({path:out+'/full-ui.png'})
    const raw=await current(2,false,'viewRaw',true)
    assert.deepEqual(raw,upgrade)
    const rawBare=await current(2,true,'bareHull',true)
    assert.deepEqual(rawBare,v2)
    await download(rawBare,true)
    await current(2,true,'modelV2',true,2)
    assert.deepEqual(await current(2,true,'modelV3',true),v2)
    await page.setViewportSize({width:390,height:844})
    await current(2,true,'viewFinal')
    await page.locator('aside').evaluate(el=>el.scrollTo(0,0))
    for(const selector of ['#studioBar','aside'])assert(await page.locator(selector).evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    await page.screenshot({path:out+'/mobile-ui.png'})
    await page.click('#atlasMode')
    await page.waitForSelector('#details:enabled')
    assert(!await page.isVisible('#loftControls'))
    const params=new URL(page.url()).searchParams
    assert(!params.has('loft')&&!params.has('bare'))
    assert.deepEqual(await current(2,true,'mlpMode'),v2)
    const shuffle=()=>current(2,true,'shuffle',false,3,null)
    let changed=await shuffle()
    if(changed.seed===v2.seed)changed=await shuffle()
    assert.notEqual(changed.seed,v2.seed)
    assert.notDeepEqual(changed.plan.hull,v2.plan.hull)
    const again=(v,bare,id)=>current(v,bare,id,false,3,changed.seed)
    assert.deepEqual(stripView(await again(1,true,'loftV1')),stripView(changed))
    assert.deepEqual(await again(1,false,'fullShip'),stripView(changed))
    await again(2,false,'loftV2')
    assert.deepEqual(await again(2,true,'bareHull'),changed)
    console.log('Returning from the atlas and toggling after shuffle passed. Seed',changed.seed)
    assert.deepEqual(errors,[])
    console.log('UI passed. V1 and V2 differ. Each full / bare pair has identical hull vertices.',
      v2Skin.length/12,'vertices. Checked recipe, GLB extras, animation, seeds and mobile layout.')
  }
  await (materialsOnly?checkMaterials():ornamentsOnly?checkOrnaments():rigOnly?checkRig():decksOnly?checkDecks():endsOnly?checkEnds():checkLoft())
}finally{await browser.close()}
