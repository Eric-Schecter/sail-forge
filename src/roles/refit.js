import {decodeRig,inferBrief,namedPaint} from '../design/brief.js'
import {rowingRange,clip,round,forms,normalize,emblems,spurLimits,maxGunDecks} from './schema.js'
import {indexFor,planRig} from './refit-rig.js'
import {decisions} from './refit-ai.js'
import {fittedPairs,oarRequest,oarSpelling} from '../design/rowing.js'

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const number=s=>s.replace(/两|双/g,'二').replace(/单/g,'一')
  .replace(/([一二三四五六七八九]?)十([一二三四五六七八九]?)/g,(_,a,b)=>String((a?'零一二三四五六七八九'.indexOf(a):1)*10+(b?'零一二三四五六七八九'.indexOf(b):0)))
  .replace(/[零一二三四五六七八九]/g,x=>'零一二三四五六七八九'.indexOf(x))
const locations=/第(\d+)(?:根|支|号)?桅|主桅|前桅|后桅|艏桅|尾桅|艉桅|新(?:增|加|装)(?:的)?桅/
function target(text){
  const m=text.match(locations)
  if(!m)return 'all'
  return m[1]?+m[1]-1:m[0]==='主桅'?'main':/前|艏/.test(m[0])?'fore':m[0][0]==='新'?'new':'aft'
}
const names={masts:'桅杆',rig:'帆装',sail:'帆色',trim:'船舷',wood:'船壳',ink:'旗帜',gilt:'镶边',
  emblem:'帆面纹章',ram:'冲角长度',relief:'浮雕密度',
  beam:'船宽',length:'船长',guns:'炮列',beak:'船首像',gallery:'尾廊',decor:'雕饰',raised:'尾楼',flags:'旗帜',height:'桅高',puff:'鼓帆程度'}
const palette=[['ink',/旗帜|旗子|旗面|船旗|旗|flag/],['trim',/船舷|舷墙|舷侧/],
  ['gilt',/镶边|金边|饰边|包边/],['wood',/船体|船壳|船身|木板|hull/],['sail',/帆布|风帆|船帆|帆色|帆面|帆|sail/]]
const clearError='请具体说明改哪里，例如「改成三桅」或「把帆改成深蓝色」。'
function reject(reason=clearError){throw Error(reason)}
function protectedParts(s){
  const groups=[]
  if(/桅|帆装/.test(s))groups.push('masts','height','rig')
  if(/颜色|配色|涂装/.test(s))groups.push('sail','trim','wood','ink','gilt')
  if(/船帆|帆布|帆色|帆面/.test(s))groups.push('sail','rig')
  if(/船体|船壳|船身|尺寸/.test(s))groups.push('length','beam','wood')
  if(/长(?!桨)/.test(s))groups.push('length')
  if(/宽/.test(s))groups.push('beam')
  if(/炮|甲板/.test(s))groups.push('guns')
  if(/桨|甲板/.test(s))groups.push('oars')
  if(/纹章|徽记|盾徽|王徽|新月|月牙|星月|帆面图案/.test(s))groups.push('emblem')
  if(/船首像|船头雕像|艏像/.test(s))groups.push('beak')
  if(/冲角|撞角/.test(s))groups.push('ram')
  if(/浮雕|雕花/.test(s))groups.push('relief')
  return groups
}

