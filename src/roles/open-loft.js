import {random,mix} from '../mesh.js'
import {clip,digest,plain,colors,makeMast,normalize} from './schema.js'
import {planSeed} from './loft-plan.js'
import {orders,countWords,emblemCodes,swatches} from './orders.js'
import {fitQuarter} from './quarter-fit.js'
import {fittedPairs} from '../design/rowing.js'

const sailNames={角:'lateen',斜:'gaff',硬:'lug',裸:'bare',横:'bare',一:'square1',二:'square2',三:'square3',四:'square4'}
const rails={木:'#5b301f',红:'#84231f',蓝:'#1a365b',绿:'#175241',黑:'#252021',紫:'#492443',白:'#dbcca9',金:'#c19039'}

// A construction program contains dimensions, stations and fittings only.
// The first three CVAE inputs can now move continuously over the training
// domain. They are not three destinations from which we select a mesh.
function conditionMix(aspect,free,fullness){
  const scores=[(aspect-3.85)*.62-free*.48,free*.72+.35,(3.65-aspect)*.93+fullness*.63]
  const weights=scores.map(x=>Math.exp(x))
  const total=weights.reduce((a,b)=>a+b,0)
  const a=Math.round(1000*weights[0]/total),b=Math.round(1000*weights[1]/total)
  return [a,b,1000-a-b]
}

