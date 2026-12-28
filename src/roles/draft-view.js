import {Vector3,OrthographicCamera} from 'three'
import {describeKey,describeValue} from './trace-data.js'

// The focus changes only when the program enters a new area of the ship.
// A hand gesture keeps its own heading. No time-based growth or artificial
// interpolation of the model's decisions happens here.
function closeUp(model,w,h){
  if(!model.inset||w<680||h<305||w/h<1.26)return
  const {box,group,triangles}=model.inset
  const size=box.getSize(new Vector3()),center=box.getCenter(new Vector3())
  const extent=Math.max(size.y+size.x*.19,size.z+size.x*.27)*.58
  const camera=new OrthographicCamera(-extent,extent,extent,-extent,.1,800)
  camera.position.copy(center).add(new Vector3(-64,7.8,11.5))
  camera.lookAt(center);camera.updateMatrixWorld()
  const side=Math.floor(Math.min(w*.292,h*.57,420))
  return {x:w-side-Math.round(w*.04),y:Math.round((h-side)/2),w:side,h:side,group,camera,triangles}
}
export function frameDraft(model,camera,orbit,manual,w,h){
  const {box,rigged,sternView,keelOnly}=model
  const inset=closeUp(model,w,h)
  if(inset)w=inset.x-24
  const yaw=(sternView?-56:rigged?29:-28)*Math.PI/180
  const pitch=(rigged?11:21)*Math.PI/180
  const dir=manual?camera.position.clone().sub(orbit.target).normalize():
    new Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
  const aspect=w/h
  const center=box.getCenter(new Vector3())
  const size=box.getSize(new Vector3())
  let x=size.x*Math.cos(yaw)+size.z*Math.abs(Math.sin(yaw))
  let y=size.y*Math.cos(pitch)+(size.x*Math.abs(Math.sin(yaw))+size.z*Math.cos(yaw))*Math.sin(pitch)
  if(manual)x=Math.max(x,size.x)
  if(keelOnly)y=Math.max(y,16)
  const half=(rigged?.522:.565)*Math.max(x/aspect,y)
  Object.assign(camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half})
  camera.position.copy(center).addScaledVector(dir,128)
  orbit.target.copy(center);orbit.update()
  camera.updateProjectionMatrix();camera.updateMatrixWorld()
  return {w,h,inset}
}
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const gold='#ffd08a'
export function labelDraft(c,{w,h,inset},model,camera,event){
  const screen=p=>{
    const v=p.clone().project(camera)
    return [(v.x+1)*w/2,(1-v.y)*h/2]
  }
  const line=(color,...points)=>{
    c.beginPath()
    for(const [x,y] of points)c.lineTo(x,y)
    c.strokeStyle=color;c.stroke()
  }
  const ring=(x,y,size,fill)=>{
    c.beginPath();c.arc(x,y,size,0,Math.PI*2)
    if(fill){c.fillStyle=fill;c.fill()}
    else{c.strokeStyle=gold;c.stroke()}
  }
  c.save()
  c.lineWidth=1.35
  if(inset){
    const {x,y,w,h}=inset
    c.strokeStyle='#8dd9e55c';c.lineWidth=1
    c.beginPath();c.roundRect(x,y,w,h,9);c.stroke()
    c.textAlign='center';c.textBaseline='middle'
    c.fillStyle='#b8e3eb';c.font='13px "Microsoft YaHei UI", sans-serif'
    c.fillText('船尾局部',x+w*.5,y-21)
    c.fillStyle=gold;c.font='15px "Microsoft YaHei UI", sans-serif'
    c.fillText(describeKey(event.key)+'   ·   '+describeValue(event.key,event.value),x+w*.5,y+h+24)
  }
  c.setLineDash([5,5])
  for(const [a,b] of model.guides)line(gold,screen(a),screen(b))
  c.setLineDash([])
  if(model.anchor&&event&&!inset){
    const [x,y]=screen(model.anchor)
    if(x>0&&x<w&&y>0&&y<h){
      const short=w<540||h<275
      if(w>288&&h>142){
        const title=(short?'':describeKey(event.key)+'   ·   ')+describeValue(event.key,event.value)
        c.font=(short?'12':'14')+'px "Microsoft YaHei UI", sans-serif'
        const width=c.measureText(title).width+22,height=short?26:32
        const side=x<w*.46?-1:1
        const away=model.rigged?Math.min(.28*w,h*.49):Math.min(.31*w,h*.59)
        const left=clamp(w/2+side*away-(side<0?width:0),12,w-width-12)
        const up=y>h*.32
        const ty=model.rigged?clamp(y+(up?-1:1)*Math.min(h*.13,136),height/2+12,h-height/2-12):
          clamp(h*(model.key==='stem'? .81 : .112),height/2+12,h-height/2-12)
        const end=clamp(x,left+9,left+width-9)
        c.lineWidth=1
        line('#ffd584df',[x,y],[end,ty])
        c.beginPath();c.roundRect(left,ty-height/2,width,height,6)
        c.fillStyle='#09202df2';c.fill()
        c.strokeStyle='#f8c5759c';c.stroke()
        c.textBaseline='middle';c.textAlign='center';c.fillStyle=gold
        c.fillText(title,left+width/2,ty+.3)
      }
      c.lineWidth=1.5
      ring(x,y,7,'#0a283d80');ring(x,y,6.5);ring(x,y,2.7,gold)
    }
  }
  c.restore()
}
