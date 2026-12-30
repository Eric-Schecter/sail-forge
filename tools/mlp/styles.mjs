// Small, authored semantic families. The text on the right is reserved
// before augmentation. No surface or style labels are sent to the encoder.
import {mkdirSync,writeFileSync} from 'node:fs'
import {cards} from '../../src/roles/archetypes/catalog.js'
import {styleContext,stylePhrases,styleRevision} from '../../src/roles/mlp/style-input.js'
import {random} from '../../src/mesh.js'
import {seaWear} from './sea-wear.mjs'
import {compositionData} from './compositions.mjs'
const dir='research/mlp/v4'
mkdirSync(dir,{recursive:true})
const families=[]
function group(labels,train,test){
  families.push({labels,train:train.split(' '),test:test.split(' ')})
}
group({surface:'steel'},
 '钢铁装甲 全钢外壳 钢板包覆 钢质船身 船体用钢造 覆一层钢甲 冷色钢板 钢制战舰 钢壳船 全钢制的船体 银灰色合金 钢板铆接 钢甲护体 船舷覆钢 铆接合金外板 金属船身 精钢包裹整个船体 钢铁铸成的外壳 钢制船壳',
 '用钢材做外板 披上钢制的铠甲 钢铁打造的外皮')
group({surface:'iron'},
 '铁甲 铁甲船 铁壳 生铁包覆 黑铁铠甲 锻铁护板 铁皮船身 全铁打造 铁板钉满船舷 通体乌铁 铁制外壳 铆接铁板 铁质船体 船底包铁 生铁外板 铁质装甲 包着一层铁皮 铁板加固',
 '外层用铸铁 打满铁钉的铁外壳 铺上铁甲片')
group({surface:'copper'},
 '包铜 铜皮船底 铺着铜板 铜片包住水线以下 铜壳船 船底贴满红铜 铜皮防蛀 水线下的金属铜板 铜质外皮 黄铜包底 铜包船身 防藤壶的铜片 以紫铜薄片保护船底 镀铜外壳 下层覆盖铜皮 铜板防海虫 底下包一层铜',
 '吃水以下覆铜 防虫的紫铜底板 铜皮包裹水下船身')
group({surface:'dark'},
 '乌木船体 黑橡木 深色木料 深色硬木 黑檀木 乌黑的船身 黑木船 黑胡桃木 深褐色木板 沉黑的木质 桃花心木 深棕船体 沥青刷黑的外板 木壳漆黑 焦黑木板 深色实木 黑檀做的船',
 '船壳换成黑胡桃 做成乌木的外板 深色的柚木')
group({surface:'wood'},
 '原木 木质 木头做的 木船体 未上漆木板 朴素木料 浅色木板 木船 橡木船身 浅黄色木材 天然木纹 原色木壳 原始木头 松木外板 纯木质的船壳 通体实木 木制船体 只用木头',
 '天然木料的外观 舷板本色 手工拼接的木壳')
group({trim:'gold'},
 '金色雕刻 黄金点缀 鎏金浮雕 金箔花纹 黄金装饰 金色花边 金线包边 镀金雕塑 金饰 金色纹饰 金色镶边 金色船首像 黄金雕像 金灿灿的装潢 纯金的船尾雕花',
 '亮金饰边 饰物贴一层金箔 船首雕成金色')
group({trim:'silver'},
 '银色雕花 银质花纹 白银点缀 镀银装饰 银色纹章 银边 银白色雕塑 银色船首像 秘银镶边 浮雕用银色 银光闪闪的花边 银饰 银线装饰 银质雕刻 白银雕像',
 '边框嵌满白银 浮雕全是银制 用银线勾勒船身')
group({trim:'bronze'},
 '铜饰 青铜雕像 铜质浮雕 青铜镶边 铜色的花纹 黄铜装饰 青铜色雕刻 古铜装饰 青铜船首像 铜质花边 雕塑是铜制的 旧铜包边 青铜点缀 仿古铜雕',
 '青铜做的纹饰 船尾有黄铜雕花 饰件全用古铜')
group({trim:'wood'},
 '木雕 木头装饰 木刻花纹 原木雕刻 雕花木饰 橡木船首雕像 木头雕像 装饰全是木头 木质纹章 木制饰条 木质浮雕 只要木刻 木色镶边',
 '原木的饰件 饰品都由木匠雕成 木质的首像')
