import {chromium} from 'playwright-core'
import {validateBytes} from 'gltf-validator'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {cards,compileCard,readSlots} from '../../src/roles/archetypes/catalog.js'

const base='http://127.0.0.1:'+(process.env.PORT||5198)+'/'
const out='research/atlas'
const tests=JSON.parse(readFileSync('tools/atlas/queries.json'))
const write=(p,x)=>writeFileSync(p,JSON.stringify(x,null,2))
const short=process.argv.includes('--search')
mkdirSync(out,{recursive:true})
mkdirSync(out+'/ships',{recursive:true})
mkdirSync('dist/atlas/ships',{recursive:true})
assert.equal(cards.length,64)
for(const card of cards){
  const plan=compileCard(card),fields=readSlots(card)
  assert.deepEqual(plan,compileCard(card))
  assert.equal(plan.rig.masts.length,fields.sails==='无'?0:fields.sails.length)
  assert.equal(plan.deck.oars>0,fields.oars!=='无')
  assert.equal(plan.deck.guns,card.constraints.gunDecks)
}
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--force-high-performance-gpu']})
const outside=[],errors=[]
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:920},acceptDownloads:true})
  await ctx.route('**/*',r=>{
    if(r.request().url().startsWith(base))return r.continue()
    outside.push(r.request().url());return r.abort()
  })
  const page=await ctx.newPage()
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  page.on('console',m=>{if(['error','warning'].includes(m.type()))console.log(m.text().slice(0,600))})
  await page.goto(base+'?qa')
  await page.waitForFunction(()=>window.atlasQA!=null)
  const index=await page.evaluate(()=>window.atlasQA.ready)
  assert(index?.vectors?.length===cards.length*2,'No semantic index')
  assert(index.vectors.every(v=>v.length===512&&Math.abs(Math.hypot(...v)-1)<.001))
  writeFileSync('dist/atlas/index-vectors.json',JSON.stringify(index))
  const results=await page.evaluate(async tests=>{
    const rows=[]
    for(const t of tests){
      const start=performance.now()
      const found=await window.atlasQA.search(t.q)
      const hits=found.map(r=>({id:r.card.id,alias:r.alias,cosine:+r.cosine.toFixed(4),lexical:+r.lexical.toFixed(4)}))
      rows.push({...t,ms:Math.round(performance.now()-start),selection:window.atlasQA.selection(found),hits})
    }
    return rows
  },tests)
  write(out+'/queries.json',results)
  for(const kind of ['alias','description','challenge']){
    const group=results.filter(r=>r.kind===kind)
    const top1=group.filter(r=>r.ids.includes(r.hits[0].id))
    if(kind!=='challenge')console.log(kind,top1.length+'/'+group.length,'top3',group.filter(r=>r.hits.some(h=>r.ids.includes(h.id))).length)
    for(const r of group)if(kind==='challenge'||!top1.includes(r))console.log(r.ids.join('+'),r.hits.map(h=>h.id+' '+h.cosine).join(', '))
    if(kind!=='challenge'){
      assert.equal(top1.length,group.length)
      assert(group.every(r=>r.selection==='single'))
    }else{
      for(const r of group.filter(r=>r.ids.length>1)){
        assert.equal(r.selection,'multiple')
        assert(r.ids.every(id=>r.hits.some(h=>h.id===id)))
      }
      assert.equal(group.find(r=>r.q.includes('潜艇')).selection,'weak')
    }
  }
  if(process.argv.includes('--structures')){
    // A successful search alone does not show that the design head kept
    // a structure which is unavailable to the older free-design model.
    const sample=tests.filter(t=>t.ids.length===1&&['geobukseon','first-rate','polynesian-catamaran'].includes(t.ids[0]))
    assert.equal(sample.length,6)
    const checks=await page.evaluate(async tests=>{
      const rows=[]
      for(const {q,ids} of tests)for(const seed of [311,17,2026]){
        const {plan,inheritance}=await window.atlasQA.predict(q,seed,4)
        rows.push({id:ids[0],q,seed,plan,inheritance})
      }
      return rows
    },sample)
    for(const {id,q,plan,inheritance} of checks){
      assert.equal(inheritance.base,cards.find(c=>c.id===id).name,q)
      if(id==='first-rate')assert.equal(plan.deck.guns,3,q)
      if(id==='geobukseon')assert.equal(plan.deck.carapace,1,q)
      if(id==='polynesian-catamaran')assert.equal(plan.deck.twin,1,q)
    }
    for(const {q} of sample){
      const rows=checks.filter(r=>r.q===q)
      assert(new Set(rows.map(r=>r.plan.length+'x'+r.plan.beam)).size>1,q)
    }
    console.log('Structural designs',checks.length,'passed')
  }
  if(!short){
    const checks=[]
    const sheet=createCanvas(1400,Math.ceil(cards.length/5)*266)
    const g=sheet.getContext('2d')
    g.fillStyle='#d8e2df';g.fillRect(0,0,sheet.width,sheet.height)
    for(const [n,card] of cards.entries()){
      const glb=['royal-galley','ottoman-galleass','sampan','galleon','zheng-he','vasa','governor-ames','suphannahong','panokseon','great-republic','nydam','dover','whaleboat','fuchuan'].includes(card.id)
      const download=glb?page.waitForEvent('download'):null
      const result=await page.evaluate(async({n,glb})=>{
        const a=window.atlasQA,studio=await a.studio
        const {group,stats}=await a.construct(a.compileCard(a.cards[n]))
        try{
          // A projecting ram otherwise flips the camera edge-on to square sails.
          const square=group.userData.pelagos.rig.masts.some(m=>m.sail.startsWith('square'))
          const image=await studio.portrait(group,{portSide:square?false:undefined})
          group.traverse(node=>{
            if(!node.isMesh)return
            for(const key of ['position','normal','uv']){
              const attribute=node.geometry.attributes[key]
              if(attribute&&!attribute.array.every(Number.isFinite))throw Error(a.cards[n].id+' invalid '+key)
            }
          })
          if(glb){
            const bytes=await a.binary(group)
            const link=document.createElement('a')
            link.download=a.cards[n].id+'.glb'
            link.href=URL.createObjectURL(new Blob([bytes]))
            link.click()
            setTimeout(()=>URL.revokeObjectURL(link.href),2000)
          }
          return {id:a.cards[n].id,image,triangles:stats.triangles,ms:Math.round(stats.build),plan:group.userData.pelagos}
        }finally{a.destroy(group)}
      },{n,glb})
      if(download){
        const path=out+'/'+card.id+'.glb'
        await (await download).saveAs(path)
        const report=await validateBytes(new Uint8Array(readFileSync(path)),{maxIssues:40})
        write(out+'/'+card.id+'.validation.json',report)
        console.log(card.id,'GLB errors',report.issues.numErrors,'warnings',report.issues.numWarnings)
        assert.equal(report.issues.numErrors,0)
      }
      assert.equal(result.id,card.id)
      assert.deepEqual(result.plan,card.baseline)
      delete result.plan
      assert(result.triangles>0)
      const bytes=Buffer.from(result.image.split(',')[1],'base64')
      assert(bytes.length>500,'blank portrait '+card.id)
      writeFileSync('dist/atlas/ships/'+card.id+'.webp',bytes)
      writeFileSync(out+'/'+card.reference.image,bytes)
      delete result.image
      const x=(n%5)*280,y=Math.floor(n/5)*266
      g.fillStyle=n%2?'#d3e2de':'#eef1e8';g.fillRect(x,y,280,266)
      g.drawImage(await loadImage(bytes),x+24,y,232,232)
      g.fillStyle='#17333d';g.textAlign='center'
      g.font='bold 18px "Microsoft YaHei",sans-serif';g.fillText(card.name,x+140,y+246)
      checks.push(result)
    }
    writeFileSync(out+'/catalog.jpg',sheet.toBuffer('image/jpeg',92))
    const added=cards.filter(c=>c.edition>=2)
    const pageRenderer=await page.locator('#viewer').getAttribute('data-renderer')
    const extra=createCanvas(sheet.width,Math.ceil(added.length/5)*266)
    extra.getContext('2d').drawImage(sheet,0,extra.height-sheet.height)
    writeFileSync(out+'/new-ships.jpg',extra.toBuffer('image/jpeg',94))
    write(out+'/masters.json',cards.map((card,i)=>({...card,review:{...card.review,
      render:{seed:card.reference.seed,triangles:checks[i].triangles,renderer:pageRenderer}}})))
    write(out+'/ships.json',checks)
    console.log('Portraits',checks.length)
    await page.goto(base)
    await page.waitForSelector('#export:enabled')
    await page.waitForFunction(()=>document.getElementById('mode').textContent.includes('BGE'))
    await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())))
    await page.screenshot({path:out+'/atlas.png'})
    await page.selectOption('#group','new')
    assert.equal(await page.locator('.tile').count(),added.length)
    await page.waitForSelector('#export:enabled')
    await page.click('#details')
    assert((await page.textContent('#context')).includes(added[0].context))
    const [json]=await Promise.all([page.waitForEvent('download'),page.click('#recipe')])
    const saved=JSON.parse(readFileSync(await json.path(),'utf8'))
    assert.deepEqual(saved.baseline,added[0].baseline)
    await page.click('dialog summary')
    await page.screenshot({path:out+'/details.png'})
    await page.click('dialog button')
    await page.selectOption('#group','flat')
    assert.equal(await page.locator('.tile').count(),cards.filter(c=>c.family==='flat').length)
    await page.waitForSelector('#export:enabled')
    for(const [q,id] of [['奥斯曼加莱赛船','ottoman-galleass'],['皇家加莱船','royal-galley']]){
      await page.locator('#query').fill(q)
      await page.locator('#query').press('Enter')
      await page.waitForSelector('[data-id="'+id+'"][aria-pressed="true"]')
      await page.waitForFunction(name=>document.getElementById('name').textContent===name,q)
      await page.screenshot({path:out+'/'+id+'.png'})
    }
    await page.click('#details')
    assert.equal(await page.locator('dialog dd').count(),34)
    await page.click('dialog button')
    for(const q of ['法国皇家加莱船配维京长船的船首','做一艘能在冰盖下潜航数月的核动力潜艇。']){
      await page.locator('#query').fill(q)
      await page.locator('#query').press('Enter')
      await page.waitForFunction(label=>document.getElementById('count').textContent.includes(label),q.includes('潜艇')?'较弱':'多种')
      assert.equal(await page.textContent('#name'),'皇家加莱船')
    }
    await page.click('#all')
    assert.equal(await page.locator('.tile').count(),cards.length)
    const before=await page.textContent('#stats')
    await page.click('#shuffle')
    await page.waitForFunction(text=>document.getElementById('stats').textContent!==text,before)
    await page.setViewportSize({width:390,height:844})
    await page.goto(base+'?group=new&ship=governor-ames')
    await page.waitForSelector('#export:enabled')
    assert.equal(await page.textContent('#name'),cards.find(c=>c.id==='governor-ames').name)
    assert.equal(await page.locator('.tile').count(),added.length)
    await page.waitForTimeout(300)
    await page.screenshot({path:out+'/mobile.png'})
    console.log('Renderer:',await page.locator('#viewer').getAttribute('data-renderer'))
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(outside,[])
  console.log('No external page requests')
}finally{await browser.close()}
