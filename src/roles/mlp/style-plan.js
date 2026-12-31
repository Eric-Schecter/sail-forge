import {defaultFinish} from '../schema.js'
import {setCount,setSail,setOars} from './retarget.js'

const invalidation=/(?:不要|去掉|移除|不用|避免|无|取消|不想用|不想要|不加|别加|不需要|不带|不装)(?:再|任何|一层|金属|铁制|钢制|重|厚|的)*(?:钢铁|钢甲|铁甲|装甲(?!板)|铜皮|包铜|护甲|重甲|金属)/
const materialLock=/(?:材质|材料|船壳|外壳)(?:都|保持|照旧|原样)*(?:不动|不改|不变|别动|别改|别碰|沿用|维持)|(?:保留|保持|别改|别动|不要改)(?:原先|原来|原有|原本|的|原)*(?:船壳|材质|材料|外壳)/
const styleLock=/(?:风格|气质)(?:保持)?(?:不动|不改|不变|维持|照旧)|(?:保留|保持|别改|别动|不要改)[^,。]{0,8}风格/
const plainWood=/(?:纯木|全木|原木船|木质船|木质外壳|木制船|木头做|木壳船|木船|只用木)/

// Neural estimates are art-direction suggestions. Explicit quantities,
// negations and part locks still take priority during assembly.
export function finishPlan(p,s,art,metal,force,f,e){
  const {paint:a,deck:d}=p
  const finish=p.finish={...defaultFinish}
  p.materialVersion=2
  const style=styleLock.test(s)||force===null?undefined:art.style
  let surface=art.surface
  if(metal)surface=/铁|iron/i.test(metal)&&!metal.includes('钢')?'iron':'steel'
  else if(metal===null||invalidation.test(s)||plainWood.test(s))surface=surface==='dark'?'dark':'wood'
  // A style suggestion such as “mighty” must not exchange an inherited
  // iron belt for steel. A named material or removal still takes priority.
  if(p.armor&&surface==='steel'&&!metal&&!/钢|steel/i.test(s))surface=p.armor
  if(materialLock.test(s)&&!metal)surface=undefined
  if(surface==='wood'||surface==='dark')delete p.armor
  if(['steel','iron','copper'].includes(surface)){
    p.armor=surface
    const copper=surface==='copper'
    const coverage=art.coverage??(copper?64:84)
    const thickness=art.thickness??(copper?18:64)
    // Keep a thin copper skin distinct from structural armour, including
    // when a second clause also suggests heavy armour.
    finish.coverage=copper?Math.min(84,coverage):Math.max(metal&&art.grade!=='light'?75:15,coverage)
    finish.thickness=copper?Math.min(32,thickness):Math.max(10,thickness)
    if(!copper){
      const iron=surface==='iron'
      if(!e.trim&&!e.wood)a.trim=iron?'#343745':'#152c47'
      if(finish.coverage>=75)a.wood=iron?'#626466':'#526983'
    }
  }else if(surface==='dark'){
    // In “黑檀木船身”, the literal colour parser only sees “木”.
    // Discard its generic oak fallback, but retain any actual paint order.
    if(e.woodName==='木'){
      if(e.trim===e.wood)delete e.trim
      delete e.wood
    }
    a.wood='#35262b'
    if(!e.trim)a.trim='#191e29'
  }else if(surface==='wood'&&!invalidation.test(s)&&metal!==null)a.wood='#a96937'
  if(art.age){
    finish.age=art.wear
    finish.care=art.age==='old'?15:89
  }
  if(art.gloss)finish.gloss=art.shine
  else if(p.armor&&Number.isFinite(art.metalShine))finish.gloss=art.metalShine
  if(art.tatter)finish.tatter=art.tatter
  if(art.ghostlight)finish.ghostlight=art.ghostlight
  if(art.trim&&!/(?:装饰|饰件|雕花)(?:保持不变|不变|沿用|照旧)|(?:不要|取消|去掉|无)(?:[金银铜木]色?)?(?:雕刻|饰品|装饰|花边|饰)/.test(s)){
    finish.trimMaterial=art.trim
    if(!f.detail)d.decor=Math.max(1,d.decor)
  }
  return style
}

