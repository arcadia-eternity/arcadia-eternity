import { timingWeight, weightedChoice, type EventTiming } from '../world/eventPacing'
import { giftChoices, guestAlternatives } from './guestGifts'
import { addCapsules, capsuleSupply } from '../run/capture'
import { Element } from '@arcadia-eternity/const'
import { duelChoices, guestPrize } from './guestDuels'
import type { Profile } from '../profile/profile'
import { page, scout } from './series'
import type { EventOption, EventContext, RoadEvent } from '../world/events'
import { encounter, escortLineup } from '../run/state'
import { encounterFor, loadout } from '../world/roster'
import { schedule } from '../world/schedule'
import { accept, pass } from './expeditions'
import { habitats } from './habitats'
import { join, remember } from './growthEvents'

// See event-production.md for the original QuestConfig and ItemConfig references.
interface Story {
  timing: EventTiming
  fixedForm?: boolean
  dream?: boolean
  requiresBait?: boolean
  foe?: string
  squad?: string
  region: string
  species: string[]
  kind: 'catch' | 'duel' | 'gift' | 'escort'
  location: string
  title: string
  text: string
  label: string
}

const barrier: Story = {
  region: 'water',
  species: ['pet_naipu'],
  kind: 'escort',
  location: '脉流之瀑',
  title: '水脉守卫战',
  timing: 'adventure',
  text: '两只精灵在黑水里挣扎，一头撞上了结界。耐普图隆迎着水流站稳了脚跟。「你守左边，我守右边。再撑一会儿，清水就要下来了！」',
  label: '和耐普图隆并肩作战',
}
const guardian = 'pet_naiputulong'
const guardTurns = 3
const stories: Story[] = [
  {
    region: 'ground',
    species: ['pet_jiujiu'],
    fixedForm: true,
    kind: 'duel',
    location: '实验室',
    title: '精灵胶囊',
    timing: 'meeting',
    text: '伊娃博士拦住你掏胶囊的手。「别急。先把体力压低，才更容易捉住它。啾啾，陪我们练一次！」',
    label: '参加对战练习',
  },
  {
    region: 'grass',
    species: ['pet_xiaoyuetu'],
    kind: 'gift',
    location: '荆棘小道',
    title: '暗夜的诅咒',
    timing: 'growth',
    text: '晓晓把夜明珠放进合体容器。天快亮了，再过一会儿，它和月月就又看不见彼此了。博士说还差一点荧光。',
    label: '采来荧光，帮晓晓和月月合体',
  },
  {
    region: 'wind',
    species: ['pet_haixiaokui'],
    foe: 'pet_haikui',
    kind: 'duel',
    location: '流离街',
    title: '海小葵的喷嚏',
    timing: 'localMeeting',
    text: '海葵打了个大喷嚏，整条街的招牌都在晃。',
    label: '迎战海葵',
  },
  barrier,
  {
    region: 'grass',
    dream: true,
    species: ['pet_gusi'],
    kind: 'catch',
    location: '荆棘林',
    title: '小小葵的梦境',
    timing: 'steady',
    text: '夜深了，法拉掀开一片叶子。小小葵梦里的荆棘正一圈圈收紧。',
    label: '跟法拉入梦',
  },
  {
    region: 'water',
    dream: true,
    species: ['pet_hema'],
    kind: 'catch',
    location: '幻彩珊瑚',
    title: '乌达的梦境',
    timing: 'steady',
    text: '法拉带你潜入白雾。乌达仰着头，想跟荷玛学飞。',
    label: '追上荷玛',
  },
  {
    region: 'wind',
    species: ['pet_salan'],
    kind: 'duel',
    location: '旋云之冠',
    title: '最强训练师之战',
    timing: 'localChallenge',
    text: '萨兰古尔把小伙伴推上前。「你们总爱比谁的精灵厉害。等刚铎回来，我也上场，咱们比比谁更会指挥？」',
    label: '先和萨兰切磋',
  },
  {
    region: 'fly',
    species: ['pet_fenfen'],
    squad: 'pet_geleifen',
    kind: 'duel',
    location: '空港',
    title: '葛雷芬兵团',
    timing: 'challenge',
    text: '哨声一响，六只葛蕾芬齐刷刷地收拢双翼。「芬芬，去场边看仔细。能打赢我们六个，你就跟他们去护航。」',
    label: '挑战六只葛蕾芬',
  },
  {
    region: 'fly',
    species: ['pet_sasa'],
    squad: 'pet_saber',
    kind: 'duel',
    location: '飞翼氏族主城',
    title: '萨伯尔兵团',
    timing: 'challenge',
    text: '萨萨刚要出列，六只萨伯尔同时展开翅膀，挡住了城门。「今天由我们六个守门。谁能闯过去，你就跟谁出发。」',
    label: '挑战六只萨伯尔',
  },
  {
    region: 'fly',
    species: ['pet_qiuding', 'pet_badu'],
    kind: 'duel',
    location: '三八擂台',
    title: '三八双雄表演赛',
    timing: 'adventure',
    text: '丘丁和巴度各守一角。裁判举起旗子，等你点名。',
    label: '挑战',
  },
  {
    region: 'ground',
    species: ['pet_dudu'],
    kind: 'gift',
    location: '实验室',
    title: '爱上捉迷藏',
    timing: 'meeting',
    text: '屏幕上只剩最后一处藏身点。试管架下露出一截尾巴。',
    label: '找到嘟嘟',
  },
  {
    region: 'ground',
    species: ['pet_pangpang'],
    kind: 'catch',
    location: '游戏室',
    title: '酒鬼胖胖',
    timing: 'growth',
    text: '果汁桶在桌下自己打起了嗝。',
    label: '移开桶盖',
  },
  {
    region: 'shadow',
    species: ['pet_abu'],
    kind: 'catch',
    location: '南瓜灯街',
    title: '万圣夜的脚步',
    timing: 'localMeeting',
    text: '最后一盏南瓜灯跟着你走过了三条街。',
    label: '回头捉阿布',
  },
  {
    region: 'fire',
    requiresBait: true,
    species: ['pet_huohuazai'],
    kind: 'catch',
    location: '赤链山脉',
    title: '赤链山脉垂钓',
    timing: 'meeting',
    text: '鱼线猛地一沉，水面蹿出一串火花。',
    label: '用赤色小鱼垂钓',
  },
  {
    region: 'ice',
    species: ['pet_qiaoba'],
    kind: 'catch',
    location: '姜饼城',
    title: '雪橇上的客人',
    timing: 'meeting',
    text: '姜饼屑一直撒到雪橇底下。',
    label: '掀开礼物袋',
  },
  {
    region: 'grass',
    species: ['pet_yinji'],
    kind: 'duel',
    location: '幻影崖',
    title: '第101次挑战',
    timing: 'growth',
    text: '石壁上刻满一百道划痕。你刚摆好架势，因吉就伸出一根指头。「这回……能让我先跑一步吗？」',
    label: '陪它再战一次',
  },
  {
    region: 'ground',
    species: ['pet_mimi'],
    kind: 'catch',
    location: '禁食山脚',
    title: '大胃王复出',
    timing: 'adventure',
    text: '山脚的干粮一袋接一袋地瘪了下去。',
    label: '守在粮袋旁',
  },
  {
    region: 'psychic',
    species: ['pet_mika'],
    kind: 'duel',
    location: '时空裂隙',
    title: '穿越时空',
    timing: 'localAdventure',
    text: '米咔从裂隙里摔出来，扑了个空。「咦？刚才站在最前面的，明明就在这儿呀！」',
    label: '陪米咔切磋',
  },
  {
    region: 'fire',
    species: ['pet_kaise'],
    kind: 'duel',
    location: '火焰山',
    title: '火焰山激斗',
    timing: 'adventure',
    text: '玛里趴在护栏上数火神奖章。「还差一枚！」凯瑟在对岸举起最后一枚，脚下的熔岩已经漫上赛道。',
    label: '接受挑战',
  },
  {
    region: 'water',
    species: ['pet_moumou'],
    kind: 'catch',
    location: '漩涡谷地',
    title: '钓鱼大赛',
    timing: 'meeting',
    text: '浮标绕着漩涡转了三圈。',
    label: '拉起鱼线',
  },
  {
    region: 'grass',
    species: ['pet_weiwei'],
    kind: 'gift',
    location: '农场',
    title: '神猪降临',
    timing: 'meeting',
    text: '维维拱开菜园的门，鼻尖还顶着一只空碗。',
    label: '分给维维一份晚饭',
  },
  {
    region: 'ice',
    species: ['pet_zhanmu'],
    kind: 'gift',
    location: '冰脊山脉',
    title: '坚强的真正含义',
    timing: 'adventure',
    text: '冰沁酋长说，琳达把族人托付给了那尊雕像。山谷里，詹姆喊哑了嗓子，仍在等失散的伙伴答应一声。',
    label: '陪詹姆搜寻幸存者',
  },
  {
    region: 'fly',
    species: ['pet_kala', 'pet_pala'],
    kind: 'duel',
    location: '争霸赛会场',
    title: '精灵王争霸赛',
    timing: 'challenge',
    text: '闭幕钟已经敲响，两名选手还想再打一场。',
    label: '邀请加赛',
  },
  {
    region: 'psychic',
    species: ['pet_yingfei'],
    kind: 'gift',
    location: '开学典礼',
    title: '新学期礼物',
    timing: 'localMeeting',
    text: '英菲叼着新生名册，正等着有人领它去报到。',
    label: '带英菲报到',
  },
  {
    region: 'bug',
    species: ['pet_bogu', 'pet_lanji'],
    kind: 'gift',
    location: '普兰特山麓',
    title: '山脚的果园',
    timing: 'localMeeting',
    text: '果实熟了，卜古和兰吉在树下等人帮忙。',
    label: '和它一起收果子',
  },
  {
    region: 'fire',
    species: ['pet_masha', 'pet_lanbo', 'pet_shajie', 'pet_lafa'],
    kind: 'duel',
    location: '神龙火圈',
    title: '龙鳞火圈',
    timing: 'challenge',
    text: '水面、雷云、沙地、风口，四道火圈一齐亮起。裁判挥旗：「挑一道，按守圈人的规矩来！」',
    label: '挑战',
  },
  {
    region: 'grass',
    species: ['pet_teluyi'],
    kind: 'duel',
    location: '权力之帐',
    title: '特鲁伊的挑战',
    timing: 'challenge',
    text: '特鲁伊守在帐前，只肯跟赢过它的人同行。',
    label: '应战',
  },
  {
    region: 'sand',
    species: ['pet_xiongji'],
    fixedForm: true,
    kind: 'duel',
    location: '赛场外',
    title: '打爆吉祥物',
    timing: 'adventure',
    text: '熊吉把拳套丢给你，指了指记分牌。「上回那家伙用了三回合。你想破纪录，还是陪我热热身？」',
    label: '和熊吉对练',
  },
  {
    region: 'sand',
    species: ['pet_biqiu'],
    kind: 'gift',
    location: '新兵营',
    title: '新兵招募令',
    timing: 'growth',
    text: '比丘把绿色邮帽摆正，往招募令上按了枚爪印。「报到之前，能陪我送第一封信吗？」',
    label: '签下搭档契约',
  },
  {
    region: 'psychic',
    species: ['pet_xiaoma'],
    kind: 'gift',
    location: '画室',
    title: '我画你猜',
    timing: 'localMeeting',
    text: '画布上多出四个蹄印，画笔还在自己跑。',
    label: '猜出画里的小马',
  },
  {
    region: 'psychic',
    species: ['pet_xiaoxiang'],
    kind: 'gift',
    location: '多茨莫商店',
    title: '橡皮神君',
    timing: 'steady',
    text: '货架上的价签全被擦空了，小橡递来半截铅笔。「小马说，补好一张就付工钱。你想要胶囊，还是赛尔豆？」',
    label: '帮小橡补好价签',
  },
  {
    region: 'bug',
    species: ['pet_xiuxiu_344'],
    kind: 'catch',
    location: '后花园',
    title: '寻找稀有精灵',
    timing: 'localAdventure',
    text: '一根彩线穿过露珠，在草叶背面绣出了爪印。',
    label: '沿彩线追踪',
  },
  {
    region: 'shadow',
    species: ['pet_safu'],
    kind: 'duel',
    location: '深渊入口',
    title: '深渊派对',
    timing: 'localChallenge',
    text: '萨弗把请柬夹在两指之间，背面写着擂台规则。',
    label: '赢下入场赛',
  },
  {
    region: 'water',
    species: ['pet_nana'],
    kind: 'gift',
    location: '珊瑚路',
    title: '海底庆典',
    timing: 'meeting',
    text: '娜娜在空荡荡的会场收拾散落的珍珠。',
    label: '帮娜娜串好项链',
  },
  {
    region: 'ice',
    species: ['pet_gulu'],
    kind: 'gift',
    location: '冰脊山脉',
    title: '雪夜来客',
    timing: 'meeting',
    text: '咕噜躲在营火照不到的地方，冷得直哆嗦。',
    label: '分给咕噜一条围巾',
  },
  {
    region: 'wind',
    species: ['pet_pade'],
    kind: 'duel',
    location: '天空竞技场',
    title: '荣誉之战',
    timing: 'localChallenge',
    text: '帕德把荣誉徽章放在擂台中央，等你上场。',
    label: '赢得帕德认可',
  },
  {
    region: 'shadow',
    species: ['pet_yide'],
    kind: 'catch',
    location: '影月林',
    title: '神秘伊特',
    timing: 'localAdventure',
    text: '树影里传来伊特的叫声，地上却留着另一种脚印。',
    label: '辨认伊德的脚印',
  },
  {
    region: 'bug',
    species: ['pet_bajiaohou'],
    kind: 'gift',
    location: '精灵训练营',
    title: '愤怒的小猴',
    timing: 'steady',
    text: '「我就爱发火，怎么啦！」芭蕉猴把香蕉皮扔到你脚边。你转身要走，它又一把拽住了你的背包。',
    label: '收留芭蕉猴',
  },
  {
    region: 'psychic',
    species: ['pet_yuemi', 'pet_semi'],
    kind: 'gift',
    location: '拜访日',
    title: '两封回信',
    timing: 'localMeeting',
    text: '约咪和瑟咪把两封信摆在起跑线上。「你陪一个走，另一个抄小路。咱们比比谁先到！」',
    label: '陪它送信',
  },
  {
    region: 'fire',
    species: ['pet_huayan'],
    kind: 'gift',
    location: '庆典会场',
    title: '两周年闭幕式',
    timing: 'steady',
    text: '最后一束烟火还没升空，花焰等着你一起倒数。',
    label: '和花焰点亮夜空',
  },
  {
    region: 'water',
    species: ['pet_ailisi'],
    kind: 'duel',
    location: '水系主城',
    title: '爱丽斯的挑战',
    timing: 'challenge',
    text: '爱丽斯把名牌立在喷泉边。「换人随你。可这块牌子的主人一倒下，我就收走它。」',
    label: '越线应战',
  },
  {
    region: 'shadow',
    species: ['pet_anyuetu'],
    kind: 'catch',
    location: '暗黑骰子星',
    title: '月下的骰子',
    timing: 'steady',
    text: '暗月兔把一张扭蛋券压在起点，自己跳到终点。「你跑得过我，还是手气比我好？」',
    label: '追赶暗月兔',
  },
  {
    region: 'grass',
    species: ['pet_baoxiaozong'],
    kind: 'gift',
    location: '水仙草界',
    title: '端午包粽子',
    timing: 'meeting',
    text: '一片粽叶晃了晃，里面传来细小的催促声。',
    label: '系好粽绳',
  },
  {
    region: 'bug',
    species: ['pet_dayanzai', 'pet_maoguai'],
    kind: 'gift',
    location: '农场',
    title: '农场里的怪声',
    timing: 'localMeeting',
    text: '谷仓传来一长一短两声喷嚏。草堆里睁开一只大眼睛，横梁上飘下一团毛。',
    label: '邀请同行',
  },
  {
    region: 'wind',
    species: ['pet_leike'],
    kind: 'gift',
    location: '许愿台',
    title: '十万心愿',
    timing: 'localMeeting',
    text: '雷克还守着最后一张没有挂上去的心愿卡。',
    label: '帮雷克挂好心愿',
  },
]

