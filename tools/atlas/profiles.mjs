import assert from 'node:assert/strict'
import {cards,readSlots,cardProgram,cardMould,baselineSeed,compileCard} from '../../src/roles/archetypes/catalog.js'
import {retriever,selection} from '../../src/roles/archetypes/search.js'
import {profiles} from '../../src/roles/archetypes/profiles.js'
import {livePlan} from '../../src/roles/live-plan.js'
import {normalize} from '../../src/roles/schema.js'
import {draftSections} from '../../src/loft/index.js'
import {reshape} from '../../src/design/shape.js'

const finder=retriever(cards)
const seeds=[baselineSeed,0,1,2026,4294967295,...Array.from({length:27},(_,i)=>i*319711+87)]
const range=(tag,x,[low,high])=>assert(Number.isFinite(x)&&x>=low-1e-8&&x<=high+1e-8,tag+' '+x+' outside '+[low,high])
const unique=new Set(),names=new Set(),lofts=new Set(),raw=new Set()
assert.equal(cards.length,64)
assert.equal(cards.filter(c=>c.edition===2).length,30)
assert.equal(Object.keys(profiles).length,cards.length)
let aliases=0
for(const c of cards){
  const {id,ranges:r,centre,baseline,constraints}=c
  assert.equal(c.schemaVersion,2)
  assert(!names.has(c.name)&&!names.has(c.en),id)
  names.add(c.name);names.add(c.en)
  assert(!unique.has(c.slots),id)
  unique.add(c.slots)
  assert.equal(baseline.length,centre.length,id)
  assert.equal(baseline.beam,centre.beam,id)
  assert.deepEqual(baseline.rig.masts.map(({x,h,w})=>({x,h,w})),centre.stations,id)
  for(const k in centre.hull)assert.equal(baseline.hull[k],centre.hull[k],id)
  const program=cardProgram(c)
  const events=Object.entries(program).map(([key,value])=>({key,value}))
  const brief=readSlots(c)
  for(const name of new Set([c.name,c.en,...c.aliases])){
    const match=await finder.search(name)
    assert.equal(selection(match),'single',name)
    assert.equal(match[0].card.id,c.id,name)
    aliases++
  }
  for(const seed of seeds){
    const p=compileCard(c,seed)
    const label=id+' '+seed
    assert.deepEqual(normalize(JSON.parse(JSON.stringify(p))),p,label)
    assert.equal(p.deck.oars,constraints.oarPairs,label)
    assert.equal(p.deck.guns,constraints.gunDecks,label)
    assert.equal(p.rig.masts.length,brief.sails==='无'?0:brief.sails.length,label)
    assert.deepEqual(p.rig.masts.map(m=>m.sail),baseline.rig.masts.map(m=>m.sail),label)
    range(label,p.length,r.length)
    range(label,p.length/p.beam,r.aspect)
    for(const k in r.hull)range(label,p.hull[k],r.hull[k])
    for(const k in centre.deck)assert.equal(p.deck[k],centre.deck[k],label)
    for(const [i,m] of p.rig.masts.entries()){
      for(const k in r.stations[i])range(label,m[k],r.stations[i][k])
      if(i)assert(m.x-p.rig.masts[i-1].x>=constraints.minMastGap,label)
    }
    if(seed===baselineSeed||seed===2026){
      const job={seed,architect:true,structured:true,prompt:'',mould:cardMould(id,seed,0)}
      const result=livePlan(job,events)
      assert(result.done)
      assert.deepEqual(result.plan,p,label)
      const initial=draftSections(p)
      const sections=reshape(initial,p)
      assert.equal(sections.length,65)
      assert(sections.every(s=>Object.values(s).every(v=>Number.isFinite(v)&&v>0)),label)
      if(seed===baselineSeed){
        raw.add(JSON.stringify(initial))
        lofts.add(JSON.stringify(sections))
      }
    }
  }
}
assert.equal(lofts.size,cards.length)
console.log(cards.length,'cards,',aliases,'names and aliases,',seeds.length*cards.length,'recipes,',raw.size,'raw and',lofts.size,'reshaped hulls at seed',baselineSeed)
