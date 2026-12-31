import med from './med.js'
import atlantic from './atlantic.js'
import coastal from './coastal.js'
import east from './east.js'
import west from './west.js'
import south from './south.js'
import expansion from './expansion.js'
import {baselineSeed,upgrade,sampleMould} from './mould.js'
import {planSeed} from '../loft-plan.js'
import {fields,decisions} from '../design-fields.js'
import {countWords} from '../orders.js'
import {openLoft} from '../open-loft.js'

export {baselineSeed}
export {familyNames} from './profiles.js'

export function readSlots(card){
  const tokens=card.slots.trim().split(/\s+/)
  if(tokens.length!==fields.length)throw Error(card.id+' 需要 '+fields.length+' 项设计值')
  return Object.fromEntries(fields.map((key,i)=>{
    const v=tokens[i]
    if(key==='sails'?!/^(无|[角斜硬裸一二三四]{1,5})$/.test(v):v.length!==1||!decisions[key][0].includes(v))
      throw Error(card.id+' 无效字段 '+key+' = '+v)
    return [key,v]
  }))
}

// Keep the text strictly on the retrieval side. No per-field overrides or LLM.
export function cardProgram(card){
  const program={}
  // Emit the mast count and its sails in place, before rig dimensions.
  // The live builder finalizes on "wings", so it must always come last.
  for(const [key,value] of Object.entries(readSlots(card))){
    if(key!=='sails'){program[key]=value;continue}
    const masts=value==='无'?[]:[...value]
    program.count=countWords[masts.length]
    masts.forEach((s,i)=>program['s'+i]=s)
  }
  return program
}
export function compileCard(card,seed=baselineSeed){
  return openLoft({prompt:'',seed,variation:0,mould:sampleMould(card,seed)},cardProgram(card))
}

const index=new Map()
for(const [batch,entries] of [[med,atlantic,coastal],[east,west,south],expansion].entries()){
  for(const entry of entries.flat()){
    if(!/^[a-z0-9-]+$/.test(entry.id)||index.has(entry.id)||!entry.aliases?.length||
       !entry.name||!entry.en||!entry.description||!entry.descriptionEn||!entry.use||new URL(entry.source).protocol!=='https:')
      throw Error('无效船型卡 '+entry.id)
    const card=upgrade(entry,batch+1,readSlots(entry))
    // Avoid compiling every ship during initial page load. JSON exports include
    // the complete, normalised recipe independent of the legacy 34 slots.
    Object.defineProperty(card,'baseline',{enumerable:true,get:()=>compileCard(card)})
    index.set(card.id,card)
  }
}
export const cards=[...index.values()]
export function cardMould(id,seed,variation){
  return sampleMould(index.get(id),planSeed(seed,variation))
}
