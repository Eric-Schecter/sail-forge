// Whole-scene synthetic domain shifts. Neither the labels nor the design
// brief select a weather preset. Keep all views of one seed in one split.
export const styleRuns=[
  ['test',62003,'azure-toon'],['test',62141,'copper-haze'],
  ['val',62303,'lilac-dawn'],
  ['train',62593,'lagoon'],['train',63317,'squall'],
  ['train',64123,'paper-sea'],['train',65327,'ember']
]

// Separate post-freeze evaluation. It never contributes to styleRuns.
export const calibrationRuns=[['test',71993,'mist-overcast']]
export const contourRuns=[['test',83111,'glacier-daybreak']]

export function styleJobs({cards,random,setSail,labels,styles=styleRuns,shuffleSeed=61437}){
  const rng=random(shuffleSeed)
  const order=cards.filter(c=>c.centre.stations.length).map(c=>({id:c.id,k:rng()}))
    .sort((a,b)=>a.k-b.k).map(x=>x.id)
  return function styleJob(plan,id,split,seed,rnd){
    const row=styles.find(r=>r[1]===seed)
    const style=row[2]
    const pass=styles.filter(r=>r[0]===split).indexOf(row)
    const rank=order.indexOf(id)
    // Complementary assignments within each pair of seeds. Every masted
    // hull keeps an untouched example and gets a new rig in the other.
    const edited=rank>=0&&(rank+pass)%2===1
    if(edited){
      const masts=plan.rig.masts
      const focus=Math.floor(rnd()*masts.length)
      const single=masts.length>1&&rnd()<.5
      const target=single?[masts[focus]]:masts
      const choices=labels.filter(s=>!target.some(m=>m.sail===s))
      const sail=choices[Math.floor(rnd()*choices.length)]
      if(single){
        const mast=masts[focus]
        mast.sail=sail
        if(sail.startsWith('square'))mast.h=Math.max(mast.h,15*Number(sail.at(-1)))
        if(!masts.some(m=>m.sail==='lateen')){
          delete plan.rig.sweep
          delete plan.rig.tack
        }
      }else setSail(plan,sail)
    }
    const angles=split==='train'?[0,-48,41,83,158,-120]:[0,-55,42,110]
    const reverse=rnd()<.5
    return angles.map((a,view)=>{
      const az=(reverse?180-a:a)+(rnd()-.5)*(view===3?24:34)
      const el=view===1?-5+rnd()*11:view===angles.length-1&&rnd()<.6?
        32+rnd()*19:3+rnd()*20
      const fov=22+rnd()*25
      const [px,py]=[[0,0],[0,28],[0,39],[0,49],[27,0],[40,0]][Math.floor(6*rnd())]
      const coverage=.64+.27*rnd()
      const shift=[(rnd()-.5)*(1-coverage)*(112-px)*1.28,(rnd()-.5)*(1-coverage)*(112-py)*1.28]
      const file='frames/'+[split,seed,id,view].join('-')+'.jpg'
      return {file,id,seed,split,view,az,el,edited,style,fov,px,py,coverage,shift,
        format:px?'portrait':py?'landscape':'square'}
    })
  }
}

