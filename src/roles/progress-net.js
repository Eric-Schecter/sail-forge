import {fields} from './planning.js'
import {fields as designFields} from './design-fields.js'
import {describeKey,describeValue,numeric} from './trace-data.js'
import {layerNames} from './decoder-view.js'

const captions=['船体','甲板','桅杆','帆装','雕饰','配色','尾廊']
const ranges=[[0,4],[4,9],[9,12],[12,17],[17,20],[20,24],[24,28]]
const stepsOf=(s,name)=>s.steps.map((event,i)=>({event,n:i+1})).filter(x=>x.event.key===name)
const positive=n=>Number.isInteger(n)&&n>0
const buildKeys=['船壳','甲板','装备','桅帆']

// A chronometer measures elapsed request time, never estimated completion.
// The graduated scale counts the ordered fields usable by the loft, including
// explicit user overrides and any dimensions inferred from the reference.
export function designWatch(root){
  const label=root.querySelector('[role=status]'),time=root.querySelector('time')
  const count=root.querySelector('b'),track=root.querySelector('[role=progressbar]')
  const total=designFields.length
  track.setAttribute('aria-valuemax',total)
  const ticks=designFields.map(()=>track.appendChild(document.createElement('i')))
  let start,timer
  function tick(){
    const seconds=(performance.now()-start)/1000
    time.textContent=seconds.toFixed(1)+' s'
    if(track.hidden)root.style.setProperty('--needle',seconds*36+'deg')
  }
  return (phase,key)=>{
    if(phase==='end'){
      clearInterval(timer)
      root.hidden=true
      return
    }
    root.dataset.phase=phase
    if(phase==='request'){
      clearInterval(timer)
      start=performance.now()
      count.textContent=''
      label.textContent='等待 AI'
      track.hidden=true
      track.removeAttribute('aria-valuenow')
      for(const tick of ticks)tick.classList.remove('ready')
      root.hidden=false
      tick()
      timer=setInterval(tick,100)
    }else if(phase==='reply'){
      label.textContent='接收图纸'
    }else if(phase==='field'){
      const n=designFields.indexOf(key)+1
      if(!n)return
      if(track.hidden)label.textContent='图纸参数'
      track.hidden=false
      ticks[n-1].classList.add('ready')
      track.setAttribute('aria-valuenow',n)
      count.textContent=n+' / '+total
    }
  }
}
const node=(label,stage,n,current=false,extra={})=>({label,stage,n,current,...extra})

// A navigation graph, not model weights. In particular, never consult a
// later choice to decide how many masts or tier branches to draw.
function designColumns(s){
  const selected=s.stage==='design'?s.n:Infinity
  const accepted=n=>n<selected||n===selected&&s.phase==='draw'
  const design=(key,x,extra={})=>{
    let label=describeKey(key)
    if(extra.tier)label+=' · 帆层'
    if(x&&accepted(x.n))label+=' · '+describeValue(key,x.event.value)
    return node(label,'design',x?.n,!!x&&x.n===selected,extra)
  }
  if(s.mode!=='light'&&s.mode!=='qwen'){
    if(!s.steps.length)return [{label:s.mode==='reader'?'识图':'图纸',nodes:[design('设计参数')]}]
    const names=s.mode==='reader'?['用途','船型','帆装','配色','装备']:['图纸','尺度','帆装','配色']
    const columns=[]
    s.steps.forEach((event,i)=>{
      const k=s.mode==='reader'?(/用途/.test(event.key)?0:/大小|船身$|船尾/.test(event.key)?1:
        /桅杆|主帆/.test(event.key)?2:/帆布|颜色/.test(event.key)?3:4):
        /船型/.test(event.key)?0:/尺寸/.test(event.key)?1:/帆色|舷色/.test(event.key)?3:2
      let col=columns.at(-1)
      if(!col||col.label!==names[k])columns.push(col={label:names[k],nodes:[]})
      col.nodes.push(design(event.key,{event,n:i+1}))
    })
    return columns
  }
  const count=stepsOf(s,'count')[0]
  const masts=count&&accepted(count.n)?'零一二三四五'.indexOf(count.event.value):-1
  const columns=ranges.map(([start,end],i)=>{
    const nodes=[]
    for(const [key] of fields.slice(start,end)){
      const [first,second]=stepsOf(s,key)
      if(i===3){
        if(masts<0){nodes.push(design('待定桅位'));break}
        if(+key[1]>=masts)break
      }
      nodes.push(design(key,first))
      if(first&&accepted(first.n)&&first.event.value==='横')nodes.push(design(key,second,{tier:true}))
    }
    return {label:captions[i],nodes}
  })
  return columns.filter(c=>c.nodes.length)
}
export function progressLayers(s){
  const {stage,n,live}=s
  const loading=stage==='design'&&!s.n&&!s.cache
  const columns=[{label:s.cache?'复用':'读入',nodes:[node(s.report||'输入要求','input',undefined,loading)]}]
  if(!s.cache||s.steps.length)columns.push(...designColumns(s))
  else columns.push({label:'设计',nodes:[node('沿用已缓存的设计','design',undefined,stage==='design')]})
  let at=0
  const decode=layerNames.map((label,i)=>{
    const start=at+1
    at+=s.net?.layers[i].length||0
    return node(label,'network',start,stage==='network'&&(live||n>=start&&n<=at))
  })
  columns.push({label:'解码',nodes:decode})
  columns.push({label:'型线',nodes:Array.from({length:5},(_,i)=>{
    const lo=1+i*13,hi=lo+12
    return node('第 '+lo+'–'+hi+' 条剖面','loft',hi,stage==='loft'&&(live||n>=lo&&n<=hi))
  })})
  const mesh=buildKeys.flatMap((label,i)=>{
    const lo=i?s.stops?.[i-1]||0:0,hi=s.stops?.[i]
    if(!live&&hi<=lo)return []
    return [node(label+(hi?' · 至第 '+numeric(hi)+' 面':''),'build',hi,stage==='build'&&(live?s.part===i:n>lo&&n<=hi))]
  })
  columns.push({label:'建造',nodes:mesh},{label:'成品',nodes:[node('成品模型','ship',1,stage==='ship')]})
  const flat=columns.flatMap(c=>c.nodes)
  const focus=flat.findIndex(d=>d.current)
  for(const [i,d] of flat.entries()){
    d.state=d.current?'now':i<focus?'done':'pending'
    d.enabled=!live&&positive(d.n)
  }
  return columns
}

