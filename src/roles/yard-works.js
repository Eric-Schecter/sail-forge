// Temporary shipwright's works. Coordinates are in the builder's own
// 32-unit loft, then converted to metres exactly once. They never enter
// the editable Three group, its construction log, portraits or GLB.
import {vec,sample,mix,random} from '../mesh.js'

const up=vec(0,1,0),side=vec(0,0,1)
const sides=[-1,1]
const times=(n,f)=>{for(let i=0;i<n;i++)f(i,i/(n-1))}

// A small non-indexed stream in Nova format. A beam is a closed solid,
// whether it spans two frames, braces a platform or hangs from a block.
function carpentry(scale,slots){
  let buffer=new Float32Array(12288*60),cursor=0,slot,shade
  const spans=[],moving=[]
  function period(from,to,fn,launch=426){
    const first=cursor/20
    fn()
    if(cursor/20>first)spans.push({first,vertices:cursor/20-first,from,to,launch})
  }
  function motion(kind,fn){
    const first=cursor
    fn()
    moving.push({first,end:cursor,kind})
  }
  function wood(name,tint){
    slot=slots[name]
    shade=tint
    if(!slot)throw Error('船台缺少材质 '+name)
  }
  function put(p,n,u,v){
    let i=cursor
    buffer[i]=p.x*scale;buffer[i+1]=p.y*scale;buffer[i+2]=p.z*scale
    buffer[i+3]=slot;buffer[i+4]=n.x;buffer[i+5]=n.y;buffer[i+6]=n.z
    buffer[i+8]=buffer[i+12]=u;buffer[i+9]=buffer[i+13]=v
    buffer[i+11]=1.5
    buffer[i+16]=buffer[i+17]=buffer[i+18]=shade;buffer[i+19]=1
    cursor+=20
  }
  const n=vec(),e=vec()
  function face(a,b,c,d,u=1,v=.22){
    if(cursor+120>buffer.length){
      const next=new Float32Array(buffer.length*2)
      next.set(buffer);buffer=next
    }
    n.subVectors(b,a).cross(e.subVectors(c,a)).normalize()
    put(a,n,0,0);put(b,n,u,0);put(c,n,u,v)
    if(d){put(a,n,0,0);put(c,n,u,v);put(d,n,0,v)}
  }
  function timber(name,a,b,w,h=w,tint=1){
    const axis=vec().subVectors(b,a),length=axis.length()
    if(length<.0001)return
    axis.divideScalar(length)
    const cross=vec().crossVectors(axis,Math.abs(axis.y)>.95?side:up).normalize()
    const rise=vec().crossVectors(cross,axis).multiplyScalar(h*.5)
    cross.multiplyScalar(w*.5)
    const section=p=>[p.clone().sub(cross).sub(rise),p.clone().add(cross).sub(rise),
      p.clone().add(cross).add(rise),p.clone().sub(cross).add(rise)]
    const low=section(a),high=section(b)
    wood(name,tint)
    for(let i=0;i<4;i++){
      const j=(i+1)%4
      face(low[i],high[i],high[j],low[j],length*.18,(i%2?h:w)*.19)
    }
    wood(name,tint*.77)
    face(...low)
    face(...high.reverse())
  }
  function plank(name,x,y,z,length,height,depth,tint=1){
    timber(name,vec(x-length/2,y,z),vec(x+length/2,y,z),depth,height,tint)
  }
  function round(name,a,b,r,steps=6,tint=1){
    const axis=vec().subVectors(b,a).normalize()
    const cross=vec().crossVectors(axis,Math.abs(axis.y)>.95?side:up).normalize()
    const rise=vec().crossVectors(axis,cross)
    const ring=p=>sample(steps,t=>p.clone().addScaledVector(cross,r*Math.cos(t*Math.PI*2))
      .addScaledVector(rise,r*Math.sin(t*Math.PI*2)))
    const start=ring(a),end=ring(b)
    wood(name,tint)
    for(let i=0;i<steps;i++){
      face(start[i],start[i+1],end[i+1],end[i])
      if(r>.055){
        face(start[i+1],start[i],a)
        face(end[i],end[i+1],b)
      }
    }
  }
  return {plank,timber,round,period,motion,spans,moving,get vertices(){return buffer.slice(0,cursor)}}
}

