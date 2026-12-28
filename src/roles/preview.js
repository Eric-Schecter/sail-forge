import {Box3,PerspectiveCamera,OrthographicCamera,Quaternion,Vector3} from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {angles} from '../studio.js'
import {destroy} from './build.js'
import {sailingFallback} from './webgl-sails.js'
import {novaGL} from './nova-gl.js'
import {novaDevice} from './nova.js'
import {yardShot,launchPose,smooth} from './yard-sequence.js'
import {sailDrive} from './sail-travel.js'
import {bankFor} from './oar-drive.js'
import {weatherFor} from './ocean.js'
import {advancePassage,resetPassage} from './propulsion.js'

const vec=()=>new Vector3()
const rads=d=>d*Math.PI/180
function anchorZoom(orbit){
  // A wheel or pinch must not turn its screen position into the next
  // orbit pivot. Keep deliberate mouse panning for inspecting details.
  orbit.zoomToCursor=false
  orbit.domElement.addEventListener('pointerdown',event=>{
    orbit.enablePan=event.pointerType!=='touch'
  },{capture:true})
}
function followShip(sea,shot,lag){
  // Let the ship pull ahead briefly, then match its speed. Only move the
  // render camera. OrbitControls, editing and the stored model stay local.
  const lead=lag>0?lag*Math.tanh(sea.pace/lag):0
  shot.position.x+=sea.distance-lead
}
function eachVertex(root,visit,include){
  root.updateMatrixWorld(true)
  const v=vec()
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh||include&&!include(mesh))return
    const p=mesh.geometry.attributes.position
    for(let i=0;i<p.count;i++)visit(v.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld))
  })
}
// A long bow and a high stern can put the visible outline well away from
// the pivot in an oblique view. Keep the outer points of three orthogonal
// grids, once per finished ship, instead of projecting every rope per frame.
function outline(group){
  const box=new Box3().setFromObject(group),size=box.getSize(vec())
  const n=36,cells=[]
  const bin=(v,lo,span)=>Math.max(0,Math.min(n-1,Math.floor((v-lo)*n/(span||1))))
  function span(k,p,axis){
    const i=k*2
    if(!cells[i]){cells[i]=p.clone();cells[i+1]=p.clone();return}
    if(p[axis]<cells[i][axis])cells[i].copy(p)
    if(p[axis]>cells[i+1][axis])cells[i+1].copy(p)
  }
  eachVertex(group,p=>{
    const x=bin(p.x,box.min.x,size.x),y=bin(p.y,box.min.y,size.y),z=bin(p.z,box.min.z,size.z)
    span(y*n+z,p,'x');span((n+z)*n+x,p,'y');span((2*n+x)*n+y,p,'z')
  })
  return cells.filter(Boolean)
}
function framingCorrection(){
  const outlines=new WeakMap()
  let previous
  const prior=new Vector3(),orientation=new Quaternion(),shift=vec()
  return (group,eye,rotation,cx=0,cy=0)=>{
    if(!outlines.has(group))outlines.set(group,outline(group))
    const points=outlines.get(group)
    if(!points.length)return vec()
    if(points===previous&&prior.equals(eye)&&orientation.equals(rotation))return shift
    previous=points
    prior.copy(eye);orientation.copy(rotation)
    const inverse=rotation.clone().invert(),p=vec()
    shift.set(0,0,0)
    // Solve for a lateral translation, never a rotation or a change of
    // magnification. The two edges can be at very different depths.
    for(let pass=0;pass<2;pass++){
      let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity,dl,dr,db,dt
      for(const point of points){
        p.copy(point).sub(eye).applyQuaternion(inverse)
        const d=-p.z
        if(d<=0)return shift.set(0,0,0)
        const x=(p.x-shift.x)/d,y=(p.y-shift.y)/d
        if(x<l){l=x;dl=d}
        if(x>r){r=x;dr=d}
        if(y<b){b=y;db=d}
        if(y>t){t=y;dt=d}
      }
      shift.x+=(l+r-2*cx)/(1/dl+1/dr)
      shift.y+=(b+t-2*cy)/(1/db+1/dt)
    }
    return shift.applyQuaternion(rotation)
  }
}
// Extra samples keep the rigging visible on 1x desktop displays. The cap
// bounds the RGBA16F and depth attachments on high-DPI displays.
const pixelRatio=()=>Math.min(2,Math.max(1.7,devicePixelRatio||1))
const full=(camera,group,w,h)=>[{camera,group,x:0,y:0,w,h}]
const perspectives={...angles,hero:[26,5.5],front:[90,1],side:[0,1],back:[-90,1],waterline:[18,-8]}
const shipyardView=[22,9]
function designOf(group,bounds){
  let plan,skin,port=Infinity,keel=0,rigged=false
  group.traverse(node=>{
    plan??=node.userData?.pelagos
    // Only deployed cloth and working oar pins can propel this hull.
    // Flags, lines and bare spars must not drive a rowing vessel.
    if(node.userData.sailRanges?.some(r=>r.kind&&r.kind!=='flag'))rigged=true
    const name=node.userData?.name||node.name
    if(!node.isMesh||!(/^(Broadside.*black|Hull.*hull)$/i.test(name)))return
    const box=new Box3().setFromObject(node,true)
    if(name.startsWith('Broadside'))port=box.min.y
    else {keel=-box.min.y;skin=node.geometry}
  })
  const {length,beam}=plan||{length:bounds.x*.72,beam:bounds.z*.56}
  // Set a safe mean freeboard under the lowest open gunports. Never lift
  // the hull by more than a third of its designed draft.
  const trim=Math.max(0,Math.min(keel*.33,Math.min(beam*.098,length*.035,1.5)-port))
  const reach=(plan?.deck?.ram||0)*.01
  const heavy=!!plan?.deck?.bulwark
  const diagonal=!!(plan?.hullMix&&plan.rig?.sweep)
  const bearing=diagonal?(plan.rig.tack===1?24:156):heavy?(plan.deck.portView?-117:-63):reach?(plan.rig.tack===1?24:156):null
  const pairs=(bankFor(group)?.length||0)/2
  return {length,beam,trim,skin,reach,bearing,heavy,open:!!plan?.hullMix,rigged,pairs}
}

