import {motif} from './sight-icon.js'

const $=id=>document.getElementById(id)
const draw=paths=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>'
const icon=d=>draw('<path d="'+d+'"/>')
const constellation=draw('<path d="M6 8 11 5 18 9 17 17 8 18 5 12M7 10 15 16M12 7 9 16M13 6 16 9"/>'+
  [[5,10],[12,5],[19,10],[8,18],[17,17]].map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="2"/>').join(''))
const pictures={
  design:icon('M4 21 6 15 17 4Q18 3 19 4L21 6Q22 7 21 8L10 19 4 21ZM15 6 19 10M6 15 10 19M14 20H21'),
  network:constellation,
  loft:icon('M3 5C4 14 6 19 12 21 18 19 20 14 21 5M6 5Q7 15 12 18Q17 15 18 5M9 5Q10 12 12 14Q14 12 15 5M12 3V21'),
  build:icon('M2 14 12 2 22 14 18 21H6ZM2 14H22M6 21 12 2 18 21 12 14Z'),
  ship:icon('M12 2V16M9 5 3 15H9ZM15 5 21 15H15ZM2 17Q10 19 22 17L18 21H6Z'),
  back:icon('M9 5 3 11 9 17M3 11H14Q21 11 21 19'),
  path:draw('<path d="M5 7 10 11M5 17 10 13M14 12H19"/><rect x="2" y="4" width="4" height="4" rx=".5"/><rect x="2" y="16" width="4" height="4" rx=".5"/><circle cx="12" cy="12" r="2.5"/><path d="M20 9 23 12 20 15 17 12Z"/>'),
  all:icon('M3 5H21M3 19H21M3 12H21M3 5 21 19M3 19 21 5M3 12 21 5M3 12 21 19M3 5 21 12 3 19')
}
export function sightPane({stage,focus,follow,back,illuminate}){
  const panel=$('studyPanel'),rows=$('studyRows'),seek=$('studySeek')
  function group(id){
    const g=document.createElement('div')
    g.id=id;panel.append(g);return g
  }
  function key(parent,id,label,graphic,fn){
    const b=document.createElement('button')
    b.type='button';b.id=id;b.setAttribute('aria-label',label);b.innerHTML=graphic
    b.onclick=fn;parent.append(b);return b
  }
  const nav=group('sightNav'),player=group('sightPlayer'),tools=group('sightTools')
  const tabs=['design','network','loft','build','ship'].map((k,i)=>{
    const b=key(nav,'sight-'+k,['设计','网络解码','船体剖面','网格','成品'][i],pictures[k],()=>stage(k))
    b.dataset.stage=k
    return b
  })
  const replay=$('studyReplay')
  const live=document.documentElement.hasAttribute('data-live')
  if(live){
    const yard=key(nav,'sight-yard','造船延时回看',
      icon('M3 16H21L18 20H6ZM5 13 12.5 5.5 15 8 10 13M11 4 13.5 1.5 21 9 18.5 11.5Z'),
      ()=>stage('yard'))
    yard.dataset.stage='yard'
    nav.insertBefore(yard,tabs.at(-1))
    tabs.push(yard)
  }
  replay.innerHTML=draw('<path fill="currentColor" d="M6.5 4 20 12 6.5 20Z"/>')+
    draw('<path stroke-width="4" stroke-linecap="butt" d="M8 4V20M16 4V20"/>')+'<span hidden></span>'
  player.append(replay,$('studyPrev'),seek,$('studyNext'))
  if(live)key(player,'briefFinish','查看成品',icon('M19 5v14M5 5l11 7-11 7Z'),()=>stage('ship'))
  const undo=key(tools,'sightBack','返回刚才的选择',pictures.back,back)
  const mode=key(tools,'sightMode','只看当前路径',pictures.path,focus)
  const density=key(tools,'sightDensity','显示全部连接',pictures.all,()=>$('studyEdges').click())
  const form=document.documentElement.hasAttribute('data-form')
  if(form){
    key(tools,'formShape','拖动船体和桅帆',draw('<path d="M4 17Q9 20 19 6M4 17 8 5 19 6"/><circle cx="4" cy="17" r="2"/><circle cx="8" cy="5" r="2"/><circle cx="19" cy="6" r="2"/>'))
    key(tools,'formNew','用新种子生成',icon('M3 6H6C12 6 12 18 18 18H21M18 15 21 18 18 21M3 18H6Q8 18 10 15M14 9Q16 6 18 6H21M18 3 21 6 18 9'))
    key(tools,'formExport','导出完整 GLB',icon('M12 3V16M6 10 12 16 18 10M3 16V20H21V16'),()=>$('export').click())
  }
  tools.append($('studyClose'))
  panel.prepend(rows)
  for(const button of [...player.children,$('studyClose')])button.removeAttribute('title')
  for(const b of document.querySelectorAll('[data-scene]'))b.setAttribute('aria-label',b.textContent.trim())
  const saved=new Map()
  function display(on){
    document.body.classList.toggle('sight',on)
    if(live)document.body.classList.toggle('compact',on)
    if(on){
      for(const element of document.querySelectorAll('#viewer[title],.rail button[title]')){
        saved.set(element,element.title);element.removeAttribute('title')
      }
    }else{
      for(const [element,text] of saved)element.title=text
      saved.clear()
    }
  }
  function paint(s,f,canReturn=false){
    for(const b of tabs){
      if(b.dataset.stage==='yard')b.hidden=!s.surface
      b.setAttribute('aria-pressed',String(b.dataset.stage===s.stage))
      b.disabled=!!s.live
    }
    panel.dataset.view=s.stage
    if(live){
      const compact=s.live||s.stage==='yard'||s.stage==='ship'&&!s.sculpt
      document.body.classList.toggle('compact',!!compact)
    }
    if(form){
      for(const id of ['formShape','formNew','formExport'])$(id).disabled=!!s.live
      $('formShape').setAttribute('aria-pressed',String(!!s.sculpt))
      const complete=s.stage==='ship'||s.stage==='build'&&s.n===s.surface?.last
      document.body.classList.toggle('assembling',!!s.live||!complete)
    }
    undo.hidden=!canReturn||s.live
    mode.hidden=!f?.terms||s.live
    mode.setAttribute('aria-pressed',String(!!f?.summary.path))
    mode.innerHTML=f?.summary.path?icon('M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15M8 12H16M12 8V16'):pictures.path
    mode.setAttribute('aria-label',f?.summary.path?'展开网络':'只看当前路径')
    density.hidden=!f?.summary.nonzero||!!f?.summary.path||!!s.live
    density.setAttribute('aria-pressed',String(!!f?.summary.all||f?.summary.track!=null))
    density.setAttribute('aria-label',f?.summary.track!=null?'结束跟踪':f?.summary.all?'主要连接':'全部连接')
    seek.style.setProperty('--position',(+seek.max>1?(+seek.value-1)/((+seek.max)-1):1)*100+'%')
    const b=rows.querySelector('button[aria-pressed=true]')
    if(b)rows.scrollLeft=Math.max(0,b.offsetLeft-rows.offsetLeft+b.offsetWidth*.5-rows.clientWidth*.5)
  }
  function illustrate(b,key,option){
    b.setAttribute('aria-label',option.label)
    b.innerHTML=motif(key,option.token)+'<i aria-hidden="true"></i>'
  }
  return {display,paint,illustrate,follow,illuminate}
}
