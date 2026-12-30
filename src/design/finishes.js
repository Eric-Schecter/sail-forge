import {CanvasTexture,SRGBColorSpace,RepeatWrapping,ClampToEdgeWrapping,Color} from 'three'
import {random,mix,PI,sin,cos,max,min} from '../mesh.js'
import {weatherLinen} from './linen.js'
import {timber,plankingUV,paper,noiseField} from './ship-timber.js'
import {plateField,copperCourses} from './forging.js'

const saturate=x=>max(0,min(1,x))
function texture(canvas,name,linear=false,clamp=false){
  const map=new CanvasTexture(canvas)
  map.name=name
  map.wrapS=map.wrapT=clamp?ClampToEdgeWrapping:RepeatWrapping
  if(!linear)map.colorSpace=SRGBColorSpace
  map.anisotropy=8
  map.userData.mimeType='image/jpeg'
  return map
}

// Sample a smaller copy for the cross-grain response. Tangent coordinates
// point up while canvas rows run down. Both data maps stay in linear space.
function relief(canvas,key,polish){
  const width=canvas.width/2,height=canvas.height/2
  const c=paper(width,height),normal=paper(width,height)
  c.drawImage(canvas,0,0,width,height)
  const pixels=c.getImageData(0,0,width,height).data
  const rm=c.createImageData(width,height),n=normal.createImageData(width,height)
  const luma=new Float32Array(width*height)
  for(let i=0;i<luma.length;i++){
    const p=i*4
    luma[i]=Math.log(16+.28*pixels[p]+.581*pixels[p+1]+.139*pixels[p+2])
  }
  for(let i=0;i<luma.length;i++){
    const x=i%width,y=Math.floor(i/width)
    const a=luma[x===0?i:i-1],b=luma[x===width-1?i:i+1]
    const d=luma[y===0?i:i-width],e=luma[y===height-1?i:i+width]
    const dx=(a-b)*1.396,dy=(e-d)*1.396
    const k=127/Math.sqrt(1+dx*dx+dy*dy)
    const p=i*4
    n.data[p]=128+k*dx;n.data[p+1]=128+k*dy;n.data[p+2]=128+k;n.data[p+3]=255
    rm.data[p]=255;rm.data[p+1]=223-47*polish+143*((a+b+d+e)*.25-luma[i])
    rm.data[p+2]=rm.data[p+3]=255
    if(key==='copper'){
      const oxide=saturate((pixels[p+1]-pixels[p]+52)/107)
      rm.data[p+1]+=63*oxide
      rm.data[p+2]=255-192*oxide
    }
  }
  c.putImageData(rm,0,0);normal.putImageData(n,0,0)
  return {normal:texture(normal.canvas,key+' · tool marks',true,key==='hull'),
    rm:texture(c.canvas,key+' · roughness',true,key==='hull')}
}

// Bronze and gilding share a hammered field. In the recesses the surface
// becomes both darker and less metallic, leaving highlights on the ridges.
function chasing(seed,wear,polish,finish){
  const w=256,c=paper(w,w),p=paper(w,w),rng=random(seed^0x35412a)
  const spots=noiseField(rng,13,13),pits=noiseField(rng,61,61)
  const base=c.createImageData(w,w),rm=p.createImageData(w,w)
  for(let y=0;y<w;y++)for(let x=0;x<w;x++){
    const u=x/w,v=y/w,i=(x+y*w)*4
    const f=spots(u,v),fine=pits(u,v),speck=rng()
    const edge=(Math.abs(2*v-1)**7+Math.abs(2*u-1)**6)*.5
    const age=wear*saturate(3*(f*.721+fine*.279-.516)+.163*speck)
    const green=finish==='gold'?.096*age:finish==='bronze'?saturate(1.52*age):age
    const shadow=1-(.092+.194*wear)*edge-(.231-.113*polish)*(1-fine)-.081*(1-speck)
    base.data[i]=255*shadow*(1-.831*green)
    base.data[i+1]=249*shadow*(1-.31*green)
    base.data[i+2]=225*shadow+64*green
    if(finish==='silver'){
      const light=shadow*(1-.69*age)
      base.data[i]=248*light
      base.data[i+1]=251*light
      base.data[i+2]=255*light
    }
    base.data[i+3]=255
    rm.data[i]=255;rm.data[i+1]=188-87*polish+30*(fine+edge)+113*green
    rm.data[i+2]=255-159*green-33*edge;rm.data[i+3]=255
  }
  c.putImageData(base,0,0);p.putImageData(rm,0,0)
  return {base:texture(c.canvas,'Hammered gilding'),rm:texture(p.canvas,'Patinated bronze',true)}
}

