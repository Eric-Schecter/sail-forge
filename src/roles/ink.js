// A drawing is useful evidence even when hatching, written captions and
// foam fool the colour and edge heuristics for photographs. No names or
// source identifiers are used. Only blank, nearly achromatic paper enters.
import {panel,forms} from './rig-panel.js'
import {decode,infer} from './rig-dense.js'
import {ink} from './ink-weights.js'
import {clip} from '../design/schema.js'
import {broadside} from './broadside.js'
import {net} from './page-weights.js'
import {detector} from './page-regions.js'
import {pageSurvey,matchPage} from './page-fusion.js'
import {yardStack} from './empty-yards.js'
import {paperHull} from './paper-hull.js'
let readPage
const {abs,round,min,max,floor,ceil,atan,PI}=Math
let network
export function readDrawingPanel(bytes){
  network??=decode(ink)
  return infer(Float32Array.from(bytes,v=>v/255),network,1.65)
}

// Average three contrasts and six crops to reduce sensitivity to where a
// flag ends, an overlapping sail starts or a dark cabin obscures the step.
function vote(frame,p){
  const m=forms.map(()=>0),h=p.railAt-p.tip
  for(const mask of frame.cuts){
    for(const [a,b] of [[0,0],[-.06,.035],[.055,0],[0,-.055],[.028,.05],[.006,-.115]]){
      const bytes=panel({mask,light:frame.gray,w:frame.w},{...p,tip:p.tip+h*a,railAt:p.railAt+h*b})
      const values=readDrawingPanel(bytes)
      for(let j=0;j<m.length;j++)m[j]+=values[j]
    }
  }
  return m.map(z=>round(10000*z/18)/10000)
}

// A diagonal filter retains both lightly engraved shafts on dark water
// and the inverse. The local slope can drift across a fanned bank.
// On a heavily foreshortened bank the visible shaft may be very
// short. Require a second scale with matching pitch and row height.
function oarBank(frame,m){
  const bank=traceBank(frame,m)
  if(bank)return bank
  const a=traceBank(frame,m,.03)
  if(!a)return
  const b=traceBank(frame,m,.04)
  if(!b||abs(a.pitch/b.pitch-1)>.18||abs(a.y-b.y)>.045*(m.bx1-m.bx0))return
  return {...(a.score>b.score?a:b),condensed:true}
}
function traceBank({gray,w,h},{bx0,bx1,rail,bottom},ratio){
  const L=bx1-bx0
  const offset=max(4,round(L/108)),height=ratio?max(10,round(L*ratio)):max(14,min(round(.066*h),round(.088*L)))
  const begin=max(rail-floor(L*.055),floor(h*.48))
  const lines=new Float32Array(w*h)
  for(let y=begin;y<h;y++)for(let x=offset;x<w-offset;x++){
    const j=y*w+x,a=gray[j-offset]-gray[j],b=gray[j+offset]-gray[j]
    if(a*b>0)lines[j]=Math.sign(a)*min(1,min(abs(a),abs(b))/70)
  }
  const sample=new Float32Array(w),strong=new Float32Array(w),slant=new Float32Array(w)
  let best
  const limit=ratio?min(rail+.17*L+height,h):min(bottom+1,h)
  const spanLimit=ratio?24:15
  for(let y=begin;y+height<limit;y+=max(3,round(height/4))){
    strong.fill(0);slant.fill(0)
    const margin=ceil(height*(ratio?2:1.2))+offset
    const left=max(bx0,margin),right=min(bx1,w-margin)
    for(let i=-spanLimit;i<=spanLimit;i++){
      const slope=i/13
      sample.fill(0)
      for(let dy=0;dy<height;dy++){
        const position=(y+dy)*w+round(dy*slope)
        for(let x=left;x<=right;x++)sample[x]+=lines[position+x]
      }
      for(let x=left;x<=right;x++)if(abs(sample[x])>abs(strong[x])){
         strong[x]=sample[x];slant[x]=slope
      }
    }
    for(const polarity of [-1,1]){
      const peaks=[]
      for(let x=left;x<=right;x++){
        const score=strong[x]*polarity/height
        if(score<(ratio?.39:.46)||strong[x-1]*polarity>=strong[x]*polarity||strong[x+1]*polarity>strong[x]*polarity)continue
        const prev=peaks.at(-1)
        if(prev&&x-prev.x<max(5,.014*L)){
          if(score<prev.score)continue
          peaks.pop()
        }
        peaks.push({x,score,slope:slant[x]})
      }
      for(const [j,first]of peaks.entries()){
        if(peaks.length-j<7)break
        let last=first,total=first.score,skips=0,slanted=+(abs(first.slope)>.18)
        const gaps=[]
        for(let k=j+1;k<peaks.length;k++){
          const peak=peaks[k],gap=peak.x-last.x
          if(gap>L*.14)break
          if(abs(peak.slope-last.slope)>.31){if(++skips>2)break;continue}
          gaps.push(gap)
          if(abs(peak.slope)>.18)slanted++
          total+=peak.score;last=peak
          const count=k-j+1-skips,span=peak.x-first.x
          if(count<7||span<L*.24||slanted<count*.5)continue
          const score=round(total*span/L*100)/100
          if(score<3.25||best?.score>=score*10)continue
          const pitch=gaps.slice().sort((a,b)=>a-b)[floor(gaps.length/2)]
          if(pitch<.009*L||pitch>.092*L||gaps.filter(v=>abs(v-pitch)<.31*pitch).length<gaps.length*.6)continue
          if(ratio&&(pitch<.032*L||total/count<.65||y<rail||slanted/count<.65))continue
          best={x:first.x,end:peak.x,y,count,score:round(score*100)/10,pitch}
        }
      }
    }
  }
  return best
}

