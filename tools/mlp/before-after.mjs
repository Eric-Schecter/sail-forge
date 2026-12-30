// Compare untouched catalogue geometry and V3 edits, using the local atlas on :5198.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {createCanvas} from '@napi-rs/canvas'
import {baselineSeed as seed,cards} from '../../src/roles/archetypes/catalog.js'
import {renderComparison} from './compare-runtime.mjs'

const out='research/mlp/v3/before-after'
const cases={
  royal:{base:'皇家加莱船',text:'皇家加莱船，改成三桅，适合远洋探险',
    before:'双桅三角帆',after:'三桅三角帆，增设探险装备'},
  lorcha:{base:'澳门中葡帆船',text:'澳门中葡帆船，只把帆改为蓝色',
    before:'双桅米色硬帆',after:'仅将帆面改为蓝色'},
  hybrid:{base:'维京长船',text:'维京长船换上福船的帆装',
    before:'单桅横帆',after:'换装福船的三桅硬帆'}
}
const prompts=Object.entries(cases).map(([id,c])=>[id,c.text])
const baseline=name=>cards.find(c=>c.name===name).baseline
const columns=['original','v3']

function validate(result){
  const {id,v3}=result
  const {base}=cases[id]
  // The left column comes straight from the catalogue, independent of retrieval.
  const original=baseline(base)
  result.original={plan:original}
  assert.equal(v3.version,3)
  assert(v3.inheritance.active)
  assert.equal(v3.inheritance.base,base)
  const expected=structuredClone(original)
  if(id==='royal'){
    assert.equal(original.rig.masts.length,2)
    const masts=v3.plan.rig.masts
    assert.equal(masts.length,3)
    assert(masts.every(m=>m.sail==='lateen'))
    expected.rig.masts=masts
    expected.deck.outfit='scout'
    assert(v3.plan.deck.cargo>original.deck.cargo)
    expected.deck.cargo=v3.plan.deck.cargo
  }else if(id==='lorcha'){
    assert.equal(original.paint.sail,'#eedcba')
    expected.paint.sail='#245682'
  }else{
    assert.equal(original.rig.masts[0].sail,'square1')
    assert.equal(original.rig.masts.length,1)
    expected.rig.masts=baseline('福船').rig.masts
    assert.equal(expected.rig.masts.length,3)
    assert(expected.rig.masts.every(m=>m.sail==='lug'))
  }
  assert.deepEqual(v3.plan,expected,id+' changed an unrelated field or missed the edit')
}

const w=638,h=340,gap=4,top=70,band=54
const sheet=createCanvas(w*2+gap,top+prompts.length*(h+band))
const ctx=sheet.getContext('2d')
const navy='#0e2a36',ivory='#fdf9ed',gold='#ffcf82',mint='#b2ecd9'
ctx.fillStyle=navy
ctx.fillRect(0,0,sheet.width,sheet.height)
function label(text,x,y,max,size,color,weight=600,face='"Microsoft YaHei"'){
  ctx.font=weight+' '+size+'px '+face+', sans-serif'
  assert(ctx.measureText(text).width<=max,'Caption overflow '+text)
  ctx.fillStyle=color
  ctx.textBaseline='middle'
  ctx.fillText(text,x,y)
}
label('SailForge',22,top/2,205,32,gold,700,'Georgia')
label('原始母版',248,top/2,340,25,ivory)
label('V3  改造后',w+gap+22,top/2,312,25,mint)
label('种子 '+seed+'   ·   GLB 回读',1030,top/2,236,19,'#c6dcdc',500)

function tile(col,index,result,image){
  const x=col*(w+gap),y=top+index*(h+band)
  const {base,before,after}=cases[result.id]
  const {length,beam,deck}=result.original.plan
  ctx.fillStyle=col?'#1a4949':'#223f4b'
  ctx.fillRect(x,y,w,band)
  if(!col){
    label(base,x+22,y+band/2,204,24,ivory)
    label(before,x+248,y+band/2,360,21,'#c6dcdc',500)
  }else{
    label(after,x+22,y+band/2,316,22,mint)
    const kept='保留 '+length+' × '+beam+' m'+(deck.oars?'  ·  '+deck.oars+' 对桨':'  ·  双桅')
    label(kept,x+346,y+band/2,w-358,19,ivory,500)
  }
  ctx.drawImage(image,x,y+band,w,h)
  const pixels=ctx.getImageData(x,y+band,w,h).data
  let dark=0
  for(let i=0;i<pixels.length;i+=4){
    if(pixels[i]+pixels[i+1]+pixels[i+2]>=380)continue
    const px=i/4%w,py=Math.floor(i/4/w)
    // A soft, desaturated studio shadow can reach the bottom of the image.
    const color=pixels.subarray(i,i+3)
    if(py>=h-2&&Math.max(...color)-Math.min(...color)<45)continue
    assert(px>1&&px<w-2&&py>1&&py<h-2,'Clipped frame '+result.id+' '+columns[col]+' '+[px,py,...color])
    dark++
  }
  assert(dark>450,'Empty frame '+result.id+' '+columns[col])
}

const {renderer,results}=await renderComparison({
  out,w,h,seed,prompts,columns,tile,validate,
  predict:async({id,text,seed})=>{
    // Leave room for the shadow under the keel in the wider two-column layout.
    document.querySelector('#framing').style.inset='6px 6px 16px'
    return {id,text,seed,v3:await window.atlasQA.predict(text,seed,3)}
  },
  log(result){
    console.log(result.id,...columns.map(k=>result[k].glb.readbackTriangles),'triangles')
    for(const k of columns)assert.equal(result[k].glb.validation.numWarnings,0)
  }
})
writeFileSync(out+'/preview.jpg',sheet.toBuffer('image/jpeg',95))
writeFileSync(out+'/results.json',JSON.stringify({renderer,seed,results},null,2)+'\n')
console.log(renderer,results.length*columns.length,'GLBs validated and reloaded.')