const source = (story: Story) =>
  [
    habitats.find(h => h.id === story.region)!.name,
    story.location,
    story.title +
      (story.requiresBait ? '（先完成草目钓鱼爱好者）' : '') +
      (story.dream ? '（夜间营地，需法拉或其进化形态在队）' : ''),
  ].join(' · ')

// A single regional roll keeps large groups from crowding out other road events.
export const guestStories: RoadEvent = {
  id: 'guest-stories',
  group: 'guest',
  repeatable: true,
  reward: guestPrize,
  friendly: {
    lineup: escortLineup,
    seenKey: 'guest/' + barrier.species[0],
    choice: 'guard',
    build(content, run) {
      const world = content.world!
      const { region, level } = schedule(world, run, run.path!)[0]
      const stop = { id: barrier.title, location: barrier.location, region, level }
      const fight = encounterFor(content, run, {
        ...stop,
        kind: 'trainer',
        roster: ['pet_haikui', world.grow('pet_haixiaokui', level)],
      })
      const [ally] = encounterFor(content, run, { ...stop, kind: 'wild', roster: [guardian] }).enemies
      return encounter.parse({ ...fight, ally, escortTurns: guardTurns })
    },
  },
  recruitOnMiss: choice => choice === 'wager',
  contracts: true,
  recruits: stories.flatMap(story => story.species.map(species => ({ species, source: source(story) }))),
  offer(ctx) {
    const { region, camp, world, current, content, rng, openSlots } = ctx
    const at = openSlots[0]
    if (camp || at === undefined) return
    const visit = current.run.visit
    if (
      visit?.id === 'guest-stories' &&
      visit.choice === 'guard' &&
      visit.wins === current.run.wins &&
      visit.result === 'won'
    )
      return {
        title: barrier.title,
        location: barrier.location,
        speaker: guardian,
        text: '黑水褪去，两只精灵打了个滚，顺流游远了。耐普图隆朝你身后扬了扬下巴。「喂，左边归你守。怎么还漏了一只？」一只耐普正悄悄跟在你脚边。',
        options: [join(ctx, barrier.species[0], source(barrier), 'join', '带耐普一起走', barrier.location), pass],
      }
    // Reconstruct a saved guest dialogue using the original draw pool. New dreams start at camp.
    const legacyDream =
      current.run.eventPage?.id === 'guest-stories' &&
      !current.run.eventPage.campDreams &&
      current.run.team.some(m => content.forSpecies(m.species)?.starter === 'pet_fala')
    const local = stories.filter(
      s =>
        !current.run.seenEvents?.includes('guest/' + s.species[0]) &&
        s.region === region &&
        (!s.dream || legacyDream) &&
        (!s.requiresBait || hasBait(current.profile)),
    )
    const unseen = local.filter(s => s.species.some(id => !current.profile.collection[content.forSpecies(id)!.id]))
    const candidates = unseen.length ? unseen : local
    if (!candidates.length) return
    // Replaying an open dialogue must recover the same story and choice path.
    const pageState = current.run.eventPage
    const story =
      pageState && !pageState.weightedGuests
        ? rng.shuffle(candidates)[0]
        : weightedChoice(candidates, rng, s => timingWeight(s.timing, current.run.wins + 1))
    const { title, text, kind } = story
    const location = story.dream ? title : story.location
    const base = {
      title,
      location: story.location,
      seenKey: 'guest/' + story.species[0],
      cast: story.species.length > 1 ? story.species : undefined,
    }
    if (kind === 'escort') {
      const full = current.run.team.filter(m => m.hp > 0).length > escortLineup.limit
      return {
        ...base,
        text,
        speaker: guardian,
        options: [
          {
            key: 'guard',
            label: story.label,
            detail: `双打${full ? ' · 己方前 ' + escortLineup.limit + ' 只参战' : ''} · 守住 ${guardTurns} 回合或击败对手，可招募耐普。耐普图隆倒下则结束事件，战后体力不变`,
            apply: c => c,
          },
          pass,
        ],
      }
    }
    const options = story.species.map(species => {
      const name = world.name(species)
      const label = story.label + (story.species.length > 1 ? ' · ' + name : '')
      if (kind === 'gift') return join(ctx, species, source(story), species, label, location)
      const stage = {
        at,
        title,
        location,
        ...(story.fixedForm && { form: 'fixed' as const }),
        roster: story.squad ? Array<string>(6).fill(story.squad) : [story.foe ?? species],
        recruit: species,
      }
      if (kind === 'duel') return accept(species, label, { ...stage, detail: '胜利后招募' + name })
      return wildGuest(ctx, species, title, location, label, at, story.fixedForm)
    })
    const [guest] = options
    const { run } = current
    const branch = (...extra: EventOption[]) => ({ ...base, text, options: [...options, ...extra, pass] })
    if (guest.key === 'pet_jiujiu') {
      const practice = wildGuest(ctx, guest.key, title, location, '练习压低体力再捕捉', at, story.fixedForm)
      const amount = Math.min(2, 99 - run.capsules.regular)
      if (amount > 0)
        return branch({
          ...practice,
          key: 'practice',
          detail: '领取普通胶囊 ×' + amount + ' · 改为捕捉战，胜后不保证招募',
          apply: c => ({
            ...c,
            run: { ...c.run, capsules: { ...c.run.capsules, regular: c.run.capsules.regular + amount } },
          }),
        })
    }
    if (kind === 'duel') return { ...base, text, options: story.squad ? [...options, pass] : duelChoices(ctx, options) }
    const { wounded, tend, follow } = guestAlternatives(ctx)
    if (guest.key === 'pet_gusi')
      return branch(
        page(
          'wake',
          '轻轻叫醒小小葵',
          '小小葵翻了个身。荆棘松开了，叶子背后蜷着一只古斯。法拉压低声音。「快选，天要亮了。」',
          [
            { ...guest, label: '追进古斯的梦里' },
            ...(wounded ? [tend('rest', '让同伴在叶子下补一觉')] : [follow('trail', '记下荆棘间的小路')]),
          ],
          '看清荆棘下藏着什么，再决定是否捕捉',
        ),
      )
    if (guest.key === 'pet_hema') {
      const flier = run.team.find(
        m => m.hp > 0 && m.skills.some(id => content.index.getSkill(id).element === Element.Flying),
      )
      if (flier)
        return branch({
          ...guest,
          key: 'teach',
          label: '让' + flier.name + '示范飞行',
          detail: guest.detail + ' · 本战首发速度 +1 级',
          apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
        })
      return branch(follow('watch', '陪乌达从云上看清前路'))
    }
    if (guest.key === 'pet_pangpang' || guest.key === 'pet_abu') {
      const later = openSlots.find(n => n >= at + 2)
      if (later !== undefined) {
        const barrel = guest.key === 'pet_pangpang'
        const delayed = wildGuest(ctx, guest.key, title, location, guest.label, later, story.fixedForm)
        return branch(
          accept('wait', barrel ? '把果汁桶搬到下一处歇脚点' : '提着灯走，等它自己现身', {
            ...delayed.contract!.stages[0],
            optional: true,
            title: barrel ? '空了一半的果汁桶' : '第四条街的脚步',
            detail:
              (barrel ? '桶盖终于被顶开了。' : '南瓜灯熄了，脚步还在。') +
              delayed.detail +
              ' · 第 ' +
              (later + 1) +
              ' 战可谢绝',
          }),
        )
      }
    }
    if (guest.key === 'pet_huohuazai' && content.forSpecies('pet_mika')) {
      return branch({
        key: 'portrait',
        label: '松线等金鱼小米跃出水面',
        detail: '收下纪念画，登记米咔异闻 · 放弃捕捉',
        apply: c => remember(c, 'pet_mika', '赤链山脉 · 金鱼小米与劳动节米咔'),
      })
    }
    if (guest.key === 'pet_qiaoba' && !run.tailwind)
      return branch({
        key: 'sled',
        label: '把雪橇的滑板装回去',
        detail: '下一战首发速度 +1 级 · 放弃捕捉',
        apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
      })
    if (guest.key === 'pet_mimi' && !run.nextRageCost) {
      const feed = join(ctx, guest.key, source(story), 'feed', '留一袋干粮给米米', location)
      return branch({
        ...feed,
        detail: feed.detail + ' · 下一战初怒 −15',
        apply: c => {
          const next = feed.apply(c)
          return { ...next, run: { ...next.run, nextRageCost: 15 } }
        },
      })
    }
    if (guest.key === 'pet_moumou' && run.capsules.regular < 99)
      return branch(
        page(
          'circle',
          '再等一圈',
          '第四圈只转了一半。浮标突然逆着水流往岸边跑，线另一头还缠着一个胶囊袋。',
          [
            { ...guest, label: '松开袋口，收线捕捉' },
            {
              key: 'bag',
              label: '剪线捞起胶囊袋',
              detail: '普通胶囊 ×' + Math.min(99 - run.capsules.regular, capsuleSupply.regular.amount) + ' · 放弃捕捉',
              apply: c => addCapsules(c, 'regular'),
            },
          ],
          '看清水下的东西再收线',
        ),
      )
    if (guest.key === 'pet_xiuxiu_344') return branch(follow('thread', '不碰绒球，沿彩线找巢'))
    if (guest.key === 'pet_yide' && content.forSpecies('pet_yite')) {
      const known = run.team.some(m => content.forSpecies(m.species)?.id === content.forSpecies('pet_yite')!.id)
      const other = wildGuest(ctx, 'pet_yite', title, location, known ? '让队里的伊特辨认叫声' : '跟着叫声找伊特')
      return branch({
        ...other,
        detail: other.detail + (known ? ' · 本战首发速度 +1 级' : ''),
        apply: c => (known ? { ...c, run: { ...c.run, tailwind: true } } : c),
      })
    }
    if (kind === 'gift') {
      const choices = giftChoices(ctx, options)
      if (choices) return { ...base, text, options: choices }
    }
    if (guest.key === 'pet_xiaoma') {
      const moon = rng.nextInt(0, 1) === 1
      const clue = moon
        ? '小马画了一道弯弯的白边，又在旁边点了几颗星星。「猜猜我画的是什么？」'
        : '小马画了一个尖尖的橙色三角，顶上添了两片绿叶。「猜猜我画的是什么？」'
      const correct: EventOption = {
        ...guest,
        label: moon ? '一弯月亮' : '一根胡萝卜',
        detail: '猜中同行并侦察本区 · 猜错可补画',
        apply: c => scout(guest.apply(c), ctx.chapter),
      }
      const retry = page(
        'redraw',
        moon ? '一根香蕉' : '一顶帽子',
        moon ? '小马把画布举到夜空下。白边和月牙正好重合！' : '小马伸长脖子咬了一口画布。原来是它的晚饭！',
        [
          { ...guest, label: '补完画，邀请小马' },
          {
            key: 'sketch',
            label: '请它画下沿途足迹',
            detail: '侦察本区剩余野生遭遇 · 放弃招募',
            apply: c => scout(c, ctx.chapter),
          },
        ],
        correct.detail,
      )
      return { ...base, text: clue, options: moon ? [correct, retry, pass] : [retry, correct, pass] }
    }
    if (guest.key === 'pet_anyuetu') {
      const moon = rng.nextInt(0, 1) === 1
      const secondMoon = rng.nextInt(0, 1) === 1
      const both = moon !== secondMoon
      const bonus: EventOption = {
        ...guest,
        label: '循月光追上去',
        detail: guest.detail + ' · 首发速度 +1 级',
        apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
      }
      const ticket: EventOption = {
        key: 'ticket',
        label: '收下月兔的赌注',
        detail: '普通扭蛋券 ×1 · 放弃捕捉',
        apply: c => ({
          ...c,
          profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 } },
        }),
      }
      const double: EventOption = {
        ...bonus,
        label: '揣好扭蛋券，追上暗月兔',
        detail: bonus.detail + ' · 普通扭蛋券 ×1',
        apply: c => bonus.apply(ticket.apply(c)),
      }
      const again = page(
        'again',
        '押上' + (moon ? '脚印' : '扭蛋券') + '，再掷一次',
        both
          ? (secondMoon ? '月面！' : '云面！') + '云缝里透出一束月光，照亮了券上的一串小脚印。「喂，别抄近路！」'
          : (secondMoon ? '又是月面。' : '又是云面。') + '骰子滚回起点。暗月兔叼起扭蛋券，一头钻进了影子里。',
        [both ? double : { ...pass, label: '收起骰子，继续赶路' }],
        '50% 加速捕捉战并获得普通扭蛋券 ×1 · 50% 空手离开',
      )
      return {
        ...base,
        text,
        speaker: guest.key,
        options: [
          guest,
          page(
            'roll',
            '掷骰子',
            moon
              ? '月面朝上，脚印亮了起来。暗月兔把券往前推了推。「再掷出云面，它也归你。又是月面，我可就跑啦！」'
              : '云面朝上，扭蛋券飘进你手里。「再掷出月面，我就带你走近路。又是云面，券得还我！」',
            [moon ? bonus : ticket, again],
            '月面 50% · 捕捉战首发速度 +1 级 / 云面 50% · 只拿普通扭蛋券 ×1',
          ),
          pass,
        ],
      }
    }
    if (guest.key === 'pet_dudu')
      return {
        ...base,
        text,
        options: [
          guest,
          page(
            'wait',
            '假装没看见',
            '试管架后探出一颗脑袋。「换你躲了！脚步轻一点，趁我数到三之前跑出去！」',
            [
              { ...guest, label: '带嘟嘟一起找' },
              {
                key: 'seek',
                label: '踮脚溜出实验室',
                detail: '下一战首发速度 +1 级 · 放弃招募',
                apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
              },
            ],
            '听听嘟嘟的提议',
          ),
          pass,
        ],
      }
    return { ...base, text, options: [...options, pass] }
  },
}

