// Cross-check a whole-drawing prediction against high resolution ink. The
// model has no access to filenames, prompts, figure numbers or saved boats.
import {makeMast,clip,digest} from '../design/schema.js'
import {lines,outline,selectPoles} from './page-regions.js'
const {max,min,round,floor,abs}=Math
const nearest=(list,metric)=>list.reduce((b,q)=>!b||metric(q)<metric(b)?q:b,null)
const signed=v=>clip(round(v),-78,78)
const int=(v,n)=>clip(round(v),0,n-1)

function boundary(grid,region,at,lower){
  const {w,h,d,data}=grid
  const column=round(region.left+at*(region.right-region.left)),samples=[]
  for(let x=max(0,column-2);x<=min(w-1,column+2);x++){
    for(let n=0;n<h;n++){
      const y=lower?h-1-n:n
      if(data[d*(y*w+x)]>.50){samples.push(y);break}
    }
  }
  return samples.sort((a,b)=>a-b)[floor(samples.length/2)]??(lower?region.base:region.rail)
}

function recover(grid,region,profile,shafts){
  const {width:w,height:h}=grid
  const px=x=>int((x+.5)*w/grid.w,w),py=y=>int((y+.5)*h/grid.h,h)
  const bx0=px(region.left),bx1=px(region.right),rail=py(region.rail)
  const bottom=py(region.base),L=bx1-bx0
  if(bottom<=rail+4||rail<15||L<128)return
  const sample=lower=>Array.from({length:27},(_,i)=>py(boundary(grid,region,lower?i/26:(i+.5)/27,lower)))
  const points=sample(false),lower=sample(true)
  const aft=max(0,(rail-py(region.aft))/L),fore=max(0,(rail-py(region.fore))/L)
  const free=(bottom-rail)/L,aspect=clip(.84/max(.14,free),2.78,5.65)
  const raised=round(clip((aft-.045)*aspect*91,0,38)),mid=clip((free*aspect-.68)*190,-52,55)
  const top=py(min(...shafts.map(p=>p.ty),region.rail*.33))
  delete profile.reason
  Object.assign(profile,{valid:true,paper:true,w,h,aspect,raised,mid,
    signature:digest(JSON.stringify([points,lower,shafts.map(s=>s.x)])),masts:[],
    forward:clip((fore-.02)*aspect*100,0,18),aft:22,fore:17,draft:mid*.71,entry:signed((free-.18)*693),
    bow:signed((fore-.024)*805),stern:signed((aft-.065)*676),tail:signed((aft-.069)*421),
    guns:0,ornate:raised>22?2:1,sprit:4,length:clip(8+raised*.27,16,54),
    debug:{bx0,bx1,top,bottom,rail,left:bx0,right:bx1,baseline:bottom,details:[],points,lower}})
}

// Most ink photographs are read by the original continuous edge detector.
// If the edge stops at a plan view underneath, do not stretch tiny stubs
// down to the keel. Follow the upper boundary of the detected hull.
export function pageSurvey(grid,profile,frame){
  const summary=outline(grid),area=grid.w*grid.h
  const {hard,region}=summary
  if(!region||region.right-region.left<grid.w*.36||hard[0]<area*.044)return
  const poles=selectPoles(lines(grid),grid.w,.19)
  const short=poles.filter(q=>q.stump>.5&&q.strength>=.31)
  const posts=alignedPosts(frame,grid,poles)
  const stubs=short.length>=2||posts.length>=2
  const old=profile.debug,L=old?.bx1-old?.bx0
  const width=(region.right-region.left)*grid.width/grid.w
  const oldRail=old?.rail*grid.h/grid.height
  const off=!profile.valid||L<width*.66||L<width*.78&&abs(oldRail-region.rail)>.1*grid.h||stubs&&oldRail-region.rail>.16*grid.h
  const support=poles.some(p=>p.strength>.38&&abs(p.y-region.rail)<grid.h*.19&&p.y-p.ty>grid.h*.22)
  if(off&&(support||stubs))recover(grid,region,profile,poles)
  if(!profile.valid||!profile.debug)return
  const decision={grid:[grid.w,grid.h],area:hard,confidence:summary.peak,bounds:region,
    recovered:off&&profile.debug!==old,stubs}
  return {grid,summary,poles,decision,posts}
}

