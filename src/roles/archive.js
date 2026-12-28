// Small stored ZIP. Entries are already binary GLBs with compressed textures.
// Build a Blob from parts to avoid making another copy of all three meshes.
const table=Uint32Array.from({length:256},(_,n)=>{
  let c=n
  for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1
  return c>>>0
})
function checksum(bytes){
  let v=0xffffffff
  for(let i=0;i<bytes.length;i++)v=table[(v^bytes[i])&255]^(v>>>8)
  return (v^0xffffffff)>>>0
}
function header(length,values){
  const bytes=new Uint8Array(length),view=new DataView(bytes.buffer)
  for(const [offset,n,value] of values){
    if(n===2)view.setUint16(offset,value,true)
    else view.setUint32(offset,value,true)
  }
  return bytes
}
export function archive(entries){
  const parts=[],central=[],now=new Date()
  const time=now.getHours()<<11|now.getMinutes()<<5|now.getSeconds()>>1
  const date=(now.getFullYear()-1980)<<9|(now.getMonth()+1)<<5|now.getDate()
  let start=0,indexSize=0
  for(const {name,bytes} of entries){
    const filename=new TextEncoder().encode(name),size=bytes.byteLength
    const h=header(30,[[0,4,0x04034b50],[4,2,20],[6,2,0x800],[10,2,time],[12,2,date],[14,4,checksum(bytes)],[18,4,size],[22,4,size],[26,2,filename.length]])
    const c=header(46,[[0,4,0x02014b50],[4,2,20],[42,4,start]])
    c.set(h.subarray(4),6)
    parts.push(h,filename,bytes)
    central.push(c,filename)
    start+=30+filename.length+size
    indexSize+=46+filename.length
  }
  const footer=header(22,[[0,4,0x06054b50],[8,2,entries.length],[10,2,entries.length],[12,4,indexSize],[16,4,start]])
  return new Blob([...parts,...central,footer],{type:'application/zip'})
}
