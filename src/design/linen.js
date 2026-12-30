import {CanvasTexture,SRGBColorSpace} from 'three'
import {random} from '../mesh.js'

const size=768
function paper(width=size,height=width){
  const canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  return canvas.getContext('2d')
}

// Build a small repeat of alternating warp and weft. The long slubs share
// one value over several crossings. Keep the coarse weather layer untiled.
function weave(c,rng,craft,wear){
  const tile=paper(192),g=tile.createImageData(192,192)
  const yarn=Array.from({length:192},()=>rng()*(8-4*craft))
  for(let y=0,i=0;y<192;y++)for(let x=0;x<192;x++){
    const warp=((x^y)&2)===0
    const thread=warp?x:y
    const dye=(thread&1?1:10)+yarn[thread]+rng()*8
    g.data[i++]=255-.64*dye
    g.data[i++]=255-.86*dye
    g.data[i++]=255-dye
    g.data[i++]=255
  }
  tile.putImageData(g,0,0)
  c.fillStyle=c.createPattern(tile.canvas,'repeat')
  c.fillRect(0,0,size,size)
  for(const n of [17,72,224]){
    const fibre=paper(n),field=fibre.createImageData(n,n)
    for(let i=0;i<field.data.length;i+=4){
      field.data[i]=105;field.data[i+1]=71;field.data[i+2]=37
      const k=rng()
      field.data[i+3]=k*k*k*k*(9+wear*110)
    }
    fibre.putImageData(field,0,0)
    c.drawImage(fibre.canvas,0,0,size,size)
  }
}

function stitched(c,path,craft){
  c.save()
  c.strokeStyle='#562d1d86';c.lineWidth=1.8
  c.setLineDash([5-2*craft,2.2]);c.stroke(path)
  c.translate(.85,.75)
  c.strokeStyle='#fff9d9df';c.lineWidth=1.08;c.stroke(path)
  c.restore()
}

function clothLayer(rng,craft,wear){
  const c=paper()
  weave(c,rng,craft,wear)
  const seams=new Path2D()
  // Align with the existing twelve cloth widths, including the dyed ones.
  for(let i=0;i<12;i++){
    const x=64*i
    const crease=c.createLinearGradient(x-5,0,x+59,0)
    for(const [a,col] of [[0,'#4c221300'],[.071,'#70453076'],[.089,'#fff6dfd9'],[.148,'#76472842'],[.306,'#98511900']])
      crease.addColorStop(a,col)
    c.fillStyle=crease;c.fillRect(x-5,0,64,size)
    c.fillStyle='rgba(140,84,41,'+rng()*(.033+.17*wear+.048*(1-craft))+')'
    c.fillRect(x,0,64,size)
    seams.moveTo(x+4,10);seams.lineTo(x+4,758)
    // Intermittent, staggered end joins across the widths of canvas.
    const y=90+Math.round(563*rng())
    if(rng()>.47){
      c.fillStyle='#69402967';c.fillRect(x+4,y,58,1.6)
      c.fillStyle='#fffaeaab';c.fillRect(x+4,y+2,58,1.6)
      seams.moveTo(x+4,y-3);seams.lineTo(x+63,y-3)
    }
  }
  for(const y of [20,546,575,742]){seams.moveTo(12,y);seams.lineTo(756,y)}
  stitched(c,seams,craft)
  // Chafe at the head and spray along the foot, with uneven watermarks
  // around the two clews. A transparent wash leaves heraldry readable.
  const rim=c.createLinearGradient(0,0,0,size)
  rim.addColorStop(0,'#5e3719a3');rim.addColorStop(.125,'#89501e00')
  rim.addColorStop(.71,'#73401b00');rim.addColorStop(.97,'#774527b0');rim.addColorStop(1,'#402619e8')
  c.fillStyle=rim;c.globalAlpha=.14+.78*wear;c.fillRect(0,0,size,size)
  for(let j=0;j<64;j++){
    const x=rng()*size,y=j%3?size-rng()*109:rng()*63,r=8+rng()*82
    const spot=c.createRadialGradient(x,y,0,x,y,r)
    spot.addColorStop(0,'#64371d59');spot.addColorStop(1,'#64371d00')
    c.fillStyle=spot;c.globalAlpha=(.046+.67*wear)*rng()
    c.fillRect(x-r,y-r,2*r,2*r)
  }
  c.globalAlpha=1
  return c.canvas
}

