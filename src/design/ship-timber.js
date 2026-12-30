import {random,min,max,mix,sin,PI,abs} from '../mesh.js'
import {endForm,skinMap} from './ends.js'

// Canvas rows are top-down. The lower four-fifths contain the two long
// sides and the counter and bow end boards. The dry strip above is reserved
// for bulwark inserts, the ram and smaller fittings made of the same wood.
const W=2048,H=640,lip=128,margin=192,run=W-margin*2
export function plankingUV(part,kind,a,b){
  const span=(start,width,us,vs)=>(uv,u,v)=>uv.push(
    (start+2+(width-4)*u/us)/W,(2+(H-lip-4)*v/vs)/H)
  if(part==='Hull'&&kind==='grid'&&a===64&&b===32)return span(margin,run,3,1.42)
  if(part==='Hull'&&kind==='cap')return span(a?W-margin:0,margin,.65,1.42)
  return (uv,u,v)=>uv.push(.023+.31*u,1-(6+(lip-12)*v)/H)
}

export function paper(w,h){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  return c.getContext('2d',{willReadFrequently:true})
}

// Horizontal sea level is y=0. Use the same raked station map as the
// mesh and interpolate its sampled rows, including the curved end runs.
// The two end boards meet the last waterline sample on either side.
export function immersion(plan,sections){
  const B=32*plan.beam/plan.length
  const section=t=>{
    const q=min(64,max(0,t*64)),i=min(63,Math.floor(q))
    const aa=sections[i],bb=sections[i+1]
    return [0,B*mix(aa.rise,bb.rise,q-i),B*mix(aa.keel,bb.keel,q-i)]
  }
  const map=plan.endVersion===2?skinMap(endForm(plan),section):null
  const values=[]
  for(let i=0;i<=64;i++){
    const t=i/64
    const [,rise,draft]=section(t)
    const height=v=>map?map(t,v,1,0,0).y:mix(-draft,rise,v)
    let n=0
    while(n<31&&height((n+1)/32)<0)n++
    const a=height(n/32),b=height((n+1)/32)
    values.push((n-a/(b-a))/32)
  }
  return values
}

const clamp=v=>min(1,max(0,v))
const ramp=(a,b,v)=>clamp((v-a)/(b-a))
export function noiseField(rng,cols,rows){
  const data=Float32Array.from({length:cols*rows},rng)
  return (u,v)=>{
    const x=u*cols,y=v*rows,i=Math.floor(x),j=Math.floor(y)
    // The board samples stay in the unit tile. Only the warped grain can
    // cross a border, so avoid four remainders in the per-pixel hot path.
    const k=i>=0&&i<cols?i:(i%cols+cols)%cols
    const l=j>=0&&j<rows?j:(j%rows+rows)%rows
    const a=l*cols,b=l===rows-1?0:a+cols,n=k===cols-1?0:k+1
    const sx=x-i,sy=y-j
    return mix(mix(data[a+k],data[a+n],sx),mix(data[b+k],data[b+n],sx),sy)
  }
}