// Two timber derricks turn on their vertical posts. The sheaves, slings
// and suspended load rotate with the jib. The falls stay vertical when
// the load is raised. None of this is a measure of AI computation.
function derrick(shop,x,z,y,height,reach,from,to,id,scale){
  const {timber,round,plank,motion,period}=shop
  const p=(a,b,c=0)=>vec(x+a,y+b,z+c)
  const main=height*.68
  const start=p(0,main),tip=p(reach,height-.61)
  const foot=main-.19
  const rope=(a,b,r=.027)=>round('hemp',a,b,r,5)
  const ref={x:x*scale,z:z*scale,top:tip.y*scale,rope:(foot-.76)*scale,id}
  period(from,to,()=>{
    timber('walnut',p(0,0),p(0,height),.41)
    for(const d of sides){
      timber('spar',p(d*1.51,0),p(0,3.4),.24)
      timber('spar',p(0,0,d*.83),p(0,2.41),.18)
    }
    for(const h of [.24,main-.42,main,main+.19,height-.71,height-.17]){
      round('cannon',p(0,h),p(0,h+.133),.343,10)
    }
    // Spoked winch and axle.
    round('walnut',p(0,1,-.74),p(0,1,.81),.375,12)
    for(let i=-3;i<=3;i++)round('hemp',p(0,1,i*.126),p(0,1,i*.126+.094),.411,10)
    for(const d of sides){
      const q=a=>p(.95*Math.cos(a),1+.95*Math.sin(a),d*.686)
      for(let i=0;i<12;i++){
        round('oak',q(i*Math.PI/6),q((i+1)*Math.PI/6),.083,5)
        if(i%2===0)round('spar',q(i*Math.PI/6),p(0,1,d*.686),.053,5)
      }
    }
    motion({...ref,part:'jib'},()=>{
      for(const d of sides){
        timber('oak',start.clone().add(vec(0,0,d*.19)),tip.clone().add(vec(0,0,d*.12)),.147,.216)
        rope(p(-1.84,main+.15,d*.17),p(0,height,d*.17))
        rope(p(0,height,d*.17),p(reach-.14,height-.5,d*.14))
      }
      plank('spar',x-.93,y+main,z,2.29,.25,.49)
      plank('cannon',x-1.68,y+main-.29,z,.74,.66,.83)
      round('brass',tip.clone().add(vec(0,0,-.21)),tip.clone().add(vec(0,0,.21)),.238,10)
      const at=h=>p(.27,h)
      rope(at(1.22),at(main))
      rope(at(main),tip)
    })
    motion({...ref,part:'falls'},()=>{
      for(const d of sides)rope(p(reach+d*.082,height-.61),p(reach+d*.082,height-.61-foot+.76),.036)
    })
    motion({...ref,part:'load'},()=>{
      const hook=height-.61-foot+.76
      round('cannon',p(reach,hook,-.12),p(reach,hook,.12),.19,9)
      for(const d of sides)rope(p(reach,hook),p(reach+.88*d,hook-1.14),.041)
      for(const d of sides)plank('deck',x+reach,y+hook-1.18,z+d*.105,2.88,.20,.198,.65)
      for(const d of sides)plank('tar',x+reach+d*.88,y+hook-1.18,z,.105,.23,.462)
    })
  },id?349:362)
}

