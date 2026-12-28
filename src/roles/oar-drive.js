// Each pair is built once by the hull workshop. The rest frames live only
// as long as their owning hull, outside history, recipes and GLB extras.
const banks=new WeakMap()
export function bindBank(group,pins,scale){
  if(!pins?.length)return
  banks.set(group,pins.map(({pin,shaft})=>({
    pin:pin.clone().multiplyScalar(scale),side:Math.sign(shaft.z),
    length:shaft.length()*scale,angle:Math.atan2(shaft.x,Math.abs(shaft.z)),
    dip:Math.asin(-shaft.y/shaft.length())
  })))
}
export function bankFor(group){return banks.get(group)}

const {sin,cos,atan2,asin,hypot,tanh}=Math
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
// The blade is in the water and pulling aft on the positive half-cycle.
export const strokePhase=time=>time*2*Math.PI/2.55

// A right and left bank use mirrored frames. Across-blade, normal and
// handle-to-tip form an orthogonal basis on both sides, even at full dip.
export function basis(frame,i,o,angle=o.angle,dip=o.dip,feather=0){
  const {side,pin}=o
  const u=sin(angle),v=cos(angle),a=sin(dip),b=cos(dip)
  const f=cos(feather),g=sin(feather)
  frame.set([v*f+u*a*g,b*g,side*(-u*f+v*a*g),0,
    u*a*f-v*g,b*f,side*(v*a*f+u*g),0,
    u*b,-a,side*v*b,0,pin.x,pin.y,pin.z,1],16*i)
}

// Sweep aft under load, lift clear, turn the flat of the blade and recover.
// Measure water near each blade, not at the keel. Solve the angle in the
// moving ship frame so a roll does not shorten one bank of oars.
export function stroke(bank){
  const pose=new Float32Array(16*bank.length)
  const samples=bank.map(()=>[0,0])
  return function positions({time,world,gain=1,surface},contact){
    const m=world.elements
    const phase=strokePhase(time)
    const press=tanh(3.3*sin(phase))
    const sweep=.51*cos(phase)
    const roll=1.46*(.5+.5*tanh(4*sin(phase+.14)))
    for(const [i,o] of bank.entries()){
      const {pin,side,length,dip}=o
      const reach=length*cos(dip)
      const x=pin.x+sin(sweep)*reach,z=pin.z+side*cos(sweep)*reach
      samples[i][0]=m[0]*x+m[8]*z+m[12]
      samples[i][1]=m[2]*x+m[10]*z+m[14]
    }
    const waves=surface(samples)
    for(const [i,o] of bank.entries()){
      const {pin,side,length,angle,dip}=o
      const y=m[1]*pin.x+m[5]*pin.y+m[9]*pin.z+m[13]
      const tilt=m[1]*sin(sweep)+m[9]*side*cos(sweep)
      const water=waves[i].height
      const tip=water-length*(.026+.136*press)
      const load=atan2(tilt,m[5])+asin(clamp((y-tip)/(length*hypot(tilt,m[5])),-1,1))
      const yaw=angle+(sweep-angle)*gain,elevation=dip+(clamp(load,-.1,1.14)-dip)*gain
      basis(pose,i,o,yaw,elevation,roll*gain)
      if(contact){
        // Intersect the moving shaft with the local wave plane. The foam
        // follows the submerged portion only, and vanishes as it clears.
        const fall=length*(m[5]*sin(elevation)-tilt*cos(elevation))
        const depth=fall+water-y
        const reach=length*cos(elevation)*clamp((y-water)/Math.max(.01,fall),0,1)
        const pressure=clamp(depth/(length*.086),0,1)*gain
        contact.set([pin.x+reach*sin(yaw),pin.z+side*reach*cos(yaw),length*.105,pressure],4*i)
      }
    }
    return pose
  }
}
