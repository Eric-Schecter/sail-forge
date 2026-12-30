// Run after atlas:check with the atlas server running. The displayed object
// always comes from GLTFLoader, including when a GLB is built in memory.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {chromium} from 'playwright-core'
import {build} from 'vite'

const base='http://127.0.0.1:'+(process.env.PORT||5198)+'/'
const out='research/atlas'
const ships=[
  // Hero azimuth from starboard towards bow, elevation in degrees.
  ['zheng-he',17,12],['vasa',29,8],['governor-ames',12,11],
  ['suphannahong',33,25],['panokseon',23,17],['great-republic',24,9]
]
const columns=[['正面','front'],['侧面','side'],['背面','back'],['45°',[45,8]]]
const blue='#102c36',paper='#f2f0e6',gold='#e8c88b'
const w=900,h=700,gutter=6,caption=84
const cover=createCanvas(3*w+2*gutter,2*(h+caption)+gutter)
const cell=648,row=504,label=286,head=82
const grid=createCanvas(label+4*cell,head+ships.length*row)
const f=cover.getContext('2d'),g=grid.getContext('2d')
function fill(ctx,color,x,y,width,height){
  ctx.fillStyle=color
  ctx.fillRect(x,y,width,height)
}
function text(ctx,s,x,y,size,color,align='left',face='"Microsoft YaHei"',weight=600){
  ctx.textAlign=align
  ctx.textBaseline='middle'
  ctx.font=weight+' '+size+'px '+face+', sans-serif'
  ctx.fillStyle=color
  ctx.fillText(s,x,y)
}
fill(f,paper,0,0,cover.width,cover.height)
fill(g,blue,0,0,grid.width,grid.height)
text(g,'SailForge',28,head/2,36,gold,'left','Georgia')
columns.forEach(([title],j)=>text(g,title,label+(j+.5)*cell,head/2,28,paper,'center'))

function addLabel(i,{name,en,length,beam,masts,oars,guns}){
  const x=(i%3)*(w+gutter),y=Math.floor(i/3)*(h+caption+gutter)+h
  fill(f,blue,x,y,w,caption)
  fill(f,gold,x+26,y+25,4,caption-50)
  text(f,name,x+48,y+caption/2,32,paper)
  text(f,en,x+w-28,y+caption/2,27,gold,'right','Georgia',400)
  const t=head+i*row+row/2
  if(i%2===0)fill(g,'#193943',0,t-row/2,label,row)
  text(g,name,24,t-53,21,paper)
  text(g,length+' × '+beam+' m',24,t-9,24,gold,'left','Georgia',400)
  text(g,[masts?masts+' 桅':'无桅',oars?oars+' 对桨':'',guns?guns+' 层炮列':''].filter(Boolean).join('  ·  '),
    24,t+34,18,'#bbd1d0','left','"Microsoft YaHei"',400)
}

