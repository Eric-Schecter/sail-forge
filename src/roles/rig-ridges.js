// Compare a candidate line with isolated poles, spars crossing fabric,
// vertical seams, and the atmosphere immediately above the peak.
const {min,max,abs,round}=Math
export function proposals(frame,candidates){
  const {rail,top,bx0,bx1}=frame
  const H=rail-top,L=bx1-bx0
  const seen=[]
  for(const line of candidates.slice().sort((a,b)=>b.score-a.score)){
    if(line.score<.062||line.earliest>rail-H*.27)continue
    const x=line.x,tip=line.earliest,x1=x+line.slope*(rail-tip)
    if(seen.some(b=>abs(x-b.x)<L*.052&&abs(x1-b.x-b.raw.slope*(rail-tip))<L*.046))continue
    seen.push({x,tip,x1,raw:line,railAt:rail})
    if(seen.length>=32)break
  }
  return seen
}
export function readings(frame,p,best){
  const {mask,light,w,rail,top,bx0,bx1}=frame
  const H=rail-top,L=bx1-bx0
  const {x,tip,x1,raw:r}=p
  const span=rail-tip,step=max(3,round(L*.016))
  const feature=[min(2,H/L),span/H,min(2,span/L),abs(r.slope)*4,r.score,r.score/best,
    r.high*2,r.bottom*3,r.cap*2,r.span/H*3,(x-bx0)/L,(x1-bx0)/L,
    min(abs(x-bx0),abs(x-bx1))/L*2]
  let isolated=0,longest=0
  for(let row=0;row<8;row++){
    let ink=0,pole=0,empty=0,n=0,pale=0,diff=0,wood=0
    for(let y=round(tip+row*span/8);y<round(tip+(row+1)*span/8);y++){
      const k=y*w+round(x+r.slope*(rail-y))
      if(k<step*3||k+step*3>=light.length)continue
      const a=min(light[k-1],light[k],light[k+1])
      const ridge=min(light[k-step],light[k+step])-a
      ink+=min(1,max(0,(186-a)/124))
      const clear=!mask[k-step]&&!mask[k+step]
      if(clear)empty++
      if(mask[k]&&a>156)pale++
      if(ridge>32)pole++
      diff+=max(0,min(1,ridge/90))
      const value=ridge>19&&clear&&a<170
      isolated=value?isolated+1:0
      longest=max(longest,isolated)
      const data=frame.data
      for(let offset=-1;offset<=1;offset++){
        const i=(k+offset)*4
        if(data[i]>data[i+1]+6&&data[i+1]>data[i+2]-4&&data[i+1]<155){wood++;break}
      }
      n++
    }
    feature.push(...[ink,pole,empty,pale,diff,wood].map(v=>n?v/n:0))
  }
  feature.push(longest/span*3)
  return feature
}
