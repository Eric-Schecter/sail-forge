import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {validateBytes} from 'gltf-validator'
import {cards as templates,compileCard} from '../../src/roles/archetypes/catalog.js'
import {notebook,subject} from '../../src/roles/notebook.js'
import {defaultFinish} from '../../src/roles/schema.js'

const origin='http://127.0.0.1:'+(process.env.PORT||5199)
const expanded=process.argv.includes('--new')
const out=process.argv.includes('--fusion')?'research/vision/multimodal/ui':expanded?'research/mlp/v4/main-new':'research/mlp/v4/main'
mkdirSync(out,{recursive:true})
const blocked=[],errors=[],requests=[],results=[]
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--force-high-performance-gpu']})
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:920},acceptDownloads:true,
    serviceWorkers:'block',reducedMotion:'reduce'})
  await ctx.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin&&!url.pathname.startsWith('/api/')&&['GET','HEAD'].includes(route.request().method())){
      requests.push(url.pathname)
      return route.continue()
    }
    blocked.push(url.origin+url.pathname)
    return route.abort()
  })
  await ctx.routeWebSocket('**/*',ws=>{
    if(ws.url().startsWith(origin.replace('http:','ws:')+'/'))return ws.connectToServer()
    blocked.push(new URL(ws.url()).origin)
    return ws.close()
  })
  const page=await ctx.newPage()
  page.setDefaultTimeout(45000)
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('本地向量模型不可用'))console.log(m.text().slice(0,310))})
  page.on('pageerror',e=>errors.push(e.message))
  const shot=name=>page.screenshot({path:out+'/'+name+'.png'})
  const cards=page.locator('#lineup [data-card]')
  const plan=()=>page.evaluate(()=>window.shipQA.ship.plan)
  try{
    await page.goto(origin+'/?qa')
    await page.waitForFunction(()=>window.shipQA&&!document.body.hasAttribute('data-opening'))
    assert.equal(await page.locator('html[data-retrieval][data-text-only]').count(),1)
    assert.equal(await page.locator('html[data-design-api]').count(),0)
    assert.equal(await cards.count(),0)
    assert(await page.isDisabled('#go'))
    await shot('empty')
    await page.press('#prompt','Enter')
    assert.equal(await page.inputValue('#prompt'),'')
    await page.keyboard.insertText(' ')
    assert(await page.isDisabled('#go'))
    await page.press('#prompt','Enter')
    await page.waitForTimeout(100)
    assert.equal(await page.inputValue('#prompt'),' ')
    assert.equal(await cards.count(),0)
    assert(!requests.some(path=>/vision|dinov2|bge-small|ship-mlp|index-vectors|ort-wasm/i.test(path)))
    // Text-only sessions should make no DINOv2 or vision index request.
    // Attaching a local photo must not send it to any endpoint.
    async function checkInput(){
      assert(await page.isVisible('#briefMore'))
      for(const id of ['#ref','#photo','#drop','#sample'])assert(!await page.isVisible(id),id)
      assert(!requests.some(path=>/vision|dinov2/i.test(path)))
      const placeholder=await page.getAttribute('#prompt','placeholder')
      async function checkPhotoHints(){
        assert(!await page.isVisible('#recognition'))
        assert.equal((await page.textContent('#recognition')).trim(),'')
        assert.equal(await page.locator('#prompt').evaluate(field=>field.placeholder),'')
        for(const id of ['#enlarge','#remove','#go'])assert(!await page.getAttribute(id,'title'),id+' tooltip')
      }
      const typed='为船队护航'
      await page.fill('#prompt',typed)
      const before=await page.locator('#dream').boundingBox()
      assert(await page.locator('#prompt').evaluate(prompt=>{
        const clip=new DataTransfer()
        clip.setData('text/plain','保留文字')
        return prompt.dispatchEvent(new ClipboardEvent('paste',{clipboardData:clip,bubbles:true,cancelable:true}))
      }))
      const bytes=readFileSync('references/galleon.png')
      async function pick(button){
        const picker=page.waitForEvent('filechooser')
        await page.click(button)
        await (await picker).setFiles({name:'reference.png',mimeType:'image/png',buffer:bytes})
      }
      for(const method of ['upload','paste','drop']){
        if(method==='upload'){
          await pick('#briefMore')
        }else{
          assert(await page.locator('#prompt').evaluate((prompt,{method,base64})=>{
            const clip=new DataTransfer()
            const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0))
            clip.items.add(new File([bytes],'reference.png',{type:'image/png'}))
            const event={bubbles:true,cancelable:true}
            return !prompt.dispatchEvent(method==='paste'
              ?new ClipboardEvent(method,{...event,clipboardData:clip})
              :new DragEvent(method,{...event,dataTransfer:clip}))
          },{method,base64:bytes.toString('base64')}))
        }
        await page.waitForSelector('#recognition[data-state=ready]',{state:'attached'})
        assert(await page.isVisible('#overlay'))
        assert(!await page.isVisible('#briefMore'))
        assert(await page.isVisible('#prompt')&&await page.isEditable('#prompt'))
        assert.equal(await page.inputValue('#prompt'),typed)
        await checkPhotoHints()
        assert.equal((await page.locator('#dream').boundingBox()).height,before.height)
        if(method==='upload'){
          await page.evaluate(()=>{window.oldPhoto=window.shipQA.vision})
          await pick('#enlarge')
          await page.waitForFunction(()=>window.shipQA.vision!==window.oldPhoto&&
            document.querySelector('#recognition').dataset.state==='ready')
          assert.equal(await page.inputValue('#prompt'),typed)
          await checkPhotoHints()
          await shot('photo')
          const viewport=page.viewportSize()
          await page.setViewportSize({width:360,height:760})
          const [thumb,field,clear,go]=await Promise.all(['#enlarge','#prompt','#clear','#go'].map(s=>page.locator(s).boundingBox()))
          assert(thumb.x>=0&&thumb.x+thumb.width<=field.x&&field.width>=120)
          assert(field.x+field.width<=clear.x&&clear.x+clear.width<=go.x&&go.x+go.width<=360)
          await shot('photo-mobile')
          await page.setViewportSize(viewport)
        }
        if(method==='drop'){
          // Exercise the same button with and without text, reusing the photo.
          const extra='改成双桅，红帆，无炮'
          const n=await cards.count()
          await page.fill('#prompt',extra)
          await page.click('#go')
          await page.waitForFunction(n=>window.shipQA.ready()&&document.querySelectorAll('#lineup [data-card]').length===n,n+1)
          const mixed=await page.evaluate(()=>{
            const {readings,tasks,engine}=window.shipQA.result
            return {prompt:tasks[0].prompt,engine,plan:readings[0].plan,fused:!!readings[0].fusion}
          })
          assert.equal(mixed.prompt,extra)
          assert(mixed.fused&&mixed.engine.includes('BGE'))
          assert.equal(mixed.plan.rig.masts.length,2)
          assert.equal(mixed.plan.deck.guns,0)
          assert.deepEqual(await plan(),mixed.plan)
          assert.equal(await page.inputValue('#prompt'),extra)
          await shot('photo-text')
          await page.click('#clear')
          assert.equal(await page.inputValue('#prompt'),'')
          assert(await page.isVisible('#overlay'))
          assert(await page.isEnabled('#go'))
          await checkPhotoHints()
          await page.press('#prompt','Enter')
          await page.waitForFunction(n=>window.shipQA.ready()&&document.querySelectorAll('#lineup [data-card]').length===n,n+2)
          assert(await page.evaluate(()=>{
            const {readings,tasks}=window.shipQA.result
            return !tasks[0].prompt&&!!readings[0].vision&&!readings[0].fusion
          }))
        }
        await page.click('#remove')
        assert.equal(await page.inputValue('#prompt'),method==='drop'?'':typed)
        assert.equal(await page.isDisabled('#go'),method==='drop')
        assert.equal(await page.getAttribute('#prompt','placeholder'),placeholder)
        assert(await page.isVisible('#prompt'))
        assert(!await page.isVisible('#ref'))
        assert(await page.isVisible('#briefMore'))
        assert.equal(await page.textContent('#message'),'')
      }
      for(const file of ['vision-index.json','vision-style.json','vision-contour.json'])
        assert.equal(requests.filter(r=>r.endsWith('/'+file)).length,1,file+' load count')
      assert(!requests.some(path=>/\/vision-(mlp|rig|unified)\.json$/.test(path)),'obsolete image classifier requested')
    }
    async function generate(q,id,count){
      await page.fill('#prompt',q)
      assert(await page.isEnabled('#go'))
      await page.click('#go')
      await page.waitForSelector('#sceneSwitch[data-building] #dock[aria-pressed=true]',{state:'attached'})
      const phase=await page.waitForFunction(()=>{
        const last=window.shipQA.view.study?.yard?.stats?.last
        if(last?.t>=425&&last.t<1000&&last.model>0)return {t:last.t,triangles:last.model}
      })
      const partial=await phase.jsonValue()
      await phase.dispose()
      await shot(id+'-building')
      await page.waitForFunction(n=>window.shipQA.ready()&&document.querySelectorAll('#lineup [data-card]').length===n,count)
      const info=await page.evaluate(()=>{
        const {result,ship,logs,liveTrace}=window.shipQA
        const {model,version,plan,inheritance,references,ms,loadMs}=result.readings[0]
        return {model,version,plan,inheritance,references,ms,loadMs,construction:result.construction,
          triangles:ship.stats.triangles,mode:logs[0].mode,streamed:liveTrace?.length??0}
      })
      assert.equal(info.version,4)
      assert.equal(info.model,'MLP V4')
      assert.equal(info.mode,'plan')
      assert.equal(info.streamed,0)
      assert.equal(info.construction.length,1)
      assert(!info.construction[0].skipped)
      assert(partial.triangles<info.triangles)
      assert.equal(await page.getAttribute('#sceneSwitch [aria-pressed=true]','data-scene'),'calm')
      await page.waitForFunction(()=>window.shipQA.view.atSea)
      await page.waitForTimeout(2100)
      const p=await plan()
      assert.deepEqual(p,info.plan,'Construction must use the local model plan')
      for(const k of ['loft','end','deck','rig','ornament','material'])assert.equal(p[k+'Version'],2,k)
      assert.deepEqual(p.finish,defaultFinish)
      await shot(id)
      results.push({id,partial,...info})
      console.log(id,p.seed,info.inheritance,p.rig.masts.length+' masts',p.deck.oars+' oars',p.deck.guns+' gun decks')
      return info
    }
    const firstId=expanded?'zheng-he':'royal-galley'
    const firstCard=templates.find(c=>c.id===firstId)
    const brief=expanded?firstCard.name:'皇家加莱船，改成三桅，适合远洋探险'
    // An opt-in photo observation from an older build must not redirect a
    // matching title to the cloud or replace the stated number of masts.
    const fixture=new Map()
    const notes=notebook(()=>({getItem:k=>fixture.get(k),setItem:(k,v)=>fixture.set(k,v)}))
    assert(notes.put(subject(brief),{valid:true,masts:[{}]},{visual:true,answer:'旧照片为单桅'}))
    await page.evaluate(rows=>rows.forEach(([k,v])=>localStorage.setItem(k,v)),[...fixture])
    const named=await generate(brief,firstId,1)
    assert(requests.some(path=>path.includes('bge-small')))
    assert(!requests.some(path=>/vision|dinov2/i.test(path)))
    const first=named.plan
    assert.equal(named.inheritance.base,firstCard.name)
    assert.equal(first.rig.masts.length,expanded?firstCard.baseline.rig.masts.length:3)
    if(!expanded)assert(first.deck.oars>0)
    const free=await generate('内河浅滩上的轻快小船，双桅，红帆，无炮','unnamed',2)
    assert.equal(free.inheritance.active,false)
    assert.equal(free.plan.rig.masts.length,2)
    assert.equal(free.plan.deck.guns,0)
    assert.equal(free.plan.paint.sail,'#c5382c')
    const mixed=await generate('维京长船换上福船的帆装','hybrid',3)
    assert.equal(mixed.inheritance.base,'维京长船')
    assert(mixed.inheritance.borrowed.includes('帆装'))
    assert.deepEqual(mixed.references.map(r=>r.id),['longship','fuchuan'])
    const baseline=id=>compileCard(templates.find(c=>c.id===id),mixed.plan.seed)
    assert.deepEqual(mixed.plan.rig,baseline('fuchuan').rig)
    assert.equal(mixed.plan.deck.oars,baseline('longship').deck.oars)
    for(const filename of ['/model_quantized.onnx','/ship-mlp-v2.json','/ship-mlp-v3.json','/ship-mlp-v4.json']){
      assert.equal(requests.filter(r=>r.endsWith(filename)).length,1,filename+' model load count')
    }
    await cards.nth(2).click()
    await page.waitForFunction(()=>window.shipQA.ready()&&document.querySelectorAll('#lineup [data-card]')[2]?.matches('[aria-pressed=true]'))
    assert.deepEqual(await plan(),first)
    await shot('history')
    await cards.nth(2).click()
    const [file]=await Promise.all([page.waitForEvent('download'),page.click('#shipExport')])
    const path=out+'/'+firstId+'.glb'
    await file.saveAs(path)
    const bytes=readFileSync(path)
    assert.equal(bytes.toString('ascii',0,4),'glTF')
    const report=await validateBytes(new Uint8Array(bytes),{maxIssues:40})
    writeFileSync(out+'/validation.json',JSON.stringify(report,null,2))
    assert.equal(report.issues.numErrors,0)
    const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
    assert(doc.meshes.length>0)
    assert.deepEqual(doc.nodes.find(n=>n.extras?.pelagos)?.extras.pelagos,first)
    assert(doc.images.length>0&&doc.images.every(image=>image.bufferView!=null&&!image.uri))
    assert(doc.materials.some(m=>m.normalTexture&&m.pbrMetallicRoughness?.metallicRoughnessTexture))
    const animationNames=doc.animations.map(c=>c.name)
    for(const name of ['SailWind','RaiseSails','LowerSails',...(first.deck.oars?['Rowing']:[])])assert(animationNames.includes(name))
    console.log('GLB',bytes.length,'bytes,',report.issues.numWarnings,'warnings')
    await page.reload()
    await page.waitForFunction(()=>window.shipQA?.ready())
    assert.equal(await cards.count(),3)
    assert.deepEqual(await plan(),mixed.plan)
    for(const [key,value] of fixture)assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),value)
    assert((await cards.nth(2).getAttribute('aria-label')).includes(firstCard.name))
    await shot('restored')
    await checkInput()
    assert.deepEqual(errors,[])
    assert.deepEqual(blocked,[])
    writeFileSync(out+'/results.json',JSON.stringify({results,animationNames,requests,blocked,errors},null,2))
    console.log('History restored. No external requests, API calls or uploads.')
  }catch(e){
    await shot('failure').catch(()=>{})
    console.error({blocked,errors,message:await page.locator('#message').textContent({timeout:1000}).catch(()=>'')})
    throw e
  }
}finally{await browser.close()}
