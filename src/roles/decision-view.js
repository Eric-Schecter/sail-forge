import {Vector3,Box3} from 'three'
import {percent} from './decision.js'

const gold='#ffd088',light='#e3f5f6',blue='#89cedb',mint='#8cdec8',dim='#a4c0cc'
const radians=angle=>angle*Math.PI/180

// Fixed common scale and camera across all alternatives, including while the
// user rotates. Neither a longer hull nor a taller rig is fitted independently.
export function trialFrame(models,choice,camera,orbit,manual,w,h,phase){
  const {key,changed}=choice,first=models[0]
  const rear=models.every(m=>m.inset)
  const fixed=models.length===1
  const pad=Math.max(6,Math.min(34,Math.round(w*.028)))
  const gap=Math.max(6,Math.min(19,Math.round(w*.014)))
  const width=(w-pad*2-gap*(models.length-1))/models.length
  const narrow=width<210,compact=h<330
  const rowH=Math.min(narrow?23:33,Math.max(16,Math.floor(h*.052)))
  const bands=[]
  if(!fixed){
    if(first.option.qwen!=null)bands.push(['Qwen','qwen',blue])
    if(first.option.structure!=null)bands.push(['结构','structure',mint])
    if(phase==='blend'||changed&&phase!=='score')bands.push([first.option.qwen!=null?'融合':'调温','base','#c1b8ed'])
    if(phase==='batch'||phase==='draw')bands.push(['采样','weight',light])
  }
  if(h<177)bands.splice(0,Math.max(0,bands.length-(phase==='score'&&h>126?2:1)))
  const bottom=h-(compact?10:Math.min(40,h*.058))
  const footer=bottom-(rowH*bands.length)-(compact?9:19)
  const top=compact?14:Math.min(48,h*.07)
  const head=top+(compact?30:narrow?43:56)
  const rectH=Math.max(8,footer-head-(compact?3:18))
  const box=new Box3()
  for(const m of models){
    const b=(rear?m.inset:m).box.clone()
    b.min.multiplyScalar(m.scale);b.max.multiplyScalar(m.scale)
    box.union(b)
  }
  const {rigged,keelOnly}=first
  const [yaw,pitch]=rear?[key==='walk'?-58:-80,10]:
    key==='beam'?[22,67]:key==='count'?[15,46]:
    key==='span'?[48,15]:key==='beak'?[18,8]:key==='detail'?[19,7]:
    key==='stem'?[16,23]:key==='size'?[0,0]:
    ['house','stern','aft'].includes(key)?[-27,23]:
    ['symbol','edge','cloth'].includes(key)?[46,10]:rigged?[30,10]:[-17,18]
  const a=radians(yaw),b=radians(pitch)
  const dir=manual?camera.position.clone().sub(orbit.target).normalize():
    new Vector3(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b))
  const origin=box.getCenter(new Vector3()),size=box.getSize(new Vector3())
  if(first.anchor&&(key==='beak'||key==='detail')){
    const bow=key==='beak'
    const centerY=models.reduce((total,m)=>total+m.anchor.y,0)/models.length
    origin.set(bow?16.3:12.6,centerY-(bow?.3:.4),bow?0:2.25)
    size.set(bow?10:9,8.5,4.5)
  }
  // Basis vectors are shared between the viewports. Project the bounding box
  // into that basis so the same centimetre span takes the same number of pixels.
  const right=new Vector3(dir.z,0,-dir.x).normalize()
  const up=new Vector3().crossVectors(dir,right)
  const extent=v=>Math.abs(v.x)*size.x+Math.abs(v.y)*size.y+Math.abs(v.z)*size.z
  const aspect=width/rectH
  const radius=.545*Math.max(extent(right)/aspect,extent(up),keelOnly?9:0.01)
  camera.position.copy(origin).addScaledVector(dir,128)
  orbit.target.copy(origin)
  orbit.update()
  const slots=models.map((m,i)=>{
    const target=origin.clone().divideScalar(m.scale)
    const cam=camera.clone()
    const r=radius/m.scale
    Object.assign(cam,{top:r,bottom:-r,left:-r*aspect,right:r*aspect})
    cam.position.copy(target).addScaledVector(dir,128)
    cam.lookAt(target);cam.updateProjectionMatrix();cam.updateMatrixWorld()
    return {x:pad+i*(width+gap),y:head,w:width,h:rectH,camera:cam,
      group:(rear?m.inset:m).group,model:m}
  })
  return {slots,bands,top,bottom,footer,rowH,narrow,compact,rear,fixed,phase}
}
export function trialTargets({slots},sx,sy){
  return slots.map(({x,y,w,h,camera,group})=>{
    const X=Math.round(x*sx),Y=Math.round(y*sy)
    return {camera,group,x:X,y:Y,w:Math.max(1,Math.round((x+w)*sx)-X),h:Math.max(1,Math.round((y+h)*sy)-Y)}
  })
}

