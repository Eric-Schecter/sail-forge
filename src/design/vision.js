import {clip,makeMast,digest} from './schema.js'
import {seaProfile} from './marine-profile.js'
import {quarterProfile} from './quarter-profile.js'
const {min,max,abs,round,floor,ceil}=Math
const quant=(a,r=.5)=>{
  const list=Array.from(a).sort((x,y)=>x-y)
  return list[floor((list.length-1)*r)]??0
}
const arr=(n,f)=>Array.from({length:n},(_,i)=>f(i))
const hex=a=>'#'+a.map(x=>clip(round(x),0,255).toString(16).padStart(2,'0')).join('')
const cssColor=(colors,fallback=null)=>colors.length<8?fallback:hex([0,1,2].map(k=>quant(colors.map(c=>c[k]))))
export function pixels(image,flip=false,crop){
  const width=crop?.[1]??image.width
  const scale=min(720/width,680/image.height,2)
  const w=round(width*scale),h=round(image.height*scale)
  if(w<80||h<80)throw Error('图片太小或太窄，请使用清晰的单船侧视图。')
  const cvs=document.createElement('canvas')
  cvs.width=w;cvs.height=h
  const c=cvs.getContext('2d',{willReadFrequently:true})
  c.imageSmoothingQuality='high'
  c.fillStyle='#ffffff';c.fillRect(0,0,w,h)
  if(flip){c.translate(w,0);c.scale(-1,1)}
  if(crop)c.drawImage(image,crop[0],0,width,image.height,0,0,w,h)
  else c.drawImage(image,0,0,w,h)
  return cvs
}
function span(values,cut,start=0,end=values.length-1,gap=0){
  let first=-1,last=-1,best=[0,-1]
  for(let i=start;i<=end;i++){
    if(values[i]<cut)continue
    if(first===-1||i-last>gap+1)first=i
    last=i
    if(last-first>best[1]-best[0])best=[first,last]
  }
  return best
}
function ratio(a){return a.filter(x=>x).length/a.length}
const distance=(a,b)=>max(abs(a[0]-b[0]),abs(a[1]-b[1]),abs(a[2]-b[2]))
// Estimate a horizon row by row from the edges of the photograph. The
// sky and the waves can differ by several stops within one ship portrait.
// Measurements are masks only, never retouching the reference picture.
export function horizon(data,w,h){
  const sky=new Uint8Array(w*h)
  let water=0
  const margin=Math.max(5,Math.round(w*.089))
  for(let y=0;y<h;y++){
    const channels=[[],[],[]]
    for(let j=0;j<margin;j+=2)for(const x of [j,w-1-j]){
      const p=4*(w*y+x)
      for(let c=0;c<3;c++)channels[c].push(data[p+c])
    }
    const [r0,g0,b0]=channels.map(v=>quant(v))
    const spread=channels.map(v=>quant(v,.85)-quant(v,.15))
    if(b0>r0+12&&b0>=g0+1)water++
    for(let i=y*w;i<y*w+w;i++){
      const j=4*i,r=data[j],g=data[j+1],b=data[j+2]
      const near=abs(b0-b)<14+spread[2]&&abs(g0-g)<17+spread[1]&&abs(r0-r)<19+spread[0]
      if(near||(b>r+14&&b>g+4&&g>.55*g0&&(b>.79*b0||r>.72*r0)))sky[i]=1
    }
  }
  return water>.48*h?sky:null
}
export function measure(canvas,options={}){
  const w=canvas.width,h=canvas.height
  const data=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data
  const quarter=quarterProfile(data,w,h,options)
  if(quarter)return quarter
  const marine=seaProfile(data,w,h)
  if(marine)return marine
  const rgb=i=>[data[i*4],data[i*4+1],data[i*4+2]]
  const rim=[]
  for(let x=0;x<w;x+=3)rim.push(rgb(x),rgb((h-1)*w+x))
  for(let y=0;y<h;y+=3)rim.push(rgb(y*w),rgb(y*w+w-1))
  const bg=arr(3,k=>quant(rim.map(c=>c[k])))
  const noise=quant(rim.map(c=>distance(c,bg)),.77)
  const bgLum=bg[0]*.3+bg[1]*.59+bg[2]*.11
  const threshold=clip(noise*1.5+13,16,66)
  const sea=options.adaptive?horizon(data,w,h):null
  const mask=new Uint8Array(w*h),solid=new Uint8Array(w*h)
  const stroke=new Float32Array(w*h),light=new Float32Array(w*h)
  const cols=new Uint16Array(w)
  for(let i=0;i<w*h;i++){
    const c=rgb(i)
    const y=light[i]=c[0]*.3+c[1]*.59+c[2]*.11
    const diff=distance(c,bg)
    if(sea?sea[i]:diff<threshold)continue
    mask[i]=1
    cols[i%w]++
    solid[i]=(sea||diff>threshold*1.35)&&(y<168||y<194&&c[0]-c[2]>45||bgLum<100&&c[0]>c[2]*1.44&&y<204)?1:0
  }
  // Ignore isolated noise. For a sheet with multiple elevations, keep its widest view.
  let [left,right]=span(cols,max(2,h*(sea ? .038:.008)),0,w-1,max(2,w*(sea ? .021:.007)))
  const rows=arr(h,y=>mask.subarray(y*w+left,y*w+right+1).reduce((a,b)=>a+b,0))
  const [top,bottom]=span(rows,max(2,(right-left)*.004),0,h-1,4)
  const height=bottom-top,width=right-left
  const invalid=reason=>({valid:false,w,h,reason})
  if(width<71||height<75||!sea&&noise>56||height>width*2.65||width>height*3.25)
    return invalid('背景或轮廓不够清楚。请用单船、纯色或透明背景的完整侧视图。')
  const row=(y,src)=>src.subarray(y*w,(y+1)*w)
  const edgeWidth=(y,src=solid)=>span(row(y,src),1,left,right,round(width*.015))
  // The broad, continuous timber band below the sails establishes a longitudinal scale.
  let bx0=left,bx1=right,best=0,baseline=bottom
  for(let y=floor(bottom-height*.29);y<=bottom-2;y++){
    const [a,b]=edgeWidth(y)
    const score=(b-a)*(1-.86*(bottom-y)/height)
    if(score>best){best=score;bx0=a;bx1=b;baseline=y}
  }
  if(sea&&bx1-bx0<width*.8){
    for(let y=floor(bottom-height*.31);y<bottom;y++){
      const [a,b]=span(row(y,mask),1,left,right,round(width*.025))
      if(b-a>bx1-bx0&&a<bx1&&b>bx0){bx0=a;bx1=b}
    }
  }
  const L=bx1-bx0
  if(L<width*.43||L<62||(right-left>w*.973&&height>h*.971&&ratio(Array.from(mask))>.65))
    return invalid('未找到连续的木质船体。尽量裁去海面、岸边和多余背景，再放入侧视图。')
  // Robust row transitions, grouped across each section to avoid following a mast.
  const upper=x=>{
    let misses=0
    for(let y=baseline;y>top;y--){
      let timber=0
      for(let dx=-1;dx<=1;dx++)timber+=solid[y*w+x+dx]||0
      if(timber<2)misses++;else misses=0
      if(misses>max(3,L*.012))return y+misses
    }
    return top
  }
  const points=arr(27,i=>{
    const x=round(bx0+(i+.5)*L/27)
    return round(quant(arr(11,k=>upper(clip(round(x+(k-5)*L/225),left,right))),.69))
  })
  const rail=quant(points.slice(7,20),.72)
  if(rail<=top+height*.30||rail>bottom-L*.038)return invalid('画面中船身和帆没有分离。请换一张能看到龙骨和桅顶的侧视图。')
  const aftRail=quant(points.slice(0,5),.64),foreRail=quant(points.slice(22),.64)
  // Trace the continuous edge beneath the hull. A thin water shadow or
  // isolated mark should not turn an otherwise straight keel into a round one.
  const lower=arr(41,i=>{
    const x=round(bx0+L*i/40)
    return quant(arr(5,j=>{
      const column=clip(x+j-2,0,w-1)
      for(let y=bottom;y>baseline+3;y--){
        if(solid[y*w+column]&&solid[(y-1)*w+column]&&solid[(y-2)*w+column])return y
      }
      return baseline
    }))
  })
  const centreBottom=quant(lower.slice(13,28),.84)
  const tolerance=max(2.5,(centreBottom-rail)*.042)
  const [keelA,keelB]=span(lower,centreBottom-tolerance,0,40,1)
  const flatRun=clip((keelB-keelA)/40,0,1)
  const rocker=clip((.37-flatRun)*238,-100,88)
  const rake=clip(((1-keelB/40)*32-3.45)/.023,-85,88)
  const masts=[],found=[]
  const H=rail-top
  if(sea){
    masts.push(...findRidges(data,light,mask,w,left,right,rail,top,bx0,bx1,{...options,points}))
    if(masts.length===1&&H>L*.76){
      // A single line peeking out of a tall sail field could be several
      // overlapping masts. Leave these to the full-frame vision model.
      const p=masts[0]
      if(p.score<.45&&(!p.reading||p.cap<.03||p.reading.strength<.6))return invalid('视角过于倾斜。')
    }
  }else{
    // Compare fine upright strokes against both neighbours. Transparent and dark
    // backgrounds work because a continuous spar has two long contrast edges.
    const off=clip(round(L*.012),3,10)
    for(let y=top;y<rail;y++)for(let x=left+off;x<=right-off;x++){
      const i=y*w+x
      if(!mask[i])continue
      const dark=clip((184-light[i])/97,0,1)
      const edge=clip((light[i-off]+light[i+off]-2*light[i])/99,-.3,1)
      stroke[i]=clip(.08+dark*.47+edge*.71+.11*(2-mask[i-off]-mask[i+off]),0,1.12)
    }
    const poles=[]
    const minX=round(bx0+.075*L),maxX=round(bx1-.077*L)
    for(let x=minX;x<maxX;x++){
      let best={score:0}
      for(let k=-11;k<=8;k++){
        const slope=k/72
        let sum=0,line=0,high=0,earliest=rail
        for(let y=top;y<rail-H*.055;y+=2){
          const x1=round(x+slope*(rail-y))
          if(x1<left+2||x1>right-2)continue
          const i=y*w+x1
          const v=stroke[i]
          const evidence=max(v,stroke[i-1]*.83,stroke[i+1]*.83)
          sum+=evidence
          if(evidence>.46){line++;earliest=min(earliest,y)}
          if(y<top+H*.49)high+=evidence
        }
        const score=(sum+high*.74+line*.16)*2/H*(1-abs(slope)*.97)
        if(score>best.score)best={x,slope,score,earliest,high:2*high/H}
      }
      if(best.score)poles.push(best)
    }
    const ranked=poles.sort((a,b)=>b.score-a.score)
    for(const p of ranked){
      if(found.some(other=>abs(p.x-other.x)<.123*L))continue
      const hill=ranked.filter(a=>abs(a.x-p.x)<.074*L&&abs(a.x-p.x)>.036*L)
      const base=quant(hill.map(a=>a.score))
      found.push({...p,base})
      if(found.length===7)break
    }
    for(const p of found){
      if(p.score<max(.37,found[0].score*.515)||p.high<.069||p.score-p.base<.055)continue
      const tx=p.x+p.slope*(rail-p.earliest)
      const duplicate=masts.some(q=>{
        const y=max(q.earliest,p.earliest)
        return abs(q.x+q.slope*(rail-y)-tx)<L*.096
      })
      if(!duplicate&&masts.length<5)masts.push(p)
    }
  }
  masts.sort((a,b)=>a.x-b.x)
  if(!masts.length)return invalid('没有识别到桅杆。请检查背景，或用一句话描述这艘船。')
  const debug={left,right,top,bottom,bx0,bx1,baseline,rail,points,found,lower,flatRun}
  const sparDetails=masts.map((p,i)=>{
    const mastX=y=>round(p.x+(rail-y)*p.slope)
    const xRel=clip((p.x-bx0)/L,.09,.9)
    const railAt=min(rail,quant(points.slice(max(0,round(xRel*27)-2),round(xRel*27)+2),.72))
    const flags=[]
    for(let y=top;y<railAt;y++){
      let n=0
      for(let dx=-2;dx<=2;dx++)n+=mask[y*w+mastX(y)+dx]||0
      if(n>=2)flags.push(y)
    }
    const tip=p.exposed?p.earliest:flags.find(y=>flags.includes(y+2)&&flags.includes(y+5)&&flags.includes(y+8))??p.earliest
    const drawH=railAt-tip
    const a=i?masts[i-1].x:bx0,b=i+1<masts.length?masts[i+1].x:bx1
    const radius=round(min(.132*L,sea&&!i?Infinity:(p.x-a)*.45,sea&&i+1===masts.length?Infinity:(b-p.x)*.45))
    const yards=[]
    for(let y=round(tip+drawH*(sea ? .045:.13));y<railAt-.11*L;y++){
      let across=0,contrast=0,area=0,both=[0,0]
      for(let x=-radius;x<=radius;x++){
        if(abs(x)<radius*.27)continue
        const index=y*w+mastX(y)+x
        if(index<4*w||index>light.length-4*w)continue
        const val=min(light[index-w],light[index],light[index+w])
        area++
        const delta=(light[index-4*w]+light[index+4*w])/2-val
        if(val<164&&delta>22){
          across++
          contrast+=delta
          both[x>0?1:0]++
        }
      }
      const score=area?(across+min(...both)*2+contrast/140)/area:0
      if(score>.63)yards.push({y,score})
    }
    const bars=[]
    for(const y of yards.sort((a,b)=>b.score-a.score)){
      if(bars.every(t=>abs(t-y.y)>drawH*.143))bars.push(y.y)
    }
    // A lateen yard usually has a strongly sloping upper edge, unlike a course.
    const skirt=round(min(radius*.68,L*.070))
    const first=(sgn)=>{
      const start=ceil(tip+.135*drawH)
      for(let y=start;y<railAt;y++){
        const j=y*w+mastX(y)+sgn*skirt
        if(mask[j]&&mask[j+w*3]&&mask[j+w*7])return y
      }
      return railAt
    }
    const tilt=(first(-1)-first(1))/L
    const courses=bars.filter(y=>y<tip+drawH*.61)
    const count=courses.length
    // Ignore the lower leech where a triangular sail has a horizontal foot.
    let type=count>=1&&abs(tilt)<.077?'square'+clip(count,1,4):'lateen'
    // A wide one-sided sheet without a horizontal yard is a fore-and-aft
    // sail. Several parallel battens distinguish a stiff panel from a gaff.
    if(sea&&abs(tilt)>.32){
      const sign=tilt>0?1:-1,creases=[]
      const step=max(2,round(drawH*.015))
      for(let y=round(tip+drawH*.17);y<railAt-.13*drawH;y+=2){
        let best=0
        for(let m=-10;m<=10;m++){
          let hit=0,area=0
          for(let dx=round(.029*L);dx<.14*L;dx++){
            const x=mastX(y)+sign*dx
            const index=round(y+dx*m*.065)*w+x
            const mid=min(light[index-w],light[index],light[index+w])
            const contrast=min(light[index-step*w],light[index+step*w])-mid
            if(mask[index]&&mid<176&&contrast>29)hit++
            area++
          }
          best=max(best,hit/area)
        }
        if(best>.6&&(!creases.length||y-creases.at(-1)>drawH*.055))creases.push(y)
      }
      type=creases.length>=3?'lug':'gaff'
    }
    if(p.reading){
      const {form,strength}=p.reading
      p.reading.accepted=form!=='other'&&strength>(form==='bare'?.9:.6)
      if(p.reading.accepted)type=form
    }
    const survey=p.exposed
    if(survey)type=survey.form
    const mast=makeMast(round((xRel*.36+(mastX(tip)-bx0)/L*.64)*100),clip(round(drawH/L*100),35,117),type,
      survey?.width??round((type==='lateen'?min(.56,(b-a)*.65/L):.39)*100),clip(round(-p.slope*21),-5,7))
    if(survey?.yard)mast.yard=survey.yard
    if(survey?.hoist)mast.hoist=survey.hoist
    if(survey?.bundle)mast.bundle=survey.bundle.level
    return {x:p.x,x1:mastX(tip),tip,...(sea?{raw:p}:{}),railAt,tilt,bars,type,mast}
  })
  if(sea&&!masts[0]?.reading&&!masts[0]?.exposed){
    // Discard a leech or a shroud starting exactly at a neighbour's yard.
    const spurious=new Set()
    for(const m of sparDetails)for(const main of sparDetails){
      if(!main.type.startsWith('square')||m===main||m.type.startsWith('square'))continue
      const head=min(...main.bars)
      const sharedFoot=m.tip>head&&m.bars.some(b=>main.bars.some(y=>abs(b-y)<H*.046))
      const joined=min(abs(head-m.tip),abs(head-m.raw.earliest))<H*.062||sharedFoot
      if(joined&&abs(m.x-main.x)<L*.245&&m.raw.bottom<.135)spurious.add(m)
    }
    for(const m of spurious)sparDetails.splice(sparDetails.indexOf(m),1)
  }
  const freeboard=(centreBottom-rail)/L
  const aft=max(0,(rail-aftRail)/L),fore=max(0,(rail-foreRail)/L)
  const aspect=clip(.84/max(.14,freeboard),2.78,5.65)
  const rise=clip((freeboard*aspect-.68)*190,-52,55)
  const count=sparDetails.length
  const decks=round(clip((aft-.045)*aspect*91,0,38))
  const form=count<3&&freeboard<.25?'caravel':decks>=25?'galleon':'fluyt'
  const sails=[],trim=[],cool=[],ink=[]
  let red=0
  for(let y=top;y<baseline;y+=2)for(let x=left;x<=right;x+=2){
    const i=y*w+x
    if(!mask[i])continue
    const c=rgb(i)
    const [r,g,b]=c
    if(y<rail-H*.12&&y>top+H*.15&&mask[i+5]&&mask[i-5]&&mask[i+4*w]&&mask[i-4*w]){
      sails.push(c)
      if(r>g*1.74&&r>95)red++
    }
    if(y<top+.2*H&&r>g*1.35&&r>105)ink.push(c)
    if(sea?y>=rail&&y<baseline:y<rail+.06*L&&y>rail-.137*L){
      if((g>r*1.16||b>r*1.28)&&max(g,b)-r>15&&max(...c)<167&&(!sea||g<93))cool.push(c)
      if(r>2.1*g&&r>95)trim.push(c)
    }
  }
  // When the canvas really contains two distinct colour clusters keep
  // their measured tints separate until the image model identifies stripes.
  let tones
  if(sea&&sails.length){
    const light=sails.filter(c=>min(...c)>142&&max(...c)-min(...c)<60)
    const dyed=sails.filter(c=>max(...c)>90&&max(...c)-min(...c)>63)
    if(light.length>sails.length*.11&&dyed.length>sails.length*.18)tones=[cssColor(dyed),cssColor(light)]
  }
  for(const part of sparDetails)if(part.type==='lateen'&&part===sparDetails[0]&&count>=3)part.mast.w=min(29,part.mast.w)
  const cloth=sparDetails.map(p=>p.raw?.exposed?.rgb).filter(Boolean)
  // Paint the weave with the median measured cloth instead of sampling
  // dark wood and rigging between low courses. Lift the baked-in shadows.
  const clothTint=cloth.length?hex([0,1,2].map(k=>quant(cloth.map(c=>c[k]))*.9+40)):null
  let weathered
  if(sparDetails[0]?.raw?.exposed){
    // Isolate warm planking in the middle of the hull from blue water
    // below it. Do not replace a strongly coloured painted broadside.
    const planks=[]
    let n=0
    for(let y=rail+3;y<centreBottom-2;y+=2)for(let x=round(bx0+L*.16);x<bx1-L*.16;x+=2){
      const i=y*w+x
      if(!mask[i]||light[i]<28)continue
      n++
      const [r,g,b]=rgb(i)
      if(r>b+8&&r>=g&&r-b<74&&g>b)planks.push([r,g,b])
    }
    if(planks.length>80&&planks.length>.46*n){
      const base=[0,1,2].map(k=>quant(planks.map(c=>c[k]),.71))
      weathered={wood:hex(base.map(c=>c*1.15+7)),trim:hex(base.map(c=>c*.77)),gilt:hex(base.map((c,i)=>c+[50,42,21][i]))}
    }
  }
  const bay=sparDetails.at(-1)?.raw?.exposed?.bay
  const sig=digest(JSON.stringify([points,sparDetails.map(p=>p.mast),sails.length]))
  return {valid:true,...(sea?{onWater:true,tones}:{}),signature:sig,w,h,form,aspect,length:clip(8+count*7.1+decks*.27,16,54),
    raised:decks,tail:clip((aft-.069)*421,-65,70),forward:clip((fore-.02)*aspect*100,0,18),
    aft:clip(points.findIndex(y=>y>rail-max(5,round(aft*L*.47)))/27*100,12,32),fore:17,
    rocker,rake,
    bow:clip((fore-.024)*805,-65,80),mid:rise,draft:rise*.71,entry:clip((freeboard-.18)*693,-73,72),
    stern:clip((aft-.065)*676,-79,77),guns:decks>28?2:0,ornate:decks>22?2:1,
    ...(bay?{bay}:{}),...(weathered?{weathered}:{}),
    sprit:clip(max((right-bx1)/L*100,bay?.projection??0),4,28),masts:sparDetails.map(p=>p.mast),
    trim:sea?cssColor(trim.length>cool.length?trim:cool):cssColor(cool.length>50?cool:trim),ink:cssColor(ink),sail:clothTint||(sea?cssColor(sails.filter(c=>Math.max(...c)>90)):cssColor(sails)),emblem:red>sails.length*.011&&red<sails.length*.3?1:0,
    debug:{...debug,details:sparDetails}}
}
// Prefer exposed shafts over the contrasting edges of patterned fabric.
// A candidate needs a clear tip and support down at the deck.
export function findRidges(data,light,mask,w,left,right,rail,top,bx0,bx1,{inspectRig,points}={}){
  const H=rail-top,L=bx1-bx0,off=clip(round(L*.014),3,7)
  const candidates=[]
  for(let x=max(left+off,round(bx0-.19*L));x<bx1-.07*L;x++){
    let best
    for(let k=-13;k<=11;k++){
      const slope=k/72
      let sum=0,bottom=0,high=0,cap=0,span=0,lo=0,earliest=rail
      for(let y=top;y<rail-H*.035;y++){
        const xx=round(x+slope*(rail-y))
        if(xx<left+off||xx>right-off)continue
        const i=y*w+xx
        let a=light[i],s=i
        if(light[i+1]<a){s=i+1;a=light[s]}
        if(light[i-1]<a){s=i-1;a=light[s]}
        const edge=min(light[s-off],light[s+off])-a
        const dark=clip((175-a)/105,0,1)
        let wood=0
        for(let j=i-1;j<=i+1;j++){
          const r=data[j*4],g=data[j*4+1],b=data[j*4+2]
          if(r>g+4&&g>b-4&&g<159)wood=max(wood,clip((r-b)/45,0,1))
        }
        const line=mask[s]?clip(edge/80,0,1)*.25+dark*.075+wood:0
        const t=(y-top)/H
        if(line>.43)earliest=min(earliest,y)
        sum+=line
        if(t<.46)high+=line
        if(t>.68)bottom+=line
        if(t>.59)continue
        if(line>.22&&edge>14&&(!mask[s-off]&&!mask[s+off])){
          if(++lo>span)span=lo
          cap+=line
        }else lo=0
      }
      const score=((sum+.4*high+1.7*bottom)*.15+cap*2+1.8*span)/H*(1-abs(slope)*.4)
      if(!best||score>best.score)best={x,slope,score,high:high/H,bottom:bottom/H,cap:cap/H,span,earliest}
    }
    if(best)candidates.push(best)
  }
  const learned=inspectRig?.({data,mask,light,w,h:light.length/w,rail,top,bx0,bx1,points},candidates)
  if(learned?.length)return learned
  const found=[]
  for(const p of candidates.sort((a,b)=>b.score-a.score)){
    if(!p||p.score<.30||p.bottom<.077||p.cap<.043||p.span<H*.021)continue
    if(found.some(q=>{
      const y=max(q.earliest,p.earliest)
      return abs(p.x-q.x)<.132*L||abs(q.x+q.slope*(rail-y)-p.x-p.slope*(rail-y))<L*.084
    }))continue
    if(found.length===5)break
    found.push(p)
  }
  return found
}
