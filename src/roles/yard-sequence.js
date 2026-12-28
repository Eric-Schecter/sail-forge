// Construction coordinates are thousandths of a voyage. An accepted
// design field unlocks work, it does not seek the camera to that point.
const finish={
  role:39,size:86,beam:148,balance:175,bottom:204,depth:229,stem:259,free:294,tumble:313,transom:334,stern:369,aft:390,house:414,
  fore:433,use:441,guns:461,oars:484,shields:490,count:508,height:559,span:592,spread:606,tilt:625,sails:799,jib:831,
  spur:839,beak:848,detail:863,cloth:884,paint:902,symbol:919,edge:931,
  lights:952,lamps:957,walk:969,crest:989,wings:1000
}
export const clamp=t=>Math.max(0,Math.min(1,t))
export function smooth(a,b,t){
  const u=clamp((t-a)/(b-a))
  return u*u*(3-2*u)
}
function milestone({plan,key,fields,done}){
  if(done)return 1000
  if(/^s\d$/.test(key)){
    const i=Number(key[1])
    return 625+168*(i+(fields[key]==='横'?.12:1))/Math.max(1,plan.rig.masts.length)
  }
  return finish[key]??0
}

// The same op may occupy a different address on every revision. Compile
// an interval list from the addresses in THIS upload, in material order.
function assemblySpans(parts,work,plan,review,spars){
  const spans=[]
  const masts=plan.rig.masts,n=masts.length
  const row=(op,first,start,end,invert=false,boards=1)=>{
    const stride=6*op.nx
    for(let j=0;j<op.ny;j++){
      const index=invert?op.ny-1-j:j
      for(let k=0;k<boards;k++){
        const a=first+j*stride+k*stride/boards
        // The neighbouring strakes have staggered butt joints. Port and
        // starboard share the same building course at the keel.
        const order=j%2?boards-1-k:k
        const progress=(index+(boards===1?.5:order*.43+(k%3)*.51))/(op.ny+(boards===1?0:3))
        add(a,stride/boards,start+(end-start)*progress)
      }
    }
  }
  function add(first,vertices,from,to=1001){
    const last=spans.at(-1)
    if(last&&last.first+last.vertices===first&&last.from===from&&last.to===to)last.vertices+=vertices
    else spans.push({first,vertices,from,to})
  }
  const sheets=Array.from(work.values()).flat().filter(op=>op.sheet).sort((a,b)=>a.id-b.id)
  const jib=sheets.filter(op=>op.part==='Headsails'||op.part==='Spritsail')
  function sailTime(op){
    const i=Math.max(0,op.station)
    if(op.part==='Headsails'||op.part==='Spritsail'){
      const which=Math.max(0,jib.findLastIndex(o=>o.id<=op.id))
      const delta=37/Math.max(1,jib.length)
      return [792+which*delta,792+(which+1)*delta]
    }
    const group=sheets.filter(o=>o.station===i&&!jib.includes(o))
    const level=Math.max(0,group.findLastIndex(o=>o.id<=op.id))
    const start=625+168*i/Math.max(1,n)
    const delta=168/Math.max(1,n)/Math.max(1,group.length)
    return [start+level*delta,start+(level+1)*delta]
  }
  function emit(op,first,index,total){
    const {part,station,note,name,kind,args}=op
    const count=op.count*3
    const put=t=>add(first,count,t)
    const fraction=(index+.5)/total
    const anchor=kind==='rope'?args[0]:kind==='tube'?args[1][0]:args[1]
    const u=clamp((anchor?.x??0)/32+.5)
    if(part==='Sections')return // replaced with solid sawn frames
    if(part==='Hull'){
      if(note==='龙骨与艏艉柱'){
        if(args[1].length===65){
          // Each interval covers the sides of one actual tube segment.
          const stride=args[3]*6
          for(let i=0;i<64;i++)add(first+i*stride,stride,7+i)
          return add(first+64*stride,count-64*stride,71)
        }
        return put(name==='brass'?81:u<.5?65:76)
      }
      if(op.skin)return row(op,first,188,326,false,8)
      if(kind==='endCap'){
        for(let i=0;i<count;i+=3)add(first+i,3,191+133*i/count)
        return
      }
      if(note==='主甲板铺板')return row(op,first,311,364,false,4)
      if(note?.endsWith('色带'))return row(op,first,326,354,false,4)
      if(note==='舷侧护条与金边')return put(325+fraction*40)
      if(note?.endsWith('栏杆'))return put(398+u*31)
      const at=note?.startsWith('艏')?411:363
      if(op.deck)return row(op,first,at+6,at+19)
      return put(at+fraction*15)
    }
    if(part==='Sterncastle')return put(385+fraction*26)
    if(part==='Stern gallery')return put((review?423:932)+fraction*(review?52:23))
    if(part==='Stern rail')return put(415)
    if(part==='Deck fittings')return put(407+fraction*44)
    if(part==='Oarlocks')return put(441+fraction*12)
    if(part==='Sweeps')return put(458+fraction*26)
    if(part==='Broadside'||part==='Gun carriages')return put(432+Math.round(u*16)*3.15)
    if(part==='Mast steps')return put(490)
    if(part==='Masts'){
      const start=498+38*station/Math.max(1,n-1)
      if(kind==='rod'&&(name==='spar'||name==='oak')){
        const lower=name==='spar'
        const from=start+(lower?0:28),to=start+(lower?28:49)
        const base=args[1].clone().multiplyScalar(plan.length/32)
        const tip=args[2].clone().multiplyScalar(plan.length/32)
        spars.push({first,count,base,tip,from,to,lower})
        return put(from)
      }
      return put(start+49+fraction*7)
    }
    if(part==='Standing rigging')return put(559+38*station/Math.max(1,n-1)+fraction*21)
    if(part==='Span')return put(612)
    if(part==='Yards')return put(609+14*fraction)
    if(part==='Stays')return put(790)
    if(part==='Pennants'||part==='Naval ensign')return put(review?874+fraction*60:849+fraction*12)
    if(part==='Beakhead')return put(783+fraction*16)
    if(part==='Figurehead'||part.startsWith('Carved '))return put(834+fraction*12)
    if(['Square sails','Gaff sails','Battened sails','Lateen','Headsails','Spritsail'].includes(part)){
      const [a,b]=sailTime(op)
      if(op.sheet)return row(op,first,a,b-1,part==='Battened sails'||part==='Gaff sails')
      if(kind==='rod'&&['spar','hemp'].includes(name))return put(a-5)
      if(kind==='tube'&&name==='spar')return put(a-4)
      return put(b-.5)
    }
    return put(440+49*fraction)
  }
  for(const {mesh,firstVertex,vertexCount} of parts){
    const ops=work.get(mesh.name)
    let offset=firstVertex
    for(let i=0;i<ops.length;i++){
      emit(ops[i],offset,i,ops.length)
      offset+=ops[i].count*3
    }
    if(offset!==firstVertex+vertexCount)throw Error('装配工序范围不一致 '+mesh.name)
  }
  return spans
}

