import {CanvasTexture,DoubleSide,MeshStandardMaterial,RepeatWrapping,SRGBColorSpace} from 'three'
import {mark} from './cloth.js'

// Small orthographic drafting textures. Use the chosen colours as soon as
// they're known. Before that, everything is drawn in the same blue ink.
const ink='#0d3448',pale='#9cdee3',gold='#ffc169'
export const trimTones={
  bronze:{gold:'#d58846',brass:'#915027'},
  gold:{gold:'#ffdc7c',brass:'#d59938'},
  silver:{gold:'#e7f3ff',brass:'#a6bfdb'},
  wood:{gold:'#b1703b',brass:'#6b351e'}
}
function sheet(draw){
  const paper=typeof document==='undefined'?new OffscreenCanvas(224,224):document.createElement('canvas')
  paper.width=paper.height=224
  // These tiny texture sheets are read back into Nova's atlas immediately.
  // Keep them on the CPU so sampling them never waits behind WebGPU work.
  const ctx=paper.getContext('2d',{willReadFrequently:true})
  ctx.scale(224/768,224/768)
  draw(ctx)
  const texture=new CanvasTexture(paper)
  texture.colorSpace=SRGBColorSpace
  return texture
}
const lines=(c,cols,rows,major,minor)=>{
  for(const [n,a] of [[cols,0],[rows,Math.PI/2]]){
    if(!n)continue
    c.save();c.translate(384,384);c.rotate(a)
    for(let i=0;i<=n;i++){
      c.fillStyle=i%4?minor:major
      c.fillRect(i*768/n-385.5,-384,i%4?2.5:4,768)
    }
    c.restore()
  }
}
function hull(c){
  const wash=c.createLinearGradient(0,0,0,768)
  wash.addColorStop(0,'#3f93a6');wash.addColorStop(.36,'#24667e');wash.addColorStop(1,'#12425a')
  c.fillStyle=wash;c.fillRect(0,0,768,768)
  lines(c,24,6,'#a7fcffb8','#91e6ed84')
}
function planks(c){
  const shades=['#8a4827','#9f562c','#934822','#ac6236','#a2592e']
  for(let i=0;i<24;i++){
    const y=i*32
    c.fillStyle=shades[(i*3)%5];c.fillRect(0,y,768,32)
    for(let j=0;j<4;j++){
      c.fillStyle=j%2?'#fdc17c27':'#30100927'
      c.fillRect((i*37+j*81)%380,y+7+5*j,240+i*3,3)
    }
    c.fillStyle='#351b14b0';c.fillRect(0,y,768,4)
    c.fillStyle='#ffdc9085';c.fillRect(0,y+5,768,2)
    c.fillStyle='#2a161369'
    for(let x=(i*61)%179;x<768;x+=179)c.fillRect(x,y,3,32)
  }
  const patina=c.createLinearGradient(0,0,0,768)
  patina.addColorStop(0,'#fcb05d31');patina.addColorStop(.4,'#36180f0a');patina.addColorStop(1,'#180d0ada')
  c.fillStyle=patina;c.fillRect(0,0,768,768)
}
// The copper mesh uses repeating world-space UVs. Draw one small tile of
// staggered courses, leaving the timber visible above the fitted sheets.
function copper(c){
  for(let row=0;row<6;row++){
    const y=row*128
    c.fillStyle=['#ae5933','#ba653b','#ad5630'][row%3]
    c.fillRect(0,y,768,128)
    c.fillStyle='#683720';c.fillRect(0,y,768,4)
    c.fillStyle='#e79755';c.fillRect(0,y+4,768,3)
    for(let x=192*(row%2);x<768;x+=384){
      c.fillStyle='#743d28';c.fillRect(x,y,4,128)
      for(let j=16;j<128;j+=24)c.fillRect(x+10,y+j,5,5)
    }
  }
}
function canvas(c,draft,emblem,border,focused){
  const {colors,plan}=draft
  const p={...plan.paint,sail:colors.sail||(draft.scene?'#f1e5c9':'#86c3ce'),gilt:colors.gilt||gold,trim:colors.trim||ink}
  const white=parseInt(p.sail.slice(1,3),16)+parseInt(p.sail.slice(3,5),16)>275
  const band=white?p.trim:p.gilt
  c.fillStyle=p.sail;c.fillRect(0,0,768,768)
  if(border===3)for(const x of [0,128,512,640]){
    c.fillStyle=band+'af';c.fillRect(x,0,64,768)
  }
  lines(c,12,0,'#0c344531','#0c344536')
  if(draft.scene){
    for(let i=0;i<12;i++){
      const x=i*64,g=c.createLinearGradient(x,0,x+64,0)
      g.addColorStop(0,'#4c2d1751');g.addColorStop(.35,'#ffefbe20');g.addColorStop(1,'#52331925')
      c.fillStyle=g;c.fillRect(x,0,64,768)
    }
    if(focused&&draft.accent){
      c.fillStyle=draft.accent+'69';c.fillRect(0,0,768,768)
    }
  }else if(!colors.sail)lines(c,0,6,'#d7ffff51','#d7ffff40')
  if(border){
    c.fillStyle=band
    for(const y of [18,696,740])c.fillRect(0,y,768,y===696?15:7)
    if(border===2)for(let i=0;i<12;i++){
      c.save();c.translate(32+i*64,723);c.rotate(Math.PI/4)
      c.fillRect(-11,-11,22,22);c.restore()
    }
  }
  const main=plan.rig.masts.reduce((a,b)=>a&&a.h>=b.h?a:b,null)
  if(emblem)mark(c,p,p.trim,p.gilt,main?.sail==='lateen')
}
export function drawingMaterials(draft){
  const materials={},colors=draft.colors
  const {armor,finish}=draft.plan
  const trim=trimTones[finish?.trimMaterial]
  // An explicit broad belt also changes the exposed plating. Older
  // designs without coverage keep their original timber draft.
  const full=(armor==='iron'||armor==='steel')&&finish?.coverage>=75
  const palette={
    hull:'#ffffff',deck:'#6aabb5',paint:colors.trim||'#287991',gold:pale,brass:'#7bc4d2',
    armor:'#497a91',steel:'#a8d6e3',
    oak:'#418298',walnut:ink,black:'#081f2a',red:colors.ink||'#8dd3d9',spar:'#bfe5e2',
    cannon:'#5894a6',window:'#113244',hemp:'#e1ffff',lamp:'#d7ffff',tar:'#1e5265',
    hot:'#eb9636',wire:'#97e1e9',cord:'#61a2b0',canvas:'#ffffff',edged:'#ffffff',rose:'#ffffff'
  }
  if(draft.scene)Object.assign(palette,{
    deck:'#c28f58',paint:colors.trim||'#204963',gold:'#efb159',brass:'#ecb459',
    armor:armor==='iron'?'#544e4b':'#607588',steel:'#a5b4c1',
    oak:'#a05c2f',walnut:'#4c2619',black:'#140f15',red:colors.ink||'#852f23',spar:'#884121',
    cannon:'#35343a',window:'#0e3047',hemp:'#e1be91',lamp:'#ffc369',tar:'#24191b',
    hot:draft.accent||'#ffb83b',wire:'#d39a54',cord:'#55362a',via:draft.via?.color
  })
  if(draft.scene&&trim)Object.assign(palette,trim)
  if(armor==='copper')Object.assign(palette,draft.scene?
    {armor:'#ffffff',steel:'#d58b50'}:{armor:'#a27358',steel:'#ffcb91'})
  function material(id){
    if(materials[id])return id
    const opts={name:'Draft / '+id,color:palette[id]||pale,side:DoubleSide,roughness:.88}
    if(id==='hull'){
      if(draft.scene&&full)Object.assign(opts,{color:draft.plan.paint.wood,metalness:.58,roughness:.55})
      else opts.map=sheet(draft.scene?planks:hull)
    }
    if(draft.scene&&(id==='armor'||id==='steel'))Object.assign(opts,{metalness:.56,roughness:id==='steel'?.38:.6})
    if(draft.scene&&id==='armor'&&armor==='copper'){
      opts.map=sheet(copper)
      opts.map.wrapS=opts.map.wrapT=RepeatWrapping
    }
    if(draft.scene&&['hot','gold','brass'].includes(id))Object.assign(opts,{roughness:.4,metalness:.35})
    if(draft.scene&&trim&&(id==='gold'||id==='brass')){
      const timber=finish.trimMaterial==='wood'
      opts.metalness=timber?0:.63
      opts.roughness=timber?.74:.35
    }
    if(draft.scene&&Number.isFinite(finish?.gloss)&&
        ['hull','paint','deck','oak','walnut','spar','gold','brass','armor','steel'].includes(id)){
      const wear=.01*(finish.age??0)*(1-.0081*(finish.care??0))
      const polished=opts.metalness>.2?.167:id==='deck'?.493:.251
      opts.roughness=.972+(polished-.972)*finish.gloss*.01*(1-.48*wear)
    }
    if(['canvas','rose','edged','focused'].includes(id)){
      opts.map=sheet(c=>canvas(c,draft,id==='rose',id==='canvas'?0:draft.plan.paint.border,id==='focused'))
      opts.color='#ffffff'
    }
    const m=materials[id]=new MeshStandardMaterial(opts)
    if(id==='via')m.emissive.copy(m.color).multiplyScalar(.72)
    if(id==='hot'||id==='wire'||id==='lamp')m.emissive.copy(m.color).multiplyScalar(draft.scene?(id==='hot'?.69:.08):(id==='hot'?.32:.23))
    return id
  }
  return {materials,material}
}
