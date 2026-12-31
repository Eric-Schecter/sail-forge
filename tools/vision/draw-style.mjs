// Synthetic profiles with independently constructed outlines and materials.
// Rendering uses numeric plans only. No reference picture or external asset.
import {chromium} from 'playwright-core'
import {existsSync,readFileSync,mkdirSync,writeFileSync,appendFileSync} from 'node:fs'
import {cards,compileCard} from '../../src/roles/archetypes/catalog.js'
import {applyConstraints} from '../../src/roles/mlp/retarget.js'
import {random} from '../../src/mesh.js'

const root='research/vision/style/profiles',index=root+'/frames.jsonl'
mkdirSync(root+'/frames',{recursive:true})
const done=new Set(existsSync(index)?readFileSync(index,'utf8').trim().split('\n').filter(Boolean).map(r=>JSON.parse(r).file):[])
const jobs=[]
for(let i=0;i<8;i++){
  const seed=67001+i*113
  for(const [j,card] of cards.entries()){
    const rng=random(seed*131+j)
    const p=compileCard(card,seed)
    const m=p.rig.masts
    // Change rig independently from hull identity. Include fully square
    // rigs on oared vessels and single-sail substitutions on mixed rigs.
    const change=(i+j)%8
    if(m.length&&change>=4){
      const pick=Math.floor(rng()*m.length)
      for(const [k,s] of m.entries()){
        if(change===4&&k!==pick)continue
        s.sail=change===5?'lateen':change===6?'square'+(1+Math.floor(2*rng())):
          ['gaff','lug','square1','square2','square3','square4','lateen'][Math.floor(7*rng())]
        if(s.sail.startsWith('square'))s.h=Math.max(s.h,Number(s.sail.at(-1))*16)
      }
    }
    const plan=applyConstraints({...p,loftVersion:2,endVersion:2,deckVersion:2,rigVersion:2,ornamentVersion:2,materialVersion:2})
    for(let view=0;view<4;view++){
      const az=[0,180,54,125][view]+(rng()-.5)*(view<2?38:41)
      const el=rng()*17-3
      const file='frames/'+[seed,card.id,view].join('-')+'.jpg'
      const key=Math.floor(2147483646*rng())
      if(!done.has(file))jobs.push({key,file,seed,az,el,id:card.id,plan,view,split:'train',style:['poster','gouache','print','twilight'][(i+j+view)%4]})
    }
  }
}
function draw({key,plan:p,az,el,style}){
  let s=key
  const r=()=>((s=Math.imul(s,1664525)+1013904223|0)>>>0)/4294967296
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=448
  const g=canvas.getContext('2d')
  g.scale(2,2)
  const line=(x,y,u,v,c='#331f19',width=.6)=>{
    g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.strokeStyle=c;g.lineWidth=width;g.stroke()
  }
  const poly=(pts,fill,stroke='#211a13',width=.5)=>{
    g.beginPath()
    for(let [x,y] of pts)g.lineTo(x,y)
    g.closePath();g.fillStyle=fill;g.fill()
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke()}
  }
  const gradient=(x,y,w,h,...colors)=>{
    let a=g.createLinearGradient(x,y,x+w,y+h)
    colors.forEach((c,i)=>a.addColorStop(i/(colors.length-1),c))
    return a
  }
  const d=p.deck,paint=p.paint,rig=p.rig.masts
  const palette={poster:['#4369d4','#93c9fb','#3966bd','#274687'],gouache:['#3182c3','#a2cdf1','#3f96bd','#224269'],
    print:['#cebf99','#fbf2db','#a7aeae','#848f92'],twilight:['#846281','#ffd49a','#665673','#2c354e']}[style]
  const horizon=118-el*1.55+20*(r()-.5)
  const wide=r()<.42,format=wide?28:0
  g.fillStyle='#808080';g.fillRect(0,0,224,224)
  g.beginPath();g.rect(0,format,224,224-2*format);g.clip()
  g.fillStyle=gradient(0,10,0,horizon-10,...palette.slice(0,2))
  g.fillRect(0,0,224,horizon)
  for(let i=0;i<24;i++){
    g.fillStyle='#fffefa0c';g.beginPath();g.ellipse(224*r(),horizon*r(),12+r()*38,1+r()*5,0,0,7);g.fill()
  }
  g.fillStyle=gradient(0,horizon,0,112,...palette.slice(2));g.fillRect(0,horizon,224,224-horizon)
  for(let i=0;i<500;i++){
    g.fillStyle=r()<.5?'#fbffff30':'#06103324'
    g.fillRect(224*r(),horizon+(224-horizon)*r(),2+r()*18,.25+r()*.65)
  }
  const angle=az*Math.PI/180,cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle))
  const L=151*(.96*cos+.12*sin),W=155*p.beam/p.length*(.55+.55*sin)
  const ht=13+W*.27+d.guns*3
  const top=ht+Math.max(0,...rig.map(m=>m.h*1.42))
  const back=d.raised*.45,fore=d.forward*.42
  const ext=cos*d.sprit*1.25
  const aft=-L*.5,front=L*.5
  const climb=sin*(8+el*.45)*(az>90?-1:1)
  const cover=Math.min((179+31*r())/(L+ext+W*(d.oars?1.6:1)),(188-format*2+r()*18)/(top+17))
  const x0=112+(r()-.5)*9,y0=Math.min(208-format,114+top*cover*.42+(r()-.5)*15)
  const flip=Math.cos(angle)<0?-1:1
  g.save();g.translate(x0,y0);g.scale(flip*cover,cover)
  g.translate(-ext*.35,0)
  g.transform(1,climb/L,0,1,0,0)
  let wood=paint.wood,trim=paint.trim,gold=paint.gilt,cloth=paint.sail
  const edge=style==='print'?'#412719':'#25190f'
  if(d.oars){
    const reach=15+W*(.2+sin*.85)
    for(let i=0;i<d.oars;i++){
      let x=aft+L*(.18+.67*i/d.oars)
      line(x,-ht*.57,x-reach,9,trim,1.5)
      line(x-reach*.8,5,x-reach,9,wood,2.8)
    }
  }
  const hull=[[aft-2,-ht],[front+6,-ht-3],[front-6,-3],[front-14,1],[aft+11,1],[aft-1,-4]]
  poly(hull,gradient(0,-ht,0,ht,wood,trim,'#21191a'),edge,1.25)
  for(let i=0;i<3;i++)line(aft+2,-ht+i*3,front-1,-ht+i*3-2,gold,.75)
  for(let t=0;t<d.guns;t++)for(let i=0;i<Math.max(3,L/10);i++){
    g.fillStyle='#150e12';g.fillRect(aft+6+i*9,-ht+5+t*4,2.8,2.6)
  }
  if(back>0){
    const b=back+2,w=L*.26+sin*W*.45
    poly([[aft-3,-ht-b],[aft+w*.7,-ht-b],[aft+w,-ht],[aft-1,-ht]],trim)
    for(let i=0;i<3;i++)line(aft-3,-ht-b+i*b/3,aft+w*(.69+i*.08),-ht-b+i*b/3,gold,.8)
    for(let i=0;i<w*.075;i++){
      g.fillStyle='#312326';g.fillRect(aft+i*8,-ht-b+2,3,b*.25)
    }
  }
  if(fore>0)poly([[front-21*cos,-ht-fore],[front+4,-ht-fore-2],[front,-ht],[front-24*cos,-ht]],trim)
  line(front-7,-ht,front+ext,-ht-ext*.29-2,wood,3)
  line(front-5,-ht-2,front+ext,-ht-ext*.29-4,gold,.65)
  const boxes=[]
  let last
  for(let [k,m] of rig.entries()){
    const x=aft+L*(m.x*.009+.05),y=-ht-1
    const h=m.h*1.32
    const w=m.w*(m.sail.startsWith('square')?.93*(sin+.54*cos):1.13*(.34+.66*cos))
    const head=y-h,foot=y-h*.16
    line(x,y,x,head-4,edge,1.65)
    line(x,head-2,x+(k?1:-1)*L*.18,y,edge,.45)
    if(last)line(last[0],last[1],x,head,edge,.4)
    if(r()<.77)poly([[x,head],[x,head-5],[x-12,head-2]],r()<.5?trim:gold,edge,.35)
    last=[x,head]
    const sail=(a,b,c,d,kind)=>{
      const pts=kind==='triangle'?[[a,b],[c,d],[(2*a+c)/3,d-3],[a-1,d+2]]:
        kind==='gaff'?[[a,b],[c,b+(d-b)*.18],[c,d],[a-2,d-1]]:
        [[a,b],[c,b-2],[c-1,d-2],[(c+a)/2,d-4],[a,d+1]]
      poly(pts,gradient(a,b,c-a,1,cloth,'#fff7df',cloth),edge,.48)
      g.save();g.clip()
      g.fillStyle=cloth+'b3';g.fillRect(a-4,b-4,c-a+9,d-b+10)
      g.fillStyle=gradient(a,b,c-a,0,'#3019175e','#61381d00','#30191738')
      g.fillRect(a-4,b-4,c-a+9,d-b+10)
      if(paint.emblem&&r()<.78){
        const px=a+(c-a)*(kind==='triangle'?.32:.5),py=b+(d-b)*(kind==='triangle'?.65:.47)
        const rad=Math.min(c-a,d-b)*(.13+r()*.1)
        const ink=r()<.55?trim:'#7a2324'
        if(r()<.55)poly([[px-rad,py-rad],[px+rad,py-rad],[px+rad*.8,py+.5*rad],[px,py+rad],[px-rad*.8,py+.5*rad]],ink,gold,1)
        else {g.fillStyle=ink;g.beginPath();g.arc(px,py,rad,0,7);g.fill()}
        line(px,py-rad*.62,px,py+rad*.62,gold,.9)
      }
      if(kind==='lug')for(let i=1;i<7;i++)line(a,b+(d-b)*i/7,c,b+(d-b)*i/7+2,edge,1)
      g.restore()
      if(kind==='triangle')line(a,b,c,d,edge,1.3)
      else line(a-2,b,c+2,b+(kind==='gaff'?(d-b)*.18:-2),edge,1.35)
      for(const point of pts){
        const z=new DOMPoint(...point).matrixTransform(g.getTransform())
        corners.push([z.x/448,z.y/448])
      }
    }
    const corners=[]
    if(m.sail.startsWith('square')){
      const n=Number(m.sail.at(-1))
      for(let j=0;j<n;j++){
        let width=w*(.77+.23*(j+1)/n)
        sail(x-width/2,head+(foot-head)*j/n,x+width/2,head+(foot-head)*(j+1)/n,'square')
      }
    }else sail(x-w*.38,head,x+w*.62,foot,m.sail==='lateen'?'triangle':m.sail)
    const xs=corners.map(c=>c[0]),ys=corners.map(c=>c[1])
    boxes.push([Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)])
  }
  g.restore()
  if(style==='twilight'||r()<.25){g.fillStyle='#1815364a';g.fillRect(0,0,224,224)}
  if(r()<.28){
    g.fillStyle='#ffffffda';g.fillRect(r()*110+22,format+6,20+r()*42,2)
    g.fillRect(3,format+4,4,4)
  }
  const image=document.createElement('canvas')
  image.width=image.height=224
  image.getContext('2d').drawImage(canvas,0,0,224,224)
  return {bytes:image.toDataURL('image/jpeg',.7+.24*r()).split(',')[1],boxes}
}

if(jobs.length){
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const page=await browser.newPage()
    for(const job of jobs){
      const {bytes,boxes}=await page.evaluate(draw,job)
      writeFileSync(root+'/'+job.file,Buffer.from(bytes,'base64'))
      if(boxes.length)job.boxes=boxes
      appendFileSync(index,JSON.stringify(job)+'\n')
    }
  }finally{await browser.close()}
}
console.log('Synthetic profiles',done.size+jobs.length)
