import lexicon from './nautical-index.js'
import senses from './wordnet.js'
import {clip} from './schema.js'
import {sailCode,orders} from './orders.js'
import {identify} from './knowledge.js'
import documents from './maritime.js'

// Retrieve prose, never a recipe. Look for a multiword term first. A caption
// can supply a translation when the brief contains no matching Latin script.
const words=s=>s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^a-z]+/g,' ').trim()
const dictionary=new Map(),translations=new Map()
function register(term,entry,primary=false){
  const key=words(term||"")
  if(key.length<4||/^(?:ship|ships|boat|boats|drive|legs|broom|launch|commander|pink|snow|grab|furniture|distance|crab|mourning|berth|hasp|flute|can|cat|built|return|bottom|ordinary|rigger|surface|private)$/.test(key))return
  const previous=dictionary.get(key)
  dictionary.set(key,previous?{aliases:entry.aliases??previous.aliases,name:primary?entry.name:previous.name,
    text:primary?entry.text+'. '+previous.text:previous.text+'. '+entry.text}:entry)
}
for(const [name,text,alias] of lexicon){
  if(!/^(?:an? |the |a name |formerly |strictly|in the |small |large )/i.test(text))continue
  for(const term of [name,alias])register(term,{name,text})
}
for(const [names,aliases,text] of senses){
  const entry={name:names[0],aliases,text}
  for(const term of names)register(term,entry,true)
  for(const alias of aliases){
    if(alias.length<3||/^(?:[一二三四五两单双独]桅)?(?:大|小|轻|快)?帆船$/.test(alias))continue
    if(!translations.has(alias))translations.set(alias,entry.name)
    else if(translations.get(alias)!==entry.name)translations.set(alias,null)
  }
}
// Read measurements as a pair. In dictionaries "20 feet broad" names
// the beam, it is not evidence that a long ship had a broad form.
export function hullScale(text=''){
  const pair=text.match(/\blength (\d+(?:\.\d+)?) ft, beam (\d+(?:\.\d+)?) ft\b/i)
  const feet=text.match(/\b(\d{1,3}) feet(?: (\d|1[01]) inch(?:es)?)? (?:in length|long)(?: from stem to stern)?[,]? (?:by |and )?(\d{1,2}) feet(?: (\d|1[01]) inch(?:es)?)? (?:in breadth|wide|broad|beam)\b/i)
  if(!pair&&!feet)return
  const length=pair?+pair[1]:+feet[1]+(Number(feet[2])||0)/12
  const width=pair?+pair[2]:+feet[3]+(Number(feet[4])||0)/12
  const aspect=length/width
  if(!(aspect>=1.8&&aspect<=12&&length>=10&&length<=350))return
  const metres=length*.3048
  return {size:metres<24?'小':metres<39?'中':metres<54?'大':'巨',
    beam:aspect>5.35?'细':aspect>4.18?'窄':aspect>3.26?'中':'宽'}
}

// Match the rig, never the original coordinates, when a different number of
// masts is requested. Endpoints stay aft and forward. A tie goes to the
// taller spar, which also supplies the rig of a single replacement mast.
export function rigStation(ref,i,n){
  const m=ref?.masts
  if(!ref?.valid||!m?.length||!Number.isInteger(i)||i<0||i>=n||!Number.isInteger(n))return -1
  if(m.length===n)return i
  if(n===1)return m.reduce((best,v,j)=>v.h>m[best].h?j:best,0)
  const t=i*(m.length-1)/(n-1),lo=Math.floor(t)
  return t-lo===.5&&m[lo].h>m[lo+1].h?lo:Math.round(t)
}

