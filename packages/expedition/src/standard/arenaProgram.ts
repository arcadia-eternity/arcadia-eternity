import type { ArenaProp } from '../run/arenaSchema'
import type { Run } from '../run/state'

interface Billing {
  name: string
  clue: string
  species?: string
  hidden?: boolean
  members?: [string, string]
}
function chick(name: string, clue: string): Billing {
  return { name, clue, species: 'pet_zhikejji' }
}
function guest(name: string, clue: string, species: string): Billing {
  return { name, clue, species, hidden: true }
}
const swift = chick('快刀', '锣还没响，已经撞了一次门。')
const iron = chick('铁饭碗', '把厚的那面蛋壳转到了前头。')

export const counterGuests = [
  { species: 'pet_chilunying', line: '齿轮鹰从周扒皮肩上飞到了你肩上。「说好给我带来好运的，怎么还换边呢？」' },
  { species: 'pet_jinli', line: '周扒皮抱着鱼缸转了三圈。「你们说的转发锦鲤，到底是往哪边转？」' },
  { species: 'pet_abao', line: '周扒皮看了看柜台上的铃儿响，又看了看你的票根。「你给谁招的财？」' },
  { species: 'pet_xiaojie', line: '「你看，连小结都替我心疼。」小结苦着脸数完了钱。它今天特别开心。' },
]

type Listing = {
  title?: string
  a: Billing
  b: Billing
  markets: ArenaProp[]
  line: string
  end: string
  weight?: number
  since?: number
}

export const labels: Record<ArenaProp, { name: string; clue: string }> = {
  close: { name: '险胜', clue: '胜者只剩 1～5 点体力' },
  quick: { name: '速战速决', clue: '五回合内分出胜负' },
  comeback: { name: '后来居上', clue: '先挨打的一方获胜' },
  heavy: { name: '一击过半', clue: '单次命中扣掉至少一半最大体力' },
  fifth: { name: '拖堂', clue: '练习生在第 5 回合出手' },
  pair: { name: '一对', clue: '选手首次掷出一对，豹子不算' },
  solo: { name: '原班人马', clue: '双胞胎首发独自取胜' },
  threePointer: { name: '再投一个', clue: '詹姆斯第二次使出胆寒三分' },
  firstRelay: { name: '超过24', clue: '第一次协作接力扣掉超过 24 点体力' },
  thirdLetter: { name: '还有一封', clue: '塔比丘第三次使出普通信件' },
  unison: { name: '异口同声', clue: '两只猫第 3 回合使出同一招' },
}

