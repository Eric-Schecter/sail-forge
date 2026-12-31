// A reference is represented by *properties*, never its ID or its rank in
// the catalog. The same routine produces training and browser inputs.
export const referenceSlots=2
export const metaSize=4
export const featureVersion='ship-context-1'
export const contextSize=outputs=>referenceSlots*(metaSize+outputs)

// A free V2 prediction cannot express these construction features. Only
// propose the special layout to the editor if the description agrees both
// lexically and semantically, with a clear lead over the next candidate.
export function structuralReference(ranked){
  const [hit,other]=ranked
  if(!hit||hit.alias||hit.cosine==null||hit.cosine<.62||hit.lexical<.10||
    hit.score-(other?.score??0)<.075)return
  const d=hit.card.centre?.deck
  if(d?.twin||d?.carapace||d?.guns>2)return {card:hit.card,kind:'semantic',weight:.5}
}

export function selectReferences(ranked,text){
  const first=ranked[0]
  if(!first)return []
  const named=ranked.filter(r=>r.alias)
  if(named.length){
    const q=text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'')
    const chosen=first.exact?[first]:named.slice(0,referenceSlots)
    // Keep named references in mention order so the two slots can learn
    // different jobs. Do not infer a hull or rig assignment in this step.
    return chosen.sort((a,b)=>q.indexOf(a.alias)-q.indexOf(b.alias)).map(r=>({
      card:r.card,kind:r.exact?'exact':'alias',weight:r.exact?1:chosen.length===1?.75:.55
    }))
  }
  const margin=first.score-(ranked[1]?.score??0)
  // Ambiguous neighbours compete with the user's description. Suppress
  // weak matches rather than always returning the nearest training ship.
  if(first.cosine==null||first.cosine<.65||margin<.012&&first.cosine<.76)return []
  const weight=Math.min(.50,.15+(first.cosine-.65)*1.6+Math.min(.12,margin))
  return [{card:first.card,kind:'semantic',weight}]
}

function value(plan,key){
  const {deck,rig:{masts}}=plan
  if(key==='aspect')return plan.length/plan.beam
  if(key==='length')return plan.length
  if(key.startsWith('mix'))return plan.hullMix[Number(key[3])]
  if(key==='count')return masts.length
  if(key==='rowing')return Number(deck.oars>0)
  if(['ram','neck','bulwark','thwarts','lattice'].includes(key))return Number(!!deck[key])
  if(key.startsWith('sail'))return masts[Number(key[4])]?.sail
  const [group,k]=key.split('.')
  if(/^m\d$/.test(group)){
    const i=Number(group[1]),m=masts[i]
    if(!m)return
    return k==='x'?m.x-(masts.length===1?50:17+64*i/(masts.length-1)):m[k]
  }
  if(!masts.length&&(group==='rig'||group==='paint'&&!['trim','wood'].includes(k)))return
  if(group==='deck'&&k==='oars'&&!deck.oars)return
  return plan[group]?.[k]
}

export function referenceEncoder(schema,center,scale){
  const {reg,classes,outputs}=schema
  const groups=Object.entries(classes),cache=new WeakMap()
  function encodeCard(card){
    if(cache.has(card))return cache.get(card)
    const p=card.baseline,vec=new Float32Array(outputs)
    reg.forEach((key,i)=>{
      const a=value(p,key)
      if(Number.isFinite(a))vec[i]=Math.max(-3,Math.min(3,(a-center[i])/scale[i]))*2
    })
    let offset=reg.length
    for(const [key,options] of groups){
      const index=options.indexOf(value(p,key))
      if(index>=0)vec[offset+index]=4
      offset+=options.length
    }
    cache.set(card,vec)
    return vec
  }
  return refs=>{
    const context=new Float32Array(contextSize(outputs))
    for(const [i,{card,kind,weight}] of refs.slice(0,referenceSlots).entries()){
      const pos=i*(outputs+metaSize)
      context[pos]=weight
      context[pos+1]=kind==='exact'?1:0
      context[pos+2]=kind==='alias'?1:0
      context[pos+3]=kind==='semantic'?1:0
      const encoded=encodeCard(card)
      for(let j=0;j<outputs;j++)context[pos+metaSize+j]=weight*encoded[j]
    }
    return context
  }
}