// Some dictionaries describe the difference from another rig instead of
// repeating its full definition. Follow a single explicit comparison only.
// A second language can also preserve the rig type omitted by the first.
export function evidence(entry){
  const text=excerpt(entry)
  const facts=cues(text,true)
  if(!entry)return facts
  const span=hullScale(entry.document?.observation)??hullScale(text)
  if(span)Object.assign(facts,span)
  if(!facts.rig&&facts.forwardRig){
    const other=entry.text.match(/\brig\b[^.]{0,50}\b(?:vary|differ\w*) from (?:the )?([a-z-]+)/i)?.[1]
    const base=other&&dictionary.get(words(other))
    if(base)facts.rig=cues(excerpt(base),true).rig
  }
  for(const name of entry.aliases??[]){
    const {rig,fixed}=orders(name)
    facts.rig??=rig(0,1)
    facts.count??=fixed.count
  }
  return facts
}
const translated=Array.from(translations).filter(([,v])=>v).sort(([a],[b])=>b.length-a.length)
export function retrieve(text,{catalogue=true}={}){
  const found=catalogue&&identify(text)
  const primary=found?lookup(found.name):lookup(text)
  const entry=primary??found?.classes?.map(lookup).find(Boolean)
  if(!entry&&!found)return
  const name=found?.name??entry.name
  const textFacts=found?[name,...found.classes,found.info].filter(Boolean).join(', '):''
  const ancient=/古希腊|古罗马|公元前|古埃及|古代|antiquity|ancient|roman |greek /i.test(text)
  // Only use a documented example with multiple measurements. A single
  // keyword from another era, or a stray mention of oars, is weak evidence.
  const examples=key=>documents.filter(([term,,,,era,quality])=>term===key.toLowerCase()&&quality>=5&&!!era===ancient)
  let match=examples(name)[0]
  // A sparse catalogue entry can refer to a single parent. Only use its
  // illustrated example when there is no article or competing observation.
  if(!match&&!entry&&found?.classes?.length===1){
    const related=examples(found.classes[0])
    if(related.length===1&&related[0][6])match=related[0]
  }
  const document=match?{source:match[1],paragraph:match[2],observation:match[3],
    term:match[0],figure:match[6],label:match[7],inherited:match[0]!==name.toLowerCase()}:undefined
  return {...entry,name,record:found||undefined,document,ancient,text:[entry?.text,textFacts].filter(Boolean).join('. ')}
}
function lookup(text){
  const tokens=words(text).split(' ').slice(0,40)
  for(let n=4;n>0;n--)for(let i=0;i<=tokens.length-n;i++){
    const w=tokens.slice(i,i+n).join(' ')
    const entry=dictionary.get(w)??dictionary.get(w.replace(/([^s])s$/,'$1'))
    if(entry)return entry
  }
  const term=translated.find(([title])=>text.includes(title))
  if(term&&dictionary.has(words(term[1])))return dictionary.get(words(term[1]))
  for(const w of tokens){
    if(w.length<6)continue
    const term=w.replace(/(?:es|(?<!s)s)$/,'')
    const found=lexicon.filter(([,a])=>new RegExp('\\b(?:called|named) (?:the )?'+term+'(?:s|es)?\\b','i').test(a))
    if(found.length===1)return {name:w,text:found[0][1],via:found[0][0]}
    // Normalise a doubled consonant in the translation only when unambiguous.
    const simple=t=>t.replace(/([a-z])\1/g,'$1')
    const near=Array.from(dictionary.keys()).filter(k=>simple(k)===simple(w))
    if(near.length===1)return dictionary.get(near[0])
  }
}
const digits={single:1,one:1,onefold:1,double:2,two:2,three:3,triple:3,four:4,five:5}
const number=n=>digits[n]??Number(n)
const geometricEvidence=/lateen|lugsail|poop|narrow|broad|bulky|slender|huge|small|long|short|thin|low|high|round|flat|square|mast|sail|rigged|oar|deck|bow|prow|bamboo|rowed|stern|galley|bank|cannon|gun|cargo|cabin|form|carry|carried|burden|projection/i
export function excerpt(entry){
  if(!entry)return ''
  const relevant=t=>t&&geometricEvidence.test(t)&&
    (entry.ancient||!/classical antiquity|^the name was early known|ancient form of|^also, an open boat/i.test(t))
  const phrases=entry.text.split(/[.;—]/).map(t=>t.trim()).filter(relevant)
  const parts=phrases.sort((a,b)=>weight(b)-weight(a)).slice(0,entry.document?2:3)
  if(entry.document)parts.unshift(entry.document.observation)
  return parts.join('. ').slice(0,350)
  function weight(s){
    return 3*Number(/masts?|lateen|rigged|oars|bamboo/.test(s))+Number(/high|stern|low|bow|deck|gun|narrow|broad|small/.test(s))
  }
}

