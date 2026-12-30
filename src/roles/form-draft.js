// A shape study made solely from the sampled prefix. Its numerical hull
// decoder uses the draft dimensions, never the final ship or its geometry.
import {Vector3} from 'three'
import {draftSections} from '../loft/index.js'
import {reshape} from '../design/shape.js'
import {surfaceProgram} from './surface-program.js'
import {trimTones} from './draft-paint.js'

const vec=(...p)=>new Vector3(...p)
const muted=[.36,.78,.8],main=[.67,.98,.94],edge=[1,.79,.33]
const at=(op,i,j)=>{
  const p=op.args[3](i/op.nx,j/op.ny,i,j)
  return p.isVector3?p:p[0]
}
const tone=hex=>hex?[1,3,5].map(i=>.26+.74*parseInt(hex.slice(i,i+2),16)/255):main
export function formDraft(input){
  const {plan,fields:f,manual,key,keelOnly,stationsOnly}=input
  const L=plan.length,s=L/32,buffer=[],layers=new Set()
  const focus=input.via?.key||key
  function line(a,b,channel,major=false,color=major?main:muted){
    if(a.distanceToSquared(b)<1e-11)return
    layers.add(channel)
    const lit=channel===focus
    // -1 is reserved for physical contour segments, even in directed
    // path mode. They never count as neural connections or have arrows.
    const dye=lit&&(channel==='cloth'?input.colors.sail:channel==='paint'?input.colors.trim:null)
    buffer.push(a.x*s,a.y*s,a.z*s,lit?1.57:major?1.03:.72,b.x*s,b.y*s,b.z*s,-1,
      ...(dye?tone(dye):lit?edge:color),(lit||major) ? .98 : .73)
  }
  function curve(n,step,read,...style){
    let a=read(0)
    for(let j=step;j<n+step;j+=step){
      const b=read(Math.min(n,j))
      line(a,b,...style);a=b
    }
  }
  function section(op,i,id,strong=false){
    curve(op.ny,2,j=>at(op,i,j),id,strong)
  }
  function rim(op,j,id,strong=false,color){
    curve(op.nx,2,i=>at(op,i,j),id,strong,color)
  }
  function draw(){
    if(keelOnly){
      line(vec(-16,0,0),vec(16,0,0),'size',true)
      return
    }
    const sections=reshape(draftSections(plan),plan)
    const {skins,ops}=surfaceProgram(plan,sections,false,true)
    const all=manual||!!f.船身
    const breadth=all||f.beam
    const bow=all||f.stem
    const depth=all||f.free
    const tail=all||f.stern
    const trim=trimTones[plan.finish?.trimMaterial]
    const copper=plan.armor==='copper'
    const mid=Math.round(plan.hull.peak*64/100)
    if(breadth){
      line(at(skins[0],mid,18),at(skins[1],mid,18),'beam',true)
      for(const side of skins)rim(side,18,'beam',!depth)
    }
    for(const side of skins){
      if(bow)section(side,64,'stem',true)
      if(tail)section(side,0,'stern',true)
      if(depth){
        rim(side,32,'free',true)
        for(let i=4;i<64;i+=4)section(side,i,i>48?'stem':i<16?'stern':'frame')
        if(f.paint||f.舷色)rim(side,27,'paint',true,tone(input.colors.trim))
      }
    }
    if(depth)rim(skins[1],0,'free',true)
    if(breadth&&!depth)for(const side of skins)section(side,mid,'beam')
    for(const op of ops){
      const {part,name,kind,args,station}=op
      // Follow the outer rims and raised straps of the actual armor belt.
      // Leave each rivet and the hidden plate returns to the solid preview.
      if(depth&&part==='Hull'&&kind==='grid'&&copper&&name==='armor'){
        // Follow the measured sheathing edge on each side and both caps.
        rim(op,op.ny,'free',true,tone('#cf7841'))
        rim(op,0,'free')
      }
      if(depth&&part==='Hull'&&kind==='grid'&&!copper&&name==='steel'){
        if(op.ny===1)rim(op,op.ny,'free')
        else if(op.ny>op.nx)section(op,1,'free')
      }
      if(trim&&depth&&part==='Hull'&&kind==='tube'&&name==='gold'&&op.note==='舷侧护条与金边')
        curve(args[1].length-1,2,i=>args[1][i],'detail',true,tone(trim.gold))
      if(op.deck){
        const first=at(op,0,0),last=at(op,op.nx,0)
        const id=last.x<0?'aft':first.x>0?'fore':'deck'
        if(id==='deck'||!all&&!f[id])continue
        rim(op,0,id,true);rim(op,op.ny,id,true)
        section(op,0,id);section(op,op.nx,id)
      }
      if(part==='Broadside'&&kind==='box'&&name==='black'&&f.guns){
        const [,p,w,h,,r]=args
        const corner=(u,v)=>p.clone().add(vec(u*w*.5*Math.cos(r),v*h*.5,-u*w*.5*Math.sin(r)))
        for(const a of [-1,1]){
          line(corner(-1,a),corner(1,a),'guns',true)
          line(corner(a,-1),corner(a,1),'guns',true)
        }
      }
      if(part==='Masts'&&kind==='rod'&&(name==='spar'||name==='oak')){
        const [,a,b]=args
        if(!stationsOnly)line(a,b,'height',true)
        if(name==='spar'){
          const fix=vec(0,0,sections[Math.round(plan.rig.masts[station].x*.64)].width*plan.beam/(2*s))
          line(a.clone().sub(fix),a.clone().add(fix),'count',true)
        }
      }
      if(part==='Beakhead'&&name==='spar'&&kind==='rod'&&f.jib)line(args[1],args[2],'jib',true)
      if(op.sheet&&!stationsOnly){
        const id=part==='Headsails'||part==='Spritsail'?'jib':'s'+station
        if(!manual&&!f[id])continue
        const tint=tone(input.colors.sail)
        const code=key==='cloth'||key==='span'?key:id
        for(const j of [0,op.ny])rim(op,j,code,true,tint)
        for(const i of [0,op.nx])section(op,i,code,true)
        for(let i=1;i<=4;i++)section(op,Math.round(i*op.nx/5),'cloth')
        for(let i=1;i<=3;i++)rim(op,Math.round(i*op.ny/4),'cloth')
      }
      if(kind==='rod'&&part==='Yards'&&name==='spar'&&args[1].distanceTo(args[2])>1)
        line(args[1],args[2],'span',true)
    }
  }
  draw()
  return {contours:new Float32Array(buffer),layers:[...layers],rigged:!!plan.rig.masts.length,keelOnly,
    box:[[-L*.5,-plan.beam*.66,-plan.beam*.5],[L*.5,.25*L,plan.beam*.5]],anchor:[0,0,0]}
}