// The layup is independent of age. On refitting the same vessel each
// plank keeps its knot, butt joints and treenails. Only the finish changes.
export function timber(kind,plan,sections){
  const hull=kind==='hull',deck=kind==='deck',trim=kind==='paint'
  const w=hull?W:deck?1024:trim?768:512
  const h=hull?H:deck?384:trim?192:128
  const rng=random(plan.seed^(hull?19949:deck?33469:trim?74279:97301))
  const age=plan.finish.age*.01,skill=plan.finish.craft*.01,care=plan.finish.care*.01
  const wear=age*(1-.81*care),dry=age*(1-.45*care)
  const c=paper(w,h),im=c.createImageData(w,h),dst=im.data
  const rows=hull?max(15,min(29,Math.round(plan.beam*1.69))):deck?13:trim?5:2
  const water=hull?immersion(plan,sections):null
  const width=hull?run:w
  const seams=hull?8:deck?3:trim?5:1
  const side=hull?lip:0
  const scale=(h-side)/rows
  const field=noiseField(rng,hull?99:39,hull?47:19)
  const streak=noiseField(rng,hull?355:108,hull?15:7)
  const grain=noiseField(rng,hull?58:28,hull?313:170)
  const paint=plan.paint.wood.slice(1).match(/../g).map(s=>parseInt(s,16))
  const light=Math.max(...paint)
  const painted=light<146&&paint[2]>paint[0]||paint[1]>paint[0]
  const rgb=hull?paint.map((a,i)=>mix(a,[163,110,73][i],(painted?.048:.033)+dry*.205)):[241,241,241]
  const line=new Float32Array(w)
  if(hull)for(let x=0;x<w;x++){
    const u=clamp((x-margin-2)/(run-4)),f=u*64,i=min(63,Math.floor(f))
    line[x]=H-2-mix(water[i],water[i+1],f-i)*(H-lip-4)
  }
  const boards=[]
  for(let row=hull?-1:0;row<rows;row++){
    const count=row<0?4:seams,span=width/count
    const start=(row+3)*.381966
    const joints=Array.from({length:count+4},(_,j)=>{
      const x=span*(j-1+start%1+.23*(rng()-.5)-.12)
      return {x,light:(rng()-.5)*((deck?.253:.178)-.10*skill+.086*age),knot:x+span*(.22+.55*rng()),phase:rng()*31,
        size:rng()>.51?.77+.55*rng():0,dy:.31+.412*rng()}
    })
    boards.push({row,span,joints,y:row<0?0:side+row*scale})
  }
  const dark=(trim?.268:deck?.697:.553)-skill*.096+wear*.103
  const contrast=(trim?.547:1)*(1.19-.334*skill)
  const caulk=(deck?2.4:1.54)+.41*wear
  for(const {row,joints,y:y0} of boards){
    const ht=row<0?side:scale
    for(let y=Math.round(y0);y<Math.round(y0+ht);y++){
      let k=0
      for(let x=0;x<w;x++){
        while(k+1<joints.length&&joints[k+1].x<=x)k++
        const plank=joints[k],next=joints[k+1]
        const u=x/w,v=y/h
        const a=field(u,v),b=streak(u,v),fine=rng()
        const p=(y+.5-y0)/ht
        const dx=(x-plank.knot)/26,dy=(p-plank.dy)*3.99
        const knot=plank.size/(1+dx*dx+dy*dy)
        const flow=dy*knot*.517+.068*a+.043*sin(.036*x+plank.phase)
        const figure=sin(PI*(p*9+flow*6)+plank.phase)
        const fibre=grain(u,v+flow*.017)
        const joint=next?min(x-plank.x,next.x-x):x-plank.x
        const edge=min(p,1-p)*ht
        const seam=min(edge,joint)
        const bevel=1-dark*ramp(caulk,.06,seam)
          +.123*ramp(1.15,0,abs(seam-caulk-.31))*(p<.5?1:-.484)
        const waviness=(.089+.112*dry)*(fibre-.5)+(.055+.036*dry)*(a-.5)+.043*(fine-.5)
        const wood=1+contrast*(plank.light+waviness+.034*figure-.165*knot)
        const crack=wear*ramp(.644,.934,fibre)*ramp(.406,.92,a)
        const tone=wood*bevel*(.978-.332*crack)
        let r=rgb[0]*tone,g=rgb[1]*tone,blue=rgb[2]*tone
        if(hull&&row>=0){
          const stain=clamp((b-.4)*2.33+.45*(a-.5))
          // Chip the exposed lips, leaving intact paint across broad faces.
          // Thin scratches follow the grain between isolated worn spots.
          const lipWear=ramp(5.7,1,seam)*ramp(.2,1.3,seam)
          const chip=ramp(.634,.804,.33*fibre+.36*a+.19*fine+.12*b+.178*lipWear)
          const scratch=ramp(.78,.96,fibre)*ramp(.49,.8,a)
          const peeled=wear*clamp(.91*chip+.61*scratch+.104*lipWear)+dry*.064*stain
          r=mix(r,154*tone,peeled)
          g=mix(g,107*tone,peeled)
          blue=mix(blue,69*tone,peeled)
          const scum=y-line[x]+(a-.5)*8.2+(fine-.5)*1.75
          const immersed=ramp(-2,1.4,scum)
          // A tarred, warm lower body, then irregular oxidation, dried
          // salt and fouling concentrated at the intermittently wet line.
          const coat=immersed*(.75-.154*skill)
          const damp=.99-(.126+.178*wear)*ramp(0,56,scum)
          r=mix(r,(115+17*skill)*tone,coat)*damp
          g=mix(g,(56+12*skill)*tone,coat)*damp
          blue=mix(blue,32*tone,coat)*damp
          const tide=ramp(12+26*wear+9*stain,0,abs(scum-3))
          const moss=clamp((.095+.77*wear)*tide*(.39+.71*a+.61*stain+.24*fine))
          const lime=(.043+.65*wear)*ramp(6+8*stain,.6,abs(scum+3))*(.57*a+.6*fine)
          r=mix(mix(r,66*tone,moss),218*tone,lime)
          g=mix(mix(g,75*tone,moss),198*tone,lime)
          blue=mix(mix(blue,39*tone,moss),144*tone,lime)
        }else if(deck){
          const traffic=ramp(.47,.901,b)*wear
          const shadow=.51*ramp(6.3,0,seam)+.26*(1-p)+.23*ramp(.85,.27,fibre)
          r-=traffic*28+shadow*31;g-=traffic*41+shadow*47;blue-=traffic*61+shadow*64
        }
        const i=4*(y*w+x)
        dst[i]=r;dst[i+1]=g;dst[i+2]=blue;dst[i+3]=255
      }
    }
  }
  c.putImageData(im,0,0)
  // Tree nails sit in adjacent boards at the butt. Bright lower lips
  // survive downsampling without a row of solid black dots at distance.
  for(const {row,joints,y} of boards){
    if(row<0||!(hull||deck||trim))continue
    for(const {x} of joints){
      if(x<0||x>w)continue
      for(const s of [-1,1])for(const f of [.226,.778]){
        const xx=x+s*(5.81-1.517*skill),yy=y+scale*f
        const radius=(deck?1.64:1.87)-.75*skill
        for(const [dy,fill] of [[.82,'#ffdda87a'],[0,'#1a110a9c']]){
          c.fillStyle=fill;c.beginPath();c.arc(xx,yy+dy,radius,0,2*PI);c.fill()
        }
      }
    }
  }
  return c.canvas
}
