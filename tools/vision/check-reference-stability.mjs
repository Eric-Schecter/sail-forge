// Sensitivity to small resizes and JPEG transcodes of the same two inputs.
// These are development examples, never count them as independent samples.
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {build} from 'esbuild'

const home='research/vision/contour/'
const html=readFileSync(home+'after/index.html','utf8')
const pins=html.match(/<script type="application\/json" id="ship-assets">.*?<\/script>/)?.[0]
assert(pins&&pins.includes('vision-contour.json'))
const body=`
import {encodePhoto,loadVisionModels} from './src/roles/vision/encoder.js'
import {visionNetwork} from './src/roles/vision/network.js'
import {imagePlan} from './src/roles/vision/design.js'
const m=await loadVisionModels()
if(!m.calibrated||!m.contour)throw Error('Missing preview data')
const engines=[visionNetwork({...m,contour:undefined}),visionNetwork(m)]
window.probe=async name=>{
  const input=await (await fetch(name+'.png')).blob()
  const bitmap=await createImageBitmap(input)
  const results=[]
  try{
    for(const ratio of [1,.85,.7,.55])for(const quality of [null,.92,.75]){
      let blob=input
      if(ratio!==1||quality){
        const canvas=new OffscreenCanvas(Math.round(ratio*bitmap.width),Math.round(ratio*bitmap.height))
        const ctx=canvas.getContext('2d')
        ctx.imageSmoothingQuality='high'
        ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
        blob=await canvas.convertToBlob(quality?{type:'image/jpeg',quality}:{type:'image/png'})
      }
      const {vector,patches,sample}=await encodePhoto(blob)
      const [before,after]=engines.map(engine=>{
        const p=engine(vector,patches,sample)
        return {id:p.choice.id,sails:imagePlan(p,311).plan.rig.masts.map(m=>m.sail)}
      })
      results.push({ratio,quality,before,after})
    }
  }finally{bitmap.close()}
  return results
}
`
const result=await build({stdin:{resolveDir:resolve('.'),contents:body},bundle:true,write:false,platform:'browser',format:'esm',target:'es2022'})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage({serviceWorkers:'block'})
  const origin='http://127.0.0.1:58601/'
  await page.route('**/*',async route=>{
    const url=route.request().url(),id=new URL(url).pathname.slice(1)
    if(!url.startsWith(origin))return route.abort()
    if(!id)return route.fulfill({contentType:'text/html',body:'<html data-contour data-calibrated>'+pins+'<script type="module" src="probe.mjs"></script>'})
    if(id==='probe.mjs')return route.fulfill({contentType:'text/javascript',body:result.outputFiles[0].text})
    if(['royal.png','ottoman.png'].includes(id))return route.fulfill({path:'research/vision/unified/visual/'+id.slice(0,-4)+'/input.png'})
    if(pins.includes('"'+id+'"'))return route.fulfill({path:home+'after/'+id})
    return route.abort()
  })
  page.on('pageerror',err=>console.error(err.message))
  await page.goto(origin)
  await page.waitForFunction(()=>typeof window.probe==='function')
  const report={}
  for(const name of ['royal','ottoman']){
    const rows=await page.evaluate(name=>window.probe(name),name)
    const match=r=>r.sails.length===(name==='royal'?2:3)&&r.sails.every(s=>name==='royal'?s==='lateen':s.startsWith('square'))
    const hits=key=>rows.filter(r=>match(r[key])).length
    report[name]={n:rows.length,before:hits('before'),after:hits('after'),rows}
    console.log(name,rows.length,hits('before'),hits('after'))
  }
  writeFileSync(home+'reference-stability.json',JSON.stringify(report,null,2))
}finally{await browser.close()}
