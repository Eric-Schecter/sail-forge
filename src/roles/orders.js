// Parse only the owner's explicit geometry and paint directions. This path
// does not consult labels for ship classes or apply nationality presets.
import {parse,decodeRig} from '../design/brief.js'
import {oarSpelling,oarRequest} from '../design/rowing.js'
import {clip} from './schema.js'
import {ships} from './ship-catalog.js'
import {emblemCodes} from './design-fields.js'

export const countWords='零一二三四五'
export const swatches={白:'#fff3db',米:'#eedcba',金:'#edc25b',红:'#a82c25',绿:'#25634a',蓝:'#245682',黑:'#312f36',紫:'#753e67',灰:'#9d9c95',木:'#713f26'}
export {emblemCodes}
export const sailCodes={lateen:'角',gaff:'斜',lug:'硬',square:'横',bare:'裸'}
export const sailCode=s=>s?.startsWith('square')?'一二三四'[Number(s.at(-1))-1]:sailCodes[s]

const negative='(?:不带|无|不要|别加|没有|去掉|取消|移除|不设|不装|不需要|去除|禁止|no |without )'
const omitted=(s,term)=>new RegExp(negative+'(?:[\\u4e00-\\u9fa5]{0,4}|(?:the |any |a )?)(?:'+term+')','i').test(s)
// The renderer keeps exact colours. Mark the corresponding coarse colour
// as explicit as well so the live trace attributes it to the owner.
function colourFamily(name){
  if(!name)return
  const latin={black:'黑',white:'白',blue:'蓝',red:'红',green:'绿',ivory:'白',gold:'金',purple:'紫'}
  if(latin[name])return latin[name]
  const c=name.at(-1)
  return ({棕:'木',青:'绿',橙:'红',黄:'金',粉:'红'})[c]??c
}
// The original text still reaches the designer, catalogue and notebook.
// A name is not a mandatory fitting. Only use alias spellings to recognise
// vessel prefixes, without asking for the vessel's identity or class.
const prefixes=new Set(ships.flatMap(row=>row[2])
  .map(name=>name.match(/^([A-Z]{2,6})\s+\p{Lu}/u)?.[1]).filter(Boolean))