// Search for a stroke supported on *both* sides of a possible mast.
// This rejects much of the one-sided fan of the stays.
function yards({gray,w},p,{rail,bx0,bx1}){
  const H=rail-p.tip,L=bx1-bx0
  const maxRadius=round(min(.31*L,.77*H))
  const runs=[]
  for(let y=round(p.tip+H*.09);y<rail-H*.13;y++){
    const center=round(p.x+(p.x1-p.x)*(rail-y)/H)
    let top
    for(let k=-22;k<=22;k++){
      const slope=k/32
      let lo=maxRadius,hi=0,avg=0
      for(const sign of [-1,1]){
        let wet=0,gap=0,len=0
        for(let j=2;j<=maxRadius;j++){
          const u=center+j*sign,v=y+round(sign*j*slope)
          if(v<p.tip||v>=rail||u<3||u>=w-3)break
          const i=v*w+u
          const a=min(gray[i],gray[i-w]+20,gray[i+w]+20)
          if(a<173){
            wet+=1-a/255
            len=j;gap=0
          }else if(++gap>max(2,L*.005))break
        }
        if(!len){lo=0;break}
        lo=min(lo,len);hi=max(hi,len)
        avg+=wet
      }
      if(lo<H*.06)continue
      const score=(lo+.25*hi)*avg*(1.0-.14*abs(slope))
      if(!top||top.score<score)top={y,score,slope,lo,hi}
    }
    if(top)runs.push(top)
  }
  runs.sort((a,b)=>b.score-a.score)
  const chosen=[]
  for(const current of runs){
    if(current.score<max(110,runs[0].score*.13))break
    if(chosen.some(q=>abs(q.y-current.y)<H*.14))continue
    chosen.push(current)
  }
  return chosen
}

function support({w,gray},p,{rail,top,bx0,bx1}){
  const H=rail-top,L=bx1-bx0
  const length=p.railAt-p.tip
  // Test the slender upright itself as well as the negative space either
  // side. A tower, flag or carving may share one straight edge with a mast.
  const half=round(min(.087*L,max(.04*L,length*.225)))
  let longest=0,run=0,above=0,area=0
  let thin=0,wide=0,solid=0,total=0
  for(let y=p.tip;y<rail;y++){
    const x0=round(p.x+(p.x1-p.x)*(rail-y)/(rail-p.tip))
    let hit=false,n=0
    for(let dx=-half;dx<=half;dx++){
      if(x0+dx<0||x0+dx>=w)continue
      const v=gray[y*w+x0+dx]
      if(v<160&&abs(dx)<=3)hit=true
      if(v<196&&abs(dx)>.017*L)n++
    }
    if(y>p.tip+1&&y<p.railAt-length*.04){
      total++
      if(n<max(5,.22*half))thin++
      if(n>.65*half)wide++
      if(hit)solid++
    }
    run=hit?run+1:0
    longest=max(longest,run)
  }
  for(let y=max(0,p.tip-floor(.08*H));y<p.tip;y++)
    for(let x=max(0,floor(p.x1-.08*L));x<min(w,p.x1+.08*L);x++){
      area++
      if(gray[y*w+x]<182)above++
    }
  const n=max(1,total)
  const short=length/L<.21&&thin/n>.4&&wide/n<.15&&solid/n>.78
  const endCap=(p.mast.x<16||p.mast.x>84)&&length/L<.4&&abs(p.x-p.x1)<.12*length&&wide/n>.55
  return {p,run:longest/max(1,rail-p.tip),above:above/max(1,area),short,endCap}
}

