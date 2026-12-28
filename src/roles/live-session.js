import {liveBuilder} from './live-builder.js'
import {livePlan} from './live-plan.js'
import {destroy} from './build.js'

// Tiny models can decide several fields within one refresh. Yield to the
// browser compositor, with no dwell time or timer for any particular field.
// A background tab may never receive an animation frame.
export async function displayTurn(){
  if(!document.hidden)await new Promise(resolve=>{
    function resume(){
      cancelAnimationFrame(id)
      document.removeEventListener('visibilitychange',resume)
      resolve()
    }
    const id=requestAnimationFrame(resume)
    document.addEventListener('visibilitychange',resume)
  })
  if(globalThis.scheduler?.yield)await globalThis.scheduler.yield()
}

// There is one live editor per ship. Inference can overlap the editor, but
// cannot enqueue a second accepted edit behind an unsubmitted first one.
export function liveSession({study,jobs,started,qa}){
  const ships=[],trace=[]
  let pending,error
  const editors=jobs.map(job=>({job,events:[],builder:liveBuilder()}))
  function accept(index,event){
    if(pending)throw Error('上一项造型参数还未提交')
    const t=performance.now()
    const editor=editors[index]
    if(ships[index])throw Error('已成型的帆船仍收到新的设计参数')
    editor.events.push(event)
    const record={index,key:event.key,value:event.value,accepted:t-started}
    trace.push(record)
    pending=(async()=>{
      const input=livePlan(editor.job,editor.events)
      const ship=await editor.builder.revise(input)
      record.built=performance.now()-started
      if(input.done)ships[index]=ship
      if(qa){
        const {plan:p}=ship
        Object.assign(record,ship.change,{length:p.length,beam:p.beam,
          masts:p.rig.masts.map(m=>m.sail),done:input.done,
          hull:ship.group.getObjectByName('Hull / hull')?.geometry.uuid,
          parts:ship.group.children.length,revision:ship.group.uuid})
      }
      const submitted=await study.revise(index,event,input,ship)
      record.submitted=submitted-started
      if(qa)Object.assign(record,ship.change,{epoch:performance.timeOrigin+started})
    })().catch(cause=>{error=cause})
  }
  async function flush(){
    if(pending){await pending;pending=null}
    if(error)throw error
  }
  function named(i,name){editors[i].job.name=name}
  function dispose(){
    for(const ship of ships)if(ship)destroy(ship.group)
    ships.length=0
  }
  return {accept,flush,named,dispose,ships,trace}
}
