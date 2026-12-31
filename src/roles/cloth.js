import {CanvasTexture,SRGBColorSpace} from 'three'
import {dyedCloth} from '../design/canvas.js'
import {royalArms} from './heraldry.js'
import {crescent} from './crescent.js'
import {random} from '../mesh.js'

const tau=2*Math.PI
const paper=()=>{
  const c=document.createElement('canvas')
  c.width=c.height=768
  return c.getContext('2d')
}
function painted(mat,c,name){
  const tex=new CanvasTexture(c.canvas)
  tex.name=name
  tex.colorSpace=SRGBColorSpace
  tex.anisotropy=8
  tex.userData.mimeType='image/jpeg'
  mat.map=tex
  mat.color.set(0xffffff)
  mat.addEventListener('dispose',()=>tex.dispose())
}
function tone(str){
  return [1,3,5].reduce((a,b,i)=>a+parseInt(str.slice(b,b+2),16)*[.28,.59,.13][i],0)
}
function pen(c){
  const polygon=(color,...pts)=>{
    c.fillStyle=color;c.beginPath()
    for(const [x,y] of pts)c.lineTo(x,y)
    c.closePath();c.fill()
  }
  const line=(color,weight,...pts)=>{
    c.strokeStyle=color;c.lineWidth=weight;c.beginPath()
    for(const [x,y] of pts)c.lineTo(x,y)
    c.stroke()
  }
  const ring=(r,color,width,x=0,y=0)=>{
    c.strokeStyle=color;c.lineWidth=width
    c.beginPath();c.arc(x,y,r,0,tau);c.stroke()
  }
  return {ring,polygon,line}
}
function trim(c,p,primary,accent){
  const {polygon}=pen(c)
  const band=(y,w,color)=>{c.fillStyle=color;c.fillRect(0,y,768,w)}
  c.save()
  c.globalAlpha=.95
  for(const [y,w] of [[8,8],[24,3],[688,5],[704,31],[743,6]])band(y,w,primary)
  band(746,4,accent)
  if(p.border===2){
    for(let i=0;i<12;i++){
      const x=64*i+32
      polygon(p.trim,[x-20,719],[x,706],[x+20,719],[x,732])
      polygon(p.gilt,[x-7,719],[x,713],[x+7,719],[x,725])
    }
    for(const flip of [1,-1]){
      c.save()
      if(flip<0){c.translate(768,0);c.scale(-1,1)}
      c.fillStyle=primary;c.fillRect(9,12,6,708)
      polygon(primary,[11,696],[11,593],[26,670],[106,696])
      polygon(primary,[11,26],[11,108],[21,43],[91,26])
      c.restore()
    }
  }
  c.restore()
}

