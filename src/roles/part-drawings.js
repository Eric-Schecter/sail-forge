// Shared line drawings for the compact editor. Coordinates of the large
// drawings are sampled from the active ship, not from a second mesh.
const pen={
  hull:'M2 10l2 6q1 2 4 2h9l5-10-5 2H8L7 7H3l1 3m-1 3h16M6 15.5h.4m3.5 0h.4m3.5 0h.4M2 21q2-2 5 0 2 1 5 0 3-2 5 0 2 1 5 0',
  rig:'M11.7 2v17m0-16Q6 6 4 15l7.7-1M15 6q5 4 6 9l-6-1M2 18h20l-4 3H6z',
  deck:'M2 10 8 7l6 3v10l-6 2-6-2zM2 10l6 2 6-2M8 12v10M9 6V4q6-3 12 0c2 5 2 11 0 15l-5 1M10 5q6 2 11 0M17 9l5-1m-5 8 5-1M18 6q1 6 0 13',
  paint:'M12 2a10 10 0 1 0 0 20c2 0 3-1.5 2.1-3.2-1-2.1.3-4 2.5-4H19c5 0 4-12.8-7-12.8zM7 8a1 1 0 1 0 .05 0M12 5.7a1 1 0 1 0 .05 0M17.4 8a1 1 0 1 0 .05 0M6.7 14a1 1 0 1 0 .05 0',
  reset:'M3 4v6h6M3.4 10a8.6 8.6 0 1 1 2.2 8',
  undo:'M9 5 3 11l6 6M4 11h10q6 0 6 6v2',
  apply:'M12 20V4M5 11l7-7 7 7',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  close:'M6 6l12 12M6 18 18 6',
  add:'M5 12h14M12 5v14',subtract:'M5 12h14',chevron:'m6 9 6 6 6-6',
  length:'M2 8h20l-5 6H6zM3 19h18M6 16l-3 3 3 3m12-6 3 3-3 3',
  beam:'M4 4q13-2 18 4Q17 14 4 12zM12 3v10M4 18h16m-13-3-3 3 3 3m10-6 3 3-3 3',
  draft:'M2 4h20l-4 6H6zM2 12h20M12 13v9m-3-3 3 3 3-3',
  mid:'M2 7h12l-4 9H6zM2 13h12M19 4v16m-3-13 3-3 3 3m-6 10 3 3 3-3',
  x:'M4 5h1v15H4m16-15h-1v15h1M12 2v18m-4-8h8m-6-3-3 3 3 3m4-6 3 3-3 3',
  h:'M3 20h18M7 4v16M4 7h6m7-4v14m-3-11 3-3 3 3m-6 8 3 3 3-3',
  w:'M5 4h14q-3 5 0 9H5q3-4 0-9ZM3 19h18M6 16l-3 3 3 3m12-6 3 3-3 3',
  rake:'M3 20h18M15 20 7 3M15 3v2m0 3v2m0 3v2M6 9a14 14 0 0 1 13-2m-1-3 2 3-3 2',
  off:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM5.7 18.3 18.3 5.7',
  settings:'M3 7h5m4 0h9M3 17h10m4 0h4M8 4h4v6H8zm5 10h4v6h-4z'
}
export function sign(name){
  return '<svg class="lineArt" viewBox="0 0 24 24" aria-hidden="true"><path d="'+pen[name]+'"/></svg>'
}
const n=x=>Math.round(x*100)/100
const path=(points,cls='',closed=false)=>'<path class="'+cls+'" d="M'+points.map(([x,y])=>n(x)+','+n(y)).join('L')+(closed?'Z':'')+'"/>'
const line=(x,y,u,v,cls='')=>path([[x,y],[u,v]],cls)
const chart=(h,content)=>'<svg class="planArt" viewBox="0 0 300 '+h+'" aria-hidden="true">'+content+'</svg>'

