// Sources describe the historical types. Colours, insignia and proportions
// are art direction for the generator, not measured reconstructions.
// slots follow design-fields.js, with one token for sails, aft to forward.
export default [
  {
    id:'royal-galley',name:'皇家加莱船',en:'La Réale',
    aliases:['法国皇家加莱船','皇家加莱','法国皇家桨帆船','皇家加列船','La Reale','French Royal Galley','Galère Réale'],
    description:'法国王室的狭长低舷旗舰，两舷长桨密布，双桅挂三角帆。以金帆、皇家盾徽和华丽船尾浮雕突出仪仗气派。',
    descriptionEn:'Dense banks of long oars line this slender French ceremonial flagship. Two golden lateen sails bear royal arms above low sides and an elaborately carved stern.',
    use:'皇家仪仗',source:'https://www.musee-marine.fr/nos-musees/paris/collections/oeuvres-phares/decor-de-poupe-de-la-galere-reale.html',
    slots:'大 细 后 圆 浅 尖 低 直 方 高 拱 平 空 无 密 无 角角 中 阔 开 直 无 长 神 繁 金 木 盾 线 单 三 浅 高 翘'
  },
  {
    id:'ottoman-galleass',name:'奥斯曼加莱赛船',en:'Ottoman Galleass',
    aliases:['奥斯曼加莱赛','奥斯曼重型桨帆船','土耳其加莱赛船','土耳其重型桨帆战舰','Mavna','Ottoman Maona','Turkish Galleass'],
    description:'以奥斯曼重型桨炮舰为原型，船体厚重，尾楼高耸，长桨与火炮分层。深绿船身搭配三桅白帆和弯月纹。',
    descriptionEn:'A dark green hull supports a towering sterncastle and a gun deck above banks of oars. Three masts carry white sails with crescents on this heavy Ottoman warship.',
    use:'地中海舰队重火力支援',source:'https://islamansiklopedisi.org.tr/gemi',
    slots:'大 窄 后 圆 中 直 高 直 方 峻 塔 中 战 单 密 无 角二二 高 阔 开 直 无 短 卷 繁 白 绿 弦 线 双 三 深 高 耸'
  },
  {
    id:'venetian-galleass',name:'威尼斯加莱赛船',en:'Venetian Galleass',
    aliases:['威尼斯加莱赛','威尼斯重型桨帆船','加莱赛船','加莱塞船','加莱亚斯','Galleass','Galeazza veneziana','Galeass'],
    description:'取材于勒班陀海战中的威尼斯炮舰。宽稳船腹承托高耸的首尾楼，中段布置火炮与长桨，三桅拉丁帆配红色舷板。',
    descriptionEn:'Inspired by Venetian artillery ships at Lepanto, this broad vessel carries three lateen sails above red sides, with guns and long oars between high castles.',
    use:'舰队前列炮击',source:'https://www.tabedizioni.it/web/content/409746#page=9',
    slots:'巨 中 中 圆 中 圆 中 张 方 高 露 高 战 单 密 无 角角角 中 中 开 前 无 短 鹰 雅 米 红 翼 线 单 一 浅 中 翘'
  },
  {
    id:'galley',name:'地中海加莱船',en:'Mediterranean Galley',
    aliases:['加莱船','加列船','加利船','加莱桨帆船','地中海桨帆船','Galley','Galera','Galère'],
    description:'狭长的地中海桨帆战船，低矮甲板两侧排满长桨，双桅悬挂米色拉丁三角帆，船尾留有小型篷舱。',
    descriptionEn:'Banks of long oars flank a low, narrow deck. Two cream lateen sails and a small stern canopy complete this Mediterranean warship for coastal raids and escort duty.',
    use:'近海突击与护航',source:'https://www.mmb.cat/en/colleccions/ex-votos/model-galley-16th-century/',
    slots:'大 细 中 尖 浅 尖 低 直 尖 低 篷 平 战 无 密 无 角角 中 中 开 前 无 长 短 简 米 红 素 素 无 一 无 低 平'
  },
  {
    id:'galliot',name:'轻型加莱船',en:'Mediterranean Galliot',
    aliases:['轻型桨帆船','小型加莱船','加利奥特桨船','地中海快桨船','Galiot','Galliot','Galeotta','Corsair Galiot'],
    description:'单桅小型快桨船，两端收尖，干舷很低，凭借一面拉丁帆和两列桨穿行浅湾，适合沿海侦察和私掠。',
    descriptionEn:'A single lateen sail and oars on both sides drive this small, low-sided vessel with pointed ends through shallow bays on scouting and privateering missions.',
    use:'浅水侦察与私掠',source:'https://www.academia.edu/165247676/Lepanto_1571_The_Madonnas_Victory',
    slots:'小 细 中 圆 浅 翘 低 张 尖 低 露 平 战 无 有 无 角 中 阔 中 前 无 短 短 简 红 木 素 素 无 无 无 低 平'
  },
  {
    id:'trireme',name:'希腊三列桨战船',en:'Greek Trireme',
    aliases:['三列桨座战船','三列桨船','三层桨战船','三排桨战舰','雅典三列桨舰','Trireme','Olympias','Athenian Trireme'],
    description:'古希腊狭长冲撞战舰，船首突出坚硬撞角，以单桅方帆辅助航行。原型的三层桨座在此用密集长桨概括。',
    descriptionEn:'Ancient Greek warship with a bronze-tipped ram and a single square sail. Closely spaced oars suggest the original three tiers of rowers on a narrow hull.',
    use:'古代海战冲撞',source:'https://eodg.atm.ox.ac.uk/user/dudhia/rowing/trireme/ttintro.html',
    slots:'中 细 前 圆 浅 直 低 张 尖 平 露 平 战 无 密 无 一 矮 阔 中 直 无 长 短 雅 白 蓝 日 线 无 无 无 低 翘'
  },
  {
    id:'longship',name:'维京长船',en:'Viking Longship',standalone:['长船'],
    aliases:['维京龙船','北欧长船','维京长舟','北欧海盗船','长船','Longship','Drakkar','Viking Dragon Ship','Skuldelev 2'],
    description:'北欧浅吃水长船，首尾上翘，单桅宽方帆兼用长桨，适合抢滩和沿河突袭。以龙头、条纹红帆和圆盾装点。',
    descriptionEn:'A dragon prow, round shields and a striped red square sail distinguish this shallow-draft Norse raider. Long oars propel the ship upriver and onto beaches.',
    use:'越海突袭与抢滩',source:'https://www.vikingeskibsmuseet.dk/en/visit-the-museum/exhibitions/the-five-viking-ships/skuldelev-2/',
    slots:'中 细 中 圆 浅 翘 低 张 尖 平 露 平 战 无 密 有 一 矮 阔 中 直 无 无 龙 雅 红 木 素 条 无 无 无 低 翘'
  },
  {
    id:'knarr',name:'北欧克纳尔商船',en:'Knarr',
    aliases:['克纳尔船','克纳尔货船','维京商船','维京货船','挪威远洋货船','Knorr','Knörr','Viking Cargo Ship','Skuldelev 1'],
    description:'北欧远洋货船，中段宽厚，船腹饱满，首尾收尖上翘。单桅米色方帆下留出宽敞货舱，适合横渡北大西洋。',
    descriptionEn:'A full, broad hull narrows to raised points at both ends. One cream square sail leaves ample room below for cargo on North Atlantic crossings.',
    use:'远洋货运与移民',source:'https://www.vikingeskibsmuseet.dk/en/visit-the-museum/exhibitions/the-five-viking-ships/skuldelev-1',
    slots:'小 宽 中 圆 中 翘 中 张 尖 平 露 平 贸 无 无 无 一 中 阔 中 直 无 无 卷 简 米 木 素 素 无 无 无 低 翘'
  },
  {
    id:'cog',name:'汉萨柯克船',en:'Hanseatic Cog',
    aliases:['柯克船','科克船','汉萨帆船','汉萨商船','不来梅柯克船','Cog','Kogge','Bremen Cog','Hanse Cog'],
    description:'中世纪汉萨商人运送大宗货物的宽腹帆船，平底、高舷，船尾设抬高的平台，单桅悬挂一面宽大方帆。',
    descriptionEn:'A broad flat bottom, high sides and raised stern platform define this medieval merchant ship. One large square sail carries bulk cargo across the North Sea and Baltic.',
    use:'北海与波罗的海贸易',source:'https://www.dsm.museum/en/museum/exhibits/bremen-cog',
    slots:'小 宽 中 平 中 直 高 张 尖 中 露 平 贸 无 无 无 一 高 阔 中 直 无 无 短 简 灰 木 素 素 无 无 无 低 平'
  },
  {
    id:'dhow',name:'阿拉伯三角帆船',en:'Arabian Dhow',
    aliases:['阿拉伯帆船','阿拉伯商船','道乌船','多乌船','Dhow','Ghanjah','Ghanja','Arab Dhow'],
    description:'以印度洋甘贾型商船为原型，船首尖翘，船尾高而方。两根前倾桅杆张开大小三角帆，适合借季风跨海运货。',
    descriptionEn:'Inspired by the Indian Ocean ghanjah, this cargo vessel has a pointed, rising bow and high square stern. Two forward-raked masts carry lateen sails to catch the monsoon winds.',
    use:'印度洋季风贸易',source:'https://www.rmg.co.uk/collections/objects/rmgc-object-6881',
    slots:'中 窄 后 尖 中 翘 中 张 方 中 拱 平 贸 无 无 无 角角 高 阔 中 前 无 无 卷 雅 白 木 素 素 单 无 浅 中 平'
  }
]