function interpret(frame,m,p,evidence){
  const scores=vote(frame,p)
  const poles=yards(frame,p,m)
  const span=m.bx1-m.bx0,H=m.rail-p.tip
  const square=scores.slice(4,8).reduce((a,b)=>a+b,0)
  const bars=poles.filter(v=>abs(v.slope)<.145&&v.lo>.12*H&&v.hi<v.lo*2.7&&v.y<p.tip+.8*H)
  const best=poles[0]
  const clear=best&&best.lo>.135*H
  let accepted=false,kind=p.type
  if(scores[8]>.49&&clear&&best.hi<2.6*best.lo){
    accepted=true
    kind='bare'
    p.mast.w=clip(round(100*(best.lo+best.hi)/span),14,64)
    p.mast.yard={
      level:clip(round(100*(m.rail-best.y)/H),36,86), tilt:round(-atan(best.slope)*180/PI)
    }
  }else if(scores[1]>.41&&abs(p.x-p.x1)>.095*H){
    kind='lateen'
    accepted=true
  }else if(square>.58||square>.35&&bars.length){
    // A pair of balanced, level strokes is a better indication of stacked
    // courses than the number of dark rows on a heavily shaded panel.
    let tiers=bars.length
    if(tiers>1&&min(...bars.map(b=>b.y))>p.tip+.24*H&&max(...bars.map(b=>b.y))-min(...bars.map(b=>b.y))<H*.22)tiers=1
    if(!tiers)tiers=clip(p.bars.length-1,1,3)
    if(evidence?.wideCloth&&evidence.page.fabric>.6&&square>.8&&bars.length===1&&scores[4]<.08){
      const mass=scores.slice(5,8).reduce((a,b)=>a+b,0)
      tiers=round((2*scores[5]+3*scores[6]+4*scores[7])/mass)
    }
    kind='square'+min(tiers,4)
    accepted=true
  }else if(!p.type.startsWith('square')&&bars.length&&p.bars.length>=3&&abs(p.x-p.x1)<.09*H){
    kind='square'+min(3,p.bars.length-1)
  }
  if(evidence?.voidCloth){
    accepted=true
    kind='bare'
    const rack=yardStack(frame,p,m)
    if(rack){
      p.mast.yard=rack.yard
      p.mast.w=rack.width
    }else if(!p.mast.yard&&clear&&best.hi<best.lo*3.2&&best.y<p.tip+.68*H){
      p.mast.yard={level:clip(round(100*(m.rail-best.y)/H),36,86),tilt:round(-atan(best.slope)*180/PI)}
      p.mast.w=clip(round(100*(best.lo+best.hi)/span),14,64)
    }
  }
  if(kind!==p.mast.sail&&kind==='lateen')p.mast.w=min(p.mast.w,round(p.mast.h*.85))
  if(kind.startsWith('square')&&bars.length)p.mast.w=clip(round(100*max(...bars.map(v=>v.lo+v.hi))/span),23,55)
  p.mast.sail=p.type=kind
  return {x:p.x,...(evidence?.voidCloth||evidence?.uncovered&&!accepted?{spatial:true}:{}),accepted,scores,kind,bars:bars.length,...(p.mast.yard?{yard:p.mast.yard}:{})}
}

