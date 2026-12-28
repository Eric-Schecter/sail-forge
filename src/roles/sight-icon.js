import {cloth,rail} from './loft-plan.js'

// Etched silhouettes, shared by the in-scene nodes and the option strip.
// Only fixed SVG primitives and the colour tables of the builder enter the markup.
const linen='#ffedbd',brass='#f8bc67',bone='#ffdfa0',ink='#0b2233',blue='#93c5dc',wood='#a65930'
const run=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
const shape=(d,c,stroke='none',w=1)=>'<path d="'+d+'" fill="'+c+'" stroke="'+stroke+'" stroke-width="'+w+'"/>'
const pen=(d,c=bone,w=2)=>shape(d,'none',c,w)
const dot=(x,y,r,c=bone)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>'
const group=(t,s)=>'<g transform="'+t+'">'+s+'</g>'
const scale=(w,h=w)=>'translate(32 32) scale('+w+' '+h+') translate(-32 -32)'
const idx=(s,x)=>Math.max(0,s.indexOf(x))
export const stamp=content=>'<svg viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+content+'</svg>'
const mast=pen('M31 57 32 5',brass,2.6)+dot(32,5,2.1)
function square(n,w=1,color=linen){
  const panel=run(n,i=>{
    const h=46/n,y=9+i*h,k=1-(n-1-i)*.125
    const cell=shape('M11 0H51Q59 20 55 42Q33 36 9 42Q15 23 11 0',color,bone,1.2)+
      shape('M11 0H18Q23 21 16 40L9 42Q15 23 11 0M43 0Q52 20 48 40L55 42Q59 20 51 0Z','#66391239')+
      pen('M23 1Q28 20 23 38M35 1Q41 20 37 38','#78412335',1.4)+
      pen('M8 0H55',brass,2.3*46/(h-2))
    return group('translate(32 '+y+') scale('+k+' '+(h-2)/42+') translate(-32 0)',cell)
  })
  return mast+group(scale(w,1),panel)
}
function sail(v){
  if(v==='裸')return mast
  if(v==='角')return mast+shape('M10 8 57 47Q34 47 13 56Q19 36 10 8',linen)+pen('M6 4 59 48',brass,3)
  if(v==='斜')return pen('M51 58V4',brass,3)+shape('M8 9 49 26 49 49 8 54Q20 35 8 9',linen)+pen('M6 7 54 26M5 55 54 50',brass,2.8)
  if(v==='硬')return mast+shape('M8 21 46 5 56 52 12 55Z',linen)+pen('M6 21 48 4M10 55 58 52',brass,2.8)+pen('M11 30 48 18 M12 39 51 32 M13 47 54 43',wood,2)
  if(v==='横')return mast+pen('M14 11H50M9 19H55',blue,2.1)+group('translate(0 21) scale(1 .63)',square(1))
  return square(1+idx('一二三四',v))
}
function broadside({stern=0,fore=0,deck=34,aft=16,prow='直',paint,detail=0}={}){
  const top=deck-fore,back=deck-stern
  const nose=({尖:'L62 '+(top-4)+'L48 50',直:'H59L54 49',圆:'H57Q65 45 49 51',翘:'Q55 '+top+' 61 '+(top-11)+'Q61 44 49 51'})[prow]
  const edge='M4 '+back+'h'+aft+'V'+deck+'Q31 '+(deck+3)+' 44 '+deck+'V'+top+nose
  const body=shape(edge+' Q32 60 10 50Z',paint||wood,brass,1.6)
  const band=pen('M10 48Q32 55 52 48',ink,2.4)+pen(edge,linen,2.1)
  return body+band+(!detail?'':pen('M9 40Q13 35 18 40T27 40T37 40T46 40T55 40',bone,2.6)+
    (detail===2?pen('M10 43Q15 49 20 43T30 43T40 43T50 43',bone)+run(4,i=>dot(15+i*11,38,2,linen)):''))
}
function gunports(n){
  return broadside({deck:22,stern:7,fore:4})+run(n,j=>{
    const y=30+10*j
    return pen('M9 '+(y+4)+'Q32 '+(y+7)+' 55 '+(y+4),brass,1.6)+
      run(5,i=>{const x=12+10*i,b=y+(i===2?2:1)
        return shape('M'+(x-4)+' '+(b-4)+'h8v8h-8Z',ink,bone,1.1)+dot(x,b,1.7,blue)})
  })
}
function sticks(n,level=1){
  return run(n,i=>{
    const x=12+40*i/(n-1),y=15-level*7+(n===3&&i===1?-5:0)
    return pen('M'+x+' 43V'+y,linen,2.9)+pen('M'+(x-4)+' '+(y+7)+'h8',brass,2.2)+dot(x,y,1.9,brass)
  })+broadside({deck:40,stern:4})
}
function aftView(key,v){
  const span=key==='walk'?idx('无浅深',v)*5:2
  const peak=key==='crest'?idx('低中高',v)*8:6
  const high=key==='wings'?idx('平翘耸',v)*8:2
  const tiers=key==='lights'?1+idx('单双',v):2
  return shape('M13 28L11 '+(23-high)+'Q18 25 25 19Q32 '+(16-peak*1.65)+' 39 19Q46 25 53 '+(23-high)+'L51 28 47 49Q32 62 17 49Z',wood,brass,2)+
    run(tiers,j=>pen('M'+(13-span)+' '+(31+11*j)+'h'+(38+span*2),brass,3.2)+
      run(4,i=>shape('M'+(16+i*8.5)+' '+(22+11*j)+'h6v7h-6Z',blue,ink,1)))+
    pen('M19 48Q32 55 45 48',bone)
}
function crest(v){
  const c='#763620'
  const glyph={
    素:'',星:shape('M32 13 36 27 49 32 36 37 32 51 28 37 15 32 28 27Z',c)+pen('M20 20 44 44M44 20 20 44',c,3),
    日:dot(32,32,10,c)+run(12,i=>group('rotate('+i*30+' 32 32)',pen('M32 19V14',c,3))),
    锚:dot(32,21,6,c)+dot(32,21,2.5,linen)+pen('M32 26V47M23 30H41M17 37Q32 57 47 37M17 42V36H22M47 42V36H42',c,3.6),
    翼:shape('M32 45Q16 39 12 21L29 27 32 34 35 27 52 21Q48 39 32 45Z',c)+pen('M16 30 25 34M48 30 39 34',linen),
    月:dot(31,32,16,c)+dot(37,28,14,linen)+shape('M41 20 44 26 50 29 44 32 41 37 38 32 33 29 38 26Z',c),
    花:shape('M32 13Q42 24 32 39Q40 20 49 27Q51 36 38 36L43 31Q34 32 32 50Q30 32 21 31L26 36Q13 36 15 27Q24 20 32 39Q22 24 32 13',c)+pen('M23 40H41',c,4),
    盾:shape('M17 22Q26 23 32 16Q38 23 47 22Q47 42 32 49Q17 42 17 22Z',c)+pen('M32 21V43M23 30H41',linen,3)
  }
  return square(1)+(glyph[v]||'')
}