// First damage currently follows the same side in these matchups. Keep tracking
// comeback in the samples, but don't sell a second copy of the winner ticket.
// The left column here identifies the featured fighter, independently of its drawn corner.
export const program: Record<string, Listing> = {
  n1: {
    a: swift,
    b: iron,
    markets: ['close', 'quick'],
    line: '快刀的壳上多了一道印。铁饭碗说是门撞的。',
    end: '「门钱记谁账上？」两只鸡齐刷刷地看向周扒皮。',
  },
  n2: {
    a: chick('沙里滚', '正往壳里灌沙子。'),
    b: iron,
    markets: ['quick', 'close'],
    line: '「铁饭碗最擅长挡撞击。哎，那边怎么开始扬沙了？」',
    end: '铁饭碗把头一低，倒出了半斤沙子。',
  },
  n3: {
    a: chick('偏头痛', '一直盯着同一条裂缝。'),
    b: chick('慢半拍', '第二声锣才肯抬头。'),
    markets: ['quick', 'close'],
    line: '慢半拍在打盹。偏头痛走过去，把它的壳挪正了。',
    end: '裁判宣布比赛结束。慢半拍这才向观众鞠了开场的躬。',
  },
  n4: {
    a: chick('过路的', '行李都没放下，起手爱撞人。'),
    b: swift,
    markets: ['quick', 'close'],
    line: '「两位赶时间的，要不先把车票交我保管？」',
    end: '锣声刚落，过路的拎起行李就跑。快刀居然没追上。',
  },
  s1: {
    weight: 8,
    a: chick('晴天', '羽毛里有细小的电光。'),
    b: swift,
    markets: ['heavy', 'quick', 'close'],
    line: '「今日晴。拿铁伞的客人，麻烦坐远点。」',
    end: '周扒皮抬头看了一眼天。「……顶棚的钱谁出？」',
  },
  s2: {
    weight: 10,
    a: chick('常胜', '履历上写着六次投降、零负。'),
    b: swift,
    markets: ['close', 'quick'],
    line: '「上回这位一开口，两边的怒气就全没了。」',
    end: '售票员刚要开抽屉，周扒皮按住他的手。「再念念，『投降』前面那两个字。」',
  },
  s3: {
    weight: 10,
    a: chick('手气好', '叼走了柜台上的骰盅。'),
    b: swift,
    markets: ['pair', 'quick', 'heavy'],
    line: '「等会儿，选手怎么也排上队了？」',
    end: '「它押了谁？」周扒皮低头翻了翻票根。「它押自己第一把出一对。」',
  },
  s4: {
    weight: 8,
    a: chick('轻量级', '称完重又加了十碗饭。'),
    b: chick('扫堂腿', '一直在看对面的脚。'),
    markets: ['heavy', 'quick', 'close'],
    line: '司磅员写完体重，特意在十位数前面留了个空。',
    end: '司磅员在前面添了个 1。「好了，纸没换。」',
  },
  s5: {
    weight: 8,
    a: chick('来吃饭的', '签名是一枚沾油的爪印。'),
    b: swift,
    markets: ['quick', 'heavy'],
    line: '「鸡食按只领。这位已经来过四次了。」',
    end: '「你早说你是浣狸呀。」周扒皮又舀了一大勺。「那个盆大。」',
  },
  s6: {
    weight: 7,
    a: chick('幼年组冠军', '参赛证今天到期。'),
    b: swift,
    markets: ['quick', 'heavy'],
    line: '裁判一手捏着红章，一手攥着秒表。',
    end: '裁判划掉了「幼年组」三个字。「这场算你的，下场归隔壁。」',
  },
  s7: {
    weight: 5,
    a: chick('练习生', '练习时长，两年半。'),
    b: swift,
    markets: ['fifth', 'quick', 'heavy'],
    line: '场务抬来一块画着白线的木板。「谁点的中场节目？」',
    end: '周扒皮把报名单翻了过来。「中场休息……谁把你叫过来的？」',
  },
  s8: {
    weight: 9,
    a: guest('普通沙地鸡', '写着请勿激怒，纸角有焦痕。', 'pet_loulan'),
    b: swift,
    markets: ['quick', 'heavy'],
    line: '后排有人喊了一声：「这也算鸡？」',
    end: '周扒皮翻开图鉴。「生活在沙地鸡群中的异类。下一位还有什么异议？」',
  },
  s9: {
    weight: 7,
    a: guest('负一岁', '破壳日期填的是明天。', 'pet_yuandan'),
    b: swift,
    markets: ['heavy', 'quick'],
    line: '入口斜坡上滚下来一个圆滚滚的东西。',
    end: '「等会儿，谁给它签的字？」',
  },
  s11: {
    weight: 4,
    a: guest('一个蛋', '圆的，碰起来有电。', 'pet_yuandan'),
    b: guest('一个粽子', '叶子里裹着蛋黄鲜肉。', 'pet_baoxiaozong'),
    markets: ['heavy', 'quick'],
    line: '周扒皮从窗口接过一张小票。「一个蛋，一个粽子。齐了！」',
    end: '门口探进来一个脑袋。「我说我早饭呢？」',
  },
  s12: {
    weight: 12,
    a: { name: '小铁锤', clue: '挑了一块趁手的飞石。', species: 'pet_mogu' },
    b: { name: '不败将军', clue: '一直盯着柜台上的钥匙。', species: 'pet_shazhihe' },
    markets: ['heavy', 'close'],
    line: '「请勿将钥匙悬挂在低处。尤其是钱箱钥匙。」',
    end: '沙之鹤叼着一串钥匙，莫古脚边躺着一把锁。「我这回真没锁门！」「那是钱箱。」',
  },
  s13: {
    weight: 6,
    a: { ...chick('双胞胎', '两只接力，倒下一只再换。'), members: ['哥哥', '也是哥哥'] },
    b: chick('擂主', '单独应战，没带替补。'),
    markets: ['solo', 'quick', 'heavy'],
    line: '两只接力对一只擂主。两份报名表上，连名字都一模一样。',
    end: '「刚才那位是哥哥。」「他也说他是哥哥。」',
  },
  s14: {
    since: 2,
    weight: 7,
    a: { name: '哈基米', clue: '骰盅里装着三个音。', species: 'pet_abao' },
    b: { name: '圆头耄耋', clue: '闻着鸡食味翻墙进来的野猫。', species: 'pet_acai' },
    markets: ['pair', 'heavy', 'quick'],
    line: '周扒皮挂好「正宗斗鸡」的招牌，低头数了数。「怪了，报名的猫明明只有一只。」',
    end: '「鸡呢？」「被它俩吃了。」',
  },
  s15: {
    since: 2,
    weight: 6,
    a: { ...chick('叮咚鸡', '报名时对着喇叭念了两遍。'), members: ['叮咚鸡', '大狗叫'] },
    b: swift,
    markets: ['heavy', 'quick', 'close'],
    line: '「我就报个名，怎么还得带身份证？」',
    end: '「刚才不是说只报了一只鸡吗？」周扒皮把喇叭递过去。「你没听完。」',
  },
  s16: {
    since: 3,
    weight: 7,
    title: '狂野，震撼亚洲',
    a: { name: '紫金24号', clue: '护肘磨穿了两副，球还是新的。', species: 'pet_changbihou' },
    b: { name: '詹姆斯', clue: '从更衣室走到球场，一下球也没拍。', species: 'pet_zhanmusi' },
    markets: ['threePointer'],
    line: '裁判拍了拍球。「两位，有意见请一个一个说。」詹姆斯点了点头。二十四号也点了点头。记录员老吴戴上了耳机。',
    end: '二十四号指着詹姆斯的脚。「走步！」詹姆斯捂着脸，指着二十四号的胳膊。「肘部！肘部！」老吴摘下耳机。「记上了。詹姆斯走步三次。」',
  },
  s17: {
    since: 3,
    weight: 7,
    title: '空中接力',
    a: { name: '24号航班', clue: '机上只有一名乘客。左右各伸出一只肘子。', species: 'pet_kelipu' },
    b: { name: '埃鲁达克', clue: '证件照上只有一座山。仔细看，山在笑。', species: 'pet_ailudake' },
    markets: ['firstRelay'],
    line: '「周老板，斗鸡场怎么还卖机票？」「我卖的是斗鸡票。」一架克里普停在检票口。「……直升机也算？」\n广播响了。「请紫金二十四号乘客把肘部收回机舱内。我们准备起飞了。」',
    end: '「已顺利抵达山的另一侧。」「这么快就绕过去了？」机组沉默了一会儿。「直达。」',
  },
  s18: {
    since: 3,
    weight: 7,
    title: '过时信件',
    a: { name: '塔比丘', clue: '邮包是新的，信封已经黄了。', species: 'pet_tabiqiu' },
    b: { name: '贾君鹏', clue: '出门前说只玩最后一把。', species: 'pet_duopuli' },
    markets: ['thirdLetter'],
    line: '塔比丘摊开一封边角起毛的信。「周老板，这地址以前是不是个网吧？」「是。你找几号机？」',
    end: '周扒皮摸出最后一封。「这封怎么没贴邮票？」塔比丘擦了擦汗。「这封她本人送来了。」',
  },
  s19: {
    since: 3,
    weight: 7,
    title: '三十年河东',
    a: { name: '小树根', clue: '报名表上，『场地设施』被划掉，改成了『选手』。', species: 'pet_xiaoshugen' },
    b: { name: '布鲁托', clue: '自带座位。坐了好几年了。', species: 'pet_bulutuo' },
    markets: ['quick'],
    line: '布鲁托照例往小树根头上一坐。裁判敲了敲桌子。「两位选手请分开落座。」',
    end: '「还有什么想对布鲁托说的吗？」树根使者想了想。「坐啊。」',
  },
  s20: {
    since: 3,
    weight: 7,
    title: '吴一把',
    a: { name: '墙里老吴', clue: '隔着网，谁来也不好使。', species: 'pet_acai' },
    b: { name: '墙外老吴', clue: '上次网倒了，它先把网扶了起来。', species: 'pet_acai' },
    markets: ['unison'],
    line: '周扒皮把铁丝网往旁边一抽。两只猫同时低下头，开始舔毛。他把网插回去。「老——吴——！」',
    end: '隔壁摊主实在听不下去了，进场抽走了烤网。两只猫同时低头舔毛。\n周扒皮打开钱箱。「退钱，退钱。」\n「还打吗？」「等他烤完这拨。」',
  },
}

export function welcome(run: Run) {
  if (run.team.some(m => m.species === 'pet_juchuimogu' || m.species === 'pet_shahuangniao'))
    return '周扒皮看了看你的队伍，默默摘下了钱箱上的锁。'
  if (run.team.some(m => m.species === 'pet_zhikejji'))
    return '你的稚壳鸡刚探出头，周扒皮就递来一张排班表。「换班的从后门进。」'
  if (run.seenEvents?.includes('track-champions'))
    return '旧铁牌上的锤印还在。周扒皮拍拍新看台。「笼子全拆啦，今儿都自己来报名！」'
  return '旧铁笼拆成了看台，铁牌上还留着一道锤印。刚吃完鸡食的稚壳鸡正从你脚边往外溜。'
}
