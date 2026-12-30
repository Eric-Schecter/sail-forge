import {forms,emblems} from '../../src/roles/schema.js'
import {swatches} from '../../src/roles/orders.js'

export const rails={木:'#5b301f',红:'#84231f',蓝:'#1a365b',绿:'#175241',黑:'#252021',紫:'#492443',白:'#dbcca9',金:'#c19039'}
const colour=(table,value)=>Object.keys(table).find(k=>table[k]===value)
const rigs=['无桅','单桅','双桅','三桅','四桅','五桅']
const names=['短艏','卷曲船首','飞鸟艏饰','龙头雕像','胜利女神像']
const missions={
  bridge:['内河短途摆渡','要能钻过低桥，河面常常没风','接送两岸居民，河道很浅，桥洞很低','水道风小桥多，载客时也得过得去'],
  shoal:['浅滩运粮','在多沙的河口运送粮食','适合枯水期穿行浅滩','沿运河送货，不能搁浅'],
  windless:['无风河湾巡逻','在风吹不进来的小港里巡逻','没风也得逆流而上','河谷背风，靠人力也能赶路'],
  scout:['快速侦察','贴近海岸探路，船身要轻快','担任舰队的前哨去侦察','侦察小队想要进出海湾方便'],
  expedition:['远洋探险','带着小艇去测绘陌生海岸','为探险队寻找新的航路','穿越外海去勘察群岛'],
  cargo:['远洋货运','能塞进许多货物跑长途贸易','经商用，要有足够大的货舱','横渡大洋运送大宗货物'],
  escort:['武装贸易','远洋商队运货时还要能自卫','货船在航路上要提防海盗','带货出海，也得配炮护航'],
  frigate:['高速巡防','截击敌船，保持航速','海上巡逻追击私掠船','配轻型舷炮巡航警戒'],
  battle:['重型战列舰','用于舰队列阵对轰','主力战舰需承载沉重的火炮','加入海军主力舰队正面交战'],
  battery:['桨帆炮舰','接近敌舰时用桨，拉开距离用炮','海峡里的战船在无风时也能炮击','上层开炮，下层用长桨推进'],
  parade:['王室仪仗船','国王沿河巡游要有排场','在港内接待使节，雕饰要华丽','皇室的礼船要彰显威仪'],
  royal:['皇家旗舰','为君主出征打造华丽战舰','王家海军要一艘豪华指挥舰','统率舰队，船尾镀金并带王室纹章'],
  courier:['快速信使船','在各港之间赶送急件','顺风时以最快速度穿越海峡','沿海运信，航行要快']
}
// Independently phrased requests reserved for held-out ancestors. Keep
// purpose-only prompts distinct even after removing conversational prefixes.
const blindIntent={
  bridge:'两村之间有几座很低的石拱桥，静水上得来回渡人',
  shoal:'稻谷要赶在退水时从沙洲边上送回去',
  windless:'去山峡里巡查，那儿常年连树叶都吹不动',
  scout:'在主队前方打探敌情，发现动静马上折返',
  expedition:'给绘制远方海图的考察队安排一艘母船',
  cargo:'把几百箱瓷器和丝绸一趟送到海外去',
  escort:'这次要带货走海盗出没的航线，商队得有还手之力',
  frigate:'海军准备派艘快舰追上并拦截走私船',
  battle:'海军要把它排在第一线，跟敌方主力互射',
  battery:'风帆鼓不起来的时候也要能划到敌人旁边开火',
  parade:'王公贵族在庆典上乘坐它沿着两岸巡游',
  royal:'出征时王室会在这艘气派的主舰上发号施令',
  courier:'总督的急报要从海岛尽快送到本土港口'
}
function rigName(masts){
  if(!masts.length)return '全靠划桨'
  const kinds=[...new Set(masts.map(m=>m.sail.startsWith('square')?'横帆':forms[m.sail]))]
  if(kinds.length>1)return kinds.join('和')
  return kinds[0]==='横帆'&&masts.every(m=>m.sail===masts[0].sail)?forms[masts[0].sail]:kinds[0]
}
const clean=s=>s.replace(/，+/g,'，').replace(/，$/,'')
function format(clauses){
  // Only drop whole trailing clauses, never a numeral, ship name or negation.
  let text=''
  for(const part of clauses.filter(Boolean)){
    if(text.includes(part))continue
    const next=clean(text?text+'，'+part:part)
    if(next.length<=38)text=next
  }
  return text
}

