// Run --before on the current local Pages build, then --after on the updated build.
import assert from 'node:assert/strict'
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {validateBytes} from 'gltf-validator'
import {createCanvas,loadImage} from '@napi-rs/canvas'

const flags=['--before','--after'].filter(a=>process.argv.includes(a))
assert.equal(flags.length,1,'Specify either --before or --after')
const tag=flags[0].slice(2),after=tag==='after'
const out='research/atlas/armor'
const origin='http://127.0.0.1:'+(process.env.PORT||5201)
const prompt='皇家加莱船，钢铁装甲，霸气些',seed=311
mkdirSync(out,{recursive:true})
const path=key=>out+'/'+tag+'-'+key
const save=(key,data)=>writeFileSync(path(key+'.json'),JSON.stringify(data,null,2)+'\n')
// Compare only the dock captures, taken through the live page's own
// renderer and fixed cameras. The animated sea is a separate UI record.
async function contactSheet(){
  const rows=[['whole','整船'],['detail','舷侧外板'],['ram','船首冲角']]
  const w=720,h=460,header=68,band=44,gap=4
  const c=createCanvas(w*2+gap,header+rows.length*(h+band))
  const ctx=c.getContext('2d')
  ctx.fillStyle='#0a202d';ctx.fillRect(0,0,c.width,c.height)
  ctx.textBaseline='middle';ctx.font='bold 30px Georgia'
  ctx.fillStyle='#f3d294';ctx.fillText('SailForge',24,header/2)
  ctx.font='bold 24px "Microsoft YaHei"'
  ctx.fillStyle='#fffff6';ctx.fillText(prompt,198,header/2)
  ctx.font='20px "Microsoft YaHei"';ctx.fillStyle='#c7dcd8';ctx.textAlign='right'
  ctx.fillText('主页面实拍   ·   同机位   ·   种子 '+seed,c.width-24,header/2)
  ctx.textAlign='left'
  for(const [i,[key,label]] of rows.entries())for(const [j,rev] of ['before','after'].entries()){
    const x=j*(w+gap),y=header+i*(h+band)
    const image=await loadImage(out+'/'+rev+'-'+key+'.png')
    assert.equal(image.width*h,image.height*w)
    ctx.fillStyle=j?'#164742':'#203e51';ctx.fillRect(x,y,w,band)
    ctx.fillStyle=j?'#a4eed6':'#fffff6';ctx.font='bold 21px "Microsoft YaHei"'
    ctx.fillText((j?'优化后':'优化前')+'    ·    '+label,x+20,y+band/2)
    ctx.drawImage(image,x,y+band,w,h)
  }
  writeFileSync(out+'/comparison.jpg',c.toBuffer('image/jpeg',96))
}

