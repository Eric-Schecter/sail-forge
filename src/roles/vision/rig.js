// The locator learns projected aft, fore and middle mast centres from renders.
// No ship IDs, template decisions or text features enter the local head.
const dim=384,area=256
function check(condition){
  if(!condition)throw Error('局部帆型特征与模型不匹配')
}
function dense(x,w,b){
  const y=Float64Array.from(b)
  let k=0
  for(const v of x)for(let i=0;i<y.length;i++)y[i]+=v*w[k++]
  return y
}
export function rigNetwork(model){
  const {hidden,classes,temp}=model
  check(model.version===1&&model.grid===16&&model.dimensions===dim&&classes.length===7&&temp>0)
  const packed=new Float32Array(Uint8Array.from(atob(model.weights),c=>c.charCodeAt(0)).buffer)
  let consumed=0
  function take(n){
    consumed+=n
    return packed.subarray(consumed-n,consumed)
  }
  const locator=take(dim*17*6),bias=take(6)
  const mu=take(dim),scale=take(dim),w=take(dim*hidden),b=take(hidden),u=take(hidden*classes.length),d=take(classes.length)
  check(consumed===packed.length&&packed.every(Number.isFinite)&&scale.every(x=>x>0))
  return (vector,patches,n)=>{
    if(!n)return []
    return spatialGrid(vector,patches,locator,bias).sample(n,.085,.115,({x,y,local})=>{
      for(let j=0;j<dim;j++)local[j]=(local[j]-mu[j])/scale[j]
      const z=dense(dense(local,w,b).map(v=>Math.max(v,.05*v)),u,d)
      return sailPosterior(x,y,z,classes,temp)
    })
  }
}

// The projection is linear. V1 and V2 share only the grid math, each uses
// its own fitted projection and classifier weights.
export function spatialGrid(vector,patches,locator,bias){
  check(patches?.length===area*dim)
  const map=new Float32Array(dim*17),norm=new Float32Array(area)
  map.set(vector)
  for(let i=0;i<area;i++){
    const block=1+(i>>6)*4+((i&15)>>2)
    let sum=0
    for(let j=0;j<dim;j++)sum+=patches[i*dim+j]**2
    check(sum>0&&Number.isFinite(sum))
    norm[i]=1/Math.sqrt(sum)
    for(let j=0;j<dim;j++)map[block*dim+j]+=patches[i*dim+j]*norm[i]/16
  }
  const p=dense(map,locator,bias).map(v=>Math.max(.05,Math.min(.95,v)))
  const whole=new Float32Array(dim)
  for(let j=dim;j<map.length;j++)whole[j%dim]+=map[j]/16
  const sample=(n,sx,sy,read)=>Array.from({length:n},(_,i)=>{
    const t=n===1 ? .5 : i/(n-1)
    const alpha=Math.abs(t*2-1)
    const axis=j=>p[4+j]*(1-alpha)+p[(t<.5?0:2)+j]*alpha
    const x=axis(0),y=axis(1)
    const local=new Float64Array(dim)
    let sum=0
    for(let k=0;k<area;k++){
      const dx=(((k%16+.5)/16)-x)/sx,dy=(((k>>4)+.5)/16-y)/sy
      const weight=Math.exp(-.5*(dx*dx+dy*dy))
      sum+=weight
      if(weight<1e-7)continue
      const factor=norm[k]*weight
      for(let j=0;j<dim;j++)local[j]+=patches[k*dim+j]*factor
    }
    return read({x,y,local:local.map(v=>v/sum),i})
  })
  return {whole,sample}
}

export function sailPosterior(x,y,z,classes,temp){
  const best=z.indexOf(Math.max(...z))
  const exp=z.map(v=>Math.exp((v-z[best])/temp))
  const total=exp.reduce((a,b)=>a+b)
  return {x,y,value:classes[best],confidence:1/total,
    probabilities:Object.fromEntries(classes.map((v,k)=>[v,exp[k]/total])),
    square:classes.reduce((s,v,k)=>s+(v.startsWith('square')?exp[k]/total:0),0)}
}
