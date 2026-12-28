import {decisions} from './design-fields.js'
import {consult} from '../design/qwen.js'
import {random} from '../mesh.js'
import {clip,digest} from './schema.js'
import {orders,countWords} from './orders.js'
import {retrieve,excerpt,evidence,cues,rigEvidence,rigStation,measurements,livery} from './survey.js'
import {photograph} from './photograph.js'
import {drawingTask,checkCloth} from './canvas-check.js'
import {passage} from './passage.js'

// The model knows the available construction operations, not the identities of
// vessels. Short, separate questions avoid copying the previous mast count
// into the number of sails, decks and windows on a small language model.
// Only split a multi-design brief when the owner explicitly requests it.
export function splitDesigns(prompt){
  const uses=['战船','商船','冒险船']
  const list=/战(?:船|舰|斗)?[，、,和与及 ]+商(?:船|用)?[，、,和与及 ]+(?:冒险|探险)船?(?:[三3]种)?/
  if(list.test(prompt))return uses.map((role,variation)=>({prompt:prompt.replace(list,role),variation}))
  const count=/[三3]\s*(?:艘|条|款|个方案)/.test(prompt)?3:1
  return Array.from({length:count},(_,variation)=>({prompt,variation}))
}

export {decisions}
const round=x=>Math.round(x*1e4)/1e4
const factors=(x,t=1)=>{
  const best=Math.max(...x),w=x.map(y=>Math.exp((y-best)/t)),total=w.reduce((a,b)=>a+b,0)
  return w.map(v=>v/total)
}
const average=x=>x.reduce((a,b)=>a+b,0)/x.length
const captionTask=(prompt,book,image)=>image?
  'Look closely at the wooden ship. Describe its hull profile and colour, number of upright masts, shape, colour and emblems of sails and distinctive structures. English, 38 words. Ignore background and text.':
  ['Museum exhibit: '+prompt,book&&'Contemporary terminology: '+book,
    'Write a physical description of this particular wooden ship in 32 English words. Start with the traditional English vessel type. Include distinctive hull shape, mast count, actual sail geometry and means of propulsion. Omit history and generic praise.'].filter(Boolean).join('\n')

