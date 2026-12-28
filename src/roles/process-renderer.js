import {Box3,Vector3,OrthographicCamera,Group,Mesh,Scene,WebGLRenderer,DirectionalLight,HemisphereLight} from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {prefixes} from './construction-log.js'
import {scaleCanvas,compass,draft} from './blueprint.js'
import {connections,decoderView} from './decoder-view.js'
import {planSteps} from './trace-data.js'
import {draftPlan} from './draft-plan.js'
import {draftBuilder} from './draft-builder.js'
import {frameDraft,labelDraft} from './draft-view.js'
import {trialInput,visibleOptions} from './decision.js'
import {trialFrame,drawTrials,trialTargets} from './decision-view.js'

const vec=()=>new Vector3(),mix=(x,y,t)=>x+(y-x)*t
const smooth=t=>{const u=Math.max(0,Math.min(1,t));return u*u*(3-2*u)}
const color='#edc47c'

// A second camera on Nova's existing GPU device. Its mesh wrappers share the
// original geometry and textures, but own their draw lists and GPU upload.
// The ocean and the user's orbit camera are left untouched.
export function processRenderer({host,nova,redraw}){
  const ink=host.querySelector('canvas')
  const c=ink.getContext('2d')
  const drafts=draftBuilder(nova)
  // Only the comparison view needs extra workers. One solver per column on
  // multi-core machines. The Qwen model and the GPU device stay singletons.
  const lanes=[drafts]
  if(nova&&navigator.hardwareConcurrency>=6)lanes.push(draftBuilder(nova),draftBuilder(nova))
  let nodes
  const tooltip=document.createElement('output')
  tooltip.id='flowNode';tooltip.hidden=true
  host.insertBefore(tooltip,ink)
  function inspectNode(ev){
    if(!nodes)return
    let picked,dist=15**2
    for(const node of nodes){
      const d=(node.x-ev.offsetX)**2+(node.y-ev.offsetY)**2
      if(d<dist){dist=d;picked=node}
    }
    tooltip.hidden=!picked
    if(!picked)return
    tooltip.textContent=picked.name+'  ·  '+picked.value.toFixed(5)
    tooltip.style.left=Math.max(3,Math.min(width-tooltip.offsetWidth-3,picked.x+15))+'px'
    tooltip.style.top=Math.max(3,picked.y-43)+'px'
  }
  ink.addEventListener('pointermove',inspectNode)
  ink.addEventListener('pointerdown',inspectNode)
  ink.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch')tooltip.hidden=true})
  const camera=new OrthographicCamera(-1,1,1,-1,.1,1400)
  const orbit=new OrbitControls(camera,ink)
  orbit.enablePan=false;orbit.minZoom=.58;orbit.maxZoom=4.8
  orbit.minPolarAngle=.05;orbit.maxPolarAngle=Math.PI*.945
  const shapes=new Map(),p=vec(),direction=vec()
  const full=new Box3(),hull=new Box3()
  let solid,webgl,scene,model,ship,manual=false,setting=false,surface,version=0
  let width,height,decoder,previousFrame=Promise.resolve()
  let sketch,sketchEvent,sketchFinal,trials
  function releaseDraft(item){
    if(nova){
      nova.retire(item.group)
      if(item.inset&&item.inset.group!==item.group)nova.retire(item.inset.group)
    }
    else scene?.remove(item.group)
    item.free()
  }
  function retireSketch(){
    if(trials)trials.forEach(releaseDraft)
    else if(sketch)releaseDraft(sketch)
    trials=sketch=sketchEvent=sketchFinal=undefined
  }
  function draftState(){
    if(!sketch)return null
    const {key,triangles,guides,rigged,keelOnly,ms}=sketch
    return {key,triangles,inset:sketch.extra||0,rigged,keelOnly,ms,worker:!!sketch.worker,prepMs:sketch.prepMs,guides:guides.length,
      camera:camera.position.toArray(),zoom:camera.zoom,manual,
      trials:trials?.map(m=>({value:m.option.token,selected:m.option.selected,triangles:m.triangles,
        detail:m.inset?.triangles,worker:!!m.worker,ms:m.prepMs??m.ms,guides:m.guides.length}))}
  }
  function initialize(){
    if(solid)return
    if(nova){
      surface=nova.surface('process')
      solid=surface.canvas
    }else{
      webgl=new WebGLRenderer({antialias:true,alpha:true})
      scene=new Scene()
      scene.add(new HemisphereLight(0xfff5e8,0x89a4b5,1.85))
      for(const [x,y,z,light,power] of [[23,39,30,0xffe6bb,2.54],[-15,31,-28,0xffd894,2.35],[-25,15,26,0xc6edff,1.03]]){
        const lamp=new DirectionalLight(light,power)
        lamp.position.set(x,y,z);scene.add(lamp)
      }
      solid=webgl.domElement
    }
    solid.id='processSolid'
    host.insertBefore(solid,ink)
  }
  function clear(){
    version++
    lanes.forEach(builder=>builder.stop())
    retireSketch()
    manual=false;camera.zoom=1
    nodes=null;tooltip.hidden=true
    if(model){
      if(nova)nova.retire(model)
      else scene?.remove(model)
    }
    ship=model=decoder=null;shapes.clear()
    surface?.reset()
    if(solid)solid.hidden=true
  }
  function bind(next){
    if(ship===next)return
    clear()
    if(!next)return
    ship=next
    decoder=connections(ship.construction.vectors)
    initialize()
    full.makeEmpty();hull.makeEmpty()
    model=new Group()
    for(const item of ship.group.children){
      const mesh=new Mesh(item.geometry,item.material)
      mesh.name=item.name;model.add(mesh)
      const g=mesh.geometry
      if(!g.boundingBox)g.computeBoundingBox()
      full.union(g.boundingBox)
      if(mesh.name==='Hull / hull')hull.union(g.boundingBox)
      shapes.set(mesh.name,{p:g.attributes.position,ix:g.index.array})
    }
    scene?.add(model)
    manual=false;camera.zoom=1
  }
  orbit.addEventListener('start',()=>{manual=true})
  orbit.addEventListener('change',()=>{if(!setting)redraw()})
  function reset(){
    manual=false;camera.zoom=1;redraw()
  }
  ink.addEventListener('dblclick',reset)
  function focus(stage,t){
    // Pull back just before the first mast enters the mesh. It is written
    // base to truck in a single primitive and would otherwise be clipped.
    const progress=stage<5?0:stage===5?smooth((t-.824)/.176):1
    const deck=stage<4?0:stage===4?smooth(t):1
    const fittings=stage<5?0:stage===5?smooth(t/.45):1
    const l=ship.plan.length
    const size=hull.getSize(vec()),target=hull.getCenter(vec())
    size.y+=l*.11*deck
    size.x+=l*.22*fittings
    target.y+=l*.044*deck
    target.x+=l*.083*fittings
    target.lerp(full.getCenter(vec()),progress)
    size.lerp(full.getSize(vec()),progress)
    const yaw=stage===2?mix(36,24,t):stage===3?mix(24,12,t):stage===4?mix(12,-13,t):stage===5?mix(-13,-39,t):stage===6?mix(-39,24,t):24
    const pitch=stage===2?mix(21,17,t):stage===3?mix(17,20,t):stage===4?mix(20,31,t):stage===5?mix(31,14,t):stage===6?mix(14,8,t):8
    const a=yaw*Math.PI/180,b=pitch*Math.PI/180
    if(manual)direction.subVectors(camera.position,orbit.target).normalize()
    else direction.set(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b))
    const aspect=width/height
    // Preserve a consistent scale while orbiting. A single gesture stops
    // the automatic dolly, but still makes space as the rig rises.
    const x=size.x*Math.cos(a)+size.z*Math.abs(Math.sin(a))
    const y=size.y*Math.cos(b)+(size.x*Math.abs(Math.sin(a))+size.z*Math.cos(a))*Math.sin(b)
    const extent=Math.max(x/aspect,y)*.572
    setting=true
    Object.assign(camera,{left:-extent*aspect,right:extent*aspect,top:extent,bottom:-extent})
    camera.position.copy(target).addScaledVector(direction,l*3)
    orbit.target.copy(target);orbit.update()
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    setting=false
  }
  function dot(points,j,first){
    p.fromBufferAttribute(points,j).project(camera)
    const x=(p.x+1)*width*.5,y=(1-p.y)*height*.5
    if(first)c.moveTo(x,y);else c.lineTo(x,y)
    return [x,y]
  }
  // These 65 rings reference the very grid used by shipwright, including
  // the stem rake. No separate approximate outline or image warp.
  function sectionFrame(station,opacity,carry){
    const pos=shapes.get('Hull / hull').p
    const rib=(i,j,side)=>side*65*33+j*65+i
    c.save();c.globalAlpha=opacity
    const plane=(i,strong)=>{
      c.beginPath()
      for(let j=32;j>=0;j--)dot(pos,rib(i,j,0),j===32)
      for(let j=1;j<=32;j++)dot(pos,rib(i,j,1))
      c.closePath()
      if(strong){c.fillStyle='#ffc56728';c.fill()}
      c.strokeStyle=strong?color:i%8===0?'#80deeddb':'#75d4ed77'
      c.lineWidth=strong?2.2:i%8===0?1.4:.77;c.stroke()
    }
    for(let i=0;i<65;i++)if(i<=station||carry)plane(i,false)
    for(const side of [0,1])for(const j of [0,8,16,24,32]){
      c.beginPath()
      for(let i=0;i<65;i++)dot(pos,rib(i,j,side),i===0)
      c.strokeStyle=j===32||j===0?'#7fd5e8c7':'#75c7de55'
      c.lineWidth=j===32?1.6:.98;c.stroke()
    }
    if(!carry){
      plane(station,true)
      c.beginPath()
      const [x,y]=dot(pos,rib(station,32,1),true)
      c.lineTo(x,y-29);c.strokeStyle=color;c.lineWidth=1;c.stroke()
      c.beginPath();c.arc(x,y,3,0,Math.PI*2);c.fillStyle=color;c.fill()
      c.font='13px Consolas, monospace';c.textAlign='center'
      c.fillText(String(station+1).padStart(2,'0')+' / 65',Math.max(30,Math.min(width-30,x)),y-41)
    }
    c.restore()
  }
  function trail(spans,index,n,playing){
    const max=Math.min(n,420),start=n-max
    for(let band=0;band<3;band++){
      const lo=start+Math.floor(band*max/3),hi=start+Math.floor((band+1)*max/3)
      c.beginPath()
      for(let i=index;i>=0;i--){
        const s=spans[i]
        if(s.at+s.count<=lo)break
        const {p:points,ix}=shapes.get(s.name)
        const end=Math.min(s.at+s.count,hi)
        for(let k=Math.max(lo,s.at);k<end;k++){
          const j=(s.first+k-s.at)*3
          dot(points,ix[j],true);dot(points,ix[j+1]);dot(points,ix[j+2]);c.closePath()
        }
      }
      c.lineWidth=.8;c.strokeStyle=['#75cadd4c','#a2eafa86','#ffcf7ced'][band];c.stroke()
    }
    if(!playing&&index>=0){
      const s=spans[index],{p:points,ix}=shapes.get(s.name)
      const j=(s.first+n-s.at-1)*3
      let x=0,y=0
      c.beginPath()
      for(let k=0;k<3;k++){
        const [a,b]=dot(points,ix[j+k],!k)
        x+=a/3;y+=b/3
      }
      c.closePath();c.lineWidth=1.4;c.strokeStyle='#ffe0a5';c.fillStyle='#ffe298a0';c.fill();c.stroke()
      c.beginPath();c.arc(x,y,7,0,2*Math.PI)
      c.lineWidth=3;c.strokeStyle='#092333c2';c.stroke();c.lineWidth=1.3;c.strokeStyle='#ffe3a7';c.stroke()
      c.beginPath();c.arc(x,y,2.6,0,2*Math.PI);c.fillStyle='#fff5cd';c.fill()
    }
  }
  async function showTrials(data){
    const ticket=version,event=data.events.at(-1)
    const options=visibleOptions(data.choice,data.focus,width<619?2:3,data.phase)
    // Each worker accepts one job at a time. Keep the existing GPU models
    // while orbiting or pinning another competitor in the same decision.
    const same=trials&&event===sketchEvent
    if(!same||options.length!==trials.length||options.some((o,i)=>o.token!==trials[i].option.token)){
      const fresh=new Array(options.length),created=[]
      const discard=()=>created.forEach(releaseDraft)
      const jobs=lanes.map(async(builder,lane)=>{
        for(let i=lane;i<options.length;i+=lanes.length){
          const option=options[i]
          const existing=same&&trials.find(m=>m.option.token===option.token)
          if(existing){fresh[i]=existing;continue}
          const input=trialInput(data,option)
          const next=await builder.build(input)
          if(!next||ticket!==version){next?.free();return false}
          created.push(next)
          // Hull meshes are normalised to 32 world units in the workshop.
          next.length=input.plan.length
          next.scale=next.keelOnly?next.length/32:1
          next.option=option
          fresh[i]=next
        }
        return true
      })
      const outcomes=await Promise.allSettled(jobs)
      const failure=outcomes.find(r=>r.status==='rejected')
      if(failure){discard();throw failure.reason}
      if(ticket!==version||outcomes.some(r=>!r.value)){discard();return false}
      if(same)trials.filter(m=>!fresh.includes(m)).forEach(releaseDraft)
      else retireSketch()
      trials=fresh
      sketch=trials.find(m=>m.option.selected)??trials[0]
      sketchEvent=event
    }
    initialize()
    let frame
    setting=true
    try{frame=trialFrame(trials,data.choice,camera,orbit,manual,width,height,data.phase)}finally{setting=false}
    const w=c.canvas.width,h=c.canvas.height
    const targets=trialTargets(frame,w/width,h/height)
    if(!await renderDraft(w,h,targets)||ticket!==version)return false
    c.clearRect(0,0,width,height)
    drawTrials(c,frame)
    return true
  }
  async function showSketch({events,p,mode,sketchSeed,role,resolved}){
    const ticket=version
    const event=events.at(-1)
    // Rebuild on a new accepted choice, never on an orbit or a timer tick.
    if(!sketch||trials||event!==sketchEvent||resolved!==sketchFinal){
      const input=draftPlan({events,mode,role,seed:mode==='reader'?0:sketchSeed,resolved,
        plan:resolved||mode==='plan'?p:undefined})
      if(!input){
        retireSketch()
        if(solid)solid.hidden=true
        orbit.enabled=false;ink.style.cursor='default'
        c.clearRect(0,0,width,height)
        compass(c,width,height,event?event.key+'  ·  '+event.value:'等待模型输出')
        return true
      }
      initialize()
      const next=await drafts.build(input)
      if(!next||ticket!==version){next?.free();return false}
      retireSketch()
      sketch=next
      sketchEvent=event;sketchFinal=resolved
    }
    const current=sketch
    setting=true
    let frame
    try{frame=frameDraft(current,camera,orbit,manual,width,height)}finally{setting=false}
    const w=c.canvas.width,h=c.canvas.height
    const targets=[{group:current.group,camera,x:0,y:0,w:Math.round(frame.w*w/width),h}]
    if(frame.inset){
      const {group,camera,x,y,w:side}=frame.inset
      const size=Math.round(side*w/width)
      targets.push({group,camera,x:Math.round(x*w/width),y:Math.round(y*h/height),w:size,h:size})
    }
    current.extra=frame.inset?.triangles||0
    if(!await renderDraft(w,h,targets)||current!==sketch)return false
    c.clearRect(0,0,width,height)
    labelDraft(c,frame,current,camera,resolved?null:event)
    return true
  }
  async function renderDraft(w,h,targets){
    const current=sketch
    if(surface){
      previousFrame=surface.frame(w,h,targets,null)
      if(!await previousFrame||current!==sketch)return false
    }else{
      if(solid.width!==w||solid.height!==h)webgl.setSize(w,h,false)
      if(model)model.visible=false
      try{
        webgl.clear()
        webgl.setScissorTest(true)
        for(const item of targets){
          const rect=[item.x,h-item.y-item.h,item.w,item.h]
          webgl.setViewport(...rect);webgl.setScissor(...rect)
          scene.add(item.group)
          try{webgl.render(scene,item.camera)}finally{scene.remove(item.group)}
        }
      }finally{
        webgl.setScissorTest(false);webgl.setViewport(0,0,w,h)
        if(model)model.visible=true
      }
    }
    solid.hidden=false
    return true
  }
  async function paint(data){
    const {stage,t,n,layer,events,loading,bytes,p:plan,mode,playing,resolved,volume}=data
    const ticket=version
    width=host.clientWidth;height=host.clientHeight
    if(!width||!height)return
    const designing=stage===1&&volume&&!loading
    // The previous render and its scores form a single snapshot. Preserve its
    // ink while the next worker job runs, then commit both layers together.
    scaleCanvas(c,width,height,!designing)
    if(!designing&&sketch){
      retireSketch()
      if(stage!==1){manual=false;camera.zoom=1}
    }
    if(solid&&!designing)solid.hidden=stage<3||!n||!ship
    orbit.enabled=designing||stage>=2&&!loading&&layer==null&&!!ship
    ink.style.cursor=orbit.enabled?'grab':'default'
    if(layer==null){nodes=null;tooltip.hidden=true}
    if(loading){
      if(stage===0&&volume){
        if(data.comparing)lanes.forEach(builder=>builder.warmup())
        else drafts.warmup()
      }
      return compass(c,width,height,loading,bytes)
    }
    if(designing)return data.choice?showTrials(data):showSketch(data)
    if(resolved)return draft(c,width,height,planSteps(plan),plan,'plan')
    if(stage<2)return draft(c,width,height,events,plan,mode)
    if(layer!=null){
      const dots=decoderView(c,width,height,decoder,layer)
      if(dots.length!==nodes?.length)tooltip.hidden=true
      nodes=dots
      return
    }
    if(!ship)return
    focus(stage,t)
    if(stage===2||stage===3&&!n)return sectionFrame(Math.min(64,Math.floor(t*65)),1,stage===3)
    if(!n)return
    const {byMesh,index}=prefixes(ship.construction,n)
    const w=c.canvas.width,h=c.canvas.height
    if(stage===3)sectionFrame(64,.59*(1-t),true)
    if(stage<7)trail(ship.construction.spans,index,n,playing)
    if(surface){
      const prefix=n===ship.stats.triangles?undefined:byMesh
      previousFrame=surface.frame(w,h,[{group:model,camera,x:0,y:0,w,h,prefix}],null)
      await previousFrame
    }else{
      if(solid.width!==w||solid.height!==h)webgl.setSize(w,h,false)
      const ranges=[]
      try{
        for(const mesh of model.children){
          const g=mesh.geometry
          ranges.push([g,g.drawRange.start,g.drawRange.count])
          g.setDrawRange(0,byMesh.get(mesh.name)||0)
        }
        webgl.render(scene,camera)
      }finally{
        for(const [g,start,length] of ranges)g.setDrawRange(start,length)
      }
    }
    return ticket===version
  }
  return {bind,clear,paint,reset,draftState,async idle(){await previousFrame;await nova?.wait()}}
}
