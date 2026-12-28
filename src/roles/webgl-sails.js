import {preview} from '../design/view.js'
import {sailDrive} from './sail-travel.js'
import {poseRig} from './sail-pose.js'

export function sailingFallback(host,query,correct){
  let rig,frame
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const withPose=fn=>rig?rig.use(fn):fn()
  const {view,show,portrait}=preview(host,withPose,correct)
  const sails=sailDrive(()=>{frame??=requestAnimationFrame(tick)},()=>reduced.matches&&query.get('motion')!=='full')
  function release(){
    rig?.dispose();rig=null
    if(frame)cancelAnimationFrame(frame)
    frame=null
  }
  function tick(now){
    frame=null
    if(!view.object)return
    sails.tick(now)
    if(sails.value){
      rig??=poseRig(view.object)
      rig.pose(sails.value)
    }else release()
    view.renderer.shadowMap.needsUpdate=true
    view.render()
    if(sails.moving)frame=requestAnimationFrame(tick)
  }
  Object.assign(view,{sails,withPose,clearShip(){
    release()
    view.show(null)
    sails.reset()
  }})
  return {view,portrait,show(group,preserve){
    release()
    sails.reset()
    return show(group,preserve)
  }}
}