function cable(seed,wear){
  const w=192,h=96,c=paper(w,h),im=c.createImageData(w,h),rng=random(seed^0x5f02)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const a=2*PI*(6*x/w+3*y/h)
    const strand=.5+.5*sin(a),filament=cos(8*a+sin(a)*.84)
    const fuzz=(rng()-.5)*(16+wear*46)
    const v=132+104*strand**.471+filament*11+fuzz
    const i=4*(x+w*y)
    im.data[i]=v+14;im.data[i+1]=v+6;im.data[i+2]=v-9;im.data[i+3]=255
  }
  c.putImageData(im,0,0)
  return texture(c.canvas,'Three-strand cable')
}

// U follows the entire curved member. A long stay must not get the same
// number of lays as a short lashing. Keep the geometry and rig indices.
function lengthUV(period){
  return (_,kind,points,r)=>{
    if(kind!=='tube')return
    let length=0
    for(let i=1;i<points.length;i++)length+=points[i].distanceTo(points[i-1])
    const repeats=length/(period||max(.368,r*20))
    return (uv,u,v)=>uv.push(u*repeats,v)
  }
}

function apply(mat,base,rough,normal){
  mat.map=base
  if(rough)mat.roughnessMap=mat.metalnessMap=rough
  if(normal){
    mat.normalMap=normal
    mat.normalScale.setScalar(.72)
  }
  mat.addEventListener('dispose',()=>{base.dispose();rough?.dispose();normal?.dispose()})
}

const sun=new Color('#e8c993')
function armouredHull(m,plan,sections,wear,polish,full){
  const steel=plan.armor==='steel'
  for(const name of ['armor','steel']){
    m[name]=m.gold.clone()
    m[name].name=name
  }
  if(plan.armor==='copper'){
    const sheet=copperCourses(plan,wear)
    const surface=relief(sheet,'copper',polish)
    apply(m.armor,texture(sheet,'Overlapping copper courses'),surface.rm,surface.normal)
    m.armor.color.set(0xffffff)
    m.armor.metalness=.627;m.armor.roughness=.41+.35*wear
    m.steel.color.set('#ffb36b').lerp(new Color('#619685'),wear*.81)
    m.steel.metalness=.68-.38*wear;m.steel.roughness=.32+.45*wear
    return
  }
  for(const name of full?['hull','armor']:['armor']){
    const shell=name==='hull'
    const sheet=plateField(plan,wear,shell?sections:null)
    const surface=relief(sheet,name,polish)
    const material=m[name]
    apply(material,texture(sheet,shell?'Riveted hull':'Rolled plate',false,shell),surface.rm,surface.normal)
    if(shell)material.project=plankingUV
    material.metalness=steel?.68:.58
    material.roughness=(steel?.47:.63)+.17*wear
    material.color.set(shell?plan.paint.wood:steel?'#849fb9':'#858481')
  }
  m.steel.color.set(steel?'#d2e3f1':'#b3b0a8')
  m.steel.metalness=.74
  m.steel.roughness=.26+.15*wear
  if(!full)return
  m.paint.metalness=.46
  m.paint.roughness=.36+.16*wear
  // Thwarts, sweeps and spars remain timber. Only the gunwale cap
  // and plating use the silver edge material.
  m.walnut.color.set('#192431')
  m.oak.color.set('#915c36')
  m.spar.color.set('#42332c')
}

const trimColors={
  gold:['#ffdc7c','#d59938'],silver:['#e7f3ff','#a6bfdb'],
  bronze:['#d58846','#915027'],wood:['#b1703b','#6b351e']
}
function trim(m,plan,grain,metal,wear,polish){
  const kind=plan.finish.trimMaterial
  const palette=trimColors[kind]
  // Cosmetic fittings and working gun barrels share the original field
  // unless a finish was specified. Never turn a barrel into a carving.
  const trim=palette&&kind!=='wood'?chasing(plan.seed,wear,polish,kind):metal
  for(const k of ['gold','brass','cannon']){
    const tinted=palette&&k!=='cannon'
    if(tinted){
      m[k].color.set(palette[k==='gold'?0:1])
      if(kind==='wood'){
        apply(m[k],grain)
        m[k].color.lerp(sun,.124*wear)
        m[k].roughness=.79-.19*polish+.155*wear
        m[k].metalness=0
        continue
      }
    }
    const field=tinted?trim:metal
    apply(m[k],field.base,field.rm)
    m[k].metalness=(k==='gold'?.59:k==='brass'?.477:.546)+.173*polish-.163*wear
    m[k].roughness=k==='gold'?.629:k==='brass'?.778:.889
    if(tinted){
      m[k].metalness=(kind==='bronze'?.663:.775)+.08*polish-.167*wear
      m[k].roughness=(kind==='silver'?.481:kind==='gold'?.525:.696)+.143*wear
    }else if(k==='brass')m[k].color.lerp(new Color('#98562a'),.168+.43*wear)
    if(k==='cannon')m[k].color.lerp(new Color('#75391f'),.51*wear)
  }
}