export function openLoft(job,program,ratios=job.ratios??{}){
  const {seed=2026,variation=0,locks={},current,reference,wide}=job
  const {s,e,o,fixed}=orders(job.prompt)
  const p=plain(),h=p.hull,d=p.deck,r=p.rig
  const x={size:'中',beam:'中',stem:'直',free:'中',transom:'圆',stern:'平',house:'露',fore:'平',
    balance:'中',bottom:'圆',depth:'中',tumble:'直',spread:'中',tilt:'直',
    guns:'无',oars:'无',count:'零',height:'中',span:'中',jib:'无',beak:'短',detail:'简',
    spur:'无',cloth:'米',paint:'木',symbol:'素',edge:'素',lights:'无',lamps:'无',walk:'无',crest:'低',wings:'平',...program}
  const ref=reference?.valid?reference:null
  const q=ref?.quarter,profile=ref?.marine
  const count=countWords.indexOf(x.count)
  // Only the local catalog supplies authored internal dimensions. Apply them
  // at the corresponding construction stage, before computing dependent parts.
  const mould=job.mould
  p.seed=planSeed(seed,variation)
  const stream=part=>random((p.seed^digest('loft/'+part))>>>0)
  let roll=stream('hull')
  const vary=(v,radius)=>v+radius*(2*roll()-1)*(wide?1.38:1)
  const value=(key,abc,points,spread=0)=>{
    const i=abc.indexOf(x[key])
    const middle=points[i]??points[0]
    // A close neural decision is a softer proportion than a decisive one.
    // Use a bounded interpolation so that the accepted construction is still
    // recognisable. Explicit measurements always have precedence.
    const t=clip((ratios[key]??0)*(points.length-1),0,points.length-1)
    const target=mix(points[Math.floor(t)],points[Math.ceil(t)],t%1)
    return vary(Number.isFinite(ratios[key])?mix(middle,target,.32):middle,spread)
  }
  const fit=(key,base,sample,amount=.87)=>Number.isFinite(sample)&&!fixed[key]?mix(base,sample,amount):base
  const ratio=fit('beam',value('beam','细窄中宽',[6.24,4.88,3.83,2.95],.18),ref?.aspect,.95)
  p.length=e.length??(e.beam&&!fixed.size?e.beam*ratio:fit('size',value('size','小中大巨',[21,33,46,59],3.2),ref?.length))
  p.beam=e.beam??p.length/ratio
  if(mould&&program.size){
    if(mould.armor)p.armor=mould.armor
    p.length=mould.length
    p.beam=program.beam?mould.beam:p.length/ratio
  }
  if(locks.size||locks.hull){p.length=current.length;p.beam=current.beam}
  const breadth=clip((3.92-p.length/p.beam)*.77,-1,1)
  h.peak=value('balance','后中前',[36,46,57],3.6)+4*breadth
  h.entry=fit('stem',value('stem','尖直圆翘',[-79,0,74,-52],9),ref?.entry)
  h.bow=fit('stem',value('stem','尖直圆翘',[25,2,21,94],9),ref?.bow)
  h.rake=fit('stem',value('stem','尖直圆翘',[64,-77,-27,86],12),ref?.rake)
  h.mid=fit('free',value('free','低中高',[-80,-8,62],12),ref?.mid)
  h.stern=fit('transom',value('transom','尖圆方',[-93,-6,80],13),ref?.stern)
  h.tuck=value('tumble','张直收',[-54,0,66],15)+15*breadth
  h.waist=vary(46*breadth+12,22)
  h.round=value('bottom','尖圆平',[-58,4,68],17)+28*breadth
  h.rocker=fit('free',vary(-34*breadth+13,24),ref?.rocker,.63)
  h.draft=fit('depth',value('depth','浅中深',[-65,0,61],13)+h.mid*.32+7*breadth,ref?.draft)
  h.tail=fit('stern',value('stern','平低中高峻',[-37,-9,22,52,82],11),ref?.tail)
  if(x.transom==='尖'&&x.stem==='翘')h.tail=Math.max(56,h.tail)
  if(x.bottom==='平')h.rocker=Math.min(-64,h.rocker)
  if(fixed.bottom==='平'){h.rocker=-90;h.round=82}
  if(fixed.depth)h.draft=fixed.depth==='浅'?-84:81
  if(mould){
    if(program.balance)h.peak=mould.hull.peak
    if(program.beam)h.waist=mould.hull.waist
    if(program.bottom)h.rocker=mould.hull.rocker
  }
  p.hullMix=conditionMix(p.length/p.beam,h.mid/100,h.round/100)
  p.type=['caravel','galleon','fluyt'][p.hullMix.indexOf(Math.max(...p.hullMix))]
  if(locks.hull){
    p.hull=structuredClone(current.hull);p.seed=current.seed;p.type=current.type
    if(current.hullMix)p.hullMix=current.hullMix.slice()
    else delete p.hullMix
  }

  roll=stream('deck')
  const flat=x.stern==='平',rich=x.detail==='繁'
  const armed='无单双'.indexOf(x.guns)
  const row=x.oars!=='无'
  // A painted, stepped gallery observed in a stern view can survive the
  // owner's request to remove the oars or the guns.
  const covered=!!(q?.wall&&x.free!=='低')||row&&(x.oars==='密'&&(armed||x.free==='高')||o.pairs>16)
  d.aft=flat?10:fit('stern',vary(16+Math.max(0,h.tail)*.091,3.6),ref?.aft)
  d.raised=flat?0:fit('stern',value('stern','平低中高峻',[0,10,19,31,41],2.8),ref?.raised)
  d.forward=x.fore==='平'?0:fit('fore',value('fore','平中高',[0,8,18],1.9),ref?.forward)
  d.fore=fit('fore',vary(d.forward?17:11,2.6),ref?.fore)
  d.cabin='露拱塔篷'.indexOf(x.house)
  d.gallery=flat?0:'无单双'.indexOf(x.lights)
  if(d.gallery===2){
    const minRise=Math.ceil(5.8*p.length/p.beam)
    if(d.raised<minRise-6&&!fixed.lights)d.gallery=1
    else d.raised=Math.max(minRise,d.raised)
  }
  d.walk=d.gallery?value('walk','无浅深',[0,35,87]):0
  d.crest=value('crest','低中高',[12,53,90],9)
  d.wings=value('wings','平翘耸',[4,42,89],6)
  d.decor='简雅繁'.indexOf(x.detail)
  d.guns=armed
  d.ports=e.ports??(armed?ref?.sketch?.battery?.rows?.[0]?.count:null)??Math.round(vary(p.length/(covered?5.5:4.15),.86))
  d.battery=d.guns?covered?2:Math.round(vary(3,1)):0
  d.outfit=({战:d.guns?'war':'none',贸:'trade',探:'scout'})[x.use]??(d.guns?'war':'none')
  d.cargo=d.outfit==='trade'?2:d.outfit==='scout'?1:0
  d.stacks=/满载|满舱|重载/.test(s)?3:x.size==='小'?1:2
  d.tender=vary(91,11)
  if(/空载|空甲板|不要货物|不带货|无货/.test(s)){d.cargo=0;if(d.outfit==='trade')d.outfit='none'}
  d.beak='短卷鹰龙神'.indexOf(x.beak)
  d.sprit=fit('jib',vary(({双:27,单:21,方:22,无:row||!count?5:12})[x.jib],2),ref?.sprit)
  if(x.spur!=='无'){
    d.ram=x.spur==='短'?vary(16,3):profile?clip(profile.projection*80,20,57):vary(39,6.5)
    d.sprit=clip(d.ram*.65,4,31)
  }
  if(rich){d.relief=vary(78,15);if(x.symbol==='冠')d.coronet=1}
  if(covered){
    d.bulwark=q?.wall??vary(x.free==='高'?79:55,10)
    d.sweepSpan=/短桨/.test(s)?22:/长桨/.test(s)?36:vary(32+(q?.bankScale??1),2)
    d.lanterns=d.gallery?'无一二三'.indexOf(x.lamps):0
    if(q?.left===false)d.portView=1
  }
  const run=p.length*(.97-(d.aft+d.fore)/100)
  const pairs=covered?run/vary(1.2,.13)*(q?.bankScale||1):fittedPairs(p,vary(x.oars==='密'?1.34:1.7,.16))
  d.oars=row?Math.round(mould?.oars??o.pairs??pairs):0
  if(mould?.deck){
    const fit=mould.deck
    if(fit.twin)d.twin=1
    if(fit.carapace)d.carapace=1
    if(program.guns&&armed){
      if(fit.guns===3&&armed===2)d.guns=3
      if(fit.ports&&!e.ports)d.ports=fit.ports
    }
    if(covered&&fit.bulwark)d.bulwark=fit.bulwark
    if(program.house&&program.lights&&mould.deck.lattice)d.lattice=1
    if(program.beak&&mould.deck.neck)d.neck=mould.deck.neck
    if(program.oars&&mould.deck.thwarts)d.thwarts=1
  }
  d.shields=+(x.shields==='有')
  if(locks.deck)p.deck=structuredClone(current.deck)

  const measured=ref?.masts?.length===count?ref.masts:null
  const forms=Array.from({length:count},(_,i)=>sailNames[x['s'+i]]||'bare')
  const swept=forms.some(f=>f==='lateen')&&forms.every(f=>f==='lateen'||f==='bare')&&(d.ram||row||profile||count===1||d.twin)
  roll=stream('station')
  const peak=value('height','矮中高',[56,82,105],4.8)
  const scale=value('span','窄中阔',[.79,1,1.19],.046)
  const spacing=value('spread','挤中开',[-6,0,6])*(count>=4?.44:1)
  const left=vary(count>=4?12:count===3?16:swept?23:29,2.6)-spacing
  const right=vary(count>=4?82:count===3?78:swept?60:69,2.5)+spacing
  const nose=roll()*.1-.05
  const positions=Array.from({length:count},(_,i)=>{
    const t=i/Math.max(count-1,1)
    return mould?.stations[i]?.x??measured?.[i].x??(count===1?vary(51,5):mix(left,right,t)+Math.sin(t*Math.PI)*nose*100)
  })
  const main=count===2&&swept?1:Math.max(0,Math.floor((count-1)*.5))
  r.masts=positions.map((pos,i)=>{
    roll=stream('rig/'+i)
    const kind=forms[i],sample=measured?.[i]
    const distance=Math.abs(pos-positions[main])
    const stature=i===main?1:clip(vary(1-distance*(i<main?.009:.0053),.045),.53,.94)
    const gap=i?pos-positions[i-1]:Infinity
    const next=i+1<count?positions[i+1]-pos:Infinity
    let height=peak*stature
    let width=scale*(count===1?55:count<4?40:33)*(.5+.5*stature)
    if(swept){
      // Keep the diagonal span proportionate to the hoist on an unmeasured
      // lateen rig. Preserve measured outlines and the owner's tall/narrow rig.
      const typical=count===1?65:count===2?i===main?62:42:115/count
      const prior=count===1?60:count===2?i===main?58:38:85/count
      const fullness=sample||fixed.span?scale:1+(scale-1)*.45
      width=fullness*(sample?prior:typical)
      height*=.89
      if(!sample&&!fixed.height&&!fixed.span)height=Math.min(height,width*(count>=3?1.44:1.18)+3)
    }else if(kind==='gaff'||kind==='lug'||kind==='lateen'){
      const space=kind==='lateen'?Math.min(next,gap):gap
      width=scale*Math.min(space*.98,i||count===1?53:count===2?38:30)
      height=Math.min(height,Math.max(39,Math.min(width,space*.81)*3.26))
    }
    const station=mould?.stations[i]
    if(station&&program.height)height=station.h
    if(station&&program.span)width=station.w
    if(kind.startsWith('square'))height=Math.max(height,15*Number(kind.at(-1)))
    const proposed=value('tilt','前直后',[-5,0,8],1.8)
    const rake=fixed.tilt?proposed:sample?.rake??proposed
    const mast=makeMast(pos,fit('height',height,sample?.h,.97),kind,fit('span',width,sample?.w,.96),rake)
    if(kind==='bare'&&sample?.yard)mast.yard=sample.yard
    if(kind===sample?.sail&&sample?.hoist)mast.hoist=sample.hoist
    if(mast.hoist&&sample.bundle)mast.bundle=sample.bundle
    if(kind==='bare'&&sample?.stump&&!fixed.height)mast.stump=true
    return mast
  })
  roll=stream('wind')
  if(swept){r.sweep=d.twin?vary(65,9):vary(82,13);r.tack=profile&&!profile.left?1:-1}
  r.flags=e.flags??(rich?2:x.detail==='简'?0:1)
  r.yaw=q?.yaw??vary(covered?12:22,7)
  r.puff=vary(91,18)
  r.jib=count&&e.sail!=='bare'?Math.max(0,'无单双'.indexOf(x.jib)):0
  r.sprit=+(count&&x.jib==='方')
  if(locks.rig)p.rig=structuredClone(current.rig)

  const a=colors(0)
  roll=stream('paint')
  const base=rails[x.paint]??rails.木
  const natural=x.paint==='木'||x.paint==='金'
  a.wood=e.wood??q?.wood??ref?.weathered?.wood??(natural?['#7a4021','#904924','#713921','#854927'][Math.floor(roll()*4)]:base)
  a.trim=e.trim??ref?.weathered?.trim??ref?.trim??base
  a.sail=e.cloth??ref?.sail??swatches[x.cloth]??swatches.米
  a.ink=e.ink??ref?.ink??(x.symbol==='弦'?'#19603a':x.symbol==='冠'?'#89232b':natural?'#962c28':base)
  a.gilt=e.gilt??(fixed.detail?null:ref?.weathered?.gilt)??(rich?'#ffd474':'#e6bd73')
  a.emblem=emblemCodes.indexOf(x.symbol)
  a.border='素线菱条'.indexOf(x.edge)
  if(e.stripe)a.stripe=e.stripe
  else if(ref?.tones&&a.border===3&&!e.cloth)[a.sail,a.stripe]=ref.tones
  p.paint=locks.paint?structuredClone(current.paint):a
  if(q&&!locks.hull&&!locks.deck&&!locks.rig&&!fixed.stern&&!fixed.height)fitQuarter(p,q)
  return normalize(p)
}
