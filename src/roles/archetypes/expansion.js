// Append new editions after the original cards to keep the existing index order.
export default [
  {
    id:'tekkosen', name:'日本铁甲船', en:'Tekkōsen', family:'capital',
    aliases:['铁甲船','鐵甲船','鉄甲船','日本鐵甲船','日本鉄甲船','战国铁甲船','日本战国铁甲船',
      '织田铁甲船','织田信长的铁甲船','九鬼铁甲船','九鬼水军铁甲船','铁甲安宅船','日本铁甲安宅船',
      '铁甲大安宅船','铁甲安宅丸','鐵甲安宅船','鉄甲安宅船','铁甲船(日本)','鐵甲船(日本)',
      'Tekkousen','Tekko-sen','Japanese Ironclad','Ironclad Atakebune'],
    // Only the bare short name defaults to this design. A named frigate,
    // galleon or another ship can still ask for an iron hull.
    standalone:['铁甲船','鐵甲船'],
    context:'日本战国时期，九鬼嘉隆为织田信长建造的大型军船，大阪湾水战。',
    description:'宽阔平底、方艏方艉，黑铁护板围住高舷和炮位。船尾竖起重檐城楼，中央单桅挂一面宽大的白色横帆，密集长桨从两舷下方伸出。',
    descriptionEn:'A broad Japanese castle warship with dark iron plating, high gun ports and ranks of oars. A single white square sail rises ahead of a tiered keep.',
    use:'近海攻防、炮击与接舷',source:'https://toba.gr.jp/kuki-project/about/',
    note:'以九鬼水军铁甲船为题的原创设计。单桅横帆、装甲范围、楼层与桨数为造型选择。',
    armor:'iron',
    slots:'大 宽 前 平 中 直 高 直 方 峻 塔 高 战 单 密 无 一 中 阔 中 直 无 无 短 雅 白 黑 日 线 单 一 浅 高 耸'
  },
  {
    id:'geobukseon',name:'朝鲜龟甲船',en:'Geobukseon',family:'oared',
    aliases:['龟甲船','龟船','朝鲜龟船','韩国龟船','李舜臣龟船','李舜臣的龟甲船','龜船','龜甲船',
      'Korean turtle ship','Turtle ship','Kobukson','Geobukson'],
    context:'朝鲜水军，李舜臣，壬辰战争时期的近海突击舰。',
    description:'龙头从封闭的拱形龟背前伸，六角护板和尖刺覆盖低矮甲顶。双桅硬帆，宽平船底，两舷炮口下伸出两排长桨。',
    descriptionEn:'A Korean oared warship with a dragon prow, a spiked vaulted shell, two battened sails and cannon ports above the oars.',
    use:'近岸突击与炮击',source:'https://contents.history.go.kr/data/pdf/km/km_014.pdf#page=208',
    note:'参考龟船图中的龙首、拱背、舷炮与桨。甲顶花纹、尖刺和配色为原创设计。',
    slots:'中 宽 中 平 浅 直 中 直 方 平 露 平 战 单 密 无 硬硬 矮 中 中 直 无 无 龙 雅 米 红 素 线 无 无 无 低 平'
  },
  {
    id:'first-rate',name:'欧洲巨型战列舰',en:'First-rate ship of the line',family:'capital',
    aliases:['巨型战列舰','一级战列舰','一级风帆战列舰','一等战列舰','三层炮甲板战列舰','三层战列舰',
      '百炮战列舰','英国胜利号','胜利号','HMS Victory','Three-decker','First rate','First rate ship of the line'],
    context:'欧洲风帆时代，英国皇家海军的一级舰与舰队旗舰。',
    description:'高大的深腹舰体，三层连续炮甲板，黑色舷侧的三条黄赭色炮带上密布炮门。三根高桅满挂层叠横帆，宽阔方艉有多层雕花窗廊。',
    descriptionEn:'A massive European three-decker with stacked gunports along ochre bands, three tall square-rigged masts and an ornate stern gallery.',
    use:'舰队指挥与列线会战',source:'https://www.rmg.co.uk/collections/library/rmgl-61636',
    note:'以胜利号所属的三层炮甲板一级舰为结构参考。尺寸、火炮数及帆装均为造型设计。',
    slots:'巨 中 中 圆 深 直 高 收 方 高 拱 中 战 双 无 无 四四四 高 阔 开 直 双 无 神 繁 白 黑 冠 线 双 三 深 高 翘'
  },
  {
    id:'polynesian-catamaran',name:'波利尼西亚双体船',en:'Polynesian voyaging canoe',family:'deep',
    aliases:['双体船','双体帆船','双体独木舟','双体远航舟','波利尼西亚双体舟','波利尼西亚双体帆船',
      '远洋双体独木舟','Polynesian catamaran','Double hulled canoe','Voyaging catamaran','Hokulea','Hōkūleʻa'],
    context:'太平洋岛屿间远航，波利尼西亚传统双体独木舟。',
    description:'两条细长的木舟平行入水，横梁捆扎成宽平台，中间留出贯通水道。低矮遮篷，两根桅杆张开三角帆，船尾用长桨掌舵。',
    descriptionEn:'Two long narrow canoe hulls connected by lashed crossbeams, a low shelter, twin triangular sails and a steering sweep for Pacific crossings.',
    use:'跨洋航行、岛际迁徙与探航',source:'https://hokulea.com/voyaging-canoes/',
    note:'取材于波利尼西亚远航协会介绍的双体远航舟传统。横梁、遮篷和风帆按本项目比例设计。',
    slots:'中 宽 中 圆 浅 翘 低 张 尖 平 露 平 空 无 无 无 角角 中 中 中 后 无 无 短 雅 米 木 星 菱 无 无 无 低 平'
  }
]