export function drawTrials(c,frame){
  const {slots,top,bottom,footer,rowH,narrow,compact,bands,rear,fixed,phase}=frame
  const text=(s,x,y,size,col,align='left',mono=false)=>{
    c.font=size+(mono?'px Consolas,monospace':'px "Microsoft YaHei UI","PingFang SC",sans-serif')
    c.textBaseline='middle';c.textAlign=align;c.fillStyle=col
    c.fillText(s,x,y)
  }
  c.save()
  for(const {x,y,w,h,camera,model} of slots){
    const r=model.option,hot=phase==='draw'&&r.selected
    const accent=hot?gold:blue,small=compact||narrow
    const margin=narrow?9:Math.min(24,w*.068),left=x+margin,right=x+w-margin
    const titleY=(y+top)*.5
    c.beginPath();c.roundRect(x+.5,top+.5,w-1,bottom-top-1,small?8:13)
    c.strokeStyle=hot?'#f8cb80c4':'#99d6e448';c.lineWidth=hot?1.55:1;c.stroke()
    c.save();c.clip()
    c.fillStyle=hot?'#efc5720b':'#07233323'
    c.fillRect(x,top,w,y-top)
    c.fillStyle=hot?'#ffd68e99':'#96dbea36';c.fillRect(x,y-1,w,1)
    const value=r.label
    text(value,left,titleY,small?13:Math.min(22,Math.floor(w/14)+2),hot?gold:light)
    const tag=fixed?'指定':hot?'已选':'试装'
    text(tag,right,titleY,small?11:13,hot?gold:dim,'right')
    if(!rear){
      const toScreen=p=>{
        const v=p.clone().project(camera)
        return [x+(v.x+1)*w*.5,y+(1-v.y)*h*.5]
      }
      c.save();c.beginPath();c.rect(x,y,w,h);c.clip()
      c.setLineDash([4,4]);c.lineWidth=1.2;c.strokeStyle=gold
      for(const [a,b] of model.guides){
        c.beginPath();c.moveTo(...toScreen(a));c.lineTo(...toScreen(b));c.stroke()
      }
      c.restore()
      if(model.keelOnly)text('约 '+model.length+' m',x+w/2,y+h*.7,small?12:16,accent,'center')
    }
    if(bands.length){
      const start=footer+(compact?3:9)
      c.fillStyle='#06182563';c.fillRect(x,footer,w,bottom-footer)
      c.fillStyle='#b4e8ee38';c.fillRect(x,footer,w,1)
      for(const [i,[label,k,col]] of bands.entries()){
        const pos=start+(i+.5)*rowH,v=r[k],final=k==='weight'
        const color=final&&hot?gold:col
        const size=small?11:Math.min(15,rowH*.54)
        text(label,left,pos,size,final?color:dim)
        const a=left+(small?37:56),b=right-(small?49:69),track=b-a
        if(track>10){
          c.fillStyle='#86b9c42f';c.fillRect(a,pos-2.5,track,5)
          c.fillStyle=color;c.fillRect(a,pos-2.5,v*track,5)
        }
        text(percent(v),right,pos+.5,size+(small?.8:2),color,'right',true)
      }
    }
    c.restore()
  }
  c.restore()
}
