import {Vector3} from 'three'
import {copySceneLights} from 'nova-core/Lighting.js'
import {ghostTint} from '../design/ghostlight.js'

// The working arena can still contain slipway timbers outside the final
// draw ranges. Only sample the ship's actual triangle batches, in metres.
export function nightRig({parts,vertices},plan){
  const scale=plan.length/32
  const lamps=[],lit=new Map()
  const tint=ghostTint(plan)
  const shade=(warm,cold)=>tint?warm.map((v,i)=>v+(cold[i]-v)*tint):warm
  const flameColor=shade([1,.351,.071],[.035,.79,.33])
  const lantern=shade([10,4.1,.71],[.168,7.3,2.08])
  const pane=shade([3.6,1.05,.14],[.042,2.13,.63])
  const stations=[-.29,-.012,.31].map(x=>({at:x*plan.length,y:-Infinity}))
  for(const {name,firstVertex:first,vertexCount:n} of parts){
    const slot=vertices[first*20+3]
    if(/^(Stern gallery|Sterncastle).*window$/i.test(name))lit.set(slot,pane)
    else if(tint&&/window$/i.test(name)&&!lit.has(slot))lit.set(slot,pane.map(c=>c*tint))
    if(/^Stern gallery.*lamp$/i.test(name)){
      lit.set(slot,lantern)
      // Six-sided glass in a gallery, eight-sided in a high bulwark.
      const stride=plan.heavy?84:60
      for(let start=first;start<first+n&&lamps.length<3;start+=stride){
        const min=new Vector3(Infinity,Infinity,Infinity),max=min.clone().negate()
        const point=new Vector3()
        for(let j=start;j<Math.min(start+stride,first+n);j++){
          point.fromArray(vertices,j*20)
          min.min(point);max.max(point)
        }
        lamps.push({at:min.lerp(max,.5),glass:true})
      }
    }
    if(!/^Hull.*deck$/i.test(name))continue
    // At each station take the uppermost deck, including the forecastle
    // and raised quarterdeck. Follow its actual width and sheer.
    for(let j=first*20;j<(first+n)*20;j+=20){
      const x=vertices[j],y=vertices[j+1],z=Math.abs(vertices[j+2])
      for(const s of stations){
        if(Math.abs(x-s.at)>.34*scale)continue
        if(y>s.y||y===s.y&&z>s.z)Object.assign(s,{x,y,z})
      }
    }
  }
  for(const {x,y,z} of stations)if(z>0){
    for(const side of [-1,1])lamps.push({at:new Vector3(x,y+1.09*scale,side*(z-.13*scale)),glass:false})
  }
  return {lamps,lit,scale,tint,flameColor}
}

// World space for Nova point lights, including roll, pitch and forward
// travel. W distinguishes existing glass from the removable rail lanterns.
export function lightShip(motion,rig,instances,records){
  const {lit}=rig
  const {gain}=motion
  for(const [slot,color] of lit){
    const offset=slot*48+40
    for(let i=0;i<3;i++){
      const base=records[offset-48+i]
      instances[offset+i]=base+(color[i]-base)*gain
    }
  }
  lightLanterns(motion,rig)
}

export function lightLanterns(motion,{scale,lamps,flameColor,tint}){
  const {gain,world,time}=motion
  motion.ghostTint=tint
  const positions=motion.lamps=[]
  const lights=lamps.map(({at,glass},i)=>{
    const position=at.clone().applyMatrix4(world).toArray()
    positions.push(...position,glass?-scale:scale)
    const flame=1+.033*Math.sin(3.7*time+2*i)+.017*Math.sin(6.8*time+i)
    return {id:'watch'+i,type:'point',position,color:flameColor,
      intensity:Math.min(96,(glass?16:10)*scale*scale*flame)*gain,range:scale*(glass?7:5.8)}
  })
  motion.lights=motion.lights.concat(copySceneLights(lights))
}