// The learned profile is a suggestion for open designs only. Preserve a
// named vessel's propulsion and sail plan. Measurements and explicit rig
// instructions are applied afterwards by the ordinary design constraints.
export function weatherProfile(p,text,art,inherited,f,e){
  const {paint:a,rig:r,hull:h,deck:d,finish}=p
  const badge=inherited&&art.device&&!styleLock.test(text)
  if(badge){
    if(!f.symbol)a.emblem=art.device==='court'?8:art.device==='house'?inherited.paint.emblem:0
    if(!f.edge)a.border=art.device==='plain'?0:inherited.paint.border
  }
  if(art.patina==='ashen'&&!styleLock.test(text)){
    if(!art.age){finish.age=92;finish.care=12}
    finish.gloss??=14
    if(!p.armor&&!e.wood&&!materialLock.test(text)&&(!art.surface||art.surface==='dark'))a.wood='#242528'
    if(!f.cloth&&!e.stripe&&!/(?:配色|帆色|颜色)(?:保持)?不变|保留(?:原有|原)?配色/.test(text)){
      a.sail=badge?'#12232c':'#20242e'
      if(!e.trim)a.trim='#182028'
      if(!art.trim)a.gilt=badge?'#d5b770':'#8d9481'
      if(!f.symbol&&!badge)a.emblem=0
      if(!f.edge&&!badge)a.border=0
      if(badge&&finish.ghostlight)a.ink='#17665a'
    }
  }
  if(art.profile!=='tall'||inherited||/(?:保留|保持|别改|不要改).{0,5}(?:船型|船体|帆装)|(?:船型|船体|帆装)(?:保持)?不变/.test(text))return
  const rise=Math.min(45,Math.max(22,art.rise))
  if(!f.beam&&!e.beam)p.beam=Math.max(p.beam,p.length/(4.8-rise*.031))
  if(!f.free)h.mid=Math.max(h.mid,rise*1.25)
  if(!f.stern)d.raised=Math.max(d.raised,rise)
  d.aft=Math.max(d.aft,22)
  d.forward=Math.max(d.forward,Math.round(.32*rise))
  h.tail=Math.max(h.tail,rise*1.4)
  if(!f.lights)d.gallery=Math.max(d.gallery,1)
  if(!f.oars)setOars(p,0)
  if(!f.spur)delete d.ram
  if(!f.shields)d.shields=0
  if(!r.masts.length)setCount(p,2)
  const levels=Math.max(2,Math.min(4,art.tiers))
  setSail(p,'square'+levels)
  const top=Math.max(...r.masts.map(m=>m.h))
  for(const m of r.masts){
    if(m.h<.85*top&&levels>2)m.sail='square'+(levels-1)
    m.h=Math.max(m.h,55+levels*7)
    m.x=Math.max(14,Math.min(84,m.x))
    m.w=Math.min(m.w,128/r.masts.length)
  }
  r.puff=Math.min(83,r.puff)
  r.jib=Math.min(1,r.jib)
  r.flags=0
}

export function expressStyle(p,style,strength,f,e,keepShape,keepColour){
  const {hull:h,rig:r,deck:d,paint:a}=p
  const k=strength
  if(style==='regal'){
    if(!f.detail){d.decor=2;d.relief=94}
    if(!keepShape&&!f.stern&&d.raised)d.raised+=Math.max(0,40-d.raised)*k
    if(!f.symbol)a.emblem=8
    if(!f.edge)a.border=2
    if(r.flags)r.standard=Math.round(100+61*k)
    if(!keepColour){
      a.sail='#243b78';a.ink='#a82c32';a.gilt='#ffde88'
      if(!e.trim)a.trim='#142449'
    }
  }else if(style==='grim'){
    if(!keepColour){
      a.sail='#29283e';a.ink='#632231';a.gilt='#b4c7d9'
      if(!e.trim)a.trim='#12182a'
    }
    if(!f.edge&&a.emblem)a.border=1
    if(r.flags)r.standard=Math.round(100+48*k)
    if(!keepShape&&!f.stem)h.bow+=Math.max(0,54-h.bow)*k
  }else if(style==='light'){
    if(!keepShape){
      if(!f.beam&&!e.beam)p.beam*=1-.105*k
      if(!f.stem)h.entry-=Math.max(0,h.entry+63)*k
      if(!f.free)h.mid-=Math.max(0,h.mid+29)*k
      if(!f.stern&&d.raised)d.raised*=1-.19*k
    }
    if(!f.tilt)for(const m of r.masts)m.rake-=3*k
    if(!keepColour){a.sail='#f3e7cd';a.ink='#1a636b'}
  }
}
