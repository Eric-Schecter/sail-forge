// From this worktree, after building the atlas with both trained models:
// node tools/mlp/compare-rag.mjs
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {createCanvas} from '@napi-rs/canvas'
import {forms} from '../../src/roles/schema.js'
import {renderComparison} from './compare-runtime.mjs'

const out='research/mlp/rag'
const seed=311
const prompts=[
  ['lorcha','澳门中葡帆船'],
  ['galliot','轻型加莱船'],
  ['royal','皇家加莱船，改成三桅，适合远洋探险'],
  ['hybrid','融合福船和维京长船的双桅探险船，配备划桨和红色硬帆'],
  ['river','内河没有风，水浅，沿途经常要从很矮的桥下穿过'],
  ['bird-junk','绿眉毛鸟船']
]
const columns=['v1','v2']
const w=800,h=500,gap=4,top=79,question=63,caption=119,row=question+h+caption
const sheet=createCanvas(2*w+gap,top+row*prompts.length)
const ctx=sheet.getContext('2d')
const navy='#0f2933',gold='#f4cc8a',ivory='#f3f1e5',ink='#183641'
function fill(color,x,y,width,height){
  ctx.fillStyle=color
  ctx.fillRect(x,y,width,height)
}
function label(text,x,y,width,size,color,weight=500,face='"Microsoft YaHei"'){
  for(let px=size;px>=16;px--){
    ctx.font=weight+' '+px+'px '+face+', sans-serif'
    if(ctx.measureText(text).width<=width){
      ctx.fillStyle=color
      ctx.textBaseline='middle'
      ctx.fillText(text,x,y)
      return
    }
  }
  throw Error('Caption too wide '+text)
}
fill(navy,0,0,sheet.width,sheet.height)
label('SailForge',28,top/2,222,38,gold,700,'Georgia')
label('纯文本 MLP 与检索增强 MLP',260,top/2,630,30,ivory,600)
label('同角度   ·   种子 '+seed+'   ·   GLB 成品回读，按船体取景',955,top/2,sheet.width-980,23,'#c1d9d7')
function describe({length,beam,rig,deck}){
  const n=rig.masts.length
  const sails=[]
  for(const m of rig.masts){
    if(sails.at(-1)?.sail===m.sail)sails.at(-1).count++
    else sails.push({sail:m.sail,count:1})
  }
  const sailList=sails.map(({sail,count})=>forms[sail]+(count>1?' × '+count:'')).join('、')
  return [length+' × '+beam+' m',n?n+' 桅 '+sailList:'无桅',deck.oars?deck.oars+' 对桨':'无桨',
    deck.guns?deck.guns+' 层舷炮':'无舷炮'].join('   ·   ')
}
function captionRef(refs){
  if(!refs.length)return '无参考母版'
  return refs.map(({name,kind})=>({exact:'船名',alias:'名称',semantic:'语义'})[kind]+' · '+name).join('   /   ')
}
function tile(col,index,result,image){
  const x=col*(w+gap),y=top+index*row
  if(!col){
    fill('#203f4a',0,y,sheet.width,question)
    label('0'+(index+1),28,y+question/2,63,32,gold,600,'Georgia')
    label(result.text,95,y+question/2,sheet.width-128,29,ivory,600)
  }
  ctx.drawImage(image,x,y+question,w,h)
  const bytes=ctx.getImageData(x,y+question,w,h).data
  let dark=0
  for(let i=0;i<bytes.length;i+=4)if(bytes[i]+bytes[i+1]+bytes[i+2]<380)dark++
  assert(dark>450,'Empty frame '+result.id+' column '+col)
  const line=y+question+h
  fill(col?'#daf0e9':ivory,x,line,w,caption)
  const {plan,references,overrides}=result[columns[col]]
  label(col?'MLP 2   检索增强':'MLP 1   纯文本',x+25,line+25,223,26,ink,600)
  label(col?captionRef(references):'仅输入描述向量',x+260,line+25,w-282,23,'#315756')
  label(describe(plan),x+25,line+62,w-50,23,ink)
  label(overrides.length?'按指令修正 '+overrides.join('、'):'无需指令修正',x+25,line+95,w-50,21,'#456862')
}

const {renderer,results}=await renderComparison({
  out,w,h,seed,prompts,columns,tile,
  predict:async({id,text,seed})=>{
    const a=window.atlasQA
    // Only the end-to-end predict path supplies the reference list, including
    // the decision to drop weak hits. Do not repeat the search here.
    const v1=await a.predict(text,seed,1)
    const v2=await a.predict(text,seed,2)
    return {id,text,seed,v1,v2}
  },
  validate({v1,v2}){
    assert.equal(v1.version,1)
    assert.equal(v2.version,2)
    assert.equal(v1.references.length,0)
    for(const r of [v1,v2]){
      assert(r.raw&&r.plan&&Array.isArray(r.overrides)&&Number.isFinite(r.ms))
      assert(Array.isArray(r.references)&&r.references.every(ref=>
        ref.id&&ref.name&&['exact','alias','semantic'].includes(ref.kind)&&Number.isFinite(ref.weight)))
    }
  },
  log({id,v1,v2}){
    console.log(id,captionRef(v2.references))
    for(const r of [v1,v2])console.log('  v'+r.version,describe(r.plan),r.overrides.join(' / '),
      r.glb.validation.numWarnings,'warnings')
  }
})
const gallery=createCanvas(sheet.width,top+3*row)
gallery.getContext('2d').drawImage(sheet,0,0)
writeFileSync(out+'/comparison.jpg',sheet.toBuffer('image/jpeg',95))
writeFileSync(out+'/gallery.jpg',gallery.toBuffer('image/jpeg',95))
writeFileSync(out+'/results.json',JSON.stringify({renderer,seed,results},null,2)+'\n')
console.log(renderer,results.length*2,'GLBs validated and reloaded. No outside requests.')