function profile(key,v){
  if(/^s\d$/.test(key))return sail(v)
  switch(key){
    case 'count':return sticks(2+idx('二三四五',v))
    case 'height':return sticks(3,idx('矮中高',v)*1.65-1.8)
    case 'guns':return gunports(idx('无单双',v))
    case 'span':return square(2,[.54,.81,1.17][idx('窄中阔',v)])
    case 'size':return group(scale([.42,.61,.8,1][idx('小中大巨',v)]),broadside({deck:26,stern:7}))
    case 'free':return broadside({deck:40-12*idx('低中高',v)})
    case 'stem':return broadside({prow:v})
    case 'stern':return broadside({stern:3+8*idx('低中高峻',v)})
    case 'fore':return broadside({fore:11*idx('平中高',v)})
    case 'aft':return broadside({aft:7+13*idx('短中长',v),stern:18})
    case 'beam':return group(scale([.45,.69,1.06][idx('窄中宽',v)],1),
      shape('M18 56Q4 21 32 4Q60 21 46 56Z',wood,bone,2.4)+pen('M19 40H45M17 29H47M20 18H44',brass)+dot(32,32,4,ink))
    case 'house':return broadside({stern:9,deck:37,aft:24})+({
      露:'',拱:shape('M6 27A10 11 0 0 1 26 27Z',brass,linen),
      塔:shape('M5 26V12H27V26Z',wood,brass)+shape('M1 14Q16 9 16 3Q16 9 31 14Z',linen),
      篷:pen('M7 27V13M26 27V13',brass)+shape('M2 17 7 10H25L31 17Z',linen)
    }[v]||'')
    case 'jib':return pen('M10 5V54L60 39',brass,3)+({
      无:'',方:shape('M26 50 53 42 56 54 30 60Z',linen),单:shape('M14 7 55 38 18 46Z',linen),
      双:shape('M13 10 31 42 16 46ZM19 7 56 36 36 42Z',linen)
    }[v]||'')
    case 'beak':return shape('M5 32H34L23 55H5',wood,brass,2)+pen('M6 40 29 40 49 23',bone,3)+({
      短:'',卷:pen('M37 34C62 34 63 8 47 11S39 26 48 22',brass,4),
      鹰:shape('M28 32 17 9 38 19 50 14 59 21 48 22 40 32Z',linen),
      龙:shape('M31 36 42 16 32 7 49 13 61 22 49 24 44 34Z',brass)+dot(49,18,2,ink)+pen('M32 26 26 19M35 21 29 13',linen)
    }[v]||'')
    case 'detail':return broadside({deck:27,stern:6,detail:idx('简雅繁',v)})
    case 'cloth':return square(1,1,cloth[v]||({黑:'#22202a',黄:'#e7a936'}[v]||linen))
    case 'paint':return broadside({deck:21,stern:6,paint:rail[v]||linen})
    case 'symbol':return crest(v)
    case 'edge':return square(1)+({
      素:'',线:pen('M16 13H47Q52 28 51 46Q32 40 14 46Q18 29 16 13',wood,2.6),
      菱:run(5,i=>shape('M'+(14+9*i)+' 15l4 6-4 6-4-6Z',wood)),
      条:run(3,i=>pen('M'+(17+13*i)+' 13q4 15 0 31',wood,6))
    }[v]||'')
    case 'lights':case 'crest':case 'walk':case 'wings':return aftView(key,v)
  }
  return ''
}
export const motif=(key,token)=>stamp(profile(key,token))
const sword=shape('M10 7 21 11 45 40 40 45 11 21Z',linen,brass)+pen('M33 48 48 33 M42 42 53 53',brass,5)+dot(54,54,4,brass)
const cargo=shape('M10 19 32 8 54 19V44L32 56 10 44Z',wood,bone,2.5)+pen('M11 19 32 30 53 19M32 30V54M23 13 43 24V40',bone,2.6)
const rose=dot(32,32,23,blue)+dot(32,32,20,ink)+shape('M47 13 38 36 17 51 26 28Z',linen)+shape('M47 13 38 36 26 28Z',brass)+dot(32,32,3,ink)
const swords=sword+group('translate(64) scale(-1 1)',sword)
const conditions=[
  pen('M6 25H35A8 8 0 1 0 27 17M10 33H48A9 9 0 1 0 39 24M15 41H39A7 7 0 1 1 32 48',blue,4),
  cargo,swords,crest('花'),profile('size','巨'),rose,
  pen('M7 31Q32 6 57 31Q32 57 7 31ZM12 54 52 9',linen,4)+dot(32,31,8),
  sail('角'),swords,cargo,rose
]
export function sourceMotif(item){
  return item.channel?motif(item.channel.key,item.channel.token):stamp(conditions[item.index]||'')
}
