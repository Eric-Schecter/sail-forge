import {fields,combineScores,weightsFor,scoreRecord} from './planning.js'
import {forms,brief,namesByRole,names} from './schema.js'

const titles={transom:'艉部形状',use:'甲板用途',oars:'长桨',shields:'舷盾',spur:'冲角',lamps:'艉灯',size:'船体规模',beam:'船宽',stem:'船首形状',free:'干舷',stern:'尾楼高度',aft:'尾楼长度',house:'舱楼',fore:'首楼',guns:'炮列',count:'桅杆数量',height:'桅高',span:'帆幅',jib:'艏帆',beak:'船首饰件',detail:'船体雕饰',cloth:'帆色',paint:'舷色',symbol:'主帆纹章',edge:'帆布饰边',lights:'尾窗层数',walk:'外廊',crest:'中央尾冠',wings:'尾冠两肩'}
const options={
  size:'小型 中型 大型 巨型',beam:'瘦窄 适中 宽阔',stem:'尖艏 直艏 圆艏 上翘',
  free:'低干舷 中干舷 高干舷',stern:'低矮 适中 高耸 峻高',aft:'短尾楼 中等 长尾楼',
  house:'露天 弧顶舱 飞檐舱 遮阳篷',fore:'齐平 中等 高起',guns:'无炮 单层炮 双层炮',
  count:'双桅 三桅 四桅 五桅',height:'低桅 中等 高桅',span:'窄帆 中等 阔帆',
  jib:'无艏帆 双艏帆 斜桅下帆 单艏帆',beak:'短艏 卷首 飞鸟 龙首',detail:'朴素 卷草 繁饰',
  cloth:'米色 白色 红色 灰色 蓝色 青色 金色 墨色 紫色 绿色',paint:'红色 蓝色 黑色 青色 绿色 紫色 木色',
  symbol:'素面 罗盘 日轮 锚印 双翼 星月 百合 盾徽',edge:'素边 线边 菱边 条纹',
  lights:'单层 双层',walk:'无外廊 窄挑廊 宽挑廊',crest:'低冠 中冠 高冠',wings:'平缓 上翘 高挑'
}
const sail={角:'三角帆',斜:'斜桁纵帆',硬:'硬帆',横:'横帆',裸:'裸桅',一:'单层横帆',二:'双层横帆',三:'三层横帆',四:'四层横帆'}
const lookup=new Map(fields.map(([key,,abc])=>[key,new Map(Array.from(abc,(v,i)=>[v,options[key]?.split(' ')[i]]))]))
export const describeKey=key=>/^s\d$/.test(key)?'尾起第 '+(+key[1]+1)+' 桅':titles[key]||key
export const describeValue=(key,v)=>/^s\d$/.test(key)?sail[v]||v:lookup.get(key)?.get(v)??(key==='count'?v+'桅':v)
export const numeric=n=>Math.round(n).toLocaleString('en-US')
export const duration=n=>!Number.isFinite(n)?'—':n>=1000?(n/1000).toFixed(2)+' 秒':n<.1?'< 0.1 ms':n.toFixed(1)+' ms'
export function planSteps(p){
  const [size,rig,guns]=brief(p)
  return [['船型',namesByRole[p.role]||names[p.type]],['尺寸',size],['帆装',rig],['武装',guns],
    ...p.rig.masts.map((m,i)=>['尾起第 '+(i+1)+' 桅',forms[m.sail]]),
    ['帆色',p.paint.sail],['舷色',p.paint.trim]].map(([key,value])=>({key,value}))
}
// For the nine pre-existing demonstration ships the original Qwen choices
// contain the two score arrays. Re-evaluate their sampling weights only.
// Never sample again or generate synthetic logits for missing decisions.
export function archivedEvents(readings,index,wide){
  const previous=readings.slice(0,index).map(r=>r.program)
  return readings[index].choices.map(({key,alphabet,scores,structural,value})=>{
    const candidates=/^s\d$/.test(key)&&alphabet.includes('横')
      ?previous.map(p=>({[key]:/[一二三四]/.test(p[key])?'横':p[key]})):previous
    const combined=combineScores(key,scores,structural)
    const temperature=wide?1.62:1.15
    const w=weightsFor(key,alphabet,combined,candidates,temperature)
    const sum=w.reduce((a,b)=>a+b,0)
    return {key,value,alphabet,weights:w.map(x=>x/sum),
      audit:scoreRecord(key,alphabet,combined,temperature,{scores,structural})}
  })
}
export function makeLog(mode,steps,reading,stats,{cached=false,reference,locked=false,fallback=false}={}){
  const signals=steps.some(e=>e.signal)?steps.map(e=>e.signal??null):undefined
  return {mode,signals,retrieval:reading?.retrieval,...(reading?.questions?{designer:{version:1,model:reading.model,questions:reading.questions,
    visual:reading.visual,recalled:reading.recalled,lexicon:reading.lexicon,catalog:reading.catalog,document:reading.document,style:reading.style,translation:reading.translation,mission:reading.mission,observations:reading.observations}}:{}),steps:steps.map(({key,value,alphabet,weights,audit})=>({
    key,value,alphabet,weights,audit
  })),cached,locked,fallback,reference:reference?.valid?reference.masts.length:undefined,
    read:reading?.ms,load:reading?.loadMs,build:stats.build,loft:stats.ms,backend:stats.backend}
}
