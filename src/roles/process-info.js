import {describeKey,describeValue,numeric,duration} from './trace-data.js'
import {chapterTitle,pad} from './trace-timeline.js'
import {brief,namesByRole,names,forms} from './schema.js'
import {layerNames} from './decoder-view.js'
import {presentDecision} from './decision-info.js'
import {comparisonSteps} from './decision.js'

const $=id=>document.getElementById(id)
const put=(id,text)=>{const el=$(id);if(el.textContent!==text)el.textContent=text}
const element=(tag,cls,text)=>{
  const el=document.createElement(tag)
  if(cls)el.className=cls
  if(text!=null)el.textContent=text
  return el
}
const row=(title,value,highlight=false)=>{
  const el=element('div','flowRow'+(highlight?' isHot':''))
  el.append(element('span','',title),element('b','',value))
  return el
}
const title=text=>element('h4','',text)
const scores=event=>{
  const {alphabet,weights,key,value}=event
  const nodes=[title(alphabet.length===1?'约束已指定':'采样权重 · '+alphabet.length+' 个候选')]
  const options=Array.from(alphabet,(x,i)=>({x,y:weights[i]})).sort((a,b)=>b.y-a.y)
  const selected=options.find(o=>o.x===value)
  const top=options.slice(0,4)
  if(selected&&!top.includes(selected))top.splice(-1,1,selected)
  for(const {x,y} of top){
    const el=element('div','flowScore'+(x===value?' isHot':''))
    const bar=element('b'),fill=element('i')
    fill.style.width=100*y+'%';bar.append(fill)
    el.append(element('span','',describeValue(key,x)),bar,element('small','',y>0&&y<.001?'<0.1%':+(y*100).toFixed(1)+'%'))
    nodes.push(el)
  }
  if(options.length>4)nodes[0].textContent+='，列出 4 项'
  return nodes
}
const modelName=mode=>({atlas:'本地船型库',glm:'GLM-4.6V-Flash',qwen:'Qwen 3.5 + 结构模型',reader:'Qwen 3.5 图文模型',light:'轻量结构模型',plan:'设计参数'})[mode]
const overview=({p,mode,seed,log,reference})=>{
  const rows=[row('设计来源',log?.network||modelName(mode)),row('随机种子',String(seed??p.seed))]
  if(p)rows.unshift(row('船型',namesByRole[p.role]||names[p.type]))
  if(log?.reference!=null||reference?.valid)rows.push(row('图像测量',(log?.reference??reference.masts.length)+' 根桅杆'))
  if(log?.locked)rows.push(row('局部约束','已保留部件'))
  return rows
}
function stats(p){
  const [size,rig,guns]=brief(p)
  return [row('船体',size),row('帆装',rig),row('炮列',guns)]
}
function finalized(p,mode,events){
  const masts=p.rig.masts
  if(mode!=='reader')return [title('帆装 · 从船尾至船首'),
    ...masts.map((m,i)=>row('第 '+(i+1)+' 桅',forms[m.sail]))]
  const suggestions=Object.fromEntries(events.map(e=>[e.key,e.value]))
  const rigs=new Set(masts.map(m=>m.sail.replace(/[1-4]$/,'')))
  const rig=rigs.size>1?'混合帆':rigs.size?({square:'横帆',gaff:'纵帆',lug:'中式硬帆',bare:'裸桅',lateen:'三角帆'})[[...rigs][0]]:'无桅'
  const names=['无炮','单层炮','双层炮']
  const compared=(from,to)=>from===to?to:(from||'—')+' → '+to
  const guns=names[p.deck.guns]
  const dye=row('帆布',compared(suggestions.帆布,p.paint.sail))
  const dot=element('i','flowDye');dot.style.backgroundColor=p.paint.sail
  dye.lastElementChild.append(dot)
  return [title('模型解读 → 图纸'),
    row('帆装',compared(suggestions.主帆,rig),suggestions.主帆!==rig),
    row('武装',compared(suggestions.武装,guns),suggestions.武装!==guns),dye]
}
// Use the maps bound to this particular ship's materials. These small samples
// are unlit base colours, not screenshots of a similarly named finished ship.
function swatches(group){
  const strip=element('div','flowSwatches')
  const materials=new Map(group.children.filter(m=>m.material.map).map(m=>[m.name.split(' / ')[1],m.material]))
  const square=materials.has('rose')?'rose':materials.has('edged')?'edged':'canvas'
  for(const [key,name] of [['hull','船壳'],['deck','甲板'],[square,'帆布']]){
    const mat=materials.get(key)
    if(!mat?.map?.image)continue
    const src=mat.map.image
    const cell=element('div',''),canvas=element('canvas','')
    canvas.width=canvas.height=168
    const c=canvas.getContext('2d')
    const edge=key===square?src.width:Math.min(src.width,src.height)*.605
    c.drawImage(src,(src.width-edge)/2,(src.height-edge)/2,edge,edge,0,0,168,168)
    c.globalCompositeOperation='multiply';c.fillStyle='#'+mat.color.getHexString();c.fillRect(0,0,168,168)
    cell.append(canvas,element('span','',name))
    cell.title=name+' · '+src.width+' × '+src.height+' · '+mat.map.name
    strip.append(cell)
  }
  return strip
}
function plot(vectors){
  const canvas=element('canvas','flowPlot')
  canvas.width=536;canvas.height=248
  const ctx=canvas.getContext('2d')
  ctx.scale(2,2)
  const labels=['甲板宽','舷弧','吃水','腹宽','饱满度']
  ctx.font='12px Microsoft YaHei UI, sans-serif';ctx.textBaseline='middle'
  for(const [i,label] of labels.entries()){
    const y=11+i*25
    ctx.fillStyle='#b3c6d1';ctx.fillText(label,0,y)
    const points=vectors.output.slice(i*11,(i+1)*11)
    const min=Math.min(...points),max=Math.max(...points)
    const coords=points.map((n,j)=>[58+20.6*j,y+8-(n-min)/Math.max(.001,max-min)*16])
    ctx.beginPath()
    for(const p of coords)ctx.lineTo(...p)
    ctx.strokeStyle='#6eb5c2';ctx.lineWidth=1.3;ctx.stroke()
    ctx.fillStyle='#edc681'
    for(const [x,v] of coords){ctx.beginPath();ctx.arc(x,v,1.95,0,Math.PI*2);ctx.fill()}
  }
  canvas.title=labels.map((l,i)=>l+'  '+vectors.output.slice(i*11,(i+1)*11).map(y=>y.toFixed(3)).join(' ')).join('\n')
  canvas.setAttribute('aria-label','解码器输出控制点，每行单独缩放，船尾至船首')
  return canvas
}