group({age:'old'},
 '古旧 沧桑 满是锈斑 经年累月 年代久远 饱经风霜 久经沙场 破旧不堪 斑驳的旧船 锈迹斑斑 岁月的痕迹 很旧了 长年海水侵蚀 服役了几十年 被海风吹旧 老旧 褪色 久经风浪 风吹日晒 伤痕累累 残破的外观 磨损严重 长满铜绿 盐水锈蚀 老船',
 '航行几十年的老古董 处处都是锈迹 表层已经风化 木板磨得斑斑驳驳')
group({age:'new'},
 '崭新 刚出船厂 刚下水 新造的 看起来像新船 焕然一新 一尘不染 刚刚完工 刚造好 全新的 刚从船坞出来 恢复如新 没有任何磨损 保养极好 全新出厂 刚翻修完',
 '才建成不久 像昨天才下水的一样 翻新一遍')
group({gloss:'polished'},
 '镜面反光 金属光泽 抛光 光亮如镜 闪闪发亮 亮面 高光泽度 光滑闪耀 擦得锃亮 强烈反光 光芒四射 光可鉴人 表面能照出人影 亮晶晶的 油亮 金属闪烁 镜面质感',
 '抛到像镜子般发亮 表面光洁明亮 反射出海面的光')
group({gloss:'matte'},
 '磨砂 哑光 没有反光 粗糙的表面 暗哑无光 无光泽 雾面 低反光 不要太亮 消光处理 不反光 表面粗糙 低光泽 亚光 去掉高光',
 '不要任何光泽 完全不闪光 表面做磨砂处理')
group({grade:'heavy',surface:'steel'},
 '重甲 重型装甲 全船装甲 厚厚的护甲 防御拉满 全方位保护 加厚装甲 覆盖全身的铠甲 装甲厚实 防御能力极强 装满护板 密不透风的防护 装甲从船头铺到尾 全副武装的装甲船',
 '重装甲覆盖全舰 每个角落都要装甲 整个船身都要有护板')
group({grade:'light',surface:'steel'},
 '轻甲 局部装甲 只有一圈装甲 薄薄的装甲 轻薄护甲 少量装甲 部分金属护板 舷侧小块装甲 薄装甲 只给中段加护甲 仅有窄窄的装甲带',
 '少量的护甲片 只装一小截装甲 局部薄甲')
group({style:'mighty',surface:'steel'},
 '霸气 凶猛霸道 霸气十足 气势逼人 压迫感极强 十分威武 震慑敌人 威慑力强 威猛雄壮 海上霸主 气势磅礴 所向披靡 狰狞可怕 战无不胜 声势浩大 凶悍 让敌人胆寒 横扫大海 威风凛凛 令人恐惧 充满力量感 不怒自威 气场强大 霸主般的威慑 令人敬畏 威势十足 君临天下的压迫气势 凶猛的巨兽 让人望而却步 震撼全场 霸气威武 威严的战舰 气场十足 威风八面',
 '一眼就能吓退敌军 凌厉又威猛 海上无人敢挡')
group({style:'mighty',surface:'steel',grade:'heavy'},
 '坚不可摧 钢铁堡垒 坚固得像城堡 宛如水上的要塞 海上巨兽 像一座漂浮的城池 庞大的战争机器 水上堡垒 重装巨舰 无坚不摧 如同移动的要塞 能顶住猛烈炮击 堡垒般坚实 如山岳般不可撼动 海上的钢铁巨兽 海上坚固堡垒 浮动城堡 船体像厚厚城墙 抵挡重炮攻击 移动的防御工事',
 '能扛住敌方一轮齐射 如一座漂在海面的坚城')
group({style:'regal',trim:'gold'},
 '奢华 华丽 辉煌 宫廷风格 尊贵典雅 金碧辉煌 气派十足 豪华的皇家御舰 贵族排场 国王出巡 帝王座驾 富丽堂皇 陛下的御用旗舰 珠光宝气 尽显皇家风范 华贵的仪仗舰 王者气度 极尽奢靡 庄重尊贵 女王出游',
 '像漂在海上的皇宫 让君主乘坐的仪仗御舟 尽显贵族气派 典雅又豪奢')