// The upper curve is deck width, the outer line is the maximum beam at
// each station. Scale with physical aspect ratio while retaining margins.
export function linesPlan(plan,sections){
  if(!sections?.length)return ''
  const length=Math.min(246,83*plan.length/plan.beam),span=length*plan.beam/plan.length
  const left=(286-length)/2,right=left+length,y=57
  const at=i=>left+i/(sections.length-1)*length
  const half=(i,k)=>sections[i][k]*span/2
  const curve=k=>path([...sections.map((s,i)=>[at(i),y-half(i,k)]),...sections.map((s,i)=>[at(i),y+half(i,k)]).reverse()],k,true)
  let body=curve('belly')+curve('width')
  for(let i=4;i<sections.length-1;i+=4){
    const r=half(i,'width')
    body+=line(at(i),y-r,at(i),y+r,'rib')
  }
  body+=line(left-8,y,right+8,y,'datum')
  for(const m of plan.rig.masts)body+='<circle class="foot" cx="'+n(left+m.x*length*.01)+'" cy="'+y+'" r="2.4"/>'
  const up=y-span/2,base=y+span/2,bx=right+14
  body+=line(left,11,left,102,'guide')+line(right,11,right,102,'guide')
  body+=line(left,up,bx+5,up,'guide')+line(left,base,bx+5,base,'guide')
  body+='<g class="measureBeam">'+line(bx,up,bx,base)+path([[bx-2.6,up+5],[bx,up],[bx+2.6,up+5]])+
    path([[bx-2.6,base-5],[bx,base],[bx+2.6,base-5]])+'</g>'
  body+='<g class="measureLength">'+line(left,105,right,105)+path([[left+5,102],[left,105],[left+5,108]])+
    path([[right-5,102],[right,105],[right-5,108]])+'</g>'
  // Share the fore/aft axis and scale between half-breadth and sheer.
  // Use the actual stem rake and keel samples from the shipwright.
  const beam=span
  const highest=Math.max(...sections.map(s=>s.rise))*beam
  const lowest=Math.max(...sections.map(s=>s.keel))*beam
  const scale=Math.min(1,65/(highest+lowest))
  const wl=154+(highest-lowest)*scale/2
  const rake=3.45+plan.hull.rake*.023
  const edge=sections.map((s,i)=>[at(i),wl-s.rise*beam*scale])
  const keel=sections.map((s,i)=>{
    const t=i/(sections.length-1)
    const dx=((1-t)**7*1.55-Math.pow(t,Math.min(7,25.6/rake))*rake)*length/32
    return [at(i)+dx,wl+s.keel*beam*scale]
  })
  let profile=path([...edge,...keel.slice().reverse()],'belly',true)
  for(let i=4;i<sections.length-1;i+=4)profile+=line(...edge[i],...keel[i],'rib')
  const mx=at(32),mid=edge[32][1],bot=keel[32][1]
  profile+=path(edge,'width')+line(left-9,wl,bx+4,wl,'datum')
  profile+=line(left,117,left,190,'guide')+line(right,117,right,190,'guide')
  const arrow=(y,flip)=>path([[mx-2.8,y+flip*4],[mx,y],[mx+2.8,y+flip*4]])
  profile+='<g class="measureFreeboard">'+line(mx,mid,mx,wl)+arrow(mid,1)+'</g>'+
    '<g class="measureDraft">'+line(mx,wl,mx,bot)+arrow(bot,-1)+'</g>'
  return chart(114,body)+chart(84,'<g class="sheerView" transform="translate(0,-114)">'+profile+'</g>')
}

