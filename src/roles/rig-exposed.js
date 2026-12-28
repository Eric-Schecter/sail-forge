// Supplement the mast crop networks when the spars are clearly outlined
// against open sky. Thin desaturated topmasts can be well outside the
// learned wood colour distribution. All measurements are in image pixels.
const {min,max,abs,round,floor,ceil}=Math
const clamp=(v,l=0,r=1)=>min(r,max(l,v))
const short=x=>round(x*1000)/1000
const median=a=>a.slice().sort((a,b)=>a-b)[floor(a.length/2)]

// Accumulate straight, double-edged lines, allowing a small amount of rake.
// Score coverage on both halves so loose pennants and short ends lose to
// long spars. The top can be above the first broad row of the silhouette.
function uprights({w,bx0,bx1,rail,top,light,mask}){
  const H=rail-top,L=bx1-bx0,start=max(1,top-round(H*.48)),stop=rail-round(H*.065)
  if(L<128||H<95)return []
  const off=max(4,round(.014*L)),a=max(off+4,bx0),b=min(w-off-4,bx1)
  const response=new Float32Array(rail*w)
  let ink=0
  for(let y=start;y<stop;y++){
    for(let k=y*w+a;k<y*w+b;k++){
      if(mask[k])ink++
      if(light[k]>202)continue
      const l=(light[k-off]+light[k-off-1])*.5,r=(light[k+off]+light[k+off+1])*.5
      const contrast=min(l,r)-light[k]
      if(contrast<=11)continue
      const power=clamp((contrast-11)/78)*clamp((208-light[k])/90)
      response[k]=max(response[k],power)
      response[k-1]=max(response[k-1],power*.86)
      response[k+1]=max(response[k+1],power*.86)
    }
  }
  if(ink>.35*L*H)return []
  const candidates=[],steps=round(H*.13),split=rail-H*.47
  for(let x=a+round(L*.05);x<b-round(L*.06);x++){
    let best=.30,slope=0
    for(let v=-steps;v<=steps;v++){
      const k=v/H
      let high=0,low=0
      for(let y=start;y<stop;y+=2){
        const strength=response[y*w+x+round(k*(rail-y))]
        if(y<split)high+=strength
        else low+=strength
      }
      const score=(high+low+.55*min(low,high))*(1-abs(k))*2/H
      if(score>best){best=score;slope=k}
    }
    if(best>.30)candidates.push({x,slope,score:best})
  }
  const seen=[]
  for(const p of candidates.sort((u,v)=>v.score-u.score)){
    if(seen.some(q=>abs(q.x-p.x)<L*.075||abs(q.x+q.slope*H-p.x-p.slope*H)<L*.068))continue
    const {x,slope}=p
    let first=rail,last=0,streak=0,run=0,n=0,clear=0
    for(let y=start;y<stop;y++){
      const k=y*w+x+round(slope*(rail-y))
      if(response[k]>.16){
        if(n&&last===y-1)first=min(first,y-1)
        n++;run++;streak=max(streak,run)
        if(!mask[k+off]&&!mask[k-off])clear++
        last=y
      }else run=max(0,run-3)
    }
    if(n<=.31*H||clear<=.12*H||streak<=.115*H||first===rail||last<rail-.44*H)continue
    seen.push({...p,earliest:first,exposed:{clear:short(clear/H),run:short(streak/H),support:short(n/H)}})
  }
  const sky=seen.map(p=>p.exposed.clear)
  if(seen.length<2||seen.length>5||max(...sky)<.5||median(sky)<.4)return []
  return seen.sort((a,b)=>a.x-b.x)
}

