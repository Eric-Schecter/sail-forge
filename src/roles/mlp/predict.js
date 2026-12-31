import {axes,clip,normalize} from '../schema.js'
import {assetJSON} from '../archetypes/assets.js'
import {orders,emblemCodes,swatches} from '../orders.js'
import {random} from '../../mesh.js'
import {network} from './network.js'
import {selectReferences,structuralReference} from './references.js'
import {editRequest} from './edit-input.js'
import {editNetwork} from './edit-network.js'
import {styleNetwork,artDirection} from './style-network.js'
import {projectEdit,proportions} from './edit-plan.js'
import {editOrders} from './edit-orders.js'
import {appearance} from './appearance.js'
import {weatherProfile} from './style-plan.js'
import {setCount,setOars,setGuns,setOutfit,applyConstraints} from './retarget.js'

const loading=new Map()
async function load(version){
  const file=version===1?'ship-mlp.json':'ship-mlp-v'+version+'.json'
  let model
  try{
    model=await assetJSON(file)
  }catch(e){
    throw Error('船型设计模型加载失败，请检查网络后再次点击「生成」。',{cause:e})
  }
  if(model.version!==version)throw new Error('MLP 模型版本不符')
  return version===4?styleNetwork(model):version===3?editNetwork(model):network(model)
}

function mixture(y){
  const v=[y.mix0,y.mix1,y.mix2].map(x=>Math.max(1,x))
  const sum=v[0]+v[1]+v[2]
  const [a,b]=v.map(x=>Math.round(1000*x/sum))
  return [a,b,1000-a-b]
}

function layout(y,n){
  return Array.from({length:n},(_,i)=>{
    const start='m'+i+'.'
    const center=n===1?50:17+64*i/(n-1)
    return {x:center+clip(y[start+'x'],-11,11),h:y[start+'h'],w:y[start+'w'],
      rake:y[start+'rake'],sail:y['sail'+i]}
  })
}

// Always project the numeric outputs into the supported range. Apply the
// same geometric constraints to the unaided and directive-aware previews.
function fit(p,y,allowDrift=false){
  const {deck:d,rig:r,paint:a}=p
  const n=r.masts.length
  if(!n){
    r.flags=r.sprit=r.jib=0
    if(!d.oars&&!allowDrift)d.oars=Math.max(2,Math.round(p.length/2.7))
  }
  if(!d.oars){
    delete d.bulwark
    delete d.thwarts
  }
  if(d.oars&&(d.guns||d.oars>16||d.bulwark)){
    d.bulwark=clip(y['deck.bulwark'],35,100)
    d.sweepSpan=y['deck.sweepSpan']
    d.lanterns=d.gallery?3:0
    d.ports=Math.min(d.ports,Math.round(p.length/4.6))
  }
  d.battery=d.guns?(d.bulwark?2:clip(d.battery,2,4)):0
  if(d.outfit==='war'&&!d.guns)d.outfit='none'
  if(d.outfit==='trade')d.cargo=Math.max(d.cargo,1)
  if(d.outfit==='scout')d.cargo=1
  if(d.outfit==='war'||d.outfit==='none')d.cargo=0
  if(d.raised<6)d.raised=d.gallery=0
  if(d.gallery===2&&d.raised<Math.ceil(5.8*p.length/p.beam))d.gallery=1
  if(d.thwarts&&!n&&!d.cabin&&!d.cargo&&!d.guns&&!d.beak){
    d.raised=d.forward=d.gallery=0
    delete d.ram
  }
  if(d.ram)r.sprit=r.jib=0
  if(d.decor===2){
    d.relief=clip(y['deck.relief'],25,100)
    if(a.emblem===8)d.coronet=1
  }
  if(r.masts.some(m=>m.sail==='lateen')){
    r.sweep=clip(y['rig.sweep'],30,100)
    r.tack=-1
  }
  for(const m of r.masts){
    if(m.sail.startsWith('square'))m.h=Math.max(m.h,15*Number(m.sail.at(-1)))
    if(n>2&&!m.sail.startsWith('square'))m.w=Math.min(m.w,143/n)
  }
  a.ink=['#fff3db','#fff7e9','#edc25b','#f1b951','#eedcba','#9d9c95'].includes(a.sail)?'#762925':'#ffda84'
  if(a.border===3)a.stripe??=a.ink
  return normalize(p)
}