// Verify at least one changing sample per clip in the actual float data,
// not just the name or nonzero entries in the animation metadata.
function motion(doc,bytes){
  const start=28+bytes.readUInt32LE(12)
  return doc.animations.map(clip=>{
    let changing=0
    for(const ch of clip.channels){
      const {input,output}=clip.samplers[ch.sampler]
      const keys=doc.accessors[input].count,a=doc.accessors[output],view=doc.bufferViews[a.bufferView]
      assert.equal(a.componentType,5126)
      assert(!view.byteStride&&keys>1)
      const frame=a.count*(a.type==='SCALAR'?1:4)/keys
      const offset=start+(a.byteOffset??0)+(view.byteOffset??0)
      assert(Number.isInteger(frame))
      assert.equal(ch.target.path,clip.name==='Rowing'?'rotation':'weights')
      for(let i=frame;i<keys*frame;i++){
        if(bytes.readFloatLE(offset+4*i)!==bytes.readFloatLE(offset+4*(i%frame))){changing++;break}
      }
    }
    assert(changing>0,'Static clip '+clip.name)
    return {name:clip.name,channels:clip.channels.length,changing}
  })
}
const blocked=[],errors=[]
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--force-high-performance-gpu']})
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:920},acceptDownloads:true,serviceWorkers:'block'})
  await ctx.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin&&!url.pathname.startsWith('/api/')&&route.request().method()==='GET')return route.continue()
    blocked.push(url.origin+url.pathname)
    return route.abort()
  })
  const page=await ctx.newPage()
  page.setDefaultTimeout(45000)
  page.on('pageerror',e=>errors.push(e.message))
  const shot=label=>page.screenshot({path:path(label+'.png')})
  const cards=page.locator('#lineup [data-card]')
  const plan=()=>page.evaluate(()=>window.shipQA.ship.plan)
  async function generate(text,n){
    await page.fill('#prompt',text)
    await page.evaluate(seed=>{
      document.getElementById('seed').value=String(seed)
      window.runShip=window.shipQA.generate({rebuild:true,shuffle:false})
    },seed)
    if(n===1&&(after||!existsSync(path('design.json')))){
      await page.waitForFunction(()=>{
        const t=window.shipQA.view.study?.yard?.stats?.last?.t
        return t>=542&&t<1000
      })
      await shot('building')
    }
    await page.evaluate(()=>window.runShip)
    const info=await page.evaluate(()=>{
      const {ship,result,view}=window.shipQA
      return {reading:result.readings[0],plan:ship.plan,triangles:ship.stats.triangles,buildMs:ship.stats.build,
        construction:result.construction,atSea:view.atSea,seed:+document.getElementById('seed').value}
    })
    assert.equal(info.seed,seed)
    assert.equal(info.plan.seed,seed)
    assert.equal(await cards.count(),n)
    assert.deepEqual(info.reading.plan,info.plan)
    assert.equal(info.construction.length,1)
    assert(!info.construction[0].skipped)
    assert(info.atSea)
    return info
  }
  try{
    await page.goto(origin+'/?qa')
    await page.waitForFunction(()=>window.shipQA&&!document.body.hasAttribute('data-opening'))
    assert.equal(await cards.count(),0)
    const info=await generate(prompt,1)
    if(!after&&existsSync(path('design.json')))assert.deepEqual(info.plan,JSON.parse(readFileSync(path('design.json'),'utf8')).plan)
    save('design',{prompt,...info})
    console.log(tag,info.plan,info.reading.inheritance)
    await page.waitForTimeout(2100)
    await shot('sea')
    await cards.first().click()
    const [glb]=await Promise.all([page.waitForEvent('download'),page.click('#shipExport')])
    await glb.saveAs(path('ship.glb'))
    const bytes=readFileSync(path('ship.glb'))
    const report=await validateBytes(new Uint8Array(bytes),{maxIssues:40})
    save('validation',report)
    assert.equal(report.issues.numErrors,0)
    const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
    assert.deepEqual(doc.nodes.find(n=>n.extras?.pelagos)?.extras.pelagos,info.plan)
    const animations=doc.animations.map(a=>a.name)
    for(const a of ['SailWind','LowerSails','RaiseSails','Rowing'])assert(animations.includes(a),a)
    assert(doc.images.every(im=>im.bufferView!=null&&!im.uri))
    const materials=doc.materials.map(m=>m.name)
    const clips=motion(doc,bytes)
    const metalFaces={}
    for(const mesh of doc.meshes)for(const primitive of mesh.primitives){
      const mat=materials[primitive.material]
      if(!['armor','steel'].includes(mat))continue
      const idx=primitive.indices??primitive.attributes.POSITION
      metalFaces[mat]=(metalFaces[mat]??0)+doc.accessors[idx].count/3
    }
    console.log(tag,bytes.length,animations,materials)
    await page.click('#dock')
    await page.waitForFunction(()=>!window.shipQA.view.atSea&&!document.querySelector('#sceneSwitch[aria-busy=true]'))
    await page.keyboard.press('h')
    await page.waitForTimeout(420)
    // The manual waterline mode disables automatic framing correction, so
    // a broader bow or a raised mast cannot bias the comparison camera.
    await page.evaluate(()=>window.shipQA.view.view('waterline'))
    const cameras={}
    for(const [label,target,eye] of [
      ['whole',[14.5,20.7,0],[55,33,102]],
      ['side',[0,1.1,2],[5,5.5,41]],
      ['detail',[8,1.6,2.3],[15,4.6,23]],
      ['aft',[-16,2.1,2.5],[-26,6,22]],
      ['bow',[22,2,1],[31,6,26]],
      ['ram',[40,7.8,1],[49,11,38]]
    ]){
      const camera=await page.evaluate(async({target,eye})=>{
        const view=window.shipQA.view
        const {cam,orbit,screenCamera}=view
        view.suspend(true)
        orbit.minDistance=.1;orbit.maxDistance=999
        orbit.target.fromArray(target);cam.position.fromArray(eye);orbit.update()
        await view.render();await view.idle()
        screenCamera.updateMatrixWorld()
        const v=cam.position.clone()
        let edge=0
        view.object.traverse(m=>{
          if(!m.isMesh)return
          const p=m.geometry.attributes.position
          for(let i=0;i<p.count;i++){
            v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).project(screenCamera)
            edge=Math.max(edge,Math.abs(v.x),Math.abs(v.y))
          }
        })
        return {position:screenCamera.position.toArray(),rotation:screenCamera.quaternion.toArray(),
          fov:screenCamera.fov,aspect:screenCamera.aspect,target:orbit.target.toArray(),edge}
      },{target,eye})
      const {edge,...pose}=camera
      if(label==='whole')assert(edge<.99,'Hull or mast clipped at '+edge)
      cameras[label]=pose
      await shot(label)
    }
    save('cameras',cameras)
    await page.evaluate(()=>window.shipQA.view.suspend(false))
    await page.keyboard.press('h')
    if(after){
      assert.deepEqual(cameras,JSON.parse(readFileSync(out+'/before-cameras.json','utf8')))
      await contactSheet()
      const baseline=JSON.parse(readFileSync(out+'/before-design.json','utf8'))
      assert.equal(baseline.prompt,prompt)
      assert.equal(baseline.plan.seed,seed)
      assert.equal(info.plan.armor,'steel')
      assert(metalFaces.armor>0&&metalFaces.steel>0,'Missing metal mesh surfaces')
      for(const name of ['armor','steel']){
        const m=doc.materials.find(m=>m.name===name)
        assert(m.pbrMetallicRoughness.metallicFactor>.4,name+' lacks a metallic finish')
      }
      const plates=doc.materials.find(m=>m.name==='armor')
      assert(plates.normalTexture&&plates.pbrMetallicRoughness.metallicRoughnessTexture)
      assert.equal(info.plan.deck.oars,baseline.plan.deck.oars)
      assert.deepEqual(info.plan.rig.masts.map(m=>m.sail),baseline.plan.rig.masts.map(m=>m.sail))
      await generate('维京长船',2)
      await cards.nth(1).click()
      await page.waitForFunction(()=>window.shipQA.ready()&&document.querySelectorAll('#lineup [data-card]')[1]?.matches('[aria-pressed=true]'))
      assert.deepEqual(await plan(),info.plan)
      await shot('history')
      await page.reload()
      await page.waitForFunction(()=>window.shipQA?.ready())
      assert.equal(await cards.count(),2)
      await cards.nth(1).click()
      await page.waitForFunction(()=>window.shipQA.ready()&&document.querySelectorAll('#lineup [data-card]')[1]?.matches('[aria-pressed=true]'))
      assert.deepEqual(await plan(),info.plan)
      await shot('restored')
    }
    save('summary',{bytes:bytes.length,animations,clips,materials,metalFaces,errors,blocked})
    assert.deepEqual(errors,[])
    assert.deepEqual(blocked,[])
  }catch(e){
    await shot('failure').catch(()=>{})
    console.error({errors,blocked,message:await page.locator('#message').textContent({timeout:1500}).catch(()=>'')})
    throw e
  }
}finally{await browser.close()}
