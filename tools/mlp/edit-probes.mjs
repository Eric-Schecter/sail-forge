// Handwritten acceptance prompts. Run against a built local atlas after training.
// Neither the references returned by the model nor its change labels set the targets.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {namedPaint} from '../../src/design/brief.js'
import {swatches} from '../../src/roles/orders.js'
import {cards,compileCard} from '../../src/roles/archetypes/catalog.js'

const seed=311
const url='http://127.0.0.1:'+(process.env.PORT||5198)+'/'
const out='research/mlp/v3'
const fresh=process.argv.includes('--fresh')
const dyes=new Map()
for(const [name,hex] of Object.entries(swatches)){
  dyes.set(hex,name)
  dyes.set(namedPaint(name+'色').value,name)
}
function read(p){
  const {deck:d,rig:r,paint:c}=p
  const sails=r.masts.map(m=>m.sail)
  return {
    type:p.type,length:p.length,beam:p.beam,oars:d.oars,guns:d.guns,
    deckGuns:d.outfit==='war'?d.battery:0,outfit:d.outfit,cargo:d.cargo,
    masts:sails.length,rig:sails.join('/'),cloth:sails.some(s=>s!=='bare')?(dyes.get(c.sail)??c.sail):null,
    emblem:c.emblem,beak:d.beak
  }
}
const baseline=name=>read(compileCard(cards.find(c=>c.name===name),seed))
const atLeast=min=>({min})
const near=x=>({min:+(x*.975).toFixed(4),max:+(x*1.025).toFixed(4)})
const disarmed={guns:0,deckGuns:0}
const probes=[
  {kind:'single',base:'皇家加莱船',text:'皇家加莱船的金帆太抢眼了，给我染成红色吧，帆上的盾徽还留着。',
    goal:{cloth:'红'},keep:['rig','emblem','beak','oars','guns']},
  {kind:'single',base:'奥斯曼加莱赛船',text:'奥斯曼加莱赛船光靠风走就行，两边的桨都拆了，炮别动。',
    goal:{oars:0},keep:['guns','rig','cloth']},
  {kind:'single',base:'瓦萨号战舰',text:'想做个没装武器的瓦萨号战舰，甲板上和两舷一门炮都别留。',
    goal:disarmed,keep:['rig','cloth','emblem','oars']},
  {kind:'single',base:'汉萨柯克船',text:'汉萨柯克船横着再宽一成，长度就照旧，原来的货还得装得下。',
    goal:{beam:near(baseline('汉萨柯克船').beam*1.1)},keep:['rig','outfit','cargo','oars','guns']},
  {kind:'single',base:'茶叶飞剪船',text:'茶叶飞剪船我只想留两根桅杆，白帆和运茶的货舱照旧。',
    goal:{masts:2},keep:['cloth','outfit','cargo','oars','guns']},
  {kind:'single',base:'竞渡龙舟',text:'这条竞渡龙舟要坐二十四个桨手，一人一支桨，左右各十二支。',
    goal:{oars:12},keep:['rig','beak','guns']},
  {kind:'multi',base:'东印度商船',text:'给东印度商船换一套蓝帆，再卸掉船上所有的火炮。货物不用搬走。',
    goal:{cloth:'蓝',...disarmed},keep:['rig','outfit','cargo','oars']},
  {kind:'multi',base:'福船',text:'福船还是挂硬帆，不过这次用双桅，帆布要红色的。',
    goal:{rig:'lug/lug',cloth:'红'},keep:['outfit','oars','guns']},
  {kind:'multi',base:'威尼斯加莱赛船',text:'威尼斯加莱赛船退役了，想拿它去探险。把炮卸干净，带上勘探艇，划桨的位置照旧。',
    goal:{outfit:'scout',...disarmed},keep:['rig','oars','cloth']},
  {kind:'borrow',base:'地中海加莱船',donor:'福船',text:'保留地中海加莱船这副细长的船身和整排桨，桅杆和帆整套照福船来装。',
    goal:{rig:baseline('福船').rig},keep:['oars','guns']},
  {kind:'borrow',base:'沙船',donor:'维京长船',text:'沙船上那几张硬帆只想换个颜色，跟维京长船的帆一个色就好。',
    goal:{cloth:baseline('维京长船').cloth},keep:['rig','outfit','oars','guns']},
  {kind:'borrow',base:'澳门中葡帆船',donor:'茶叶飞剪船',text:'拿澳门中葡帆船当底子，借一套茶叶飞剪船的桅杆和帆过来，帆布统一用绿色。',
    goal:{rig:baseline('茶叶飞剪船').rig,cloth:'绿'},keep:['outfit','oars','guns']},
  {kind:'free',text:'湖心岛接送客人的小渡船，桥洞很低，竖不起桅杆，没风就得靠人划。别装武器。',
    goal:{masts:0,oars:atLeast(1),...disarmed}},
  {kind:'free',text:'想象一条给海岛送水果的货船，三根桅杆都挂红帆，做生意不带炮。',
    goal:{masts:3,cloth:'红',cargo:atLeast(1),...disarmed}},
  {kind:'free',text:'我画了艘巡逻用的海防快艇，左右两舷各有一层炮，船上只立两根桅杆，不需要划桨。',
    goal:{guns:1,masts:2,oars:0}},
  {kind:'free',text:'想要一艘夜里送信的小船，一面蓝色三角帆就够了，风停了还能用桨赶路。',
    goal:{rig:'lateen',cloth:'蓝',oars:atLeast(1)}}
]