export function inspectDrawing(canvas,profile,predict){
  if(!profile||profile.marine||profile.quarter||profile.onWater)return
  const w=canvas.width,h=canvas.height
  const data=canvas.getContext('2d').getImageData(0,0,w,h).data
  let chroma=0,paper=0
  const gray=new Float32Array(w*h)
  for(let i=0;i<w*h;i++){
    const a=data[i*4],b=data[i*4+1],c=data[i*4+2]
    if(max(a,b,c)-min(a,b,c)>22)chroma++
    if(min(a,b,c)>230)paper++
    gray[i]=(a+2*b+c)/4
  }
  if(chroma>w*h*.026||paper<w*h*.25)return
  profile.paper=true
  delete profile.trim
  delete profile.sail
  delete profile.ink
  const frame={gray,w,h,cuts:[154,194,226].map(t=>Uint8Array.from(gray,x=>+(x<t)))}
  const grid=(predict??(readPage??=detector(net)))(frame)
  const survey=pageSurvey(grid,profile,frame)
  const m=profile.debug
  if(!profile.valid||!m?.details||!survey&&!m.details.length)return
  const {rail,bx0,bx1,top}=m,L=bx1-bx0,H=rail-top
  if(L<128||H<57&&!survey?.decision.stubs)return
  const strokes=oarBank(frame,m)
  const uprights=m.details.map(p=>support(frame,p,m))
  // Several separated short posts, without cloth, are often all that a
  // side elevation shows. A border or a decorative scroll should not
  // acquire full rigging solely because the drawing is cropped that low.
  const low=uprights.filter(v=>v.short)
  const broken=!!strokes&&H<L*.33&&uprights.every(q=>q.run<.47)
  const prior=broken?[]:low.length>=2&&H<L*.34?low:uprights.filter(({p,run,above,endCap})=>{
    if(endCap)return false
    // Peripheral vignettes often stop long before the main deck.
    if((p.mast.x<9||p.mast.x>91)&&run<.55&&uprights.some(q=>q.run>run+.18))return false
    // A vertical fill line starts inside the neighbouring sail.
    return !(above>.12&&uprights.some(q=>abs(q.p.x-p.x)<L*.16&&q.p.tip<p.tip-H*.12))
  })
  const kept=matchPage(frame,m,survey,prior)
  const original=m.details.length
  m.details=kept.map(q=>q.p)
  for(const q of kept)if(q.short)q.p.mast.stump=true
  const old={...m}
  const adjusted=paperHull(frame,profile,strokes,survey?.decision)
  const length=m.bx1-m.bx0
  if((adjusted||kept.length!==original)&&kept.length){
    profile.length=clip(8+7.1*kept.length+profile.raised*.27,16,54)
  }
  const panels=kept.map(q=>{
    const {p,short}=q
    if(!short)return interpret(frame,adjusted&&q.wideCloth?old:m,p,q)
    p.mast.sail=p.type='bare'
    p.mast.h=clip(round((p.railAt-p.tip)/length*100),7,30)
    p.mast.stump=true
    return {x:p.x,kind:'bare',stump:true,accepted:false,...(q.page?{spatial:true}:{})}
  })
  profile.masts=m.details.map(p=>p.mast)
  const cut=kept.length>=2&&kept.every(q=>q.short)
  const regions=[m]
  if(adjusted)regions.push(old)
  if(cut)regions.push({...m,rail:min(m.rail,...m.details.map(p=>p.railAt))})
  const slope=cut?(m.details.at(-1).railAt-m.details[0].railAt)/length:0
  // A short, rising cluster of openings in the transom is on a
  // different plane from a row of ports running down the broadside.
  const aligned=r=>abs(slope)<.15||r.rows.every(q=>q.slope*Math.sign(slope)>=-.05&&q.right-q.left>.43*length)
  const weight=v=>v.rows.reduce((s,r)=>s+r.total,0)
  const battery=regions.map(bounds=>broadside(frame,bounds,strokes))
    .filter(v=>v&&aligned(v)).sort((a,b)=>weight(b)-weight(a))[0]
  profile.sketch={strokes,panels,battery,page:survey?.decision}
  if(battery){
    profile.guns=battery.rows.length
    profile.length=clip(max(profile.length,2.8*length/battery.rows[0].pitch),18,59)
    profile.raised=max(profile.raised,battery.rise)
    if(profile.raised>22)profile.ornate=2
    if(profile.guns>1)profile.mid=max(40,profile.mid)
  }
  // Ink represents line weight, not a pigment sample. A visible oar bank
  // suggests a light, long waterline. Its pitch gives a rough scale only.
  if(strokes){
    profile.aspect=max(profile.aspect,5.42)
    profile.length=clip(max(profile.length,1.15*L/strokes.pitch),18,56)
    profile.mid=min(profile.mid,-32)
    profile.draft=min(profile.draft,-18)
  }
}