function studio(host,nova,fail,query){
  const qa=query.has('qa')
  // Only an explicit Live link opts into the complete construction sequence.
  // Use the same decision for starting work, finishing it and launching.
  const live=document.documentElement.hasAttribute('data-live')||query.has('live')
  const fullMotion=live&&query.get('motion')==='full'
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  const reduceMotion=()=>!fullMotion&&motion.matches
  const sails=sailDrive(schedule,reduceMotion)
  const main=nova.surface('preview'),thumb=nova.surface('portraits')
  const cam=new PerspectiveCamera(32,1,.3,3200),shot=cam.clone()
  const framing=document.getElementById('framing')
  const offset=new Quaternion(),forward=new Vector3(0,0,-1)
  let cx=0,cy=0,hx=0,hy=0
  const orbit=new OrbitControls(cam,main.canvas)
  orbit.enableDamping=true;orbit.dampingFactor=.14;orbit.minPolarAngle=.035
  orbit.maxPolarAngle=Math.PI*.83;orbit.zoomSpeed=1.18
  anchorZoom(orbit)
  main.canvas.style.width=main.canvas.style.height='100%'
  host.append(main.canvas)
  const center=vec(),dims=vec(),floor={y:0,radius:0}
  let object,angle='hero',w=0,h=0,frame=0,remaining=0,last=Promise.resolve()
  let sea=null,plan,previousTime,suspended=false,study=null,holding=false
  const home=vec()
  const correct=framingCorrection()
  const localEye=vec()
  let partHint,hintPending=false
  function hintPart(group,spans){
    if(!partHint&&!spans?.length)return
    partHint=spans?.length?{group,spans}:null
    hintPending=true
    schedule()
  }
  let fit=0
  // A study is a temporary drawing on the main Nova surface. The editor,
  // history, export and orbit controls always retain the durable ship.
  function showStudy(next){
    const previous=study
    if(previous!==next)previous?.yard?.complete?.(Error('船坞施工画面已切换'))
    study=next
    if(next?.yard?.review){
      next.water=plan
      next.floor={...floor}
      next.rigTop=center.y+dims.y*.5
    }else if(next?.liveMesh&&!next.yard?.vacant){
      next.box=new Box3().setFromObject(next.group)
      next.water=designOf(next.group,next.box.getSize(vec()))
      // Length-based framing is stable for normal rigs. Extend only its
      // upper edge for a taller mast or pennant. The lower edge stays
      // anchored above the composer, including with multiline briefs.
      next.rigTop=next.box.max.y
      if(next.water.reach){
        const {length:L,reach}=next.water
        const height=Math.max(.79*L,next.box.max.y+.132*L)
        next.extent={width:L*(1.12+reach),height,depth:.093*L}
        next.aim.set(L*(reach*.5+.025),height*.5-L*.099,0)
      }
      const extra=Math.max(0,next.rigTop-next.aim.y-next.extent.height*.5)
      next.extent.height+=extra
      next.aim.y+=extra*.5
    }
    const longBow=next?.liveMesh&&next.water?.reach
    if(next?.liveMesh&&!next.yard?.review&&(!fit||next.starting||!live&&(longBow||next.water.heavy)&&next.number===1)){
      // Start wide even after inspecting a previous ship at close range.
      // The orbit stays usable throughout.
      angle='hero'
      const damping=orbit.enableDamping
      orbit.enableDamping=false
      orbit.update()
      orbit.enableDamping=damping
      fit=next.water.length*2
      home.copy(next.aim);orbit.target.copy(home)
      // Later AI decisions about the rig or ram must not flip the camera
      // across the keel. The shipyard owns one orbit from the empty slip on.
      const [a,e]=(live?shipyardView:[next.water.bearing??26,next.water.heavy?.25:longBow?-4:next.water.open?6:14]).map(rads)
      cam.position.set(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e))
        .multiplyScalar(fit).add(home)
      orbit.minDistance=fit*.08;orbit.maxDistance=fit*3
      orbit.update()
    }
    if(next?.box){
      const {length}=next.water
      next.floor={y:Math.min(-.5,next.box.min.y-.61),radius:length*.85}
      next.restY=next.floor.y
    }
    const frame=render()
    if((previous?.free||previous?.yard?.vacant)&&previous.group!==next?.group){
      const retire=()=>{
        const handle=previous.handle||previous.group
        if(handle!==(next?.handle||next?.group))nova.retire(handle)
        previous.free?.()
      }
      frame.then(retire,retire)
    }
    return frame
  }
  function render(){
    if(holding||(!object&&!study?.group)||!w||!h)return Promise.resolve()
    // Offset only the drawn frame. OrbitControls always rotates the original
    // camera around the ship, including with the side panel open.
    // Apply the same clearance in all environments. This avoids a
    // jump in viewpoint when switching from a low dock view to rough water.
    if(cam.position.y<2.5){
      cam.position.y=2.5
      cam.lookAt(orbit.target)
    }
    const active=study
    shot.copy(cam)
    const yard=active?.yard
    const t=yard?.read()
    const {launch=0,floating=0,pitch=0}=yard&&sea?launchPose(t,yard.deck,active.water.length):{}
    if(yard){
      if(!yard.review&&!yard.vacant&&t>=476&&!active.framing){
        // Use the actual rig before fitting the projecting bow. Cache per
        // revision, never walk the mesh on every animation frame.
        const dir=cam.position.clone().sub(orbit.target).normalize()
        const pivot=active.box.getCenter(vec())
        const {length:L,beam}=active.water
        // The temporary slip is wider and lower than the hull. Include
        // its four bottom corners only while the ship is on its supports.
        const slip=[]
        for(const x of [-1,1])for(const z of [-1,1])
          slip.push(vec().set(x*.56*L,yard.floor,z*(beam*.5+.11*L)))
        const ship=measure(active.group,pivot,dir,slip)
        const rig=active.water.reach?measure(active.group,pivot,dir,slip,
          mesh=>!/^(Beakhead|Figurehead|Carved |Stays|Headsails|Spritsail)/.test(mesh.name)):ship
        active.framing={rig:rig.docked,docked:ship.docked,ship}
      }
      yardShot(shot,home,fit,hx,hy,active,t,launch)
      active.floor.y=yard.floor+((active.restY??floor.y)-yard.floor)*smooth(908,1000,t)
    }else if(active?.box){
      // Frame the working drawing in metres, maintaining the user's orbit
      // and zoom. All variants at the same step share this framing.
      const aim=active.aim||active.box.getCenter(vec())
      const {width,height,depth=0}=active.extent
      const ratio=(Math.max(width/(2*hx),height/(2*hy))+depth)/fit
      shot.position.sub(home).multiplyScalar(ratio).add(aim)
      if(active.blend)shot.position.lerp(cam.position,active.blend)
    }
    const job=full(shot,active?.handle||active?.group||object,w,h)[0]
    if(job.group===object&&(!active||active.stage==='ship'))job.stow=sails.value
    shot.quaternion.multiply(offset)
    const final=yard&&!yard.review?active.framing?.ship:null
    const weight=yard?smooth(850,939,t):1
    if(live&&fit&&weight&&angle!=='waterline'&&(!active||active.stage==='ship'||final||yard?.review)){
      // Center the unpanned view. Close inspection retains the last useful
      // framing instead of chasing a bow that has passed behind the eye.
      const base=final?.distance??fit
      const eye=vec().subVectors(cam.position,orbit.target)
      eye.setLength(base*Math.max(.75,eye.length()/fit)).add(final?.aim??home)
      const shift=correct(active?.group||object,eye,shot.quaternion,cx,cy)
      shot.position.addScaledVector(shift,weight)
      shot.position.y=Math.max(2.5,shot.position.y)
    }
    localEye.copy(shot.position)
    if(sea){
      const hull=active?.water||plan
      advancePassage(sea,hull,weatherFor(sea.weather).water.windSpeed,job.stow??0)
      const room=cam.position.distanceTo(orbit.target)*Math.min(hx,hy)
      followShip(sea,shot,reduceMotion()?0:Math.min(hull.length*.014,room*.024))
    }
    if(active){
      job.prefix=active.prefix
      if(yard)job.work={...yard.sample(t,!!sea),pose:yard.pose,t,stats:yard.stats,launch,floating,pitch,
        cinematic:yard.cinematic,vacant:yard.vacant}
      if((active.field||active.focus?.length)&&!document.body.classList.contains('clean')){
        shot.updateMatrixWorld(true)
        job.clip=shot.projectionMatrix.clone().multiply(shot.matrixWorldInverse)
        job.field=active.field
        job.focus=active.focus
        job.scan=active.scan
        job.scale=w/Math.max(1,host.clientWidth)*Math.min(1,Math.max(.7,framing.clientWidth/785))
      }
      if(active.presented){
        shot.updateMatrixWorld(true)
        job.presented=world=>{
          if(study!==active)return
          const project=p=>{
            const point=p?.clone()
            if(point&&world)point.applyMatrix4(world)
            return point?.project(shot)
          }
          active.presented?.(project(active.anchor),project)
          if(active.scan?.active||yard?.active)schedule()
        }
      }
    }
    if(partHint?.group===job.group&&!job.focus&&!job.work&&!job.prefix){
      shot.updateMatrixWorld(true)
      job.clip=shot.projectionMatrix.clone().multiply(shot.matrixWorldInverse)
      job.focus=partHint.spans
      job.partHint=true
      job.scale=1
    }
    // A transition follows the ocean clock. It never owns the camera,
    // schedules a second animation loop, or delays a model decision.
    const departure=sea?.departure
    const reveal=departure?smooth(0,1.14,sea.time-departure.at):1
    if(departure&&reveal>=1)sea.departure=null
    last=main.frame(w,h,[job],active?.floor||floor,sea&&{...sea,reveal,plan:active?.water||plan})
    if(yard?.final)last.then(sent=>{
      if(sent&&t===1000)yard.complete?.()
    },error=>yard.complete?.(error))
    return last
  }
  // A single RAF loop submits edits, idle construction and the handoff.
  // Only wait once the final mesh has arrived. Wait for a submitted frame,
  // even if a resize superseded the previous draw at the finish line.
  function finishYard(){
    const yard=study?.yard
    if(!yard?.cinematic||!yard.final||yard.stats.last?.t===1000)return
    return new Promise((resolve,reject)=>{
      function visibility(){
        if(reduceMotion()){
          yard.skip=true
          render()
        }else if(!document.hidden){
          // Resume the remaining assembly on return instead of jumping to launch.
          schedule()
        }
      }
      yard.complete=error=>{
        document.removeEventListener('visibilitychange',visibility)
        motion.removeEventListener('change',visibility)
        delete yard.complete
        if(error)reject(error)
        else resolve()
      }
      document.addEventListener('visibilitychange',visibility)
      motion.addEventListener('change',visibility)
      visibility()
    })
  }
  function tick(now){
    if(document.hidden||suspended||holding){frame=0;return}
    sails.tick(now)
    // One clock for ship and water, sampled at the display's cadence.
    // The dock sleeps after the last surface scan or camera adjustment.
    if(sea&&!sea.fixed){
      if(previousTime!==undefined)sea.time+=Math.max(0,Math.min(.1,(now-previousTime)/1000))
      previousTime=now
    }
    // Limit only the extra, idle-dock animation draws on high refresh
    // displays. Every geometry change still submits directly in showStudy.
    const effect=study?.yard||study?.scan
    if(!sea&&!remaining&&effect?.active&&!study.presented){
      if(now-effect.lastTick<1000/75){frame=requestAnimationFrame(tick);return}
      effect.lastTick=now
    }
    // Ocean-only frames must not reawaken residual camera damping.
    if(remaining>0){remaining--;orbit.update()}
    // Give the initial submission of each edit priority over animation.
    hintPending=false
    const submitted=study?.liveMesh&&study.presented?last:render()
    submitted.then(()=>{
      const scan=study?.scan?.active&&!document.body.classList.contains('clean')
      // A pointer can leave while the dock is still submitting its first
      // highlighted frame. Draw the clear even when the sea loop is asleep.
      frame=!suspended&&!document.hidden&&!holding&&(sails.moving||hintPending||remaining>0||sea&&!sea.fixed||scan||study?.yard?.active)?requestAnimationFrame(tick):0
    },err=>{frame=0;fail(err)})
  }
  function schedule(){
    if(!frame&&!document.hidden&&!suspended)frame=requestAnimationFrame(tick)
  }
  function invalidate(){
    remaining=2
    schedule()
  }
  orbit.addEventListener('change',invalidate)
  document.addEventListener('visibilitychange',()=>{
    previousTime=undefined
    if(!document.hidden)invalidate()
  })
  // Fit the actual vertices to the clear rectangle between the controls.
  // Slopes are measured from the optical axis of the full-window canvas.
  function measure(group,pivot,dir,slip,include){
    const right=vec().crossVectors(cam.up,dir).normalize(),up=vec().crossVectors(dir,right)
    const back=vec().set(0,0,1).applyQuaternion(offset)
    const basis=(x,y,z)=>vec().addScaledVector(right,x).addScaledVector(up,y).addScaledVector(dir,z)
    const axis=basis(back.x,back.y,back.z)
    const across=vec().set(1,0,0).applyQuaternion(offset)
    const rise=vec().set(0,1,0).applyQuaternion(offset)
    const u=basis(across.x,across.y,across.z),v=basis(rise.x,rise.y,rise.z)
    let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity
    function project(p){
      p.sub(pivot)
      const x=p.dot(u),y=p.dot(v),z=p.dot(axis)
      l=Math.min(l,x+(cx-hx)*z);r=Math.max(r,x+(cx+hx)*z)
      b=Math.min(b,y+(cy-hy)*z);t=Math.max(t,y+(cy+hy)*z)
    }
    const bounds=()=>({
      distance:Math.max((r-l)/(2*hx),(t-b)/(2*hy))/back.z,
      aim:pivot.clone().addScaledVector(u,(r+l)/2).addScaledVector(v,(t+b)/2)
    })
    eachVertex(group,project,include)
    const result=bounds()
    if(slip){
      for(const corner of slip)project(corner.clone())
      result.docked=bounds()
    }
    return result
  }
  function view(key='hero',retain){
    angle=key
    if(!w||!h)return Promise.resolve()
    if(!object)return study?.liveMesh?render():Promise.resolve()
    const hero=live?shipyardView:plan?.bearing!=null?[plan.bearing,plan.heavy?.25:-4]:
      plan?.open?[26,6]:document.documentElement.hasAttribute('data-form')?[26,14]:perspectives.hero
    const [a,e]=(key==='hero'?hero:perspectives[key]||angles.hero).map(rads)
    const dir=retain?retain.vector.clone().normalize():new Vector3(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e))
    const {aim,distance}=measure(object,center,dir)
    orbit.minDistance=distance*.08;orbit.maxDistance=distance*3
    orbit.target.copy(aim)
    cam.position.copy(orbit.target).addScaledVector(dir,distance)
    if(key==='waterline'){
      orbit.target.set(plan.length*.035,plan.beam*.41,0)
      cam.position.copy(orbit.target).addScaledVector(dir,plan.length*1.16)
      cam.position.y=3
    }
    fit=cam.position.distanceTo(orbit.target)
    home.copy(orbit.target)
    if(retain){
      orbit.target.add(retain.pan)
      cam.position.copy(retain.vector).multiplyScalar(fit).add(orbit.target)
    }
    orbit.update()
    return render()
  }
  function resize(){
    const width=host.clientWidth,height=host.clientHeight
    if(!width||!height)return
    const ratio=Math.min(pixelRatio(),Math.sqrt(2073600/(width*height)))
    w=Math.round(width*ratio);h=Math.round(height*ratio)
    const retain=fit&&{vector:cam.position.clone().sub(orbit.target).divideScalar(fit),pan:orbit.target.clone().sub(home)}
    cam.aspect=w/h;cam.updateProjectionMatrix()
    const rect=framing.getBoundingClientRect()
    const area=rect.width&&rect.height?rect:host.getBoundingClientRect()
    const slope=Math.tan(rads(cam.fov)/2)/height
    const margin=area.height<430?1.17:1.135
    cx=(area.left+area.right-width)*slope
    cy=(height-area.top-area.bottom)*slope
    hx=area.width*slope/margin
    hy=area.height*slope/margin
    // The ray through the center of the clear region points at the orbit target.
    offset.setFromUnitVectors(vec().set(cx,cy,-1).normalize(),forward)
    if(study?.liveMesh&&!study.yard?.review){
      // The previous selection still owns object until the last yard frame.
      study.framing=null
      render().catch(fail)
      return
    }
    view(angle,retain).catch(fail)
  }
  resize()
  const observer=new ResizeObserver(resize)
  observer.observe(host)
  observer.observe(framing)
  function clearShip(){
    const previous=object
    object=plan=partHint=null
    fit=remaining=0
    hintPending=false
    // Invalidate queued draws and hit testing before disposing the mesh.
    main.reset()
    if(previous)destroy(previous)
    sails.reset()
  }
  async function show(group,preserve=false){
    const previous=object
    if(previous!==group){
      sails.reset()
      if(sea&&!preserve)resetPassage(sea)
    }
    const retain=previous&&preserve==='orbit'&&fit&&{
      vector:cam.position.clone().sub(orbit.target).divideScalar(fit),pan:orbit.target.clone().sub(home)}
    object=group
    const bounds=new Box3().setFromObject(group,true)
    bounds.getCenter(center);bounds.getSize(dims)
    plan=designOf(group,dims)
    floor.y=bounds.min.y-.61;floor.radius=dims.x*.73
    try{
      if(preserve==='live'&&study?.liveMesh&&study.group===group){
        // Keep the projection, pan and orbit of the last submitted edit.
        const {width,height,depth=0}=study.extent
        const {distance,aim}=study.framing?.ship??{distance:Math.max(width/(2*hx),height/(2*hy))+depth,aim:study.aim}
        const ratio=distance/fit
        for(const p of [cam.position,orbit.target])p.sub(home).multiplyScalar(ratio).add(aim)
        home.copy(aim)
        fit*=ratio
        orbit.minDistance=fit*.08;orbit.maxDistance=fit*3
        orbit.update()
      }else if(retain)await view(angle,retain)
      else if(previous&&preserve)await render()
      else await view(angle)
    }finally{if(previous&&previous!==group)destroy(previous)}
  }
  function zoom(scale){
    cam.position.sub(orbit.target).multiplyScalar(scale).add(orbit.target)
    orbit.update();invalidate()
  }
  function voyage(weather=null,options={}){
    if(!weather){
      if(!sea)return Promise.resolve()
      sea=null;previousTime=undefined
      return render()
    }
    sea??={time:0,quality:'high'}
    sea.weather=weather
    sea.departure=options.depart&&!reduceMotion()?{at:sea.time}:null
    // Only the offline validation / capture harness can sample an exact instant.
    if(qa&&options.time!==undefined){
      sea.fixed=Number.isFinite(options.time)
      if(sea.fixed)sea.time=options.time
      previousTime=undefined
    }
    if(options.quality)sea.quality=options.quality
    if(!sea.fixed)schedule()
    return render()
  }
  const ortho=new OrthographicCamera(-1,1,1,-1,.1,900)
  async function portrait(group){
    const recipe=group.userData.pelagos
    const port=!live&&recipe?.deck?.ram&&recipe.rig?.tack!==1
    ortho.position.set(77,41,port?-210:210)
    ortho.lookAt(0,0,0);ortho.updateMatrixWorld(true)
    const box=new Box3()
    eachVertex(group,p=>box.expandByPoint(p.applyMatrix4(ortho.matrixWorldInverse)))
    const c=box.getCenter(vec()),d=box.getSize(vec()),extent=Math.max(d.x,d.y)*.53
    Object.assign(ortho,{left:c.x-extent,right:c.x+extent,top:c.y+extent,bottom:c.y-extent})
    const size=280
    await thumb.frame(size,size,full(ortho,group,size,size))
    return thumb.canvas.toDataURL('image/webp',.83)
  }
  return {nova,show,portrait,view:{renderer:nova,cam,orbit,view,zoom,render,clearShip,voyage,showStudy,finishYard,reduceMotion,sails,pick:main.pick,
    withPose:main.withPose,hitPart:main.hitPart,hintPart,screenCamera:shot,localEye,
    get water(){return plan},get study(){return study},
    hold(on){
      if(holding===on)return
      holding=on
      if(!on)invalidate()
    },
    suspend(on){suspended=on;previousTime=undefined;if(!on)invalidate()},
    get atSea(){return !!sea},get object(){return object},
    async idle(){await last;await nova.wait()}}}
}
export async function preview(host,fail,query){
  const mode=query.get('renderer')
  if(mode!=='webgl'){
    let nova
    try{
      nova=await novaDevice()
      const result=studio(host,nova,fail,query)
      host.dataset.renderer='nova'
      return result
    }catch(error){
      nova?.dispose()
      host.replaceChildren()
      if(mode==='nova')throw error
      if(navigator.gpu)console.warn('Nova WebGPU unavailable',error)
      host.dataset.fallback=error.message
    }
  }
  let gl
  try{
    gl=novaGL()
    const result=studio(host,gl,fail,query)
    host.dataset.renderer='nova-webgl'
    return result
  }catch(error){
    gl?.dispose()
    host.replaceChildren()
    console.warn('Nova WebGL 2 unavailable',error)
    if(mode==='webgl')throw error
  }
  document.getElementById('framing').append(host)
  host.dataset.renderer='webgl'
  const fallback=sailingFallback(host,query,framingCorrection())
  anchorZoom(fallback.view.orbit)
  return fallback
}
