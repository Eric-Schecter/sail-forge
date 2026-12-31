// Dimensions in metres are authored for this renderer, not historical measurements.
// Stern-to-bow stations are [position, height, cloth width] in % of hull length.
// Peak, waist and rocker are independent controls in the existing hull schema.
const shape=(length,beam,peak,waist,rocker,stations,oars=0)=>({
  length,beam,hull:{peak,waist,rocker},stations:stations.map(([x,h,w])=>({x,h,w})),oars
})
export const profiles={
  'royal-galley':shape(48.6,7.6,35,-24,33,[[17,46,46],[65,76,64]],16),
  'ottoman-galleass':shape(48.6,9.7,36,-17,28,[[10,74,37],[50,108,49],[83,94,46]],25),
  'venetian-galleass':shape(56,13.1,49,31,9,[[15,42,30],[49,58,38],[82,50,35]],26),
  galley:shape(44,7,46,-37,42,[[19,42,40],[62,67,60]],16),
  galliot:shape(21,3.7,40,-52,63,[[54,66,60]],8),
  trireme:shape(36,5.6,56,-6,24,[[57,52,57]],16),
  longship:shape(30,4.6,50,-12,87,[[51,61,64]],16),
  knarr:shape(16.5,4.9,46,52,38,[[50,74,60]]),
  cog:shape(23,7.1,53,71,-67,[[54,96,64]]),
  dhow:shape(32,6.9,38,-11,51,[[24,52,37],[63,84,57]]),
  galleon:shape(47,12,40,33,-8,[[15,60,29],[47,100,42],[80,86,38]]),
  caravel:shape(22,5.5,42,-21,39,[[23,49,34],[63,71,53]]),
  'round-caravel':shape(28,7.5,48,5,16,[[16,51,25],[49,84,43],[79,63,38]]),
  carrack:shape(43,13.6,49,75,-12,[[12,48,21],[33,63,21],[57,103,44],[80,81,36]]),
  fluyt:shape(35,8.6,36,79,-51,[[14,47,29],[45,81,33],[78,72,31]]),
  'east-indiaman':shape(54,14,47,53,-28,[[14,62,31],[49,98,48],[82,83,41]]),
  frigate:shape(45,10,51,-23,22,[[14,72,34],[48,99,43],[79,91,39]]),
  'ship-of-the-line':shape(59,15,56,45,-16,[[13,78,37],[47,106,49],[81,91,44]]),
  brig:shape(27,7,49,-11,30,[[32,98,43],[73,84,40]]),
  schooner:shape(24,5.2,39,-31,46,[[37,88,44],[73,74,36]]),
  fuchuan:shape(40,12.5,40,24,7,[[19,57,27],[52,89,34],[81,64,27]]),
  shachuan:shape(42,12.3,51,83,-93,[[15,47,22],[32,57,16],[51,66,18],[69,54,17],[85,42,15]]),
  junk:shape(26,5.4,50,-10,43,[[27,67,34],[72,58,42]],10),
  kitamaebune:shape(29,8.4,39,46,29,[[44,88,64]]),
  sampan:shape(12.5,2.8,47,28,-81,[],3),
  lorcha:shape(31,7.6,37,8,10,[[28,82,34],[73,71,40]]),
  barque:shape(50,10.5,46,14,-9,[[16,68,28],[48,96,41],[80,88,37]]),
  cutter:shape(18,4.3,42,-25,45,[[57,95,56]]),
  xebec:shape(32,5.7,34,-40,52,[[14,44,28],[47,61,38],[81,52,33]],12),
  clipper:shape(62,10.8,48,-59,21,[[15,83,34],[49,108,45],[82,96,40]]),

  'zheng-he':shape(65,21,39,62,-16,[[14,43,19],[31,63,17],[51,81,20],[70,66,17],[86,47,15]]),
  'bird-junk':shape(33,6.6,56,-35,38,[[18,45,22],[48,75,28],[80,58,25]]),
  mayang:shape(28,6.9,56,47,-94,[[46,73,57],[82,41,34]]),
  'grain-barge':shape(19,4.1,51,67,-88,[[60,49,48]]),
  panokseon:shape(31,10.9,47,64,-79,[[28,65,34],[69,58,38]],10),
  shuinsen:shape(39,10.6,38,49,-13,[[15,49,25],[50,76,33],[80,58,28]]),
  atakebune:shape(45,15.8,54,86,-62,[],24),
  tekkosen:shape(49,16.8,53,88,-88,[[56,68,54]],24),
  geobukseon:shape(33,10.7,48,78,-69,[[34,46,32],[70,49,31]],10),
  'first-rate':shape(65,16.3,51,63,-39,[[16,85,34],[48,111,50],[80,97,43]]),
  'polynesian-catamaran':shape(22,7.7,50,-47,64,[[32,53,35],[70,63,38]]),
  suphannahong:shape(43,6.6,47,-44,66,[],16),
  pinisi:shape(30,8.1,45,38,33,[[32,67,35],[71,81,39]]),
  'dragon-boat':shape(18,2.8,51,-10,-83,[],10),

  vasa:shape(48,11.6,37,37,-23,[[14,61,27],[48,104,47],[79,88,42]]),
  'ceremonial-yacht':shape(19,5.2,36,24,34,[[58,96,62]]),
  mayflower:shape(27,7.8,40,65,-17,[[15,42,27],[48,80,46],[78,65,40]]),
  'baltimore-clipper':shape(30,5.4,36,-66,51,[[33,99,39],[75,84,41]]),
  'great-republic':shape(67,11.5,44,-47,-12,[[12,49,21],[36,79,31],[59,94,39],[83,83,34]]),
  'governor-ames':shape(64,12,48,27,-31,[[15,52,20],[33,56,18],[51,57,18],[69,56,18],[86,54,17]]),
  fram:shape(35,11.4,50,73,57,[[18,48,25],[49,59,29],[78,51,26]]),
  whaleship:shape(32,9.2,54,55,-22,[[17,53,28],[49,78,38],[78,71,35]]),
  whaleboat:shape(12.1,2.1,49,-31,59,[],3),
  skipjack:shape(16,5.1,37,6,-33,[[68,76,64]]),

  nydam:shape(22.8,3.5,49,-42,77,[],15),
  khufu:shape(43.8,6.7,53,-57,94,[],6),
  dover:shape(14,3.2,45,28,-72,[],6),
  'skuldelev-6':shape(12.4,2.7,46,-16,54,[[48,69,55]],7),
  felucca:shape(17,4.8,45,16,-34,[[62,72,63]]),
  dromon:shape(38,6.4,55,-24,34,[[16,38,28],[49,57,44],[82,42,32]],16),
  masula:shape(12.3,3.8,50,64,-56,[],4),
  sambuk:shape(22,6.5,37,33,49,[[19,40,34],[59,78,60]],7),
  'punt-ship':shape(24,5.7,51,27,76,[[53,54,64]],12),
  corbita:shape(32,10.8,41,68,4,[[44,74,64],[86,34,31]]),
}