// Describe the shared design envelope, not the variation noise. Rendered
// colours and actual mast forms are read from the recipe, not the ancestor.
export function captions({card,donor,plan:p,scenario,group,choose,blind}){
  const d=p.deck,h=p.hull,a=p.paint,m=p.rig.masts,n=m.length
  const cloth=colour(swatches,a.sail),trim=colour(rails,a.trim)
  const colourName=trim==='木'?'原木色':trim+'色'
  const edges=['素面','金边','菱纹','条纹']
  const sail=n?cloth+'色'+rigName(m):''
  const canvas=n?edges[a.border]+cloth+'帆':''
  const hull=colourName+'船身'
  const mast=rigs[n]
  const power=n?mast+rigName(m):'无桅划桨船'
  const bank=d.oars?d.oars+'对桨':''
  const artillery=['无炮','单层舷炮','双层火炮'][d.guns]
  const engine=d.oars?(n?'帆桨并用':'靠人力划桨'):'纯帆航行'
  const size=p.length<23?'小型':p.length<38?'中型':p.length<55?'大型':'巨型'
  const ratio=p.length/p.beam
  const breadth=ratio>5.25?'狭长':ratio>4.15?'修长':ratio>3.62?'适中':'宽阔'
  const dimensions='长约'+Math.round(p.length/5)*5+'米'
  const draught=h.draft<-43?'吃水浅':h.draft>42?'吃水深':''
  const bottom=h.rocker<-56&&h.round>30?'平底':h.round<-38?'尖底':h.round>0?'圆腹':''
  const shape=[breadth==='适中'?'':breadth,bottom].join('')||'中等宽度的'
  const stern=d.raised>=29?'高尾楼':d.raised?'低尾楼':'尾甲板平坦'
  const side=h.mid>34?'高舷':h.mid<-44?'低舷':''
  const prow=d.neck?'金天鹅艏饰':d.beak?names[d.beak]:h.bow>61?'船首上翘':h.entry<-45?'尖头':''
  const detail=d.lattice?'朱红格窗':d.decor===2?'鎏金雕花':d.shields?'舷边圆盾':d.thwarts?'横排桨座':d.cabin?['','拱顶舱','飞檐舱','遮阳篷'][d.cabin]:''
  const marking=a.emblem&&n?emblems[a.emblem]:''
  const equipment=[d.guns?artillery:'',bank].filter(Boolean).join('和')||'不装火炮'
  const A=card.name,B=donor?.name
  const role=missions[scenario]
  const alias=choose(card.aliases.filter(s=>/^[一-龥]+$/.test(s)))||A
  const intrinsic=group===0
  const purpose=intrinsic?card.use:role?.[0]
  const build=(...args)=>format([...args,hull,engine,stern])
  if(intrinsic){
    return [A,build('帮我造一艘'+alias,purpose,power),build('想看看'+A+'的样子',sail,bank),
      build(purpose+'用的'+shape+'木船',mast,sail,equipment,prow),
      build(A,side+shape+'船体',stern,canvas,marking)]
  }
  const features=[
    [mast,canvas,bank,d.guns?artillery:'',detail,shape+'船体',hull],
    [shape+'船体',power,hull,artillery,bank,detail],
    [mast,sail,equipment,prow,detail,marking],
    [engine,mast,hull,side,stern,artillery,canvas],
    [dimensions,draught,power,bank,canvas,stern,detail]
  ]
  let lead
  if(role){
    const name=/[船舰]$/.test(role[0])?role[0]:role[0]+'船'
    lead=[role[1],role[2],role[3],size+name,choose(['我想造一艘','做一条','帮我设计'])+name]
  }else if(donor){
    lead=['用'+A+'的船体配'+B+'的帆装','把'+B+'的帆移到'+A+'上',
      '融合'+A+'和'+B+'的设计',A+'的船身搭配'+power,size+shape+'混合风格帆船']
  }else if(group<=2){
    lead=[A,alias+'的造型','以'+A+'为原型',card.use+'用的'+size+'船','复原一艘'+A]
  }else if(scenario==='rig'){
    lead=['把'+A+'改成'+mast,'参考'+A+'的船体，改挂'+sail,
      shape+'船身配'+power,size+'帆船',hull+'的'+mast+'帆船']
  }else{
    const mod=group===3?'加宽船身增加载重':'瘦长尖首的快速版'
    lead=['按'+A+'改造，'+mod,'造一艘'+size+'木船',hull+'的'+shape+'木船',
      A+'的改型',mod]
  }
  const output=features.map((f,i)=>build(lead[i],...f))
  if(role){
    // Intent alone: expect a range of valid answers to this ambiguity.
    output[0]=choose(['帮我造艘船，','想要一艘船，','新船要能胜任这个任务，','请设计一条木船，','需要这样一艘船，','船主要用来做这件事，','这次的要求是，','这船有个用途，'])+choose(role.slice(1))
  }
  if(blind&&role){
    output[0]=blindIntent[scenario]
    const brief=['','我需要这样的船','造一艘符合要求的木船','这次帮我设计','希望做成这个样子']
    for(let i=1;i<5;i++)output[i]=format([brief[i],role[0],...features[i]])
  }
  if(blind&&['slim','wide'].includes(scenario)){
    output[1]=format(['想试试'+size+'的改型',...features[1]])
    output[4]=format([scenario==='slim'?'让艏部更尖一些，船身拉长以便提速':'多装些货，最好再宽一点',...features[4]])
  }
  return output
}