export function groupWork(ops){
  const byMaterial=new Map()
  for(const op of ops){
    if(!byMaterial.has(op.batch))byMaterial.set(op.batch,[])
    byMaterial.get(op.batch).push(op)
  }
  return byMaterial
}

export function assembly(parts,work,plan,berth,first,review,data){
  const spars=[]
  const ship=assemblySpans(parts,work,plan,review,spars)
  const aux=berth.spans
  function sample(t,sea){
    const ranges=[]
    let current,model=0,works=0
    function append(start,n){
      if(current&&current.firstVertex+current.vertexCount===start)current.vertexCount+=n
      else{
        current={firstVertex:start,vertexCount:n,firstInstance:0,instanceCount:1}
        ranges.push(current)
      }
    }
    for(const s of ship)if(t>=s.from&&t<s.to){
      append(s.first,s.vertices)
      model+=s.vertices
    }
    for(const s of aux)if((!sea||t<s.launch)&&t>=s.from&&t<s.to){
      append(first+s.first,s.vertices)
      works+=s.vertices
    }
    return {ranges,model:model/3,works:works/3,lamps:berth.lamps,scale:berth.scale}
  }
  // Step a rigid lower mast about its own foot, then sway up the
  // topmast through the cap. Never rotate a mast that is carrying cloth.
  // The render buffer is restored before the next edit or a backwards
  // seek. The CPU mesh, normals, wind bindings and export stay untouched.
  function stepMast(device,buffer,mast,t){
    const {first,count,base,tip,lower,from,to}=mast
    const original=data.vertices.subarray(first*20,(first+count)*20)
    const posed=mast.pose??=original.slice()
    const f=1-smooth(from,to,t)
    const yaw=lower?-1.04*f:0
    const a=Math.cos(yaw),b=Math.sin(yaw)
    const rise=lower?0:-.945*f
    for(let i=0;i<original.length;i+=20){
      const x=original[i]-base.x,y=original[i+1]-base.y
      posed[i]=base.x+a*x-b*y+rise*(tip.x-base.x)
      posed[i+1]=base.y+b*x+a*y+rise*(tip.y-base.y)
      posed[i+4]=a*original[i+4]-b*original[i+5]
      posed[i+5]=b*original[i+4]+a*original[i+5]
    }
    device.queue.writeBuffer(buffer,first*80,posed)
    data.live.restore.push({firstVertex:first,vertexCount:count})
  }
  function pose(device,buffer,t){
    for(const m of spars)if(t>=m.from&&t<m.to)stepMast(device,buffer,m,t)
    if(t<56||t>=536)return
    const {offset,posed}=berth.haul(t)
    device.queue.writeBuffer(buffer,4*(first*20+offset),posed)
  }
  return {sample,pose,floor:berth.floor,deck:berth.deck}
}