// The first two treatments are withheld entirely from training and validation.
// Sea and sky meet at the true perspective horizon. The foreground is always
// the 3D model, including cloth curvature, yards and the actual selected rig.
const weather={
  'glacier-daybreak':{colors:['#527899','#ffeac7','#69a3ad','#123747'],mode:'glacier',sun:'#c7eaff',sky:'#ced9ec',ground:'#b39282',key:3.2,fill:1.75,cloud:true,haze:true},
  'mist-overcast': {colors:['#82979d','#d8dfdc','#8aa6a8','#385e68'],mode:'overcast',sun:'#d3e0e7',sky:'#e1ebed',ground:'#9caeae',key:.64,fill:2.68},
  'azure-toon': {colors:['#164796','#9ddaff','#2986b2','#0c385e'],mode:'toon',sun:'#ffedbf',sky:'#bde1ff',ground:'#936e5c',key:2.6,fill:1.7,cloud:true},
  'copper-haze':{colors:['#595262','#ffe6ab','#bd855a','#422c39'],mode:'metal',sun:'#ffd281',sky:'#abb8d9',ground:'#44283f',key:5.5,fill:1.2,back:true,haze:true},
  'lilac-dawn': {colors:['#746397','#ffcaca','#927c9c','#313863'],mode:'facets',sun:'#ffb693',sky:'#c3d2fa',ground:'#805c67',key:2.6,fill:1.8,haze:true},
  lagoon: {colors:['#3595c1','#fff3dc','#1aa5ae','#0d546f'],mode:'linen',sun:'#fff7de',sky:'#cbe8ff',ground:'#d1a877',key:3.4,fill:2.1,cloud:true},
  squall: {colors:['#192d4a','#8fa9b5','#47687a','#091f32'],mode:'storm',sun:'#c4eaff',sky:'#b5dcff',ground:'#505876',key:4.8,fill:.97,cloud:true,back:true},
  'paper-sea':{colors:['#64b7c1','#fff0ca','#76bab5','#385e75'],mode:'facets',sun:'#fff1cd',sky:'#e1ebff',ground:'#be9985',key:2.2,fill:2.2},
  ember: {colors:['#403954','#ff9a67','#ba594c','#272642'],mode:'linen',sun:'#ffb279',sky:'#abb8de',ground:'#70404c',key:4.6,fill:1.28,back:true}
}
function marineSky(c,p,rnd,h,x){
  const [sky,mist,wave,deep]=p.colors
  const y=Math.max(.001,Math.min(223,h))
  const g=c.createLinearGradient(0,0,0,224)
  g.addColorStop(0,sky)
  g.addColorStop(y/224,mist)
  g.addColorStop((y+.5)/224,wave)
  g.addColorStop(1,deep)
  c.fillStyle=g
  c.fillRect(0,0,224,224)
  if(h>0){
    c.save()
    c.beginPath()
    c.rect(0,0,224,h)
    c.clip()
    if(p.mode==='overcast'){
      for(let k=0;k<12;k++){
        const a=rnd()*272-24,b=rnd()*h,w=48+rnd()*84
        const band=c.createLinearGradient(0,b-7,0,b+7)
        band.addColorStop(0,'#6a808700')
        band.addColorStop(.54,'#6a80872c')
        band.addColorStop(1,'#6a808700')
        c.fillStyle=band
        c.beginPath()
        c.ellipse(a,b,w,7,0,0,Math.PI*2)
        c.fill()
      }
    }
    if(p.cloud){
      for(let k=0;k<16;k++){
        const a=245*rnd()-46,b=rnd()*h,r=3+9*rnd()
        c.fillStyle=p.mode==='storm'?'#111a2960':'#fffced91'
        c.beginPath()
        for(let j=0;j<5;j++){
          c.moveTo(a+r*j,b)
          c.ellipse(a+r*j,b+r*(.12-rnd()*.31),r*1.36,r*(.3+rnd()*.62),0,0,Math.PI*2)
        }
        c.fill()
      }
    }
    if(p.back&&p.mode!=='storm'){
      const disk=c.createRadialGradient(x,h-12,1,x,h-12,56)
      disk.addColorStop(0,'#fff6b8')
      disk.addColorStop(.13,'#ffe597')
      disk.addColorStop(.16,'#ffe8c381')
      disk.addColorStop(1,'#ffa76600')
      c.fillStyle=disk
      c.fillRect(0,0,224,h)
    }
    if(p.haze||p.mode==='facets'||p.mode==='toon'){
      for(let layer=0;layer<2;layer++){
        c.fillStyle=layer?'#243d534b':'#3f4b6837'
        c.beginPath()
        c.moveTo(0,h)
        const offset=rnd()*6
        for(let i=0;i<=232;i+=8)c.lineTo(i,h-(1+Math.cos(i/28+offset))*(3+8*rnd())/(layer+1))
        c.lineTo(232,h)
        c.fill()
      }
    }
    c.restore()
  }
  for(let i=0;i<980;i++){
    const t=rnd(),a=rnd()*240-8,b=y+t*(224-y),s=1+rnd()*(5+11*t)
    const shine=p.back&&Math.abs(a-x)<(4+21*t)*rnd()
    c.fillStyle=shine?'#ffdb9088':rnd()<.4?'#c6f6ff3b':'#0d264d26'
    if(p.mode==='facets'||p.mode==='toon'){
      c.beginPath();c.moveTo(a,b);c.lineTo(a+s,b);c.lineTo(a+s*.65,b-2*t);c.fill()
    }else c.fillRect(a,b,s,.25+t*rnd()*1.35)
  }
}
export function stylize({T,group,plan,style,sun,fill,camera,ctx,texture}){
  const p=weather[style],simple=['toon','facets'].includes(p.mode)
  const replaced=new Map()
  for(const mesh of group.children){
    const [part,key]=mesh.name.split(' / ')
    if(simple&&['Hull relief','Carved serpent','Lashings and hold cargo','Stern rail'].includes(part))mesh.visible=false
    if(simple&&['Standing rigging','Stays'].includes(part)&&['tar','hemp'].includes(key))mesh.visible=false
    const m=mesh.material
    if(simple){
      const fabric=['canvas','rose','edged'].includes(key)
      const color=fabric?new T.Color(plan.paint.sail):m.color.clone()
      if(key==='hull')color.set(plan.paint.wood)
      if(key==='paint')color.set(plan.paint.trim)
      const params={color,side:T.DoubleSide}
      const mat=p.mode==='toon'?new T.MeshToonMaterial(params):
        new T.MeshLambertMaterial({...params,flatShading:true})
      replaced.set(mesh,m)
      mesh.material=mat
    }else{
      m.metalness=p.mode==='metal'?.27:.02
      m.roughness=p.mode==='storm'?.29:p.mode==='metal'?.37:.94
      m.flatShading=p.mode==='metal'&&!['canvas','edged','rose'].includes(key)
    }
  }
  sun.color.set(p.sun)
  fill.color.set(p.sky)
  fill.groundColor.set(p.ground)
  return {
    light(shot,rnd){
      const {az,el,fov,shift}=shot
      const a=az*Math.PI/180,side=rnd()<.5?-1:1
      const angle=a+side*(p.back?Math.PI-.26-rnd()*.54:.27+rnd()*1.27)
      sun.position.set(Math.sin(angle),p.back?.21+rnd()*.32:.5+rnd(),Math.cos(angle))
      sun.intensity=p.key*(.84+.36*rnd())
      fill.intensity=p.fill*(.88+.26*rnd())
      camera.fov=fov
      camera.setViewOffset(224,224,shift[0],shift[1],224,224)
      const horizon=112-shift[1]-112*Math.tan(el*Math.PI/180)/Math.tan(fov*Math.PI/360)
      marineSky(ctx,p,rnd,horizon,112+side*(49+rnd()*33))
      texture.needsUpdate=true
    },
    release(){
      for(const [mesh,old] of replaced){
        mesh.material.dispose()
        mesh.material=old
      }
    }
  }
}