const namespace='http://www.w3.org/2000/svg'
function svgEl(name,attributes,parent){
  const element=document.createElementNS(namespace,name)
  for(const [key,value] of Object.entries(attributes))element.setAttribute(key,value)
  parent.append(element)
  return element
}

// Each bar is the measured number of bytes read from one model file.
export function loadNet(host){
  let pending=0,transfer,rows,heading,meter
  function create(){
    const header=document.createElement('div')
    heading=document.createElement('strong')
    meter=document.createElement('output')
    header.append(heading,meter)
    const graph=document.createElementNS(namespace,'svg')
    graph.setAttribute('viewBox','0 0 480 142')
    graph.setAttribute('role','img')
    graph.setAttribute('aria-label','四个模型主文件实际读取的字节比例')
    rows=['分词器','词嵌入','视觉编码','语言解码'].map((label,i)=>{
      const y=20+i*34
      svgEl('text',{x:3,y:y+5},graph).textContent=label
      svgEl('rect',{x:99,y:y-4,width:300,height:8,rx:2,fill:'#294657'},graph)
      const bars=Array.from({length:12},(_,j)=>svgEl('rect',{x:99+25*j,y:y-4,width:0,height:8,class:'unit'},graph))
      const amount=svgEl('text',{x:478,y:y+5,'text-anchor':'end',class:'loadValue'},graph)
      return {bars,amount}
    })
    const hint=document.createElement('div')
    hint.textContent='按文件实际读取字节计算'
    host.replaceChildren(header,graph,hint)
  }
  function draw(){
    pending=0
    if(!rows)create()
    const {files,sizes,phase}=transfer
    const sum=a=>a.reduce((s,n)=>s+n,0)
    const total=sum(files)
    host.hidden=false
    host.dataset.phase=phase
    host.dataset.bytes=total
    heading.textContent='Qwen 3.5 · '+({engine:'启动引擎',read:'读取模型',setup:'初始化',ready:'已就绪'})[phase]
    meter.textContent=(total/1e6).toFixed(1)+' / '+(sum(sizes)/1e6).toFixed(1)+' MB'
    for(const [i,{bars,amount}] of rows.entries()){
      const p=files[i]/sizes[i]
      amount.textContent=Math.floor(p*100)+'%'
      for(const [j,bar] of bars.entries()){
        const fraction=Math.min(1,Math.max(0,p*12-j))
        bar.setAttribute('width',25*fraction)
        bar.setAttribute('class','unit '+(fraction===1?'done':fraction?'now':'pending'))
      }
    }
  }
  return {
    update(event){
      transfer=event
      if(!pending)pending=requestAnimationFrame(draw)
    },
    clear(){
      if(pending)cancelAnimationFrame(pending)
      pending=0;host.hidden=true;transfer=null
    }
  }
}
function place(columns,width,height){
  const gap=width/columns.length
  for(const [i,column] of columns.entries()){
    const rows=column.nodes.filter(n=>!n.tier).length
    const step=Math.min(13,(height-18)/Math.max(1,rows-1))
    let row=-1
    for(const [j,d] of column.nodes.entries()){
      if(!d.tier)row++
      const side=d.tier?1:column.nodes[j+1]?.tier?-1:0
      d.x=(i+.5)*gap+side*Math.min(9,gap*.18)
      d.y=height*.5+step*(row-(rows-1)*.5)
      d.row=row
    }
  }
}
// The optional navigation chart marks real milestones only. Workflow
// adjacency does not imply any neural connection.
export function progressNet(host,jump){
  let current,columns,paintedWidth,paintedHeight
  const title=document.getElementById('routeTitle'),status=document.getElementById('routeHint')
  const svg=svgEl('svg',{class:'routeGraph','aria-hidden':true},host)
  const labels=document.createElement('div')
  labels.className='routeLabels'
  const detail=document.createElement('output')
  detail.className='routeTip';detail.hidden=true
  host.append(labels,detail)
  function paint(s){
    if(!s)return
    current=s
    columns=progressLayers(s)
    const width=host.clientWidth,height=svg.clientHeight
    if(!width||!height)return
    paintedWidth=width;paintedHeight=height
    place(columns,width,height)
    const active=columns.find(c=>c.nodes.some(d=>d.current))
    const sub=active?.nodes.find(n=>n.current)
    title.textContent=s.live?s.cache?'设计缓存':'实时进度':'进度回看'
    status.textContent=s.live?'第 '+(s.index+1)+' / '+s.total+' 艘':s.stage==='design'?'设计 '+s.n+' / '+s.steps.length:active?.label||'推演'
    host.dataset.focus=active?.label||''
    host.dataset.phase=s.stage
    host.dataset.number=s.n
    host.setAttribute('aria-label','工序进度 · '+(sub?.label||'准备中'))
    detail.hidden=true
    svg.replaceChildren();labels.replaceChildren()
    svg.setAttribute('viewBox','0 0 '+width+' '+height)
    const r=width<480?2.65:3.55
    for(const [i,col] of columns.entries()){
      const target=col.nodes.find(d=>d.current)||col.nodes[0]
      const go=document.createElement('button')
      go.textContent=col.label;go.type='button'
      go.dataset.group=col.label
      if(target.stage!=='design'||i===1)go.dataset.stage=target.stage
      go.disabled=!target.enabled
      go.setAttribute('aria-pressed',String(col===active))
      go.title=col.label+' · '+col.nodes.map(n=>n.label).join(' / ')
      go.className=col===active?'now':col.nodes[0]?.state||'pending'
      go.onclick=()=>jump(target.stage,target.stage==='design'?col.nodes[0]?.n:undefined)
      labels.append(go)
      for(const d of col.nodes){
        const coord={cx:d.x,cy:d.y}
        svgEl('circle',{...coord,r:d.current?r+1:r,class:'unit '+d.state},svg)
      }
    }
    for(const d of columns.flatMap(c=>c.nodes)){
      const hit=svgEl('circle',{cx:d.x,cy:d.y,r:Math.min(8,width/columns.length*.38),class:'routeHit',
        'data-state':d.state,'data-step':d.n??0,'data-lane':d.stage},svg)
      if(d.enabled){
        hit.classList.add('enabled')
        hit.onclick=()=>jump(d.stage,d.n)
      }
      hit.onpointerenter=()=>{
        detail.textContent=d.label;detail.hidden=false
        const half=detail.offsetWidth*.5
        detail.style.left=Math.max(half,Math.min(width-half,d.x))+'px'
        detail.style.top=d.y-12+'px'
      }
      hit.onpointerleave=()=>detail.hidden=true
    }
  }
  const observer=new ResizeObserver(()=>{
    if(current&&(paintedWidth!==host.clientWidth||paintedHeight!==svg.clientHeight))paint(current)
  })
  observer.observe(host)
  return {paint,clear(){current=columns=null;detail.hidden=true;labels.replaceChildren();svg.replaceChildren()},
    summary(){return columns?.map(c=>({label:c.label,nodes:c.nodes.map(({state,n,stage,label})=>({state,n,stage,label}))}))}}
}
