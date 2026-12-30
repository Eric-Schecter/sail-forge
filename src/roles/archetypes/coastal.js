// Sources describe the type or a representative vessel. Slots are design
// proposals for the generator, including its palette and simplified rigging.
export default [
  {
    id:'fuchuan', name:'福船', en:'Fuchuan',
    aliases:['福建福船','福建尖底海船','Fujian junk','Fu chuan'],
    description:'尖底深吃水，船舷高而外张，船首收尖，宽大的方尾托起艉楼。三桅挂带帆骨的硬帆，适合远航南洋运货。',
    descriptionEn:'A deep V-shaped hull flares toward high sides and a broad square stern with a raised cabin. Three masts carry battened sails on trading voyages to Southeast Asia.',
    use:'远洋贸易', source:'https://maritimemuseum.sjtu.edu.cn/info/1021/3081.htm',
    slots:'大 宽 后 尖 深 尖 高 张 方 高 塔 中 贸 无 无 无 硬硬硬 高 阔 开 直 无 无 龙 雅 米 木 素 线 单 一 浅 高 翘'
  },
  {
    id:'shachuan', name:'沙船', en:'Shachuan',
    aliases:['崇明沙船','江南沙船','上海五桅沙船','Sha chuan','Shanghai sand junk'],
    description:'平底方头方尾，船身宽浅，舷侧低直，船尾略抬高。五桅硬帆沿甲板排开，便于在多沙浅滩和江口运粮。',
    descriptionEn:'A broad flat bottom, shallow draft and squared ends let this grain carrier cross sandy estuaries. Five masts spread battened sails along its low deck.',
    use:'江海漕运', source:'https://www.cnr.cn/shanghai/tt/20180705/t20180705_524292459.shtml',
    slots:'大 宽 中 平 浅 直 低 直 方 中 露 平 贸 无 无 无 硬硬硬硬硬 中 窄 开 直 无 无 短 简 米 木 素 素 无 无 无 低 平'
  },
  {
    id:'junk', name:'中式战船', en:'Chinese War Junk',
    aliases:['中国帆船','中式帆船','广东快船','广式战船','Chinese junk',"K'uai-tu"],
    description:'取广东水师快船的双桅硬帆和低矮船身。两舷挂圆盾，长桨从盾下伸出，风弱时也能沿海岸追击小船。',
    descriptionEn:'Two battened sails rise above the low hull of this Guangdong patrol boat. Long oars reach beneath round shields for coastal pursuits in light winds.',
    use:'近岸巡防', source:'https://www.rmg.co.uk/collections/objects/rmgc-object-6890',
    slots:'中 窄 中 尖 浅 翘 低 张 方 中 露 平 战 无 有 有 硬硬 中 阔 开 直 无 无 龙 雅 红 黑 素 线 无 一 无 中 翘'
  },
  {
    id:'kitamaebune', name:'北前船', en:'Kitamaebune',
    aliases:['日本北前船','北前舟','Kitamae-bune','Kitamae ship'],
    description:'船腹宽阔，船首高翘，尾部抬起。取单桅大白横帆的式样，甲板留足货位，沿日本海各港往返大阪与北方。',
    descriptionEn:'A single mast carries a large white square sail above a broad cargo deck. This Japanese coastal trader has an upturned bow and raised stern.',
    use:'沿岸转口贸易', source:'https://www.mlit.go.jp/tagengo-db/en/R1-01437.html',
    slots:'中 宽 后 圆 中 翘 中 张 方 中 露 中 贸 无 无 无 一 高 阔 中 直 无 无 短 简 白 木 素 素 无 无 无 中 翘'
  },
  {
    id:'sampan', name:'舢板', en:'Sampan',
    aliases:['舢舨','三板船','小舢板','Sanpan','Chinese sampan'],
    description:'平底浅吃水的小木船，低舷无桅，首尾略翘，船内架横向桨座。即使无风也能划桨穿行浅水河道、过矮桥和接送乘客。',
    descriptionEn:'A small wooden rowing boat with a flat bottom, low sides and no mast slips under low bridges for river crossings and inshore fishing.',
    use:'浅水内河载客摆渡', source:'https://www.rmg.co.uk/collections/objects/rmgc-object-7005',
    slots:'小 窄 中 平 浅 翘 低 张 方 平 露 平 空 无 有 无 无 矮 窄 中 直 无 无 短 简 米 木 素 素 无 无 无 低 平'
  },
  {
    id:'lorcha', name:'澳门中葡帆船', en:'Lorcha',
    aliases:['澳门混帆船','澳门号','澳门土生帆船','中葡混合帆船','Lorcha Macau','Portuguese lorcha'],
    description:'欧洲式深船腹和方艉上装中式帆具，双桅撑起分格硬帆，船首收尖。借澳门号的轮廓表现中西合璧的沿海商船。',
    descriptionEn:'This coastal trader combines a pointed bow and square stern on a European hull with two Chinese battened sails, echoing the silhouette of the Macau.',
    use:'近海贸易与航海训练', source:'https://www.gcs.gov.mo/news/detail/en/M23JLYfxHO',
    slots:'中 中 后 圆 中 尖 中 直 方 中 拱 中 贸 无 无 无 硬硬 高 阔 开 后 无 无 卷 雅 米 黑 素 线 单 一 浅 中 平'
  },
  {
    id:'barque', name:'三桅巴克帆船', en:'Barque',
    aliases:['巴克船','巴克帆船','三桅巴克船','Bark','Three-masted barque','James Craig'],
    description:'船身修长，前桅和主桅分层挂横帆，后桅改挂斜桁纵帆。船头另张三角艏帆，适合长途运货和远洋训练。',
    descriptionEn:'Square sails on the foremast and mainmast meet a fore-and-aft rig on the mizzen. Twin jibs complete this slender three-masted ship for ocean freight and sail training.',
    use:'远洋货运', source:'https://www.sea.museum/en/whats-on/our-fleet/tall-ship-james-craig',
    slots:'大 中 中 圆 深 尖 中 直 圆 低 露 中 贸 无 无 无 斜三三 高 中 开 直 双 无 卷 简 白 黑 素 素 无 无 无 低 平'
  },
  {
    id:'cutter', name:'单桅缉私艇', en:'Revenue Cutter',
    aliases:['卡特帆船','单桅快船','单桅纵帆艇','缉私快艇','Cutter','Customs cutter'],
    description:'尖首窄身，船尾低平，一根高桅支起宽大的斜桁主帆，艏斜桅前接多面三角帆，适合近海巡逻和快速截船。',
    descriptionEn:'One tall mast carries a broad gaff mainsail with twin jibs ahead. A sharp bow, narrow hull and low stern suit fast coastal patrols against smugglers.',
    use:'海关缉私', source:'https://www.rmg.co.uk/collections/objects/rmgc-object-66275',
    slots:'小 窄 中 尖 中 尖 低 直 方 低 露 平 战 单 无 无 斜 高 阔 中 后 双 无 短 简 米 蓝 素 素 无 无 无 低 平'
  },
  {
    id:'xebec', name:'谢贝克快船', en:'Xebec',
    aliases:['谢贝克','谢贝克船','北非海盗快船','Chebec','Zebec','Xebec corsair'],
    description:'北非沿岸的狭长快船，低舷尖首，尾部上挑，三桅挂长斜桁三角帆。两舷兼置轻炮和划桨，便于快速突袭。',
    descriptionEn:'Three lateen sails on long sloping yards power this slender North African raider. A sharp bow, upswept stern, light guns and oars suit swift Mediterranean attacks.',
    use:'地中海追击与劫掠', source:'https://www.rmg.co.uk/collections/objects/rmgc-object-112508',
    slots:'中 细 后 尖 浅 尖 低 张 尖 中 露 平 战 单 有 无 角角角 中 阔 开 前 无 短 卷 雅 米 红 素 线 无 一 无 中 翘'
  },
  {
    id:'clipper', name:'茶叶飞剪船', en:'Tea Clipper',
    aliases:['飞剪船','飞翦船','茶叶快船','卡蒂萨克号','克利伯船','Clipper','Cutty Sark'],
    description:'尖削的船首和瘦长船身切开海浪，三根高桅层层张满横帆，前方加挂多面艏帆，用于抢运中国新茶到英国。',
    descriptionEn:'A sharp bow and slender hull cut through waves under three towering masts. Tiers of square sails and twin jibs speed fresh tea from China to Britain.',
    use:'远洋竞速运茶', source:'https://www.rmg.co.uk/sites/default/files/import/Cutty_Sark_Teachers_Guide_2016.pdf#page=6',
    slots:'大 细 中 尖 深 尖 中 直 圆 低 露 中 贸 无 无 无 四四四 高 阔 开 后 双 无 神 雅 白 黑 素 素 无 无 无 低 平'
  }
]
