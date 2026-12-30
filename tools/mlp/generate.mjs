// Run from the repository root. No network, LLM or evaluation prompts.
// Each semantic design has eight neighbouring hulls and five paraphrases.
// Split at ancestor level before drawing donors or sampling any variations.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {cards,compileCard,baselineSeed} from '../../src/roles/archetypes/catalog.js'
import {normalize,digest,clip,makeMast} from '../../src/roles/schema.js'
import {swatches} from '../../src/roles/orders.js'
import {random} from '../../src/mesh.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'
import {captions,rails} from './captions.mjs'

const held=new Set(['galliot','round-caravel','lorcha','bird-junk','skipjack','skuldelev-6'])
const missions='family family family wide slim rig rig rig hybrid hybrid hybrid hybrid bridge shoal windless scout expedition cargo escort frigate battle battery parade royal courier'.split(' ')
const roots=new Map(cards.map(c=>[c.id,compileCard(c)]))
const profile=p=>p.rig.masts.map(m=>m.sail).join('/')
const stations=[[],[53],[31,71],[17,48,78],[12,35,58,80],[12,29,46,63,80]]
function setRig(p,n,sail){
  const masts=stations[n].map((x,i)=>{
    const scale=1-Math.abs(x-48)/170
    return makeMast(x,(sail.startsWith('square')?91:75)*scale,sail,Math.min(51,133/n)*scale,2)
  })
  p.rig={masts,flags:Math.min(2,n),sprit:0,jib:0,puff:95,yaw:14}
  if(n&&sail==='lateen')Object.assign(p.rig,{sweep:75,tack:-1})
  p.deck.sprit=n?13:4
  if(n)delete p.deck.thwarts
}
function coat(p,choose,royal=false){
  const trim=choose(royal?'红蓝紫金':'木红蓝绿黑紫白金')
  const cloth=choose(royal?'金红白':'白白米金红绿蓝黑紫灰')
  Object.assign(p.paint,{trim:rails[trim],sail:swatches[cloth],border:royal?1:choose([0,1,2,3]),
    ink:'金米白灰'.includes(cloth)?'#73231c':'#ffda84',emblem:royal?8:choose([0,0,1,2,3,4,5,6,7,9])})
  if(p.paint.border===3)p.paint.stripe=p.paint.ink
}
// Envelopes specify target length and L/B, followed by propulsion and load.
// Numeric hull axes remain continuous below the semantic card protocol.
const envelopes={
  bridge:[13,19,4.1,5.2,[0],[],0,'none'],
  shoal:[19,32,3.3,4.6,[0,1],['lug','gaff'],0,'trade'],
  windless:[16,24,4.8,6.2,[0,1],['lateen','lug'],0,'none'],
  scout:[19,31,4.5,5.9,[1,2],['lateen','gaff','lug'],0,'scout'],
  expedition:[27,44,3.6,4.6,[2,3],['lateen','lug','square2'],0,'scout'],
  cargo:[34,62,2.7,3.6,[2,3,4,5],['lug','gaff','square2'],0,'trade'],
  escort:[35,56,3.1,4,[2,3,4],['lug','square2','square3'],1,'trade'],
  frigate:[32,48,4.2,5.2,[2,3],['gaff','square2','square3'],1,'war'],
  battle:[46,66,3.25,4,[3,4],['square3','square4'],2,'war'],
  battery:[34,52,4.2,5.4,[2,3],['lateen','lug','square2'],1,'war'],
  parade:[22,40,4.7,6.3,[0,1,2],['lateen','lug'],0,'none'],
  royal:[43,65,3.5,4.6,[3,4],['square2','square3','lug'],2,'war'],
  courier:[18,31,4.8,6.25,[1,2],['lateen','gaff','square1'],0,'none']
}
function adapt(p,scenario,choose,range){
  const [lo,hi,thin,wide,counts,forms,guns,outfit]=envelopes[scenario]
  const h=p.hull,ratio=range(thin,wide)
  p.length=range(lo,hi)
  p.beam=p.length/ratio
  const n=choose(counts.filter(x=>x<=3||p.length>=x*10))
  const river=['bridge','shoal','windless'].includes(scenario)
  const royal=['parade','royal'].includes(scenario)
  const rowing=river||['parade','battery'].includes(scenario)
  const cargo=outfit==='trade',armed=outfit==='war'
  const oars=rowing?Math.min(guns?27:16,Math.round(p.length/range(1.8,3))):0
  const raised=river?0:royal||guns===2?range(32,43):range(6,23)
  const gallery=raised>=32?2:raised>=17?1:0
  p.deck={aft:range(17,27),fore:range(12,21),raised,forward:river?0:armed?range(6,15):range(0,6),
    guns,ports:Math.round(p.length/(oars?5:4)),oars,shields:0,cargo:cargo?3:outfit==='scout'?1:0,
    decor:royal?2:river?0:choose([0,1]),beak:royal?choose([2,3,4]):river?0:choose([0,1]),
    cabin:royal?choose([1,2]):0,gallery,walk:gallery?range(30,90):0,crest:royal?90:0,wings:royal?85:0,
    outfit,battery:guns?oars?2:4:0,stacks:cargo?3:1,tender:99}
  if(scenario==='bridge')p.deck.thwarts=1
  if(royal)Object.assign(p.deck,{relief:range(76,98),coronet:1})
  if(scenario==='parade')p.deck.ram=range(20,44)
  setRig(p,n,n?choose(forms):null)
  coat(p,choose,royal)
  Object.assign(h,{
    mid:river?range(-85,-53):armed||cargo?range(31,73):range(-47,20),
    round:cargo||river?range(45,87):ratio>4.4?range(-80,-21):range(-12,45),
    entry:ratio>4.4?range(-87,-49):range(-32,29),
    draft:river?range(-93,-62):armed||cargo?range(16,62):range(-34,21),
    rocker:river?range(-96,-65):range(-30,64),tail:river?range(-71,-30):raised*1.7,
    bow:river?range(-66,-27):range(-13,51),peak:range(37,57)
  })
}
function fit(p){
  const d=p.deck,r=p.rig
  if(!r.masts.length){
    assert(d.oars>0)
    r.sprit=r.jib=r.flags=0
  }
  if(d.guns&&d.oars){
    // Covered rowing bank below the gun ports.
    d.bulwark ||= 65
    d.battery=2
    d.sweepSpan ||= 32
    d.ports=Math.min(d.ports,Math.round(p.length/4.6))
  }
  if(d.gallery===2&&d.raised<Math.ceil(5.8*p.length/p.beam))d.gallery=1
  return normalize(p)
}
function shapeMix(p){
  const ratio=p.length/p.beam,f=p.hull.mid/100
  const v=[(ratio-3.85)*.62-f*.48,f*.72+.35,(3.65-ratio)*.93+p.hull.round*.0063].map(Math.exp)
  const total=v.reduce((a,b)=>a+b)
  const [a,b]=v.map(x=>Math.round(1000*x/total))
  p.hullMix=[a,b,1000-a-b]
  p.type=['caravel','galleon','fluyt'][v.indexOf(Math.max(...v))]
  delete p.role
}
function design(card,group,pool){
  const scenario=missions[group],seed=digest('v1:'+card.id+':'+group)
  const rand=random(seed),choose=xs=>xs[Math.floor(rand()*xs.length)],range=(a,b)=>a+(b-a)*rand()
  const p=compileCard(card,group?seed:baselineSeed)
  let donor=null
  if(scenario==='wide'||scenario==='slim'){
    const wide=scenario==='wide'
    p.beam=p.length/(wide?range(2.7,3.5):range(4.9,6.3))
    Object.assign(p.hull,{peak:range(37,56),entry:wide?range(-11,46):range(-94,-56),
      waist:wide?range(45,85):range(-84,-43),round:wide?range(44,92):range(-94,-47)})
    coat(p,choose)
  }else if(scenario==='rig'){
    const n=group===5?1:group===6?2:choose([3,4,5])
    p.length=clip(p.length,n*10,n===1?32:n===2?48:66)
    p.beam=p.length/range(3.4,5.1)
    setRig(p,n,choose(['gaff','lateen','lug','square1','square2','square3']))
    coat(p,choose)
  }else if(scenario==='hybrid'){
    const candidates=pool.filter(c=>c!==card&&profile(roots.get(c.id))&&profile(roots.get(c.id))!==profile(p))
    donor=choose(candidates)
    const source=roots.get(donor.id)
    p.rig=structuredClone(source.rig)
    p.deck.sprit=source.deck.sprit
    delete p.deck.thwarts
    if(p.rig.jib||p.rig.sprit)delete p.deck.ram
    const ratio=p.length/p.beam
    p.length=Math.max(p.length,p.rig.masts.length*9)
    p.beam=p.length/ratio
    p.paint=structuredClone(source.paint)
  }else if(envelopes[scenario])adapt(p,scenario,choose,range)
  if(group>2)shapeMix(p)
  const plan=fit(p)
  const texts=captions({card,donor,plan,scenario,group,choose,blind:held.has(card.id)})
  return {scenario,donor:donor?.id??null,plan,texts}
}
function variant(center,id){
  const p=structuredClone(center)
  p.seed=digest('v1:'+id)
  const rand=random(p.seed),vary=scale=>(2*rand()-1)*scale
  const ratio=p.length/p.beam+vary(.09)
  p.length*=1+vary(.031)
  p.beam=p.length/ratio
  for(const key of Object.keys(p.hull))p.hull[key]+=vary(key==='peak'?2:5)
  for(const m of p.rig.masts){m.x+=vary(1);m.h+=vary(3);m.w+=vary(2)}
  p.rig.puff+=vary(7)
  p.rig.yaw+=vary(3)
  return fit(p)
}
function validate(p,id){
  const m=p.rig.masts,d=p.deck
  assert(m.length||d.oars,id)
  assert(!d.oars||!d.guns||d.bulwark&&d.battery===2,id)
  assert(m.every((v,i)=>(!i||v.x-m[i-1].x>=14)&&(!v.sail.startsWith('square')||v.h>=15*Number(v.sail.at(-1)))),id)
  const sections=reshape(draftSections(p),p)
  assert(sections.length===65&&sections.every(s=>Object.values(s).every(x=>Number.isFinite(x)&&x>0)),id)
}
const rows=[],sets={train:new Set(),test:new Set()}
const forbidden=cards.filter(c=>held.has(c.id)).flatMap(c=>[c.name,...c.aliases])
for(const split of ['train','test']){
  const pool=cards.filter(c=>held.has(c.id)===(split==='test'))
  if(split==='test')assert.equal(pool.length,held.size)
  for(const card of pool){
    const hulls=new Set()
    for(const [group,scenario] of missions.entries()){
      const {donor,plan:center,texts}=design(card,group,pool)
      assert.equal(texts.length,5)
      for(const text of texts){
        assert(text&&text.length<=38&&!text.includes('undefined'),card.id+' '+text)
        if(split==='train')assert(!forbidden.some(alias=>text.includes(alias)),text)
        sets[split].add(text)
      }
      for(let k=0;k<8;k++){
        const id=card.id+':'+String(group*8+k).padStart(3,'0')
        const plan=k?variant(center,id):center
        validate(plan,id)
        hulls.add(JSON.stringify([plan.length,plan.beam,plan.hull,plan.rig.masts]))
        rows.push(JSON.stringify({id,split,base:card.id,donor,scenario,plan,texts}))
      }
    }
    assert.equal(hulls.size,200,card.id)
  }
}
const overlap=[...sets.test].filter(t=>sets.train.has(t))
assert.deepEqual(overlap,[])
mkdirSync('research/mlp',{recursive:true})
writeFileSync('research/mlp/dataset.jsonl',rows.join('\n')+'\n')
console.log({rows:rows.length,trainPrompts:sets.train.size,testPrompts:sets.test.size,shared:overlap.length})
