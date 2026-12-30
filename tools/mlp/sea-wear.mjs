import {stylePhrases} from '../../src/roles/mlp/style-input.js'

// Observations only. No game image, mesh, texture or inferred game statistics
// are training inputs. Numbers below are SailForge art direction in our units.
export const reference={
  title:'大航海时代：传说 · 幽灵来袭',
  event:'https://gvl.wasabii.com.tw/notice/noticeContent.aspx?K=47012&T=11',
  log:'https://note.com/cholchet/n/na13b2f6dc1bd',
  observations:[
    {view:'活动插画',url:'https://assets.st-note.com/img/1742385204-GuBe3f1yjvqo4Urh5nmwiXtE.png?width=1200',
     notes:'高翘的深色船壳，前伸的斜桅下有绿灯，舷侧透出绿光。横帆有大块缺口，帆脚垂下参差的碎布。'},
    {view:'海战实拍 · 幽靈艦隊先鋒',url:'https://assets.st-note.com/img/1742385418-jGMp3yxgabhUNRKZ8zPYdC1t.png?width=1200',
     notes:'深暗的船身，后部抬高，多桅分层横帆，帆缘残缺，船侧下方有局部绿光，未见成排长桨。'}
  ],
  limits:'活动名由公告确认。外观来自玩家记录。帆层、尾楼高度、破损和发光强度是原创训练目标，不能据此认定桅数、武装或不同难度共用模型。'
}