export async function architect(job,source,report,previous=[]){
  const {prompt='',reference,image,observe,flush,variation=0,seed=0,wide=false,locks={},current}=job
  const rng=random((seed^Math.imul(variation,0x9e3779b9)^digest(prompt))>>>0)
  const {fixed,rig,tiers}=orders(prompt)
  if(locks.rig)fixed.count=countWords[current.rig.masts.length]
  const note=image?null:job.note
  const pictured=!!(image||note)
  const observations=note?.observations??reference?.debug?.photo??photograph(image,reference)
  const measured=measurements(reference,observations)
  return consult({source,report,image,flush},async ask=>{
    report(image?'辨认船体、帆形与标志':note?'沿用本机测量，推断新结构':'推断船型与帆装')
    const named=retrieve(prompt)
    const title=prompt.trim().split(/[,，。;；\n]/)[0].slice(0,96)
    let head=named,translation,marks=note?.marks
    if(!pictured&&!head&&/[一-鿿]/.test(title)&&title.length<=16&&!/号$/.test(title)){
      const guess=await ask('Translate this historic ship type into nautical English. If a specific ship is named, provide the ship type. Omit adjectives and names. Answer with the type only.\n'+title,{prefix:'English ship type:',limit:10})
      translation=guess.replace(/(?:English ship type:\s*)+/gi,'').trim()||undefined
      if(translation)head=retrieve(translation,{catalogue:false})
    }
    // A plausible translation can be wrong. Only the original title may
    // bypass the independent read of a journey or a functional brief.
    const situation=!pictured&&!named&&prompt.trim().length>=12&&(!fixed.use||!fixed.oars)&&!(fixed.count&&fixed.size&&fixed.beam)
    let mission
    if(situation){
      report('判断用途、航行水域与推进方式')
      mission=await passage(prompt,ask,fixed)
    }
    const needs=mission?.signals??{}
    const subject=head?.record?[head.record.name,...head.record.classes].join(', '):''
    const background=[subject,excerpt(head)].filter(Boolean).join('. ')
    const paper=!!reference?.paper
    const description=note?.caption??await ask(paper?drawingTask:captionTask(prompt,background,!!image),
      {vision:!!image,limit:image?paper?55:56:48})
    if(image){
      if(paper){
        report('交叉检查帆面是否展开')
        observations.cloth=await checkCloth(ask)
      }
      if(observations.cloth?.status!=='not-spread'){
        report('检查帆面与船徽')
        marks=await ask('Describe only what is painted on the fabric of the sails. Name the colours and shapes of any insignia. If blank, say plain. 14 English words.',{vision:true,limit:26})
      }
    }
    const entry=head??(!pictured?retrieve(description.slice(0,95),{catalogue:false}):undefined)
    const citation=[subject,excerpt(entry)].filter(Boolean).join('. ')
    const facts=evidence(entry),seen=cues(description)
    if(marks){
      const pattern=cues(marks)
      if(pattern.symbol)seen.symbol=pattern.symbol
      if(/plain|blank|no (?:mark|emblem|insignia|symbol)/i.test(marks)&&!pattern.symbol)seen.symbol='素'
      if(pattern.edge||/stri(?:pes?|ped)/i.test(marks))seen.edge='条'
    }
    let context=[prompt&&'Request: '+prompt,description&&'Appearance: '+description,marks&&'On the sails: '+marks,
      citation&&'Historical note: '+citation].filter(Boolean).join('\n')
    const program={},choices=[]
    const ratios={}
    function accept(key,value,alphabet,weights,audit){
      program[key]=value
      const event={key,value,alphabet,weights,audit}
      observe?.(event)
    }
    async function step(key,{def=key,origin,override=fixed[key],hint='',bias={},vision=measured[key],caption=seen[key],book=facts[key]}={}){
      const [alphabet,options,question]=decisions[def]
      if(override&&alphabet.includes(override)){
        // A literal instruction has no forward pass to drain the preceding revision.
        await flush?.()
        choices.push({key,value:override,source:'order'})
        accept(key,override,override,[1],{source:'order'})
        await flush?.()
        return override
      }
      const list=options.split(' ')
      if(list.length!==alphabet.length)throw Error('结构词表不匹配 '+def)
      const questionText='Choose the most appropriate '+question+(hint?' '+hint:'')+
        '. Answer only one word: '+list.join(', ')+'.'
      // With a busy background or an unmeasurable profile, check major
      // structures directly against the image, independently of the caption.
      const inspect=!!image&&!vision&&(key==='count'||key==='oars'||(def==='rig'&&key==='s0'))
      const request=(inspect?'Look closely at this vessel. Use visual evidence from this picture. ':context+'\n')+questionText
      const raw=await ask(request,{prefix:'Answer:',options:list.map(w=>' '+w),vision:inspect})
      const centre=average(raw)
      const scale=clip(4/(Math.max(...raw)-Math.min(...raw)+.01),.3,1)
      const adjustments=Array.from(alphabet,(v,i)=>{
        const repeated=previous.filter(r=>r.program?.[key]===v).length
        const visual=vision===v?14:0
        // A generated caption may guess "wind" even when independent readings
        // of the brief identify a narrow passage and human propulsion.
        const preference=!needs[key]&&caption===v?(inspect?1.6:pictured?5.4:2.7):0
        return (needs[key]===v?7.2:0)+(bias[v]||0)+visual+preference+(!needs[key]&&book===v?(pictured?1.45:7.9):0)-
          repeated*(wide?1.22:.78)
      })
      const scores=Array.from(alphabet,(v,i)=>(raw[i]-centre)*scale+adjustments[i])
      const reliable=vision||book||caption||needs[key]
      const temperature=reliable?.3:['cloth','paint','edge','beak','span','height','walk','wings','crest'].includes(key)?(wide?.94:.50):(wide?.64:.29)
      const weights=factors(scores,temperature),draw=rng()
      let total=0
      const index=weights.findIndex(w=>(total+=w)>draw)
      const value=alphabet.at(index)
      const base=factors(raw)
      const spatial=key==='count'&&observations.page?.count||/^s\d$/.test(key)&&observations.drawing?.[Number(key[1])]?.spatial
      const measuredBy=origin??(spatial?'page-cnn':key==='count'&&observations.spars?'mast-mlp':
        def==='rig'&&/^s\d$/.test(key)&&observations.drawing?.[Number(key[1])]?.accepted?'ink-mlp':
        /^s\d$/.test(key)&&observations.spars?.[Number(key[1])]?.accepted?'rig-mlp':
        key==='count'&&reference?.quarter?'estimate':
        key==='count'||/^s\d$/.test(key)||key==='oars'?'measurement':'estimate')
      const audit={source:vision===value?measuredBy:needs[key]===value?'mission':caption===value?'description':book===value?'lexicon':'model',
        inspect,qwen:raw,base,temperature,draw,offset:adjustments.map(round)}
      choices.push({inspect,key,value,alphabet,options:list,scores:raw,weights:weights.map(round),source:audit.source,
        requirement:needs[key],measurement:vision,description:caption,lexicon:book,offset:audit.offset})
      if(['size','beam','stem','free','transom','stern','height','span','balance','bottom','depth','tumble','tilt','spread'].includes(key))
        ratios[key]=round(factors(scores,.92).reduce((s,v,i)=>s+v*i/(scores.length-1),0))
      accept(key,value,alphabet,weights,{...audit,fraction:ratios[key]})
      return value
    }
    report('推敲船体线型')
    await step('size',{bias:fixed.use==='探'?{中:1.4,小:.7}:{}})
    await step('beam',{bias:fixed.use==='贸'?{宽:1.6}:fixed.use==='探'?{窄:2.1,中:1.1,宽:-1.4}:{}})
    await step('balance',{bias:{中:1.45}})
    await step('bottom',{bias:program.beam==='细'?{尖:.9,圆:.36}:{圆:1.2}})
    await step('depth',{bias:program.size==='小'||program.bottom==='平'?{浅:1.7}:{中:.7}})
    await step('stem')
    await step('free',{bias:program.beam==='细'&&(fixed.oars||seen.oars||facts.oars)?{低:3.4,高:-1.3}:{}})
    await step('tumble',{bias:program.free==='高'?{收:1.1,直:.6}:{直:.9,张:.5}})
    await step('transom',{bias:program.beam==='宽'?{方:1.6,圆:.8,尖:-1.2}:{}})
    await step('stern',{bias:program.free==='低'?{平:2.4,低:1.25}:{}})
    const flat=program.stern==='平'
    await step('house',{bias:flat?{露:3}:{露:.6}})
    await step('fore',{bias:flat?{平:2}:{}})
    await step('use',{bias:{空:1.8,探:-2.3}})
    report('安排甲板与推进结构')
    const civilian=program.use==='贸'||program.use==='探'
    const narrow=program.beam==='细'&&program.free==='低'
    const rows=await step('guns',{book:civilian?null:facts.guns,caption:civilian?null:seen.guns,
      bias:civilian?{无:3.7,双:-5}:narrow&&program.use!=='战'?{无:3.8,双:-3}:program.use==='战'?{单:.66,双:.37}:{无:1.38}})
    const bank=await step('oars',{bias:program.beam==='细'&&program.free==='低'?{有:1.8,密:1}:{无:1.8}})
    if(bank!=='无'||fixed.shields)await step('shields',{bias:pictured||entry?.document&&!entry.ancient?{无:4.2}:rows==='无'?{无:.6}:{无:3}})
    report('确定桅位与每根桅杆的帆装')
    const multiple=!pictured&&!facts.count&&/\b(?:masts|batteries|large cargo)\b/i.test(citation)
    const count=await step('count',{bias:{零:needs.count==='零'?2.4:pictured&&seen.count==='零'&&!measured.count?1.45:-3,五:-1.15,四:-.3,...(program.size==='小'&&!multiple?{一:.85,二:.55}:{}),
      ...(multiple?{一:-3.5,二:1,三:1.15}:{}),...(rows==='双'?{三:1.5,四:1.1}:{})}})
    const n=countWords.indexOf(count)
    if(n){
      await step('height',{bias:bank!=='无'&&n===1?{矮:1.9,中:1,高:-1.45}:{}})
      await step('span')
      if(n>1)await step('spread',{bias:{中:1.1}})
      await step('tilt',{bias:{直:1.5}})
      for(let i=0;i<n;i++){
        const key='s'+i,order=rig(i,n)
        const position=n===1?'the only mast':!i?'the aftmost mast':i===n-1?'the foremast':'mast '+(i+1)+' from the stern'
        report('确定第 '+(i+1)+' 根桅杆的帆装')
        const form=code=>/[一二三四]/.test(code||'')?'横':code
        const cue=b=>rigEvidence(b,i,n)
        const station=rigStation(reference,i,n)
        const m=station<0?null:measured['s'+station]
        const inherited=station>=0&&measured.count!==count?'estimate':null
        const empty=observations.cloth?.status==='not-spread'&&m!=='裸'&&!observations.drawing?.[station]?.accepted
        const main=await step(key,{def:'rig',override:order,vision:empty?'裸':form(m),origin:empty?'crosscheck':inherited,caption:cue(seen),book:cue(facts),
          hint:'for '+position+' out of '+n+' (triangular includes lateen, battened includes bamboo panels)',
          bias:{裸:-3,...(n>=3&&!i&&rows==='双'?{角:1.45,斜:.5}:{})}})
        if(main==='横'){
          await step(key,{def:'tiers',override:tiers(i,n),
            origin:inherited,vision:form(m)==='横'?m:null,caption:seen.tiers,book:facts.tiers,hint:'on '+position,
            bias:n===1||program.height==='矮'?{一:2.5,二:.1,三:-1.3,四:-2.55}:
              {二:1,三:program.height==='高'?.75:0,四:program.height==='高'?-.4:-1.9}})
        }
      }
      const noSheets=observations.cloth?.status==='not-spread'&&Array.from({length:n},(_,i)=>program['s'+i]).every(s=>s==='裸')
      await step('jib',{bias:bank!=='无'||n===1?{无:3.9}:{},
        ...(noSheets&&!measured.jib?{vision:'无',origin:'crosscheck'}:{})})
    }
    report('设计船首、船尾与帆面图案')
    await step('spur',{bias:program.use==='战'&&bank!=='无'?{无:1.4}:{无:4.1}})
    // A museum description favours simple unpainted wood. Request a separate
    // livery proposal only when the brief calls for an artistic identity.
    // Its guesses cannot override the photograph or change the rig.
    let style
    if(!pictured&&fixed.detail!=='简'&&/(?:风格|装饰|华丽|纹章|式样|旗舰|仪仗|气质|尊贵|贵族|王室|宗教|图腾|style|decorat|ornate|herald|flagship|regal)/i.test(prompt)){
      style=await ask("A historical game artist is painting the wooden vessel below. Propose a distinctive livery based on its owners, location and culture. State hull colour, sail colour, emblem depicted on the sail and bow sculpture. Use 20 English words.\n"+prompt,{limit:40})
      const ornament=livery(style)
      context+='\nArtist proposal: '+style
      for(const key of ['symbol','edge','beak','detail','cloth','paint'])if(ornament[key])seen[key]=ornament[key]
    }
    await step('beak',{bias:{短:1.75,龙:-1.5}})
    await step('detail')
    await step('cloth')
    await step('paint')
    await step('symbol',{bias:{素:pictured?1.6:program.detail==='简'?3.6:2.3}})
    await step('edge',{bias:{素:pictured?3.5:program.detail==='简'?3:1.6}})
    if(!flat||fixed.lights){
      await step('lights',{bias:program.stern==='峻'?{双:1.85}:program.stern==='低'?{无:1.2,单:.55}:{单:.7}})
      if(program.lights!=='无'){
        await step('lamps',{bias:program.detail==='繁'?{三:1.8}:{无:2}})
        await step('walk')
        await step('crest')
      }
    }
    await step('wings')
    return {answer:description,recalled:!!note,marks,translation,style,observations,mission,rigAlternatives:seen.rigAlternatives,program,choices,ratios,lexicon:entry?.name,catalog:entry?.record,document:entry?.document,measured:!!reference?.valid}
  })
}
