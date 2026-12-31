import {clip,forms,makeMast} from './schema.js'
import {predictor} from './structure.js'
import {fields} from './planning.js'

// At most C(5,2) alternatives. Never select an entire generated ship.
function subsets(total,count,first=0){
  if(!count)return [[]]
  const out=[]
  for(let i=first;i<=total-count;i++)
    for(const rest of subsets(total,count-1,i+1))out.push([i,...rest])
  return out
}
const mean=list=>list.reduce((a,b)=>a+b,0)/list.length
const tag={square1:'一',square2:'二',square3:'三',square4:'四',gaff:'斜',lateen:'角',lug:'硬'}
const safe=x=>x>=9&&x<=90

// Minimise movement of surviving masts before optimising balance. For
// each possible slot retain the best prefix ending at that station.
// Intervals come from the source ship's hatch, house, wheel and capstan.
function insert(old,n,slots,blocked){
  let previous=[]
  for(let i=0;i<n;i++){
    const from=slots.indexOf(i),original=old[from]
    const target=n===1?48:16+63*i/(n-1)
    const next=[]
    let best
    for(let x=9;x<=90;x++){
      const earlier=previous[x-14]
      if(earlier&&(!best||earlier.cost<best.cost))best=earlier
      if(i&&!best)continue
      if(x!==original?.x&&blocked.some(([l,r])=>x>=l&&x<=r))continue
      const moved=original?Math.abs(x-original.x):0
      const balance=original?0:(x-target)**2
      const penalty=(best?.cost||0)+moved*100000+balance
      next[x]={cost:penalty,move:(best?.move||0)+moved,
        rows:[...(best?.rows||[]),{from,x}]}
    }
    previous=next
  }
  return previous.filter(Boolean).sort((a,b)=>a.cost-b.cost)[0]
}
function layouts(old,n,blocked,remove){
  if(n>old.length){
    const possible=subsets(n,old.length).map(s=>insert(old,n,s,blocked)).filter(Boolean)
      .sort((a,b)=>a.cost-b.cost)
    return possible.filter(o=>o.move===possible[0].move)
  }
  const main=old.reduce((a,m,i)=>m.h>old[a].h?i:a,0)
  return subsets(old.length,n).filter(ids=>remove!=null?!ids.includes(remove):!n||ids.includes(main))
    .map(ids=>{
      const rows=ids.map(from=>({from,x:old[from].x}))
      const cost=rows.reduce((a,m,i)=>a+(m.x-(n===1?48:16+i*63/(n-1)))**2,0)
      return {rows,cost,move:0}
    }).sort((a,b)=>a.cost-b.cost)
}

// Condition the existing learned structural prior on this ship's actual
// proportions and selected rig count. Explicit values never get sampled.
function priorFor(plan,text,n){
  const model=predictor({role:plan.role,prompt:text})
  const fixed={
    count:'零一二三四五'[n],guns:'无单双'[Math.min(2,plan.deck.guns)],
    size:plan.length<37?'小':plan.length<46?'中':plan.length<55?'大':'巨',
    beam:plan.length/plan.beam>4.2?'窄':plan.length/plan.beam<3?'宽':'中',
    fore:plan.deck.forward>12?'高':'中',stern:plan.deck.raised>30?'高':'中'
  }
  const values={}
  for(const field of fields){
    const [key,,alphabet]=field
    if(key==='jib')break
    const scores=model.score(field,alphabet)
    values[key]=Object.fromEntries(Array.from(alphabet,(ch,i)=>[ch,scores[i]]))
    const known=fixed[key]||(/^s\d$/.test(key)?tag[plan.rig.masts[+key[1]]?.sail]:null)
    model.accept(field,alphabet.includes(known)?known:undefined)
  }
  return values
}
export function planRig(plan,edit,keepClear,ask){
  const old=plan.rig.masts,n=edit.count??old.length
  if(!Number.isInteger(n)||n<0||n>5)throw Error('支持 0 到 5 根桅杆，请指定范围内的数量。')
  if(old.length===n)return ()=>old.map(m=>({...m}))
  if(n===0&&plan.rig.jib)throw Error('这艘船有艏帆，无法在保留艏帆的同时移除全部桅杆。')
  const choices=layouts(old,n,keepClear,edit.remove)
  if(!choices.length||choices[0].move&&edit.fixedStations)throw Error('原船桅位和甲板设备之间没有足够空间，未改动船只。')
  const co=priorFor(plan,edit.text,n)
  const placement=ask('保留旧桅并保持首尾平衡，选择从尾到首的桅位组合，数字为船长百分比',
    choices.map(o=>({value:o,label:o.rows.map(r=>(r.from<0?'新':forms[old[r.from].sail])+r.x).join('、')||'无桅',
      weight:o.rows.reduce((sum,r,i)=>sum+.2*(co['s'+i][tag[old[r.from]?.sail]]??0),0)
        -Math.min(9,(o.cost-choices[0].cost)/170)})))
  const added=[]
  if(n>old.length){
    const exemplar=choices[0].rows.filter(m=>m.from<0)
    for(const [j,row] of exemplar.entries()){
      const i=choices[0].rows.indexOf(row),scores=co['s'+i]
      const related=old.map(m=>m.sail)
      const family=related.filter(s=>s.startsWith('square'))
      const options=Object.keys(tag).map(sail=>{
        const aft=row.x<32
        const preferred=aft&&family.length?'lateen':family[0]||related[0]
        return {label:forms[sail],value:sail,weight:scores[tag[sail]]*.56+
          (sail===preferred?1.85:related.includes(sail)?.75:0)+(sail==='square4'?-1:0)}
      })
      const forced=edit.sails.find(s=>s.where==='all'||s.where==='new')
      const sail=forced&&forced.value!=='square'?()=>forced.value:
        ask('第'+(j+1)+'根新增桅杆的帆型，与原船帆装协调',forced?options.filter(x=>x.value.startsWith('square')):options)
      const size=ask('第'+(j+1)+'根新增桅杆相对于现有桅杆的高度',
        Array.from('矮中高',(ch,k)=>({value:[.77,.89,.98][k],label:['略矮','中等','接近主桅'][k],weight:co.height[ch]*.5})))
      added.push({sail,size})
    }
  }
  return ()=>{
    const {rows}=placement()
    let j=0
    return rows.map(({from,x},i)=>{
      if(from>=0)return {...old[from],x}
      if(!safe(x))throw Error('桅位不在甲板上。')
      const choice=added[j++],sail=choice.sail()
      const maxH=old.length?Math.max(...old.map(m=>m.h)):95
      const ref=old.length?mean(old.map(m=>m.w)):34
      const h=Math.round(clip(maxH*choice.size()*(x<27?.92:1),31,121))
      const space=Math.min(x-(rows[i-1]?.x??-25),(rows[i+1]?.x??125)-x)
      const w=clip(Math.round(Math.min(ref*(x<30?.86:.98),space*1.55)),12,64)
      const rake=old.length?Math.round(mean(old.map(m=>m.rake))):2
      return makeMast(x,h,sail,w,rake)
    })
  }
}
export function indexFor(masts,where){
  if(!masts.length)throw Error('这艘船没有桅杆，请先指定桅杆数量。')
  const main=masts.reduce((a,m,i)=>m.h>masts[a].h?i:a,0)
  const i=where==='main'?main:where==='fore'?masts.length-1:where==='aft'?0:where
  if(!masts[i])throw Error('船上没有指定的桅杆。')
  return i
}
