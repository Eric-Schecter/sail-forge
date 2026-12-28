import {percent,orderedOptions,phaseMetric} from './decision.js'

const tag=(name,cls,text)=>{
  const el=document.createElement(name)
  if(cls)el.className=cls
  if(text!=null)el.textContent=text
  return el
}
const label=(name,value,cls)=>{
  const el=tag('div','flowRow '+(cls||''))
  el.append(tag('span','',name),tag('b','',value))
  return el
}
const number=p=>p.toFixed(4)
function sampling({rows,winner,draw}){
  const nodes=[]
  if(!Number.isFinite(draw)){
    nodes.push(tag('p','', '这次只保存了候选权重和选中项，未记录随机数。'))
    return nodes
  }
  const title=label('随机落点',number(draw),'drawLabel')
  const line=tag('div','drawLine')
  for(const r of rows){
    const segment=tag('span',r.selected?'chosen':'')
    segment.title=r.label+'  '+number(r.from)+' – '+number(r.to)
    segment.style.width=r.weight*100+'%'
    line.append(segment)
  }
  const pin=tag('i')
  pin.style.left=100*draw+'%';line.append(pin)
  const range=number(winner.from)+' – '+number(winner.to)
  line.setAttribute('role','img')
  line.setAttribute('aria-label','抽样落点 '+number(draw)+'，'+winner.label+'的区间为 '+range)
  line.title='抽样值 '+draw+'，按原始候选顺序分段'
  nodes.push(title,line,label(winner.label,range,'drawRange'))
  return nodes
}

export function presentDecision(data,info,text){
  const {choice,focus,draft,active,phase}=data
  const {fixed,temperature}=choice
  const ranked=orderedOptions(choice,phase),metric=phaseMetric(choice,phase)
  const reveal=phase==='draw'
  const hasQwen=ranked[0].qwen!=null
  const caption={score:hasQwen?'Qwen 偏好':'结构偏好',blend:hasQwen?'融合后':'调温后',batch:'调整后',draw:'采样权重'}[phase]
  const options=[tag('h4','',fixed?'由输入或结构约束指定':caption+' · '+(active?ranked.length+' 项':'点选对比'))]
  const visible=new Set(draft.trials.map(o=>o.value))
  for(const o of ranked){
    const hot=reveal&&o.selected
    const el=tag('button','flowScore trialRow'+(hot?' isHot':''))
    el.dataset.token=o.token
    el.disabled=!!active||fixed
    el.classList.toggle('onScreen',visible.has(o.token))
    el.setAttribute('aria-pressed',String(focus===o.token))
    const bar=tag('b'),fill=tag('i')
    fill.style.width=o[metric]*100+'%';bar.append(fill)
    el.append(tag('span','',o.label),bar,tag('small','',percent(o[metric])))
    el.setAttribute('aria-label',o.label+' '+percent(o[metric])+(hot?'，已选中':'，对比试装'))
    el.title=(hot?'已选中':active?'采样候选':'点选试装，不更改设计')+
      (o.rawQwen!=null?'\nQwen 原始分 '+o.rawQwen:'')+
      (o.rawStructure!=null?'\n结构分 '+o.rawStructure:'')
    options.push(el)
  }
  const restore=info.contains(document.activeElement)?document.activeElement.dataset.token:null
  info.replaceChildren(...options)
  if(restore)options.find(o=>o.dataset.token===restore)?.focus({preventScroll:true})
  const summary=[]
  if(!fixed){
    if(hasQwen){
      for(const [key,model] of [['qwen','Qwen 首选'],['structure','结构首选']]){
        const best=ranked.reduce((a,b)=>a[key]>=b[key]?a:b)
        summary.push(label(model,best.label))
      }
    }
    if(reveal)summary.push(...sampling(choice))
    if(phase==='blend'){
      summary.push(label('采样温度',String(temperature)))
      summary.push(label('当前最高',ranked[0].label,'isHot'))
    }
    if(phase==='batch'){
      const first=orderedOptions(choice,'blend')[0]
      summary.push(label('调整前最高',first.label))
      summary.push(label('调整后最高',ranked[0].label,'isHot'))
    }
    if(temperature!=null){
      const details=tag('details','trialNumbers')
      details.append(tag('summary','', '查看原始分数'))
      if(reveal)details.append(label('采样温度',String(temperature)))
      details.append(label('候选',hasQwen?'Qwen  /  结构':'结构'))
      for(const r of choice.rows){
        const scores=(hasQwen?r.rawQwen.toFixed(3)+'  /  ':'')+r.rawStructure.toFixed(3)
        details.append(label(r.label,scores,reveal&&r.selected?'isHot':''))
      }
      summary.push(details)
    }
  }
  text.replaceChildren(...summary)
}
