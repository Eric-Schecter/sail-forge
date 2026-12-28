// A design prefix is deliberately independent of the finished hull, prompt
// and the remainder of the sampler log. This function never samples a token.
import {plain} from './schema.js'
import {schematic} from './blueprint.js'
import {loftPlan} from './loft-plan.js'

const nominal={
  beam:'中',stem:'直',free:'中',stern:'中',aft:'中',fore:'平',house:'露',guns:'无',
  count:'零',height:'中',span:'中',jib:'无',beak:'短',detail:'简',walk:'无',crest:'低',wings:'平',
  symbol:'素',edge:'素'
}
const readerKeys={用途:'role',大小:'size',船身:'beam',船尾:'stern',桅杆:'count',主帆:'sails',
  帆布:'cloth',船身颜色:'paint',武装:'guns',装饰:'detail'}
const planKeys={船型:'role',尺寸:'beam',帆装:'count',武装:'guns',帆色:'cloth',舷色:'paint'}
const readerRole=use=>/商船|渔船/.test(use)?'trade':/探险|快船|游艇/.test(use)?'scout':'war'
const knownColors=p=>({trim:p.paint.trim,sail:p.paint.sail,gilt:p.paint.gilt,ink:p.paint.ink})
function fromPlan(p,fields){
  // A hand-edited plan has no AI trace. Reveal its actual dimensions, deck
  // and mast records at the corresponding entries in planSteps().
  const copy=structuredClone(p)
  if(!fields.武装)copy.deck.guns=0
  if(!fields.帆装){
    copy.rig.masts=[];copy.rig.jib=copy.rig.sprit=0
  }
  for(const [i,m] of copy.rig.masts.entries())if(!fields['s'+i])m.sail='bare'
  if(!fields.舷色)copy.paint.emblem=copy.paint.border=0
  return copy
}

export function draftPlan({events,mode,role,seed,plan,resolved}){
  if(resolved)return {plan,final:true,key:'final',fields:{},colors:knownColors(plan),guides:[]}
  const fields=schematic(events,mode==='plan'?plan:null,mode)
  if(!fields.size)return null
  const last=events.at(-1).key
  let key=last
  if(mode==='reader'){
    key=readerKeys[last]||last
    role=readerRole(fields.用途)
    // A reference describes a class of rig, not a tier count per mast.
    if(fields.detail)fields.detail=({朴素:'简',精致:'雅',华丽:'繁'})[fields.装饰]
    if(fields.cloth==='黑')fields.cloth='墨'
    if(fields.cloth==='黄')fields.cloth='金'
  }
  if(mode==='plan'){
    const mast=/^尾起第 (\d) 桅$/.exec(last)
    key=mast?'s'+(Number(mast[1])-1):planKeys[last]||last
    const p=fromPlan(plan,fields)
    const colors=fields.舷色?knownColors(p):{sail:fields.帆色}
    return {plan:p,fields,key,colors,guides:[],manual:true}
  }
  // Unchosen measurements are neutral supports only. Do not place guns,
  // windows, cabins, decoration or a single piece of cloth on this basis.
  const x={...nominal,...Object.fromEntries(Object.entries(fields).filter(([,v])=>v!=null))}
  const n=Math.max(0,'零一二三四五'.indexOf(x.count))
  const guides=[]
  for(let i=0;i<n;i++){
    const choice=x['s'+i]
    if(!choice||choice==='横'){
      x['s'+i]='裸'
      if(choice==='横'||key==='span')guides.push(i)
    }
  }
  const p=loftPlan(plain(),{role,seed},x,{nominal:true})
  if(!fields.stem||mode==='reader'){
    p.hull.entry=0;p.hull.rake=0;p.hull.bow=0
  }
  if(!fields.stern){p.deck.raised=0;p.hull.tail=0}
  if(!fields.lights)p.deck.gallery=0
  if(!fields.jib)p.deck.sprit=0
  if(!fields.crest)p.deck.crest=0
  if(!fields.wings)p.deck.wings=0
  p.rig.flags=0
  const colors={sail:fields.cloth?p.paint.sail:null,trim:fields.paint==='白'?'#fff7de':fields.paint?p.paint.trim:null}
  return {plan:p,fields,key,colors,guides,keelOnly:!fields.beam,stationsOnly:mode!=='reader'&&!fields.height}
}
