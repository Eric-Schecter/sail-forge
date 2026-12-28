// Search public vocabulary and instance-of links, never geometry. The result
// of this lookup can only supply text and a citation for the designer.
import {ships,types} from './ship-catalog.js'
import {subject,titleKey} from './notebook.js'

const graph=new Map(types.map(row=>[row[0],row]))
const titles=new Map(),labels=new Map()
function index(map,k,item){
  const bucket=map.get(k)
  if(bucket)bucket.add(item)
  else map.set(k,new Set([item]))
}
for(const item of ships){
  for(const name of item[2]){
    const key=titleKey(name)
    if(key.length>=4||/[一-鿿]/u.test(key)&&key.length>=3)index(titles,key,item)
  }
}
for(const [id,name,,zh] of types){
  for(const label of zh){
    if(/列表|一览|海军部队|海軍部隊/.test(label))continue
    // Strip interchangeable generic noun endings from all translations,
    // but never index "ship", "boat", a bare mast count or an adjective.
    const stem=label.replace(/(?:式|座)?(?:战|戰|帆)?(?:船|艦|舰|艇)$/,'')
    for(const s of new Set([label,stem])){
      if(s.length<2||/^(?:[一二三四五两兩单双單雙独獨]桅)?(?:大型|小型|大|小|快|战|戰|军|軍|商|货|貨|重|轻|輕|帆|木)?(?:船|艦|舰|艇)?$/.test(s))continue
      if(s.length===2&&s!==label&&/^(?:海军|海軍|货运|運輸|运输|火力|大型|小型|武装|武裝|木造|军用|軍用|皇家|快速|高速|全帆|海上)$/.test(s))continue
      index(labels,s,id)
    }
  }
  const term=titleKey(name)
  if(term.length>=3)index(labels,term,id)
}
const fullwidth=[...labels.keys()].filter(t=>/[一-鿿]/.test(t)).sort((a,b)=>b.length-a.length)
function category(id,item){
  const row=graph.get(id)
  if(!row)return
  const [,name,info,,parents]=row
  const classes=parents.map(k=>graph.get(k)?.[1]).filter(Boolean)
  return {id,name,info,classes,...(item?{vessel:item}:{} )}
}

function resolve(matches,year){
  if(!matches?.length)return
  let candidates=matches
  if(year&&matches.some(x=>x[3]===year))candidates=matches.filter(x=>x[3]===year)
  const groups=new Set(candidates.map(x=>x[1]))
  for(const id of [...groups]){
    const parents=graph.get(id)?.[4]||[]
    for(const p of parents)groups.delete(p)
  }
  // Do not silently select the first ship with a shared or ambiguous name.
  if(groups.size!==1)return
  const id=[...groups][0]
  const distinct=new Set(candidates.filter(v=>v[1]===id).map(v=>v[0]))
  return category(id,distinct.size===1?[...distinct][0]:undefined)
}

// Treat a type immediately qualified as a visual reference as a noun.
// Work only with unambiguous catalogue labels. A name narrows the search
// for documentary evidence, never supplies dimensions or an outfit.
function styleReference(text,classFor){
  const hits=new Map()
  function offer(key,spelling){
    const found=classFor(key,spelling)
    if(found)hits.set(found.id,found)
  }
  const normalized=text.normalize('NFKC').toLowerCase()
  for(const clause of normalized.split(/[,。;、!?\n]/)){
    if(/(?:不要|不想|不能|没有|沒有|避免|非|不像|不同于|不同於|不仿|别像|別像|并非|並非|不需要)|\b(?:not|avoid|unlike|without)\b/.test(clause))continue
    // Require both a noun boundary and a style construction. For example,
    // a short stem embedded in somebody's name is not an intended cue.
    const hints=/(?:式|型)?(?:设计感|設計感|设计风格|設計風格|样式|樣式|式样|式樣|风格|風格|造型|轮廓|輪廓|那样|那樣|一样|一樣|式(?=的))(?=$|\s|[般的船舰艦帆战戰商木大中小轻輕重三双雙艇])/g
    for(const hit of clause.matchAll(hints)){
      const before=clause.slice(0,hit.index).trim().replace(/(?:般的|的|般)$/,'').trim()
      for(const name of fullwidth){
        if(!before.endsWith(name))continue
        const prefix=before.slice(0,-name.length).trimEnd()
        if(prefix&&!/(?:仿|参照|參照|仿照|借鉴|借鑑|采用|採用|使用|参考|參考|类似|類似|模仿|像|如|有|带|帶|做|要|按|款|艘|种|種|用|以|的|是)$/.test(prefix))continue
        if(/^(?:[单双單雙一二三四五多高]桅|传统|傳統|战斗|戰鬥|平底|装甲|裝甲|袖珍)$/.test(name))continue
        offer(name)
        break
      }
    }
    // A hyphenated modifier also marks a word boundary for shorter names.
    for(const hit of clause.matchAll(/[-‐‑–—\s]+(?:inspired|style|like|shaped)\b/g)){
      const words=clause.slice(0,hit.index).trim().split(/\s+/).slice(-8)
      for(let i=0;i<words.length;i++){
        const phrase=words.slice(i).join(' '),key=titleKey(phrase)
        if(!/^[a-z0-9.()]{3,}$/.test(key)||!/[a-z]/.test(key)||!labels.has(key))continue
        // An ambiguous compound must not collapse to its final word.
        offer(key,phrase)
        break
      }
    }
  }
  if(hits.size===1)return hits.values().next().value
}

