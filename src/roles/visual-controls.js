import atlas from './parts.webp?inline'
import {mark} from './cloth.js'
import {paints} from '../paint.js'
import {rowingRange,forms,axes,colors,emblems} from './schema.js'
import {pictureSet,tile} from './part-choices.js'
import {slide,hullMeasures,mastMeasures,rakeMeasure,gearMeasures,galleryMeasures,spurMeasure,sweepMeasure,wallMeasure} from './part-measures.js'
import {linesPlan,mastPlan,sign,symbol} from './part-drawings.js'

const views=new WeakMap()
const titles={hull:'船体',rig:'桅帆',deck:'甲板',paint:'配色'}
const heading=(name,selection='')=>'<div class="pieceHeading"><b>'+name+'</b><span>'+selection+'</span></div>'
const row=(kind,n,content)=>'<div class="pieces '+kind+'" style="--cols:'+n+'">'+content+'</div>'
function options(key,name,selected,items,art,columns=Object.keys(items).length,kind=''){
  const radios=Object.entries(items).map(([v,label],i)=>{
    const title=name+' · '+label
    return '<label class="picture" title="'+title+'"><input type="radio" name="pic-'+key+'" data-field="'+key+
      '" value="'+v+'" aria-label="'+label+'"'+(v===String(selected)?' checked':'')+'>'+art(i,v,label)+'</label>'
  }).join('')
  const label=kind==='hulls'||kind==='sailPieces'?'':heading(name,items[selected])
  return '<div class="choiceStrip" role="group" aria-label="'+name+'">'+label+row(kind,columns,radios)+'</div>'
}

