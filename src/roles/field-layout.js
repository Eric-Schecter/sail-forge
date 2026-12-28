import {Vector3} from 'three'
import {structureMatrix} from './structure.js'

const V=(x,y,z)=>new Vector3(x,y,z)

// Perspectives are defined in units of ship length. These fixed anatomical
// regions are a legend for the output vocabulary, not learned XYZ values.
// Positive X runs from stern to bow. Nothing reads a completed ship, a
// prompt, an activation, the current winners, camera or even the mast count.
const stations={
  size:[.01,.14,.47],beam:[-.14,.084,.397],stem:[.671,.132,.126],
  free:[.301,.081,.386],stern:[-.488,.401,.32],aft:[-.27,.334,.435],
  house:[-.4,.482,.308],fore:[.522,.271,.28],guns:[.10,.195,.451],
  count:[.076,.413,.526],height:[.018,1.062,.145],span:[.212,.901,.267],
  s0:[-.249,.712,.351],s1:[.12,.702,.406],s2:[.392,.634,.346],
  s3:[.558,.547,.28],s4:[.66,.398,.223],jib:[.713,.469,.114],
  beak:[.738,.216,.122],detail:[.443,.215,.37],cloth:[-.121,.893,.322],
  paint:[-.162,.224,.448],symbol:[.093,.558,.475],edge:[.301,.512,.452],
  lights:[-.59,.257,.237],walk:[-.664,.183,.194],crest:[-.495,.632,.184],wings:[-.64,.442,.173]
}
function terminal({key,index,count}){
  const base=V(...stations[key])
  const angle=(index-(count-1)/2)*.49
  // One permanent output location per ungrouped logit, including every
  // sail tier. Filtering a channel never shifts the other channels.
  return base.add(V(.092*Math.sin(angle)+.012*angle,.074*(Math.cos(angle)-.6),-.048*Math.sin(angle)))
}

// Minimum-cost one-to-one assignment (Hungarian algorithm). Ties break by
// index. A collision cannot push two hidden units into the same position.
function assign(cost){
  const n=cost.length
  const u=new Float64Array(n+1),v=new Float64Array(n+1)
  const p=new Int32Array(n+1),prev=new Int32Array(n+1)
  const min=new Float64Array(n+1),used=new Uint8Array(n+1)
  for(let i=1;i<=n;i++){
    p[0]=i
    let j=0
    min.fill(Infinity);used.fill(0)
    do{
      used[j]=1
      const row=p[j]
      let delta=Infinity,next=0
      for(let k=1;k<=n;k++)if(!used[k]){
        const d=cost[row-1][k-1]-u[row]-v[k]
        if(d<min[k]){min[k]=d;prev[k]=j}
        if(min[k]<delta){delta=min[k];next=k}
      }
      for(let k=0;k<=n;k++){
        if(used[k]){u[p[k]]+=delta;v[k]-=delta}
        else min[k]-=delta
      }
      j=next
    }while(p[j])
    do{
      const k=prev[j]
      p[j]=p[k];j=k
    }while(j)
  }
  const slot=new Int32Array(n)
  for(let j=1;j<=n;j++)slot[p[j]-1]=j-1
  return slot
}

export function layoutFor({H,N,contextSize,channels,input,output}){
  const targets=channels.map(terminal)
  // Accepted tokens feed into later steps through the input matrix.
  // Keep their previous vocabulary position, but draw a square instead
  // of a diamond. The initial prompt features occupy their own arc.
  const inputs=Array.from({length:contextSize},(_,i)=>{
    const t=.27+.109*i
    return V(.045-.76*Math.cos(t),.453+.648*Math.sin(t),.115)
  }).concat(targets)
  const twist=Math.PI*(3-Math.sqrt(5))
  const shell=Array.from({length:H},(_,i)=>{
    const x=(i+.5)*2/H-1,angle=i*twist+.29,r=Math.sqrt(1-x*x)
    return V(.025+.827*x,.46-.166*x*x+.707*r*Math.sin(angle),.518*r*Math.cos(angle))
  })
  let squares=0,inputSquares=0
  const cost=Array.from({length:H},(_,j)=>{
    // Sum squared weights times squared distances. For each row, terms
    // independent of its assigned point can be dropped before matching.
    const sum=V(0,0,0)
    let mass=0
    for(let k=0;k<N;k++){
      const w2=output[j*N+k]**2
      sum.addScaledVector(targets[k],w2)
      mass+=w2
    }
    squares+=mass
    for(let k=0;k<inputs.length;k++){
      const w2=input[k*H+j]**2
      sum.addScaledVector(inputs[k],w2)
      mass+=w2
      inputSquares+=w2
    }
    if(mass)sum.divideScalar(mass)
    return shell.map(p=>mass*p.distanceToSquared(sum))
  })
  const slot=assign(cost)
  return {H,N,inputs,targets,channels,contextSize,hidden:Array.from(slot,i=>shell[i]),slot,
    rms:Math.sqrt(squares/(H*N)),inputRms:Math.sqrt(inputSquares/input.length)}
}

let cached
export function modelLayout(){
  return cached??=layoutFor(structureMatrix())
}

// Constant projection scale and pivot for ALL steps of the structural
// model. Do not refit the camera when the first sail or gun is added.
export function fixedFraming(L){
  return {aim:V(.022*L,.434*L,0),extent:{width:1.63*L,height:1.302*L,depth:.115*L}}
}
