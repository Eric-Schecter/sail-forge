import {cards,cardProgram} from './catalog.js'
import {modelId,retriever,selection} from './search.js'
import {predict,predictImageEdit,prepareStyle} from '../mlp/predict.js'
import {assetJSON} from './assets.js'
import {planSeed} from '../loft-plan.js'
import {normalize} from '../schema.js'

const names=new Map(cards.map(card=>[card.id,card.name]))
export const cardName=id=>names.get(id)
const finder=retriever(cards)
let loading
function initialize(){
  // Missing or out-of-date vectors can be rebuilt from the shipped cards.
  return loading??=finder.ready(assetJSON('index-vectors.json').catch(()=>undefined))
    .catch(e=>{loading=undefined;throw e})
}

export function prepareDesign(){
  return Promise.all([initialize(),prepareStyle()])
}

export async function imageBrief(text,base){
  const start=performance.now()
  try{await prepareDesign()}
  catch(e){throw Error('本地文字模型加载失败，请检查网络后重试，或清空文字仅使用图片。',{cause:e})}
  const loadMs=performance.now()-start
  const edit=await predictImageEdit(text,base,finder.embed)
  return {...edit,loadMs,ms:performance.now()-start-loadMs}
}

// V4 extends the V3 structure and V2 free-design paths with a style head.
// A named reference can anchor an edit. Other prompts go to its free-design
// network, including briefs without any matching card.
export async function designBrief({prompt,variation},seed,locks,current){
  const start=performance.now()
  try{await prepareDesign()}
  catch(e){throw Error('本地文字模型加载失败，请检查网络后重试。',{cause:e})}
  const loadMs=performance.now()-start
  const prediction=await predict(prompt,planSeed(seed,variation),finder,4)
  const {version,inheritance,references,overrides,ms,art}=prediction
  const plan=finishDesign(prediction.plan,locks,current)
  const anchor=inheritance.active&&references.find(r=>r.name===inheritance.base)
  const retrieval=anchor?{id:anchor.id,match:anchor.kind}:undefined
  const network=inheritance.active?'MLP V4 · 母版改造':'MLP V4 · 自由设计'
  return {version,model:'MLP V4',network,plan,references,inheritance,overrides,retrieval,art,ms,loadMs}
}

export function finishDesign(input,locks,current){
  const p={...input,loftVersion:2,endVersion:2,deckVersion:2,rigVersion:2,
    ornamentVersion:2,materialVersion:2}
  if(locks.size||locks.hull){p.length=current.length;p.beam=current.beam}
  if(locks.hull){
    p.hull=current.hull;p.hullMix=current.hullMix;p.seed=current.seed;p.type=current.type;p.armor=current.armor
  }
  for(const key of ['rig','deck','paint'])if(locks[key])p[key]=current[key]
  if(locks.paint||locks.hull){
    const plating=locks.hull?current.finish:p.finish
    p.finish={...(locks.paint?current.finish:p.finish),coverage:plating?.coverage,thickness:plating?.thickness}
  }
  return normalize(p)
}

export async function matchBrief(text){
  const start=performance.now()
  const cold=!loading
  try{await initialize()}catch(e){console.warn('本地向量模型不可用，改用船名和关键词',e)}
  const loadMs=cold?performance.now()-start:0
  const found=await finder.search(text)
  const choice=selection(found)
  if(choice!=='single'){
    const suggestions=found.filter(r=>choice!=='multiple'||r.alias).map(r=>r.card.name)
    const reason=choice==='multiple'?'请先选定一种船型。':'没有匹配的船型，请补充船名或特征。'
    return {message:reason+(suggestions.length?'可以试试「'+suggestions.join('」「')+'」。':'')}
  }
  const {card,alias,cosine}=found[0]
  const retrieval={id:card.id,match:alias?'alias':cosine==null?'keyword':'semantic',cosine}
  return {retrieval,model:cosine==null?'关键词':modelId,program:cardProgram(card),
    ms:performance.now()-start-loadMs,loadMs}
}

// The whole card has already been selected. These are real builder inputs,
// not a simulated stream of model predictions.
export async function buildMatch(reading,job,report){
  report('正在建造'+cardName(reading.retrieval.id))
  for(const [key,value] of Object.entries(reading.program)){
    job.observe({key,value,audit:{source:'atlas'}})
    await job.flush?.()
  }
  return reading
}
