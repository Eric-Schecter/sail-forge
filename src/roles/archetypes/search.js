import {assetBytes,moduleSource} from './assets.js'

export const modelId='Xenova/bge-small-zh-v1.5'
const fold=text=>text.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/[^a-z0-9\p{Script=Han}]+/gu,' ').trim()
const english=q=>!/\p{Script=Han}/u.test(q)
const grams=text=>{
  const parts=new Set()
  for(const word of fold(text).split(' ')){
    if(/^[a-z0-9]+$/.test(word))parts.add(word)
    else for(let i=1;i<word.length;i++)parts.add(word.slice(i-1,i+1))
  }
  return parts
}
function aliasIn(text,name){
  if(/^[a-z0-9 ]+$/.test(name))return (' '+text+' ').includes(' '+name+' ')
  return text.includes(name)
}
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0)

// A weak neighbour or two distinct names are suggestions, not a design.
export function selection(results){
  const first=results[0]
  if(!first)return 'empty'
  if(results.filter(r=>r.alias).length>1)return 'multiple'
  if(first.alias)return 'single'
  const weak=first.cosine===null?first.lexical<.1:first.cosine<.58&&first.lexical<.1
  return weak?'weak':'single'
}
async function loadBert(){
  const base='runtime/ort-wasm-simd-threaded.'
  const dir='models/'+modelId+'/'
  const files=['onnx/model_quantized.onnx','config.json','tokenizer.json','tokenizer_config.json']
  // Download the model, tokenizer and runtime together. A tokenizer metadata
  // probe may read a file twice, so serve all library requests from this batch.
  const [resources,binary,library,factory]=await Promise.all([
    Promise.all(files.map(async file=>[new URL(dir+file,location.href).href,await assetBytes(dir+file)])),
    assetBytes(base+'wasm'),moduleSource('runtime/transformers.min.js'),moduleSource(base+'mjs')
  ])
  const data=new Map(resources)
  const urls=[library,factory].map(v=>typeof v==='string'?v:URL.createObjectURL(v))
  try{
    const {env,BertTokenizer,BertModel}=await import(/* @vite-ignore */ urls[0])
    env.allowRemoteModels=false
    env.allowLocalModels=true
    env.localModelPath=new URL('./models/',location.href).pathname
    env.useBrowserCache=env.useWasmCache=false
    env.fetch=async path=>{
      const bytes=data.get(new URL(path,location.href).href)
      if(!bytes)return new Response(null,{status:404})
      return new Response(bytes,{headers:{'Content-Length':String(bytes.byteLength)}})
    }
    const wasm=env.backends.onnx.wasm
    wasm.wasmPaths={mjs:urls[1]}
    wasm.wasmBinary=new Uint8Array(binary)
    wasm.numThreads=1
    try{
      return await Promise.all([
        BertTokenizer.from_pretrained(modelId,{local_files_only:true}),
        BertModel.from_pretrained(modelId,{device:'wasm',dtype:'q8',local_files_only:true})
      ])
    }finally{
      data.clear()
      delete wasm.wasmBinary
    }
  }finally{
    for(const url of urls)if(url.startsWith('blob:'))URL.revokeObjectURL(url)
  }
}

export async function encoder(){
  const [tokenizer,model]=await loadBert()
  return async texts=>{
    const inputs=tokenizer(texts,{padding:true,truncation:true,max_length:512})
    const result=await model(inputs)
    return result.last_hidden_state.slice(null,0).normalize(2,-1).tolist()
  }
}