// Measure whether the upright is a solid shaft in the full-resolution
// source or merely one of many fine stays. Estimate its centre at each
// end by jointly scoring nearby parallel segments.
export function tracePost({gray,w,h},x0,x1,y0,y1,L){
  const r=max(2,round(L*.005)),drift=max(4,round(L*.017))
  const height=y1-y0
  let best={value:0,x:x1,x1:x0}
  if(height<4)return best
  for(let a=-drift;a<=drift;a+=2)for(let b=-drift;b<=drift;b+=2){
    let area=0,black=0,thin=0,total=0
    for(let t=.08;t<.96;t+=.027){
      const i=int(y0+t*height,h)*w+clip(round((x0+a)*(1-t)+(x1+b)*t),r*3,w-1-r*3)
      let mass=0
      for(let j=-r;j<=r;j++)mass+=max(0,1-gray[i+j]/203)
      mass/=2*r+1
      black+=+(mass>.11)
      area+=mass
      thin+=max(0,mass-(1-(gray[i-3*r]+gray[i+3*r])/510)*.65)
      total++
    }
    const value=(.42*area+.27*black+.31*thin)/total-.003*(abs(a)+abs(b))
    if(value>best.value)best={value,x:x1+b,x1:x0+a}
  }
  return best
}
function upright(frame,m,grid,s){
  const {w,h}=frame
  const tip=int((s.ty+.5)*h/grid.h,h),railAt=int((s.y+.5)*h/grid.h,h)
  const L=m.bx1-m.bx0,H=railAt-tip
  const px=u=>int((u+.5)*w/grid.w,w)
  const hit=tracePost(frame,px(s.tx),px(s.x),tip,railAt,L)
  const x=int(hit.x,w),x1=int(hit.x1,w)
  const station=clip(round(((.62*x+.38*x1)-m.bx0)*100/L),5,94)
  const type=s.fabric>=.21?'square1':'bare'
  const rake=clip(round(21*(x-x1)/max(1,H)),-5,7)
  return {s,quality:round(hit.value*100)/100,
    p:{x,x1,tip,railAt,tilt:(x-x1)/max(H,1),bars:[],type,
      mast:makeMast(station,clip(round(100*H/L),31,117),type,39,rake)}}
}

// Short posts often have two dark edges and a white centre. Verify a
// continuous shaft with clear sky on both sides, then measure where it
// enters the upper works. A row must agree with the spatial detector.
function skyPosts({gray,w,h}){
  const top=new Int32Array(w).fill(h)
  const radius=max(4,round(w*.014))
  const minHeight=max(11,round(w*.038))
  const candidates=[]
  for(let i=0;i<w;i++){
    for(let y=1;y<.57*h;y++){
      if(gray[y*w+i]<146&&gray[(y+1)*w+i]<185){top[i]=y;break}
    }
  }
  for(let col=radius*3;col<w-radius*3;col++){
    const tip=top[col]
    if(tip>=h*.55||top[col-1]<tip||top[col+1]<tip)continue
    if(top[col-2*radius]<tip+minHeight*.7||top[col+2*radius]<tip+minHeight*.7)continue
    let x=col,last=col,missing=0,gap=0,thick=0,solid=0
    let railAt=tip,head=col
    for(let y=tip;y<h;y++){
      const u=round(x)
      if(u<2*radius||u>=w-2*radius)break
      let left=w,right=0,adj=0,n=0
      for(let dx=-2*radius;dx<=2*radius;dx++){
        if(gray[w*y+u+dx]>177)continue
        if(abs(dx)>radius+1){adj++;continue}
        n++;left=min(left,u+dx);right=max(right,u+dx)
      }
      if(adj>radius*.32){if(++gap>=2)break}else gap=0
      if(!n){if(++missing>2)break;continue}
      missing=0
      solid+=right-left+1
      thick+=+(right-left+1>.009*w)
      x=.3*x+.7*(left+right)/2
      if(y-tip<minHeight*.3)head=x
      railAt=y
      last=x
    }
    const height=railAt-tip
    if(height<minHeight||height>.255*w||thick<.57*height||abs(last-head)>.24*height)continue
    const width=solid/(height+1)
    candidates.push({x:round(last),x1:round(head),tip,railAt,width:round(width*10)/10})
  }
  const chosen=[]
  for(const q of candidates.sort((a,b)=>b.railAt-b.tip-a.railAt+a.tip)){
    if(chosen.some(p=>abs(q.x1-p.x1)<w*.065))continue
    chosen.push(q)
  }
  return chosen.sort((a,b)=>a.x-b.x)
}