export function buildingBerth(plan,skins,finishes){
  const scale=plan.length/32
  const slots=Object.fromEntries(Object.keys(finishes).map((name,i)=>[name,i+1]))
  const shop=carpentry(scale,slots)
  const {timber,plank,round,period}=shop
  const dice=random(plan.seed)
  const twins=skins?.length===4
  const skin=(i,j,s=1,inner=false)=>skins[(s>0?1:0)+(inner?2:0)].args[3](i/64,j/32,i,j)[0]
  // The nine foundation bays can be laid before any hull has been
  // specified. Only the working slip takes dimensions from the loft.
  const sections=skins&&sample(64,(_,i)=>skin(i,0))
  const floor=skins?Math.min(...sections.map(p=>p.y))-1.26:-4.6
  const width=skins?Math.max(...sample(64,(_,i)=>skin(i,18).z))+.42:4.5
  const edge=width+1.21
  const lamps=[]
  // At sea the slip clears stern first. Each sleeper, its shores, both
  // rails and the pontoon below it retire as one bay, before submerging.
  const releaseAt=x=>372+4*Math.round(4+x/3.94)
  // Clear each cradle and its base together before the camera closes
  // on the pennants. No loose rail should remain under the final hull.
  const dockRelease=x=>908-6*Math.round(4+x/3.94)
  // These caissons provide a landing for both the cross sleepers and the
  // vertical shores. They are the last items to leave on launch.
  const bays=[0]
  times(9,(i,t)=>{
    const x=(i-4)*3.94
    period(0,dockRelease(x),()=>{
      plank('walnut',x,floor-.824,0,3.935,.96,(edge+1.86)*2,.67)
      for(let j=-3;j<=3;j++){
        // Alternate end grain and value rather than identical tiling.
        timber('deck',vec(x+j*.56,floor-.38,-edge-1.78),vec(x+j*.56,floor-.38,edge+1.78),
          .551,.145,(.16+dice()*.056)*(j%2?.9:1))
      }
      for(const s of sides){
        plank('cannon',x,floor-.97,s*(edge+1.87),3.941,.17,.099,.86)
        plank('spar',x,floor-.441,s*(edge+1.82),3.94,.265,.17,.66)
        for(const dx of [-1.88,1.88]){
          plank('cannon',x+dx,floor-.89,s*(edge+1.925),.15,.855,.08,.81)
          plank('brass',x+dx,floor-.59,s*(edge+1.977),.066,.066,.041,.67)
        }
        if(i%2===0){
          const post=y=>vec(x,floor+y,s*(edge+1.399))
          round('walnut',post(-.29),post(.51),.197,8)
          for(const y of [.14,.24,.34])round('hemp',post(y),post(y+.08),.212,8)
          round('cannon',post(.51),post(.584),.217,8)
        }
      }
    },releaseAt(x))
    period(0,dockRelease(x),()=>{
      for(const s of sides)for(const d of [.56,edge])plank('walnut',x,floor-.17,s*d,3.938,.34,.39)
    },releaseAt(x))
    const end=shop.spans.at(-1)
    bays.push(end.first+end.vertices)
  })
  if(!skins)return {vertices:shop.vertices,floor:(floor-1.31)*scale,bays}
  const level=Math.min(...sample(64,(_,i)=>skin(i,32).y))
  // Slipway, keel blocks and triangular bilge shores. The upper ends
  // are evaluated on the current skin, including its rake and deadrise.
  times(17,(i,t)=>{
    const x=(t-.5)*33.3
    const p=sections[i*4]
    period(4+t*24,dockRelease(x)-4,()=>{
      plank(i%3?'spar':'oak',x,floor+.13,0,.49,.28,2*edge+1.98,.59)
      const a=p.y-.19,b=floor+.268
      for(const z of twins?[-p.z,p.z]:[0]){
        if(Math.abs(p.x-x)>.31)plank('walnut',(p.x+x)/2,b-.136,z,Math.abs(p.x-x)+.74,.27,.82)
        plank('walnut',p.x,(a+b)/2,z,.53,a-b,.68,.84)
        plank('oak',p.x,a,z,.76,.18,.94)
      }
    },releaseAt(x))
    if(i===0||i===16||i%2)return
    period(88+t*93,dockRelease(x)-7,()=>{
      for(const s of sides){
        const top=skin(i*4,12,s),bottom=vec(x,floor+.268,s*(width+.49))
        timber('spar',bottom,top,.187,.213,.8)
        plank('walnut',x,bottom.y+.107,bottom.z,.38,.21,.4)
      }
    },releaseAt(x))
  })
  // The concave formers remain behind the first planks. Their positions
  // come from each planked side, with a separate origin for each keel.
  times(17,(i,t)=>{
    const station=i*4
    const start=83+96*t
    period(start,322,()=>{
      for(const s of sides)for(const inner of twins?[false,true]:[false]){
        let prev=skin(station,0,s)
        const origin=prev.z
        for(let j=2;j<=32;j+=2){
          const end=skin(station,j,s,inner)
          end.z=origin+(end.z-origin)*.964
          timber('oak',prev,end,.139,.187,.91)
          prev=end
        }
      }
    })
    if(i>0&&i<16)period(Math.max(start+4,166+t*33),344,()=>{
      const beam=s=>skin(station,31,s)
      if(!twins)timber('spar',beam(-1),beam(1),.194,.176)
      for(const s of sides){
        const top=beam(s)
        if(twins)timber('spar',top,skin(station,31,s,true),.194,.176)
        const shoulder=top.clone().setZ(top.z*.63+(twins?skin(station,0,s).z*.37:0))
        timber('walnut',skin(station,25,s),shoulder,.125)
      }
    })
  })
  for(const s of sides){
    const z=s*edge
    // Each two-bay platform has its own assembly and removal dates.
    times(8,(i,t)=>{
      const x=4.1625*(i-3.5),deck=Math.max(floor+1.43,level+(s===1?-1.65:.31)+(i<2?.64:0))
      const start=74+t*137+(s===1?69:0)
      const end=(s===1?696:785)+91*(1-t)
      const q=(xx,yy,d=0)=>vec(x+xx,yy,z+s*d)
      if(i%2===1)period(342,679,()=>{
        const v=h=>q(-2.08,deck+h,-.64)
        timber('walnut',v(0),v(.83),.098)
        round('cannon',v(.806),v(.877),.166,6)
        round('lamp',v(.876),v(1.203),.111,6)
        round('cannon',v(1.20),v(1.267),.156,6)
        round('brass',v(1.27),v(1.347),.071,6)
        lamps.push(q(-2.08,deck+1.13,-.91).multiplyScalar(scale).toArray())
      },350)
      period(start,end,()=>{
        for(const d of [-.62,.62]){
          timber('walnut',q(-2.08,floor+.21,d),q(-2.08,deck+.06,d),.197)
          if(i===7)timber('walnut',q(2.08,floor+.21,d),q(2.08,deck+.06,d),.197)
        }
        const dir=i%2?1:-1
        timber('spar',q(2.06*dir,floor+.35,.68),q(-2.06*dir,deck-.33,.68),.114,.145,.58)
        timber('walnut',q(-2.11,deck-.17,-.81),q(-2.11,deck-.17,.84),.214)
        if(i===7)timber('walnut',q(2.11,deck-.17,-.81),q(2.11,deck-.17,.84),.214)
        for(const d of [-.55,.55])plank('spar',x,deck-.12,z+d,4.2,.18,.15)
      },354+16*t)
      period(start+26,end-39,()=>{
        for(let k=-2;k<=2;k++)plank('deck',x,deck+.025,z+k*.303,4.106,.134,.29,.43+.2*dice())
        if(i===2||i===6){
          const dz=deck-floor+.546
          for(const dx of [-.345,.345]){
            timber('oak',q(dx,floor,.93),q(dx,deck+.61,.68),.101)
          }
          times(Math.floor(dz/.36),(_,r)=>plank('spar',x,floor+.22+r*(dz-.36),
            z+s*(.93-.25*r),.755,.092,.098))
        }else{
          for(const a of [-2.04,2.04]){
            timber('spar',q(a,deck,.676),q(a,deck+.86,.676),.09)
          }
          for(let j=0;j<6;j++){
            const line=u=>q(4.08*(u-.5),deck+.81-.19*Math.sin(u*Math.PI),.676)
            round('hemp',line(j/6),line((j+1)/6),.026,4)
          }
        }
      },350+16*t)
      if(i%3===0){
        times(5,(j,f)=>period(9+23*t,223+310*t+47*(1-f),()=>{
          plank('deck',x+.18*dice(),floor+.38+j*.16,z-.14*s,3.49+dice()*.41,.149,.71,.6+dice()*.33)
        },344+15*t))
      }
    })
  }
  // Behind the work so that the near side of the ship stays legible.
  derrick(shop,-12.4875,-edge,floor+.29,level-floor+9.64,5.85,56,536,0,scale)
  derrick(shop,8.325,-edge,floor+.29,level-floor+7.96,4.58,153,484,1,scale)
  const vertices=shop.vertices
  const moving=shop.moving,first=moving[0].first
  const posed=vertices.slice(first)
  function haul(t){
    for(const {first:start,end,kind:{x,z,id,part,top,rope}} of moving){
      const phase=(t-(id?153:56))/(id?331:480)
      const wave=Math.sin(phase*2.75*Math.PI)
      const angle=(id?Math.PI:0)+(id?-1:1)*(.46+.52*wave)
      const co=Math.cos(angle),si=Math.sin(angle)
      const drop=.367+.218*Math.cos(5.5*Math.PI*phase)
      for(let k=start;k<end;k+=20){
        const j=k-first,dx=vertices[k]-x,dz=vertices[k+2]-z
        posed[j]=x+co*dx-si*dz;posed[j+2]=z+si*dx+co*dz
        if(part==='load')posed[j+1]=vertices[k+1]+rope*(1-drop)
        if(part==='falls')posed[j+1]=top+(vertices[k+1]-top)*drop
        posed[j+4]=co*vertices[k+4]-si*vertices[k+6]
        posed[j+6]=si*vertices[k+4]+co*vertices[k+6]
      }
    }
    return {offset:first,posed}
  }
  return {floor:(floor-1.31)*scale,deck:(floor-.34)*scale,vertices,spans:shop.spans,haul,lamps,scale}
}
