// Run after building the atlas with all three MLP versions, on port 5198.
// The shared comparison runtime validates and reloads the exact GLB for each tile.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {createCanvas} from '@napi-rs/canvas'
import {forms} from '../../src/roles/schema.js'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {renderComparison} from './compare-runtime.mjs'

const out='research/mlp/v3'
const seed=311
const columns=['v1','v2','v3']
const prompts=[
  ['royal','皇家加莱船，改成三桅，适合远洋探险'],
  ['lorcha','澳门中葡帆船，只把帆改为蓝色'],
  ['hybrid','维京长船换上福船的帆装'],
  ['ottoman','奥斯曼加莱赛船，去掉所有火炮，其他保持原样'],
  ['river','内河没有风，水浅，沿途经常要从很矮的桥下穿过']
]

const w=680,h=432,gap=4,top=82,question=68,caption=156,row=question+h+caption
const sheet=createCanvas(columns.length*w+(columns.length-1)*gap,top+row*prompts.length)
const ctx=sheet.getContext('2d')
const navy='#0f2933',ink='#173844',gold='#ffcf82',ivory='#faf8ef'
function fill(color,x,y,width,height){
  ctx.fillStyle=color
  ctx.fillRect(x,y,width,height)
}
function label(text,x,y,width,size,color,weight=500,face='"Microsoft YaHei"'){
  for(let px=size;px>=16;px--){
    ctx.font=weight+' '+px+'px '+face+', sans-serif'
    if(ctx.measureText(text).width>width)continue
    ctx.fillStyle=color
    ctx.textBaseline='middle'
    ctx.fillText(text,x,y)
    return
  }
  throw Error('Caption too wide '+text)
}
fill(navy,0,0,sheet.width,sheet.height)
label('SailForge',26,top/2,235,41,gold,700,'Georgia')
label('局部改造   /   三版模型实测',274,top/2,820,32,ivory,600)
label('种子 '+seed+'   ·   同组同视角，按船体取景   ·   GLB 成品回读',sheet.width-760,top/2,730,26,'#c4dcda')

function rigging({masts,jib,sprit}){
  if(!masts.length)return '无桅'
  const groups=[]
  for(const {sail} of masts){
    if(groups.at(-1)?.sail===sail)groups.at(-1).n++
    else groups.push({sail,n:1})
  }
  const list=groups.map(({sail,n})=>forms[sail]+(n>1?' × '+n:''))
  if(jib)list.push('艏帆 × '+jib)
  if(sprit)list.push('艏斜桁帆')
  return masts.length+' 桅    '+list.join('、')
}
function dimensions(p){
  const d=p.deck
  return [p.length+' × '+p.beam+' m',d.oars?d.oars+' 对桨':'无桨',d.guns?d.guns+' 层舷炮':'无舷炮'].join('    ·    ')
}
function references(record){
  if(record.version===1)return '仅输入描述向量'
  if(record.version===3&&!record.inheritance.active)return '沿用 V2 预测'
  return record.references.length?'参考 '+record.references.map(r=>r.name).join('、'):'无参考母版'
}
function adjustments(record){
  return record.overrides.length?'规则修正  '+record.overrides.join('、'):'无额外规则修正'
}
function tile(col,index,result,image){
  const x=col*(w+gap),y=top+index*row
  if(!col){
    fill('#203f4a',0,y,sheet.width,question)
    label(String(index+1).padStart(2,'0'),27,y+question/2,60,32,gold,600,'Georgia')
    label(result.text,100,y+question/2,1030,30,ivory,600)
    // Baseline data is a visual reference only and never passed to predict().
    const base=result.v3.inheritance?.base
    const p=cards.find(c=>c.name===base)?.baseline
    if(p&&result.v3.inheritance.active){
      const summary='原型   '+base+'    ·    '+p.rig.masts.length+' 桅    ·    '+dimensions(p)
      label(summary,1160,y+question/2,sheet.width-1190,24,'#c4dcda')
    }
  }
  ctx.drawImage(image,x,y+question,w,h)
  const rgba=ctx.getImageData(x,y+question,w,h).data
  let dark=0
  for(let i=0;i<rgba.length;i+=4)if(rgba[i]+rgba[i+1]+rgba[i+2]<380)dark++
  assert(dark>450,'Empty frame '+result.id+' '+columns[col])
  const record=result[columns[col]],p=record.plan
  const line=y+question+h
  fill([ivory,'#e9f0f0','#d8f2e6'][col],x,line,w,caption)
  label(['V1   纯文本','V2   检索增强','V3   特征继承'][col],x+22,line+26,198,27,ink,700)
  label(references(record),x+232,line+26,w-254,22,'#355b5a')
  label(dimensions(p),x+22,line+64,w-44,25,ink,600)
  label(rigging(p.rig),x+22,line+99,w-44,24,ink)
  label(adjustments(record),x+22,line+132,w-44,21,'#42625f')
}

const {renderer,results}=await renderComparison({
  out,w,h,seed,prompts,columns,tile,
  predict:async({id,text,seed})=>{
    const result={id,text,seed}
    for(const version of [1,2,3])result['v'+version]=await window.atlasQA.predict(text,seed,version)
    return result
  },
  validate(result){
    for(const [i,key] of columns.entries()){
      const record=result[key]
      assert.equal(record.version,i+1)
      assert(record.raw&&record.plan&&Number.isFinite(record.ms))
      assert(Array.isArray(record.overrides)&&Array.isArray(record.references))
    }
    assert.equal(typeof result.v3.inheritance?.active,'boolean')
  },
  log(result){
    console.log(result.text)
    for(const key of columns){
      const r=result[key]
      console.log(key,dimensions(r.plan),rigging(r.plan.rig),adjustments(r),r.glb.validation.numWarnings,'warnings')
    }
  }
})
const gallery=createCanvas(sheet.width,top+3*row)
gallery.getContext('2d').drawImage(sheet,0,0)
writeFileSync(out+'/comparison.jpg',sheet.toBuffer('image/jpeg',95))
writeFileSync(out+'/gallery.jpg',gallery.toBuffer('image/jpeg',95))
writeFileSync(out+'/results.json',JSON.stringify({renderer,seed,results},null,2)+'\n')
console.log(renderer,results.length*columns.length,'GLBs validated and reloaded. No outside requests.')
