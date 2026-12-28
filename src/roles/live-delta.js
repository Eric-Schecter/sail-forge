// Compare actual indexed positions in ship-local metres. The batching order
// can change when another yard, row of guns or a window is inserted. Looking
// at GPU upload spans alone would light up unchanged parts of those batches.
function faceLookup(mesh){
  const p=mesh.attributes.position.array,ix=mesh.index.array
  const count=ix.length/3,size=2**Math.ceil(Math.log2(count))
  const head=new Uint32Array(size),next=new Uint32Array(count)
  // Many stations have hundreds of vertices sharing X. Use XYZ to narrow
  // the search, then check every coordinate exactly. Zero ends each chain.
  const bucket=(v,k)=>(v[k]*2097143+v[k+1]*738581+v[k+2]*1310719)&(size-1)
  for(let face=0;face<count;face++){
    const id=bucket(p,ix[face*3]*3)
    next[face]=head[id]
    head[id]=face+1
  }
  return (pos,indices,j)=>{
    const id=bucket(pos,indices[j]*3)
    search: for(let i=head[id];i;i=next[i-1]){
      const k=(i-1)*3
      for(let d=0;d<3;d++){
        const a=ix[k+d]*3,b=indices[j+d]*3
        if(p[a]!==pos[b]||p[a+1]!==pos[b+1]||p[a+2]!==pos[b+2])continue search
      }
      return true
    }
    return false
  }
}

export function changedSurfaces(parts,previous,input){
  if(input.done||['cloth','paint','symbol','edge'].includes(input.key))return []
  const spans=[]
  function add(firstVertex,vertexCount,cloth){
    const last=spans.at(-1)
    if(last?.cloth===cloth&&last.firstVertex+last.vertexCount===firstVertex)last.vertexCount+=vertexCount
    else spans.push({firstVertex,vertexCount,cloth})
  }
  for(const {mesh,geometry:g,firstVertex,vertexCount} of parts){
    const old=previous.get(mesh.name)
    // Rigging stays in its own material. One-pixel lines on the ropes
    // would make them look like the signal graph we reserve for inspection.
    if(old===g||/ \/ (cord|hemp|tar)$/.test(mesh.name)||mesh.name.startsWith('Standing rigging /'))continue
    const cloth=!!mesh.userData.sailRanges?.some(r=>r.kind&&r.kind!=='flag')
    if(!old){add(firstVertex,vertexCount,cloth);continue}
    const seen=faceLookup(old),pos=g.attributes.position.array,indices=g.index.array
    for(let i=0;i<indices.length;i+=3)if(!seen(pos,indices,i))add(firstVertex+i,3,cloth)
  }
  return spans
}