function decode(y,seed){
  const hullMix=mixture(y)
  const type=['caravel','galleon','fluyt'][hullMix.indexOf(Math.max(...hullMix))]
  const p={v:2,type,seed,hullMix,length:y.length,beam:0,hull:{},deck:{},rig:{},paint:{index:0,gilt:'#ffd474'}}
  for(const [k,v] of Object.entries(y)){
    const [group,name]=k.split('.')
    if(['hull','deck','rig','paint'].includes(group))p[group][name]=v
  }
  const d=p.deck
  for(const key of ['ram','bulwark','neck','thwarts','lattice']){
    if(y[key])d[key]=d[key]??1
    else delete d[key]
  }
  delete d.sweepSpan
  delete d.relief
  delete p.rig.sweep
  d.oars=y.rowing?Math.max(1,Math.round(d.oars)):0
  p.rig.masts=layout(y,y.count)
  // 311 is the canonical view. New seeds vary continuous shape within the
  // training augmentation envelope and never change the decoded categories.
  const rand=random(seed)
  const delta=k=>seed===311?0:(rand()*2-1)*k
  p.length=clip(p.length*(1+delta(.031)),12,68)
  p.beam=p.length/clip(y.aspect+delta(.09),2.42,6.6)
  for(const key of Object.keys(axes.hull))p.hull[key]+=delta(key==='peak'?2:5)
  for(const m of p.rig.masts){m.x+=delta(1);m.h+=delta(3);m.w+=delta(2)}
  p.rig.puff+=delta(7)
  p.rig.yaw+=delta(3)
  return p
}

// The same literal parser used for manual ship edits. No vessel name
// routes and no translation through a preconfigured 34-slot recipe.
function direct(p,y,text,original,art){
  const command=original?editOrders(text,original):orders(text)
  const {fixed:f,e}=command
  appearance(p,text,f,e,art,!!original)
  if(art)weatherProfile(p,text,art,original,f,e)
  return applyOrders(p,text,original,command,y,art?.profile==='tall')
}

