// A mast-aligned patch in sail-height units. Summaries keep silhouettes,
// spar and rigging contrast, and thin horizontal edges (battens, yardarms).
// No ship titles, colours by nationality or class identifiers are inputs.
export const forms=['other','lateen','gaff','lug','square1','square2','square3','square4','bare']
export function panel({mask,light,w},a){
  const n=16,d=new Uint8Array(n*n*3),h=light.length/w
  const span=a.railAt-a.tip,step=Math.max(1,Math.round(span/110))
  const delta=Math.max(1,Math.round(span*.014))
  if(span<18||!Number.isFinite(a.x1))return d
  for(let j=0;j<n;j++){
    const low=Math.round(a.tip+(.005+j*.057)*span)
    const high=Math.round(a.tip+(.005+(j+1)*.057)*span)
    for(let i=0;i<n;i++){
      let count=0,body=0,ink=0,edges=0
      const l=(i-8)*.040*span,r=(i-7)*.040*span
      for(let y=Math.max(delta,low);y<Math.min(h-delta,high);y+=step){
        const x=a.x1+(a.x-a.x1)*(y-a.tip)/span
        for(let u=Math.max(0,Math.round(x+l));u<Math.min(w,Math.round(x+r));u+=step){
          const k=y*w+u,f=light[k]
          count++
          if(!mask[k])continue
          body++
          ink+=Math.max(0,Math.min(1,(180-f)/110))
          const ridge=Math.min(light[k-delta*w],light[k+delta*w])-f
          if(ridge>20)edges+=Math.min(1,ridge/68)
        }
      }
      if(count){
        const p=(j*n+i)*3
        d[p]=Math.round(255*body/count)
        d[p+1]=Math.round(255*ink/count)
        d[p+2]=Math.min(255,Math.round(1275*edges/count))
      }
    }
  }
  return d
}