export function seaWear(styles){
  const rows=[],seen=new Set()
  const add=(split,text,labels)=>{
    const [phrase,...more]=stylePhrases(text)
    if(!phrase||more.length||seen.has(phrase))throw Error('Invalid training phrase '+text)
    seen.add(phrase)
    rows.push({split,text:phrase,labels})
  }
  const rig=(rise,tiers)=>({profile:'tall',rise,tiers})
  const rip=tatter=>({canvas:'torn',tatter})
  const lamp=ghostlight=>({light:'jade',ghostlight})
  const spectre=(tear,green,height,levels)=>({
    ...rip(tear),...lamp(green),...rig(height,levels),patina:'ashen'
  })
  const fleet=spectre(83,90,39,3)
  function group(labels,phrases,prefixes=['','我想要','主题是','换成']){
    for(const phrase of phrases.split('|')){
      const directive=/^(?:不|别|无|取消|去掉|没有|关掉|修好)|不要/.test(phrase)
      const variants=directive?['','请','希望','记得','这次']:prefixes
      for(const prefix of variants)add('train',prefix+phrase,labels)
    }
  }
  group(fleet,'幽灵船|幽靈船|幽灵舰队先锋|幽靈艦隊先鋒|幽灵来袭的幽灵船|大航海时代传说幽灵船|大航海时代：传说的幽灵船|大航海時代傳說的幽靈船|传说里的幽灵船|幽灵舰队|幽灵帆船|海上的鬼船|鬼船|亡灵战舰|亡灵帆船|幽灵战船|幽灵战舰|被诅咒的鬼船|幽灵船风格|像幽灵船一样|幽灵海盗船|幽灵船的感觉|幽灵船造型|幽灵船的样子')
  group(fleet,'ghost ship|phantom ship|haunted sailing ship|ghost fleet',['','a ','an old '])
  group(spectre(95,98,44,3.5),'只剩碎帆的幽灵巨舰|破败的亡灵旗舰|破烂的幽灵船|破损严重的鬼船|残帆飘荡的幽灵船|绿光透出船身的幽灵舰|被鬼火吞没的幽灵船|幽灵舰队的旗舰')
  group(spectre(61,72,30,2),'轻型幽灵船|小幽灵船|双桅鬼船|薄雾中的幽灵小船|幽灵快船|轻快的幽灵船|幽灵船先锋')
  group({...fleet,canvas:'intact',tatter:0},'帆完好的幽灵船|幽灵船不要破帆|不破帆的鬼船|船帆完整的幽灵船')
  group({...fleet,light:'off',ghostlight:0},'不发光的幽灵船|没有鬼火的鬼船|幽灵船不用绿光|不用发光的幽灵船')
  const modifiers=['','要有','我希望有','我想要','改成']
  group(rip(86),'破帆|破烂的帆|破损的船帆|撕裂的帆|残帆|破布条一样的帆|破碎黑帆|千疮百孔的帆|被炮火打烂的帆|帆布破破烂烂|帆面布满破洞|风暴撕碎的帆|破烂不堪的帆布|帆脚撕成碎布条|碎裂的横帆|破损的黑帆|残破的船帆|挂着破帆的商船',modifiers)
  group(rip(32),'略破的船帆|边缘磨损的帆布|船帆破一点|轻微撕裂的帆|帆布有些小洞|船帆有些裂口|有几处小破口的旧帆|帆布稍微有点破',modifiers)
  group({canvas:'intact'},'完整的帆|不要破帆|帆不要破|帆布完整|完好的帆|不要破损的帆|船帆不要破损|修好船帆|别撕破帆|不要残帆|无破损的帆|全新帆布|帆面保持完整|不要破洞|不要破损|帆不要破洞|不要破烂的帆|船帆完好无损',modifiers)
  group(lamp(92),'鬼火|绿光|幽绿色灯火|舷侧绿光|绿色火焰|发绿光的灯笼|幽绿的船灯|幽绿鬼火|船舷透出绿光|绿光从木板缝里透出来|船壳里冒出磷火|碧绿的鬼火|发光的绿灯|幽绿的舷窗|绿色的灯光|发绿光的窗户',modifiers)
  group(lamp(43),'微弱的绿光|一丝幽绿微光|暗淡的绿色船灯|一点点磷火|淡淡的鬼火|很弱的绿色灯光|几盏昏暗的绿灯',modifiers)
  group({light:'off'},'不要绿光|没有鬼火|不发光|不要鬼火|无绿光|不用绿灯|关掉绿光|去掉鬼火|不用幽光|不要绿色灯光|只有暖色灯火|普通暖灯|金黄的灯笼|别发绿光|不需要绿光|不要幽绿色的灯|取消鬼火',modifiers)
  group(rig(37,3),'高艉楼多层横帆大船|高舷多桅横帆船|艉楼高耸的远洋横帆船|高耸的船尾配三层横帆|高尾楼层叠方帆|高尾楼的三层横帆舰')
  group({},'不要幽灵船|不是幽灵船|不想要幽灵船|别做成幽灵船|不要幽灵船风格|不像幽灵船|不要鬼船|普通帆船|古老的战船|阴森|神秘|黑帆|黑帆海盗船|海盗船|深色的战舰|黑色船帆|老旧的船|沉船|废弃的船|绿色的帆|绿帆|深绿色船身|夜航灯|点灯|发光的船|夜晚|黑色|神秘冷峻|阴森的海盗船|黑檀木船身|老旧木船|船壳破损|破损的船体|破旧|蓝色灯光|银质装饰|皇家加莱船|霸气些|维京长船|红帆|普通商船|皇家战舰|三桅战斗盖伦|钢铁装甲|大航海时代传说|灯笼|明亮的舷窗|航海传说|夜间航行的帆船|白帆|奇幻帆船|鬼面纹章|船首骷髅|骷髅旗|青绿色涂装|幽暗的森林|破冰船|绿色的甲板')
  // Reserve entire paraphrases before incorporating broad V4 negatives.
  for(const [labels,list] of [
    [fleet,['大航海时代传说中的幽灵船','大航海時代：傳說裡的幽靈船','迷雾里驶出的幽灵船','挂黑帆的幽灵舰队','海上游荡的鬼船','诅咒之海的亡灵船']],
    [rip(86),['被狂风扯烂的船帆','帆上满是窟窿','悬着破布似的旧帆']],
    [lamp(92),['船舱里泛出幽绿色的光','窗户中燃着鬼火','挂着绿火灯笼']],
    [{canvas:'intact'},['留着完好的帆布','别把船帆搞破']],
    [{light:'off'},['去掉幽绿的光','不想看到鬼火']],
    [{},['黑帆的老海盗船','夜色中航行的商船','阴冷的黑色木船','旧船身配银色装饰','漆黑神秘的战舰','绿帆的冒险船','不要做成鬼船','阴森诡谲的气氛','绿色涂装的舰船','黄昏下的渔船']]
  ])for(const phrase of list)add('test',phrase,labels)
  for(const {text,split} of styles){
    if(split!=='train'||seen.has(text)||/幽灵|亡灵|诅咒|鬼船/.test(text))continue
    add('train',text,{})
  }
  return {reference,rows}
}
