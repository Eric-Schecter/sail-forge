import {paints} from '../paint.js'
export const clip=(value,a,b)=>Math.max(a,Math.min(b,value))
export const round=(value,precision=1)=>+value.toFixed(precision)
export const forms={lateen:'三角帆',gaff:'斜桁纵帆',lug:'硬帆',square1:'单层横帆',square2:'双层横帆',square3:'三层横帆',square4:'四层横帆',bare:'裸桅'}
export const names={caravel:'卡拉维尔',galleon:'盖伦',fluyt:'荷兰商船'}
export const axes={
  hull:{peak:[29,65],stern:[-100,100],entry:[-100,100],waist:[-100,100],mid:[-100,100],bow:[-100,100],tail:[-100,100],draft:[-100,100],round:[-100,100],tuck:[-100,100],rake:[-100,100],rocker:[-100,100]},
  deck:{aft:[9,37],raised:[0,45],fore:[8,28],forward:[0,24],sprit:[3,31],guns:[0,2],ports:[3,14],gallery:[0,2],cargo:[0,5],decor:[0,2],beak:[0,3],cabin:[0,3],oars:[0,16],shields:[0,1]},
  rig:{puff:[20,160],yaw:[-40,40],jib:[0,2],sprit:[0,1],flags:[0,2]},
  mast:{x:[9,90],h:[31,121],w:[12,64],rake:[-7,11]}
}
export function colors(i=2){
  const [,trim,ink,wood,sail]=paints[i]
  return {index:i,trim,ink,wood,sail,gilt:'#ffd478',emblem:1}
}
export const makeMast=(x,h,sail,w=36,rake=2)=>({x,h,sail,w,rake})
export function plain(){
  return {v:2,type:'galleon',seed:2026,length:42,beam:11.5,
    hull:{peak:45,stern:0,entry:0,waist:0,mid:0,bow:0,tail:0,draft:0,round:0,tuck:0,rake:0,rocker:0},
    deck:{aft:23,raised:28,fore:20,forward:9,sprit:22,guns:2,ports:10,gallery:2,cargo:2,decor:2,beak:1,cabin:0,oars:0,shields:0},
    rig:{puff:100,yaw:20,jib:0,sprit:0,flags:2,masts:[makeMast(13,64,'lateen',29),makeMast(43,96,'square2',38),makeMast(76,78,'square2',32)]},
    paint:colors()}
}
// Read only whitelisted fields. Imported .glb files are recipes, never executable assets.
export function normalize(raw) {
  const obj=plain()
  // JSON and GLB extras only represent one zero. Keep a round trip stable.
  const number=(v,def,lo,hi,d=0)=>Number.isFinite(v)?(round(clip(v,lo,hi),d)||0):def
  obj.type=Object.hasOwn(names,raw.type)?raw.type:obj.type
  obj.seed=number(raw.seed,2026,0,4294967295)
  obj.length=number(raw.length,42,12,68,1)
  obj.beam=number(raw.beam,round(obj.length/3.65,1),Math.ceil(obj.length/6.6*10)/10,Math.floor(obj.length/2.42*10)/10,1)
  for(const group of ['hull','deck','rig']){
    for(const [k,[a,b]] of Object.entries(axes[group]))obj[group][k]=number(raw[group]?.[k],obj[group][k],a,b)
  }
  const src=raw.rig?.masts
  if(Array.isArray(src)&&src.length<=5)obj.rig.masts=src.map(m=>{
    const mast=makeMast(50,76,Object.hasOwn(forms,m?.sail)?m.sail:'lateen')
    for(const [k,[a,b]] of Object.entries(axes.mast))mast[k]=number(m?.[k],mast[k],a,b)
    if(mast.sail==='bare'&&m.stump===true&&Number.isFinite(m.h)&&m.h<31){
      mast.h=number(m.h,16,7,30)
      mast.stump=true
    }else if(mast.sail==='bare'&&Number.isFinite(m.yard?.level)&&Number.isFinite(m.yard?.tilt)){
      mast.yard={level:number(m.yard.level,55,36,86),tilt:number(m.yard.tilt,0,-36,36)}
      if(m.yard.rolled===true){
        mast.yard.tilt=number(m.yard.tilt,0,-62,62)
        mast.yard.rolled=true
      }
      if(Array.isArray(m.yard.others)){
        const picked=[]
        for(const v of m.yard.others.slice(0,8)){
          if(!Number.isFinite(v?.level)||!Number.isFinite(v.tilt)||!Number.isFinite(v.percent))continue
          const level=number(v.level,55,22,92)
          if([mast.yard,...picked].some(o=>Math.abs(o.level-level)<7))continue
          picked.push({level,tilt:number(v.tilt,0,-36,36),percent:number(v.percent,100,52,190)})
          if(picked.length>=3)break
        }
        if(picked.length)mast.yard.others=picked
      }
    }
    // Distances from deck as percentages, foot first then each yard.
    // A change in sail type or tier count invalidates the old observations.
    if(mast.sail.startsWith('square')&&Array.isArray(m.hoist)&&m.hoist.length===1+Number(mast.sail.at(-1))){
      const levels=m.hoist.map(v=>Number.isFinite(v)?Math.round(v):NaN)
      if(levels.every((v,i)=>v>=8&&v<=96&&(!i||v-levels[i-1]>=9)))mast.hoist=levels
      if(mast.hoist&&Number.isInteger(m.bundle)&&m.bundle>=levels.at(-1)+10&&m.bundle<=91)mast.bundle=m.bundle
    }
    return mast
  }).sort((a,b)=>a.x-b.x)
  const list=obj.rig.masts
  for(let i=0;i<list.length;i++){
    list[i].x=clip(list[i].x,i?list[i-1].x+14:9,90-(list.length-1-i)*14)
  }
  if(!list.length)obj.rig.jib=0
  obj.paint=colors(number(raw.paint?.index,2,0,4))
  for(const k of ['trim','ink','wood','sail','gilt']){
    const c=raw.paint?.[k]
    if(typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c))obj.paint[k]=c.toLowerCase()
  }
  obj.paint.emblem=number(raw.paint?.emblem,1,0,2)
  return obj
}
export function brief(plan){
  const {deck,rig}=plan
  const m=rig.masts.length
  const s=rig.masts.reduce((n,m)=>n+(m.sail==='bare'?0:+m.sail.at(-1)||1),0)+rig.jib+rig.sprit
  return [plan.length+' × '+plan.beam+' m',m+' 桅 '+s+' 帆',deck.guns?deck.guns+' 层炮列':'无炮']
}
export function digest(text){
  let hash=0x811c9dc5
  for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),0x01000193)
  return hash>>>0
}