// Optional physical fittings. These survive plan and GLB round-trips, even
// after a template is removed from the catalog.
export const fittings={
  'zheng-he':{lattice:1},fuchuan:{lattice:1},tekkosen:{lattice:1},
  geobukseon:{carapace:1,bulwark:53,ports:8},
  'first-rate':{guns:3,ports:14},
  'polynesian-catamaran':{twin:1},
  suphannahong:{neck:44},
  sampan:{thwarts:1},whaleboat:{thwarts:1},nydam:{thwarts:1},dover:{thwarts:1}
}

export const familyNames={
  slender:'狭长船体',round:'圆腹船体',flat:'浅水平底',deep:'深腹远洋',coaster:'沿岸舟船',
  fast:'快速帆船',oared:'桨力船型',capital:'重型战舰'
}

// The original catalog already carries source links and descriptions.
export const origins={
  'royal-galley':['slender','法国王室 · 地中海仪仗舰队'],
  'ottoman-galleass':['capital','奥斯曼帝国 · 地中海舰队'],
  'venetian-galleass':['capital','威尼斯共和国 · 勒班陀海战'],
  galley:['oared','地中海沿岸 · 帆桨并用的舰队'],
  galliot:['oared','地中海沿岸 · 浅湾私掠'],
  trireme:['oared','古希腊 · 爱琴海城邦'],
  longship:['slender','维京时代 · 北欧河海航线'],
  knarr:['round','维京时代 · 北大西洋商路'],
  cog:['flat','中世纪 · 北海与波罗的海汉萨商路'],
  dhow:['coaster','阿拉伯半岛 · 印度洋季风航线'],
  galleon:['capital','西班牙 · 大西洋运宝船队'],
  caravel:['coaster','葡萄牙 · 非洲沿岸探航'],
  'round-caravel':['coaster','伊比利亚半岛 · 跨大西洋探航'],
  carrack:['round','葡萄牙 · 大航海时期远洋贸易'],
  fluyt:['round','荷兰 · 波罗的海散货航线'],
  'east-indiaman':['deep','东印度公司 · 欧亚贸易航线'],
  frigate:['fast','风帆时代 · 远洋舰队前哨'],
  'ship-of-the-line':['capital','风帆时代 · 欧洲战列舰队'],
  brig:['fast','风帆时代 · 近海巡航'],
  schooner:['fast','北大西洋 · 渔港补给线'],
  fuchuan:['deep','福建沿海 · 南洋贸易航线'],
  shachuan:['flat','长江口 · 江南漕运'],
  junk:['oared','中国南海 · 广东水师'],
  kitamaebune:['round','日本海 · 北方港口与大阪'],
  sampan:['flat','中国沿岸 · 内河与港湾'],
  lorcha:['coaster','澳门 · 中葡海上交流'],
  barque:['deep','风帆时代后期 · 跨洋货运'],
  cutter:['fast','沿海海关 · 缉私巡逻'],
  xebec:['oared','北非海岸 · 地中海航路'],
  clipper:['fast','中英茶叶贸易 · 远洋竞速']
}