// Bundle the installed Three.js loader in memory without a new test server
// or a loader dependency in the public app.
const library=await build({
  configFile:false,logLevel:'error',publicDir:false,
  build:{write:false,target:'es2022',lib:{
    entry:fileURLToPath(import.meta.resolve('three/addons/loaders/GLTFLoader.js')),
    formats:['iife'],name:'PlateGLTF',fileName:'plate-loader'
  }}
})
const code=[library].flat()[0].output.find(o=>o.type==='chunk'&&o.isEntry).code
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--force-high-performance-gpu']})
try{
  const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1.7})
  const errors=[],outside=[]
  const files=new Map(ships.map(([id])=>[base+'plates/'+id+'.glb',out+'/'+id+'.glb']))
  await ctx.route('**/*',route=>{
    const url=route.request().url()
    const file=files.get(url)
    if(file)return route.fulfill({body:readFileSync(file),contentType:'model/gltf-binary'})
    if(url.startsWith(base))return route.continue()
    outside.push(url)
    return route.abort()
  })
  const page=await ctx.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base+'?qa')
  await page.waitForFunction(()=>window.atlasQA!=null)
  await page.addScriptTag({content:code})
  // Use the full viewport as the app's camera framing area. No lighting,
  // geometry, camera-fit calculations or texture settings are substituted.
  await page.addStyleTag({content:`
    body {background:radial-gradient(ellipse at 46% 39%,#f9f2da 0%,#d2e2df 47%,#a1bfc5 100%)}
    aside,header,#caption {display:none!important}
    main,#viewer,#framing {display:block!important;position:fixed;inset:0;padding:0}
  `})
  const renderer=await page.evaluate(async()=>{
    const {view}=await window.atlasQA.studio
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    if(!view.suspend)throw Error('Nova preview is unavailable')
    view.suspend(true)
    return document.querySelector('#viewer').dataset.renderer
  })
  console.log('GLB plates using',renderer)
  async function capture(pose){
    await page.evaluate(async pose=>{
      const {view}=await window.atlasQA.studio
      if(typeof pose==='string')await view.view(pose)
      else{
        const [a,e]=pose.map(v=>v*Math.PI/180)
        const vector=view.cam.position.clone().set(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e))
        await view.view('hero',{vector,pan:vector.clone().set(0,0,0)})
      }
      await view.idle()
    },pose)
    const bytes=await page.screenshot({type:'png'})
    const image=await loadImage(bytes)
    assert(image.width>=w&&image.height>=h)
    return image
  }
  for(const [i,[id,azimuth,elevation]] of ships.entries()){
    const url=base+'plates/'+id+'.glb'
    const cached=existsSync(files.get(url))
    const info=await page.evaluate(async({id,url,cached})=>{
      const a=window.atlasQA,studio=await a.studio
      const card=a.cards.find(c=>c.id===id)
      if(!card)throw Error('Missing atlas card '+id)
      const expected=a.compileCard(card)
      let bytes
      if(cached)bytes=await (await fetch(url)).arrayBuffer()
      else{
        const {group}=await a.construct(expected)
        try{bytes=await a.binary(group)}finally{a.destroy(group)}
      }
      const gltf=await new window.PlateGLTF.GLTFLoader().parseAsync(bytes,'')
      const group=gltf.scene
      let plan,triangles=0,textures=0
      group.traverse(node=>{
        plan??=node.userData.pelagos
        if(!node.isMesh)return
        triangles+=(node.geometry.index?.count??node.geometry.attributes.position.count)/3
        if(node.material.map?.image?.width)textures++
      })
      if(JSON.stringify(plan)!==JSON.stringify(expected))throw Error('GLB does not match '+id+' — rerun atlas:check')
      if(!triangles||!textures)throw Error('Incomplete GLB '+id)
      await studio.show(group)
      return {name:card.name,en:card.en,length:plan.length,beam:plan.beam,masts:plan.rig.masts.length,
        oars:plan.deck.oars,guns:plan.deck.guns,triangles,textures}
    },{id,url,cached})
    addLabel(i,info)
    const hero=await capture([azimuth,elevation])
    f.drawImage(hero,i%3*(w+gutter),Math.floor(i/3)*(h+caption+gutter),w,h)
    for(const [j,[,pose]] of columns.entries()){
      const x=label+j*cell,y=head+i*row
      g.drawImage(await capture(pose),x,y,cell-2,row-2)
      // Reject blank preview frames even when the CSS backdrop rendered.
      const rgba=g.getImageData(x,y,cell-2,row-2).data
      let dark=0
      for(let k=0;k<rgba.length;k+=4)if(rgba[k]+rgba[k+1]+rgba[k+2]<380)dark++
      assert(dark>350,'Empty '+id+' view '+j)
    }
    console.log(id,cached?'disk':'in memory',info.triangles,'triangles',info.textures,'textured meshes')
  }
  assert.deepEqual(errors,[])
  assert.deepEqual(outside,[])
  writeFileSync(out+'/views.jpg',grid.toBuffer('image/jpeg',95))
  writeFileSync(out+'/featured.jpg',cover.toBuffer('image/jpeg',95))
  console.log('Saved GLB views and featured ships to '+out)
}finally{await browser.close()}