// Extract only named operations. A new-ship brief supplies defaults and
// inferred roles, which are deliberately not applied to a local revision.
export function readRevision(plan,raw){
  const text=oarSpelling(raw.normalize('NFKC')).trim().toLowerCase()
  if(!text||text.length>220)reject()
  const specs=new Map(),locked=new Set(),sails=[]
  const e={text,specs,sails}
  const set=(key,value)=>{
    if(specs.has(key)&&!same(specs.get(key),value))reject('同一部位有两种改法，请只保留一种。')
    specs.set(key,value)
  }
  const parts=text.replace(/[ \t]/g,'').replace(/(?:其它|其他|其余|剩下|别的)(?:部分|部位|的|地方)?(?:全部|一律|都|全|一概)?(?:保持原样|不变|照旧|保持不变|原样|不动|不改|别动|不要动|不要变|别变|不要更改|别改|不要改|保持现状)(?:动)?/g,'')
    .split(/[,，。；;！!\n]|但是|同时|另外|并且|但(?=不|只|保|别)|(?=只把|只将)/).filter(Boolean)
  for(const original of parts){
    const word=original.replace(/^(麻烦|请帮我|请|帮我|我想|想要|希望|再|然后|并|只|就)+/,'')
    if(!word||/^(?:这艘船|当前船只?|这条船|(?:修改|更改|改|换|调整)这(?:个|一)?(?:部位|部分|一处|处)|就好|谢谢|即可)$/.test(word))continue
    if(/别动|别改|不需要改|不用改|不要改|不要动|不调整|不变|不动|原样|不改|不要换|不要把|保持|维持|保留(?![零一二三四五两双\d])/.test(word)){
      if(/桅位|桅杆位置/.test(word))e.fixedStations=true
      else for(const k of protectedParts(word))locked.add(k)
      continue
    }
    const oars=oarRequest(word)
    if(/不要|别加|别换|不想|不加|禁止/.test(word)&&oars.pairs!==0&&!/不要(?:炮|火炮|大炮|旗|新月|月牙|星月|船首像|帆|桅|(?:皇家)?(?:纹章|王徽|盾徽|徽记))/.test(word))reject('请直接说明希望改成的样子。')
    const s=number(word)
    const where=target(s)
    let hits=0
    const write=(key,value)=>{set(key,value);hits++}
    const spur=/冲角|撞角/.test(s)
    if(spur||/浮雕密度/.test(s)){
      const key=spur?'ram':'relief'
      const [lo,hi]=spur?spurLimits:[1,100]
      if(!plan.deck[key])reject('当前船只没有可调整的'+(spur?'冲角':'浮雕')+'。')
      const requested=s.match(/(\d+(?:\.\d+)?)%/)
      const delta=/缩短|短一点|短1点|降低|减少/.test(s)?-1:/拉长|加长|延长|长1点|增加|提高/.test(s)?1:0
      let value=requested&&+requested[1]
      if(delta&&!/(?:到|至|成|为)/.test(s))value=plan.deck[key]+delta*(value||5)
      if(!Number.isInteger(value)||value<lo||value>hi)reject(names[key]+'请用 '+lo+'% 至 '+hi+'% 的整数指定。')
      write(key,value)
    }
    if(/纹章|王徽|盾徽|双狮盾|徽记|新月|月牙|星月|帆面图案/.test(word)){
      const value=/(?:去掉|移除|不要|无|除去|取消|清除)/.test(s)?0:
        /新月|月牙/.test(s)?9:/星月/.test(s)?5:/双狮|王冠|王徽|皇家|王室/.test(word)?8:/百合/.test(s)?6:/盾徽/.test(s)?7:
          /日轮|太阳/.test(s)?2:/罗盘/.test(s)?1:undefined
      if(value!==undefined)write('emblem',{name:emblems[value],value})
    }
    if(oars.requested||oars.pairs===0){
      if(/螺旋桨|\d+\.\d+(?:对|支|根|把)/.test(s))reject('请用整数指定船桨对数。')
      const maxPairs=rowingRange(plan.deck)[1]
      let count=oars.pairs??(plan.deck.oars||fittedPairs(plan))
      if(/(?:再加|增加|多加|增添|减少|减去|减掉|去掉|拆掉|移除)\d+(?:对|副|支|根|把)/.test(number(original))){
        count=plan.deck.oars+(/减|去掉|拆掉|移除/.test(s)?-1:1)*count
      }
      if(!Number.isInteger(count)||count<0||count>maxPairs)reject('船桨须左右成对，支持 0 到 '+maxPairs+' 对。')
      write('oars',count)
    }
    if(/\d+\.\d+(?:根|支|座|个)?桅|桅杆.{0,5}\d+\.\d+根/.test(s))reject('桅杆数量需要是整数。')
    // Remove identifiers and sail tier counts before interpreting a total.
    const mastText=s.replace(/第\d+(?:根|支|号)?桅/g,'该桅')
      .replace(/\d+(?=层|角|级|米|度|%)/g,'')
    const delta=mastText.match(/(增加|新增|添加|多加|加装|加上|加|减掉|减少|减去|拿掉|拆除|移除|去掉|删掉|少|减|多|拆)(\d+)?(?:根|支|座|个)?(?:主|前|后)?桅/)
    const totals=[...mastText.matchAll(/(\d+)(?:根|支|座|个)?(?:大|主)?桅|桅(?:杆|樯)?(?:的)?(?:数量|数目|数)?(?:从\d+根?)?(?:改为|变为|改成|改到|设为|设置为|换成|变成|调成|变到|调整为|调整到|增加到|减到|减少到|增至|减至|变|改|只留|留|要|为|是|:)(\d+)/g)]
    const last=totals.at(-1)
    if(/无桅|不要桅|去掉所有桅|移除全部桅/.test(s))write('masts',0)
    else if(where!=='all'&&where!=='new'&&/移除|去掉|拆掉|删掉|拆除/.test(s)&&!/帆|旗/.test(s)){
      e.remove=indexFor(plan.rig.masts,where)
      write('masts',plan.rig.masts.length-1)
    }else if(delta&&!/(?:到|至|成|为)\d+/.test(mastText)){
      const count=+(delta[2]||1)
      write('masts',plan.rig.masts.length+(/增|加|多/.test(delta[1])?count:-count))
    }else if(last)write('masts',+(last[1]??last[2]))
    else if(/桅/.test(s)&&/(?:改|调|换|变)(?:成|到|为)?(\d+)根/.test(s))write('masts',+s.match(/(?:改|调|换|变)(?:成|到|为)?(\d+)根/)[1])
    if(/桅/.test(s)&&/更高|高点|高1点|增高|拉高|加高|高些|高一些|高1些|降低|矮|降低|短些|调高|升高|略高/.test(s)){
      write('height',{where,sign:/降|矮|短/.test(s)?-1:1})
    }
    const transition=word.split(/换成|改成|换为|改为|变成|变为|替换为|调整为/)
    const previous=transition.length>1?decodeRig(transition[0]):undefined
    const rig=decodeRig(transition.at(-1))
    const tiers=s.match(/(\d+)层(?:横|方|主|正)?帆/)
    if(rig||tiers){
      if(tiers&&(+tiers[1]<1||+tiers[1]>4))reject('横帆支持 1 到 4 层。')
      if(rig==='mixed')reject('请指定哪根桅杆使用哪种帆形。')
      const value=tiers?'square'+tiers[1]:rig
      if(sails.some(v=>v.where===where&&v.value!==value))reject('同一根桅杆有两种帆形，请只选一种。')
      sails.push({where,value,previous});hits++
    }
    const hue=namedPaint(transition.at(-1).replace(/(?:金边|金色镶边)/g,''))
    if(hue){
      const candidates=palette.filter(([,re])=>re.test(word.replace(/帆船/g,'船')))
      if(candidates.length===1){
        const k=candidates[0][0]
        if(k==='sail'&&(where!=='all'||/主帆|前帆|后帆|顶帆|第\d+面帆|3角帆|横帆|方帆/.test(s)))reject('目前所有帆共用帆色，可以改全部帆色，或单独改一根桅杆的帆形。')
        write(k,hue)
      }else if(candidates.length>1)reject('请把每个部位的颜色分开写，例如「帆改蓝色，船舷改红色」。')
    }
    if(/金边|金色镶边|镶金/.test(s))write('gilt',{name:'金色',value:'#ffce63'})
    if(/银边|镶银/.test(s))write('gilt',{name:'银色',value:'#dfedfc'})
    if(!hue&&/船帆|帆色|帆布/.test(word)&&/暖|冷|淡雅|明亮|沉稳|暗色|深色|鲜艳/.test(word))write('sail',{tone:word})
    const dimension=s.replace(/(\d)点(\d)/g,'$1.$2')
    for(const [key,noun,plus,minus] of [
      ['length',/船长|船身长度|长度|全长|船身.{0,3}长|船体.{0,3}长|加长|拉长|缩短|变长|更长|长到|长\d|\d米长/,/延长|拉长|加长|更长|长1点|长1些|变长/,/缩短|变短|短1点|更短/],
      ['beam',/船宽|宽度|船体宽|最大宽|宽|收窄|窄1点|更窄/,/加宽|更宽|放宽|宽1点|宽1些|变宽/,/收窄|变窄|窄1点|更窄/]
    ]){
      if(spur||!noun.test(dimension)||/帆宽|桅杆长度/.test(dimension))continue
      const meter=dimension.match(/(?:长|宽)(?:度)?(?:调整到|改到|改为|调整为|调到|改成|变成|设为|加到|增至|减至|增加到|减少到|为|是|到|:)?(\d+(?:\.\d+)?)(?:米|m|$)/)
        ||dimension.match(/(\d+(?:\.\d+)?)(?:米|m)(?:长|宽)/)
      const rel=dimension.match(/(?:增加|减少|加宽|收窄|加长|缩短|拉长|延长)(\d+(?:\.\d+)?)(米|m|%)/)
      const direction=minus.test(dimension)||/减少/.test(dimension)?-1:1
      if(rel)write(key,{exact:round(plan[key]+direction*+rel[1]*(rel[2]==='%'?plan[key]/100:1))})
      else if(meter)write(key,{exact:+meter[1]})
      else if(plus.test(dimension)||minus.test(dimension))write(key,{sign:direction})
    }
    const guns=s.match(/(\d+)(?:层|排|列)(?:重|大|火|船|侧舷|甲板|舷)?炮/)
    if(/(?:无|不要|去掉|移除|取消|卸下|拆除|拆掉|撤掉)(?:全部|所有|所有的)?(?:大|火|舷|船)?炮|无武装/.test(s))write('guns',0)
    else if(guns)write('guns',+guns[1])
    if(/无旗|不要旗|(?:去掉|移除|撤下|拆掉)(?:全部|所有)?旗/.test(s))write('flags',0)
    if(/胜利女神|有翼女神|持矛女神/.test(s))write('beak',4)
    else if(/龙首|龙头|木雕龙/.test(s))write('beak',3)
    else if(/飞鸟|鹰首|金鸟|鸟首/.test(s))write('beak',2)
    else if(/(?:去掉|移除|不要|无)(?:船|艏)?首像/.test(s))write('beak',0)
    if(/雕饰|雕刻|装饰|华丽|朴素/.test(s)){
      if(/华丽|繁|精致|多|增加|丰富/.test(s))write('decor',2)
      else if(/去掉|移除|简|朴|少/.test(s))write('decor',0)
    }
    if(/尾楼|艉楼|船尾楼/.test(s)&&/高|低|矮|升|降/.test(s))write('raised',{sign:/低|矮|降/.test(s)?-1:1})
    if(/鼓帆|帆面|船帆/.test(s)&&/鼓起|鼓1|饱满|更鼓|平1|更平/.test(s))write('puff',{sign:/平/.test(s)?-1:1})
    if(!hits)reject()
  }
  if(!specs.size&&!sails.length)reject()
  if([...specs.keys(),...(sails.length?['rig']:[])].some(k=>locked.has(k)))reject('同一部分同时被要求修改和保留，请重新描述。')
  e.count=specs.get('masts')
  return e
}