function alignedPosts(frame,grid,poles){
  const anchors=poles.filter(q=>q.stump>.38&&q.strength>.31)
  const posts=skyPosts(frame),width=frame.w
  if(posts.length<2)return []
  const backed=p=>anchors.some(q=>abs(p.x/width-(q.x+.5)/grid.w)<.055)
  const confirmed=posts.filter(backed)
  if(!confirmed.length){
    // A very high stern can occlude all but the upper ends of the spars.
    // Three narrow, isolated posts of similar gauge on a sloping deck
    // are stronger evidence than any one apparent shaft.
    if(posts.length<3)return []
    const widths=posts.map(p=>p.width).sort((a,b)=>a-b)
    const typical=widths[floor(widths.length/2)]
    const row=posts.filter(p=>p.width/typical>.72&&p.width/typical<1.36)
    if(row.length<3||row.at(-1).x-row[0].x<.24*width||
      !row.every((p,i)=>!i||abs(p.tip-row[i-1].tip)<.74*(p.x-row[i-1].x)))return []
    if(!row.some(p=>poles.some(q=>abs((q.x+.5)/grid.w-p.x/width)<.045&&q.strength>=.33)))return []
    return row
  }
  const aligned=posts.filter(p=>{
    if(backed(p))return true
    const centre=nearest(posts.filter(q=>q!==p),q=>abs(q.x-p.x))
    if(!centre)return false
    const spacing=abs(p.x-centre.x)
    return abs(centre.tip-p.tip)<spacing*.62&&abs(centre.railAt-p.railAt)<spacing*.85&&
      abs(p.width/centre.width-1)<.42
  })
  return aligned.length>=2?aligned:[]
}

function makePost(p,m){
  const {x,x1,tip,railAt}=p
  const L=m.bx1-m.bx0,H=railAt-tip
  const mast=makeMast(clip(round(100*(x-m.bx0)/L),5,94),clip(round(100*H/L),7,30),'bare',22,clip(round(21*(x-x1)/H),-5,7))
  return {short:true,page:true,p:{x,x1,tip,railAt,type:'bare',bars:[],mast}}
}

