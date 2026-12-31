// The same edit features run offline and in the browser. Resolve names
// through the actual index before masking. A ship called "双桅横帆船" must
// not accidentally contribute a literal two-mast command to every edit.
export const inputRevision='edit-mask-2'
export const inputSize=512+384+32+32
const canonical=s=>s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'')

// Quantities can be one token in BGE and share many character n-grams.
// Supply the written units and numerical magnitude, without deciding if
// they are the current state, a negation or the target of an instruction.
function quantities(text,values){
  const digits={零:0,一:1,单:1,两:2,二:2,双:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10}
  const unitGroup={桅:0,根:0,层:1,排:1,对:2,支:2,成:3,'%':3}
  for(const [,n,unit] of text.matchAll(/(\d+(?:\.\d+)?|[零单一两二双三四五六七八九十])\s*([桅根层排对支成%])/gu)){
    const v=(digits[n]??Number(n))*(unit==='成'?10:1)
    const i=unitGroup[unit]*8
    values[i]=1
    values[i+1]=Math.min(v,50)/5
    if(Number.isInteger(v)&&v<=5)values[i+2+v]=1
  }
}
export function editRequest(text,ranked,refs,proposed=false){
  if(!refs.length||refs[0].kind==='semantic'&&!proposed)return null
  let sentence=canonical(text)
  // Retain all words of the description. No alias was present to mask.
  if(proposed)sentence='甲船，'+sentence
  const matches=proposed?[]:refs.map(({card},i)=>{
    const alias=ranked.find(r=>r.card.id===card.id)?.alias
    return {alias,token:i?'乙船':'甲船'}
  })
  if(matches.some(({alias})=>!alias))return null
  for(const {alias,token} of matches.sort((a,b)=>b.alias.length-a.alias.length)){
    const pattern=alias.split(' ').map(w=>w.replace(/[.*+?^$()|[\]\\]/g,'\\$&')).join('[^a-z0-9一-鿿]+')
    sentence=sentence.replace(new RegExp(pattern,'giu'),token)
  }
  if(matches.some(({token})=>!sentence.includes(token)))return null
  // Small signed character n-grams help distinguish short numbers, modifiers,
  // and the order of two boats. No ship IDs or expected operations enter x.
  const extra=new Float32Array(inputSize-512)
  const s='^'+sentence.replace(/[\s，,。!?！、；;]+/gu,' ')+'$'
  for(let i=0;i<s.length;i++){
    let hash=2166136261
    for(let j=i;j<Math.min(i+3,s.length);j++){
      hash=Math.imul(hash^s.charCodeAt(j),16777619)
      extra[(hash>>>0)%384]+=(hash&0x80000000)?1:-1
    }
  }
  for(const [i,r] of refs.entries()){
    const {length,beam,rig,deck,hull,paint}=r.card.baseline
    extra.set([1,r.weight,length/60,beam/16,length/beam/6,rig.masts.length/5,
      deck.guns/2,deck.oars/24,deck.raised/40,deck.cabin/3,deck.decor/2,deck.beak/4,
      hull.draft/100,hull.round/100,paint.emblem/9,rig.jib/2],384+i*16)
  }
  quantities(sentence,extra.subarray(416))
  return {sentence,extra}
}
