import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { vec,PI,sin,cos } from './mesh.js'
import { destroy } from './generator.js'

export const angles={hero:[24,12],front:[90,3],side:[0,3],back:[-90,3],quarter:[45,11],deck:[-38,49]}
function pedestal(){
  const surface=new T.Group()
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=2048
  const c=canvas.getContext('2d')
  c.translate(1024,1024)
  function line(x,y,a,b,color,width=2){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke()
  }
  function circle(r,col,w=2){
    c.beginPath();c.arc(0,0,r,0,2*PI);c.strokeStyle=col;c.lineWidth=w;c.stroke()
  }
  for(let i=0;i<360;i++){
    c.rotate(PI/180)
    const major=!(i%30), mid=!(i%5)
    line(0,902,0,major?854:mid?873:890,major?'#f2d089ab':'#88b5b576',mid?3:2)
    if(major)line(0,848,0,781,'#78a7b948')
  }
  circle(913,'#b3cecc78',2);circle(845,'#8ebec45a');circle(771,'#74b2bd36')
  circle(600,'#74b2bd2b')
  const wash=c.createRadialGradient(0,0,50,0,0,1000)
  wash.addColorStop(0,'#40757940');wash.addColorStop(1,'#40757900')
  c.fillStyle=wash;c.fillRect(-1024,-1024,2048,2048)
  c.scale(1,.34)
  const shadow=c.createRadialGradient(0,0,45,0,0,784)
  shadow.addColorStop(0,'#010913f8');shadow.addColorStop(.55,'#01091382');shadow.addColorStop(1,'#01091300')
  c.fillStyle=shadow;c.fillRect(-1024,-1024,2048,2048)
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=8
  const plane=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,toneMapped:false}))
  plane.rotation.x=-PI/2;surface.add(plane)
  return surface
}

export function studio(host,withPose,correct) {
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance',preserveDrawingBuffer:true})
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.07
  host.append(renderer.domElement)
  const scene=new T.Scene(), floor=pedestal()
  scene.add(floor)
  const cam=new T.PerspectiveCamera(30,1,.3,1300)
  const screenCamera=correct?cam.clone():cam,home=vec()
  const orbit=new OrbitControls(cam,renderer.domElement)
  orbit.enableDamping=true
  orbit.dampingFactor=.14
  orbit.minPolarAngle=.035
  orbit.maxPolarAngle=PI*.83
  orbit.zoomSpeed=1.18
  orbit.enablePan=true
  orbit.zoomToCursor=!correct
  const sky=new T.HemisphereLight(0xfff6ee,0xc1cfe7,1.38)
  scene.add(sky)
  const sun=(color,intensity,pos)=>{
    const light=new T.DirectionalLight(color,intensity)
    light.position.copy(pos)
    scene.add(light)
    return light
  }
  const key=sun(0xffe6ba,2.66,vec(46,65,39))
  key.castShadow=true
  key.shadow.mapSize.set(2048,2048)
  Object.assign(key.shadow.camera,{left:-43,right:43,top:58,bottom:-40,near:.1,far:178})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias=-.00015;key.shadow.normalBias=.035
  sun(0xffcc88,2.13,vec(-27,32,-48))
  sun(0xc2dcff,.78,vec(-28,14,18))
  let object,angle='hero',center=vec(),dims=vec(),distance=1
  let width=0,height=0,frames=0
  const render=()=> {
    if(correct&&object){
      const eye=cam.position.clone().sub(orbit.target)
      eye.setLength(Math.max(distance*.75,eye.length())).add(home)
      screenCamera.copy(cam).position.add(correct(object,eye,cam.quaternion))
    }
    floor.visible=!!object&&screenCamera.position.y>floor.position.y+.2
    if(withPose)withPose(()=>renderer.render(scene,screenCamera))
    else renderer.render(scene,screenCamera)
  }
  function invalidate() {
    if(!frames)requestAnimationFrame(tick)
    frames=3
  }
  function tick(){
    orbit.update();render()
    if(--frames)requestAnimationFrame(tick)
  }
  orbit.addEventListener('change',invalidate)
  function view(key='hero') {
    if(!object)return
    angle=key
    const recipe=object.userData.pelagos
    const pose=key==='hero'&&recipe?.deck?.bulwark?[recipe.deck.portView?-117:-63,1]:key==='hero'&&recipe?.deck?.ram?[recipe.rig?.tack===1?24:156,3]:angles[key]
    const [a,h]=pose.map(x=>x*PI/180)
    const dir=vec(sin(a)*cos(h),sin(h),cos(a)*cos(h))
    const target=center.clone()
    // Fit all projected mesh vertices, including pennants and bowsprit. A box
    // alone leaves excessive margins at oblique angles.
    const right=vec().crossVectors(cam.up,dir).normalize(), up=vec().crossVectors(dir,right)
    const margin=height<430?1.16:1.135
    const ytan=Math.tan(cam.fov*PI/360)/margin,xtan=cam.aspect*ytan
    let l=-Infinity,r=-Infinity,b=-Infinity,t=-Infinity
    object.updateMatrixWorld(true)
    const pt=vec()
    object.traverse(m=>{
      if(!m.isMesh)return
      const p=m.geometry.attributes.position
      for(let i=0;i<p.count;i++){
        pt.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).sub(center)
        const x=pt.dot(right),y=pt.dot(up),z=pt.dot(dir)
        l=Math.max(l,z-x/xtan);r=Math.max(r,z+x/xtan)
        b=Math.max(b,z-y/ytan);t=Math.max(t,z+y/ytan)
      }
    })
    target.addScaledVector(right,(r-l)*xtan/2).addScaledVector(up,(t-b)*ytan/2)
    distance=Math.max((r+l)/2,(b+t)/2)
    orbit.minDistance=distance*.08
    orbit.maxDistance=distance*3
    orbit.target.copy(target)
    home.copy(target)
    cam.position.copy(target).addScaledVector(dir,distance)
    orbit.update();render();invalidate()
  }
  function resize(){
    width=host.clientWidth;height=host.clientHeight
    if(!width||!height)return
    cam.aspect=width/height;cam.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(2,devicePixelRatio))
    renderer.setSize(width,height)
    view(angle)
  }
  resize()
  new ResizeObserver(resize).observe(host)
  function show(group) {
    if(object){
      scene.remove(object)
      destroy(object)
    }
    object=group
    if(!object){render();return}
    scene.add(group)
    const bounds=new T.Box3().setFromObject(group,true)
    bounds.getCenter(center);bounds.getSize(dims)
    floor.position.y=bounds.min.y-.61
    floor.scale.setScalar(dims.x*1.46)
    renderer.shadowMap.needsUpdate=true
    view(angle)
  }
  function zoom(mult){
    const delta=cam.position.clone().sub(orbit.target)
    cam.position.copy(orbit.target).addScaledVector(delta,mult)
    orbit.update();invalidate()
  }
  return {renderer,cam,screenCamera,orbit,show,view,zoom,render,get object(){return object}}
}