// Match a measured mast at most once. Retain the exact tips, width and
// yard count when the old reader and the spatial model agree.
export function matchPage(frame,m,survey,prior){
  if(!survey)return prior
  const {grid,poles,summary,decision}=survey
  const L=m.bx1-m.bx0,W=grid.w,H=grid.h
  const vote=poles.map(s=>upright(frame,m,grid,s))
  const inside=q=>(q.p.x-m.bx0)/L
  const covered=q=>q.s.y-q.s.ty
  const local=q=>q.s.x>W*.15&&q.s.x<W*.85
  const same=(a,b)=>abs(a.p.x-b.p.x)<.097*L
  const empty=summary.hard[4]<W*H*.029
  const large=summary.hard[4]>W*H*.071
  const blocks=vote.filter(q=>q.s.stump>.42&&q.s.strength>.31)
  const stubs=decision.stubs||prior.filter(q=>q.short).length>=2
  const retained=[]
  const evidence=q=>({x:q.s.x,top:q.s.ty,bottom:q.s.y,shaft:q.s.strength,
    short:q.s.stump,fabric:q.s.fabric,ink:q.quality})
  decision.candidates=vote.map(evidence)
  decision.cloth=empty?'sparse':large?'broad':'uncertain'
  const posts=survey.posts.filter(p=>p.x>m.bx0&&p.x<m.bx1)
  if(posts.length>=2&&posts.length<=5){
    decision.count=true
    decision.sky=posts.map(p=>[p.x,p.tip,p.railAt])
    const found=posts.map(p=>prior.find(q=>q.short&&abs(q.p.x-p.x)<.055*L)??makePost(p,m))
    for(const q of prior)if(q.short&&!found.some(o=>same(o,q)))found.push(q)
    return found.slice(0,5).sort((a,b)=>a.p.x-b.p.x)
  }
  const pick=vote.filter(q=>{
    const {p,s}=q,t=inside(q),height=covered(q)
    if(t<.035||t>.965||height<2.9)return false
    if(stubs)return s.strength>.3&&(s.stump>.43||s.stump>.12&&height<H*.33&&s.fabric<.31)
    if(p.railAt<m.rail-frame.h*.26||p.railAt>m.rail+frame.h*.17)return false
    if(s.strength<.27||s.spine<.54)return false
    const measured=prior.find(r=>same(q,r))
    if(height<H*.205&&!measured&&s.stump<.48)return false
    if(!measured&&s.strength<.4&&q.quality<.56&&!empty)return false
    if(!measured&&(!local(q)||t<.115||t>.885)&&s.strength<.64)return false
    if(!measured&&min(t,1-t)<.2&&height<.54*max(...vote.map(covered)))return false
    if(!measured&&s.strength<.45&&(!empty||s.strength<.3)&&q.quality<.55)return false
    return true
  })
  const used=new Set()
  for(const q of pick.slice().sort((a,b)=>b.s.strength-a.s.strength)){
    const match=nearest(prior.filter(v=>!used.has(v)&&same(v,q)),v=>abs(v.p.x-q.p.x))
    if(match)used.add(match)
    const stump=stubs||q.s.stump>.65&&q.s.fabric<.13
    const old=match&&(!stump||match.short)
    const rank=q.s.strength+.44*q.quality+(match?.run||0)*.08
    retained.push({...(old?match:q),short:stump,score:rank,page:evidence(q),
      uncovered:!match||!old,voidCloth:empty&&q.s.fabric<.17,
      wideCloth:large&&q.s.fabric>.37})
  }
  // Weak isolated peaks can be the edge of a single curved sail. A
  // strong mast, including one confirmed by ink, must not be removed.
  const top=max(0,...retained.map(q=>q.score))
  const kept=retained.filter(q=>q.short||q.score>=top*.69||q.page.shaft>=.51||
    large&&prior.length>=3&&q.page.bottom-q.page.top>H*.38&&q.page.fabric>.50&&q.page.ink>.55&&q.page.shaft>.32||
    empty&&q.page.shaft>=.33||!q.uncovered&&q.page.fabric>.45&&q.page.shaft>.36&&q.page.top<H*.13)
  const fuse=stubs&&blocks.length>=2||kept.length&&(
    !prior.length||empty||prior.length>=4||kept.some(q=>q.page.shaft>=.35))
  if(!fuse)return prior
  const joined=kept.slice()
  for(const q of prior){
    if(used.has(q)||joined.some(o=>same(o,q)))continue
    if(stubs){
      if(q.short)joined.push(q)
      continue
    }
    // Rescue long raked spars on the edges of a crowded sail plan.
    // The vertical filters lose most of the shaft on a very steep rake.
    const {p,run}=q
    const rake=abs(p.x1-p.x)/max(1,p.railAt-p.tip)
    const overlap=vote.find(v=>abs(v.p.x-p.x)<L*.145&&v.s.strength>=.27)
    const spaced=prior.length>=3&&prior.length<=4&&prior.every((v,i)=>!i||v.p.x-prior[i-1].p.x>.158*L)
    if(large&&spaced&&(overlap||run>.76)){joined.push(q);continue}
    if(large&&rake>.16&&run>.63&&p.type==='lateen'&&prior.length<4)joined.push(q)
  }
  if(!joined.length)return prior
  decision.count=true
  return joined.sort((a,b)=>(b.score??.45)-(a.score??.45)).slice(0,5).sort((a,b)=>a.p.x-b.p.x)
}