export function mark(c,p,dark,bright,triangle=false,glow=0){
  if(p.emblem===9)return crescent(c,p,true,triangle)
  if(p.emblem===8)return royalArms(c,p,triangle,glow)
  const {ring,line,polygon}=pen(c)
  const ink=tone(p.sail)>132?dark:bright
  const alt=tone(p.sail)>132?'#be8036':'#ffe5aa'
  c.save()
  if(triangle){c.translate(538,526);c.scale(.65,.69)}
  else{c.translate(384,363);c.scale(.79,.97)}
  const star=(x,y,r,n,color)=>{
    const pts=[]
    for(let i=0;i<n*2;i++){
      const a=tau*i/(2*n),v=i%2?r*.36:r
      pts.push([x+Math.sin(a)*v,y-Math.cos(a)*v])
    }
    polygon(color,...pts)
  }
  const mirror=draw=>{
    for(const s of [-1,1]){
      c.save();c.scale(s,1);draw();c.restore()
    }
  }
  const glyph=(color,path)=>{
    c.fillStyle=color
    c.fill(new Path2D(path))
  }
  if(p.emblem===1){
    ring(143,ink,6);ring(156,ink,4);ring(121,alt,4)
    for(let i=0;i<32;i++){
      c.rotate(tau/32)
      line(ink,i%4?3:6,[0,-147],[0,i%4?-162:-179])
    }
    for(let i=0;i<8;i++){
      const h=i%2?161:i===0?261:229
      polygon(ink,[-46,-50],[0,-h],[46,-50],[0,0])
      polygon(alt,[0,-h+14],[35,-51],[0,-26])
      c.rotate(tau/8)
    }
    ring(40,ink,18);ring(31,p.gilt,11)
    polygon(ink,[0,-24],[24,0],[0,24],[-24,0])
  }else if(p.emblem===2){
    for(let i=0;i<24;i++){
      c.rotate(tau/24)
      c.fillStyle=i%2?ink:'#dc9041'
      c.beginPath();c.moveTo(-12,-118)
      c.quadraticCurveTo(-34,-164,0,i%2?-221:-186)
      c.quadraticCurveTo(-6,-162,12,-118);c.fill()
    }
    ring(102,ink,15);ring(76,ink,5)
    for(let i=0;i<8;i++){
      polygon(ink,[0,-72],[17,-17],[0,0],[-17,-17])
      c.rotate(tau/8)
    }
    ring(32,ink,12);ring(20,alt,19)
    for(const sign of [-1,1]){
      c.save();c.scale(sign,1)
      for(let i=0;i<7;i++){
        const a=.11+i*.163
        const x=237*Math.cos(a),y=237*Math.sin(a)
        c.save();c.translate(x,y);c.rotate(a)
        polygon(ink,[0,15],[-4,-19],[13,-37],[19,-14]);c.restore()
      }
      c.restore()
    }
  }else if(p.emblem===4){
    // Mirrored pinions, with individual pinched feather tips.
    mirror(()=>{
      for(let j=0;j<5;j++){
        c.save()
        c.translate(36+j*7,-45+j*40);c.rotate(.055*j)
        c.scale(1-j*.17,1)
        glyph(ink,'M0 0 Q80 -46 150 -45 Q213 -53 264 -118 Q235 -18 154 -16 Q77 -16 0 35Z')
        c.restore()
      }
    })
    ring(67,ink,11);ring(56,alt,5)
    star(0,0,55,8,ink)
    polygon(ink,[0,207],[-28,115],[0,79],[28,115])
    star(0,-128,41,4,ink)
  }else if(p.emblem===5){
    ring(201,ink,7);ring(185,alt,5)
    glyph(ink,'M80 -137 A161 161 0 1 0 109 119 A137 137 0 0 1 80 -137Z')
    star(73,-4,84,8,ink)
    for(let i=0;i<12;i++){
      c.rotate(tau/12)
      star(0,223,i%3?12:25,4,ink)
    }
  }else if(p.emblem===6){
    ring(189,ink,8);ring(204,alt,5)
    glyph(ink,'M0 -185 C-94 -93 -19 -92 -10 46 H10 C19 -92 94 -93 0 -185Z')
    mirror(()=>{
      glyph(ink,'M25 45 C28 -73 156 -122 152 -20 Q148 24 94 23 C121 -39 68 -46 44 45Z')
      glyph(ink,'M24 70 Q38 112 92 93 Q72 135 16 95Z')
      for(let i=0;i<7;i++){
        c.rotate(-.32)
        polygon(ink,[0,-213],[11,-233],[0,-254],[-11,-233])
      }
    })
    line(ink,16,[-70,57],[70,57]);star(0,118,49,4,ink)
  }else if(p.emblem===7){
    const drawShield=(scale,col)=>{
      c.save();c.scale(scale,scale)
      glyph(col,'M-172 -134 Q-59 -125 0 -169 Q59 -125 172 -134 C176 87 137 126 0 206 C-137 126 -176 87 -172 -134Z')
      c.restore()
    }
    drawShield(1,ink);drawShield(.93,p.sail);drawShield(.88,ink)
    polygon(p.sail,[-26,-148],[26,-148],[26,163],[0,178],[-26,163])
    line(p.sail,46,[-152,-34],[152,-34])
    for(const s of [-1,1])star(s*79,52,35,4,p.sail)
    star(0,-216,41,5,ink)
  }else{
    // An original merchant's mark. Diamond, anchor and two sheaves.
    ring(165,ink,9);ring(181,alt,5)
    line(ink,10,[0,-222],[211,0],[0,219],[-211,0],[0,-222])
    ring(28,ink,15,0,-95)
    line(ink,23,[0,-68],[0,125])
    line(ink,18,[-70,-46],[70,-46])
    for(const sign of [-1,1]){
      c.save();c.scale(sign,1)
      c.strokeStyle=ink;c.lineWidth=20;c.beginPath();c.moveTo(0,122)
      c.quadraticCurveTo(78,112,97,45);c.stroke()
      polygon(ink,[65,55],[112,0],[128,66])
      for(let j=0;j<6;j++){
        c.save();c.rotate(-j*.19)
        polygon(ink,[212,0],[201,-25],[212,-44],[224,-25])
        c.restore()
      }
      c.restore()
    }
  }
  c.restore()
}

