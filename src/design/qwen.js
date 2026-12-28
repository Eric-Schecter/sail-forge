// Optional visual / language interpretation. Inference stays inside the browser.
// Public builds fetch model weights only from the selected host after opt-in.
import {compact,expanded,sets} from './qwen-files.js'
import {stageRemoteWeights} from './weight-stream.js'
export const weightSet=source=>source==='folder'?library?.model??compact:source.endsWith('2')?expanded:compact
let ready,sourceInUse,runtimeReady,library,defaultFetch
// A request on this source will reuse the resident inference session.
export const reusesModel=source=>!!ready&&sourceInUse===source
export function connectFolder(files){
  const all=Array.from(files)
  for(const model of sets){
    const index=new Map()
    for(const f of all){
      const key=f.webkitRelativePath.split('/').slice(1).join('/')
      if(Object.hasOwn(model.files,key)&&model.files[key]===f.size||key==='chat_template.jinja'&&f.size===(model.template??7755))index.set(key,f)
    }
    if(Object.keys(model.files).every(k=>index.has(k))){
      library={index,model}
      return model.label
    }
  }
  throw Error('权重目录缺文件或大小不符，请选择完整的 Qwen3.5 ONNX-OPT 模型目录。')
}
export const folderReady=()=>!!library
function folderFetch(path,options){
  const prefix='/pelagos-local/'+library.model.id+'/'
  if(typeof path!=='string'||!path.startsWith(prefix))return defaultFetch(path,options)
  const f=library.index.get(path.slice(prefix.length))
  return Promise.resolve(f?new Response(f,{headers:{'Content-Length':String(f.size)}}):new Response('',{status:404}))
}
async function environment(){
  // The standalone document embeds only the JS/WASM runtime. Pages serves
  // the same runtime lazily from its own origin. No third-party JS at run time.
  const bundle=document.getElementById('pelagos-runtime')
  let js,mjs,wasm
  if(bundle){
    if(!globalThis.DecompressionStream)throw Error('浏览器需支持解压缩，请使用较新版本的 Chrome 或 Edge。')
    const packed=JSON.parse(bundle.textContent)
    const decode=async(data,type)=>{
      const chars=atob(data)
      const raw=new Uint8Array(chars.length)
      for(let i=0;i<raw.length;i++)raw[i]=chars.charCodeAt(i)
      const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))
      const bin=await new Response(stream).arrayBuffer()
      return URL.createObjectURL(new Blob([bin],{type}))
    }
    js=await decode(packed[0],'text/javascript')
    mjs=await decode(packed[1],'text/javascript')
    wasm=await decode(packed[2],'application/wasm')
  }else{
    const root=new URL('./runtime/',location.href).href
    const path=root+'ort-wasm-simd-threaded.asyncify.'
    js=root+'transformers.min.js';mjs=path+'mjs';wasm=path+'wasm'
  }
  const api=await import(/* @vite-ignore */ js)
  api.env.backends.onnx.wasm.wasmPaths={mjs,wasm}
  api.env.backends.onnx.wasm.numThreads=1
  return api
}
async function initialize(source,report) {
  if(!navigator.gpu)throw Error('需要支持 WebGPU 的 Chrome 或 Edge')
  const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'})
  if(!adapter?.features.has('shader-f16'))throw Error('这台设备缺少 WebGPU 半精度计算能力')
  const {id:modelId,revision,files:required,vision}=weightSet(source)
  const local=source.startsWith('local')||source==='folder'
  if(source==='folder'&&!library)throw Error('请先选择本机权重目录')
  // Size estimates are for the selected browser variant.
  // exact pinned sizes, not elapsed time or an assumed download rate.
  const main=['tokenizer.json','onnx/embed_tokens_q4f16.onnx_data',
    'onnx/vision_encoder_'+vision+'.onnx_data','onnx/decoder_model_merged_q4f16.onnx_data']
  if(required['onnx/decoder_model_merged_q4f16.onnx_data_1'])main.push('onnx/decoder_model_merged_q4f16.onnx_data_1')
  const sizes=main.map(key=>required[key])
  const files=Array(main.length).fill(0)
  const notify=(message,phase)=>report(message,{phase,sizes,files:files.slice()})
  notify('加载图文推理引擎','engine')
  const {env,AutoProcessor,Qwen3_5ForConditionalGeneration,RawImage}=await (runtimeReady??=environment().catch(e=>{runtimeReady=undefined;throw e}))
  defaultFetch??=env.fetch
  const folder=source==='folder',loopback=local&&!folder
  // The library probes relative "local" URLs with a GET and leaves the
  // response body unread. A few large weight files can occupy every HTTP/1.1
  // connection on a second load. Use its HTTP Range path for the same-origin
  // launcher. Folder selections stay entirely in memory.
  const root=loopback?new URL('./models/',location.href).href:''
  env.fetch=folder?folderFetch:loopback?(path,options)=>{
    if(typeof path!=='string'||!path.startsWith(root+modelId+'/'))return Promise.resolve(new Response('',{status:404}))
    return defaultFetch(path,options)
  }:defaultFetch
  env.allowLocalModels=folder
  env.allowRemoteModels=!folder
  env.useBrowserCache=!local&&!!globalThis.caches
  env.useWasmCache=env.useBrowserCache&&location.protocol!=='file:'
  if(folder)env.localModelPath='/pelagos-local/'
  else env.remoteHost=loopback?root:source.startsWith('mirror')?'https://hf-mirror.com/':'https://huggingface.co/'
  env.remotePathTemplate=loopback?'{model}/':'{model}/resolve/'+revision+'/'
  const progress=new Map()
  const opts={revision,progress_callback:ev=>{
    const key=ev.file
    if(typeof key!=='string'||!['progress','done'].includes(ev.status))return
    const i=main.findIndex(name=>key===name||key.endsWith('/'+name))
    const value=ev.status==='progress'?ev.loaded:ev.total||(i>=0?sizes[i]:0)
    if(!Number.isFinite(value)||value<=(progress.get(key)||0))return
    progress.set(key,value)
    if(i>=0)files[i]=Math.min(value,sizes[i])
    const bytes=[...progress.values()].reduce((a,b)=>a+b,0)
    const preparing=files.every((n,j)=>n===sizes[j])
    notify(preparing?'主文件已读完 · 初始化模型':'读取量化模型 · '+Math.round(bytes/1e6)+' MB',preparing?'setup':'read')
  }}
  const processor=await AutoProcessor.from_pretrained(modelId,opts)
  if(!local)await stageRemoteWeights(env,weightSet(source),opts.progress_callback)
  const model=await Qwen3_5ForConditionalGeneration.from_pretrained(modelId,{
    ...opts,device:'webgpu',dtype:{embed_tokens:'q4f16',decoder_model_merged:'q4f16',vision_encoder:vision}
  })
  notify('模型就绪 · 读取设计要求','ready')
  return {model,processor,RawImage}
}
// ONNX Runtime shares its WebGPU context across the decoder, token
// embeddings and vision encoder. Do not initialise the next weight set
// while the previous asynchronous release is still running.
let releasing=Promise.resolve()
export function unload(){
  const old=ready
  ready=undefined
  if(old)releasing=releasing.then(async()=>{
    const resident=await old.catch(()=>null)
    if(resident)await resident.model.dispose()
  }).catch(error=>console.warn('释放图文模型失败',error))
  return releasing
}
async function resident(source,report){
  if(ready&&source!==sourceInUse)await unload()
  await releasing
  if(!ready){
    sourceInUse=source
    const task=initialize(source,report)
    ready=task
    task.catch(()=>{if(ready===task)ready=undefined})
  }
  return ready
}
// Share the same quantized model and device with the optional ship designer.
// Its decoding grammar lives in the shipyard, independent of the text reader.
// Logits processors are synchronous in Transformers.js. Launch the next
// forward pass immediately, but before accepting its logits, also drain
// the preceding design change. Bound the queue to a single live edit.
// Keep the hook on this call only, never on the cached model instance.
async function generate(model,options,flush){
  if(!flush)return model.generate(options)
  const session=Object.create(model)
  session.forward=async inputs=>{
    const [outputs]=await Promise.all([model.forward(inputs),flush()])
    return outputs
  }
  const result=await model.generate.call(session,options)
  await flush()
  return result
}
export async function compose({source,report,request,decoder,flush}){
  const t=performance.now()
  const {model,processor}=await resident(source,report)
  const loaded=performance.now()
  const text=processor.apply_chat_template([{role:'user',content:[{type:'text',text:request}]}],{
    add_generation_prompt:true,tokenize:false,enable_thinking:false
  })
  const inputs=await processor(text)
  const d=decoder(processor.tokenizer,inputs.input_ids.dims.at(-1))
  const result=await generate(model,{...inputs,max_new_tokens:128,do_sample:false,logits_processor:[d.next]},flush)
  const solution=d.finish()
  const words=result.dims.at(-1)-inputs.input_ids.dims.at(-1)
  return {...solution,ms:performance.now()-loaded,loadMs:loaded-t,words}
}
// A single resident session for a visual survey and independent engineering
// questions. The generated caption is evidence, never HTML or executable code.
// Only the first distinguishing token of an answer is ranked. Options in a
// given question must have different first tokens.
export async function consult({source,report,image,flush},draw){
  const start=performance.now()
  const {model,processor,RawImage}=await resident(source,report)
  const loaded=performance.now()
  const pixels=image&&visionInput(image,RawImage)
  let words=0,questions=0,visual=0
  const token=s=>processor.tokenizer.encode(s,{add_special_tokens:false})[0]
  async function ask(request,{vision=false,prefix='',options,limit=48}={}){
    const content=[{type:'text',text:request}]
    const frame=vision&&pixels||undefined
    if(frame){content.unshift({type:'image'});visual++}
    const text=processor.apply_chat_template([{role:'user',content}],{
      add_generation_prompt:true,tokenize:false,enable_thinking:false
    })+prefix
    const inputs=await processor(text,frame)
    const offset=inputs.input_ids.dims.at(-1)
    const ids=options?.map(token)
    if(ids&&new Set(ids).size!==ids.length)throw Error('造型选项的首词元重复')
    let scores
    const output=await generate(model,{...inputs,max_new_tokens:ids?1:limit,do_sample:false,
      ...(ids?{logits_processor:[(_,logits)=>{
        scores=ids.map(id=>logits.data[id])
        return logits
      }]}:{})
    },flush)
    words+=output.dims.at(-1)-offset
    questions++
    if(ids){
      if(!scores?.every(Number.isFinite))throw Error('模型没有返回有效的结构分数')
      return scores
    }
    return processor.batch_decode(output.slice(null,[offset,null]),{skip_special_tokens:true})[0]
      .replace(/[<>\u0000-\u001F]/g,' ').replace(/\s+/g,' ').trim().slice(0,480)
  }
  const result=await draw(ask)
  await flush?.()
  return {...result,ms:performance.now()-loaded,loadMs:loaded-start,words,questions,visual,model:weightSet(source).label}
}
function visionInput(image,RawImage){
  const scale=512/Math.max(image.width,image.height)
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(64,Math.round(image.width*scale/32)*32)
  canvas.height=Math.max(64,Math.round(image.height*scale/32)*32)
  const c=canvas.getContext('2d')
  c.fillStyle='#fff'
  c.fillRect(0,0,canvas.width,canvas.height)
  c.drawImage(image,0,0,canvas.width,canvas.height)
  return RawImage.fromCanvas(canvas)
}
const choices=[
  ['用途','传信快船 探险船 贸易商船 战舰 皇家旗舰 海盗船 渔船 游艇 巡逻舰'],
  ['大小','小型 中型 大型 巨型'],['船身','细长 适中 宽大'],['船尾','低尾楼 中尾楼 高尾楼'],
  ['桅杆','单桅 双桅 三桅 四桅 五桅'],['主帆','三角帆 纵帆 横帆 混合帆 中式硬帆'],
  ['帆布','白帆 米色帆 红帆 蓝帆 黑帆 黄帆 绿帆 紫帆'],['船身颜色','木色 红色 蓝色 绿色 黑色 白色'],
  ['武装','无炮 单层炮 双层炮'],['装饰','朴素 精致 华丽']
]
// Evaluate one independent semantic decision with a single short prefill.
export const roles=[
  ['传信快船','快递、送信或逃离追击'],['探险船','探索新航路、测绘或远行'],
  ['贸易商船','携带货物、经商或运输'],['战舰','火力、舰队作战或攻城'],
  ['皇家旗舰','王室出巡、加冕或炫耀权威'],['海盗船','抢劫、伏击或偷袭商队'],
  ['渔船','捕鱼、撒网或日常生计'],['游艇','私人休闲、婚礼或观光'],
  ['巡逻舰','巡逻、警戒或护送'],['渡船','摆渡、搭载旅客或短途通勤'],
  ['桨帆船','划桨、长船或维京航行'],['中式帆船','中式帆船或东方海贸']
]
async function vote(model,processor,task,alphabet){
  const ids=Array.from(alphabet,key=>processor.tokenizer.encode(key,{add_special_tokens:false})[0])
  const text=processor.apply_chat_template([{role:'user',content:[{type:'text',text:task}]}],{add_generation_prompt:true,tokenize:false,enable_thinking:false})
  const inputs=await processor(text)
  const scores=[]
  await model.generate({...inputs,max_new_tokens:1,do_sample:false,logits_processor:[(_,logits)=>{
    for(const id of ids)scores.push(logits.data[id])
    return logits
  }]})
  return scores
}
export async function purpose(prompt,source='local',report=()=>{},shift=0){
  const {model,processor}=await resident(source,report)
  const alphabet='ABCDEFGHIJKL'
  const entries=roles.map((_,i)=>roles[(i+shift)%roles.length])
  const list=entries.map(([role,text],i)=>alphabet[i]+'. '+role+'（'+text+'）').join('\n')
  const task='根据用户的场景判断这艘船最主要的用途。只输出最贴切选项的一个大写英文字母。\n'+list+'\n用户的场景：'+prompt+'\n选项是？'
  const scores=await vote(model,processor,task,alphabet)
  const high=Math.max(...scores)
  const den=scores.reduce((n,x)=>n+Math.exp(x-high),0)
  return entries.map(([name],i)=>({name,p:+(Math.exp(scores[i]-high)/den).toFixed(4),raw:scores[i]})).sort((a,b)=>b.p-a.p)
}
// Use is not propulsion: a merchantman or a warship can still be rowed.
// Ask the resident model on indirect action briefs. Avoid spending a prefill
// on explicit oar orders or treating tow lines, wheels and sheets as oars.
async function propulsion(model,processor,prompt){
  if(!/人力|双臂|双手|臂力|发力|力气|力量|手动|划行|划水|拨水|推水|鼓点|号子|两排人|手摇/.test(prompt)||
     /桨|橹|拉纤|纤夫|拖曳|拖船|明轮|踏轮|水轮|蒸汽|拉绳|拉网|升帆|拉帆|举起|招手/.test(prompt))return
  const ask=async question=>{
    const text='阅读文字，直接回答问题，用一个字，不要解释。\n'+prompt+'\n'+question+'回答是或否。'
    const [yes,no]=await vote(model,processor,text,'是否')
    return yes-no
  }
  const human=await ask('文字中是否包含人力作为动力来源？')
  const stroke=human<.55&&human>-.35?await ask('船员需要通过手臂划水来推进船只吗？'):null
  return {human,stroke,rowing:human>=.55||stroke>1.2}
}
// Rotate labels to reduce positional bias. The independently generated
// interpretation breaks close ties without overruling strong agreement.
export function combinePurpose(samples,answer) {
  const first=answer.match(/用途：([^\n]+)/)?.[1]
  const ranked=roles.map(([name])=>{
    const logit=samples.reduce((n,list)=>n+list.find(o=>o.name===name).raw,0)/samples.length
    return {name,logit:logit+(first===name ? .78 : 0)}
  }).sort((a,b)=>b.logit-a.logit)
  const margin=ranked[0].logit-ranked[1].logit
  return {name:ranked[0].name,margin,ranked:ranked.slice(0,3)}
}
export const instruction=(prompt,vision)=>[
  vision?'请以图中这艘木帆船为准，根据用户要求修改。认真观察船身和帆，数每根挂旗的主桅杆。':'根据用户的描述设计一艘符合要求的历史帆船。请推断其最合适的用途和外观，优先考虑用户要求。',
  '以精简的中文表格给出船型用途、尺寸、船身比例、船尾高度、桅杆数量、主帆形状、帆色、船色、武装、装饰。',
  '用户要求：'+(prompt||'根据图片内容还原')
].join('\n')
// Constrain decoding, not the prompt. Qwen picks the most likely valid next
// token of each field. Model outputs are data and never used as HTML or code.
function format(tokenizer,offset,observe,limits) {
  const tokens=str=>tokenizer.encode(str,{add_special_tokens:false})
  const options=choices.map(([key,words])=>[key,limits?.[key]??words.split(' ')])
  const fields=options.flatMap(([key,values])=>[[tokens(key+'：')],values.map(w=>tokens(w+'\n'))])
  let announced=-1
  return (ids,scores)=>{
    let field=0,paths=fields[0],level=0
    for(const token of ids[0].slice(offset)){
      paths=paths.filter(seq=>seq[level]===Number(token))
      level++
      const complete=paths.find(seq=>seq.length===level)
      if(complete){
        if(observe&&field%2&&field>announced){
          const [key,values]=options[(field-1)/2]
          observe({key,value:values[fields[field].indexOf(complete)]})
          announced=field
        }
        paths=fields[++field];level=0
      }
    }
    const next=paths?[...new Set(paths.map(seq=>seq[level]))]:[248046]
    if(!next.length)throw Error('解析图文模型的字段时遇到异常')
    const values=next.map(id=>scores.data[id])
    scores.data.fill(-Infinity)
    next.forEach((id,i)=>scores.data[id]=values[i])
    return scores
  }
}
export async function interpret({prompt='',image=null,source='local',report=()=>{},ask,observe,flush,readIdentity}) {
  const start=performance.now()
  const {model,processor,RawImage}=await resident(source,report)
  const loaded=performance.now()
  const pixels=image?visionInput(image,RawImage):undefined
  const identity=await readIdentity?.(async question=>{
    const [yes,no]=await vote(model,processor,question,'是否')
    return yes-no
  },report)
  const context=identity?.context
  const content=[{type:'text',text:ask??instruction(context?context+'\n'+prompt:prompt,!!image)}]
  if(pixels)content.unshift({type:'image'})
  const text=processor.apply_chat_template([{role:'user',content}],{
    add_generation_prompt:true,tokenize:false,enable_thinking:false
  })
  let intent,drive
  function resolve(scores,answer){
    const prediction=combinePurpose(scores,answer)
    const allowed=identity?.limits?.用途
    if(!allowed||allowed.includes(prediction.name))return {...prediction,drive,identity}
    const selected=answer.match(/用途：([^\n]+)/)?.[1]
    return {...prediction,name:allowed.includes(selected)?selected:allowed[0],
      rawPurpose:prediction.name,drive,identity}
  }
  if(image&&identity){
    intent={identity}
    const publish=observe
    if(publish)observe=event=>publish({...event,intent})
  }
  async function rankPurpose(){
    report('根据用途核对船型与帆装')
    const scores=[]
    const scenario=context?context+'\n用户原文：'+prompt:prompt
    for(const shift of [0,3,6,9])scores.push(await purpose(scenario,source,report,shift))
    drive=await propulsion(model,processor,prompt)
    return scores
  }
  // Resolve the intended use with the very first field. A late
  // classification must not replace a fully rigged ship.
  if(prompt&&!image&&flush&&observe){
    const scores=await rankPurpose(),publish=observe
    observe=event=>{
      if(event.key==='用途')intent=resolve(scores,'用途：'+event.value)
      publish({...event,intent})
    }
  }
  report(image?'阅读参考图与描述':'推敲船体与帆装')
  const inputs=await processor(text,pixels)
  const offset=inputs.input_ids.dims.at(-1)
  const result=await generate(model,{...inputs,max_new_tokens:110,do_sample:false,logits_processor:[format(processor.tokenizer,offset,observe,identity?.limits)]},flush)
  const output=processor.batch_decode(result.slice(null,[offset,null]),{skip_special_tokens:true})[0]
  const answer=output.replace(/<think>[\s\S]*?<\/think>/g,'').trim()
  if(!answer)throw Error('没有读到模型的设计建议')
  if(prompt&&!image&&!intent)intent=resolve(await rankPurpose(),answer)
  const duration=performance.now()-loaded
  return {answer,intent,loadMs:loaded-start,ms:duration,words:result.dims.at(-1)-offset}
}