function magnitude(raw,ask){
  if(/稍微|一点|略|少许|微调/.test(raw))return ()=>.06
  if(/大幅|明显|大大|很多/.test(raw))return ()=>.2
  const traits=inferBrief(raw)
  return ask('局部变化幅度',[.06,.12,.2].map((value,i)=>({value,label:['轻微','适中','明显'][i],
    weight:[-.2,.3,-.5][i]+(i-1)*Math.max(Math.abs(traits.size),Math.abs(traits.speed))})))
}
function tone(word,ask){
  const traits=inferBrief(word)
  const colors=/暖|鲜艳/.test(word)?['朱红','米黄','橙','酒红']:
    /暗|沉稳|深色/.test(word)?['深蓝','酒红','墨绿','乌黑']:
    /冷/.test(word)?['海蓝','深蓝','松石绿','灰']:['象牙白','天蓝','奶白','米黄']
  return ask('选择与原船搭配的帆色',colors.map((label,i)=>({label,value:namedPaint(label),
    weight:[traits.combat,traits.ornate,traits.speed,traits.stealth][i]})))
}
const scopeOf=k=>['length','beam'].includes(k)?'hull':
  ['masts','height','rig','puff','flags'].includes(k)?'rig':
    ['guns','beak','raised','decor','gallery','oars','ram','relief'].includes(k)?'deck':'paint'
