// Frozen 16x16 DINO grid -> visible sail area on a 32x32 grid, soft
// per-mast ownership, then an ordered vertical silhouette profile.
const clamp=x=>Math.max(0,Math.min(1,x))
const square=x=>x*x
const labels=['lateen','gaff','lug','square1','square2','square3','square4']
const families=[...labels.slice(0,3),'square']
function normalized(z){
  const max=Math.max(...z),a=z.map(v=>Math.exp(v-max))
  const n=a.reduce((s,v)=>s+v)
  return a.map(v=>v/n)
}
function predict(input,layer,names){
  const {mean,scale,weights,bias}=layer
  const z=bias.slice()
  for(let i=0;i<input.length;i++){
    const v=Math.max(-4,Math.min(4,(input[i]-mean[i])/scale[i]))
    for(let j=0;j<z.length;j++)z[j]+=v*weights[i][j]
  }
  return Object.fromEntries(normalized(z).map((p,i)=>[names[i],p]))
}

function spatialProfile(points,anchor){
  let x=0,y=0,area=0,distinct=0
  const logVotes=Array(7).fill(0),votes=logVotes.slice()
  for(const p of points){
    x+=p.w*p.x
    y+=p.w*p.y
    area+=p.w
    distinct+=p.w*p.share
    for(let k=0;k<7;k++){
      logVotes[k]+=p.w*Math.log(.003+p.probs[k])
      votes[k]+=p.w*p.probs[k]
    }
  }
  const inv=1/Math.max(.00001,area)
  x*=inv
  y*=inv
  const separation=distinct*inv
  const sigma=key=>Math.sqrt(points.reduce((v,p)=>v+p.w*square(p[key]-(key==='x'?x:y)),0)*inv+.0001)
  const sx=sigma('x'),sy=sigma('y')
  // Soft bands avoid aliasing when a distant sail occupies very few cells.
  // Differences in upper/lower width and centroid track taper and rake.
  const bands=[]
  for(const level of [-1.4,-.7,0,.7,1.4]){
    let n=0,u=0,uu=0
    for(const p of points){
      const w=p.w*Math.exp(-2.5*square((p.y-y)/sy-level)),dx=(p.x-x)/sx
      n+=w
      u+=w*dx
      uu+=w*dx*dx
    }
    const mean=u/(n+1e-5)
    bands.push(n*inv,mean,Math.sqrt(Math.max(0,uu/(n+1e-5)-mean*mean)))
  }
  const features=[...logVotes.map(v=>v*inv),...votes.map(v=>Math.log(.003+v*inv)),
    Math.log((sx+.01)/(sy+.01)),area/(sx*sy*1024),...bands]
  return {features,area:area/1024,x,y,width:sx*Math.sqrt(12),height:sy*Math.sqrt(12),
    anchor:[anchor.x,anchor.y],separation}
}

export function contourReader(model,w,training=false){
  if(w.length!==385*13||!w.every(Number.isFinite)||model.classes.join()!==labels.join()||
     model.version!==1||model.dimensions!==384||model.grid!==16)throw Error('帆面轮廓模型不匹配')
  if(!training){
    for(const layer of [model.shape,model.tiers]){
      if(layer?.scale.length!==31||!layer.scale.every(s=>s>0)||layer.weights.length!==31||
        layer.weights.some(row=>row.length!==4)||layer.bias.length!==4)throw Error('帆面轮廓系数不匹配')
    }
  }
  return (patches,anchors)=>{
    const mask=new Uint8Array(1024),groups=anchors.map(()=>[])
    for(let i=0;i<256;i++){
      const z=Float64Array.from(w.subarray(384*13))
      let norm=0
      for(let k=i*384;k<(i+1)*384;k++)norm+=square(patches[k])
      const scale=Math.sqrt(384/norm)
      let weight=0
      for(let k=i*384;k<(i+1)*384;k++){
        const v=patches[k]*scale
        for(let j=0;j<13;j++)z[j]+=v*w[weight++]
      }
      const probs=normalized(Array.from(z.subarray(4,11)))
      // Regress the owner mast from the visible patch. Also retain a
      // positional prior because patches on a shared edge can be ambiguous.
      const px=((i&15)+.5)/16,py=((i>>4)+.5)/16
      const ax=px+.15*z[11],ay=py+.15*z[12]
      for(let j=0;j<4;j++){
        const col=(i&15)*2+(j&1),row=(i>>4)*2+(j>>1)
        const x=(col+.5)/32,y=(row+.5)/32
        const prob=1/(1+Math.exp(-z[j]))
        mask[row*32+col]=Math.round(255*prob)
        if(!anchors.length||prob<.045)continue
        const scores=anchors.map(a=>-.5*(square((ax-a.x)/.064)+square((ay-a.y)/.108)+
          square((x-a.x)/.105)+square((y-a.y)/.18)))
        const shares=normalized(scores)
        shares.forEach((share,k)=>{
          const weight=prob**1.35*share*Math.exp(.23*scores[k])
          if(weight>.0001)groups[k].push({w:weight,share,x,y,probs})
        })
      }
    }
    const masts=groups.map((points,i)=>{
      const {features,...stats}=spatialProfile(points,anchors[i])
      if(training)return {...stats,features}
      const shape=predict(features,model.shape,families)
      const tiers=predict(features,model.tiers,labels.slice(3))
      return {...stats,shape,tiers}
    })
    return {size:32,mask,masts,shapeWeight:.4,tierWeight:.5}
  }
}

// Only move the old decision when enough distinct canvas is visible.
// The cap on log odds avoids absolute vetoes by an overconfident source.
export function blendOutline(base,mast,prior,contour,strength,agreement=0){
  const names=Object.keys(prior)
  const area=clamp((mast.area*1024-1.5)/9)
  const distinct=clamp((mast.separation-.34)/.49)
  const weight=area*Math.max(distinct*strength,.7*agreement)
  if(!weight)return base
  const p=normalized(names.map(k=>(1-weight)*Math.log(.0002+prior[k])+weight*Math.log(.001+contour[k])))
  const confidence=Math.max(...p)
  const weights=Object.fromEntries(Object.entries(base.weights).map(([k,x])=>[k,x*(1-weight)]))
  weights.contour=weight
  return {...base,confidence,weights,value:names[p.indexOf(confidence)]}
}

// Foreshortening weakens ownership. A broad run of the same shape is
// still useful across nearby masts when the gallery fit is weak. Never
// borrow tier counts from neighbors or propagate a minority shape.
export function sharedShape(ctx,mast){
  const {masts}=ctx.contour
  const [key,p]=Object.entries(mast.shape).sort((a,b)=>b[1]-a[1])[0]
  const other=masts.filter(q=>q!==mast&&q.area*1024>4&&Math.hypot(q.x-mast.x,q.y-mast.y)<.28)
  if(!other.length)return 0
  const agreement=other.reduce((sum,m)=>sum+m.shape[key],0)/other.length
  return clamp((p-.70)/.24)*clamp((agreement-.5)/.3)*clamp((.91-ctx.similarity)/.12)*
    clamp((mast.separation-.33)/.17)
}
