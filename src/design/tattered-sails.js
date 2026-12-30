import {random,sample,mix,min,max} from '../mesh.js'

// A cut removes one warp-wide run of triangles. Leave at least one
// intact strip between runs, so every original lattice vertex still
// has a real face for its normal, GPU corner and sail-handling path.
export function sailcloth(shop,plan,salt,material,nx,ny,surface,cut=false){
  const wear=min(1,max(0,(plan.finish?.tatter??0)*.01))
  if(!wear){
    shop.grid(material,nx,ny,surface)
    return false
  }
  const rng=random(plan.seed^Math.imul(salt+1,0x75f4a7b5))
  if(cut==='lateen')return tearLateen(shop,material,nx,ny,surface,rng,wear)
  const square=cut===true
  const removed=new Uint8Array(2*nx*ny),cuts=[]
  const loss=new Float32Array(nx+1),shift=new Float32Array((nx+1)*(ny+1))
  // A slit starts on a diagonal and flares under the weight of the
  // surviving cloth. Keep the yard and both leeches intact.
  const cols=[]
  const fray=max(0,(wear-.34)/.66)
  const band=.25+.31*fray
  for(let i=2;i<nx-2;i++)cols.push(i)
  function pick(){
    const i=cols[Math.floor(rng()*cols.length)]
    for(let k=cols.length-1;k>=0;k--)if(Math.abs(i-cols[k])<3)cols.splice(k,1)
    return i
  }
  if(square){
    for(let i=1;i<nx;i++)loss[i]=wear*band*(.021+.32*rng()**2)
    const splits=max(1,Math.round(wear*nx*.201))
    for(let k=0;k<splits&&cols.length;k++){
      const i=pick(),side=rng()<.5?i:i+1
      const depth=max(1,Math.round(ny*band*wear*(k%3===0?.86+.14*rng():.27+.51*rng())))
      const start=ny-depth
      cuts.push({i,start})
      loss[side]=wear*band*(.424+.321*rng())
      loss[2*i+1-side]*=.18
      const neighbor=side+(side===i?-1:1)
      if(rng()<.69)loss[neighbor]=loss[side]*(.36+.47*rng())
      // Bound lateral spread per row, even next to a very short strip:
      // the UV triangles must keep the original winding under tension.
      const spread=(.008+.006*rng())*wear
      for(let j=start;j<ny;j++){
        const face=(j*nx+i)*2
        if(j!==start)removed[face]=1
        removed[face+1]=1
        const amount=(j+1-start)*spread
        shift[(j+1)*(nx+1)+i]=-amount
        shift[(j+1)*(nx+1)+i+1]=amount
      }
    }
  }
  // Staysails and battened panels remain attached along their edges.
  cols.length=0
  for(let i=2;i<nx-2;i++)cols.push(i)
  const holes=Math.round(wear*nx*(square?.113:.162))
  for(let k=0;k<holes&&cols.length;k++){
    const i=pick()
    const a=Math.floor((.103+(square?.409-.217*fray:.403)*rng())*ny)
    const n=1+Math.round(wear*(.01+.103*rng()**2)*ny)
    const wedge=rng()<.54
    for(let j=a;j<a+n;j++){
      const face=2*(j*nx+i)
      if(j>a||wedge)removed[face]=1
      if(j<a+n-1||!wedge)removed[face+1]=1
      const q=j*(nx+1)+i
      shift[q]=.63*(rng()-.54)
      shift[q+1]=.63*(rng()-.46)
    }
  }
  const cloth=(u,v,i=Math.round(u*nx),j=Math.round(v*ny))=>{
    const x=u+shift[j*(nx+1)+i]/nx
    const y=v-loss[i]*max(0,1+(v-1)/band)
    return surface(x,y)
  }
  cutGrid(shop,material,nx,ny,cloth,removed)
  if(!square)return false
  brokenFoot(shop,cloth,nx,ny,wear,rng,cuts)
  return true
}