export function applyOrders(p,text,original,command,y,tall=false){
  const {fixed:f,e,o,rig,tiers,s,restore}=command
  const {deck:d,rig:r,hull:h,paint:a}=p
  const sizes=original?proportions(text):{}
  const ratio=p.length/p.beam
  if(sizes.length)p.length=original.length*sizes.length
  else if(e.length)p.length=e.length
  else if(f.size==='小')p.length=Math.min(24,p.length)
  else if(f.size==='大')p.length=Math.max(39,p.length)
  else if(f.size==='巨')p.length=Math.max(54,p.length)
  if(sizes.beam)p.beam=original.beam*sizes.beam
  else if(sizes.length)p.beam=original.beam
  else p.beam=e.beam??p.length/(f.beam==='宽'?Math.min(3.25,ratio):f.beam==='细'?Math.max(5.36,ratio):ratio)
  if(f.depth)h.draft=f.depth==='浅'?Math.min(h.draft,-60):Math.max(h.draft,46)
  if(f.free)h.mid=f.free==='高'?Math.max(h.mid,50):Math.min(h.mid,-55)
  if(f.bottom)h.round=f.bottom==='尖'?-68:65
  if(f.bottom==='平')h.rocker=-85
  if(f.stem==='翘')h.bow=Math.max(70,h.bow)
  if(f.stem==='尖'||f.stem==='圆')h.entry=f.stem==='尖'?-75:55
  if(f.stern)d.raised=({平:0,低:14,高:32,峻:42})[f.stern]
  if(f.house)d.cabin='露拱塔篷'.indexOf(f.house)
  if(f.lights)d.gallery='无单双'.indexOf(f.lights)
  if(f.detail)d.decor='简雅繁'.indexOf(f.detail)
  if(f.beak)d.beak='短卷鹰龙神'.indexOf(f.beak)
  if(f.spur)d.ram=({无:0,短:21,长:45})[f.spur]
  const role=({战:'war',贸:'trade',探:'scout',空:'none'})[f.use]
  const guns='无单双'.indexOf(f.guns)
  if(original){
    if(role)setOutfit(p,role)
    // The general parser treats a bare mention of guns as one deck.
    // Preserve multi-deck ships unless the request specifies a quantity.
    const tier=s.match(/(?:火炮|舷炮|舰炮|炮位)(?:分|设|改为|排成|改成|共|要)?\s*([单一双二两三123])层/)||
      s.match(/([单一双二两三123])(?:层|排|列)(?:火炮|舷炮|舰炮|炮)/)
    if(tier&&guns!==0)setGuns(p,/[单一1]/.test(tier[1])?1:/[三3]/.test(tier[1])?3:2)
    else if(f.guns&&(guns!==1||d.guns<2||/[单一1](?:层|排|列)/.test(s)))setGuns(p,guns)
    if(f.oars)setOars(p,o.pairs??(f.oars==='无'?0:Math.max(f.oars==='密'?17:3,d.oars)))
  }else{
    if(f.guns)d.guns=guns
    if(f.use)d.outfit=role
    if(f.oars)d.oars=o.pairs??(f.oars==='无'?0:Math.max(f.oars==='密'?17:3,Math.round(y['deck.oars'])))
  }
  if(f.shields)d.shields=Number(f.shields==='有')
  let count=e.masts??r.masts.length
  if(!count&&e.masts==null&&(f.oars==='无'||e.sail||f.cloth))count=1
  const single=/(?:只有|仅有|只挂|一共)?一面[^,。]{0,5}帆/.test(s)
  if(single&&e.masts==null)count=1
  if(count!==r.masts.length){
    if(original||tall)setCount(p,count)
    else r.masts=layout(y,clip(count,0,5))
  }
  r.masts.forEach((m,i)=>{
    const code=rig(i,count)
    const layers=tiers(i,count)
    if(code==='横'||layers){
      const levels=layers?'一二三四'.indexOf(layers)+1:single?1:m.sail.startsWith('square')?m.sail.at(-1):2
      m.sail='square'+levels
    }else if(code)m.sail=({硬:'lug',角:'lateen',斜:'gaff',裸:'bare'})[code]
    if(f.height)m.h=f.height==='高'?Math.max(m.h,95):Math.min(m.h,55)
    if(sizes.height&&original.rig.masts[i])m.h=original.rig.masts[i].h*sizes.height
    if(f.span)m.w=f.span==='阔'?Math.max(44,m.w):Math.min(23,m.w)
    if(f.tilt)m.rake=({前:7,后:-5,直:0})[f.tilt]
  })
  if(single)r.jib=r.sprit=0
  if(f.jib)r.jib='无单双'.indexOf(f.jib)
  if(f.symbol)a.emblem=emblemCodes.indexOf(f.symbol)
  if(f.edge)a.border='素线菱条'.indexOf(f.edge)
  if(f.cloth)a.sail=original&&!e.stripe&&e.clothName===f.cloth&&swatches[f.cloth]?swatches[f.cloth]:e.cloth??swatches[f.cloth]
  if(e.stripe)a.stripe=e.stripe
  if(e.wood)a.wood=e.wood
  if(e.trim)a.trim=e.trim
  restore?.(p,original)
  return f.oars==='无'&&e.masts===0
}

export function changes(raw,plan){
  const names={length:'船长',beam:'船宽',hull:'船体曲线',armor:'船壳装甲','rig.masts':'帆装','rig.jib':'艏帆',
    'deck.outfit':'甲板用途','deck.guns':'炮层','deck.oars':'桨数','deck.bulwark':'桨炮分层',
    'deck.raised':'尾楼','deck.gallery':'尾廊','deck.cabin':'舱楼','deck.beak':'船首像',
    'deck.decor':'雕饰','deck.ram':'撞角','deck.shields':'圆盾','paint.emblem':'纹章',
    'paint.sail':'帆色','paint.trim':'船色','paint.border':'帆边','paint.stripe':'条纹','paint.wood':'船壳色',finish:'材质处理'}
  const read=(p,k)=>JSON.stringify(k.split('.').reduce((o,f)=>o[f],p))
  const changed=Object.keys(names).filter(k=>read(raw,k)!==read(plan,k)).map(k=>names[k])
  if(!changed.length&&JSON.stringify(raw)!==JSON.stringify(plan))changed.push('结构细节')
  return changed
}