// Evidence is expressed in the same physical vocabulary as user refinements.
// These are soft observations of prose, not mandatory orders. In particular,
// don't turn a nationality or name into a hull or emblem.
export function cues(line='',fromBook=false){
  const a={}
  const t=line.toLowerCase().replace(/\b(?:without|not|no) (?:a |any )?(?:lateen|square|triangular|gaff) (?:sails?|rig)/g,'')
  const n=t.match(/\b(single|double|triple|one|two|three|four|five|[1-5])(?: or more)?(?:,?[- ](?:tall|large|upright|wooden|central|short|main|vertical|high|distinct|towering|slender|square|prominent)){0,3}[- ]masts?(?:ed)?\b/)
  if(n)a.count='零一二三四五'[number(n[1])]
  if(!n&&/\bsingle (?:large |tall )?(?:square |triangular |lateen )?sail\b/.test(t))a.count='一'
  if(!a.count&&/\b(?:no|without|zero) (?:any |visible |upright |vertical )?masts?\b|\bmastless\b|\bmasts? (?:are |is )?absent\b/.test(t))a.count='零'
  if(/(?:narrow|slender|slim|sleek|thin)[^.;]{0,25}(?:boat|ship|vessel|hull)|(?:hull|ship).{0,25}(?:narrow|slender|slim|sleek|thin)/.test(t))a.beam=/long|very|extremely/.test(t)?'细':'窄'
  else if(/(?:broad|wide|bulky|broad-beamed|bulbous)[^.;]{0,20}(?:body|hull|vessel|ship)|great breadth/.test(t))a.beam='宽'
  if(/small (?:wooden |sailing |single[- ]masted |three[- ]masted )?(?:ship|craft|vessel|boat)|little vessel/.test(t))a.size='小'
  if(/massive|huge|largest|enormous/.test(t))a.size='巨'
  if(/flat.(?:bottom|built)|low.(?:side|profile|freeboard|slung|hull)/.test(t))a.free='低'
  if(/high.(?:side|profile|freeboard)|towering|deep hull/.test(t))a.free='高'
  if(/curved|upswept|upturned|raised prow|high bow|swept up/.test(t))a.stem='翘'
  else if(/pointed|sharp|v.shaped/.test(t))a.stem='尖'
  if(/(?:high|raised|towering|elevated|tall|ornate|prominent).{0,15}(?:stern|poop)/.test(t))a.stern='高'
  if(/low.{0,14}stern|flush[- ]deck/.test(t))a.stern='平'
  if(/square[- ]stern|(?:flat|broad|wide|rectangular) (?:transom|stern)/.test(t))a.transom='方'
  if(/(?:double[- ]ended|symmetr|pointed (?:bow and )?stern)/.test(t))a.transom='尖'
  const rigs=[]
  if(/lateen|triangular|triangle/.test(t))rigs.push('角')
  if(/batten|bamboo|fan.shaped|lug[- ]?sail|cane sails?/.test(t))rigs.push('硬')
  if(/gaff|fore.and.aft/.test(t))rigs.push('斜')
  if(/square[- ](?:sails?|rig|canvas)|rectangular (?:canvas|sails?)|\bsail (?:is|was) (?:square|rectangular)\b/.test(t))rigs.push('横')
  if(rigs.length)a.rig=rigs[0]
  if(!fromBook&&rigs.length>1)a.rigAlternatives=rigs
  if(/square[- ](?:sail|rig)/.test(t)&&/lateen|gaff|fore.and.aft/.test(t))a.mixed=true
  // Split rigs where the text identifies a particular mast explicitly.
  if(/(?:fore[- ]?masts? (?:is )?square|square[- ](?:rigged|sails?)(?: only)? (?:on (?:the )?)?fore[- ]?mast)/.test(t)){
    a.forwardRig='横'
    if(a.rig==='横')delete a.rig
  }
  if(/(?:aft|rear|mizzen) masts? (?:are |is )?(?:triangular|lateen)/.test(t))a.aftRig='角'
  if(/\bsingle (?:large |broad )?(?:square |rectangular )?sail\b/.test(t))a.tiers='一'
  if(/\b(?:oars?|rowers?|rowed|rowing|paddles?)\b/.test(t))a.oars=/rows of|banks of|many oars|dozens/.test(t)?'密':'有'
  if(/flat[- ]bottom/.test(t))a.bottom='平'
  if(/shallow (?:draught|draft|waters?)/.test(t))a.depth='浅'
  if(/deep (?:draught|draft|keel)/.test(t))a.depth='深'
  if(/tumblehome|inward sloping/.test(t))a.tumble='收'
  if(/no (?:visible )?(?:rowing )?oars|wind alone|under sail alone|solely by (?:sail|wind)/.test(t))a.oars='无'
  if(/cannons?|batteries of|gunports?|\d ?guns/.test(t))a.guns=/two (?:rows|tiers|decks)|two gun|multiple|batteries/.test(t)?'双':'单'
  if(/\bancient\b|unarmed|(?:without|no) (?:visible )?(?:cannons?|guns?)/.test(t))a.guns='无'
  if(/round shields?|shields along/.test(t))a.shields='有'
  if(/ramming|battering ram|bronze ram|projection of (?:the |her )?bow|extended (?:bow|prow)/.test(t))a.spur='长'
  if(/flagship|ornate|golden|gilded|carved|decorative|intricate|heraldic/.test(t))a.detail='繁'
  if(/dragon/.test(t))a.beak='龙'
  else if(/statue|winged figure|golden figure/.test(t))a.beak='神'
  else if(/(?:bow|prow|figure-?head).{0,35}(?:falcon|eagle|hawk|bird)/.test(t))a.beak='鹰'
  if(/lanterns/.test(t))a.lamps='三'
  if(!fromBook){
    if(/crescent/.test(t))a.symbol='弦'
    else if(/heraldic|coat of arms|crown|lions/.test(t))a.symbol='冠'
    else if(/shield/.test(t)&&a.shields!=='有')a.symbol='盾'
    else if(/\banchor\b/.test(t))a.symbol='锚'
    else if(/\bsun\b/.test(t))a.symbol='日'
    else if(/\b(?:wings|bird|falcon|eagle|phoenix)\b/.test(t))a.symbol='翼'
    else if(/\b(?:(?:[a-z]+)?flower|lily|rose|lotus)\b/.test(t))a.symbol='花'
    else if(/star|compass/.test(t))a.symbol='星'
    else if(/\bmoon\b/.test(t))a.symbol='月'
  }
  if(/striped (?:\w+ ){0,3}sail|sails? (?:\w+ ){0,3}(?:striped|stripes)/.test(t))a.edge='条'
  if(!fromBook){
    const colors={yellow:'金',golden:'金',white:'白',cream:'米',beige:'米',red:'红',black:'黑',green:'绿',blue:'蓝',brown:'木',purple:'紫'}
    for(const [color,code] of Object.entries(colors)){
      if(new RegExp('\\b'+color+'(?:[- ](?:colou?red|triangular|large|square|canvas|striped|lateen)){0,3} sails?|sails? (?:are |in )?(?:dark |light )?'+color+'\\b').test(t))a.cloth=code
      if(new RegExp('\\b'+color+' (?:wooden )?(?:ship|hull|vessel)|hull (?:is |painted )?(?:dark |light )?'+color+'\\b').test(t))a.paint=code
    }
  }
  return a
}