export function identify(text){
  const year=Number(text.match(/\b(1[0-8]\d\d)\b/)?.[1])
  const title=subject(text.replace(/\s*[（(]?\b1[0-8]\d\d\b年?[）)]?\s*/g,' '))
  const keys=title?.keys??[]
  const spell=s=>s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ')
  const classFor=(k,phrase)=>{
    const ids=labels.get(k)
    if(ids?.size===1)return category([...ids][0])
    // The loose index folds spaces and dashes. If this merged distinct
    // classes, trust only a unique spelling with the original word breaks.
    if(phrase&&ids?.size>1){
      const exact=[...ids].filter(id=>spell(graph.get(id)[1])===spell(phrase))
      if(exact.length===1)return category(exact[0])
    }
  }
  const first=text.normalize('NFKC').split(/[，,。\n;、]/)[0].trim()
  // A type word on its own is stronger than a vessel nicknamed after it.
  // Preserve parenthesised qualifiers and dates that are part of a class
  // name before trying the ship-name parser, which removes them.
  const exactClass=classFor(titleKey(first),first)
  if(exactClass)return exactClass
  for(const k of keys){
    const found=classFor(k,title?.title)
    if(found)return found
  }
  const hits=keys.map(k=>titles.get(k)).filter(Boolean)
  if(hits.length){
    let common=[...hits[0]]
    for(const set of hits.slice(1))common=common.filter(v=>set.has(v))
    const found=resolve(common,year)
    if(found)return found
  }
  const style=styleReference(text,classFor)
  const concrete=direct=>style?.classes.includes(direct.name)?style:direct
  // English titles may prepend a place or period. Only try
  // whole trailing words after exact names and aliases. Do not search for
  // short labels in prose or match substrings of a new proper name.
  const words=first.split(/\s+(?:with|for|from)\s+/i,1)[0].replace(/[.!?]$/,'').split(/\s+/).slice(-8)
  for(let i=0;i<words.length;i++){
    const phrase=words.slice(i).join(' ')
    const suffix=titleKey(phrase)
    if(!/^[a-z0-9.()]+$/.test(suffix)||suffix.replace(/[^a-z]/g,'').length<6)continue
    const found=classFor(suffix,phrase)
    if(found&&titleKey(found.name)===suffix)return concrete(found)
    if(labels.has(suffix))break
  }
  const terms=fullwidth.filter(k=>first.includes(k)).sort((a,b)=>b.length-a.length||first.indexOf(a)-first.indexOf(b))
  for(const key of terms){
    const at=first.indexOf(key)
    if(at<0)continue
    // Short stems have to precede a nautical noun. They must not
    // accidentally match a paint instruction or part of a person's name.
    if(key.length===2&&!/[艇船舰艦]$/.test(key)&&!/^([式型风風战戰商用冒險险探货貨轻重大小帆桨槳]*[船舰艦艇]|$)/.test(first.slice(at+2)))continue
    const found=classFor(key)
    if(found)return concrete(found)
  }
  return style
}
