// Signed, per-row scaled int8 matrices. ReLU between dense layers.
const {exp,max}=Math
export const decode=entries=>entries.map(({w,k,b})=>({k,b,w:new Int8Array(Uint8Array.from(atob(w),c=>c.charCodeAt(0)).buffer)}))
export function infer(input,layers,t=1){
  let x=input
  for(const part of layers){
    const {b,w,k}=part
    const out=new Float32Array(b.length),final=part===layers.at(-1)
    for(let j=0;j<b.length;j++){
      let sum=0
      for(let i=0,start=x.length*j;i<x.length;i++)sum+=x[i]*w[start+i]
      const z=sum*k[j]+b[j]
      out[j]=final?z:max(0,z)
    }
    x=out
  }
  const peak=max(...x)
  const scores=Array.from(x,v=>exp((v-peak)/t))
  const denom=scores.reduce((a,b)=>a+b,0)
  return scores.map(s=>s/denom)
}
