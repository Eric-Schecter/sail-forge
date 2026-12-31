import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'

// Reuse the float16 grid cache written by patches.py in browser-plan tests.
// A table avoids requiring native Float16Array support on Node 22.
const decode=Float32Array.from({length:65536},(_,i)=>{
  const exp=i>>10&31,f=i&1023
  return (i&32768?-1:1)*(exp===31?NaN:exp?(1+f/1024)*2**(exp-15):f*2**-24)
})
export function tokens(path){
  const hash=createHash('sha256').update(readFileSync(path)).digest('hex')
  const bytes=readFileSync('research/vision/tokens/'+hash+'.npy')
  const start=10+bytes.readUInt16LE(8)
  if(bytes.length-start!==257*384*2||!bytes.toString('ascii',10,start).includes('<f2'))
    throw Error('Expected 257x384 little endian float16 token grid')
  const raw=new Uint16Array(bytes.buffer,bytes.byteOffset+start,257*384)
  const all=new Float32Array(raw.length)
  for(let i=0;i<raw.length;i++)all[i]=decode[raw[i]]
  const vector=all.subarray(0,384)
  const norm=Math.hypot(...vector)
  for(let j=0;j<vector.length;j++)vector[j]/=norm
  return {vector,patches:all.subarray(384)}
}