function side(plan,sections,len){
  if(!sections?.length)return ''
  const b=Math.min(65,len*plan.beam/plan.length),y=97,x=i=>33+len*i/(sections.length-1)
  const top=sections.map((s,i)=>[x(i),y-s.rise*b*.55])
  const base=sections.map((s,i)=>{
    const t=i/(sections.length-1)
    return [x(i)+((1-t)**7*1.55-t**6*(3.45+plan.hull.rake*.023))*7,y+b*.55*s.keel]
  })
  const aft=plan.deck.aft/100,fore=1-plan.deck.fore/100
  const sheer=top.map(([x,y],i)=>[x,y-b*.006*(i/64<aft?plan.deck.raised:i/64>fore?plan.deck.forward:0)])
  const nose=plan.deck.ram?line(33+len*.93,sheer.at(-1)[1],33+len*(1+plan.deck.ram*.01),sheer.at(-1)[1]-7,'spar'):
    line(235,top.at(-1)[1],Math.min(294,257+plan.deck.sprit*1.4),top.at(-1)[1]-13,'spar')
  return path([...sheer,...base.reverse()],'belly',true)+path(top,'width')+nose+
    line(12,97,289,97,'datum')+path(sheer,'spar')
}
export function mastPlan(plan,sections,active){
  const list=plan.rig.masts
  const len=plan.deck.ram?252/(1+plan.deck.ram*.01):224
  const station=m=>33+len*.01*m.x
  let body=side(plan,sections,len),buttons=''
  const tips=[]
  for(const [i,m] of list.entries()){
    const x=station(m),base=84,top=base-73*m.h/Math.max(88,...list.map(s=>s.h))
    const px=v=>x+(v-base)*Math.tan(m.rake*Math.PI/180)
    const l=i?(station(list[i-1])+x)/2:0,r=i+1<list.length?(station(list[i+1])+x)/2:300
    const gap=Math.min(x-l,r-x),width=Math.min(gap*.85,6+m.w*.46)
    tips.push([px(top),top])
    body+='<g class="'+(i===active?'chosen':'other')+'">'+line(x,base,px(top),top,'spar')
    if(plan.rig.flags===2||plan.rig.flags===1&&m.h===Math.max(...list.map(a=>a.h))){
      body+=path([[px(top),top],[px(top)-14,top+1.8],[px(top),top+4]],'flag',true)
    }
    if(m.sail.startsWith('square')){
      const count=+m.sail.slice(-1),dy=(base-top)*.76/count
      for(let j=0;j<count;j++){
        const y=top+6+dy*j,d=y+dy*.88,w=width*(.65+.35*(j+1)/count)
        body+=line(px(y)-w-2,y,px(y)+w+2,y,'spar')+path([[px(y)-w,y],[px(y)+w,y],[px(d)+w*.94,d],[px(d),d-dy*.09],[px(d)-w*.94,d]],'sheet',true)
      }
    }else if(m.sail!=='bare'){
      const a=top+5,b=base-7
      if(m.sail==='lateen'&&plan.rig.sweep){
        const span=len*m.w*.01,forward=.52+.00088*plan.rig.sweep
        const peak=[px(a)-span*(1-forward),a],foot=[px(b)+span*forward,b-3]
        body+=line(...peak,...foot,'spar')+path([peak,foot,[px(b)-span*(.958-forward),b]],'sheet',true)
      }else if(m.sail==='lateen')body+=path([[px(a)-width,a],[px(b)+width,b-3],[px(b)-width*.9,b]],'sheet',true)
      else{
        body+=path([[px(a)-width,a],[px(a)+width*.75,a+7],[px(b)+width,b],[px(b)-width,b-4]],'sheet',true)
        if(m.sail==='lug')for(let j=1;j<5;j++)body+=line(x-width*.86,a+j*(b-a)/5,x+width*.76,a+j*(b-a)/5+4,'spar')
      }
    }
    body+='</g>'
    buttons+='<button type="button" class="pickMast" data-mast="'+i+'" aria-label="第 '+(i+1)+' 桅" title="第 '+(i+1)+' 桅" aria-pressed="'+(i===active)+'" style="left:'+l/3+'%;width:'+(r-l)/3+'%;--anchor:'+(x-l)/(r-l)*100+'%"><span>'+(i+1)+'</span></button>'
  }
  return '<div class="mastPlan diagram">'+chart(133,(tips.length?path([[32,69],...tips,[275,71]],'stay'):'')+body)+buttons+'</div>'
}

export function symbol(kind,value){
  if(!value)return sign('off')
  let d=''
  if(kind==='guns'){
    d='<path d="M3 7h42l-5 18H7z" fill="currentColor" opacity=".19"/>'
    for(let tier=0;tier<value;tier++)for(let j=0;j<4;j++){
      const y=value===1?16:value===3?10+tier*6:12+tier*8
      d+='<rect x="'+(8+9*j)+'" y="'+(y-2.6)+'" width="5" height="5" rx="1" fill="currentColor"/>'
    }
    d+=line(2,7,46,7)+line(7,25,40,25)
  }else if(kind==='oars'){
    const dense=value>=12,n=dense?6:value
    d+=line(3,10,dense?28:46,10)+line(4,15,dense?27:45,15)
    for(let i=0;i<n;i++){
      const x=10+(dense?18:34)*(i+.5)/n
      d+=line(x,5,x-7,26)+line(x-5.5,22,x-7.5,28)
    }
    if(dense)d+='<text x="39" y="22" text-anchor="middle" fill="currentColor" stroke="none" font-size="14">'+Number(value)+'</text>'
  }else if(kind==='flags'){
    for(let i=0;i<3;i++){
      const x=12+15*i,y=i===1?3:9
      d+=line(x,y,x,27)
      if(value===2||i===1)d+=path([[x,y],[x-11,y+.8],[x-8,y+3],[x-11,y+5],[x,y+6]],'flag',true)
    }
  }else if(kind==='jib'||kind==='sprit'){
    d+=line(5,25,45,19)+line(8,4,8,25)
    for(let i=0;i<value;i++)d+=kind==='sprit'?path([[23,22],[41,19],[43,29],[21,29]],'sheet',true):
      path([[10+i*16,4],[10+i*16,21-i*2],[10+32*(i+1)/value,18-i*2]],'sheet',true)
  }else if(kind==='decor'){
    d='<path d="M24 27V8m-1 13C1 27 3 8 13 10s3 12-1 7M25 21C47 27 45 8 35 10s-3 12 1 7"/>'
    if(value===2)d+='<path d="M20 17 8 4 6 9m22 8L40 4l2 5M24 2l3 5-3 6-3-6zM12 27l4-3 4 3m8 0 4-3 4 3"/>'
  }
  return '<svg class="lineArt detailArt" viewBox="0 0 48 32" aria-hidden="true">'+d+'</svg>'
}
