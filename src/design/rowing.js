import {axes,clip} from './schema.js'

// Canonicalise only nautical uses. The editor keeps the original brief.
// Words such as 岩浆, 泥浆 and 浆果 are not equipment.
export function oarSpelling(raw){
  return raw.replace(/槳/g,'桨')
    .replace(/(?<![岩泥纸木豆糖砂灰血])浆(?=帆|船|艇|舰|手|叶|杆|划|动力)/g,'桨')
    .replace(/(划|船|帆|长|战|木制|摇|排|带|装|加|有|无|要|掉|除|对|根|支|把|副)\s*浆(?!果|液|糊)/g,'$1桨')
}

const digits='〇一二三四五六七八九'
function quantity(s){
  if(/^\d+$/.test(s))return Number(s)
  s=s.replace(/零/g,'〇').replace(/两/g,'二').replace(/单/g,'一').replace(/双/g,'二')
  if(!s.includes('十'))return digits.indexOf(s)
  const [a,b]=s.split('十')
  return (a?digits.indexOf(a):1)*10+(b?digits.indexOf(b):0)
}
const galley=/桨帆|帆桨|桨(?:战|快|划)?[船艇舰]|加[莱萊雷来](?:战|赛|賽|塞|瑟|斯|萨)?[船舰艦]|加利亚斯|三列桨|双列桨|\b(?:galley|galleys|galleass|galeass|galeazza|trireme|bireme|rowboat)s?\b/i
const rowing=/桨|划船|划艇|划手|摇橹|划水前进|人力划行|向后拨水|\b(?:oars?|oarsmen|oarsman|rowers?|rowing|oared)\b/i
const without=/(?:没有|不要|不装|不加|不带|不用|不配|不需要|不想要|去掉|拿掉|取消|移除|拆掉|拆除|撤掉|卸掉|禁止|别加|无|去除)(?:全部|所有|两侧|两舷|任何|成对|的|加装|安装|装|有|配|带|加|划|船|长|战|木制|侧)*桨|只(?:靠|用)风帆|纯风帆(?:动力|推进)|\b(?:no|without|remove)(?: any| all| the| long)? oars?\b/i

// Distinguish an explicit equipment instruction (including zero) from a
// suggested role. A purpose vote must never override "不要船桨".
export function oarRequest(raw,{literal=false}={}){
  const text=oarSpelling(raw.normalize('NFKC')).replace(/螺旋桨|桨叶螺旋桨/g,'')
  const s=text.replace(/\s+/g,'')
  if(without.test(s)||without.test(text))return {pairs:0}
  const type=!literal&&galley.test(text)
  if(!type&&!rowing.test(text))return {}
  const n=s.match(/(?:每[边侧舷]|[两双]舷各|左右各|[两双]侧各|各)?(\d+|[一二三四五六七八九]?十[一二三四五六七八九]?|[零〇一二两三四五六七八九单双])(对|副|根|支|把|只|柄|个)(?:木制|木质|长柄|长|船|战|侧|划|木)*桨/)
  const edit=s.match(/桨(?:的)?(?:数目|数量|对数)?(?:改成|调成|变成|改为|设为|换成|调整为|增至|减少到|改到|为|要|有|:)(\d+|[零〇一二两三四五六七八九十]+)(对|副|根|支|把|只|柄)?/)
  const en=text.match(/\b(\d+)\s*(pairs?(?: of)?)?\s*(?:long )?oars?\b/i)
  const side=s.match(/(?:每[边侧舷]|[两双]舷各|左右各|两侧各)(\d+|[零〇一二两三四五六七八九十]+)(根|支|把|柄)(?=$|[，,。;；])/)
  const match=n||edit||en||side
  let pairs
  if(match){
    const each=/每[边侧舷]|各|(?:each|per) side/i.test(text)
    const individual=en===match?!match[2]:/^[根支把只柄个]$/.test(match[2])
    pairs=quantity(match[1])/(individual&&!each?2:1)
  }
  return {requested:true,galley:type,pairs}
}

export const maxPairs=axes.deck.oars[1]
export function fittedPairs(plan,spacing=1.65){
  const {aft,fore}=plan.deck
  const room=Math.min(.845,.985-fore*.01)-Math.max(.146,aft*.01+.018)
  return clip(Math.round(plan.length*room/spacing),4,maxPairs)
}