export function assemble(fields,text,seed=311,art){
  const base=decode(fields,seed)
  const raw=fit(structuredClone(base),fields)
  const allowDrift=direct(base,fields,text,null,art)
  const plan=fit(base,fields,allowDrift)
  return {raw,plan,overrides:changes(raw,plan)}
}

export function assembleEdit(fields,refs,request,seed=311,art){
  const proposed=projectEdit(fields,refs,seed)
  if(!proposed)return null
  const {raw,base,borrowed,name}=proposed
  const p=structuredClone(raw)
  direct(p,fields,request.sentence,base,art)
  const plan=applyConstraints(p)
  const changed=borrowed.length?[]:changes(base,raw)
  return {raw,plan,overrides:changes(raw,plan),inheritance:{active:true,base:name,changed,borrowed}}
}

function getModel(version){
  if(!loading.has(version))loading.set(version,load(version).catch(error=>{loading.delete(version);throw error}))
  return loading.get(version)
}

// All designs use V4. Load V2 or V3 only after the brief chooses a path.
export const prepareStyle=()=>getModel(4)

// The image plan stands in for the named reference in the edit network.
// No second lookup, card compilation or free-design decoding is needed.
export async function predictImageEdit(text,base,embed){
  const ref={kind:'image',weight:1,card:{baseline:base}}
  const request=editRequest(text,[],[ref],true)
  const [edit,style]=await Promise.all([getModel(3),getModel(4)])
  const vector=await embed(request.sentence)
  const {fields,confidence}=edit(vector,request.extra)
  const art=await artDirection(request.sentence,ref,embed,style)
  return {fields,confidence,art}
}

export async function predict(text,seed,finder,version=3){
  if(!text?.trim())throw new Error('请描述你想要的船')
  if(![1,2,3,4].includes(version))throw new Error('不支持的 MLP 版本')
  const start=performance.now()
  const vector=await finder.embed(text)
  // Keep the two structure heads frozen. Run the style head on individual
  // masked clauses, so a new material cannot erase an unrelated sail order.
  const cached=new Map([[text,vector]])
  async function embed(s){
    if(!cached.has(s))cached.set(s,await finder.embed(s))
    return cached.get(s)
  }
  const style=version===4?await getModel(4):null
  let brief=text,ranked=version>=2?finder.rank(text,vector):[]
  if(style?.compose&&finder.interrupted){
    for(const {card,name,fragment,span} of finder.interrupted(text,ranked)){
      const {fields,confidence}=style.compose([await embed(fragment)],card.baseline)
      if(!(fields.mood!=='keep'&&confidence.mood>.97||fields.shell!=='keep'&&confidence.shell>.98))continue
      const candidate=text.replace(span,name+'，'+fragment+'，')
      const next=finder.rank(candidate,vector)
      if(next[0]?.card.id!==card.id||!next[0].alias)continue
      brief=candidate
      ranked=next
      break
    }
  }
  const proposal=version>=3&&structuralReference(ranked)
  const refs=proposal?[proposal]:selectReferences(ranked,brief)
  const references=refs.map(({card,kind,weight})=>({id:card.id,name:card.name,kind,weight}))
  const request=version>=3&&editRequest(brief,ranked,refs,!!proposal)
  const art=style?await artDirection(request?.sentence??text,refs[0],embed,style):undefined
  if(request){
    const [run,masked]=await Promise.all([getModel(3),embed(request.sentence)])
    const {fields}=run(masked,request.extra)
    const edit=assembleEdit(fields,refs,request,seed,art?.decision)
    if(edit)return {...edit,fields,version,references,art,ms:performance.now()-start}
  }
  const run=await getModel(version===1?1:2)
  const {fields}=run(vector,refs)
  const inheritance=version>=3?{active:false,base:null,changed:[],borrowed:[]}:undefined
  return {...assemble(fields,text,seed,art?.decision),fields,version,references,inheritance,art,ms:performance.now()-start}
}