export function processInfo(){
  const info=$('flowInfo'),text=$('flowText')
  let last,detailKey
  const labels=[...$('flowLabels').children]
  const reset=()=>{last=detailKey=null;$('flowSide').scrollTop=0}
  function update(data){
    const {mode,p,events,stage,step,count,layer,n,part,at,ship,log,active,seed,reference,prompt,resolved,
      name,loading,bytes,engine,cache,failed,elapsed,parts,report,buildStage}=data
    const event=events.at(-1)
    $('flowDraft').hidden=stage!==1
    $('draftCompare').hidden=!(stage===1&&!resolved&&['qwen','light'].includes(mode)&&event?.weights)
    $('draftVolume').setAttribute('aria-pressed',String(data.volume&&!data.choice))
    $('draftCompare').setAttribute('aria-pressed',String(!!data.choice))
    $('draftProfile').setAttribute('aria-pressed',String(!data.volume))
    $('flowSide').classList.toggle('comparing',!!data.choice)
    const steps=active?[]:comparisonSteps(data.choice)
    $('decisionPhases').hidden=!steps.length
    if(steps.length){
      for(const button of $('decisionPhases').children){
        const stage=button.dataset.calc
        button.hidden=!steps.includes(stage)
        button.setAttribute('aria-pressed',String(data.phase===stage))
        if(stage==='blend')button.textContent=mode==='qwen'?'融合':'调温'
      }
    }
    const total=ship?.construction.total??0
    const mesh=stage>=3&&stage<=6
    if(last!==stage){
      last=stage;detailKey=null;$('flowSide').scrollTop=0
      put('flowNumber',pad(stage+1))
      labels.forEach((btn,i)=>i===stage?btn.setAttribute('aria-current','step'):btn.removeAttribute('aria-current'))
    }
    put('flowSceneTitle',resolved?'图纸定稿':stage===1&&mode==='plan'?'图纸参数':stage===1&&mode==='reader'?'模型解读':layer!=null?'型线模型解码':chapterTitle[stage])
    $('flowLoft').hidden=active||!(stage===2||stage===1&&log?.steps?.length)
    if(!active&&stage===1)put('flowLoft',resolved?mode==='atlas'?'← 回看母版参数':'← 回看模型输出':'查看定稿 →')
    if(!active&&stage===2)put('flowLoft',layer!=null?'查看剖面 →':'← 查看解码')
    const badge=active?(buildStage?'实时建造':cache?'使用缓存':event?'实时设计':'读取中'):log?.cached?'缓存回放':mode==='plan'?'图纸重建':'记录回放'
    put('flowBadge',badge)
    let source='',label='',value='',amount='',caption='',hint='',note='',ratio=0
    let key=stage+'-'+mode
    let panels
    if(stage===0){
      label=active?'生成任务':'设计来源';value=active?(failed?'已切换轻量模型':cache?'复用上次设计':name):name
      amount=bytes?Math.round(bytes[0]/bytes[1]*100)+'%':''
      source=log?.network||modelName(mode)
      caption=loading||'正在读取设计记录';hint='随机种子  '+(seed??p?.seed)
      key+=name+(prompt||'')+(reference?.valid??'')
      ratio=bytes?bytes[0]/bytes[1]:active?0:1
      note=active?'模型返回已选字段后，草图会同步更新。':log?.cached?'该次生成复用了设计缓存。':prompt?'按已记录的设计选择和网格写入顺序回放。':'回放采用已保存的设计。原始描述与参考图不写入历史。'
      if(mode==='plan')note=log?.network?'本地模型一次输出设计参数，建造过程按实际网格装配顺序展示。':'从已有图纸重建。未记录的模型选择和权重不会补造。'
      if(mode==='atlas')note='用描述检索船型，在本机按选中母版的参数建造。'
      panels=()=>{
        info.replaceChildren(...overview(data))
        text.replaceChildren()
        if(prompt)text.append(title('本次描述'),element('p','flowBrief',prompt))
        else if(p)text.append(title('图纸摘要'),...stats(p))
        if(reference?.valid&&$('overlay')?.getAttribute('src')){
          const img=element('img','flowRef');img.src=$('overlay').src;img.alt='侧视图轮廓测量';text.append(img)
        }
      }
    }else if(resolved){
      label='建模依据';value=name;amount=p.rig.masts.length+' 桅';ratio=1
      source='参数转换与约束';caption='定稿示意  ·  '+p.length+' × '+p.beam+' m';hint='下一步 · 解码船体型线'
      if(data.volume){caption='定稿尺寸  ·  '+p.length+' × '+p.beam+' m';hint='拖动旋转 · 双击复位'}
      note=log?.reference!=null?'结合图像测量、文字要求与模型建议确定图纸。图像测得的帆装、炮列和颜色可以覆盖模型建议。':'把模型选项换算为尺寸、桅位和帆层，校正间距与连接。文字要求和已锁定的部件优先。'
      if(mode==='atlas')note='将母版参数换算为船体尺寸、桅位和帆层，校正间距与连接。'
      key+='-finalized'
      panels=()=>{info.replaceChildren(...stats(p));text.replaceChildren(...finalized(p,mode,events))}
    }else if(stage===1&&event){
      label=describeKey(event.key)
      value=describeValue(event.key,event.value)
      const decisions=log?.steps?.length||count
      amount=events.length+(decisions?' / '+decisions:' 项')
      source=(mode==='plan'?'': 'AI · ')+modelName(mode)
      caption=report||((mode==='plan'?'图纸字段':mode==='reader'?'模型建议':'已选中')+'  ·  '+label+'  /  '+value)
      hint='参数示意图';ratio=decisions?events.length/decisions:0
      key+='-'+events.length+'-'+data.volume+'-'+(data.index??'')+'-'+event.key+'-'+event.value
      note=event.weights?event.alphabet.length===1?'这一项由约束固定，无需随机采样。':(mode==='qwen'?'权重结合 Qwen、结构模型和同批去重。':'权重来自结构模型，考虑同批去重。')+'金色为本次选中项，百分比不代表置信度。':'只展示已记录的字段。草图用于解释构思，三维形状由后续计算确定。'
      if(log?.locked)note+=' 锁定的部件以原船为准。'
      if(data.volume){
        const ready=events.length>=(mode==='plan'||mode==='reader'?2:1)
        caption=mode==='plan'?'按图纸逐项显示':(mode==='reader'?'模型建议':'已选字段')+'  ·  比例暂估'
        hint=ready?'拖动旋转 · 滚轮缩放 · 双击复位':'等待读取尺寸'
        if(event.value==='横'&&/^s\d$/.test(event.key))caption='虚线标出帆幅 · 等待层数'
        if(!event.weights)note=mode==='plan'?'依据保存的图纸逐步重建。此船没有模型采样记录。':'按已读字段估算，混合帆和横帆层数等细节留待图纸定稿。'
      }
      panels=()=>{
        const list=events.slice(-5,-1).reverse().map(s=>row(describeKey(s.key),describeValue(s.key,s.value)))
        info.replaceChildren(...(event.weights?scores(event):[title('已读字段'),row(label,value,true),...list]))
        text.replaceChildren(...(event.weights&&list.length?[title('此前确定'),...list]:[]))
      }
      if(data.choice){
        const {fixed,changed,winner}=data.choice
        const items=data.draft.trials
        key+='-compare-'+items.map(o=>o.value).join('')+'-'+(data.focus||'')+'-'+data.phase
        source=active?'实时评分 · 程序试装':'记录评分 · 程序试装'
        const part=items.every(m=>m.detail)?'船尾局部':items.some(m=>m.value==='横')?'虚线待定层数':
          ['beak','detail'].includes(event.key)?'船首局部':'同一比例'
        caption=fixed?'约束指定 · 无需抽样':part+'  ·  '+items.length+' / '+event.alphabet.length+' 项试装'
        hint=active?'同步旋转 · 滚轮缩放':'同步旋转 · 滚轮缩放 · ← → 逐项查看'
        const heads=winner.qwen!=null?'Qwen 与结构分分别在候选内归一化。':winner.structure!=null?'结构分在候选内归一化。':''
        note=fixed?'这项只有一个可用值，没有抽样或候选竞争。':
          heads+(changed?'本批已用的特征会降低采样权重。':'')+'金框为实际选择，其余只作试装。'
        if(data.phase==='score'){
          value=winner.qwen!=null?'独立评分':'结构评分'
          note=heads+'仅比较当前允许的选项。此步尚未展示抽样结果。'
        }else if(data.phase==='blend'){
          value=winner.qwen!=null?'融合权重':'调整温度'
          note=(winner.qwen!=null?'将两组原始分数按比例融合，再按采样温度换算权重。':'按温度换算结构分数。')+'此步未计入同批重复惩罚。'
        }else if(data.phase==='batch'){
          value='同批调整'
          note='降低本批已选特征的权重，再归一化。权重较低的项仍可能被抽中。'
        }
        if(event.key==='detail')note+=' 卷草和繁饰的船首纹样相同。'
        if(log?.locked)note+=' 定稿保留锁定项。'
        panels=()=>presentDecision(data,info,text)
      }
    }else if(buildStage){
      label='构建进度';value=report;amount=name
      source=stage===2?'AI · CVAE':'程序建模'
      caption='正在构建三维网格';hint='完成后可逐面回放';ratio=0
      note=failed?'Qwen 未能加载，本次已使用轻量模型。':'模型计算、几何写入与渲染完成后，将按实际记录放慢回放。'
      key+=name+mode
      panels=()=>{info.replaceChildren(...stats(p));text.replaceChildren(...overview(data))}
    }else if(layer!=null){
      const {vectors}=ship.construction
      const layers=[vectors.input,...vectors.hidden,vectors.output]
      const values=layers[layer]
      label='解码器 · '+(layer===0?'输入':layer===3?'输出':'激活值')
      value=layerNames[layer];amount=step+' / 4';ratio=step/4
      source='AI · CVAE · '+ship.stats.backend
      caption='金色为正值，青色为负值'
      hint=layers.map(values=>values.length).join('  →  ')
      note='指向节点可读数值。每个节点只画出绝对值最大的两项输入贡献，不含偏置。四层按计算顺序分步回放。'
      key+='-layer-'+layer
      panels=()=>{
        info.replaceChildren(title('当前层'),row('维度',values.length,true),
          row('最小值',Math.min(...values).toFixed(3)),row('最大值',Math.max(...values).toFixed(3)),
          row('平均值',(values.reduce((a,b)=>a+b,0)/values.length).toFixed(3)))
        if(layer===0)text.replaceChildren(title('输入构成'),row('船型编码','3 维'),row('尺度与长宽比','2 维'),
          ...(values.length>11?[row('船体造型',(values.length-11)+' 维')]:[]),row('种子采样','6 维'))
        else if(layer===3)text.replaceChildren(title('模型输出 · 每组 11 个控制值'),plot(vectors))
        else text.replaceChildren(title('计算'),row('激活函数','tanh'),row('输入维数',layers[layer-1].length),row('连接数',layers[layer-1].length*values.length))
      }
    }else if(stage===2){
      const {vectors}=ship.construction
      const s=ship.sections[step-1]
      label='横剖面';value='第 '+pad(step)+' 道';amount=step+' / 65'
      source='样条插值与几何约束';ratio=step/65
      caption=vectors.input.length+' 维输入  →  '+vectors.output.length+' 个控制值  →  65 道剖面'
      hint='金线为当前剖面'
      note='上图按行缩放，展示解码器原始输出。三维剖面经过样条插值、比例调整和边界约束。'
      panels=()=>{info.replaceChildren(title('模型输出 · 每组 11 个控制值'),plot(vectors))
        text.replaceChildren(title('当前剖面'),...['甲板宽度','最大宽度','龙骨深度'].map(x=>row(x,'')))}
      if(detailKey!==key){panels();panels=null}
      const values=[s.width,s.belly,s.keel].map(x=>(p.beam*x).toFixed(2)+' m')
      ;[...text.querySelectorAll('b')].forEach((b,i)=>b.textContent=values[i])
    }else if(mesh){
      label='当前部件';value=part?.name||'本段无几何写入'
      amount=(n/total*100).toFixed(1)+'%';ratio=n/total
      caption=numeric(n)+' / '+numeric(total)+' 个三角面'
      source='程序建模 · 写入顺序回放';hint='拖动旋转 · 双击复位'
      note='亮线标出最近写入的三角面，暂停时金圈定位最后一面。上一步和下一步按几何写入跳转。'
      key+='-'+at
      panels=()=>{
        info.replaceChildren(title('本阶段'),row('已写入','',true),row('共计',numeric(count)+' 面'))
        const start=Math.max(0,Math.min(at-2,parts.length-4))
        text.replaceChildren(title('部件顺序'),...parts.slice(start,start+4).map((m,j)=>row(m.name,numeric(m.last-m.first)+' 面',j+start===at)))
      }
      if(detailKey!==key){panels();panels=null}
      info.querySelector('b').textContent=numeric(step)+' 面'
    }else if(stage===7){
      source=engine;label='建造完成';value=name;amount=100+'%';ratio=1
      caption=numeric(total)+' 个三角面  ·  '+numeric(ship.construction.spans.length)+' 次写入'
      hint='拖动旋转 · 滚轮缩放'
      note='建模耗时包含型线推断。'+(log?.cached?'结构设计来自上次缓存。':log?.mode==='plan'?'此船按图纸重建。':'模型加载和单船设计分别计时。')+(log?.locked?' 本次使用了部件锁定。':'')
      panels=()=>{
        info.replaceChildren(...stats(p),row('三角面',numeric(total),true))
        const timings=[]
        if(log?.load>=1&&!log.cached)timings.push(row('模型加载',duration(log.load)))
        if(log?.read!=null)timings.push(row('设计',log.cached?'使用缓存':duration(log.read)))
        timings.push(row('型线 · '+(log?.backend??ship.stats.backend),duration(log?.loft??ship.stats.ms)),
          row(log?.build!=null?'单船建模':'本次重建',duration(log?.build??ship.stats.build)))
        text.replaceChildren(title('实测耗时'),...timings,swatches(ship.group))
      }
    }
    if(detailKey!==key){panels?.();detailKey=key}
    put('flowSource',source);put('flowLabel',label);put('flowValue',value)
    put('flowAmount',amount);put('flowDetail',caption);put('flowHint',hint);put('flowNote',note)
    $('flowFill').style.width=Math.min(100,Math.max(0,ratio*100))+'%'
    $('flowPrecision').hidden=!mesh||active
    $('flowMinus').disabled=n<=1;$('flowPlus').disabled=n>=total
    const liveText=stage===1&&event?name+'  ·  '+label+'  /  '+value:report||'读取生成要求…'
    put('flowTiming',active?(failed?'Qwen 未就绪，使用轻量模型':liveText):
      (log?.fallback?'Qwen 未就绪，已使用轻量模型  ·  ':'')+(elapsed?'本批实测 '+duration(elapsed)+'  ·  ':'')+'按生成顺序回放，时长不代表实际耗时')
  }
  return {reset,update}
}
