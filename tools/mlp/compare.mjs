// From the retrieval worktree, while the atlas server is running:
// node tools/mlp/compare.mjs
// Both images in a row come from GLBs exported by the same build. A rejected
// retrieval is labelled as a suggestion and never counted as a generated match.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {createCanvas} from '@napi-rs/canvas'
import {renderComparison} from './compare-runtime.mjs'

const out='research/mlp'
const seed=311
const prompts=[
  ['hybrid','融合福船和维京长船的双桅探险船，配备划桨和红色硬帆'],
  ['river','内河没有风，水浅，沿途经常要从很矮的桥下穿过'],
  ['battle','舰队正面作战的宽体战舰，双层火炮，三桅白色横帆'],
  ['royal','国王出巡用的大型仪仗旗舰，金色船帆，华丽高耸的船尾'],
  ['scout','沿海岸侦察的轻型快船，船身狭长，只有一面蓝色三角帆']
]
const w=800,h=500,gap=4,top=78,question=65,caption=88,row=question+h+caption
const sheet=createCanvas(2*w+gap,top+row*prompts.length)
const gallery=createCanvas(sheet.width,top+2*(h+caption)+gap)
const galleryCtx=gallery.getContext('2d')
const ctx=sheet.getContext('2d')
const navy='#0f2933',gold='#f4cc8a',ivory='#f3f1e5',ink='#183641'
function fill(color,x,y,width,height){
  ctx.fillStyle=color
  ctx.fillRect(x,y,width,height)
}
function writeLabel(context,text,x,y,size,color,weight=600,face='"Microsoft YaHei"'){
  context.font=weight+' '+size+'px '+face+', sans-serif'
  context.fillStyle=color
  context.textBaseline='middle'
  context.fillText(text,x,y)
}
const label=writeLabel.bind(null,ctx),galleryLabel=writeLabel.bind(null,galleryCtx)
fill(navy,0,0,sheet.width,sheet.height)
label('SailForge',28,top/2,38,gold,700,'Georgia')
label('母版检索与 MLP 试造对比',260,top/2,30,ivory)
label('种子 '+seed+'   ·   同角度，按船体自动取景',sheet.width-465,top/2,24,'#c1d9d7',400)
galleryCtx.fillStyle=navy
galleryCtx.fillRect(0,0,gallery.width,gallery.height)
galleryLabel('SailForge',28,top/2,38,gold,700,'Georgia')
galleryLabel('本地 MLP 第一版试造',260,top/2,30,ivory)
galleryLabel('种子 '+seed+'   ·   GLB 回读渲染',gallery.width-360,top/2,24,'#c1d9d7',400)
function galleryTile(index,result,image,changes){
  const titles=['福船 × 维京长船','无风浅水过矮桥','双层炮列战舰','金帆仪仗旗舰']
  if(index>=titles.length)return
  const x=index%2*(w+gap),y=top+Math.floor(index/2)*(h+caption+gap)
  galleryCtx.drawImage(image,x,y,w,h)
  galleryCtx.fillStyle=ivory
  galleryCtx.fillRect(x,y+h,w,caption)
  galleryLabel(titles[index],x+25,y+h+24,27,ink)
  galleryLabel(changes?'按指令修正 '+changes:'无额外指令覆盖',x+330,y+h+24,21,'#3a6159',400)
  galleryLabel(describe(result.mlp.plan),x+25,y+h+60,23,ink,400)
}
function describe(p){
  const n=p.rig.masts.length
  return [p.length+' × '+p.beam+' m',n?n+' 桅':'无桅',p.deck.oars?p.deck.oars+' 对桨':'无桨',
    p.deck.guns?p.deck.guns+' 层舷炮':'无舷炮'].join('    ·    ')
}
function tile(col,index,result,image){
  const x=col*(w+gap),y=top+index*row
  if(!col){
    fill('#203f4a',0,y,sheet.width,question)
    label('0'+(index+1),28,y+question/2,32,gold,600,'Georgia')
    label(result.text,95,y+question/2,30,ivory)
  }
  ctx.drawImage(image,x,y+question,w,h)
  const samples=ctx.getImageData(x,y+question,w,h).data
  let dark=0
  for(let i=0;i<samples.length;i+=4)if(samples[i]+samples[i+1]+samples[i+2]<380)dark++
  assert(dark>450,'Empty frame '+result.id+' column '+col)
  const line=y+question+h
  fill(col?'#daf0e9':ivory,x,line,w,caption)
  if(col){
    label('MLP 试造',x+25,line+24,26,ink)
    const changes=result.mlp.overrides.join('、')
    label(changes?'按指令修正 '+changes:'无额外指令覆盖',x+190,line+24,21,'#3a6159',400)
    galleryTile(index,result,image,changes)
  }else{
    const r=result.retrieval
    const status=r.selection==='single'?'命中母版':(r.selection==='multiple'?'多船型':'匹配弱')+'，仅展示候选'
    label('检索  ·  '+status+'  ·  '+r.hits[0].name,x+25,line+24,25,ink)
  }
  label(describe(col?result.mlp.plan:result.retrieval.plan),x+25,line+60,23,ink,400)
}

const {renderer,results}=await renderComparison({
  out,w,h,seed,prompts,columns:['retrieval','mlp'],tile,
  predict:async({id,text,seed})=>{
    const a=window.atlasQA
    const start=performance.now()
    const found=await a.search(text),selection=a.selection(found)
    const hits=found.map(({card,alias,cosine,lexical,score})=>({id:card.id,name:card.name,alias,cosine,lexical,score}))
    const retrieval={selection,hits,ms:performance.now()-start,plan:a.compileCard(found[0].card,seed)}
    const {plan,raw,overrides,ms}=await a.predict(text,seed)
    return {id,text,seed,retrieval,mlp:{plan,raw,overrides,ms}}
  },
  validate(result){
    assert(result.mlp.raw&&Array.isArray(result.mlp.overrides))
    assert(Number.isFinite(result.retrieval.hits[0].cosine))
  },
  log(result){
    console.log(result.id,result.retrieval.selection,result.retrieval.hits[0].id,'|',describe(result.mlp.plan),
      '|',result.mlp.overrides.join(' / '),'|',result.mlp.glb.validation.numWarnings,'GLB warnings')
  }
})
writeFileSync(out+'/comparison.jpg',sheet.toBuffer('image/jpeg',95))
writeFileSync(out+'/gallery.jpg',gallery.toBuffer('image/jpeg',95))
writeFileSync(out+'/results.json',JSON.stringify({renderer,seed,results},null,2)+'\n')
console.log(renderer,results.length*2,'GLBs validated and reloaded. No outside requests.')
