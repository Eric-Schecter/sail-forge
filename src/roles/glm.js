// The cloud designer emits a flat ship specification, never executable code,
// a mesh, or per-token scores. Reuse the same loft and live builder as Qwen.
import {decisions,fields,glmModel,glmVocabulary} from './design-fields.js'
import {orders,countWords} from './orders.js'
import {photograph} from './photograph.js'
import {measurements} from './survey.js'

export {glmModel,glmVocabulary}
const sailCodes='角斜硬裸一二三四'
const keyNames=new Map(['summary',...fields].flatMap(k=>[[k,k],[k.endsWith('s')?k.slice(0,-1):k+'s',k]]))
const invalid=()=>Error('智谱返回的造船参数不完整或格式错误，请重试。')

// Consume only complete JSON string pairs. A field can straddle any number
// of SSE events. Release an ordered prefix as it becomes available. Hold
// wings (the live builder's commit event) until the stream ends cleanly.
export function shipFields(){
  let text='',partial='',started=false,closed=false,i=0
  const values=new Map()
  function feed(delta){
    text+=delta
    if(text.length>8192)throw invalid()
    partial+=delta
    const ready=[]
    if(!started){
      const at=partial.indexOf('{')
      if(at<0)return ready
      if(!/^\s*(?:```(?:json)?\s*)?$/i.test(partial.slice(0,at)))throw invalid()
      partial=partial.slice(at+1)
      started=true
    }
    while(!closed){
      const match=partial.match(/^\s*"([A-Za-z]+)"\s*:\s*("(?:[^"\\]|\\.)*")\s*([,}])/u)
      if(!match)break
      const [,label,encoded,separator]=match
      const key=keyNames.get(label.toLowerCase())
      if(values.has(key)||!key)throw invalid()
      let value=JSON.parse(encoded).trim()
      // Relative widths may arrive as a compound adjective ("moderately broad").
      if(key==='beam'&&/^中(?:等)?(?:偏)?[窄宽]$/.test(value))value=value.at(-1)
      if(key==='stern'&&value==='高峻')value='峻'
      if(key==='summary'?(!value||value.length>480):key==='sails'?
        !(value==='无'||value.length>0&&value.length<=5&&[...value].every(c=>sailCodes.includes(c))):
        !(value.length===1&&decisions[key][0].includes(value)))throw Error('智谱返回了无效的船型字段 '+key+'，请重试。')
      values.set(key,value)
      partial=partial.slice(match[0].length)
      closed=separator==='}'
      // If the complete object omits the forecastle, fit it to the freeboard.
      // Never fill gaps in a truncated stream or invent an AI observation.
      const fitFore=closed&&!values.has('fore')&&values.has('free')
      if(fitFore)values.set('fore',values.get('free')==='低'?'平':values.get('free'))
      while(i<fields.length-1&&values.has(fields[i])){
        const k=fields[i++]
        ready.push(k==='fore'&&fitFore?[k,values.get(k),'freeboard']:[k,values.get(k)])
      }
    }
    return ready
  }
  function finish(){
    if(!closed||!/^\s*(?:```)?\s*$/.test(partial)||!values.has('summary')||
       !values.has('wings')||i!==fields.length-1)throw invalid()
    return {summary:values.get('summary'),wings:values.get('wings')}
  }
  return {feed,finish}
}

function imageData(image){
  // Re-encode pixels only. Never send file names, EXIF or the notebook.
  const canvas=document.createElement('canvas')
  const k=Math.min(1,1024/Math.max(image.width,image.height))
  canvas.width=Math.max(1,Math.round(image.width*k))
  canvas.height=Math.max(1,Math.round(image.height*k))
  canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
  const png=canvas.toDataURL('image/png')
  return png.length<=2000000?png:canvas.toDataURL('image/jpeg',.94)
}

export async function glmDesign(job,report){
  const {image,reference,prompt,observe,flush,locks,current,variation,note,progress}=job
  const start=performance.now(),parser=shipFields(),choices=[],program={}
  const {fixed,rig,tiers}=orders(prompt)
  if(locks?.rig)fixed.count=countWords[current.rig.masts.length]
  const observations=note?.observations??reference?.debug?.photo??photograph(image,reference)
  const measured=measurements(reference,observations)
  let firstMs,usage
  // A fitted side/quarter projection is stronger evidence about yard
  // orientation than a generic caption. Its tier count is still an estimate.
  // Keep both values for review; a specific owner's instruction always wins.
  const profile=reference?.valid&&(reference.marine||reference.quarter)
  const evidence=profile?{sails:reference.masts.map((_,i)=>measured['s'+i]).join(''),
    view:reference.quarter?'quarter':'side',aspect:+reference.aspect.toFixed(2)}:undefined
  async function accept(key,proposal,override=fixed[key],fitted,origin='glm'){
    const source=override?'order':fitted&&proposal!==fitted?'projection':origin,value=override||fitted||proposal
    program[key]=value
    choices.push({key,value,proposal,source})
    observe?.({key,value,audit:{source,proposal}})
    await flush?.()
  }
  async function build(key,value,origin){
    if(key==='size')report('推敲船体线型')
    if(key==='use')report('安排甲板与推进结构')
    if(key==='spur')report('设计船首、船尾与帆面图案')
    if(key!=='sails')return accept(key,value,fixed[key],undefined,origin)
    report('确定桅位与帆装')
    const sails=value==='无'?'':value
    await accept('count',countWords[sails.length],fixed.count,evidence&&measured.count)
    const n=countWords.indexOf(program.count)
    for(let i=0;i<n;i++){
      const form=rig(i,n),proposed=sails[i]
      const square=proposed&&'一二三四'.includes(proposed)
      const estimate=evidence?.sails.length===n?evidence.sails[i]:null
      const fitted=estimate&&(!proposed||!square||!'一二三四'.includes(estimate))?estimate:null
      const forced=form==='横'?tiers(i,n)||(square?proposed:'一'):form
      if(!forced&&!proposed&&!fitted)throw Error('智谱返回的帆装少于指定的桅数，请重试。')
      await accept('s'+i,proposed,forced,fitted)
    }
  }
  report(image?'智谱正在读图':'智谱正在设计船体')
  const abort=new AbortController()
  const timer=setTimeout(()=>abort.abort(),125000)
  try{
    const endpoint=document.documentElement.dataset.designApi||'/api/glm'
    const body=JSON.stringify({prompt,image:image?imageData(image):undefined,measured,evidence,fixed,
      variation,caption:note?.caption})
    progress?.('request')
    const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
      credentials:'omit',redirect:'error',signal:abort.signal,body})
    if(!res.ok)throw Error((await res.json().catch(()=>null))?.error||'智谱设计服务未就绪。')
    let pending=''
    for await(const piece of res.body.pipeThrough(new TextDecoderStream())){
      pending+=piece
      const lines=pending.split('\n')
      pending=lines.pop()
      for(const line of lines){
        const message=JSON.parse(line)
        if(message.error)throw Error(message.error)
        if(message.done){
          if(usage||message.model!==glmModel)throw invalid()
          usage=message.usage??{}
        }else{
          if(usage||typeof message.text!=='string')throw invalid()
          if(firstMs==null&&message.text){
            firstMs=performance.now()-start
            progress?.('reply')
          }
          // Count ordered plan fields, not transport chunks or the number
          // of meshes created when one sail specification expands into masts.
          for(const field of parser.feed(message.text)){
            progress?.('field',field[0])
            await build(...field)
          }
        }
      }
    }
    if(pending||!usage)throw invalid()
    const {summary,wings}=parser.finish()
    const responseMs=performance.now()-start
    progress?.('field','wings')
    await accept('wings',wings)
    return {answer:summary,model:glmModel,program,choices,measured:!!reference?.valid,
      observations,recalled:!!note,questions:1,visual:+!!image,loadMs:0,
      firstMs,responseMs,ms:performance.now()-start,usage,evidence}
  }catch(e){
    if(abort.signal.aborted)throw Error('等待智谱返回设计超时，请稍后重试。')
    throw e
  }finally{clearTimeout(timer);abort.abort();progress?.('end')}
}
