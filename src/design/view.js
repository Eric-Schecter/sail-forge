import * as T from 'three'
import {studio} from '../studio.js'
// The three cards are actual scene renders. They share the WebGL renderer,
// but not the orbit camera, floor or the selected ship.
export function preview(host,withPose,correct){
  const studioView=studio(host,withPose,correct)
  const {renderer,cam,orbit}=studioView
  const scene=new T.Scene()
  scene.add(new T.HemisphereLight(0xfff5e8,0x89a4b5,1.85))
  for(const [x,y,z,color,power] of [[23,39,30,0xffe6bb,2.54],[-15,31,-28,0xffd894,2.35],[-25,15,26,0xc6edff,1.03]]){
    const light=new T.DirectionalLight(color,power)
    light.position.set(x,y,z)
    scene.add(light)
  }
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,900)
  const small=document.createElement('canvas')
  small.width=small.height=280
  const ctx=small.getContext('2d')
  const world=new T.Vector3()
  function portrait(object){
    const parent=object.parent
    const vp=renderer.getViewport(new T.Vector4())
    const sc=renderer.getScissor(new T.Vector4())
    const before=renderer.getScissorTest()
    const scale=renderer.getPixelRatio()
    const side=Math.min(320,renderer.domElement.width,renderer.domElement.height)
    const shadows=renderer.shadowMap.enabled
    try{
      renderer.shadowMap.enabled=false
      scene.add(object)
      const recipe=object.userData.pelagos
      const port=recipe?.deck?.ram&&recipe.rig?.tack!==1
      camera.position.set(77,41,port?-210:210)
      camera.lookAt(0,0,0)
      camera.updateMatrixWorld(true)
      object.updateMatrixWorld(true)
      const box=new T.Box3()
      object.traverse(m=>{
        if(!m.isMesh)return
        const p=m.geometry.attributes.position
        for(let i=0;i<p.count;i++)box.expandByPoint(world.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).applyMatrix4(camera.matrixWorldInverse))
      })
      const c=box.getCenter(new T.Vector3()),d=box.getSize(new T.Vector3())
      const extent=Math.max(d.x,d.y)*.53
      Object.assign(camera,{left:c.x-extent,right:c.x+extent,top:c.y+extent,bottom:c.y-extent})
      camera.updateProjectionMatrix()
      renderer.setViewport(0,0,side/scale,side/scale)
      renderer.setScissor(0,0,side/scale,side/scale)
      renderer.setScissorTest(true)
      renderer.render(scene,camera)
      ctx.clearRect(0,0,280,280)
      ctx.drawImage(renderer.domElement,0,renderer.domElement.height-side,side,side,0,0,280,280)
      return small.toDataURL('image/png')
    }finally{
      scene.remove(object)
      parent?.add(object)
      renderer.setViewport(vp)
      renderer.setScissor(sc)
      renderer.setScissorTest(before)
      renderer.shadowMap.enabled=shadows
      studioView.render()
    }
  }
  function show(group,preserve=false){
    const pos=cam.position.clone(),target=orbit.target.clone()
    const keep=studioView.object&&preserve
    studioView.show(group)
    if(keep){
      // A very short preview otherwise clamps the saved orbit while the
      // user scrubs length. Keep the current view inside its zoom limits.
      const distance=pos.distanceTo(target)
      orbit.minDistance=Math.min(orbit.minDistance,distance)
      orbit.maxDistance=Math.max(orbit.maxDistance,distance)
      cam.position.copy(pos);orbit.target.copy(target);orbit.update()
      studioView.render()
    }
  }
  return {view:studioView,show,portrait}
}