// On a lateen v=0 is the long yard, v=1 the converging clew. Cutting
// perpendicular to the free foot (u=0) leaves those two anchors intact.
function tearLateen(shop,material,nx,ny,surface,rng,wear){
  const removed=new Uint8Array(2*nx*ny),cuts=[]
  const loss=new Float32Array(ny+1),shift=new Float32Array((nx+1)*(ny+1))
  const marked=material==='rose'
  // Keep the embroidered field whole. In bias-cut UVs a strip enters
  // the device only after crossing both its left and its bottom edge.
  const reach=sample(ny,v=>{
    if(!marked||v===1)return .48
    const left=(.49-v)/(1-v),low=(.139/(1-v)-.055)/.945
    return min(.48,max(left,low))
  })
  const slots=[]
  for(let j=2;j<ny-2;j++){
    slots.push(j)
    loss[j]=wear*reach[j]*(.041+.23*rng()**2)
  }
  const splits=max(1,Math.round(ny*.215*wear))
  for(let k=0;k<splits&&slots.length;k++){
    // Let one long split run up from the tack and a second closer to
    // the clew. Leave two whole strips between any two breaches.
    const near=k===0?slots.filter(j=>j<ny*.19):k===1?slots.filter(j=>j>ny*.61):[]
    const pool=near.length?near:slots
    const j=pool[Math.floor(rng()*pool.length)]
    for(let q=slots.length-1;q>=0;q--)if(Math.abs(j-slots[q])<3)slots.splice(q,1)
    const width=min(reach[j],reach[j+1])
    const depth=max(1,Math.floor(nx*width*wear*(k<2?.94+.06*rng():.52+.46*rng())))
    const side=rng()<.5?j:j+1
    loss[side]=wear*width*(.394+.31*rng())
    loss[2*j+1-side]*=.16
    cuts.push({i:j,start:nx-depth})
    for(let i=0;i<depth;i++){
      const f=2*(j*nx+i)
      removed[f]=1
      if(i+1<depth)removed[f+1]=1
    }
  }
  // Small holes above the coat of arms, isolated from the long cuts.
  const columns=[]
  for(let i=Math.ceil(nx*(marked?.72:.54));i<nx-2;i++)columns.push(i)
  const holes=Math.round(wear*(marked?3:6))
  for(let k=0;k<holes&&columns.length;k++){
    const i=columns[Math.floor(rng()*columns.length)]
    for(let q=columns.length-1;q>=0;q--)if(Math.abs(i-columns[q])<3)columns.splice(q,1)
    const n=1+Math.round(wear*rng())
    const start=2+Math.floor(rng()*(Math.floor(ny*(marked?.21:.57))-n-1))
    for(let j=start;j<start+n;j++){
      const f=2*(j*nx+i)
      removed[f]=1
      if(j+1<start+n)removed[f+1]=1
      shift[j*(nx+1)+i]=.53*(rng()-.5)
    }
  }
  const cloth=(u,v,i=Math.round(u*nx),j=Math.round(v*ny))=>
    surface(u+loss[j]*max(0,1-u/reach[j])+shift[j*(nx+1)+i]/nx,v)
  cutGrid(shop,material,nx,ny,cloth,removed)
  brokenFoot(shop,(s,t)=>cloth(1-t,s),ny,nx,wear,rng,cuts,true)
  return true
}

function cutGrid(shop,material,nx,ny,cloth,removed){
  const faces=[],rows=[0]
  for(let j=0;j<ny;j++){
    for(let i=j*2*nx;i<(j+1)*2*nx;i++)if(!removed[i])faces.push(i)
    rows.push(faces.length)
  }
  shop.grid(material,nx,ny,cloth,false,{faces,rows})
}

function brokenFoot(shop,cloth,nx,ny,wear,rng,cuts,lateen=false){
  // The foot of a lateen is the first column. Bind its threads in
  // original grid coordinates, even after the surviving strips curl up.
  const bind=lateen?(line,x,y,u,v)=>shop.seam?.(line,1-y,x,1-v,u):shop.seam
  // Split the bolt rope at the actual breaches. Sample the remaining
  // hem at each grid point so the binding stays on it through stowage.
  let from=0
  for(const {i} of [...cuts.sort((a,b)=>a.i-b.i),{i:nx}]){
    const edge=sample(i-from,(_,k)=>cloth((from+k)/nx,1)[0])
    const hem=shop.tube('hemp',edge,.039-.016*wear,5)
    bind?.(hem,from/nx,1,i/nx,1)
    from=i+1
  }
  // Unravel a few cords along the empty slot. Each one is a tapered
  // mesh tied to the moving cloth, not an alpha test on its texture.
  for(const {i,start} of cuts){
    const left=i/nx,right=(i+1)/nx
    for(const side of [0,1]){
      if(side&&rng()>.67*wear)continue
      const x=side?right:left,y=(start+(side?0:1))/ny
      if(y>=1)continue
      const span=.28+.67*rng()
      const along=.24+.31*rng()
      const end=mix(x,side?left:right,along)
      const last=mix(y,1,span)
      const fibre=sample(4,q=>{
        const v=mix(y,last,q)
        const a=cloth(x,v)[0],b=cloth(side?left:right,v)[0]
        return a.lerp(b,along*q*(.75+.5*rng()))
      })
      const strand=shop.tube('hemp',fibre,.021,4,.006)
      bind?.(strand,x,y,end,last)
    }
  }
}
