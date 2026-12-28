import * as T from 'three'
import {random,PI,sin,cos} from './mesh.js'

export const paints = [
  ['皇家靛蓝','#253e64','#a42b22','#ac6236','#ffe5ad'],
  ['朱砂红','#872e25','#b52f1a','#b8683d','#ffe6b4'],
  ['松石绿','#1a5d58','#d55d22','#bf7f43','#ffe3ad'],
  ['黑曜金','#25212a','#9b3025','#815338','#ffdfa6'],
  ['雾海蓝','#48687a','#305784','#996147','#ffefcd']
]
const cache=new Map()
function canvas(key,w,h,draw) {
  if(cache.has(key))return cache.get(key)
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  const ctx=c.getContext('2d')
  draw(ctx,w,h,random(75454))
  const tex=new T.CanvasTexture(c)
  tex.colorSpace=T.SRGBColorSpace
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.anisotropy=8
  tex.name=key
  // These maps are entirely opaque. Save painted surfaces as JPEG in GLB.
  tex.userData.mimeType='image/jpeg'
  cache.set(key,tex)
  return tex
}

// Long board runs under a thin coat of coloured varnish. Neutral diffuse
// values let a refit change the paint without rebaking the wood grain.
export function enamel(){
  return canvas('Lacquered strakes',1024,512,(c,w,h,r)=>{
    for(let row=0;row<8;row++){
      const y=row*h/8,value=Math.round(236+r()*18)
      c.fillStyle='rgb('+[value,value,value]+')'
      c.fillRect(0,y,w,64)
      for(let j=0;j<197;j++){
        const start=r()*w-190,v=y+2+60*r(),magnitude=.2+1.5*r()
        c.strokeStyle=r()<.34?'#fff5d825':'#311b1112'
        c.lineWidth=.42+1.25*r()
        c.beginPath()
        for(let k=0;k<=22;k++)c.lineTo(start+k*10,v+magnitude*sin(.61*k+row+start*.03))
        c.stroke()
      }
      const join=Math.floor(87+r()*(w-174))
      c.fillStyle='#3019064f';c.fillRect(join,y,2,64)
      for(const x of [join-9,join+9])for(const dy of [12,52]){
        c.beginPath();c.arc(x,y+dy,1.61,0,Math.PI*2);c.fill()
      }
      c.fillStyle='#2e1a1469';c.fillRect(0,y,1024,2)
      c.fillStyle='#fff3db45';c.fillRect(0,y+2,1024,1.62)
    }
  })
}

function timber() {
  return canvas('Caulked oak',1024,512,(c,w,h,r)=>{
    for(let i=0;i<16;i++){
      const y=i*32
      const col=Math.floor(191+r()*54)
      c.fillStyle='rgb('+[col,col,col]+')'
      c.fillRect(0,y,w,32)
      for(let j=0;j<130;j++){
        const x=r()*w, offset=r()*32+y
        c.lineWidth=r()*1.7+.3
        c.strokeStyle=r()>.7?'rgba(255,246,210,.2)':'rgba(64,24,10,.14)'
        c.beginPath()
        for(let k=0;k<17;k++) c.lineTo(x+k*11,offset+sin(x+j+k*.4)*r()*1.8)
        c.stroke()
      }
      const g=c.createLinearGradient(0,y,0,y+32)
      g.addColorStop(0,'#1d0a04ee');g.addColorStop(.06,'#2e1508aa')
      g.addColorStop(.085,'#ffdda980');g.addColorStop(.18,'#ffdb8b16')
      g.addColorStop(.65,'#31100600');g.addColorStop(1,'#31100666')
      c.fillStyle=g;c.fillRect(0,y,w,32)
      for(let x=(i*193)%340;x<w;x+=342){
        c.fillStyle='#361b0aaf';c.fillRect(x,y,2,32)
        for(let a of [-5,6])for(let b of [9,24]){
          c.beginPath();c.arc(x+a,y+b,1.75,0,2*PI);c.fill()
        }
      }
    }
  })
}

function cloth(crest,ink){
  return canvas(crest?'Rose '+ink:'Canvas',768,768,(c,w,h,r)=>{
    c.fillStyle='#fffdfa';c.fillRect(0,0,w,h)
    for(let i=0;i<12;i++) {
      const x=i*64
      const g=c.createLinearGradient(x,0,x+64,0)
      for(const [t,v] of [[0,'#8158308a'],[.04,'#ab793b30'],[.1,'#ffffff00'],[.65,'#ffffff00'],[.97,'#92663827'],[1,'#a475322e']])g.addColorStop(t,v)
      c.fillStyle=g;c.fillRect(x,0,64,h)
      c.fillStyle='rgba(160,100,50,'+r()*.075+')';c.fillRect(x,0,64,h)
    }
    for(let i=0;i<38000;i++){
      c.fillStyle='rgba(120,73,40,'+r()*.09+')'
      c.fillRect(r()*w,r()*h,1+r()*1.7,1+r()*7)
    }
    for (const y of [16,550,571,746]){
      c.fillStyle='#8851246a';c.fillRect(0,y,w,2)
      c.fillStyle='#fffbeeb0';c.fillRect(0,y+2,w,2)
    }
    c.strokeStyle='#84512877';c.lineWidth=5;c.strokeRect(7,7,754,754)
    if(!crest)return
    c.save()
    c.translate(384,356)
    c.scale(.78,1)
    c.globalCompositeOperation='multiply'
    c.strokeStyle=ink
    for(const radius of [118,128]){
      c.lineWidth=radius===118?3:7;c.beginPath();c.arc(0,0,radius,0,PI*2);c.stroke()
    }
    for(let i=0;i<8;i++){
      const radius=i%2===0?245:181
      for(let s of [-1,1]){
        c.fillStyle=s>0?ink:'#792518'
        c.beginPath();c.moveTo(0,-radius);c.lineTo(44*s,-54);c.lineTo(0,0);c.closePath();c.fill()
      }
      c.rotate(PI/4)
    }
    c.restore()
    for(const [a,b] of [[30,ink],[24,'#efbf6c'],[16,'#8d3022']]){
      c.beginPath();c.fillStyle=b;c.arc(384,356,a,0,PI*2);c.fill()
    }
  })
}

export function palette(index) {
  const [,paint,red,wood,sail]=paints[index]
  const mat=(color,map=null,metalness=.035,roughness=.77)=>new T.MeshStandardMaterial({
    color,side:T.DoubleSide,vertexColors:true,map,metalness,roughness
  })
  const all={
    hull:mat(wood,timber()),deck:mat('#e8ae6c',timber()),paint:mat(paint),
    brass:mat('#e4a346',null,.44,.37),gold:mat('#ffd478',null,.38,.4),
    walnut:mat('#542915'),spar:mat('#9b5428'),oak:mat('#cb8447'),
    tar:mat('#271b19'),cord:mat('#463025'),hemp:mat('#b58250'),
    red:mat(red),cannon:mat('#343237',null,.48,.43),black:mat('#100f16'),
    window:mat('#335561',null,.25,.21),lamp:mat('#ffcf65'),
    canvas:mat(sail,cloth(false,red)),rose:mat(sail,cloth(true,red))
  }
  all.lamp.emissive.set('#e8842b')
  for(const [name,m] of Object.entries(all)){
    m.name=name
    m.vertexColors=!!m.map || name==='paint'
  }
  return all
}
