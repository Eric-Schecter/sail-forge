import {random} from '../../src/mesh.js'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {stylePhrases} from '../../src/roles/mlp/style-input.js'
import {compositionClasses,compositionReg,compositionRevision,identityContext} from '../../src/roles/mlp/composition-input.js'

// Cross individual intents, rather than labeling whole ships by name.
// Reserve complete hulls and the requested *pair* of phrases for evaluation.
const held=['royal-galley','ottoman-galleass','longship','galleon','galliot','fluyt','lorcha','bird-junk','round-caravel','skipjack','skuldelev-6']
const tones={
  spectral:'幽灵|亡灵|幽靈|幽灵船|幽靈船|亡灵船|幽灵风格|鬼船|幽灵战舰|诅咒鬼船|鬼魅般的幽灵船|幽灵舰队|海上幽灵|鬼船造型|残破的幽灵船|幽灵化|幽灵船的样子|亡灵战舰|幽灵舰|被诅咒的幽灵船|海上的鬼船|来自冥界的幽灵|海上亡灵|幽灵船风格|ghost ship',
  grim:'阴森|神秘冷峻|冷酷肃杀|黑暗风格|暗黑|诡秘|神秘幽暗|暗夜刺客|阴郁冷峻|阴森诡异',
  regal:'华丽|皇家风格|奢华的王室旗舰|王室气派|像皇家旗舰|皇家仪仗|富丽堂皇|皇家|华贵|尊贵的旗舰',
  mighty:'霸气些|威武|威猛|气势磅礴|威严|霸气|有威慑力|压迫感|凶猛|坚不可摧',
  light:'轻快|轻盈|飘逸灵动|速度极快|在风中飞驰|迅捷|灵巧|灵活轻巧',
  keep:'朴素|不要幽灵船|普通商船|古老战舰|黑色船帆|破帆|绿帆|绿色船灯|绿色船壳|黑帆海盗船|三桅|夜航|幽暗|铁炮|老船|隐蔽|加两门火炮|甲板不变|船桨保留|有桨|双桅|红帆|银质装饰|不要鬼船|不想要幽灵效果|无炮|深色船身|破旧的船体|挂着黑帆|鬼火|保持风格|不是幽灵船|风格不变|拒绝幽灵化'
}
const surfaces={
  steel:'钢铁装甲|钢制船壳|钢板包覆|钢甲|精钢外壳|钢铁护甲|钢质船体|钢铁铠甲|铆接钢板|钢壳|钢板护体',
  iron:'铁甲|生铁外壳|锻铁护板|铸铁船身|包铁|铁皮船|铁制装甲|黑铁外甲',
  copper:'船底包铜|铜皮船底|包铜|贴铜皮|船底包上铜板|铜皮防蛀|铜片包覆水下船体',
  wood:'木质船身|不要装甲|木头船壳|不要钢甲|全木船体|去掉铁甲|保留木壳|不用钢铁装甲',
  keep:'银饰|长桨不变|黑帆|保留帆装|挂旗|破帆|无炮|双桅|青铜装饰|皇家纹章|不带纹章|保留纹章|纯色帆|保持原来的外形|低舷|普通船灯|不要绿光|帆布完整|阴暗|旧一些|'
}
export function compositionData(){
  const rand=random(16277),pick=a=>a[Math.floor(a.length*rand())]
  const ships=cards.filter(c=>!held.includes(c.id))
  const rows=[],seen=new Set()
  const phrases=s=>s.split('|')
  // Teach the head that a coat of arms can belong to different hulls.
  // Counterfactual liveries are supervision, never extra catalogue entries.
  const coats=[null,null,{emblem:0,border:0},{emblem:7,border:1},{emblem:8,border:2},{emblem:9,border:1},{emblem:3,border:1}]
  function example(text,mood,shell,variant){
    const parts=stylePhrases(text)
    if(!parts.length||parts.includes('幽灵船')&&parts.includes('钢铁装甲'))return
    const card=pick(ships),p=card.baseline
    const paint=variant?{...p.paint,...variant}:p.paint
    const context=identityContext({...p,paint})
    const id=JSON.stringify([parts.slice().sort(),context])
    if(seen.has(id))return
    seen.add(id)
    const labels={mood,shell}
    const plain=/不带纹章|纯色帆|去掉纹章|不要图案|素帆/.test(text)
    const court=paint.emblem===7||paint.emblem===8
    labels.device=plain?'plain':mood==='keep'?'keep':court?'court':paint.emblem?'house':'keep'
    if(mood==='spectral'){
      labels.tatter=82+6*context[8]+3*context[4]
      labels.ghostlight=86+5*context[3]+4*context[4]
    }
    const steel=shell==='steel',iron=shell==='iron'
    if(steel||iron||shell==='copper'){
      const [coverage,thickness]=steel?[87,68]:iron?[81,59]:[61,18]
      // Fit plating to the amount of exposed side and leave working clearance
      // for raised oar banks. Finish depends on mood as well as material.
      labels.coverage=coverage+5*context[5]-4*context[4]+(mood==='mighty'?5:0)
      labels.thickness=thickness+8*context[5]-7*context[4]+(mood==='mighty'?10:0)
      labels.shine=(steel?64:iron?41:55)+(mood==='regal'?17:mood==='spectral'?-17:0)
    }
    rows.push({card:card.id,parts,context,labels})
  }
  for(const [mood,family] of Object.entries(tones))for(const tone of phrases(family)){
    for(const coat of coats)example(tone,mood,'keep',coat)
    for(const [shell,materials] of Object.entries(surfaces)){
      for(let i=0;i<(mood==='spectral'?6:3);i++){
        const mat=pick(phrases(materials))
        if(!mat||tone==='幽灵船'&&mat==='钢铁装甲')continue
        const words=i%2?[mat,tone]:[tone,mat]
        const joint=i<2?'，':pick(['','配上','的','搭配','，'])
        const text=words.join(joint)
        for(let n=0;n<3;n++)example(text,mood,shell,pick(coats))
      }
    }
  }
  for(const [shell,materials] of Object.entries(surfaces)){
    for(const mat of phrases(materials))for(const coat of coats)example(mat,'keep',shell,coat)
  }
  return {features:compositionRevision,classes:compositionClasses,reg:compositionReg,held,rows}
}
