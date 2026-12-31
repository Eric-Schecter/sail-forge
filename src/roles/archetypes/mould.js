import {random} from '../../mesh.js'
import {digest,clip,round} from '../schema.js'
import {profiles,origins,familyNames,fittings} from './profiles.js'

export const baselineSeed=311

// The historical source supports the type. The dimensions and allowable
// variation describe our own design, within the builder's working envelope.
export function upgrade(entry,edition,fields){
  const [family,context]=origins[entry.id]??[entry.family,entry.context]
  if(!profiles[entry.id]||!familyNames[family]||!context)throw Error('缺少船型资料 '+entry.id)
  const centre={...profiles[entry.id],deck:fittings[entry.id]||{}}
  if(entry.armor)centre.armor=entry.armor
  const {length,beam,hull,stations,oars}=centre
  const aspect=length/beam
  const range=(v,r,a,b)=>[Math.max(a,v-r),Math.min(b,v+r)]
  const ranges={
    length:range(length,round(.06*length),12,68),
    aspect:range(aspect,.16,2.42,6.6),
    hull:{peak:range(hull.peak,3,29,65),waist:range(hull.waist,12,-100,100),
      rocker:range(hull.rocker,9,-100,100)},
    stations:stations.map(m=>({x:range(m.x,1,9,90),h:range(m.h,4,31,121),w:range(m.w,2,12,64)}))
  }
  const constraints={sails:fields.sails,gunDecks:centre.deck.guns??'无单双'.indexOf(fields.guns),oarPairs:oars,
    minMastGap:14}
  if((fields.sails==='无'?0:fields.sails.length)!==stations.length||
    (fields.oars==='无')!==(oars===0)||!Number.isInteger(oars)||oars<0||
    stations.some((m,i)=>i&&ranges.stations[i].x[0]-ranges.stations[i-1].x[1]<constraints.minMastGap))
    throw Error('桅位或桨数与母版不符 '+entry.id)
  return {...entry,schemaVersion:2,edition,family,context,centre,ranges,constraints,
    reference:{source:entry.source,image:'ships/'+entry.id+'.webp',origin:'SailForge',seed:baselineSeed},
    review:{art:'pending'}}
}

// Seed 311 always renders the authored centre. Separate noise streams keep
// the hull independent from changes in the number of spars or oar pairs.
export function sampleMould(card,seed){
  const {centre:c,ranges:r}=card
  if(seed===baselineSeed)return c
  const draw=(name,[min,max])=>min+(max-min)*random((seed^digest(card.id+'/'+name))>>>0)()
  const length=round(draw('length',r.length))
  const minBeam=Math.ceil(length/r.aspect[1]*10)/10
  const maxBeam=Math.floor(length/r.aspect[0]*10)/10
  const beam=clip(round(length/draw('aspect',r.aspect)),minBeam,maxBeam)
  const vector=(name,obj)=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,Math.round(draw(name+'/'+k,v))]))
  return {...c,length,beam,hull:vector('hull',r.hull),
    stations:r.stations.map((m,i)=>vector('mast/'+i,m))}
}
