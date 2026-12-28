import {CanvasTexture,SRGBColorSpace} from 'three'
function fabric(){
  const c=document.createElement('canvas')
  c.width=c.height=768
  return c.getContext('2d')
}
function embed(mat,c){
  mat.map=new CanvasTexture(c.canvas)
  mat.map.colorSpace=SRGBColorSpace
  mat.map.anisotropy=4
  mat.color.set(0xffffff)
  mat.addEventListener('dispose',()=>mat.map.dispose())
}
function badge(c,emblem,triangular,light){
  c.save()
  c.translate(384,380)
  if(triangular)c.scale(.49,.46)
  c.scale(.83,1)
  const dark=light?'#bd7541':'#822813'
  const bright=light?'#ffdd94':'#b8351b'
  c.lineWidth=9
  c.strokeStyle=dark
  const disc=(r,color)=>{
    c.fillStyle=color
    c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill()
  }
  function circle(r){
    c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke()
  }
  if(emblem===2){
    for(let i=0;i<20;i++){
      c.rotate(Math.PI/10)
      c.fillStyle=i%2?bright:dark
      c.beginPath();c.moveTo(-15,-126)
      c.quadraticCurveTo(-23,-171,0,-(i%2?209:248))
      c.quadraticCurveTo(-2,-174,15,-126);c.fill()
    }
    circle(109);disc(93,bright)
    c.lineWidth=4;circle(78)
    disc(17,dark)
  }else{
    circle(122);c.lineWidth=4;circle(137)
    for(let i=0;i<8;i++){
      for(const dir of [-1,1]){
        c.beginPath();c.moveTo(0,0)
        c.lineTo(46*dir,-57);c.lineTo(0,i%2?-171:-249);c.closePath()
        c.fillStyle=dir<0?dark:bright;c.fill()
      }
      c.rotate(Math.PI/4)
    }
    disc(32,dark);disc(25,bright);disc(16,'#833021')
  }
  c.restore()
}
// Pigment is baked into the GLB texture so the pattern stays legible even
// when the canvas is dyed nearly black or the emblem contrasts with red.
export function dyedCloth(m,p,triangular){
  const rgb=[1,3,5].map(i=>parseInt(p.sail.slice(i,i+2),16))
  const luma=rgb[0]*.30+rgb[1]*.59+rgb[2]*.11
  const dark=luma<82
  const lightInk=luma<149
  if(!lightInk&&!triangular&&p.emblem!==2)return
  const undyed=m.canvas.map.image
  const base=fabric()
  base.drawImage(undyed,0,0)
  base.globalCompositeOperation='multiply'
  base.fillStyle=p.sail
  base.fillRect(0,0,768,768)
  base.globalCompositeOperation='source-over'
  if(dark){
    for(let j=0;j<12;j++){
      const grad=base.createLinearGradient(64*j,0,64*(j+1),0)
      for(const [t,col] of [[0,'#08071266'],[.11,'#aba6bc25'],[.43,'#a0b8cc30'],[.97,'#73799d09']])grad.addColorStop(t,col)
      base.fillStyle=grad;base.fillRect(64*j,0,64,768)
      base.fillStyle='#e6cda433';base.fillRect(64*j+2,0,1.6,768)
    }
    for(const y of [12,735,745]){
      base.fillStyle='#d8ae6875';base.fillRect(0,y,768,4)
    }
  }
  if(lightInk)embed(m.canvas,base)
  if(p.emblem){
    const crest=fabric()
    crest.drawImage(base.canvas,0,0)
    badge(crest,p.emblem,triangular,lightInk)
    crest.globalCompositeOperation='multiply'
    crest.globalAlpha=.39
    crest.drawImage(undyed,0,0)
    embed(m.rose,crest)
  }
}