function directives(prompt){
  const s=prompt.normalize('NFKC').trim()
    .replace(/(?:船名(?=[:\s])|取名[为叫]?|命名为|名叫|名为|\b(?:called|named)\s+)\s*:?\s*(?:[「《“【"][^」》”】"\n]{1,56}[」》”】"]|[^,。;、\n]{1,32}?[号號]|[^,。;、\n]{1,56}?(?=[,。;、\n]|$|\s+with\b))/giu,',')
    .replace(/[「《“【"][^」》”】"\n]{1,55}[号號][」》”】"]/gu,',')
  // A name may run straight into the type or an instruction. Keep the
  // preceding qualification and the suffix. Do not strip quoted commands.
  const head=s.replace(/^(?:请)?(?:设计|建造|生成|打造|造|做|给我|我要)?(?:一个|一艘|一条|一款)?(?:类似|像|仿制|仿)?\s*/,'')
  const name=head.match(/^([^,。;、\n「《“【"]{1,32}?)[号號](?!旗|灯|弹|桅|牌|标|型)/u)
  if(name&&!/(?:第?[一二三四五六七八九十0-9]+|大|中|小|信)$/.test(name[1])){
    const left=name[1].match(/^.*[的船舰艦艇舶](?=.)/u)?.[0]??''
    const right=head.slice(name[0].length).replace(/^\s*\(\p{Lu}[\p{L}.'’ -]{1,48}\)/u,'')
    return left+','+right
  }
  const prefix=head.match(/^((?:[A-Za-z]\.?){2,6})\s+/)
  if(prefix&&prefixes.has(prefix[1].replaceAll('.','').toUpperCase())){
    const rest=head.slice(prefix[0].length)
    const title=rest.match(/^[\p{Script=Latin}.'’-]+(?:\s+(?!(?:With|Without|For|Using|Carrying|But|And)\b)(?:\p{Lu}[\p{Script=Latin}.'’-]*|of|de|the)){0,7}/u)
    if(title)return rest.slice(title[0].length)
  }
  return s
}
export function orders(prompt='',{inheritPaint=false}={}){
  const s=oarSpelling(directives(prompt)).toLowerCase()
    .replace(/(不要|没有|无|不带|不装|移除|去掉|取消|去除)(火炮|大炮|炮|划桨|船桨|桨)(?:和|与|及|、)(?=火炮|大炮|炮|划桨|船桨|桨)/g,'$1$2,$1')
    .replace(/(炮|桨)(?=但|有|保留|装|配|带|加|设)/g,'$1,')
  const e=parse(s,{literal:true,inheritPaint})
  const o=oarRequest(s,{literal:true})
  const fixed={}
  const cloth=colourFamily(e.clothName),paint=colourFamily(e.woodName)
  if(cloth)fixed.cloth=cloth==='木'?'米':cloth
  if(paint)fixed.paint=({米:'白',灰:'黑'})[paint]??paint
  if(e.length||e.size)fixed.size=e.length?(e.length<=24?'小':e.length<39?'中':e.length<54?'大':'巨'):({small:'小',large:'大',giant:'巨'})[e.size]
  if(e.width||e.length&&e.beam){
    const ratio=e.length/e.beam
    fixed.beam=Number.isFinite(ratio)?ratio>5.35?'细':ratio>4.18?'窄':ratio>3.26?'中':'宽':e.width==='slim'?'细':'宽'
  }
  if(/平底|flat[- ]bottom/.test(s))fixed.bottom='平'
  if(/圆底|round[- ]bottom/.test(s))fixed.bottom='圆'
  if(/尖底|v形底|v[- ]bottom/.test(s))fixed.bottom='尖'
  if(/浅吃水|浅水|浅滩|shallow dra(?:ugh|f)t/.test(s))fixed.depth='浅'
  if(/深吃水|深龙骨|deep (?:keel|dra(?:ugh|f)t)/.test(s))fixed.depth='深'
  if(/最宽.{0,3}靠前|重心前移/.test(s))fixed.balance='前'
  if(/最宽.{0,3}靠后|重心后移/.test(s))fixed.balance='后'
  if(/内倾船舷|舷.{0,4}内收|tumblehome/.test(s))fixed.tumble='收'
  if(/外张船舷|舷.{0,4}外展|flared sides/.test(s))fixed.tumble='张'
  if(/桅距.{0,3}(?:紧|小)|桅杆.{0,3}靠拢/.test(s))fixed.spread='挤'
  if(/桅距.{0,3}(?:开|大)|桅杆.{0,3}分散/.test(s))fixed.spread='开'
  if(/桅.{0,4}前倾|前倾桅/.test(s))fixed.tilt='前'
  if(/桅.{0,4}后倾|后倾桅/.test(s))fixed.tilt='后'
  if(/直立桅|垂直桅/.test(s))fixed.tilt='直'
  if(/尖船[头首]|尖[艏头]|尖锐|pointed (?:bow|prow)/.test(s))fixed.stem='尖'
  if(/圆[头艏]|钝[头艏]|round(?:ed)? bow/.test(s))fixed.stem='圆'
  if(/翘[头首艏]|上翘|高翘|高[耸挑]?(?:的)?船[头首]|upturned|upswept/.test(s))fixed.stem='翘'
  if(/高[干]?舷|高船舷|高舷墙/.test(s))fixed.free='高'
  if(/低[干]?舷|低船舷|贴水|低矮船身/.test(s))fixed.free='低'
  if(/尖尾|窄尾|收尾|两头尖|首尾对称|首尾高翘|两头翘|double[- ]ended/.test(s))fixed.transom='尖'
  if(/方尾|宽尾|平[直]尾板|square stern/.test(s))fixed.transom='方'
  if(e.aft)fixed.stern={none:'平',low:'低',high:'高'}[e.aft]
  if(e.fore!==undefined)fixed.fore=e.fore?'高':'平'
  if(/高耸.{0,3}尾楼|堡垒般的船尾|巨型尾楼/.test(s))fixed.stern='峻'
  if(/华盖|顶篷|遮阳篷|船篷|canopy/.test(s))fixed.house='篷'
  if(/拱顶|圆顶舱|domed/.test(s))fixed.house='拱'
  if(/飞檐|楼阁|宝塔|pagoda/.test(s))fixed.house='塔'
  if(/露天|平甲板/.test(s)||omitted(s,'舱|尾楼|华盖|cabin'))fixed.house='露'
  if(e.guns!==undefined)fixed.guns='无单双'[clip(e.guns,0,2)]
  if(/(?:有|保留|装上|带|配备|装|配|设|加)(?:一层)?炮/.test(s)&&e.guns==null)fixed.guns='单'
  if(o.pairs===0)fixed.oars='无'
  else if(o.requested)fixed.oars=(o.pairs>16||/密集|成排|成列|长桨阵|多排|重型|厚重/.test(s))?'密':'有'
  if(o.pairs!==0&&/桨廊|封闭桨|炮桨分层/.test(s))fixed.oars='密'
  if(/盾列|圆盾|盾牌挂|挂.{0,4}盾牌|shields/.test(s))fixed.shields='有'
  if(omitted(s,'圆盾|盾牌|shields'))fixed.shields='无'
  if(e.masts!=null)fixed.count=countWords[clip(e.masts,0,5)]
  if(/高桅|高耸的桅|桅杆高|高帆/.test(s))fixed.height='高'
  if(/短桅|矮桅|低桅|低帆/.test(s))fixed.height='矮'
  if(/宽帆|阔帆|巨帆|巨大的帆/.test(s))fixed.span='阔'
  if(/窄帆|小帆面/.test(s))fixed.span='窄'
  if(e.jib!=null)fixed.jib='无单双'[e.jib]
  if(e.beak!=null)fixed.beak='短卷鹰龙神'[e.beak]
  if(/龙首|龙头|dragon(?:head|[- ]head|[- ]prow)/.test(s))fixed.beak='龙'
  if(/胜利女神|女神像|有翼雕像|winged victory/.test(s))fixed.beak='神'
  if(omitted(s,'船头雕像|船首像|艏像|figurehead'))fixed.beak='短'
  if(/冲角|撞角|撞锤|撞杆|ramming bow|battering ram/.test(s))fixed.spur=/长|突出/.test(s)?'长':'短'
  if(omitted(s,'冲角|撞角|撞锤|撞杆|ram'))fixed.spur='无'
  if(e.decor!=null)fixed.detail='简雅繁'[e.decor]
  if(/浮雕|雕刻|鎏金|精雕|华丽|gilded|carvings/.test(s))fixed.detail='繁'
  if(omitted(s,'装饰|雕刻|浮雕|carvings'))fixed.detail='简'
  if(e.emblem!=null)fixed.symbol=emblemCodes[e.emblem]
  if(/新月|弯月|月牙|crescent/.test(s))fixed.symbol='弦'
  if(/皇家纹章|王冠|王室纹章|皇室纹章|皇家徽|\bcrowns?\b|coat of arms/.test(s))fixed.symbol='冠'
  if(/双翼|飞翼/.test(s))fixed.symbol='翼'
  if(/盾徽|盾形图案/.test(s)&&!fixed.symbol)fixed.symbol='盾'
  if(/花徽|百合花/.test(s))fixed.symbol='花'
  if(/锚印|商会徽/.test(s))fixed.symbol='锚'
  if(/纯色|素帆|空白帆|plain sails?/.test(s)||omitted(s,'图案|纹章|徽|新月|月牙|emblem'))fixed.symbol='素'
  if(/条纹|条帆|striped/.test(s))fixed.edge='条'
  const stripe=s.match(/([红白蓝绿黑米金紫灰])(?:色?[与和、])?([红白蓝绿黑米金紫灰])色?(?:相间|交替)?(?:的)?(?:条纹|条帆|相间帆)/)
  if(stripe){
    e.cloth=swatches[stripe[1]];e.stripe=swatches[stripe[2]]
    fixed.cloth=stripe[1];fixed.edge='条'
  }
  if(/菱纹|菱形/.test(s))fixed.edge='菱'
  if(/金边|饰边|滚边/.test(s))fixed.edge='线'
  if(/纯色帆|素帆|无饰边/.test(s))fixed.edge='素'
  if(/无尾楼|平甲板|无尾窗|无尾廊/.test(s))fixed.lights='无'
  if(/单层尾窗|单层尾廊/.test(s))fixed.lights='单'
  if(/双层尾窗|两层尾廊|双层尾廊/.test(s))fixed.lights='双'
  if(/无外廊|无阳台|无尾廊/.test(s))fixed.walk='无'
  if(/大阳台|宽外廊|挑廊/.test(s))fixed.walk='深'
  if(/双塔|高挑两翼/.test(s))fixed.wings='耸'
  if(/平顶尾廊|平尾冠/.test(s)){fixed.crest='低';fixed.wings='平'}
  if(/无尾灯|无灯|不要灯/.test(s))fixed.lamps='无'
  if(/三盏|三灯/.test(s))fixed.lamps='三'
  if(/冒险|探险|勘探艇|勘察艇|探测|\b(?:explor\w*|scouts?)\b/.test(s))fixed.use='探'
  if(/货船|商船|贸易|商用|运货|\b(?:cargo|merchants?|traders?)\b/.test(s))fixed.use='贸'
  if(/战船|战舰|炮舰|战斗|军舰|warship|battleship/.test(s))fixed.use='战'
  if(/只要船体|空甲板|无甲板装备/.test(s))fixed.use='空'
  const individual=/前桅|主桅|后桅|尾桅|中桅|艏桅|第[一二三四五1-5]桅/.test(s)
  const direction=(i,total)=>{
    const tags=['第'+(i+1)+'桅','第'+countWords[i+1]+'桅']
    if(i===0)tags.push('后桅','尾桅')
    if(i===total-1)tags.push('艏桅','前桅')
    if(i===Math.floor((total-1)/2))tags.push('中桅','主桅')
    return s.match(new RegExp('(?:'+tags.join('|')+')([^，,、。；;前后尾主中艏]{0,15})'))?.[1]
  }
  const tiers=(i,n)=>{
    const layers=individual?parse(direction(i,n)??'',{literal:true}).tiers:e.tiers
    return '一二三四'[layers-1]
  }
  const rig=(i,total)=>{
    if(individual)return sailCodes[decodeRig(direction(i,total)??'',{literal:true})]
    if(e.sail==='mixed')return !i&&total>1?'角':'横'
    return sailCodes[e.sail]
  }
  return {fixed,e,o,s,rig,tiers}
}