function extra(v,body){
  const open=!!v.more[v.part]
  return '<button type="button" class="expandParts" data-fold aria-expanded="'+open+'" aria-controls="extraParts">'+
    sign('settings')+'更多细节'+sign('chevron')+'</button><div id="extraParts"'+(open?'':' hidden')+'>'+body+'</div>'
}
function partRow(p,field,mast){
  const {key,name,selected,items,art,kind}=pictureSet(p,field,mast)
  const image=field==='hull.type'?(i,k,label)=>art(i,k,label)+'<span>'+label+'</span>':art
  return options(key,name,selected,items,image,field==='rig.sail'?4:undefined,kind)
}
function hullBoard(p,v,axesFor){
  return partRow(p,'hull.type')+
    '<div class="linesPlan diagram" role="img" aria-label="船体俯视与侧视图">'+linesPlan(p,v.sections)+'</div>'+
    hullMeasures(p)+
    extra(v,axesFor('hull',(p.hullMix?'':'peak ')+'rocker stern bow tail entry waist round tuck rake'))
}
const signOptions=(family,key,name,value,items)=>options(family+'.'+key,name,value,items,i=>symbol(key,i),items.length,'linePieces')
function rigBoard(p,v,axesFor){
  const {masts}=p.rig
  if(v.target==='rig.jib'||v.target==='rig.sprit')v.index=masts.length-1
  v.index=Math.max(0,Math.min(masts.length-1,v.index))
  const i=v.index,m=masts[i],count=masts.length
  const remove=count?'移除第 '+(i+1)+' 桅':'没有桅杆'
  const caption=m?'第 '+(i+1)+' 桅 <span>'+forms[m.sail]+'</span>':'桅杆'
  let body='<div class="mastToolbar"><b>'+caption+'</b><div class="mastCount" role="group" aria-label="桅杆数量"><button type="button" data-remove="'+i+'" title="'+remove+
    '" aria-label="'+remove+'" '+(!count?'disabled':'')+'>'+sign('subtract')+'</button><b>'+count+'</b>'+
    '<button type="button" data-action="add" title="增加桅杆" aria-label="增加桅杆" '+(count>=5?'disabled':'')+'>'+sign('add')+'</button></div></div>'
  if(count)body+=mastPlan(p,v.sections,i)+partRow(p,'rig.sail',i)+mastMeasures(masts,i)
  const secondary=(m?rakeMeasure(m,i)+
    partRow(p,'rig.jib')+partRow(p,'rig.flags'):'')+
    partRow(p,'rig.sprit')+axesFor('rig','puff yaw')
  return body+(count?extra(v,secondary):secondary)
}
function deckBoard(p,v,axesFor){
  const d=p.deck
  return partRow(p,'deck.outfit')+partRow(p,'deck.beak')+partRow(p,'deck.cabin')+
    partRow(p,'deck.guns')+partRow(p,'deck.gallery')+
    extra(v,gearMeasures(d)+(d.guns?axesFor('deck','ports'):'')+
      signOptions('deck','decor','雕饰',d.decor,['朴素','卷草','繁饰'])+
      partRow(p,'deck.shields')+galleryMeasures(d)+sweepMeasure(d)+wallMeasure(d)+
      (d.ram?spurMeasure(d)+axesFor('deck','aft raised fore forward oars cargo'):
        axesFor('deck','aft raised fore forward sprit oars cargo')))
}
function paintBoard(p){
  const paint=p.paint
  const theme=colors(paint.index)
  const custom=['sail','trim','wood','gilt','ink'].some(k=>theme[k]!==paint[k])
  const themes=paints.map(([name,trim,ink,wood,sail],i)=>
    '<button type="button" aria-label="'+name+'" title="'+name+'" aria-pressed="'+(!custom&&paint.index===i)+'" class="picture" data-paint="'+i+'">'+tile(24+i)+
    '<span class="paintStripe" style="background:linear-gradient(90deg,'+trim+' 49%,'+ink+' 49% 64%,'+wood+' 64% 84%,'+sail+' 84%)"></span></button>').join('')
  const dyes=Object.entries({sail:'帆布',trim:'舷墙',wood:'船壳',gilt:'镶边',ink:'旗帜'}).map(([k,name])=>
    '<label class="dye" title="'+name+'"><input aria-label="'+name+'" type="color" data-field="paint.'+k+'" value="'+paint[k]+'"><span>'+name+'</span></label>').join('')
  return heading('配色',custom?'自定义':paints[paint.index][0])+row('themes',5,themes)+row('dyes',5,dyes)+
    options('paint.emblem','主帆纹章',paint.emblem,emblems,
      i=>i?'<canvas width="160" height="160" data-emblem="'+i+'" aria-hidden="true"></canvas>':sign('off'),5,'emblems')+
    options('paint.border','横帆饰边',paint.border,['无饰边','船色双线','金线菱纹','竖条拼布'],i=>i?'<i class="woven hem'+i+'"></i>':sign('off'),4,'borders')
}
function paintEmblems(host,p){
  // The miniature and the generated sails share the ship's insignia painter.
  for(const canvas of host.querySelectorAll('[data-emblem]')){
    const c=canvas.getContext('2d')
    c.setTransform(.293,0,0,.26,80-384*.293,80-363*.26)
    mark(c,{...p.paint,sail:'#fff6db',emblem:+canvas.dataset.emblem},'#ffdb9d','#fff5c4')
  }
}
export function enterVisual(host,sections){
  host.style.setProperty('--part-images','url("'+atlas+'")')
  views.set(host,{sections,index:0,part:'hull',more:{}})
}
export function exitVisual(host){
  views.delete(host)
  host.style.removeProperty('--part-images')
}
export function chooseMast(host,index){
  const v=views.get(host)
  if(v){
    v.index=index
    if(v.target?.startsWith('rig.'))v.target='rig.sail'
  }
}
export function aimVisual(host,hit){
  const v=views.get(host)
  if(!v)return
  v.target=hit?.field
  if(hit?.mast!=null)v.index=hit.mast
}
// Reuse the working controls and promote the picked component to the top.
// Leave the rest of the editor available, including the user's draft.
function presentTarget(host,v){
  const group=host.querySelector('.visualGroup')
  if(v.target==='rig.sail'){
    const sails=group.querySelector('.sailPieces')?.closest('.choiceStrip')
    if(!sails)return
    group.querySelector('.mastToolbar').after(sails)
    group.dataset.target=v.target
    return
  }
  const input=v.target==='hull.type'?group.querySelector('.hulls [data-field]'):group.querySelector('[data-field="'+v.target+'"]')
  if(!input)return
  const row=input.closest('.choiceStrip,.fineSlide,.dyes')
  if(!row)return
  group.dataset.target=v.target
  row.classList.add('pickedRow')
  group.prepend(row)
}
export function showDrawing(host,p,sections){
  const v=views.get(host)
  if(!v)return
  v.sections=sections
  const top=host.querySelector('.linesPlan')
  if(top)top.innerHTML=linesPlan(p,sections)
  const side=host.querySelector('.mastPlan')
  if(side&&p.rig.masts.length){
    const tmp=document.createElement('template')
    tmp.innerHTML=mastPlan(p,sections,v.index)
    side.replaceWith(tmp.content)
  }
}
export function visualClick(host,b,redraw){
  const v=views.get(host)
  if(!v)return false
  if('fold' in b.dataset){
    v.more[v.part]=!v.more[v.part]
    b.setAttribute('aria-expanded',String(v.more[v.part]))
    host.querySelector('#extraParts').hidden=!v.more[v.part]
    if(v.more[v.part]){
      const scroller=host.closest('#sidebar')
      scroller.scrollTop+=b.getBoundingClientRect().top-scroller.getBoundingClientRect().top-4
    }
    return true
  }
  if('mast' in b.dataset){
    chooseMast(host,+b.dataset.mast)
    redraw()
    host.querySelector('[data-mast="'+v.index+'"]')?.focus({preventScroll:true})
    return true
  }
  return false
}
export function renderVisual(host,p,part,labels,units){
  const v=views.get(host)
  if(!v)return false
  const focus=document.activeElement
  const oldField=host.contains(focus)?focus.dataset.field:null
  const switchPart=v.part!==part
  v.part=part
  const axesFor=(id,keys)=>keys.split(' ').map(k=>slide(id+'.'+k,labels[k],p[id][k],k==='oars'?rowingRange(p.deck):axes[id][k],units[k])).join('')
  const html=({hull:hullBoard,rig:rigBoard,paint:paintBoard,deck:deckBoard})[part](p,v,axesFor)
  host.innerHTML='<details data-group="'+part+'" open><summary>'+titles[part]+'</summary><div class="group visualGroup">'+html+'</div></details>'
  if(part==='paint')paintEmblems(host,p)
  if(v.target)presentTarget(host,v)
  if(oldField&&!switchPart){
    const active=host.querySelector('[data-field="'+oldField+'"]:checked,[data-field="'+oldField+'"]:not([type=radio])')
    if(active)active.focus({preventScroll:true})
  }
  return true
}
