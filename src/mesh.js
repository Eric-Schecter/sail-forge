import * as T from 'three'

export const vec = (x=0,y=0,z=0) => new T.Vector3(x,y,z)
export const {sin, cos, PI, pow, abs, sqrt, max, min} = Math
export const mix = (a,b,t) => a + (b-a)*t
export const sample = (n,f) => Array.from({length:n+1}, (_,i)=>f(i/n,i))
export function random(seed) {
  return () => {
    let x = seed = (seed+0x6d2b79f5)|0
    x = Math.imul(x^x>>>15, x|1)
    x ^= x + Math.imul(x^x>>>7, x|61)
    return ((x^x>>>14)>>>0)/4294967296
  }
}

// Append indexed primitives directly to one buffer per part and finish.
// All rods are capped meshes, so glTF viewers don't need wide line support.
export function workshop(materials,record) {
  const batches = new Map()
  let part = 'Hull'
  let detail,latest
  const batch = (m,kind,a,b) => {
    const key = part+' / '+m
    if (!batches.has(key)) batches.set(key, {m,p:[],uv:[],colors:[],ix:[]})
    const entry=batches.get(key)
    // A material can project its grain in the primitive's own coordinates.
    // Do this before batching so the incremental and GLB paths agree.
    entry.project=materials?.[m]?.project?.(part,kind,a,b)
    latest=key
    record?.(key,entry.ix,detail)
    return entry
  }
  function vertex(b,p,u=0,v=0,k=1) {
    b.p.push(p.x,p.y,p.z)
    if(b.project)b.project(b.uv,u,v,p)
    else b.uv.push(u,v)
    const shade=min(1,max(0,k))
    b.colors.push(shade,shade,shade)
    return b.p.length/3-1
  }
  function quad(b,i,j,k,l) { b.ix.push(i,j,l,j,k,l) }
  // A grid may be filled in several calls. Row zero lays out the first
  // boundary and subsequent rows create the same two triangles per cell.
  function openGrid(m,nx,ny,fn,flip=false,cut) {
    const b = batch(m,'grid',nx,ny), w=nx+1, first=b.p.length/3
    let next=0,faces=0
    const range={mesh:part+' / '+m,first,nx,ny}
    function fill(last){
      for(;next<=last;next++){
        const j=Math.floor(next/w),i=next-j*w
        const u=i/nx, v=j/ny, a=fn(u,v,i,j)
        if(Array.isArray(a))vertex(b,...a)
        else vertex(b,a,u,v)
      }
    }
    function throughFace(end){
      const until=min(cut?.faces.length??2*nx*ny,end)
      for(;faces<until;faces++){
        // Cut panels omit faces, never lattice points. Wind, lines and
        // morphs still address precisely the same (row,column) vertices.
        const face=cut?cut.faces[faces]:faces
        const cell=face>>1,row=Math.floor(cell/nx)+1,offset=cell+row+nx+1
        fill(offset)
        const k=first+offset,a=flip?k-1:k-w,c=flip?k-w:k-1
        if(face&1)b.ix.push(a,k,c)
        else b.ix.push(k-w-1,a,c)
      }
      return range
    }
    function through(row){
      if(!row)fill(nx)
      return throughFace(cut?cut.rows[row]:row*nx*2)
    }
    return {range,through,throughFace}
  }
  function grid(m,nx,ny,fn,flip=false,cut){
    return openGrid(m,nx,ny,fn,flip,cut).through(ny)
  }
  function endCap(m,rows,flip,spans=1,camber) {
    const b=batch(m,'cap',flip)
    const face=(a,c,d)=>flip?b.ix.push(a,d,c):b.ix.push(a,c,d)
    // Match the deck's transverse subdivisions. Only the keel vertex is
    // shared by the first fan. Both outer edges come straight from the skin.
    if(spans>1){
      let previous=vertex(b,rows[0],.325,0)
      for(let j=1;j<rows.length;j++){
        const p=rows[j],v=j/(rows.length-1),first=b.p.length/3
        for(let i=0;i<=spans;i++){
          const q=2*i/spans-1
          const x=p.x+(camber?.[j]??0)*(1-q*q)
          const k=vertex(b,vec(x,p.y,p.z*q),.65*i/spans,v*1.42,.58+.4*v)
          if(!i)continue
          if(j===1)face(previous,k,k-1)
          else{
            face(previous+i-1,previous+i,k-1)
            face(previous+i,k,k-1)
          }
        }
        previous=first
      }
      return
    }
    let left=vertex(b,rows[0],.325,0),right=left
    for(let i=1;i<rows.length;i++){
      const p=rows[i],v=i/(rows.length-1)
      const l=vertex(b,vec(p.x,p.y,-p.z),0,v*1.42,.58+.4*v)
      const r=vertex(b,p,.65,v*1.42,.58+.4*v)
      if(left!==right)face(left,right,l)
      face(right,r,l)
      left=l;right=r
    }
  }
  function box(m,p,w,h,d,ry=0,rz=0) {
    const b=batch(m,'box',w,h), q=new T.Quaternion().setFromEuler(new T.Euler(0,ry,rz))
    const pts=Array.from({length:8},(_,i)=>vec(i&1?w/2:-w/2, i&2?h/2:-h/2, i&4?d/2:-d/2).applyQuaternion(q).add(p))
    for (const [a,c,e,f] of [[4,5,7,6],[1,0,2,3],[2,6,7,3],[0,1,5,4],[5,1,3,7],[0,4,6,2]]) {
      const n=b.p.length/3
      vertex(b,pts[a],0,0); vertex(b,pts[c],1,0); vertex(b,pts[e],1,1); vertex(b,pts[f],0,1)
      quad(b,n,n+1,n+2,n+3)
    }
  }
  function tube(m,pts,r,n=6,end=r) {
    const b=batch(m,'tube',pts,r), steps=pts.length-1
    let A, index=b.p.length/3
    for(let i=0;i<=steps;i++) {
      const dir=pts[min(steps,i+1)].clone().sub(pts[max(0,i-1)]).normalize()
      if (!A) A=abs(dir.y)>.95 ? vec(1,0,0) : vec(0,1,0)
      const B=vec().crossVectors(dir,A).normalize()
      A=vec().crossVectors(B,dir).normalize()
      const radius=mix(r,end,i/steps)
      for (let j=0;j<n;j++) {
        const a=j/n*PI*2
        const k=vertex(b,pts[i].clone().addScaledVector(A,radius*cos(a)).addScaledVector(B,radius*sin(a)),i/steps,j/n)
        const l=j ? k-1 : k+n-1
        if (i) quad(b,l-n,k-n,k,l)
      }
    }
    for (const side of [0,1]) {
      const o=index+side*steps*n
      const base=b.p.length/3
      for(let i=0;i<n;i++) {
        vertex(b,vec().fromArray(b.p,(o+i)*3),.5+.5*cos(i/n*PI*2),.5+.5*sin(i/n*PI*2))
        if (i>1) b.ix.push(base,side?base+i-1:base+i,side?base+i:base+i-1)
      }
    }
    return {mesh:part+' / '+m,first:index,steps,sides:n}
  }
  function rod(m,a,b,r,n=8,end=r) { return tube(m,[a,b],r,n,end) }
  function rope(a,b,r=.023,sag=.12,m='cord') {
    if (sag===0) return rod(m,a,b,r,5)
    return tube(m,sample(6,t=>a.clone().lerp(b,t).add(vec(0,-sag*4*t*(1-t),0))),r,5)
  }
  function bead(m,p,r,h=r,d=r) {
    const b=batch(m,'bead'),n=10
    const south=vertex(b,vec(p.x,p.y-h,p.z))
    for(let row=1;row<6;row++){
      const l=(row/6-.5)*PI
      for(let j=0;j<n;j++){
        const a=j/n*2*PI
        const k=vertex(b,vec(p.x+cos(l)*cos(a)*r,p.y+sin(l)*h,p.z+cos(l)*sin(a)*d))
        const prev=j?k-1:k+n-1
        if(row===1)b.ix.push(south,prev,k)
        else quad(b,prev-n,prev,k,k-n)
      }
    }
    const north=vertex(b,vec(p.x,p.y+h,p.z))
    for(let j=0;j<n;j++)b.ix.push(north,north-n+j,north-n+(j+n-1)%n)
    return {mesh:part+' / '+m,first:south,count:north-south+1}
  }
  function finish(scale) {
    record?.()
    const root=new T.Group()
    for(const [name,{p,uv,colors,ix,m}] of batches) {
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(p,3))
      if(materials[m].map)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      if(materials[m].vertexColors)g.setAttribute('color',new T.Uint8BufferAttribute(colors.map(c=>Math.round(c*255)),3,true))
      g.setIndex(ix)
      g.scale(scale,scale,scale)
      g.computeVertexNormals()
      if(materials[m].normalMap){
        g.computeTangents()
        // Some end closures have collapsed UVs. Export a valid local frame
        // at their tips without splitting vertices or changing the silhouette.
        const {normal,tangent}=g.attributes,v=new T.Vector3()
        for(let i=0;i<tangent.count;i++){
          const length=v.fromBufferAttribute(tangent,i).lengthSq()
          if(Math.abs(length-1)<.00005)continue
          const x=normal.getX(i),y=normal.getY(i),z=normal.getZ(i)
          if(Math.abs(x)<.85)v.set(0,z,-y)
          else v.set(y,-x,0)
          if(!v.lengthSq())v.set(1,0,0)
          v.normalize()
          tangent.setXYZW(i,v.x,v.y,v.z,1)
        }
      }
      const mesh=new T.Mesh(g,materials[m])
      mesh.name=name
      mesh.castShadow=mesh.receiveShadow=true
      root.add(mesh)
    }
    return root
  }
  return { grid,openGrid,endCap,box,tube,rod,bead,rope,finish,
    // A synchronous inspection of in-progress CPU geometry. The reader
    // must copy the samples it needs before the next primitive appends.
    inspect:read=>read(batches,latest,detail),
    note:label=>{detail=label},part:name=>{part=name;detail=undefined} }
}