export function retriever(cards){
  const rows=cards.map(card=>{
    const aliases=[card.name,card.en,...card.aliases].map(fold).filter(Boolean)
    const zh=[card.name,card.context,card.use,card.description].filter(Boolean).join('。')
    const en=[card.en,card.descriptionEn||card.description].join('. ')
    return {card,aliases,zh,en,terms:grams([zh,en,...aliases].join(' '))}
  })
  // Regional and historical clues should carry more weight than frequent
  // terms such as "hull" and "甲板". Count a term at most once per ship.
  const counts=new Map()
  for(const {terms} of rows)for(const term of terms)counts.set(term,(counts.get(term)||0)+1)
  const weight=t=>Math.log((rows.length+1)/(1+(counts.get(t)||0)))+.25
  // The signature includes document order and text so a stale index cannot
  // accidentally assign embeddings to the wrong hull.
  const documents=rows.flatMap(r=>[r.zh,r.en])
  const signature=JSON.stringify([modelId,'q8-cls-v1',documents])
  let encode,index
  async function ready(indexData){
    const [run,prebuilt]=await Promise.all([encoder(),indexData])
    let vectors=prebuilt?.signature===signature&&prebuilt.vectors
    if(!Array.isArray(vectors)||vectors.length!==documents.length||
       vectors.some(v=>!Array.isArray(v)||v.length!==512||!v.every(Number.isFinite))){
      vectors=[]
      for(let i=0;i<documents.length;i+=6)
        vectors.push(...await run(documents.slice(i,i+6)))
    }
    index=vectors
    encode=run
    return {signature,vectors}
  }
  function rank(prompt,vector,k=3){
    const q=fold(prompt)
    if(!q)return []
    const query=grams(q),en=english(q)
    if(vector&&(!index||vector.length!==512))throw Error('BGE 索引或查询向量无效')
    const weights=[...query].map(t=>[t,weight(t)])
    const sum=weights.reduce((s,[,v])=>s+v,0)||1
    // A short name may be a complete first clause followed by edits.
    // Do not match it inside a different type or a material such as 铁甲船身.
    const subject=q.split(' ',1)[0].replace(/^(?:请)?(?:我想要?|我要|来|生成|造|帮我造)?一[艘条]/u,'')
    const matches=rows.map(({aliases,card})=>aliases.filter(a=>card.standalone?.includes(a)?subject===a:aliasIn(q,a)))
    const allNames=matches.flat()
    const results=rows.map(({card,terms},i)=>{
      // Check every mentioned name, including bilingual variants of the same ship.
      const alias=matches[i].filter(a=>!allNames.some(b=>a!==b&&aliasIn(b,a)))
        .sort((a,b)=>b.length-a.length)[0]
      const exact=alias===q
      const lexical=weights.reduce((s,[t,v])=>terms.has(t)?s+v:s,0)/sum
      const cosine=vector?dot(vector,index[2*i+Number(en)]):null
      // Name priority is categorical. Scores rank candidates, never ship parameters.
      const score=vector?cosine+(en?.42:.27)*lexical:lexical
      return {card,alias,exact,cosine,lexical,score}
    })
    results.sort((a,b)=>Number(b.exact)-Number(a.exact)||
      (b.alias?.length||0)-(a.alias?.length||0)||b.score-a.score)
    return results.slice(0,k)
  }
  async function search(prompt,k=3){
    if(!fold(prompt))return []
    return rank(prompt,encode?(await embed(prompt)):null,k)
  }
  // For offline training use exactly the same scorer with cached vectors.
  function useIndex(prebuilt){
    if(prebuilt.signature!==signature||prebuilt.vectors?.length!==documents.length||
      !prebuilt.vectors.every(v=>v.length===512&&v.every(Number.isFinite)))throw Error('母版索引与当前图鉴不匹配')
    index=prebuilt.vectors
  }
  async function embed(text){
    if(!encode)throw new Error('请先加载本地 BGE 编码器')
    return (await encode([text]))[0]
  }
  // Propose interrupted Chinese names without interpreting the intervening
  // words. Only the learned modifier classifier can accept a proposal.
  function interrupted(text,ranked){
    const named=ranked.filter(r=>r.alias)
    if(named.length>1||named[0]?.exact)return []
    const proposals=[]
    for(const {card,aliases} of rows)for(const name of aliases){
      if(name.length<4||name.length<=(named[0]?.alias.length??0)||
         !/^[一-鿿]+$/.test(name)||card.standalone?.includes(name)||text.includes(name))continue
      for(let i=2;i<name.length;i++){
        const left=name.slice(0,i),right=name.slice(i)
        const at=text.indexOf(left)
        if(at<0||right.length===1&&right!=='船')continue
        const start=at+i,end=text.indexOf(right,start+2)
        if(end<0||end-start>8)continue
        const fragment=text.slice(start,end)
        if(!/^[一-鿿]+$/.test(fragment))continue
        const span=text.slice(at,end+right.length)
        if(named.length&&(!span.includes(named[0].alias)||named[0].alias===left))continue
        proposals.push({card,name,fragment,span})
      }
    }
    return proposals.sort((a,b)=>b.name.length-a.name.length||a.fragment.length-b.fragment.length).slice(0,3)
  }
  return {search,ready,embed,rank,useIndex,signature,documents,interrupted}
}