// Remove fine lines and separate the remaining surfaces by connectivity.
// Measure area, aspect, covariance and colour. A rolled diagonal strip can
// be very tall but occupies little of the rectangle spanning its ends.
function patches({w,bx0,bx1,light,mask,data},p,x0,x1,deck){
  const H=deck-p.earliest,L=bx1-bx0
  const y0=round(p.earliest+H*.046),y1=round(deck-H*.03)
  const s=max(2,round(.009*L))
  const a=max(1+s,floor(max(p.x-.185*L,(p.x+x0)*.5)))
  const b=min(w-1-s,ceil(min(p.x+.185*L,(p.x+x1)*.5)))
  const solid=new Uint8Array(w*y1)
  for(let y=y0;y<y1;y++)for(let x=a;x<=b;x++){
    const k=y*w+x
    if(!mask[k]||light[k]>141)continue
    let n=0
    for(let i=-s;i<=s;i+=s)for(let j=-s;j<=s;j+=s){
      const t=k+i*w+j
      if(mask[t]&&light[t]<=154)n++
    }
    if(n>=8)solid[k]=1
  }
  const out=[],offsets=[-1,1,-w,w,-w-1,w+1,w-1,1-w]
  for(let y=y0;y<y1;y++)for(let x=a;x<=b;x++){
    if(!solid[y*w+x])continue
    const queue=[y*w+x]
    solid[y*w+x]=0
    let left=x,right=x,last=y,r=0,g=0,blue=0
    let xx=0,yy=0,xy=0,cx=0,cy=0
    for(let z=0;z<queue.length;z++){
      const u=queue[z],j=floor(u/w),i=u-j*w
      for(const offset of offsets){
        const t=u+offset
        if(solid[t]){solid[t]=0;queue.push(t)}
      }
      left=min(left,i);right=max(right,i);last=max(last,j)
      r+=data[4*u];g+=data[4*u+1];blue+=data[4*u+2]
      xx+=i*i;yy+=j*j;xy+=i*j;cx+=i;cy+=j
    }
    const n=queue.length
    if(n<L*H*.0008)continue
    const width=right-left+1,height=last-y+1,dx=xx-cx*cx/n,dy=yy-cy*cy/n
    const fit=(xy-cx*cy/n)/Math.sqrt(max(1,dx*dy))
    out.push({left,right,y,last,width,height,fit,area:n,full:n/(width*height),
      rgb:[round(r/n),round(g/n),round(blue/n)]})
  }
  return out
}

// Follow the last projecting timber even when it is too thin to count
// toward the hull's bounding box. Require repeated dark marks just above
// the prow. A thin stay alone cannot fill the triangular headsail bay.
function foretriangle({w,bx1,bx0,rail,mask,light},p){
  const L=bx1-bx0
  let tip=bx1,hit=0
  for(let x=bx1;x<min(w,bx1+.32*L);x++){
    let thick=0
    for(let y=max(1,round(rail-.245*L));y<rail;y++){
      const k=y*w+x
      if(mask[k]&&light[k]<150)thick++
    }
    if(thick>=2){tip=x;hit++}
    if(x-tip>max(5,L*.031))break
  }
  if(hit<.42*(tip-bx1))tip=bx1
  let area=0,cloth=0
  const H=rail-p.earliest
  for(let x=round(p.x+.10*L);x<tip;x+=2){
    const y0=p.earliest+H*.66*(x-p.x)/(tip-p.x)
    for(let y=round(y0);y<rail-.14*H;y+=2){
      area++
      if(mask[y*w+x])cloth++
    }
  }
  return {projection:round((tip-bx1)/L*100),fill:area>=80?short(cloth/area):null}
}

