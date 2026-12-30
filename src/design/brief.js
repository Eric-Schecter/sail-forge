import learned from './brief-weights.js'
import {clip} from './schema.js'
const bytes=Uint8Array.from(atob(learned.values),c=>c.charCodeAt(0))
const W=new DataView(bytes.buffer)
const dictionary=new Map(learned.vocab.map((word,i)=>[word,i]))
function tokens(s){
  const set=new Set()
  for(const piece of s.toLowerCase().match(/[a-z]+|[一-鿿]+/g)||[]){
    if(/^[a-z]/.test(piece)){set.add(piece);continue}
    for(let n=1;n<=3;n++)for(let i=0;i<=piece.length-n;i++)set.add(piece.slice(i,i+n))
  }
  return set
}
export function inferBrief(s){
  const a=learned.keys.map(()=>0)
  for(const key of tokens(s)){
    const i=dictionary.get(key)
    if(i===undefined)continue
    const k=key.length===1?.52:key.length===2?1.2:1
    for(let j=0;j<a.length;j++)a[j]+=k*W.getInt16((i*a.length+j)*2,true)/1024
  }
  return Object.fromEntries(learned.keys.map((k,i)=>[k,clip(a[i],-1,1)]))
}
const number=s=>+s||({〇:0,零:0,一:1,单:1,独:1,双:2,两:2,二:2,三:3,四:4,五:5,六:6})[s]
const colors={
  米白:'#ffeac3',奶白:'#fff1d5',象牙白:'#fff3da',雪白:'#ffffff',米黄:'#f4da9f',
  深红:'#9f302a',酒红:'#872733',朱红:'#cf4128',暗红:'#853127',火红:'#dd3c1e',
  深蓝:'#193454',藏蓝:'#243962',海蓝:'#28618a',天蓝:'#80c6df',靛蓝:'#263f76',宝蓝:'#234bbc',
  深绿:'#21584c',翠绿:'#289274',墨绿:'#164039',松石绿:'#247167',碧绿:'#209e82',青绿:'#1b7872',
  乌黑:'#241f27',纯黑:'#242128',暗紫:'#513465',深紫:'#532961',
  原木:'#ac6737',木:'#a46735',米:'#ffe7b5',白:'#fff7e9',黑:'#292535',红:'#c5382c',蓝:'#346299',
  黄:'#efb536',金:'#f1b951',灰:'#88868b',绿:'#3c835d',紫:'#804994',青:'#24777f',橙:'#e16a25',粉:'#ed9f99',棕:'#8f502c',
  black:'#292535',white:'#fff7e9',blue:'#346299',red:'#c5382c',green:'#3c835d',ivory:'#fff3da',gold:'#f1b951',purple:'#804994'
}
const color='('+Object.keys(colors).sort((a,b)=>b.length-a.length).join('|')+')'
export function namedPaint(text){
  const literal=text.match(/#[0-9a-f]{6}\b/i)
  if(literal)return {name:literal[0],value:literal[0].toLowerCase()}
  const name=text.replace(/米(?!色|白|黄)|(?<!原)木(?!色)/g,'').match(new RegExp(color))?.[1]
  if(name)return {name,value:colors[name]}
}
function targetName(s,noun){
  const before=s.match(new RegExp(color+'(?:色|的|色的|大|\\s){0,3}(?:三角|斜桁|方形|方|纵|横|梯形|硬|船)?(?:'+noun+')'))
  const after=s.match(new RegExp('(?:'+noun+')(?:布|的|颜色|都|全部|统一|用|换|刷|涂|喷|调整|改|成|为|是|要|呈|：|:|\\s){0,8}'+color))
  return (before||after)?.[1]
}
const targetColor=(s,noun)=>colors[targetName(s,noun)]
const salePattern=/三角(?:形)?帆|斜帆|拉丁帆|lateen|triang[ul]|硬帆|中式|中国帆|竹帆|戎克|福船|junk|混合帆|混搭|纵横帆|横纵帆|方形帆|方帆|横帆|直帆|square|斜桁|纵帆|梯形帆|gaff|schooner|裸桅|无帆|收帆|不挂帆|不要帆|没有帆/
export function decodeRig(s,{literal=false}={}){
  const word=s.match(literal?/三角(?:形)?帆|斜帆|拉丁帆|lateen|triang[ul]|硬帆|竹帆|混合帆|混搭|纵横帆|横纵帆|方形帆|方帆|横帆|直帆|square[- ](?:sail|rig)|斜桁|纵帆|梯形帆|gaff|裸桅|无帆|收帆|不挂帆|不要帆|没有帆/:salePattern)?.[0]
  if(!word)return
  if(/三角|斜帆|拉丁|lateen|triang/.test(word))return 'lateen'
  if(/硬|中式|中国|竹|戎克|福船|junk/.test(word))return 'lug'
  if(/混|纵横|横纵/.test(word))return 'mixed'
  if(/方|横|直|square/.test(word))return 'square'
  if(/裸|无帆|收帆|不|没有/.test(word))return 'bare'
  return 'gaff'
}
export function parse(s='',options={}){
  const tens='零一二三四五六七八九'
  s=s.normalize('NFKC').toLowerCase()
    .replace(/([一二三四五六七八九]?)十([一二三四五六七八九]?)(?=米|对|副|门|根|艘|支|层|排|桅|点|$)/g,(_,a,b)=>String((a?tens.indexOf(a):1)*10+(b?tens.indexOf(b):0)))
    .replace(/([零一二三四五六七八九两])(?=点|米|对|门)/g,(_,d)=>String(number(d)??tens.indexOf(d)))
    .replace(/(\d+)点(\d+)/g,'$1.$2')
    .replace(/[ ,]*(\d+)\s*(?:米|m)\s*[x×*]\s*(\d+(?:\.\d+)?)/g,'长$1米宽$2米')
  const out={}
  const first=patterns=>patterns.map(r=>s.match(r)?.[1]).find(Boolean)
  const pair=s.match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/)
  const named=s.match(/(?:船长|全长|长度|长)\s*(?:为|是|约|:|达)?\s*(\d+(?:\.\d+)?)\s*(?:米|m)?[\s、,，;；]*(?:船宽|最大宽度|宽度|宽)\s*(?:为|是|约|:|达)?\s*(\d+(?:\.\d+)?)/)
  const length=pair?.[1]||named?.[1]||first([/(\d+(?:\.\d+)?)\s*(?:米长|m\s*long)/,/(?:船长|全长|长度|长|length)\s*(?:约|为|是|:|达)?\s*(\d+(?:\.\d+)?)/,/(?<!宽)(?<![.\d])(\d{2}(?:\.\d+)?)\s*(?:米|m\b)/])
  const beam=pair?.[2]||named?.[2]||first([/(\d+(?:\.\d+)?)\s*(?:米宽|m\s*wide)/,/(?:宽度|宽|beam)\s*(?:约|为|是|:)?\s*(\d+(?:\.\d+)?)/])
  if(length)out.length=+length
  if(beam)out.beam=+beam
  const mast=first([/([单独双一二两三四五六1-9])\s*(?:根|座|支|个|面|根高大|根高)?\s*(?:主|大|高)?桅/,/桅杆(?:数量)?(?:改成|换成|改为|只留|保留|增加到|增至|减少到|减为|要|有|为|是|:)?\s*([一二两三四五1-9])/,/([1-9])[- ]masts?/])
  const english=s.match(/(one|two|three|four|five)[- ]mast/)
  if(/无桅|不要桅|没有桅|不装桅|只[要留有]船体|零桅|(?:^|[^0-9])0\s*(?:根)?桅|bare hull|mastless/.test(s))out.masts=0
  else if(mast)out.masts=number(mast)
  else if(english)out.masts=['','one','two','three','four','five'].indexOf(english[1])
  const tier=first([/([一单双二两三四1-4])层(?:横|方|主|正)?帆/])
  if(tier)out.tiers=number(tier)
  const guns=first([/([一双单两二三1-3])(?:层|排|列)(?:重|大|火|船|侧舷|甲板|舷)?炮/])
  if(/(无|非|免|没|不|别|去掉|移除|取消|禁止|撤掉|拆掉|卸下|零|0)[^。，,；;]{0,5}(炮|武装|武器|火力)|民用|和平|\bunarmed\b|without (?:guns|cannon)|no (?:gun|cannon)/.test(s))out.guns=0
  else if(guns)out.guns=number(guns)
  else if(/满炮|重火力|重炮|重装(?!甲)|重武装/.test(s))out.guns=2
  else if(/装炮|带炮|大炮|火炮|配炮|炮列|炮舰|武装商船|\b(?:cannons?|armed)\b/.test(s))out.guns=1
  const ports=first([/(?:每舷|每侧|每排|每边|一侧)\s*(\d+)\s*(?:门|座|个)?炮/])
  if(ports){out.ports=+ports;out.guns??=1}
  if(!options.literal){
    if(/卡拉维|caravel/.test(s))out.type='caravel'
    if(/盖伦|加莱昂|galleon/.test(s))out.type='galleon'
    if(/荷兰|笛型|弗吕特|fluyt/.test(s))out.type='fluyt'
  }
  const sail=decodeRig(s,options)
  if(sail)out.sail=sail
  if(/无尾楼|不要尾楼|平甲板|平尾|平坦甲板|没有尾楼|平齐|flush deck/.test(s))out.aft='none'
  else if(/低矮.{0,2}尾|低[矮平]?尾|(?:船尾|尾楼|尾部|后楼).{0,3}(低|矮|平)|low stern/.test(s))out.aft='low'
  else if(/高[耸大]?的?尾|(?:船尾|尾楼|后楼|尾部).{0,5}(高|宫殿|城堡)|高船尾|high stern/.test(s))out.aft='high'
  if(/无艏楼|无首楼|平甲板|不要艏楼/.test(s))out.fore=0
  if(/高艏|高首|高船头|船头.{0,4}高|艏楼.{0,4}高/.test(s))out.fore=1
  if(/狭长|细长|窄身|修长|纤长|极窄|瘦长|细窄|收窄|变窄|更窄|改窄|\b(?:slender|narrow|sleek)(?:er|est)?\b/.test(s))out.width='slim'
  else if(/宽大|宽体|肥厚|宽胖|宽阔|敦实|宽身|大肚|腹大|胖|船舱要大|宽圆|极宽|加宽|变宽|更宽|改宽|\b(?:wider?|widest|broad(?:er|est)?)\b/.test(s))out.width='wide'
  if(/小型|微型|很小|小艇|迷你|小船|\b(?:tiny|small(?:er|est)?)\b/.test(s))out.size='small'
  else if(/超大|巨型|巨大|庞大|巨舰|\b(?:huge|giant)\b/.test(s))out.size='giant'
  else if(/大型|大船|\b(?:large|larger|largest)\b/.test(s))out.size='large'
  if(/无装饰|不要装饰|朴素|简陋|简洁|极简|plain|simple/.test(s))out.decor=0
  else if(/华丽|镀金|金色宫殿|鎏金|豪华|奢华|雕花|金碧辉煌|ornate|gilded/.test(s))out.decor=2
  if(/无旗|不.{0,2}旗|没有旗/.test(s))out.flags=0
  if(/无头帆|无艏帆|无前帆|不要头帆|去掉头帆/.test(s))out.jib=0
  else if(/双头帆|双艏帆|两面头帆/.test(s))out.jib=2
  else if(/头帆|艏帆|jib/.test(s))out.jib=1
  if(/纯色|素帆|无图案|空白|无徽|不.*徽/.test(s)||!options.inheritPaint&&/白帆|黑帆/.test(s))out.emblem=0
  if(/罗盘|星徽|指南针|十字|徽章|徽记/.test(s))out.emblem=1
  if(/太阳|日轮|日辉|旭日/.test(s))out.emblem=2
  if(/(?:无|没有|不[要带挂加]?|去掉|清除|取消|移除).{0,3}(?:徽记|徽章|纹章|罗盘|图案|日轮|太阳)/.test(s))out.emblem=0
  if(/金鸟|飞鸟|海鸟|雄鹰|鹰首|凤凰|海鸥|鸟首/.test(s))out.beak=2
  if(/无船首像|不要船首像/.test(s))out.beak=0
  const clothName=targetName(s,'帆布|风帆|船帆|素帆|拉丁帆|拉丁三角帆|帆|sails?')
  const woodName=targetName(s,'船壳|船身|船体|船板|hull')
  const sailColor=colors[clothName],wood=colors[woodName]
  const trim=targetColor(s,'舷墙|舷侧|船舷|舷')||wood
  if(options.literal&&clothName)out.clothName=clothName
  if(options.literal&&woodName)out.woodName=woodName
  const ink=targetColor(s,'旗帜|旗|flag')
  if(sailColor)out.cloth=sailColor
  if(trim)out.trim=trim
  if(wood)out.wood=wood
  if(ink)out.ink=ink
  if(/金边|金色雕花|金色装饰|镶金|镀金/.test(s))out.gilt='#ffce63'
  if(/银边|银色装饰|银色雕花|镶银/.test(s))out.gilt='#dfedfc'
  return out
}
