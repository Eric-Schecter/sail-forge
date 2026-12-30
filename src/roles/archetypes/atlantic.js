// Sources describe ship types. Each palette, ornament and rig is a design choice.
// Slot order follows design-fields.js, with sails listed from stern to bow.
export default [
  {
    id:'galleon',name:'西班牙盖伦',en:'Spanish Galleon',
    aliases:['盖伦','盖伦帆船','盖伦战船','盖伦战舰','西班牙大帆船','盖伦船','Galleon','Galeón español'],
    description:'长喙状船首与阶梯式高尾楼形成明显落差，前桅和主桅挂分层横帆，尾桅挂三角帆，舷炮掩护运宝船队。',
    descriptionEn:'A long beakhead contrasts with a towering stepped stern. Square sails forward, a lateen mizzen and a broadside of guns equip this three-masted escort to guard treasure fleets.',
    use:'远洋护航',source:'https://www.worldhistory.org/Spanish_Galleon/',
    slots:'大 中 后 圆 深 尖 高 收 方 峻 塔 中 战 单 无 无 角三三 高 中 开 直 方 短 神 繁 米 蓝 冠 线 双 三 深 高 耸'
  },
  {
    id:'caravel',name:'拉丁卡拉维尔',en:'Lateen Caravel',
    aliases:['卡拉维尔','卡拉维尔帆船','卡拉维尔船','拉丁帆卡拉维尔','卡拉维拉','葡萄牙卡拉维尔','Caravel','Caravela Latina'],
    description:'小巧的双桅探险帆船，斜桁撑开两面三角拉丁帆，船首低平，吃水浅，适合迎风折航和沿岸勘探。',
    descriptionEn:'Two triangular lateen sails on long sloping yards let this small exploration vessel tack into the wind. A low bow and shallow draft suit coastal surveys.',
    use:'沿岸探险',source:'https://www.worldhistory.org/Caravel/',
    slots:'小 窄 中 圆 浅 尖 低 直 方 低 露 平 探 无 无 无 角角 中 阔 中 直 无 无 短 简 米 木 素 素 无 无 无 低 平'
  },
  {
    id:'round-caravel',name:'混帆卡拉维尔',en:'Round Caravel',
    aliases:['方帆卡拉维尔','混合帆卡拉维尔','横帆卡拉维尔','圆帆卡拉维尔','Caravela Redonda','Square-rigged Caravel'],
    description:'比拉丁帆型更宽的三桅探险船，前两桅改用横帆借顺风远航，尾桅保留三角帆，适合横渡大西洋。',
    descriptionEn:'This broader three-masted exploration vessel carries square sails on the foremast and mainmast to catch following winds on Atlantic crossings, with a lateen sail aft.',
    use:'跨洋探索',source:'https://exploration.marinersmuseum.org/watercraft/caravel/',
    slots:'中 中 中 圆 浅 尖 中 直 方 中 拱 平 探 无 无 无 角二一 中 中 中 直 方 无 卷 雅 白 红 星 线 单 一 无 低 平'
  },
  {
    id:'carrack',name:'克拉克帆船',en:'Carrack',
    aliases:['克拉克','卡拉克','卡拉克帆船','克拉克船','葡萄牙大帆船','Carraca','Portuguese Nau'],
    description:'宽腹深舱的大型远洋商船，高耸的首尾楼夹着低矮的中段甲板，四桅前挂横帆、后挂三角帆，能远运重货。',
    descriptionEn:'High castles rise above a low waist on this broad merchant ship. Two square-rigged masts forward and two lateen masts aft drive heavy cargo across oceans.',
    use:'远洋重载',source:'https://www.worldhistory.org/Carrack/',
    slots:'大 宽 中 圆 深 圆 高 收 圆 峻 塔 高 贸 无 无 无 角角二二 高 中 中 直 方 无 卷 雅 米 木 素 线 单 一 浅 高 翘'
  },
  {
    id:'fluyt',name:'荷兰福禄特船',en:'Dutch Fluyt',
    aliases:['福禄特','福禄特船','福禄船','福鲁特船','荷兰商船','荷兰笛型船','荷兰笛船','Fluyt','Fluit','Flute Ship'],
    description:'荷兰三桅货船，船腹丰满、舷侧向内收拢，狭窄上甲板与浑圆船尾勾出梨形轮廓，适合波罗的海大宗运输。',
    descriptionEn:'A rounded stern and full hull taper inward toward a narrow upper deck, giving this three-masted Dutch bulk carrier its distinctive pear shape in Baltic waters.',
    use:'大宗货运',source:'https://www.rijksmuseum.nl/en/collection/node/Transport-by-Water--0549b4fece1a448290a1949dd76f1e76',
    slots:'中 中 后 圆 中 圆 中 收 圆 中 拱 平 贸 无 无 无 角二二 中 窄 开 直 方 无 短 简 米 绿 素 素 单 无 无 中 翘'
  },
  {
    id:'east-indiaman',name:'东印度商船',en:'East Indiaman',
    aliases:['东印度公司商船','东印度船','东印度武装商船','荷兰东印度商船','东印度公司船','Dutch East Indiaman','VOC ship'],
    description:'宽阔深腹的三桅武装商船，以大面积横帆驱动重载船身，尾楼带成排舱窗，舷侧配炮抵御远洋航路上的海盗。',
    descriptionEn:'Broad square sails drive this deep, three-masted merchant ship. Rows of windows span the high stern, while broadside guns protect valuable cargo from pirates on long voyages.',
    use:'武装远洋贸易',source:'https://www.rmg.co.uk/collections/objects/rmgc-object-40269',
    slots:'巨 宽 中 圆 深 直 高 收 方 高 拱 中 贸 单 无 无 角三二 高 阔 开 直 方 无 鹰 繁 白 绿 素 线 双 一 浅 高 翘'
  },
  {
    id:'frigate',name:'风帆护卫舰',en:'Sailing Frigate',
    aliases:['护卫舰','巡防舰','巡航舰','快速帆船护卫舰','三桅护卫舰','Frigate','Sail Frigate'],
    description:'修长的三桅快舰，分层横帆与船首斜帆提供动力，低矮尾楼和单层主炮列突出轻快轮廓，适合侦察和追击。',
    descriptionEn:'Three tall masts carry tiers of square sails above a slender hull. Twin jibs, a low quarterdeck and a single gun deck suit scouting and pursuit.',
    use:'巡逻侦察',source:'https://www.history.navy.mil/content/history/museums/nmusn/education/educational-resources/ships-to-the-sea-1/ships-to-sea-introduction/frigate-1800.html',
    slots:'大 窄 中 尖 中 尖 中 收 方 低 拱 平 战 单 无 无 二三三 高 中 开 后 双 无 鹰 雅 白 黑 素 素 单 一 浅 中 平'
  },
  {
    id:'ship-of-the-line',name:'风帆战列舰',en:'Ship of the Line',
    aliases:['战列舰','双层甲板战列舰','三级战列舰','七十四炮舰','74炮战列舰','Ship-of-the-Line','Third Rate','74-gun ship'],
    description:'以双层炮甲板的三级战列舰为蓝本，宽厚高舷船体承载两排密集舷炮，三根高桅满挂横帆，适于舰队列线交战。',
    descriptionEn:'This third-rate warship carries two gun decks behind high sides. Three tall masts spread broad square sails for maneuvering into the line of battle.',
    use:'舰队会战',source:'https://www.rmg.co.uk/stories/maritime-history/rated-navy-ships-17th-19th-centuries',
    slots:'巨 中 前 圆 深 直 高 收 方 高 拱 中 战 双 无 无 三四三 高 阔 开 直 双 无 神 繁 米 黑 素 素 双 三 深 中 翘'
  },
  {
    id:'brig',name:'双桅横帆船',en:'Brig',
    aliases:['布里格','布里格帆船','双桅方帆船','双桅横帆舰','双桅横帆战船','Square-rigged Brig'],
    description:'紧凑的双桅快船，两根桅杆都挂多层横帆，长艏斜桅张起三角艏帆，这款轻武装设计适合近海巡逻。',
    descriptionEn:'Both masts carry tiers of square sails, with twin jibs set along a long bowsprit. This compact, lightly armed vessel patrols coastal waters.',
    use:'近海巡逻',source:'https://www.rmg.co.uk/collections/objects/rmgc-object-66488',
    slots:'小 中 中 圆 中 尖 低 直 方 低 露 平 战 单 无 无 三三 高 中 中 直 双 无 卷 简 白 红 素 素 无 无 无 低 平'
  },
  {
    id:'schooner',name:'双桅纵帆船',en:'Schooner',
    aliases:['纵帆船','斯库纳','斯库纳帆船','双桅斜帆船','双桅纵帆渔船','Fishing Schooner','Gaff Schooner'],
    description:'尖首低舷的双桅渔船，后桅较高，两面斜桁纵帆沿船身展开，艏部张起三角帆，适合沿岸捕捞与快速转运。',
    descriptionEn:'A sharp bow, low sides and a taller aft mast distinguish this fishing vessel. Two gaff sails and twin jibs bring the coastal catch to market quickly.',
    use:'沿岸渔运',source:'https://www.rmg.co.uk/collections/objects/rmgc-object-1187164',
    slots:'小 窄 后 尖 浅 尖 低 直 方 平 露 平 贸 无 无 无 斜斜 中 阔 中 后 双 无 短 简 米 蓝 素 素 无 无 无 低 平'
  }
]
