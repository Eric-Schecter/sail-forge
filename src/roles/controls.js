import {rowingRange,outfits,names,forms,axes,colors,makeMast,emblems,beaks,spurLimits} from './schema.js'
import {paints} from '../paint.js'
import {icon} from '../design/icons.js'
import {renderVisual,visualClick,chooseMast} from './visual-controls.js'
import {tintSlider,beamLimits} from './part-measures.js'
const o=(name,values)=>Object.entries(values).map(([k,v])=>'<option value="'+k+'"'+(String(name)===k?' selected':'')+'>'+v+'</option>').join('')
const labels={peak:'最宽位置',stern:'船尾宽窄',entry:'船首丰满度',waist:'后段丰满度',mid:'干舷高度',bow:'船首上翘',tail:'船尾上翘',draft:'吃水深度',round:'舭部圆度',tuck:'舷侧内倾',rake:'艏柱斜度',rocker:'龙骨纵向弧度',
  aft:'尾楼长度',raised:'尾楼高度',fore:'艏楼长度',forward:'艏楼高度',sprit:'艏斜桅长',ports:'单侧首排炮数',cargo:'货桶对数',oars:'桨对数',puff:'鼓帆程度',yaw:'横桁转角',
  x:'桅位 · 从船尾量',h:'桅高',w:'帆宽'}