// A small dense band high on an otherwise uncovered shaft can be
// bundled upper canvas. Check for the brighter cloth within the band.
function rolled(frame,p,deck,H,L,sheets){
  const {w,rail,mask,light}=frame
  const start=p.earliest+round(.115*H),end=min(sheets.at(-1).y-round(.11*H),p.earliest+round(.485*H))
  const offset=max(3,round(.012*L)),radius=round(.117*L)
  const rows=[]
  for(let y=start;y<end;y++){
    const x=p.x+round((rail-y)*p.slope)
    let n=0,bright=0
    for(let i=offset;i<=radius;i++)for(const s of [-1,1]){
      const k=w*y+x+s*i
      if(mask[k]&&light[k]<171){
        n++
        if(light[k]>65)bright++
      }
    }
    rows.push({n,bright,y})
  }
  let best
  const r=max(3,round(.021*H))
  for(const {y}of rows){
    let ink=0,light=0
    for(const row of rows)if(abs(row.y-y)<=r){ink+=row.n;light+=row.bright}
    const value=ink+light
    if(!best||value>best.value)best={value,y,ink,light}
  }
  if(!best)return
  const {y,ink,light:lit}=best
  if(ink<.00048*H*L||lit<.49*ink)return
  return {level:round((deck-y)*100/H),patches:ink,pale:short(lit/ink)}
}

function panels(frame,p,previous,next){
  const {points,bx0,bx1,rail}=frame,L=bx1-bx0
  const index=round((p.x-bx0)/L*points.length)
  const local=points.slice(max(0,index-2),index+2).sort((a,b)=>a-b)
  const deck=min(rail,local[floor((local.length-1)*.72)]),H=deck-p.earliest
  if(H<.27*(rail-frame.top))return
  const shapes=patches(frame,p,previous,next,deck)
  const cloth=shapes.filter(a=>a.full>=.26&&a.width>L*.044&&a.height>H*.10&&
    a.area>H*L*.00165&&abs(a.fit)<.94&&a.last<deck-.046*H)
  const sheets=[]
  for(const a of cloth.sort((u,v)=>v.area-u.area)){
    if(!sheets.some(b=>min(a.last,b.last)-max(a.y,b.y)>.32*min(a.height,b.height)))sheets.push(a)
  }
  if(sheets.length>4)return
  const info=p.exposed
  if(sheets.length){
    sheets.sort((a,b)=>b.y-a.y)
    const fractions=[sheets[0].last,...sheets.map(a=>a.y)].map(v=>clamp(round(100*(deck-v)/H),8,96))
    info.form='square'+sheets.length
    info.panels=sheets.map(a=>[a.left,a.y,a.right,a.last])
    info.hoist=fractions
    info.width=clamp(round(max(...sheets.map(a=>max(a.width*1.13,a.height*1.48)))*100/L),17,47)
    info.rgb=sheets[0].rgb
    const bundle=rolled(frame,p,deck,H,L,sheets)
    if(bundle&&bundle.level>fractions.at(-1)+10)info.bundle=bundle
  }else{
    // Do not turn a broad, unrecognised pale sheet into a bare mast.
    let covered=0
    for(let y=p.earliest;y<deck-H*.1;y++){
      const k=y*frame.w+p.x+round((rail-y)*p.slope),d=round(.043*L)
      if(frame.mask[k+d]&&frame.mask[k-d])covered++
    }
    if(covered>H*.38)return
    info.form='bare'
    const spars=shapes.filter(a=>abs(a.fit)>.89&&a.height>H*.14&&a.full<.25&&a.width>.047*L)
    if(spars.length){
      const primary=spars.sort((a,b)=>b.area-a.area)[0]
      const tilt=-Math.sign(primary.fit)*Math.atan2(primary.height,primary.width)*180/Math.PI
      const level=(deck-(primary.y+primary.last)/2+(primary.left+primary.right-2*p.x)*.5*primary.height/primary.width*Math.sign(primary.fit))/H
      info.yard={level:clamp(round(100*level),36,86),tilt:clamp(round(tilt),-62,62),rolled:true}
      info.width=clamp(round(2.4*max(...spars.map(v=>v.width))*100/L),24,43)
    }
  }
  return p
}

export function exposedRig(frame){
  if(!frame.points?.length)return
  const poles=uprights(frame)
  if(!poles.length)return
  for(const [i,p]of poles.entries()){
    if(!panels(frame,p,poles[i-1]?.x??-frame.w,poles[i+1]?.x??2*frame.w))return
  }
  poles.at(-1).exposed.bay=foretriangle(frame,poles.at(-1))
  return poles
}