group({style:'grim',surface:'dark'},
 '阴森诡异 神秘幽暗 暗黑风格 幽灵船 鬼魅一般潜伏 黑夜里的幽影 阴暗邪恶 冷酷肃杀 阴森森 诡秘 神秘感 黑暗风格 阴冷如幽灵 乌黑如暗夜 恐怖的诅咒船 阴郁冷峻 暗夜刺客 死神的座驾 低调隐蔽的黑影 亡灵战舰',
 '如海雾里的鬼影 带着不祥的气息 凄冷而神秘 夜幕下的幽魂')
group({style:'light'},
 '轻快 轻盈灵动 灵巧 敏捷 修长优雅 轻便 乘风破浪 飘逸的外形 快如闪电 身轻如燕 身姿轻巧 流线型 追求极速 适合快速突袭 轻盈迅捷 猎豹般的速度 像利箭一般飞快 像燕子一样掠过海面 追风的快艇 速度第一',
 '动作灵活的快船 轻盈得像一片叶子 去掉笨重感 来去如风')
group({},
 '大船 小船 中型渔船 远洋探险 战舰 战船 商船 货船 运输船 旗舰 皇家加莱 航海 帆船 大航海时代 风平浪静 桨帆船 近海捕鱼 三桅 双桅 一面三角帆 取消船桨 两层火炮 加一层火炮 货舱更大 不要大炮 长度增加一成 白帆 船帆涂黑 蓝白相间 红帆 黄色风帆 绿色船身 蓝色 横帆 高船舷 加几根桨 风浪中航行 甲板 炮门 宝船 普通船 原样不动 保留原来的船型 船身不变 风格不变 只改尺寸 自由发挥 增加船宽 没有武器 地中海 内河渡船 荷兰风格 远航 用来巡逻 加长船头 索具复杂 一艘 文明时代 历史复原 帆上画狮子 保持帆色 维持原样 保持原来的材质 不换船壳 不改变风格 不要钢铁装甲 不加护甲 取消装甲 不需要金属 不用包铜 别加铁甲 不要太霸气 不要那么华丽 不要太阴森 没有银饰 不要金色装饰 铁制大炮 钢铁色的帆 青铜火炮 银白色的帆 黑帆 金色船帆 满载香料 顺流而下 经过海峡 海上贸易 远洋巡航',
 '原来的木桨不要动 改成三根桅杆 货物堆在甲板上 沿岸贸易 加一面帆 两侧各十六桨 保持船宽 避开暗礁 港内停泊 深蓝色三角帆 低矮的帆船 不想用钢甲')
// Hard negatives: preserve material decisions under edits to unrelated
// parts. Include shipping vocabulary, which also occurs in heavy armour
// prompts, and keep examples of the same words in other contexts.
group({},
 '加装一层甲板 增加船尾楼 上层甲板 宽阔甲板 小巧的船身 远洋的主力战舰 古代海船 普通的战船 水上战舰 靠岸停泊 捕鱼作业 海盗船 船载货物 装满货舱 甲板堆着货箱 木桶装在甲板 木桨推进 桨手划船 木质桅杆 白色船身 两条长桨 帆船的轮廓 保留所有外观 维持原先的材料 沿用原先的船体 外壳保持不变 船的材质不变 保留装饰不动 现有纹饰不要换 不用改船身 材质跟过去一样 誓死守护 沉重的货物 堆满了财宝 船长二十米 船体宽阔 低舷的小艇 高高的船头 近岸防御 触礁 在浅礁间航行 浅滩通行 货物运输 风平浪静 船桨的数量加倍 两侧布满火炮 加两层炮门 炮甲板 双层炮甲板 水线要高 高耸的船舷 舱门开在尾部 舷边栏杆 甲板上放一门大炮 保留原本的船桨 低矮的桅杆 古老的船型 远洋探险家 风帆战列舰 海战用的军船 盖伦帆船 保持所有部位原样 黑色条纹 白色横帆 随机一艘 帆装沿用另一艘船的 三角形大帆 水上航行 大型战斗舰 低矮小船 低平的外形 船头不要动 细长的船体 船壳不作改动 不换装饰材料 更换帆装',
 '')
group({style:'mighty',surface:'steel',grade:'heavy'},
 '能够抵御炮火的攻城舰 水上钢铁长城 如同海上城塞 防护强大的战争要塞 水上战斗堡垒',
 '')
