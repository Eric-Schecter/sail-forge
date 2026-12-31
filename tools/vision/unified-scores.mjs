// Keep the projection portable so both Node and Chrome use exactly the same labels.
export const seed=311
export function groupsFor(root,split){
  const rig=['rig',root+'/rig',440,true],original=['original',root,768]
  if(split==='val')return [rig,original]
  if(split!=='test')throw Error('Unknown split: '+split)
  return [rig,['holdout',root+'/fusion/holdout',440,true],['blind',root+'/blind',384],original]
}

const paint={'#a33930':'red','#a82c25':'red','#4c687a':'blue','#245682':'blue',
  '#d9af5e':'gold','#edc25b':'gold','#9d9c95':'grey'}
export const family=s=>s.startsWith('square')?'square':s
export function describe(id,p){
  const rig=p.rig.masts.map(m=>m.sail)
  return {id,rig,prediction:rig.join(',')||'–',rowing:p.deck.oars>0,guns:p.deck.guns,
    color:rig.length?paint[p.paint.sail]??'ivory':null}
}

// All ordered sail scores require the right mast count. The per-mast
// denominator is fixed by the truth, including when a plan misses a mast.
function marks(t,p,focus){
  const count=t.rig.length===p.rig.length
  const exact=t.rig.map((s,i)=>count&&s===p.rig[i])
  const shape=t.rig.map((s,i)=>count&&family(s)===family(p.rig[i]))
  const scores={card:t.id===p.id,count,full:count&&exact.every(Boolean),shapes:count&&shape.every(Boolean),
    rowing:t.rowing===p.rowing,guns:t.guns===p.guns}
  if(t.rig.length)scores.color=t.color===p.color
  if(focus!=null){
    scores.targetShape=shape[focus]
    scores.targetExact=exact[focus]
    scores.otherMasts=count&&exact.every((ok,i)=>i===focus||ok)
  }
  return {scores,exact,shape}
}
function tally(rows,paired){
  const stats={n:rows.length,unchangedCard:rows.filter(r=>r.before.id===r.after.id).length}
  function record(key,a,b){
    const m=stats[key]??={n:0,before:0,after:0,gains:0,losses:0}
    m.n++
    if(a)m.before++
    if(b)m.after++
    if(!a&&b)m.gains++
    if(a&&!b)m.losses++
  }
  const pairs=new Map()
  for(const r of rows){
    const a=marks(r.truth,r.before,r.focus),b=marks(r.truth,r.after,r.focus)
    for(const key in a.scores)record(key,a.scores[key],b.scores[key])
    for(let i=0;i<r.truth.rig.length;i++){
      record('mastExact',a.exact[i],b.exact[i])
      record('mastShape',a.shape[i],b.shape[i])
    }
    if(!paired)continue
    if(!Number.isInteger(r.focus)||r.focus<0||r.focus>=r.truth.rig.length)
      throw Error('Invalid target: '+r.path)
    const key=[r.id,r.seed,r.view].join('/')
    if(!pairs.has(key))pairs.set(key,[])
    pairs.get(key).push({r,a:a.scores,b:b.scores})
  }
  for(const pair of pairs.values()){
    if(pair.length!==2)throw Error('Incomplete or duplicated pair: '+pair[0].r.path)
    const [{r:x},{r:y}]=pair
    const others=r=>r.truth.rig.filter((_,i)=>i!==r.focus).join(',')
    if(x.focus!==y.focus||x.truth.rig[x.focus]===y.truth.rig[y.focus]||others(x)!==others(y))
      throw Error('Expected a change to exactly the target mast: '+x.path)
    record('pairHits',pair.every(p=>p.a.targetShape),pair.every(p=>p.b.targetShape))
    record('pairExact',pair.every(p=>p.a.targetExact),pair.every(p=>p.b.targetExact))
  }
  return stats
}

export function summarize(results,paired){
  const summary=tally(results,paired)
  const multi=paired?tally(results.filter(r=>r.truth.rig.length>1),true):undefined
  return {summary,multi}
}

export function formatScores(summary){
  return Object.entries(summary).filter(([,v])=>v?.n)
    .map(([k,v])=>k+' '+v.before+'→'+v.after+'/'+v.n).join(', ')
}