function wildGuest(
  ctx: EventContext,
  species: string,
  title: string,
  location: string,
  label: string,
  at = ctx.openSlots[0],
  fixed = false,
) {
  const run = { ...ctx.current.run, wins: at }
  const level = schedule(ctx.world, run, run.path!)[0].level
  const target = fixed ? species : ctx.world.grow(species, level)
  const moves = loadout(ctx.content.index, target, level, !!run.slotRules)
  return accept(species, label, {
    at,
    title,
    location,
    form: fixed ? 'fixed' : 'natural',
    roster: [target],
    recruit: target,
    wild: true,
    moves,
    recruitMoves: moves,
    detail: ctx.world.name(target) + ' · 战中或战后可捕捉',
  })
}
export function redBaitCatch(ctx: EventContext) {
  if (
    !hasBait(ctx.current.profile) ||
    !ctx.content.forSpecies(fishingPartner) ||
    ctx.openSlots[0] !== ctx.current.run.wins
  )
    return
  return wildGuest(ctx, fishingPartner, '赤链山脉垂钓', '赤链山脉', '换上赤色小鱼')
}

const fishingTitle = '钓鱼爱好者'
const fishingPartner = 'pet_huohuazai'
function hasBait(profile: Profile) {
  return profile.discoveries?.some(d => d.species === fishingPartner && d.source === fishingTitle)
}

export const fishingLesson: RoadEvent = {
  id: 'quest-leads',
  timing: 'meeting',
  offer({ camp, region, current, content, chapter }) {
    if (camp || region !== 'grass' || !content.forSpecies(fishingPartner) || hasBait(current.profile)) return
    return {
      title: fishingTitle,
      text: '「看，红尾巴钻进浅滩了。」钓手把鱼竿递给你。「拿它去赤链山脉，咬钩的家伙会喷火。要是想钓金鱼小米，得换另一种饵。」',
      options: [
        {
          key: 'complete',
          label: '钓起赤色小鱼留作鱼饵',
          detail: '永久解锁火幻垂钓 · 可捕捉火花仔',
          apply: c => remember(c, fishingPartner, fishingTitle),
        },
        {
          key: 'release',
          label: '放回浅滩，跟着鱼群探路',
          detail: '侦察本区 · 本次不解锁垂钓',
          apply: c => scout(c, chapter),
        },
        pass,
      ],
    }
  },
}