// Reduce free-form paint descriptions to pigment families. Do this only
// on the artist's proposal so a historical note never dictates the livery.
// A caption can mention both the main sail and a jib, or simply disagree
// with itself. For a single mast, an unresolved list is not a vote for
// whichever sail type happens to be matched first in the parser.
export function rigEvidence(b,i,n){
  if(i===n-1&&b.forwardRig)return b.forwardRig
  if(i===0&&b.aftRig)return b.aftRig
  if(n===1&&b.rigAlternatives)return
  if(b.mixed&&n>1&&i>0&&!b.forwardRig)return '横'
  return b.rig
}

export function livery(style){
  const line=style.toLowerCase().replace(/[:*]+/g,' ').replace(/\s+/g,' ')
    .replace(/\b(vibrant|pale|light|deep|bright|dark|rich|storm|ice) /g,'')
    .replace(/\b(crimson|scarlet|vermili?on|burgundy)\b/g,'red')
    .replace(/\b(azure|indigo|navy|cobalt)\b/g,'blue')
    .replace(/\b(emerald|jade|turquoise)\b/g,'green')
    .replace(/\b(ivory|parchment)\b/g,'cream')
    .replace(/\b(mahogany|oak|teak|walnut)\b/g,'brown')
    .replace(/\b(lavender|violet)\b/g,'purple')
  const ornament=cues(line)
  const arms=line.match(/\b(?:emblem|insignia|symbol) (?:is )?([^,.\n]{1,52})/)?.[1]
  if(arms)ornament.symbol=cues(arms).symbol??ornament.symbol
  return ornament
}