group({style:'light'},'风一般迅疾 航速极快 在风中飞驰 小巧玲珑 游鱼般敏捷 迎风疾驰 轻灵得像飞鸟 身手矫捷 风驰电掣','')
group({age:'old'},'长期暴露在风雨里 表面腐蚀的船板 老化严重 铁锈到处可见 饱受海风摧残 破损的板材 油漆脱落 干裂的老木板 陈年痕迹','')
group({gloss:'matte'},'不要反射阳光 不发亮 不要闪烁 暗淡的质感 没有光亮 防止反光 漆面灰暗 磨砂防眩','')
group({gloss:'polished'},'金属般光滑 涂亮漆 擦亮表面 高亮的表面 抛光过的外表','')
group({surface:'steel'},'钢板制作 冷轧钢材 坚实的钢甲 钢铁蒙皮 精钢外壳一层 钢板做的外壳','')
group({surface:'copper'},'沿船底加铜片 铜皮钉在船板上 水下用铜皮防腐 贴红铜板 覆盖铜片的船底','')
group({trim:'silver'},'木头镶银 银做的雕饰 银子包边 银质嵌饰 船壳有银花纹 亮银色雕刻 银质装潢','')
const held=new Set(['bird-junk','galliot','lorcha','round-caravel','skipjack','skuldelev-6'])
const byID=new Map(cards.map(c=>[c.id,styleContext(c.baseline)]))
const rows=[],seen=new Set()
for(const split of ['train','test']){
  const train=split==='train',rng=random(train?1752:8874)
  const names=[...byID.keys()].filter(k=>held.has(k)!==train)
  const pick=a=>a[Math.floor(rng()*a.length)]
  const emit=(phrase,labels)=>{
    const [text]=stylePhrases(phrase)
    if(!text||seen.has(text))return
    seen.add(text)
    for(let i=0;i<(train?4:2);i++){
      const card=i===0?null:pick(names)
      rows.push({split,card,text,context:byID.get(card)??styleContext(null),labels})
    }
  }
  if(train){
    for(const kind of ['战斗','远航','武装','冒险','贸易','海盗','商用','运输','皇家','快速','防卫']){
      for(const prefix of ['双桅','三桅','一艘','单桅','小型','大型']){
        emit(prefix+kind,{})
        emit(prefix+kind+pick(['船','舰','帆船','盖伦','快船']),{})
      }
    }
    for(const obj of ['材料','甲板','船身','外壳','原来的风格','所有雕饰','龙骨','桅杆','帆装','船板','颜色','木桨','两舷','炮门','装饰','灯具','船尾','船首像','船头','舷侧']){
      for(const verb of ['不改','保留','别动','维持','不改变'])emit(verb+obj,{})
      for(const tail of ['沿用旧的','不要换','照旧','别改','维持原有设计'])emit(obj+tail,{})
    }
    for(const obj of ['装甲','铁壳','钢铁','铁甲','银色浮雕','华丽','霸气','锈迹','银边','铜皮','重甲','包铜','镀金']){
      for(const verb of ['取消','不要','不用','无需','别加','不需要','不想要'])emit(verb+obj,{})
    }
    for(const vessel of ['帆船','战舰','桨船','巡逻船','小艇','护卫舰','商船','战斗舰','运输船','战船']){
      for(const n of ['大型','小型','双桅','三桅','古代','两层甲板的','宽阔的','低矮','改成','一艘'])emit(n+vessel,{})
    }
  }
  for(const g of families)for(const phrase of g[split].filter(Boolean)){
    emit(phrase,g.labels)
    if(!train){emit('我想让它显得'+phrase,g.labels);continue}
    for(const prefix of ['希望','我想要','有点','看起来','更','整体偏向'])if(rng()<.44)emit(prefix+phrase,g.labels)
    for(let i=0;i<3;i++){
      const other=pick(families)
      if(!Object.keys(g.labels).length||!Object.keys(other.labels).length||Object.keys(other.labels).some(k=>k in g.labels))continue
      emit(phrase+pick(['又','且','的','配上','并带有',''])+pick(other[split]),{...g.labels,...other.labels})
    }
  }
}
writeFileSync(dir+'/styles.json',JSON.stringify({revision:styleRevision,held:[...held],rows}))
writeFileSync(dir+'/sea-wear.json',JSON.stringify(seaWear(rows)))
writeFileSync(dir+'/compositions.json',JSON.stringify(compositionData()))
console.log(rows.length,'samples',seen.size,'distinct phrases',rows.filter(r=>r.split==='test').length,'held out')
