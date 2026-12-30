import {namedPaint} from '../../design/brief.js'
import {oarRequest} from '../../design/rowing.js'
import {orders,swatches} from '../orders.js'
import {setOars,setGuns} from './retarget.js'

// The general designer sees one new ship. In an edit, a mention may instead
// describe a prior state or a part the owner explicitly wants to keep.
const clauses=s=>s.split(/[，,。；;！!\n]|但是|不过|同时|然后/).map(t=>t.trim()).filter(Boolean)
const remove='(?:拆|撤|卸|去掉|移除|取消|拿走|摘掉|清空|去除)'
const secure='(?:保留|保住|保持|别动|不要动|别改|不要改|不改变|不拆|别拆|别卸|不要卸|维持)'
const unchanged='(?:照旧|别动|别改|不变|不动|不改|保留|留着|保持原样|维持原样|不用搬|不要动|别拆|不要拆|别卸|不要卸)'
function intent(parts,noun){
  const re=pattern=>new RegExp(pattern,'u')
  const lock=re(secure+'(?:原来|原先|原有|现有|原本|所有|全部|的|这|整排|原|旧|住|两侧|两舷)*'+noun+
    '|'+noun+'(?:的|都|也|还|就|要|先|暂时|仍然|位置|数量|颜色|原样|请)*'+unchanged)
  const drop=re('(?<!不|别|不用|不要)'+remove+'[^炮桨]{0,8}'+noun+
    '|'+noun+'(?:都|全部|全|也|给我|统统|直接|要|请)*'+remove+
    '|'+noun+'(?:一[门支根对把])?(?:都|也)?(?:不要|别留|不留)')
  for(const s of parts){
    if(lock.test(s))return 'lock'
    if(drop.test(s))return 'drop'
  }
}
const guns='(?:舷炮|火炮|舰炮|大炮|炮|武装|武器)'
const oars='(?:划桨|长桨|船桨|桨(?!手))'

export function editOrders(text,original){
  // Black or white is a dye request on a named hull. Plain cloth and
  // removing the badge remain separate, explicit orders.
  const cmd=orders(text,{inheritPaint:true})
  const {fixed:f,s,e,o}=cmd
  const parts=clauses(s)
  // A relative change is measured against the retrieved ship, not against
  // a prediction that might already include that change.
  const delta=s.match(/(增添|增加|添|加|减掉|减少|减去|拆掉|去掉|移除)\s*([一二两三四五1-5])(?:根|支|座)?桅/)
  if(delta){
    const n=Number(delta[2])||'零一二三四五'.indexOf(delta[2].replace('两','二'))
    const sign=/^(?:增|添|加)/.test(delta[1])?1:-1
    e.masts=Math.min(5,Math.max(0,original.rig.masts.length+sign*n))
  }
  const gun=intent(parts,guns),oar=intent(parts,oars)
  if(gun==='drop')f.guns='无'
  if(oar==='drop'){
    f.oars='无'
    o.pairs=0
  }else if(s.includes('桨')){
    // An explicit per-side count outranks the number of crew members.
    const side=parts.find(t=>/(?:每[边侧舷]|[两双][侧舷]各|左右各)\s*[\d零一二两三四五六七八九十]+\s*[根支把柄]/.test(t))
    if(side){
      const n=oarRequest(side.includes('桨')?side:side+'桨',{literal:true}).pairs
      if(n!=null){o.pairs=n;f.oars=n>16?'密':'有'}
    }else if(/桨手/.test(s)&&o.pairs!=null){
      o.pairs=oarRequest(s.replace(/桨手/g,'人'),{literal:true}).pairs
    }
  }
  // Prefer the target of a dyeing verb over the colour being replaced.
  let fabric=false
  for(const part of parts){
    if(/帆/.test(part))fabric=true
    if(/船身|船体|舷板|船壳|甲板|船舷|桅杆|条纹/.test(part))fabric=false
    if(!fabric)continue
    const dye=part.match(/(?:染|刷|涂|改|换)(?:成|为|作|上)([^船桅炮桨]{1,10})/)
    const paint=dye&&namedPaint(dye[1])
    if(paint&&!e.stripe){
      f.cloth=paint.name
      e.cloth=swatches[paint.name]??paint.value
      e.clothName=paint.name
    }
  }
  // Locks are local to their object. Never roll back an entire ship just
  // because one part stays unchanged. Keep coupled fitting fields together.
  cmd.restore=(p,base)=>{
    const d=p.deck,b=base.deck
    if(gun==='lock'){
      setGuns(p,b.guns)
      d.battery=b.battery
      if(b.outfit==='war'&&!f.use)d.outfit=b.outfit
    }
    if(oar==='lock'&&d.oars!==b.oars)setOars(p,b.oars)
    if(intent(parts,'(?:货物|货舱|货垛|载货装备)')==='lock'){
      d.cargo=b.cargo
      if(!f.use)d.outfit=b.outfit
    }
    if(intent(parts,'(?:桅帆|帆装)')==='lock')p.rig=structuredClone(base.rig)
    if(intent(parts,'(?:帆色|帆布颜色)')==='lock')p.paint.sail=base.paint.sail
    if(intent(parts,'(?:纹章|盾徽|徽章)')==='lock')p.paint.emblem=base.paint.emblem
    if(intent(parts,'(?:船长|长度)')==='lock')p.length=base.length
    if(intent(parts,'(?:船宽|宽度)')==='lock')p.beam=base.beam
  }
  return cmd
}
