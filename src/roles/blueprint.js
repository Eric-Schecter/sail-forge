// Schematic visualization of accepted categorical outputs. It is labelled as
// a diagram, uses no future choices and is retired as soon as lofting begins.
import {describeValue} from './trace-data.js'
import {mark} from './cloth.js'
import {forms} from './schema.js'

const tau=Math.PI*2
const cyan='#86deed',paper='#d2e9eb',gold='#f6c675',faint='#729aaa83'
function stroke(c,points,color=cyan,thickness=1,dashed=false,fill){
  c.beginPath()
  for(const p of points)c.lineTo(...p)
  if(fill){c.closePath();c.fillStyle=fill;c.fill()}
  c.lineWidth=thickness;c.strokeStyle=color
  if(dashed)c.setLineDash([4,5])
  c.stroke();if(dashed)c.setLineDash([])
}
function words(c,text,x,y,size=13,color=paper,align='center',weight=400){
  c.fillStyle=color;c.font=weight+' '+size+'px "Microsoft YaHei UI","PingFang SC",sans-serif'
  c.textAlign=align;c.textBaseline='middle';c.fillText(text,x,y)
}
function ring(c,x,y,r,col){
  c.strokeStyle=col;c.beginPath();c.arc(x,y,r,0,tau);c.stroke()
}
export function scaleCanvas(c,w,h,clear=true){
  const ratio=Math.min(2,window.devicePixelRatio>1?window.devicePixelRatio:1.55,Math.sqrt(3000000/Math.max(1,w*h)))
  const x=Math.max(1,Math.round(w*ratio)),y=Math.max(1,Math.round(h*ratio))
  if(c.canvas.width!==x||c.canvas.height!==y){c.canvas.width=x;c.canvas.height=y}
  c.setTransform(x/w,0,0,y/h,0,0)
  if(clear)c.clearRect(0,0,w,h)
}
export function compass(c,w,h,text,bytes){
  const x=w/2,y=h*.46,r=Math.min(w*.28,h*.297,154),size=w<520?12:15
  c.save()
  for(const a of [.96,1,1.15])ring(c,x,y,r*a,'#92b7c847')
  for(let i=0;i<120;i++){
    const a=i*tau/120-Math.PI/2
    const at=t=>[x+r*t*Math.cos(a),y+r*t*Math.sin(a)]
    stroke(c,[at(i%10===0?.89:.95),at(1.03)],bytes&&i<120*bytes[0]/bytes[1]?gold:'#93b4be89',i%10?1:2)
  }
  for(const dir of [-1,1]){
    stroke(c,[[x+dir*r*.87,y],[x+dir*r*1.24,y]],gold)
    stroke(c,[[x,y+dir*r*.86],[x,y+dir*r*1.2]],gold)
  }
  if(bytes){
    words(c,Math.min(100,Math.round(100*bytes[0]/bytes[1]))+'%',x,y-8,Math.round(r*.37),gold,'center',500)
    words(c,bytes[0]+' / '+bytes[1]+' MB',x,y+size*1.7,size-1)
  }else{
    c.save();c.translate(x,y)
    for(let i=0;i<8;i++){
      const len=i%2?r*.39:r*.69
      stroke(c,[[0,-len],[r*.087,-r*.077],[0,0],[-r*.087,-r*.077]],i%2?cyan:gold,1,false,i%2?'#7edbde2b':'#e5bc7047')
      c.rotate(Math.PI/4)
    }
    c.restore();c.fillStyle='#112636';c.beginPath();c.arc(x,y,r*.107,0,tau);c.fill();ring(c,x,y,r*.107,gold)
  }
  words(c,text,x,y+r*1.36,size+1,paper)
  c.restore()
}
// Older drawings have no sampler log. Read their dimensions and rigs only
// once their corresponding drawing fields have been reached. The generic
// image reader provides ten Chinese fields, never fabricate rig predictions.
export function schematic(events,plan,mode){
  const p=Object.fromEntries(events.map(e=>[e.key,e.value]))
  if(mode==='reader'&&p.大小){
    p.size=p.大小[0]
    p.beam={细长:'窄',适中:'中',宽大:'宽'}[p.船身]
    if(p.船身)p.stem='直'
    p.stern=p.船尾?.[0]
    p.count=p.桅杆?.replace('单','一').replace('双','二')[0]
    if(p.主帆&&p.主帆!=='混合帆')for(let i=0;i<5;i++)p['s'+i]=({三角帆:'角',纵帆:'斜',横帆:'横',中式硬帆:'硬'})[p.主帆]
    p.cloth=p.帆布?.[0];p.paint=p.船身颜色?.[0];p.guns=p.武装?.[0]
    p.detail=p.装饰?.[0]
  }else if(mode==='plan'&&p.尺寸){
    p.size=plan.length<31?'小':plan.length<44?'中':plan.length<55?'大':'巨'
    p.stem=plan.hull.entry<-32?'尖':plan.hull.entry>32?'圆':'直'
    p.stern=plan.deck.raised>16?'高':plan.deck.raised>6?'中':'低'
    p.aft=plan.deck.aft<18?'短':plan.deck.aft<25?'中':'长'
    if(p.帆装){
      p.count='零一二三四五'[plan.rig.masts.length]
      p.jib='无单双'[plan.rig.jib]||'无'
      p.sprit=plan.rig.sprit
    }
    if(p.武装)p.guns='无单双三'[plan.deck.guns]
    if(p.舷色){
      p.edge='素线菱条'[plan.paint.border]
      p.symbol='素星日锚翼月花盾'[plan.paint.emblem]
    }
    for(const [i,m] of plan.rig.masts.entries()){
      if(p['尾起第 '+(i+1)+' 桅']===forms[m.sail]){
        p['s'+i]=m.sail.startsWith('square')?'零一二三四'[+m.sail.at(-1)]:({gaff:'斜',lateen:'角',lug:'硬',bare:'裸'})[m.sail]
      }
    }
  }
  return p
}
export function draft(c,w,h,events,plan,mode){
  if(!events.length)return compass(c,w,h,'等待模型输出')
  const p=schematic(events,plan,mode)
  const last=events.at(-1).key
  if(!p.size)return compass(c,w,h,events.at(-1).key+'  ·  '+events.at(-1).value)
  const scale=Math.min(w/880,h/568)
  const count=Math.max(0,'零一二三四五'.indexOf(p.count))
  c.save();c.translate(w*.5,h*.5);c.scale(scale,scale)
  const line=(pts,key,fill)=>stroke(c,pts,last===key?gold:cyan,last===key?2.6:1.45,false,fill)
  const dim=(x,l,y,title)=>{
    for(const a of [x,l]){
      stroke(c,[[a-4,y+5],[a+4,y-5]],faint)
      stroke(c,[[a,y-17],[a,y+8]],faint)
    }
    stroke(c,[[x,y],[l,y]],faint)
    words(c,title,(x+l)/2,y+21,15)
  }
  const fromPlan=mode==='plan'
  const length=fromPlan?Math.min(631,430+3.2*plan.length):({小:465,中:528,大:583,巨:634})[p.size]||550
  const a=-length/2-36,b=a+length,y=114
  dim(a,b,225,p.尺寸||describeValue('size',p.size)+(p.beam?'   /   '+describeValue('beam',p.beam)+'船体':''))
  stroke(c,[[-400,163],[401,163]],'#82bfd173',1,true)
  for(const t of [a,b])stroke(c,[[t,42],[t,216]],faint,1,true)
  if(p.stem){
    const high=({低:5,中:0,高:-15})[p.free]||0
    const d=p.stem==='尖'?86:p.stem==='圆'?24:46
    const sheer=x=>y+high+11*Math.sin(x*Math.PI)-(p.stem==='翘'?20:6)*x
    const shell=Array.from({length:61},(_,i)=>[a+length*i/60,sheer(i/60)])
    shell.push([b-d*.29,159],[b-d*.75,188],[b-d,194],[a+57,194],[a+20,177],[a,148])
    line(shell,p.free?'free':'stem','#5cc7da22')
    if(p.paint||p.舷色){
      const rail=({红:'#dc7874',蓝:'#6998ea',黑:'#9c9fa2',青:'#50c8bf',绿:'#70ca88',紫:'#bd96ea',木:'#d8945e',白:'#fff4cd'})[p.paint]||p.舷色
      stroke(c,Array.from({length:61},(_,i)=>[a+length*i/60,sheer(i/60)+4]),rail,4)
    }
    for(const v of [.29,.58,.85]){
      stroke(c,Array.from({length:51},(_,i)=>{
        const u=i/50
        return [a+length*u+v*(27-(27+d*.68)*u),sheer(u)*(1-v)+v*189]
      }),'#93d8e669')
    }
    if(p.stern){
      const top=y+high-({低:10,中:24,高:37,峻:51})[p.stern],end=a+length*({短:.15,中:.23,长:.31}[p.aft]||.21)
      line([[a,y+high],[a,top],[end,top+5],[end,sheer((end-a)/length)]],p.aft?'aft':'stern','#5cc7da30')
      if(p.house&&p.house!=='露'){
        const stop=a+(end-a)*.73
        line([[a,top],[a,top-20],[stop,top-20],[stop,top+2]],'house','#59c4da21')
        line([[a-7,top-21],[(a+stop)/2,top-(p.house==='塔'?35:26)],[stop+5,top-21]],'house')
      }
      if(p.lights){
        for(let row=0;row<(p.lights==='双'?2:1);row++)for(let x=a+6;x<end-6;x+=12){
          c.strokeStyle=gold;c.strokeRect(x,top+4+row*9,6,6)
        }
      }
      if(p.walk&&p.walk!=='无')line([[a-(p.walk==='深'?20:10),top+9],[a,top+9]],'walk')
      if(p.crest)line([[a,top],[a-5,top-({低:8,中:15,高:25})[p.crest]],[a+3,top-7]],'crest')
      if(p.wings)line([[a,top-4],[a+7,top-({平:6,翘:15,耸:24})[p.wings]],[a+16,top+1]],'wings')
    }
    if(p.fore&&p.fore!=='平'){
      const top=y+high-(p.fore==='高'?21:11)
      line([[b-length*.17,sheer(.83)],[b-length*.17,top],[b,top-6],[b,sheer(1)]],'fore','#59c4da21')
    }
    if(p.guns&&p.guns!=='无'){
      const n=Math.round(length/40)
        const rows=p.guns==='三'?3:p.guns==='双'?2:1
        for(let i=0;i<n;i++)for(let j=0;j<rows;j++){
        const t=.08+.78*i/(n-1)+j*.024
          c.fillStyle=last==='guns'?gold:paper;c.fillRect(a+length*t,sheer(t)+10+j*(rows===3?9:14),8,6)
      }
    }
    if(p.beak&&p.beak!=='短')line([[b-19,154],[b+16,131],[b+38,106],[b+26,107]],'beak')
    if(p.detail&&!['简','朴'].includes(p.detail)){
      for(let i=1;i<36;i++)ring(c,a+length*i/36,sheer(i/36)+4,p.detail==='繁'?2:1.1,gold)
    }
    if(count){
      const low=count===2?.28:.145,high=count===2?.70:.806
      const mast=Array.from({length:count},(_,i)=>{
        const u=fromPlan?plan.rig.masts[i].x/100:count===1?.47:low+(high-low)*i/(count-1)
        const x=a+length*u,foot=sheer(u)
        const peak=foot-(fromPlan?Math.min(340,plan.rig.masts[i].h*3):({矮:250,中:301,高:344}[p.height]||285)*(1-.56*Math.abs(.46-u)))
        return {x,peak,foot}
      })
      const sprit=[b+109,y+high-63]
      line([[b-28,y+high-6],sprit],'jib')
      stroke(c,[[a,y+high-18],...mast.map(({x,peak})=>[x,peak]),sprit],faint,1,true)
      for(const [i,{x,peak,foot}] of mast.entries()){
        const k='s'+i,style=p[k]
        line([[x,foot],[x,peak]],p.height?'height':'count')
        ring(c,x,peak,3.5,gold)
        const half=Math.min(length/(2*count+1.08),90)*({窄:.81,中:.94,阔:1.03}[p.span]||.91)
        if(!style||style==='裸')continue
        const fill=p.帆色?p.帆色+'79':p.cloth?({米:'#efd19350',红:'#ef756377',灰:'#c4caca55',墨:'#29384799',黑:'#29384799',白:'#fbf2ce55',青:'#4ae1d369',绿:'#4edda865',金:'#f7c65b79',黄:'#f7c65b79',紫:'#cc8ed774',蓝:'#537ddda0'})[p.cloth]||'#8ac2d041':'#7fc5d126'
        if(style==='角'){
          line([[x+half,foot-40],[x-half,peak+20],[x-half*.76,foot-28]],k,fill)
        }else if(style==='斜'||style==='硬'){
          const ack=style==='硬',l=x-1.42*half
          line([[l,peak+15],[x-2,peak+48],[x-2,foot-39],[l,foot-47]],k,fill)
          if(ack)for(let j=1;j<7;j++)stroke(c,[[l,peak+15+(foot-peak-62)*j/7],[x-2,peak+48+(foot-peak-87)*j/7]],cyan)
        }else{
          const n=Math.max(1,'零一二三四'.indexOf(style))
          for(let j=0;j<n;j++){
            const t=peak+21+j*(foot-peak-56)/n,base=t+(foot-peak-56)/n-9,r=half*(.54+.44*(j+1)/n)
            line([[x-r,t],[x+r,t],[x+r*1.1,base],[x,base-5],[x-r*1.1,base]],k,fill)
            if(p.edge&&p.edge!=='素'){
              stroke(c,[[x-r*1.08,base-4],[x,base-9],[x+r*1.08,base-4]],gold,p.edge==='线'?1:2,p.edge==='菱')
              if(p.edge==='条')for(const s of [-1,1])for(const f of [.58,.81])stroke(c,[[x+r*s*f,t],[x+r*s*f*1.09,base-6]],'#ffd58173',r*.13)
            }
            stroke(c,[[x-r-6,t],[x+r+6,t]],paper,1.65)
            for(let z=-2;z<=2;z++)stroke(c,[[x+z*r/3,t],[x+z*r*.357,base-4]],'#87d7e03d',.8)
            const emblem='素星日锚翼月花盾'.indexOf(p.symbol)
            if(emblem>0&&j===n-1&&peak===Math.min(...mast.map(m=>m.peak))){
              const size=Math.min(r*1.74,(base-t)*1.25,98)
              c.save();c.translate(x-size/2,(t+base-size)/2-2);c.scale(size/768,size/768)
              mark(c,{emblem,sail:'#112636',gilt:gold},paper,gold)
              c.restore()
            }
          }
        }
      }
      if(p.jib==='双'||p.jib==='单'){
        const {x,peak,foot}=mast.at(-1)
        const n=p.jib==='双'?2:1
        for(let i=0;i<n;i++){
          const start=x+(sprit[0]-x)*i/n+Math.min(68,Math.min(length/(2*count+1.08),90)*.79),stop=x+(sprit[0]-x)*(i+1)/n
          line([[start,peak+47+i*48],[start,foot-35],[stop,sprit[1]]],'jib','#78c7d320')
        }
      }
      if(p.jib==='方'||p.sprit)line([[b+11,y-14],[b+81,y-48],[b+89,y+20],[b+10,y+29]],'jib','#78c7d320')
    }
  }
  c.restore()
}
