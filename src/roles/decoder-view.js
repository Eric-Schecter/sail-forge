import {decoderWeights} from '../loft/index.js'
import {axes} from '../loft/conditions.js'
import {activationLight,scoreLight,contributionLight} from './signal-light.js'

// The CPU implementation and the WGSL kernel share the same row-major
// parameters, with one bias following each row. Keep only the two largest
// absolute incoming products per neuron for readability. Biases are excluded.
export function connections(vectors,limit=2){
  const weights=decoderWeights(vectors)
  const layers=[vectors.input,...vectors.hidden,vectors.output]
  const links=[[]],rms=[0]
  let offset=0,nonzero=0
  for(let k=1;k<layers.length;k++){
    const prev=layers[k-1]
    let sum=0
    links.push(layers[k].flatMap((_,to)=>{
      const row=prev.map((x,from)=>{
        const weight=weights[offset++]
        const value=x*weight
        if(value)nonzero++
        sum+=weight*weight
        return {from,to,weight,value}
      })
      offset++
      return row.sort((a,b)=>Math.abs(b.value)-Math.abs(a.value)).slice(0,limit)
    }))
    rms.push(Math.sqrt(sum/(prev.length*layers[k].length)))
  }
  return {layers,links,rms,nonzero,full:limit===Infinity}
}
const tones=['#ffca79','#77dee2']
export const layerNames=['条件输入','隐藏层 1','隐藏层 2','控制值输出']
const basic=['卡拉维尔','盖伦','荷兰商船','归一化长宽比','归一化船长']
const shape={peak:'最宽位置',stern:'船尾宽窄',entry:'船首丰满度',waist:'后段丰满度',mid:'干舷高度',
  bow:'船首上翘',tail:'船尾上翘',draft:'吃水深度',round:'舭部圆度',tuck:'舷侧内倾',rake:'艏柱斜度',rocker:'龙骨纵向弧度'}
const seed=Array.from({length:6},(_,i)=>'种子采样 '+(i+1))
const original=[...basic,...seed],extended=[...basic,...axes.map(k=>shape[k]),...seed]
export function nodeName(k,i,inputs=original.length){
  if(k===0)return (inputs===extended.length?extended:original)[i]
  if(k===3)return ['甲板宽','舷弧','吃水','腹宽','饱满度'][Math.floor(i/11)]+' · 控制点 '+(i%11+1)
  return layerNames[k]+' · 节点 '+(i+1)
}
export function decoderView(c,w,h,data,layer){
  const {layers,links}=data
  const dots=[]
  const small=w<630
  const xs=small?[.119,.37,.626,.883]:[.152,.387,.609,.847]
  const vh=Math.min(h*.73,610)
  const y=h*.49
  function at(k,i){
    const n=layers[k].length
    const step=Math.min(vh/(n-1),small?17:31)
    return [w*xs[k],y+step*(i-(n-1)/2)]
  }
  function text(s,x,y,color,size){
    c.fillStyle=color;c.textAlign='center';c.textBaseline='middle'
    c.font='500 '+size+'px Microsoft YaHei UI, sans-serif';c.fillText(s,x,y)
  }
  c.save()
  for(let k=1;k<=layer;k++){
    const edge=links[k]
    for(const link of edge){
      if(!link.value)continue
      const a=at(k-1,link.from),b=at(k,link.to)
      const dx=(b[0]-a[0])*.43
      const v=contributionLight(link.value,data.rms[k])
      c.globalAlpha=v
      c.lineWidth=(small?.6:.95)*(.8+v)
      c.strokeStyle=tones[+(link.value<0)]
      c.beginPath();c.moveTo(...a)
      c.bezierCurveTo(a[0]+dx,a[1],b[0]-dx,b[1],...b)
      c.stroke()
    }
  }
  for(let k=0;k<layers.length;k++){
    const col=layers[k],ready=k<=layer,hi=k===layer,x=w*xs[k]
    c.globalAlpha=1
    text(layerNames[k],x,y-vh*.5-(small?22:35),hi?'#ffcf84':ready?'#d8e8ed':'#829fac',small?11:16)
    text(col.length+' 维',x,y+vh*.5+(small?21:32),ready?'#d3e1e8':'#839eac',small?10:13)
    for(const [i,value] of col.entries()){
      const [cx,cy]=at(k,i)
      const radius=Math.max(1.65,Math.min(k?5.1:8,vh/(col.length-1)*.387))
      c.globalAlpha=1
      c.beginPath();c.arc(cx,cy,radius,0,Math.PI*2)
      c.fillStyle=ready?'#153749':'#1b3645';c.fill()
      c.strokeStyle=ready?'#77aec1':'#5471808c';c.lineWidth=.9;c.stroke()
      if(ready){
        dots.push({x:cx,y:cy,name:nodeName(k,i,layers[0].length),value})
        c.globalAlpha=k===0||k===3?scoreLight(value):activationLight(value)
        c.fillStyle=tones[+(value<0)];if(value)c.fill()
        if(!k&&!small){c.globalAlpha=1;text(value.toFixed(2),cx-43,cy,'#ebeff1',12)}
      }
    }
  }
  c.restore()
  return dots
}