const unit={peak:'%',aft:'%',raised:'%',fore:'%',forward:'%',sprit:'%',puff:'%',yaw:'°',x:'%',h:'%',w:'%'}
const block=(id,title,html,opened)=>'<details data-group="'+id+'"'+(opened.includes(id)?' open':'')+'><summary>'+title+'</summary><div class="group">'+html+'</div></details>'
function range(path,label,value,[a,b],suffix='',step=1){
  return '<label class="slider"><span>'+label+'<output data-unit="'+suffix+'">'+value+suffix+'</output></span><input type="range" data-field="'+path+'" min="'+a+'" max="'+b+'" step="'+step+'" value="'+value+'"></label>'
}
const select=(path,title,val,items)=>'<label class="select">'+title+'<select data-field="'+path+'">'+o(val,items)+'</select></label>'
const note=text=>'<p class="hint">'+text+'</p>'
export function display(host,p,open=['hull']){
  if(renderVisual(host,p,open[0]||'hull',labels,unit))return
  const {hull,deck,rig,paint}=p
  const controls=(id,keys)=>keys.split(' ').map(key=>range(id+'.'+key,labels[key],p[id][key],key==='oars'?rowingRange(p.deck):axes[id][key],unit[key])).join('')
  const hullBoard=(p.hullMix?'':select('type','船体型线',p.type,names))+
    range('length','船身长度',p.length,[12,68],' m',.1)+
    range('beam','最大船宽',p.beam,beamLimits(p.length),' m',.1)+
    (p.hullMix?'':note('切换型线时保留桅帆、甲板与涂装。'))+
    controls('hull','peak mid draft rocker stern bow tail entry waist round tuck rake')
  const deckBoard=select('deck.outfit','甲板装备',deck.outfit,outfits)+
    (deck.outfit==='war'?range('deck.battery','每舷甲板炮上限',deck.battery,[0,4])+
      note('甲板炮需启用炮列，实际数量受桅间空间限制。'):
      deck.outfit==='trade'?range('deck.stacks','货箱堆叠上限',deck.stacks,[1,3],' 层'):
      deck.outfit==='scout'?range('deck.tender','勘探艇大小',deck.tender,[75,112],'%'):'')+
    select('deck.guns','炮列',deck.guns,['无炮','单层炮','双层炮'])+
    (deck.guns?controls('deck','ports'):'')+
    select('deck.gallery','尾廊窗层数',deck.gallery,['无尾廊','单层','双层'])+
    (deck.gallery?range('deck.walk','外廊挑出',deck.walk??0,[0,100],'%')+
      range('deck.crest','尾冠高度',deck.crest??48,[0,100],'%')+
      range('deck.wings','两肩上翘',deck.wings??0,[0,100],'%'):'')+
    select('deck.decor','雕饰',deck.decor,['朴素','卷草','繁饰'])+
    select('deck.beak','船首',deck.beak,beaks)+
    select('deck.cabin','舱楼',deck.cabin,['露天甲板','拱顶舱','飞檐舱','遮阳篷'])+
    select('deck.shields','舷侧盾牌',deck.shields,['无','圆盾'])+
    (deck.ram?range('deck.ram','冲角长',deck.ram,spurLimits,'%')+controls('deck','aft raised fore forward oars cargo'):
      controls('deck','aft raised fore forward sprit oars cargo'))+
    note('楼长与斜桅长度按船长计算，楼高按船宽计算。尾楼过低时窗层会自动减少。')
  const rigBoard='<div class="row mastrow"><b>'+rig.masts.length+' 根桅杆</b><button class="text" data-action="add" '+(rig.masts.length>=5?'disabled':'')+'>'+icon('plus')+'增加桅杆</button></div>'+
    note('从船尾到船首排列。桅位、桅高、帆宽按船长计算，邻桅间会留出间距。')+
    rig.masts.map((m,i)=>{
      const path='rig.masts.'+i+'.'
      const limits=[i?rig.masts[i-1].x+14:9,i+1<rig.masts.length?rig.masts[i+1].x-14:90]
      return '<div class="mast"><div class="row"><b>第 '+(i+1)+' 桅</b><button class="text minor" data-remove="'+i+'">移除</button></div>'+
        select(path+'sail','帆形',m.sail,forms)+
        ['x','h',...(m.sail==='bare'?[]:['w']),'rake'].map(k=>range(path+k,k==='rake'?'后倾角':labels[k],m[k],k==='x'?limits:axes.mast[k],k==='rake'?'°':'%')).join('')+'</div>'
    }).join('')+
    select('rig.jib','三角艏帆',rig.jib,['无','单艏帆','双艏帆'])+
    select('rig.sprit','斜桅下帆',rig.sprit,['无','悬挂横帆'])+
    select('rig.flags','风向旗',rig.flags,['无','仅主桅','每根桅杆'])+
    controls('rig','puff yaw')
  const themes=paints.map(([name,trim,ink,wood,sail],i)=>'<button title="'+name+'" class="swatch '+(paint.index===i?'on':'')+'" style="background:linear-gradient(135deg,'+trim+' 0% 44%,'+sail+' 44% 54%,'+wood+' 54% 100%)" data-paint="'+i+'"></button>').join('')
  const paintBoard='<div class="swatches">'+themes+'</div>'+
    select('paint.emblem','主帆纹章',paint.emblem,emblems)+
    select('paint.border','横帆饰边',paint.border,['无饰边','船色双线','金线菱纹','竖条拼布'])+
    Object.entries({sail:'帆布',trim:'舷墙',wood:'船壳',gilt:'镶边',ink:'旗帜'}).map(([k,n])=>
      '<label class="row color">'+n+'<input type="color" data-field="paint.'+k+'" value="'+paint[k]+'"></label>').join('')
  host.innerHTML=block('hull','船体与尺寸',hullBoard,open)+block('rig','桅杆与船帆',rigBoard,open)+block('deck','甲板与装饰',deckBoard,open)+block('paint','配色与纹章',paintBoard,open)
}
export function bind(host,get,update){
  let before
  const start=()=>{before??=structuredClone(get())}
  const apply=(p,rebuild=true,key='')=>{
    const open=Array.from(host.querySelectorAll('details[open]'),d=>d.dataset.group)
    update(p,before,key)
    if(rebuild){
      before=null
      display(host,get(),open)
    }
  }
  host.addEventListener('click',ev=>{
    const b=ev.target.closest('button')
    if(!b)return
    if(visualClick(host,b,()=>display(host,get(),['rig'])))return
    const p=structuredClone(get())
    const list=p.rig.masts
    if(b.dataset.action==='add'){
      if(list.length>=5)return
      const start=[-5,...list.map(m=>m.x),104]
      const gaps=start.slice(1).map((v,i)=>v-start[i])
      const i=gaps.indexOf(Math.max(...gaps))
      list.splice(i,0,makeMast((start[i]+start[i+1])*.5,67,'lateen',32))
      chooseMast(host,i)
    }else if('remove' in b.dataset){
      list.splice(+b.dataset.remove,1)
      chooseMast(host,Math.max(0,Math.min(+b.dataset.remove,list.length-1)))
    }
    else if('paint' in b.dataset)p.paint={...colors(+b.dataset.paint),border:p.paint.border,emblem:p.paint.emblem}
    else return
    apply(p)
  })
  const change=(ev,done)=>{
    const el=ev.target
    if(!el.dataset.field)return
    start()
    const p=structuredClone(get())
    const path=el.dataset.field.split('.')
    const key=path.pop()
    const obj=path.reduce((d,k)=>d[k],p)
    obj[key]=el.type==='range'||typeof obj[key]==='number'?+el.value:el.value
    const output=el.parentNode.querySelector('output')
    if(output)output.textContent=el.value+output.dataset.unit
    if(el.closest('.fineSlide'))tintSlider(el)
    apply(p,done,el.dataset.field)
  }
  host.addEventListener('input',ev=>{if(ev.target.tagName==='INPUT'&&ev.target.type!=='radio')change(ev,false)})
  host.addEventListener('change',ev=>change(ev,true))
}