// Geometry measurements supply positions and independent evidence, not an
// identity label. No reference image or user text is put in the GLB.
export function measurements(ref,{strokes,carving}={}){
  const oars=strokes?.score>=30&&strokes.count>=7?(strokes.count>16?'密':'有'):null
  if(!ref?.valid)return oars?{oars}:{}
  const {masts=[],aspect,raised,marine,quarter}=ref
  const out={size:ref.length<25?'小':ref.length<38?'中':ref.length<53?'大':'巨',
    beam:aspect>5.35?'细':aspect>4.12?'窄':aspect>3.32?'中':'宽',
    free:ref.mid<-29?'低':ref.mid>38?'高':'中',stern:raised<5?'平':raised<15?'低':raised<27?'中':raised<38?'高':'峻',
    fore:ref.forward<5?'平':ref.forward>14?'高':'中',transom:ref.stern>50?'方':ref.stern<-30?'尖':'圆',
    stem:ref.bow>54?'翘':ref.entry<-32?'尖':ref.entry>64?'圆':'直',
    count:'零一二三四五'[clip(masts.length,0,5)]}
  if(ref.guns&&!ref.onWater)out.guns='无单双'[ref.guns]
  if(ref.ornate===2)out.detail='繁'
  if(marine?.projection>.17)out.spur=marine.projection>.35?'长':'短'
  if(oars)out.oars=oars
  if(oars&&ref.sketch?.battery&&strokes.count>=14)out.oars='密'
  if(carving>.028)out.beak='神'
  if(quarter?.projection?.bank&&strokes?.count>=7)out.oars='密'
  if(ref.bay?.fill!=null&&ref.bay.fill<.16)out.jib='无'
  else if(ref.onWater&&ref.sprit>11&&masts.at(-1)?.sail.startsWith('square'))out.jib='单'
  if(ref.bay&&!ref.tones&&!ref.emblem)out.edge='素'
  if(ref.sketch&&masts.length&&masts.every(m=>m.sail==='bare'))out.jib='无'
  if(ref.sketch?.page?.envelope&&ref.raised>23&&ref.ornate===2){
    out.lights=ref.raised>=31?'双':'单'
  }
  if(marine||quarter){
    out.jib='无'
    if(raised>=30)out.lights='双'
    else if(raised>=15&&ref.ornate===2)out.lights='单'
    if(raised>12&&ref.ornate===2)out.lamps='三'
  }
  if(masts.length){
    const h=Math.max(...masts.map(m=>m.h)),w=Math.max(...masts.map(m=>m.w))
    out.height=h<67?'矮':h>92?'高':'中'
    out.span=w>43?'阔':w<32?'窄':'中'
    masts.forEach((m,i)=>out['s'+i]=sailCode(m.sail))
  }
  return out
}