// A clear finish narrows the highlights on paint, wood and metal. Decks
// retain a rougher anti-slip surface and linen and rope remain untreated.
function finishGloss(m,gloss,wear){
  const sheen=.01*gloss*(1-.48*wear)
  for(const name of ['hull','paint','deck','oak','walnut','spar','gold','brass','armor','steel']){
    const mat=m[name]
    if(!mat)continue
    const smooth=mat.metalness>.2?.167:name==='deck'?.493:.251
    mat.roughness=mix(.972,smooth,sheen)
  }
}

export function weatherShip(m,plan,sections,bare=false){
  const {age,craft,care,gloss,coverage}=plan.finish
  const wear=.01*age*(1-.0081*care)
  const quality=(.55*craft+.45*care)*.01
  const polish=gloss==null?quality:mix(quality,gloss*.01,.64)
  const ferrous=plan.armor==='steel'||plan.armor==='iron'
  const full=ferrous&&(coverage==null||coverage>=75)
  if(plan.armor&&coverage!==0)armouredHull(m,plan,sections,wear,polish,full)
  if(!full){
    // The V3 iron/steel defaults denote metal, not a pigment for boards
    // exposed beyond a short belt. Preserve any explicitly chosen timber.
    const wood=ferrous&&['#526983','#626466'].includes(plan.paint.wood)?
      {...plan,paint:{...plan.paint,wood:'#784126'}}:plan
    const line=timber('hull',wood,sections)
    const planks=relief(line,'hull',polish)
    apply(m.hull,texture(line,'Waterline and strakes',false,true),planks.rm,planks.normal)
    m.hull.project=plankingUV
    m.hull.color.set(0xffffff)
    m.hull.metalness=0;m.hull.roughness=.97
    apply(m.paint,texture(timber('paint',plan),'Pigmented strakes'))
    m.paint.roughness=.77-.383*polish+.177*wear
    m.paint.color.lerp(sun,.014*age*.01+.077*wear)
  }
  const sole=timber('deck',plan)
  const wash=relief(sole,'deck',polish)
  apply(m.deck,texture(sole,'Scrubbed decking'),wash.rm,wash.normal)
  m.deck.color.set('#e7ad64').lerp(new Color('#a08b73'),.72*wear)
  m.deck.roughness=.94;m.deck.metalness=0
  m.paint.project=(part,kind,nx,ny)=>part==='Hull'&&kind==='grid'&&nx===64&&ny===3?
    (uv,u,v)=>uv.push(u*3,v):undefined
  const grain=texture(timber('spar',plan),'Turned timber')
  for(const k of ['spar','oak','walnut']){
    apply(m[k],grain)
    m[k].project=lengthUV(3.4)
    m[k].roughness=.79-.247*polish+.144*wear
    m[k].color.lerp(sun,wear*(k==='walnut'?.077:.203))
  }
  const metal=chasing(plan.seed,wear,polish)
  trim(m,plan,grain,metal,wear,polish)
  // On derelict ships the exposed timbers weather to grey. Keep the chosen
  // hull paint and metal inlays independent of the state of the rig.
  if(plan.finish.tatter){
    const exposure=wear*plan.finish.tatter*.01
    const driftwood=new Color('#3b4648')
    for(const key of ['deck','spar','oak','walnut'])m[key].color.lerp(driftwood,Math.min(.93,1.29*exposure))
  }
  if(gloss!=null)finishGloss(m,gloss,wear)
  if(bare)return
  const lay=cable(plan.seed,wear)
  for(const k of ['cord','hemp','tar']){
    apply(m[k],lay)
    m[k].project=lengthUV()
    m[k].roughness=.848+.114*wear
    m[k].color.multiplyScalar(k==='cord'?1.464:1.234).lerp(sun,wear*.042)
  }
  weatherLinen(m,plan)
}
