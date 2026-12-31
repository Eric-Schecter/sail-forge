// The floating strip and the full editor use the same design fields,
// art atlas and ordering. A sail hit always addresses one specific mast.
import {names,forms,outfits,beaks,maxGunDecks} from './schema.js'
import {draftSections} from '../loft/index.js'
import {reshape} from '../design/shape.js'
import victory from './victory.webp?inline'
import {sign,symbol} from './part-drawings.js'

export const tile=index=>'<i class="pieceArt" aria-hidden="true" style="background-position:'+index%6*20+'% '+Math.floor(index/6)*25+'%"></i>'
const icons=(key,title,items)=>[title,items,i=>symbol(key,i),'linePieces']
const sets={
  'hull.type':['船体型线',names,i=>tile(i),'hulls'],
  'rig.sail':['帆型',forms,i=>tile(16+i),'sailPieces'],
  'rig.jib':icons('jib','艏帆',['无','单艏帆','双艏帆']),
  'rig.flags':icons('flags','风向旗',['无','仅主桅','每根桅杆']),
  'rig.sprit':icons('sprit','斜桅下帆',['无','悬挂横帆']),
  'deck.outfit':['装备',outfits,i=>tile([29,3,4,5][i])],
  'deck.beak':['船首',beaks.slice(0,4),i=>tile(12+i),'figurePieces'],
  'deck.cabin':['舱楼',['露天甲板','拱顶舱','飞檐舱','遮阳篷'],i=>i?tile(5+i):sign('off')],
  'deck.guns':icons('guns','炮列',['无炮','单层炮','双层炮','三层炮']),
  'deck.decor':icons('decor','舷饰',['朴素','卷草','繁饰']),
  'deck.gallery':['尾廊',['无尾廊','单层','双层'],i=>i?tile(8+i):sign('off'),'galleryPieces'],
  'deck.shields':['舷侧盾牌',['无','圆盾'],i=>i?tile(11):sign('off'),'shieldPieces']
}
function oars(current,deck){
  const options=deck.bulwark?[0,6,12,16,20,24,28,current]:[0,2,4,6,8,12,16,current]
  const items=Object.fromEntries(options.map(v=>[v,v?v+' 对桨':'无桨']))
  return ['划桨',items,(_,v)=>symbol('oars',Number(v))]
}
function ensign(ink){
  const items={'#a42b22':'深红','#e89c37':'琥珀','#f8e6b4':'亚麻白','#17685b':'松石绿','#305784':'海蓝','#292536':'墨黑'}
  if(/^#[0-9a-f]{6}$/i.test(ink)&&!items[ink])items[ink]='当前旗色'
  return ['艉旗',items,(_,color)=>'<svg viewBox="0 0 42 42" aria-hidden="true" class="ensign">'+
    '<path d="M6 38V4" stroke="#e5bf82" stroke-width="2.5" stroke-linecap="round"/>'+
    '<path d="M7 6Q15 1 23 7T37 7V27Q30 32 22 26T7 26Z" fill="'+color+'" stroke="#e5d3a1" stroke-width=".8"/></svg>']
}
// The gun galley's transom is a stepped screen with lanterns, not a
// row of tall glazed windows. Show the actual paint and lantern pattern.
function redoubtIcon(plan,level){
  if(!level)return sign('off')
  const high=level===2,y=high?16:23
  const {trim,gilt}=plan.paint
  const lamp=(x,h)=>'<path d="M'+x+' '+y+'v-'+h+'"/><path fill="#ffe2a3" d="M'+x+' '+(y-h-4)+'l2 2-.4 4h-3.2l-.4-4z"/>'
  const lamps=plan.deck.lanterns
  let decoration=lamps%2?lamp(30,9):''
  if(lamps>=2)decoration+=lamp(14,5)+lamp(46,5)
  return '<svg aria-hidden="true" viewBox="0 0 60 51" class="lineArt detailArt">'+
    '<g stroke="'+gilt+'" stroke-width="1.2" stroke-linejoin="round" fill="'+trim+'">'+
    decoration+'<path d="M10 '+y+'h40V43H10z"/><path d="M10 29h40M6 34h48v4H6zM9 44h42v3H9z"/>'+
    (high?'<path d="M17 26v-3a3 3 0 0 1 6 0v3zm20 0v-3a3 3 0 0 1 6 0v3z" fill="#071717"/>':'')+
    '<path d="M14 39v5m10-5v5m12-5v5m10-5v5" fill="none"/></g></svg>'
}
// A mixed hull has no categorical design to switch back to. Show actual
// waterline alternatives from this seed, changing just one station parameter.
function profileChoices(plan){
  const basis=draftSections(plan)
  const art=(_,value)=>{
    const peak=+value
    const sections=reshape(basis,{...plan,hull:{...plan.hull,peak}})
    const scale=Math.min(18,46*plan.beam/plan.length)
    const edge=sign=>sections.map((s,i)=>[(4+92*i/(sections.length-1)).toFixed(1),(24+sign*s.belly*scale).toFixed(1)])
    const curve=edge(-1).concat(edge(1).reverse()).join(' ')
    const x=4+.92*peak
    return '<svg class="waterline" aria-hidden="true" viewBox="0 0 100 48">'+
      '<polygon points="'+curve+'" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.7"/>'+
      '<path d="M2 24h96" stroke="currentColor" opacity=".6" stroke-dasharray="4 2"/>'+
      '<path d="M'+x+' 4v40" stroke="#ffcf81" stroke-width="2.5"/><circle cx="'+x+'" cy="24" r="3.6" fill="#ffcf81"/></svg>'
  }
  return {key:'hull.peak',name:'船身最宽处',selected:plan.hull.peak,items:{32:'偏船尾',47:'近船中',63:'偏船首'},art,kind:'hulls'}
}
export function pictureSet(plan,field,mast){
  if(field==='hull.type'&&plan.hullMix)return profileChoices(plan)
  let key=field
  if(field==='rig.sail')key='rig.masts.'+mast+'.sail'
  if(field==='hull.type')key='type'
  const selected=key.split('.').reduce((o,k)=>o[k],plan)
  if(field==='deck.guns'){
    const [name,items,art,kind]=sets[field]
    return {key,name,selected,items:items.slice(0,maxGunDecks(plan)+1),art,kind}
  }
  if(field==='deck.gallery'&&plan.deck.bulwark){
    return {key,name:'阶梯艉楼',selected,items:['无挑台','低顶栏','高顶栏'],art:i=>redoubtIcon(plan,i),kind:'linePieces'}
  }
  if(field==='deck.beak'&&(plan.deck.ram||selected===4)){
    const items=beaks.slice()
    if(plan.deck.ram){items[0]='素冲角';items[1]='卷首冲角'}
    const art=i=>i!==4?tile(12+i):'<i class="pieceArt" aria-hidden="true" style="background:center / contain no-repeat url('+victory+')"></i>'
    return {key,name:'船首',selected,items,art,kind:'figurePieces'}
  }
  const [label,items,art,kind='']=field==='deck.oars'?oars(selected,plan.deck):field==='paint.ink'?ensign(selected):sets[field]
  const name=field==='rig.sail'?'第 '+(mast+1)+' 桅':label
  return {key,name,selected,items,art,kind}
}