export async function revise(plan,raw,{keepClear=[],...options}={}){
  const edit=readRevision(plan,raw)
  const {ask,solve}=decisions()
  const rigPlan=planRig(plan,edit,keepClear,ask)
  const needDegree=[...edit.specs.values()].some(v=>v.sign)
  const degree=needDegree?magnitude(edit.text,ask):null
  const color=edit.specs.get('sail')
  const resolveTone=color?.tone? tone(color.tone,ask):null
  if(edit.specs.has('guns')&&edit.specs.get('guns')>maxGunDecks(plan))reject('这套船体最多支持 '+maxGunDecks(plan)+' 层炮列。')
  const log=await solve(plan,edit.text,options)
  const next=structuredClone(plan),changes=[],keys=[]
  const changed=(key,label)=>{keys.push(key);changes.push(label)}
  const masts=next.rig.masts=rigPlan()
  const count=plan.rig.masts.length
  if(count!==masts.length)changed('masts',count+' → '+masts.length+' 桅')
  const each=(where,cb)=>{
    if(!masts.length)reject('船上没有桅杆。')
    if(where==='new'){
      if(masts.length<=count)reject('请同时指定需要新增的桅杆数量。')
      return // New mast sail constraints are applied by planRig.
    }
    if(where==='all')masts.forEach(cb)
    else cb(masts[indexFor(masts,where)])
  }
  for(const {where,value,previous} of edit.sails){
    let applied=false
    each(where,m=>{
      if(previous&&(previous==='square'?!m.sail.startsWith('square'):m.sail!==previous))return
      const sail=value==='square'?(m.sail.startsWith('square')?m.sail:'square2'):value
      if(m.sail!==sail){m.sail=sail;applied=true}
    })
    if(applied)changed('rig',value==='square'?'横帆':forms[value])
  }
  for(const [k,v] of edit.specs){
    const group=scopeOf(k)
    if(k==='masts')continue
    if(k==='height'){
      let applied=false
      each(v.where,m=>{
        const h=clip(Math.round(m.h*(1+degree()*v.sign)),31,121)
        if(m.h!==h){m.h=h;applied=true}
      })
      if(applied)changed(k,'桅杆'+(v.sign>0?'升高':'降低'))
      continue
    }
    if(group==='paint'){
      const hue=v.tone?resolveTone():v
      if(next.paint[k]!==hue.value){next.paint[k]=hue.value;changed(k,names[k]+'改为'+hue.name)}
      continue
    }
    const parent=group==='hull'?next:next[group]
    const value=v.exact??(v.sign?group==='hull'?round(parent[k]*(1+degree()*v.sign)):
      clip(parent[k]+Math.round(degree()*(k==='puff'?130:42))*v.sign,k==='puff'?20:0,k==='puff'?160:45):v)
    if(parent[k]===value)continue
    parent[k]=value
    const label=group==='hull'?names[k]+value+' 米':k==='guns'?(value?value+' 层炮列':'移除炮列'):
      k==='oars'?(value?value+' 对船桨':'移除船桨'):
      k==='ram'||k==='relief'?names[k]+' '+value+'%':names[k]+'已调整'
    changed(k,label)
  }
  // Reject implicit edits such as narrowing the beam when only the length
  // was requested. Never silently coerce an otherwise protected field.
  const clean=normalize(next)
  if(!same(clean,next)){
    if(clean.length!==next.length||clean.beam!==next.beam)reject('此尺寸超出船体比例范围，无法保留原来的其他尺寸。')
    reject('修改会影响未指定的参数，未应用。')
  }
  const moved=count!==masts.length
  return {plan:clean,layoutNeeded:moved||keys.includes('height')||keys.includes('rig')||keys.includes('puff'),
    changes,keys,part:scopeOf(keys[0]??[...edit.specs.keys()][0]??'rig'),log,
    message:changes.length?changes.join(' · '):edit.count!=null?'已经是 '+count+' 桅，未改动':'已符合要求，未改动'}
}
