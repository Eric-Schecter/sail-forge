// Pool after name masking. No ship name, card index, or combination ID
// enters the fusion head. The same bag of clauses has the same input.
export const compositionRevision='clause-ensemble-1'
export const compositionClasses={
  mood:['keep','spectral','grim','regal','mighty','light'],
  device:['keep','house','court','plain'],
  shell:['keep','steel','iron','copper','wood']
}
export const compositionReg=['tatter','ghostlight','coverage','thickness','shine']
export function identityContext({paint,deck,rig}){
  return [
    Number(!!paint.emblem),Number([7,8].includes(paint.emblem)),
    Number(!!paint.border),deck.decor/2,
    deck.oars/28,deck.guns/2,(deck.ram||0)/60,
    rig.masts.length/5,Number(rig.masts.some(m=>m.sail==='lateen'))
  ]
}
export function meanClauses(vectors){
  if(vectors.length===1)return vectors[0]
  const mean=new Float32Array(512)
  for(const v of vectors)for(let i=0;i<mean.length;i++)mean[i]+=v[i]/vectors.length
  return mean
}