// Bake a single texture per kind of cloth. Triangular sails keep the original
// plain weave, so a square-sail hem never stretches across a jib.
export function dress(m,p,mainForm,glow=0){
  if(!(p.emblem&&mainForm==='lateen')&&p.emblem<=2&&p.border!==3&&(!p.border||!mainForm?.startsWith('square'))){
    dyedCloth(m,p,mainForm==='lateen')
    return
  }
  const linen=m.canvas.map.image,base=paper()
  const dark=tone(p.trim)>131?'#16526a':p.trim
  const bright=p.gilt
  const edge=tone(p.sail)>133?dark:bright
  const color=p.sail
  base.fillStyle=color;base.fillRect(0,0,768,768)
  // Sparse highlights are woven into the texture. Only the measured density
  // is saved, so a re-export or edit needs no pixels from the original image.
  if(p.flecks){
    const roll=random(317)
    base.save()
    for(let i=0;i<3*p.flecks;i++){
      const x=36+696*roll(),y=42+628*roll(),r=2+6*roll()**3
      base.fillStyle=roll()<.3?p.gilt:'#f4f7ff'
      base.globalAlpha=.55+.45*roll()
      base.beginPath()
      base.ellipse(x,y,r,r,0,0,tau)
      base.fill()
      if(r>6){
        base.fillRect(x-1.4,y-2*r,2.8,4*r)
        base.fillRect(x-2*r,y-1.4,4*r,2.8)
      }
    }
    base.restore()
  }
  if((p.emblem===8||p.emblem===9)&&mainForm==='lateen'){
    // Bias-cut hems parallel to the long yard and the scalloped foot.
    for(const [delta,stroke,weight] of [[7,'#5f361b',9],[16,p.gilt,5],[22,'#8c521f',2]]){
      base.beginPath()
      base.moveTo(0,726+delta)
      base.lineTo(768-delta,delta*1.94)
      base.lineTo(768-delta,768-delta)
      base.lineTo(0,726-delta)
      base.strokeStyle=stroke
      base.lineWidth=weight
      base.stroke()
    }
  }
  if(p.border===3){
    base.save()
    base.globalAlpha=p.stripe?.96:.8
    base.fillStyle=p.stripe||(tone(p.sail)>133?dark:'#f5dfb2')
    if(p.stripe)for(let x=64;x<768;x+=128)base.fillRect(x,0,64,768)
    else for(const x of [0,128,512,640])base.fillRect(x,0,64,768)
    base.restore()
  }
  // A lateen coat already owns a bias-cut hem. Avoid painting a second
  // horizontal square-sail band across its torn foot.
  if(p.border&&p.emblem!==9&&!(p.emblem===8&&mainForm==='lateen'&&glow))
    trim(base,p,edge,p.border===1?bright:p.trim)
  const layer=(c,main)=>{
    c.drawImage(base.canvas,0,0)
    if(main)mark(c,p,dark,bright,mainForm==='lateen',glow)
    else if(p.emblem===9)crescent(c,p,false)
    c.globalCompositeOperation='multiply';c.drawImage(linen,0,0)
    c.globalCompositeOperation='source-over'
    for(let i=1;i<12;i++){
      c.fillStyle='#4c250d2e';c.fillRect(i*64-1,0,1.9,768)
      c.fillStyle='#fff6d81c';c.fillRect(i*64+1,0,2,768)
    }
    return c
  }
  if(p.border||p.emblem===9){
    m.edged=m.canvas.clone()
    m.edged.name='Woven bands'
    painted(m.edged,layer(paper(),false),'Woven hem')
  }
  if(p.emblem)painted(m.rose,layer(paper(),true),'House device')
}
