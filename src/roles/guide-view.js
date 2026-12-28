import {describeKey} from './trace-data.js'
import {percent} from './decision.js'

const $=id=>document.getElementById(id)
export const magnitude=(x,n=3)=>x&&Math.abs(x)<10**(-n)?'<'+(10**(-n)).toFixed(n):Math.abs(x).toFixed(n)
export const signed=(x,n=3)=>(x>0?'+':x<0?'−':'')+magnitude(x,n)
const sign=x=>x<0?'neg':'pos'
const verb=x=>x<0?'减':'加'
const text=(el,name,cls,content)=>{
  const child=document.createElement(name)
  child.className=cls
  if(content!=null)child.textContent=content
  el.append(child)
  return child
}
const paths='<span class="stepsKey"><i class="sq"></i><span>输入<em class="longKey">条件</em></span><em>→</em><i class="ci"></i><span><em class="longKey">计算</em>节点</span><em>→</em><i class="di"></i><span>候选<em class="longKey">方案</em></span></span>'
const hull='<span class="stepsKey"><i class="ci"></i>输入与计算<em>→</em><i class="di"></i>船体控制值</span>'
const colorKey='<span class="effectKey"><span class="pos">＋ 推高</span><span class="neg">− 压低</span></span><span class="moreKey">线越亮，影响越大</span>'
function legend(kind){
  for(const key of [$('topKey'),$('smallKey')]){
    key.hidden=!kind
    if(!kind||key.dataset.stage===kind)continue
    key.dataset.stage=kind
    key.innerHTML=(kind==='network'?hull:paths)+colorKey
    key.title='金线加分，青线减分。线越亮，对下一节点的影响越大。点本身的颜色对应数值正负，亮度对应绝对值。'
  }
}
export function clearGuide(){
  legend()
  const host=$('pathNote')
  host.replaceChildren();host.hidden=true
  $('studyPin').classList.remove('guided','onePath')
  $('guideToggle').hidden=true
}
function compareLine(host,label,ratio,cls){
  const r=text(host,'div','guideCompare '+cls)
  text(r,'span','',label)
  const bar=text(r,'span','meter')
  text(bar,'i','').style.width=100*ratio+'%'
  text(r,'strong','',percent(ratio))
}
function equation(host,type,label,x,title){
  const r=text(host,'div','calcRow '+type)
  text(r,'i',type)
  text(r,'span','',label)
  text(r,'strong',sign(x),signed(x))
  if(title)r.title=title
}
function comparison(host,t){
  const wrap=text(host,'section','whatIf')
  text(wrap,'div','whatTitle','试算 · '+t.option+'的结构偏好')
  wrap.title='仅把 H'+(t.id+1)+' 到「'+t.name+'」的这一项乘积置零，重算「'+t.option+'」的相对权重。其余输入、偏置和候选保持不变。试算不会更改模型或抽样结果。'
  compareLine(wrap,'去掉贡献',t.without,'absent')
  compareLine(wrap,'保留贡献',t.withLine,'present')
  const delta=Math.abs(t.change*100)
  text(wrap,'p','delta','H'+(t.id+1)+' 让该项'+(t.change>0?'上升':'下降')+(delta<.1?'不足 0.1':' '+delta.toFixed(1))+' 个百分点')
}
function detail(host,t){
  const h='H'+(t.id+1)
  if(t.inputEdges.length){
    text(host,'div','calcTitle','哪些输入影响了 '+h+'？')
    for(const e of t.inputEdges)equation(host,'sq',e.name,e.product,'输入 '+e.value.toFixed(6)+' × 权重 '+e.weight.toFixed(6))
    equation(host,'other',t.rest?'其余 '+t.rest+' 项及偏置':'偏置',t.others)
    text(host,'div','sumNote','合计 '+signed(t.sum)+'，经 tanh 变换')
    equation(host,'ci',h+' 激活值',t.value,'tanh('+t.sum.toFixed(6)+') = '+t.value.toFixed(6))
  }else equation(host,'ci',h+' 激活值',t.value)
  equation(host,'other','× 输出权重',t.out.weight)
  const line=text(host,'p','outExplanation')
  text(line,'i','di')
  text(line,'span','',t.name)
  text(line,'strong',sign(t.out.product),verb(t.out.product)+' '+magnitude(t.out.product)+' 分')
  line.title='激活值 '+t.value.toFixed(6)+' × 权重 '+t.out.weight.toFixed(6)+' = '+t.out.product.toFixed(6)
  if(t.grouped)text(host,'p','fold','各层横帆合并为「'+t.option+'」')
  comparison(host,t)
}
function concise(host,t){
  const h='H'+(t.id+1)
  if(t.none){
    text(host,'p','explain',h+' 对「'+t.option+'」的直接贡献为零。')
    text(host,'span','briefGuide',h+' 对该项贡献为零')
    return
  }
  const src=t.inputEdges[0]
  const story=text(host,'p','explain')
  if(src)text(story,'span','lead','「'+src.name+'」对 '+h+' 影响最大')
  else text(story,'span','lead',h+' 的激活值为 '+signed(t.value))
  text(story,'span','influence',h+' 给'+t.name+' ')
  text(story,'strong',sign(t.out.product),verb(t.out.product)+' '+magnitude(t.out.product)+' 分')
  story.title='这条线对当前原始结构得分的贡献。与抽样概率分开显示。'
  if(t.grouped)text(host,'p','fold','「横帆」合并了各层横帆的得分')
}
function hullNote(host,frame){
  const {layer,region}=frame
  let line=['船型、尺寸和种子作为解码器的输入。','第一层把船型与尺寸组合起来。','这一层的输出参与计算船体控制值。'][layer]
  if(layer===3)line=region?.clamped?'该值受船宽约束，造型使用修正后的数值。':
    region?.peak>=0?'这个控制点对第 '+(region.peak+1)+' 条船体剖面的影响最大。':'这个输出参与船体曲线的计算。'
  if(line){
    text(host,'p','explain',line)
    text(host,'span','briefGuide',line)
  }
}
export function drawGuide(frame,session){
  const t=frame?.evidence,s=frame?.field?.summary,btn=$('guideToggle')
  const path=!!s?.path,details=document.body.classList.contains('studyDetails')
  const available=!!(t&&!t.none&&!session.live)
  legend(s?.stage)
  btn.hidden=!available
  btn.textContent=path?'返回全图':'看一条路径'
  btn.setAttribute('aria-pressed',String(path))
  btn.title=path?'返回刚才的网络视图':'只看一个计算节点、它最强的两项输入和一项输出'
  const host=$('pathNote'),pin=$('studyPin')
  host.replaceChildren()
  host.hidden=details||(!t&&s?.stage!=='network')
  const show=!host.hidden
  pin.classList.toggle('guided',show)
  pin.classList.toggle('onePath',path&&show)
  frame.guideCaption=undefined
  if(!show)return
  if(s.stage==='network')return hullNote(host,frame)
  const phase={structure:'结构偏好',qwen:'语言模型',base:'初始权重',weight:'抽样概率',draw:'抽样概率'}
  const choice=session.token!=null&&frame.tag?.trial?'试装':session.live?'实时':t.phase==='draw'?'已选':'预览'
  const key=describeKey(s.key)
  frame.guideCaption=choice+' · '+key+' · '+(phase[t.phase]||'结构偏好')
  if(path)detail(host,t)
  else concise(host,t)
  if(!t.none){
    const compact=text(host,'span','briefGuide')
    text(compact,'span','',path?'结构偏好试算':'H'+(t.id+1)+' 对结构分')
    text(compact,'strong',path?'':sign(t.out.product),path?percent(t.without)+' → '+percent(t.withLine):signed(t.out.product)+' 分')
  }
  if(available){
    const btn=text(host,'button','pathAction',path?'返回全图':'看一条路径')
    btn.type='button'
    btn.setAttribute('aria-pressed',String(path))
  }
}
