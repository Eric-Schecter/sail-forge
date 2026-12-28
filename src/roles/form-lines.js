import {Vector3} from 'three'
import {draftSections} from '../loft/index.js'
import {reshape} from '../design/shape.js'
import {record} from './spatial-field.js'
import {surfaceProgram} from './surface-program.js'
import {normalize,clip} from './schema.js'

const sea=[.35,.86,.84],white=[.77,1,.96],gold=[1,.74,.28]
const vec=(...p)=>new Vector3(...p)
const x=vec(1,0,0),y=vec(0,1,0),z=vec(0,0,1)
const at=(op,i,j)=>{
  const p=op.args[3](i/op.nx,j/op.ny,i,j)
  return p.isVector3?p:p[0]
}
const metre=(v,scale)=>v.clone().multiplyScalar(scale)

// Build a sparse working drawing with the shipwright's actual hull and
// rig equations. No mesh interpolation. The small CPU decoder is used only
// for responsive drag feedback. Release runs the normal GPU path.
export function shapeLines(plan,program,rigged,focus){
  const {length:L,beam:B}=plan,scale=L/32
  const buffer=[],handles=[]
  const draw=(a,b,color=sea,w=.75,alpha=.86)=>{
    if(a.distanceToSquared(b)>1e-12)buffer.push(...record(metre(a,scale),w,metre(b,scale),0,color,alpha))
  }
  function line(n,step,f,...style){
    let a=f(0)
    for(let j=step;j<n+step;j+=step){
      const b=f(Math.min(n,j))
      draw(a,b,...style);a=b
    }
  }
  function handle(id,title,position,first,second,change){
    handles.push({id,title,p:metre(position,scale),first,second,change})
  }
  const h=program.skins[1],deck=(i,j=32)=>at(h,i,j)
  const bias=focus&&['stern','keel','beam','bow'].includes(focus)
  for(const op of program.skins){
    for(let i=0;i<=64;i+=4){
      const active=bias&&(focus==='stern'?i<24:focus==='bow'?i>40:focus==='beam'?i%8===0:false)
      line(32,2,j=>at(op,i,j),active?gold:sea,active?1.06:.72,active?.99:.8)
    }
    for(const j of [0,8,16,24,32]){
      const active=bias&&(focus==='keel'?j===0:focus==='beam'?j===16:j===32)
      line(64,1,i=>at(op,i,j),active?gold:j===32?white:sea,active||j===32?1.32:.68,j%32?.63:1)
    }
  }
  handle('stern','船尾高度',deck(0),y,null,(p,v)=>{p.hull.tail+=v/(.0022*B)})
  handle('bow','船长与船首高度',deck(64),x,y,(p,u,v)=>{p.length+=2*u;p.hull.bow+=v/(.00185*B)})
  handle('keel','吃水',deck(32,0),y,null,(p,v)=>{p.hull.draft-=v/(B*.00182)})
  const waist=Math.round(plan.hull.peak*.64)
  handle('beam','船宽',deck(waist,18),z,null,(p,u)=>{p.beam+=2*u})
  if(rigged){
    const rods=program.ops.filter(op=>op.part==='Masts'&&op.kind==='rod'&&op.name==='oak')
    let main=0
    for(const [i,m] of plan.rig.masts.entries()){
      if(i>rigged.station||i>=rigged.masts)break
      if(m.h>plan.rig.masts[main].h)main=i
      const top=rods.find(op=>op.station===i)?.args[2]
      if(!top)continue
      handle('mast'+i,'第 '+(i+1)+' 桅的位置与高度',top,x,y,(p,u,v)=>{
        const list=p.rig.masts
        list[i].x=clip(list[i].x+100*u/L,i?list[i-1].x+14:9,i+1<list.length?list[i+1].x-14:90)
        list[i].h+=100*v/L
      })
    }
    const sheets=program.ops.filter(o=>o.sheet).slice(0,rigged.panels)
    const widest=sheets.find(op=>op.station===main&&op.part==='Square sails')
    if(widest){
      const a=at(widest,0,0),b=at(widest,widest.nx,0)
      handle('span','主帆宽度',b,b.clone().sub(a).normalize(),null,(p,u)=>{p.rig.masts[main].w+=200*u/L})
    }
    let remaining=rigged.rods
    for(const op of program.ops){
      if(op.station>rigged.station||op.sheet&&!sheets.includes(op))continue
      const active=focus==='mast'+op.station||focus==='span'&&op.station===main
      if(op.sheet){
        const {nx,ny}=op
        const col=active?gold:sea
        for(const [n,k,reverse] of [[nx,ny,false],[ny,nx,true]]){
          const step=Math.max(1,Math.ceil(n/6))
          for(let i=0;i<n+step;i+=step){
            const f=Math.min(n,i)
            const rim=f===0||f===n
            line(k,2,j=>reverse?at(op,j,f):at(op,f,j),rim?(active?gold:white):col,rim?1.1:.62,rim?.98:active?.82:.48)
          }
        }
      }else if(op.kind==='rod'&&op.station>=0){
        const [,a,b]=op.args
        if(a.distanceTo(b)>2&&remaining>0){
          draw(a,b,active?gold:white,1.24)
          remaining--
        }
      }
    }
  }
  const field={buffer:new Float32Array(buffer),length:L,summary:{stage:'shape',links:buffer.length/12,nodes:handles.length,key:focus}}
  return {handles,field}
}
export function previewLines(plan,rigged,focus,edged){
  const sections=reshape(draftSections(plan),plan)
  return shapeLines(plan,surfaceProgram(plan,sections,edged,true),rigged,focus)
}
export function changeShape(plan,handle,u,v=0){
  const p=structuredClone(plan)
  handle.change(p,u,v)
  return normalize(p)
}
