// The drawing panel and the in-scene popover edit the same recipe fields.
import {rowingRange,axes,spurLimits} from './schema.js'
import {sign} from './part-drawings.js'

const percent=(v,min,max)=>Math.min(100,Math.max(0,100*(v-min)/(max-min||1)))
export function tintSlider(input){
  if(input.type==='range')input.style.setProperty('--progress',percent(+input.value,+input.min,+input.max)+'%')
}
export function slide(path,label,value,[lo,hi],suffix='',step=1,graphic='',full=label){
  const content=graphic?sign(graphic):''
  return '<label class="fineSlide" title="'+full+'"><span>'+content+label+'</span><input type="range" aria-label="'+full+
    '" data-field="'+path+'" min="'+lo+'" max="'+hi+'" step="'+step+'" value="'+value+'" style="--progress:'+
    percent(value,lo,hi)+'%" '+(lo===hi?'disabled':'')+'><output data-unit="'+suffix+'">'+value+suffix+'</output></label>'
}

export const beamLimits=length=>[Math.ceil(length/6.6*10)/10,Math.floor(length/2.42*10)/10]
export function hullMeasures(p){
  return slide('length','船长',p.length,[12,68],' m',.1,'length','船身长度')+
    slide('beam','船宽',p.beam,beamLimits(p.length),' m',.1,'beam','最大船宽')+
    (p.hullMix?slide('hull.peak','最宽处',p.hull.peak,axes.hull.peak,'%',1,'beam','最宽处 · 从船尾量'):'')+
    slide('hull.draft','吃水',p.hull.draft,axes.hull.draft,'',1,'draft','吃水深度')+
    slide('hull.mid','干舷',p.hull.mid,axes.hull.mid,'',1,'mid','干舷高度')
}
export function mastMeasures(masts,i){
  const prefix='rig.masts.'+i+'.',m=masts[i]
  const limits=[i?masts[i-1].x+14:9,i+1<masts.length?masts[i+1].x-14:90]
  return slide(prefix+'x','桅位',m.x,limits,'%',1,'x','桅位 · 从船尾量')+
    slide(prefix+'h','桅高',m.h,m.stump?[7,121]:axes.mast.h,'%',1,'h')+
    (m.sail==='bare'&&!m.yard?'':slide(prefix+'w',m.yard?'桁宽':'帆宽',m.w,axes.mast.w,'%',1,'w'))
}
export const rakeMeasure=(m,i,compact=false)=>slide('rig.masts.'+i+'.rake',compact?'后倾':'后倾角',m.rake,axes.mast.rake,'°',1,compact?'rake':'','后倾角')

export function gearMeasures(d){
  if(d.outfit==='war'&&d.guns)return slide('deck.battery','甲板炮上限',d.battery,[0,4])
  if(d.outfit==='trade')return slide('deck.stacks','货箱堆叠',d.stacks,[1,3],' 层')
  if(d.outfit==='scout')return slide('deck.tender','勘探艇',d.tender,[75,112],'%')
  return ''
}
export function galleryMeasures(d){
  if(!d.gallery)return ''
  return slide('deck.walk','外廊挑出',d.walk??0,[0,100],'%')+
    slide('deck.crest',d.bulwark?'顶栏高度':'尾冠高度',d.crest??48,[0,100],'%')+
    slide('deck.wings',d.bulwark?'挑台宽度':'两肩上翘',d.wings??0,[0,100],'%')+
    (d.bulwark?slide('deck.lanterns','艉灯',d.lanterns,[0,3],' 盏'):'')+
    (d.relief&&d.decor===2?slide('deck.relief','浮雕密度',d.relief,[1,100],'%'):'')
}
export const spurMeasure=d=>d.ram?slide('deck.ram','冲角长',d.ram,spurLimits,'%'):''
export const sweepMeasure=d=>d.bulwark?slide('deck.sweepSpan','桨伸长',d.sweepSpan,[19,d.carapace?21:36],'% 船长'):''
export const wallMeasure=d=>d.bulwark?slide('deck.bulwark','舷墙高度',d.bulwark,[1,100],'%'):''

// Expose only controls for the picked part. A flag or shield has no
// independent size in the ship model. Do not offer a cosmetic scale.
export function partMeasures(p,{field,mast}){
  const {deck,rig}=p
  const dim=(key,label,unit='%')=>slide('deck.'+key,label,deck[key],axes.deck[key],unit)
  switch(field){
    case 'hull.type':return hullMeasures(p)
    case 'rig.sail':return mastMeasures(rig.masts,mast)+rakeMeasure(rig.masts[mast],mast,true)
    case 'rig.jib':
    case 'rig.sprit':return spurMeasure(deck)||dim('sprit','斜桅长')
    case 'deck.beak':return deck.carapace?'':(spurMeasure(deck)||dim('sprit','斜桅长'))+dim('fore','艏楼长')+dim('forward','艏楼高')
    case 'deck.cabin':return dim('aft','尾楼长')+dim('raised','尾楼高')
    case 'deck.gallery':return galleryMeasures(deck)
    case 'deck.guns':return (deck.guns?dim('ports','每舷首排炮',''):'')+wallMeasure(deck)
    case 'deck.oars':return deck.bulwark?slide('deck.oars','桨对数',deck.oars,rowingRange(deck),' 对')+sweepMeasure(deck):''
    case 'deck.outfit':return gearMeasures(deck)+dim('cargo','货桶对数','')
    default:return ''
  }
}
