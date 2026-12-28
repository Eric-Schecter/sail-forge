import atlas from './parts.webp?inline'
import {pictureSet} from './part-choices.js'
import {sign} from './part-drawings.js'
import {partMeasures,beamLimits,tintSlider} from './part-measures.js'

// Screen space stays fixed while the water moves. Orbiting, zooming or
// tapping elsewhere dismisses the row without rejecting any draft changes.
export function partStrip({get,select,commit,cancel,download}){
  const root=document.createElement('div')
  root.id='partStrip'
  root.hidden=true
  root.setAttribute('role','group')
  const pictures=document.createElement('div'),sizes=document.createElement('div')
  pictures.className='pieces'
  pictures.setAttribute('role','toolbar')
  pictures.setAttribute('aria-orientation','horizontal')
  sizes.className='partSizes'
  root.style.setProperty('--part-images','url("'+atlas+'")')
  document.body.append(root)
  const actions=document.createElement('div')
  actions.id='partActions'
  actions.hidden=true
  actions.setAttribute('role','group')
  actions.setAttribute('aria-label','保存或放弃调整')
  actions.innerHTML='<button type="button" id="partCancel" aria-label="取消调整" title="取消调整">'+sign('close')+'</button>'+
    '<button type="button" id="partExport" aria-label="导出 GLB" title="导出 GLB">'+sign('download')+'</button>'+
    '<button type="button" id="partSave" class="gold">保存副本</button>'
  const [discard,exportFile,save]=actions.children
  discard.onclick=cancel
  save.onclick=commit
  exportFile.onclick=download
  document.getElementById('dream').after(actions)
  const framing=document.getElementById('framing')
  let active
  function hide(){
    if(root.hidden)return
    root.hidden=true
    pictures.replaceChildren()
    sizes.replaceChildren()
    active=null
  }
  function place(){
    const {x,y,bounds,hit:{field}}=active,count=pictures.childElementCount
    // The ship frame excludes the histories, scenes and prompt, and moves
    // above the drawer on a phone. Keep all choices in a single visible row.
    const f=framing.getBoundingClientRect()
    const margin=f.width>580?6:0
    const left=Math.max(7,f.left+margin),right=Math.min(innerWidth-7,f.right-margin)
    const top=f.top<40?7:f.top,bottom=Math.min(innerHeight-7,f.bottom)
    const room=right-left,space=bottom-top
    const compact=room<800||space<460
    const padding=compact?5:7,gap=compact?3:5,offset=compact?13:15
    const trim=gap*(count-1)+padding*2+2
    const ideal=compact?56:count<5?74:62
    const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
    const area=bounds||{left:x,top:y,right:x,bottom:y}
    const end=field==='deck.beak'||field==='deck.gallery'
    const beside=end||!sizes.hidden||field==='rig.flags'
    const minTile=count>=7?(compact?25:34):43
    const minWidth=Math.max(sizes.hidden?0:compact?206:230,minTile*count+trim)
    let width=Math.min(room,Math.max(sizes.hidden?0:286,ideal*count+trim)),side,l,t,tip
    // Prefer a free flank so the selected sail and a new, taller figurehead
    // stay visible. At very close zoom keep the strip near the actual tap.
    const dirs=x>(left+right)/2?['right','left']:['left','right']
    // At the ends, the inward flank overlaps the hull and deck. On phones
    // keep these options above or below the wood instead.
    for(const dir of end?dirs.slice(0,1):dirs){
      const after=dir==='right'
      const edge=after?Math.max(x,area.right)+offset:Math.min(x,area.left)-offset
      const available=after?right-edge:edge-left
      const reach=field==='hull.type'?Math.min(440,room*.4):end?175:134
      if(!beside||Math.abs(x-edge)>reach||available<minWidth)continue
      side=dir
      width=Math.min(width,available)
      l=after?edge:edge-width
      break
    }
    const s=root.style
    s.width=width+'px'
    s.maxHeight=Math.max(0,space)+'px'
    s.setProperty('--padding',padding+'px')
    s.setProperty('--gap',gap+'px')
    const low=space<355&&width>=354&&sizes.childElementCount>=3
    s.setProperty('--tile-h',low?'31px':clamp((width-trim)/count,36,compact?52:68)+'px')
    s.setProperty('--cols',count)
    // Measure the actual rows after a change of rig, outfit or gun decks.
    // A short viewport has room for two compact columns below the pictures.
    root.classList.toggle('tight',(space<460||room<460)&&width>=250&&sizes.childElementCount>=3)
    root.classList.toggle('low',low)
    const height=Math.ceil(root.getBoundingClientRect().height)
    if(side){
      t=clamp(y-height/2,top,bottom-height)
      tip=clamp(y-t,16,height-16)
    }else{
      const reach=Math.min(field==='rig.sail'?175:112,(bottom-top)*.27)
      const over=Math.min(y,area.top)-height-offset
      const under=Math.max(y,area.bottom)+offset
      const preferBelow=field.startsWith('deck.')||field==='hull.type'
      const fitsOver=over>=top,fitsUnder=under+height<=bottom
      // Keep the hull and bow accessible after selecting a sail. On a
      // phone the upper rows of canvas may extend all the way to the rail.
      const above=field==='rig.sail'&&y-top>=height+(low?0:offset)||
        (fitsOver&&fitsUnder?!preferBelow:fitsOver||!fitsUnder&&y-top>bottom-y)
      side=above?'above':'below'
      l=clamp(x-width/2,left,right-width)
      const anchor=above?Math.max(over,y-height-offset-reach):Math.min(under,y+offset+reach)
      t=clamp(anchor,top,bottom-height)
      tip=clamp(x-l,20,width-20)
    }
    root.dataset.side=side
    s.left=Math.round(l)+'px';s.top=Math.round(t)+'px'
    s.setProperty('--tip',Math.round(tip)+'px')
  }
  function syncChoice(value){
    let found=false
    for(const b of pictures.children){
      const on=b.dataset.choice===String(value)
      b.setAttribute('aria-pressed',String(on))
      b.tabIndex=on?0:-1
      found||=on
    }
    if(!found&&pictures.firstElementChild)pictures.firstElementChild.tabIndex=0
  }
  function mark(value){
    syncChoice(value)
    sizes.innerHTML=partMeasures(get(),active.hit)
    sizes.hidden=!sizes.childElementCount
    place()
  }
  function open(hit,x,y,bounds){
    const spec=pictureSet(get(),hit.field,hit.mast)
    const items=Object.entries(spec.items)
    active={hit,key:spec.key,x,y,bounds}
    root.className=''
    root.dataset.target=hit.field
    root.dataset.key=spec.key
    root.setAttribute('aria-label',spec.name)
    pictures.setAttribute('aria-label',spec.name)
    const buttons=items.map(([value,label],i)=>{
      const b=document.createElement('button')
      b.type='button'
      b.className='picture'
      b.dataset.choice=value
      b.title=spec.name+' · '+label
      b.setAttribute('aria-label',label)
      b.innerHTML=spec.art(i,value,label)
      return b
    })
    pictures.replaceChildren(...buttons)
    root.replaceChildren(pictures,sizes)
    root.hidden=false
    mark(spec.selected)
    pictures.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true})
  }
  function change(key,raw){
    const plan=structuredClone(get())
    const path=key.split('.'),name=path.pop()
    const parent=path.reduce((o,k)=>o[k],plan)
    parent[name]=typeof parent[name]==='number'?Number(raw):raw
    if(key==='length'&&active.beam!=null)plan.beam=active.beam
    select(plan,active.hit,key!==active.key)
  }
  pictures.onclick=ev=>{
    const button=ev.target.closest('[data-choice]')
    if(!active||!button||button.getAttribute('aria-pressed')==='true')return
    const {hit,key}=active
    change(key,button.dataset.choice)
    if(active)mark(pictureSet(get(),hit.field,hit.mast).selected)
  }
  function reflect(input,value){
    if(+input.value!==value)input.value=value
    tintSlider(input)
    const out=input.parentNode.querySelector('output')
    out.value=input.value+out.dataset.unit
  }
  // Preserve the desired beam through a temporary length constraint in
  // one drag. Keep the native range alive so pointer capture isn't lost.
  sizes.onpointerdown=ev=>{
    if(active&&ev.target.dataset.field==='length')active.beam=get().beam
  }
  sizes.onchange=sizes.onpointerup=sizes.onpointercancel=()=>{if(active)delete active.beam}
  sizes.oninput=ev=>{
    const input=ev.target,key=input.dataset.field
    if(!active||!key)return
    change(key,+input.value)
    const p=get()
    reflect(input,key.split('.').reduce((o,k)=>o[k],p))
    if(key===active.key)syncChoice(+input.value)
    if(key==='deck.lanterns'){
      const {art}=pictureSet(p,active.hit.field)
      for(const b of pictures.children)b.innerHTML=art(+b.dataset.choice)
    }
    if(key==='length'){
      const beam=sizes.querySelector('[data-field="beam"]')
      const [min,max]=beamLimits(p.length)
      beam.min=min;beam.max=max
      reflect(beam,p.beam)
    }
  }
  pictures.onkeydown=ev=>{
    const dirs={ArrowLeft:-1,ArrowRight:1,Home:0,End:0}
    if(!Object.hasOwn(dirs,ev.key))return
    ev.preventDefault()
    root.classList.add('usingKeys')
    const n=pictures.children.length,i=[...pictures.children].indexOf(ev.target)
    const to=ev.key==='Home'?0:ev.key==='End'?n-1:(i+dirs[ev.key]+n)%n
    const b=pictures.children[to]
    b.focus({preventScroll:true});b.click()
  }
  const away=ev=>{if(!root.hidden&&!root.contains(ev.target))hide()}
  document.addEventListener('pointerdown',away,true)
  document.addEventListener('focusin',away)
  document.addEventListener('wheel',ev=>{
    if(!sizes.contains(ev.target)||sizes.scrollHeight<=sizes.clientHeight)hide()
  },{passive:true})
  window.addEventListener('resize',hide)
  window.addEventListener('blur',hide)
  function sync(inline,dirty,blocked,failed){
    actions.hidden=!inline
    document.body.classList.toggle('partDraft',inline)
    if(inline){
      discard.disabled=blocked
      save.disabled=exportFile.disabled=blocked||failed
      save.textContent=dirty?'保存副本':'完成'
    }
  }
  return {open,hide,sync,get visible(){return !root.hidden}}
}