// One pass through a finite interval per accepted parameter. The clock
// stops without a new decision and never gates an outgoing model request.
export function yardClock(){
  let end=0,cadence=128,last
  return (schedule,input)=>{
    const now=performance.now()
    if(last!=null)cadence=.74*cadence+.26*Math.min(205,Math.max(28,now-last))
    const from=end
    const target=end=Math.max(end,milestone(input))
    last=now
    const ms=Math.max(1,cadence*.94)
    let start
    const stats={from,to:end,frames:0}
    return {...schedule,stats,active:true,lastTick:-Infinity,
      read(){
        const now=performance.now()
        start??=now
        const u=clamp((now-start)/ms)
        this.active=u<1&&target!==from
        return Math.max(10,from+(target-from)*(.14+.86*u))
      }}
  }
}

export const yardDuration=15600
// One clock per keel, independent of how many times the loft changes.
// No design token is held back for the benefit of the shot. Slow reads
// stop at the last unlocked course; fast reads leave the crew working
// on the very same buffers after the final design choice.
export function constructionClock(now=()=>performance.now()){
  let at=0,limit=0,last
  function advance(){
    const time=now()
    // A shader compilation or a suspended tab must not jump a whole
    // mast lift. Time spent waiting at a boundary does not accrue.
    const dt=last===undefined?0:Math.min(100,Math.max(0,time-last))
    last=time
    at=Math.min(limit,at+1000*dt/yardDuration)
  }
  return (schedule,input)=>{
    if(last!==undefined)advance()
    // The reader chooses the armament after the sails. Keep the
    // broadside closed until that choice, and the slip until sign-off.
    const cap=input.reader&&!input.fields.guns?431:849
    limit=input.done?1000:Math.max(limit,Math.min(cap,milestone(input)))
    const stats={from:at,to:limit,frames:0}
    return {...schedule,stats,cinematic:true,final:input.done,active:true,lastTick:-Infinity,
      read(){
        advance()
        if(this.skip&&this.final)at=1000
        this.active=at<limit
        return at
      }}
  }
}
// A brief slipway pitch is composed with the ocean's current roll and
// heave. Keep the forward end up while the nine pontoons are removed.
// By the first full waterline the ordinary Nova wave pose owns the ship.
export function launchPose(t,deck,length){
  const raised=-deck+.014*length
  const drop=Math.min(.047*length,raised)
  const settle=1-smooth(397,445,t)
  const launch=(raised-drop*smooth(373,405,t))*settle
  return {launch,floating:launch/raised,pitch:.080*smooth(367,403,t)*settle}
}
export function yardShot(shot,home,range,frame,t,launch){
  const {yard,water}=frame
  const L=water.length
  const lift=smooth(422,558,t)
  const finish=smooth(763,1000,t)
  const review=yard.cinematic
  const original=shot.position.clone()
  const view=original.clone().sub(home)
  const radius=Math.max(1e-5,view.length())
  const azimuth=Math.atan2(view.x,view.z)
  const elevation=Math.asin(clamp(view.y/radius*.5+.5)*2-1)
  const turn=water.heavy||water.reach?1-smooth(12,837,t):0
  const yaw=(review?(-57+68*smooth(0,812,t)-11*finish):(-12+12*smooth(168,801,t)))+
    (water.heavy?(water.bearing<-90?-8:106):(water.bearing??26)<90?2:-130)*turn
  const pitch=(review?11:7)*(1-lift)+3*lift*(1-finish)+18*turn
  const a=azimuth+yaw*Math.PI/180,e=Math.min(1.52,elevation+pitch*Math.PI/180)
  view.set(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)).multiplyScalar(radius)
  const blend=review?smooth(874,1000,t):0
  const h=(.777+.573*lift)*L,w=(1.37+.26*lift)*L,d=(.064+.051*lift)*L
  // Widen the lens just ahead of the mast lift. Aim upwards only as
  // the spars stand up, keeping the work deck in view during blue hour.
  const aim=home.clone().set(.022*L,(.052+.372*smooth(462,565,t))*L+launch,0)
  if(water.reach)aim.x+=.5*L*water.reach*smooth(650,806,t)
  // Allow the same headroom as the finished view during the mast lift.
  // The regular high shot spans 1.35 lengths around 0.424 lengths.
  const extra=lift*Math.max(0,(frame.rigTop??0)-(.424+1.35*.5)*L)
  aim.y+=extra*.5
  const k=range(w,h+extra,d)
  shot.position.copy(view).multiplyScalar(k).add(aim)
  if(blend){
    // The editor may still own a completely different ship. End at
    // the live loft's actual framing, exactly as show(group,'live') will.
    const end=original.clone()
    if(!yard.review){
      const {width,height,depth}=frame.extent
      end.sub(home).multiplyScalar(range(width,height,depth)).add(frame.aim)
    }
    shot.position.lerp(end,blend)
  }
  if(pitch||yaw){
    const source=original.sub(home).normalize()
    const shift=shot.quaternion.clone().setFromUnitVectors(source,view.normalize())
    shot.quaternion.premultiply(shift)
  }
}
