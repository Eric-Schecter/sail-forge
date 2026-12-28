import {Matrix4,Vector3} from 'three'

// A weighted fit through five transverse stations. Slender ends contribute
// less displacement. The two slopes use symmetric coordinates, so the fit
// is independent of frame rate and reversible when scrubbing simulation time.
export function probes(plan){
  const rows=[]
  let xx=0,zz=0,total=0
  for(const t of [-2,-1,0,1,2]){
    const x=plan.length*.19*t
    const half=plan.beam*(.395-.054*t*t)
    for(const s of [-1,0,1]){
      const z=half*s,weight=(s===0?1.5:1)*half
      rows.push({x,z,weight})
      xx+=x*x*weight;zz+=z*z*weight;total+=weight
    }
  }
  return {rows,xx,zz,total,points:rows.map(({x,z})=>[x,z])}
}
export function follow(ocean,stations,gain,distance){
  const {rows,xx,zz,total,points}=stations
  // Sample at the advancing waterline, keeping the pitch/roll lever arms
  // relative to the hull. The oars inherit this translation via world.
  for(let i=0;i<rows.length;i++)points[i][0]=distance+rows[i].x
  const samples=ocean.sampleOceanBatch(points)
  let pitch=0,roll=0,heave=0
  for(let i=0;i<samples.length;i++){
    const {x,z,weight}=rows[i],y=samples[i].height*weight
    pitch+=x*y;roll+=z*y;heave+=y
  }
  heave=heave/total*gain
  pitch=.14*Math.tanh(.89*pitch/(.14*xx))*gain
  roll=.21*Math.tanh(.76*roll/(.21*zz))*gain
  const forward=new Vector3(1,pitch,0).normalize()
  const up=new Vector3(-pitch,1,-roll).normalize()
  const side=new Vector3().crossVectors(forward,up)
  const world=new Matrix4().makeBasis(forward,up,side).setPosition(distance,heave,0)
  return {world,heave,pitch:Math.atan(pitch),roll:Math.atan(roll)}
}
