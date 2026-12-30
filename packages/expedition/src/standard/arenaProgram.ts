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

type Listing = {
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
  s10: {
    weight: 6,
    a: guest('铃儿响', '锣没敲，铃先响了。', 'pet_abao'),
    b: swift,
    markets: ['heavy', 'quick'],
    line: '裁判举着锤子。「我还没动呢。」',
    end: '「你俩刚才坐反了？」裁判席上的稚壳鸡认真地点了一下头。',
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