// Reinforcement cloth fans out from a clew. The old UVs also serve jibs
// and lateens, so only add these darts to known rectangular sheets.
function corner(c,side,craft){
  c.save()
  c.translate(side===1?10:758,748);c.scale(side,-1)
  c.beginPath();c.moveTo(0,0);c.lineTo(126,0);c.quadraticCurveTo(46,32,0,156)
  c.closePath();c.fillStyle='#7b49293a';c.fill()
  const darts=new Path2D()
  darts.moveTo(116,0);darts.quadraticCurveTo(42,32,0,145)
  for(const [x,y] of [[23,87],[49,48],[78,24]]){
    darts.moveTo(4,4);darts.lineTo(x,y)
  }
  stitched(c,darts,craft)
  c.restore()
}

function patch(c,rng,craft,strength,triangle){
  c.save()
  c.globalAlpha=Math.min(1,strength)
  // Leave the central device untouched. A lateen uses the lower-right
  // half of its texture and the upper-left corner is never sampled.
  c.translate(64*(triangle||rng()<.5?10:1)+32,366+234*rng())
  c.rotate((rng()-.5)*(.24-.18*craft))
  const w=39+rng()*15,h=32+rng()*53
  c.fillStyle='#69412ca3';c.fillRect(-w/2-1,-h/2-1,w+3,h+3)
  c.fillStyle='#ffeac18c';c.fillRect(-w/2,-h/2,w,h)
  const stitches=new Path2D()
  stitches.rect(3-w/2,3-h/2,w-6,h-6)
  stitched(c,stitches,craft)
  c.restore()
}

export function weatherLinen(materials,plan){
  if(!plan.rig.masts.length)return
  const {age,craft,care}=plan.finish
  const years=age*.01,quality=craft*.01
  const wear=years*(1-.0082*care)
  // Identical seeds on different rigs still give each bolt its own joins.
  // Moving a slider never shifts a seam or a stain.
  let seed=plan.seed^0x3db9c341
  for(const mast of plan.rig.masts)for(const ch of mast.sail)seed=Math.imul(seed^ch.charCodeAt(0),16777619)
  const rng=random(seed)
  const cloth=clothLayer(rng,quality,wear)
  const main=plan.rig.masts.reduce((a,b)=>a&&a.h>=b.h?a:b,null)
  const primary=plan.paint.emblem?'rose':main?.sail?.startsWith('square')&&materials.edged?'edged':'canvas'
  for(const key of ['canvas','rose','edged']){
    const mat=materials[key]
    if(!mat?.map||key==='rose'&&!plan.paint.emblem)continue
    const src=mat.map,c=paper()
    c.drawImage(src.image,0,0)
    c.globalCompositeOperation='screen'
    const sun=c.createLinearGradient(0,0,size*.31,size)
    sun.addColorStop(0,'#ffebba');sun.addColorStop(1,'#7c573a')
    c.fillStyle=sun;c.globalAlpha=years*(.132+.17*wear)
    c.fillRect(0,0,size,size)
    c.globalAlpha=1;c.globalCompositeOperation='multiply';c.drawImage(cloth,0,0)
    c.globalCompositeOperation='source-over'
    if(key==='edged'||key==='rose'&&main?.sail?.startsWith('square')){
      corner(c,1,quality);corner(c,-1,quality)
    }
    // A repeated repair square reads as a painted badge on torn cloth.
    if(key===primary&&wear>.39&&!plan.finish.tatter)patch(c,rng,quality,(wear-.39)*4,main.sail==='lateen')
    const tex=new CanvasTexture(c.canvas)
    tex.name='Linen · '+key
    tex.colorSpace=SRGBColorSpace;tex.flipY=src.flipY;tex.anisotropy=8
    tex.wrapS=src.wrapS;tex.wrapT=src.wrapT
    tex.userData.mimeType='image/jpeg'
    mat.map=tex
    mat.roughness=.865-.101*quality+.122*wear
    mat.addEventListener('dispose',()=>tex.dispose())
  }
}