// Separate follow-up set, run with --fresh. Do not overwrite the initial report.
const freshProbes=[
  {kind:'single',base:'绿眉毛鸟船',text:'绿眉毛鸟船这几张白帆太素，换成蓝帆试试。那排炮我还要。',
    goal:{cloth:'蓝'},keep:['rig','guns','oars','outfit']},
  {kind:'single',base:'轻型加莱船',text:'轻型加莱船上再添一根桅杆，凑成双桅。两张都挂原来那种红色三角帆，桨别少。',
    goal:{rig:'lateen/lateen'},keep:['cloth','oars','guns']},
  {kind:'single',base:'中式战船',text:'中式战船以后不用人划了，船桨一根都不要，原有的两张硬帆留下。',
    goal:{oars:0},keep:['rig','cloth','guns']},
  {kind:'single',base:'风帆战列舰',text:'风帆战列舰火力有点过头，舷炮只留一层就够，三根桅杆和上面的帆都别动。',
    goal:{guns:1},keep:['rig','cloth','oars']},
  {kind:'single',base:'运河漕船',text:'运河漕船短了点，船长改到21米，宽度先不动。还是拉货用。',
    goal:{length:near(21)},keep:['rig','outfit','cargo','oars','guns']},
  {kind:'single',base:'拉丁卡拉维尔',text:'想让拉丁卡拉维尔开起来稳一点，船宽增加百分之十，桅帆不要动。',
    goal:{beam:near(baseline('拉丁卡拉维尔').beam*1.1)},keep:['rig','cloth','oars','guns']},
  {kind:'borrow',base:'谢贝克快船',donor:'风帆护卫舰',text:'保留谢贝克快船的帆色和船身，桅杆跟帆照搬风帆护卫舰的那一套，桨数照旧。',
    goal:{rig:baseline('风帆护卫舰').rig},keep:['cloth','oars','guns']},
  {kind:'multi',base:'朝鲜板屋船',text:'要一艘不带炮的朝鲜板屋船。硬帆刷成绿色，两边照样留着桨。',
    goal:{cloth:'绿',...disarmed},keep:['rig','oars']}
]

// Guard the base hull family and size, plus attributes important to each prompt.
// A borrowed rig means its ordered sail types and tiers, not identical mast positions.
function protectedFields({base,goal,keep=[]}){
  if(!base)return {}
  const b=baseline(base)
  const keys=['type','length','beam',...keep].filter(k=>!Object.hasOwn(goal,k))
  return Object.fromEntries(keys.map(k=>[k,['length','beam'].includes(k)?near(b[k]):b[k]]))
}
function score(plan,{goal,protect}){
  const actual=read(plan),failures=[]
  for(const [kind,tests] of Object.entries({goal,protect})){
    for(const [field,expected] of Object.entries(tests)){
      const value=actual[field]
      assert.notEqual(value,undefined,field)
      const ok=typeof expected==='object'
        ? value>=expected.min&&value<=(expected.max??Infinity)
        : value===expected
      if(!ok)failures.push({kind,field,expected,actual:value})
    }
  }
  return {success:!failures.length,goalMet:!failures.some(f=>f.kind==='goal'),
    preserved:!failures.some(f=>f.kind==='protect'),failures,actual}
}
function summarize(rows){
  const summary={count:rows.length}
  for(const stage of ['raw','final']){
    summary[stage]={success:rows.filter(r=>r[stage].success).length,goalMet:rows.filter(r=>r[stage].goalMet).length,
      preserved:rows.filter(r=>r.base&&r[stage].preserved).length,withBase:rows.filter(r=>r.base).length}
  }
  return summary
}

const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu']})
try{
  const context=await browser.newContext({serviceWorkers:'block'})
  const errors=[],results=[]
  await context.route('**/*',r=>{
    if(r.request().url().startsWith(url))return r.continue()
    errors.push('External request blocked')
    return r.abort()
  })
  const page=await context.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(url+'?qa')
  await page.waitForFunction(()=>!!window.atlasQA)
  assert(await page.evaluate(()=>window.atlasQA.ready),'BGE unavailable')
  for(const probe of fresh?freshProbes:probes){
    const spec={...probe,protect:protectedFields(probe)}
    const r=await page.evaluate(({text,seed})=>window.atlasQA.predict(text,seed,3),{text:probe.text,seed})
    assert.equal(r.version,3)
    const raw=score(r.raw,spec),final=score(r.plan,spec)
    results.push({...spec,raw,final,inheritance:r.inheritance,references:r.references,overrides:r.overrides})
    const status=s=>s.success?'OK':s.failures.map(f=>f.field).join(',')
    console.log(status(raw),'->',status(final),probe.text)
  }
  assert.deepEqual(errors,[])
  const byKind=Object.fromEntries(Object.entries(Object.groupBy(results,r=>r.kind)).map(([k,v])=>[k,summarize(v)]))
  const report={version:3,seed,summary:summarize(results),byKind,results}
  mkdirSync(out,{recursive:true})
  writeFileSync(out+(fresh?'/fresh-probes.json':'/probes.json'),JSON.stringify(report,null,2)+'\n')
  console.log(report.summary,byKind)
}finally{await browser.close()}
