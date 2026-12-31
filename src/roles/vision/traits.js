// Visual measurements for distant references. No class labels or object names.
// Work only in the original crop; the grey letterbox is never part of a palette.
const unit=x=>Math.max(0,Math.min(1,x))
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
const chroma=c=>Math.max(...c)-Math.min(...c)
const light=c=>.25*c[0]+.65*c[1]+.10*c[2]
const quantile=(values,f)=>values.sort((a,b)=>a-b)[Math.floor(f*(values.length-1))]

// Compare normalized DINO patches with a background prototype from the
// perimeter. A low-contrast / very narrow grid should not invent a mask.
function saliency(patches,{x,y,w,h}){
  const grid=new Float32Array(256)
  if(!patches||Math.min(w,h)<56)return grid
  const background=new Float32Array(384),tiles=[]
  for(let i=0;i<256;i++){
    const u=14*(i%16)+7-x,v=14*(i>>4)+7-y
    const edge=Math.min(u,v,w-u,h-v)
    if(edge<0)continue
    const p=patches.subarray(i*384,i*384+384)
    const norm=Math.hypot(...p)||1
    if(edge<14)for(let j=0;j<384;j++)background[j]+=p[j]/norm
    tiles.push({p,norm,i})
  }
  const length=Math.hypot(...background)||1
  for(const {p,norm,i} of tiles){
    let dot=0
    for(let j=0;j<384;j++)dot+=background[j]*p[j]
    grid[i]=1-dot/(length*norm)
  }
  const scores=tiles.map(({i})=>grid[i])
  const lo=quantile(scores,.25),width=Math.max(.12,quantile(scores,.93)-lo)
  return grid.map(s=>unit((s-lo)/width))
}

// Merge nearby tones and favor distinctive colors over neutral backgrounds.
function palette(points){
  const bins=new Map()
  for(const {rgb,weight} of points){
    const k=(rgb[0]>>5)*64+(rgb[1]>>5)*8+(rgb[2]>>5)
    const bin=bins.get(k)??{sum:[0,0,0],mass:0}
    bin.mass+=weight
    for(let j=0;j<3;j++)bin.sum[j]+=weight*rgb[j]
    bins.set(k,bin)
  }
  const colors=Array.from(bins.values(),b=>({rgb:b.sum.map(x=>x/b.mass),mass:b.mass}))
  for(const a of colors){
    let mass=0
    for(const b of colors)mass+=b.mass*unit(1-distance(a.rgb,b.rgb)/72)
    a.score=mass**.65*(.32+chroma(a.rgb)/65)
  }
  const primary=colors.sort((a,b)=>b.score-a.score)[0].rgb
  const accent=colors.find(c=>distance(primary,c.rgb)>97)?.rgb
  return {primary:primary.map(Math.round),accent:accent?.map(Math.round)}
}

export function measureTraits(sample,patches){
  const {rgba,x,y,w,h}=sample,heat=saliency(patches,sample)
  const nx=Math.ceil(w/3),ny=Math.ceil(h/3)
  const points=[],edge=[]
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const u=x+Math.floor((i+.5)*w/nx),v=y+Math.floor((j+.5)*h/ny)
    const offset=4*(224*v+u)
    const rgb=[rgba[offset],rgba[offset+1],rgba[offset+2]]
    const score=heat[Math.floor(v/14)*16+Math.floor(u/14)]
    points.push({rgb,i,j,score,luma:light(rgb)})
    if(!i||!j||i===nx-1||j===ny-1)edge.push(rgb)
  }
  const bg=[0,1,2].map(k=>quantile(edge.map(p=>p[k]),.5))
  const spread=quantile(edge.map(p=>distance(p,bg)),.75)
  const flat=unit(1-spread/88)
  const xs=new Float64Array(nx),ys=new Float64Array(ny)
  let mass=0,texture=0,aligned=0,contrast=0,dark=0,lights=0
  for(const p of points){
    const {i,j,rgb,score,luma}=p
    const color=unit((distance(rgb,bg)-14)/56)
    const center=Math.sin((i+.5)/nx*Math.PI)*Math.sin((j+.5)/ny*Math.PI)
    const a=flat*color+(1-flat)*(.12*center+.88*score**2)
    p.weight=.002+a*(.65+.35*score)
    // In a busy setting, use a tighter core for the silhouette than for
    // palette sampling. This keeps scenery on the edges out of the bounds.
    const core=a*(flat+(1-flat)*(.03+score**4*center))
    xs[i]+=core;ys[j]+=core;mass+=a
    const at=j*nx+i
    const dx=i?Math.abs(luma-points[at-1].luma):0
    const dy=j?Math.abs(luma-points[at-nx].luma):0
    const detail=unit((dx+dy-10)/54)*a
    texture+=detail
    aligned+=detail*Math.abs(dx-dy)/(dx+dy||1)
    contrast+=color
    if(luma<46)dark++
    if(i&&j&&i+1<nx&&j+1<ny&&luma>95&&
      [at-1,at+1,at-nx,at+nx].every(k=>luma>points[k].luma+42))lights++
  }
  // Trim isolated pixels using weighted extents, then compare reflected
  // silhouettes about the measured centre rather than the canvas centre.
  function bound(bins,reverse){
    const trim=bins.reduce((n,b)=>n+b,0)*.035
    let sum=0
    for(let k=0;k<bins.length;k++){
      const i=reverse?bins.length-1-k:k
      sum+=bins[i]
      if(sum>trim)return i
    }
    return reverse?bins.length-1:0
  }
  const left=bound(xs,false),right=bound(xs,true),top=bound(ys,false),bottom=bound(ys,true)
  const aspect=(right-left+1)*w/nx/((bottom-top+1)*h/ny)
  let shared=0,total=0
  for(const {i,j,weight} of points){
    if(i<left||i>right)continue
    const mirror=points[j*nx+left+right-i]
    shared+=Math.min(weight,mirror.weight)
    total+=weight
  }
  const symmetry=unit(shared/(total||1))
  const density=unit(texture/(mass||1))
  const axial=texture>1?aligned/texture:.5
  const reliability=unit((Math.min(mass,contrast)/points.length-.025)/.16)*
    unit(Math.min(w,h)/48)
  const flecks=unit((dark/points.length-.66)*5)*unit((lights-3)*60/points.length)
  const colors=palette(points)
  if(flecks>.05)colors.primary=bg
  return {...colors,aspect,symmetry,density,axial,reliability,flecks}
}
