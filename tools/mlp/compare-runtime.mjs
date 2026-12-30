// Shared export, validation, readback and camera setup for both comparisons.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {loadImage} from '@napi-rs/canvas'
import {validateBytes} from 'gltf-validator'
import {chromium} from 'playwright-core'
import {build} from 'vite'

const base='http://127.0.0.1:'+(process.env.PORT||5198)+'/'
export async function renderComparison({out,w,h,seed,prompts,columns,predict,validate,tile,log}){
  // Inject only the loader from the existing package to re-open the downloaded
  // files. The model, generator, camera fit, lights and materials are the app's.
  const loader=await build({
    configFile:false,logLevel:'error',publicDir:false,
    build:{write:false,target:'es2022',lib:{
      entry:fileURLToPath(import.meta.resolve('three/addons/loaders/GLTFLoader.js')),
      formats:['iife'],name:'MlpGLTF',fileName:'mlp-loader'
    }}
  })
  const code=[loader].flat()[0].output.find(o=>o.type==='chunk'&&o.isEntry).code
  mkdirSync(out,{recursive:true})
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--force-high-performance-gpu']})
  try{
    const context=await browser.newContext({
      viewport:{width:w,height:h},deviceScaleFactor:1.7,acceptDownloads:true,serviceWorkers:'block'
    })
    const exports=new Map(),errors=[],outside=[]
    await context.route('**/*',r=>{
      const url=r.request().url()
      if(exports.has(url))return r.fulfill({body:readFileSync(exports.get(url)),contentType:'model/gltf-binary'})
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
    await page.addScriptTag({content:code})
    await page.addStyleTag({content:`
      body{background:radial-gradient(ellipse at 46% 39%,#f9f2da 0%,#d2e2df 47%,#a1bfc5 100%)}
      body>*:not(#viewer):not(main),main>*:not(#framing){display:none!important}
      main,#viewer,#framing{display:block!important;position:fixed;inset:0;padding:0}
    `})
    const renderer=await page.evaluate(async()=>{
      const a=window.atlasQA
      if(!await a.ready)throw Error('BGE unavailable')
      if(typeof a.predict!=='function')throw Error('Rebuild atlas with the MLP preview first')
      const {view}=await a.studio
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      view.suspend(true)
      return document.getElementById('viewer').dataset.renderer
    })
    assert(['nova','nova-webgl'].includes(renderer),renderer)
    const results=[]
    for(const [index,[id,text]] of prompts.entries()){
      const result=await page.evaluate(predict,{id,text,seed})
      validate(result)
      const masts=columns.flatMap(kind=>result[kind].plan.rig.masts)
      result.pose=[masts.some(m=>m.sail.startsWith('square'))?28:20,masts.length?12:28]
      for(const [col,kind] of columns.entries()){
        const record=result[kind]
        const {plan}=record
        assert.equal(plan.seed,seed)
        const file=id+'-'+kind+'.glb'
        const url=base+'comparison/'+file
        const [download,buildInfo]=await Promise.all([
          page.waitForEvent('download'),
          page.evaluate(async({plan,file})=>{
            const a=window.atlasQA
            const {group,stats}=await a.construct(plan)
            try{
              const bytes=await a.binary(group)
              const link=document.createElement('a')
              link.href=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}))
              link.download=file
              link.click()
              setTimeout(()=>URL.revokeObjectURL(link.href),3000)
              return {triangles:stats.triangles,buildMs:stats.build}
            }finally{a.destroy(group)}
          },{plan,file})
        ])
        const path=out+'/'+file
        await download.saveAs(path)
        await download.delete()
        const bytes=readFileSync(path)
        const report=await validateBytes(new Uint8Array(bytes),{maxIssues:40})
        assert.equal(report.issues.numErrors,0,file+' '+JSON.stringify(report.issues.messages))
        exports.set(url,path)
        const readback=await page.evaluate(async({url,pose})=>{
          const bytes=await (await fetch(url)).arrayBuffer()
          const {scene,animations}=await new window.MlpGLTF.GLTFLoader().parseAsync(bytes,'')
          let recipe,triangles=0,textures=0
          scene.traverse(node=>{
            recipe??=node.userData.pelagos
            if(!node.isMesh)return
            triangles+=(node.geometry.index?.count??node.geometry.attributes.position.count)/3
            if(node.material.map?.image?.width)textures++
          })
          const studio=await window.atlasQA.studio
          await studio.show(scene)
          const {view}=studio
          const [a,e]=pose.map(i=>i*Math.PI/180)
          const vector=view.cam.position.clone().set(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e))
          await view.view('hero',{vector,pan:vector.clone().set(0,0,0)})
          await view.idle()
          return {recipe,triangles,textures,animations:animations.map(a=>a.name)}
        },{url,pose:result.pose})
        assert.deepEqual(readback.recipe,plan,'Export recipe changed in '+file)
        assert.equal(readback.triangles,buildInfo.triangles,'Triangle count changed in '+file)
        assert(readback.triangles>0&&readback.textures>0,file)
        const image=await loadImage(await page.screenshot({type:'png'}))
        tile(col,index,result,image)
        record.glb={file,bytes:bytes.length,...buildInfo,readbackTriangles:readback.triangles,
          texturedMeshes:readback.textures,animations:readback.animations,validation:report.issues}
      }
      results.push(result)
      log(result)
    }
    assert.deepEqual(errors,[])
    assert.deepEqual(outside,[])
    return {renderer,results}
  }finally{await browser.close()}
}
