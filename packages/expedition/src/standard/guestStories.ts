import type { Profile } from '../profile/profile'
import type { RoadEvent } from '../world/events'
import { loadout } from '../world/roster'
import { schedule } from '../world/schedule'
import { accept, pass } from './expeditions'
import { habitats } from './habitats'
import { join, remember } from './growthEvents'

// See event-production.md for the original QuestConfig and ItemConfig references.
interface Story {
  dream?: boolean
  requiresBait?: boolean
  foe?: string
  region: string
  species: string[]
  kind: 'catch' | 'duel' | 'gift'
  location: string
  title: string
  text: string
  label: string
}
const stories: Story[] = [
  {
    region: 'ground',
    species: ['pet_jiujiu'],
    kind: 'duel',
    location: '实验室',
    title: '精灵胶囊',
    text: '伊娃博士放好演示用的胶囊。啾啾已经站上训练台，等你完成实战课。',
    label: '参加对战练习',
  },
  {
    region: 'grass',
    species: ['pet_xiaoyuetu'],
    kind: 'gift',
    location: '荆棘小道',
    title: '暗夜的诅咒',
    text: '入夜，晓晓和月月终于见到了彼此。博士把夜明珠放进容器，还差深幽沼泽的一点荧光。',
    label: '采来荧光，帮晓晓和月月合体',
  },
  {
    region: 'wind',
    species: ['pet_haixiaokui'],
    foe: 'pet_haikui',
    kind: 'duel',
    location: '流离街',
    title: '海小葵的喷嚏',
    text: '海葵打了个大喷嚏，整条街的招牌都在晃。',
    label: '迎战海葵',
  },
  {
    region: 'water',
    species: ['pet_naipu'],
    foe: 'pet_naiputulong',
    kind: 'duel',
    location: '脉流之瀑',
    title: '水脉守卫战',
    text: '耐普图隆守着瀑布下的入口，正等下一位守卫来接班。',
    label: '迎战耐普图隆',
  },
  {
    region: 'grass',
    dream: true,
    species: ['pet_gusi'],
    kind: 'catch',
    location: '荆棘林',
    title: '小小葵的梦境',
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
    text: '法拉带你潜入白雾。乌达仰着头，想跟荷玛学飞。',
    label: '追上荷玛',
  },
  {
    region: 'wind',
    species: ['pet_salan'],
    kind: 'duel',
    location: '旋云之冠',
    title: '最强训练师之战',
    text: '一串脚印在山顶突然断了，羽毛却逆风飘向崖边。',
    label: '追到崖边',
  },
  {
    region: 'fly',
    species: ['pet_fenfen'],
    kind: 'duel',
    location: '空港',
    title: '葛雷芬兵团',
    text: '空港正在招募护航员。芬芬把一副护目镜递给了你。',
    label: '参加护航考核',
  },
  {
    region: 'fly',
    species: ['pet_sasa'],
    kind: 'duel',
    location: '飞翼氏族主城',
    title: '萨伯尔兵团',
    text: '萨萨守在队列最前头，等着和新来的搭档过招。',
    label: '接受入团考核',
  },
  {
    region: 'fly',
    species: ['pet_qiuding', 'pet_badu'],
    kind: 'duel',
    location: '三八擂台',
    title: '三八双雄表演赛',
    text: '丘丁和巴度各守一角。裁判举起旗子，等你点名。',
    label: '挑战',
  },
  {
    region: 'ground',
    species: ['pet_dudu'],
    kind: 'gift',
    location: '实验室',
    title: '爱上捉迷藏',
    text: '屏幕上只剩最后一处藏身点。试管架下露出一截尾巴。',
    label: '找到嘟嘟',
  },
  {
    region: 'ground',
    species: ['pet_pangpang'],
    kind: 'catch',
    location: '游戏室',
    title: '酒鬼胖胖',
    text: '果汁桶在桌下自己打起了嗝。',
    label: '移开桶盖',
  },
  {
    region: 'shadow',
    species: ['pet_abu'],
    kind: 'catch',
    location: '南瓜灯街',
    title: '万圣夜的脚步',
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
    text: '鱼线猛地一沉，水面蹿出一串火花。',
    label: '用赤色小鱼垂钓',
  },
  {
    region: 'ice',
    species: ['pet_qiaoba'],
    kind: 'catch',
    location: '姜饼城',
    title: '雪橇上的客人',
    text: '姜饼屑一直撒到雪橇底下。',
    label: '掀开礼物袋',
  },
  {
    region: 'grass',
    species: ['pet_yinji'],
    kind: 'duel',
    location: '幻影崖',
    title: '第101次挑战',
    text: '石壁上刻满一百道划痕，因吉仍守在起点。',
    label: '陪它再战一次',
  },
  {
    region: 'ground',
    species: ['pet_mimi'],
    kind: 'catch',
    location: '禁食山脚',
    title: '大胃王复出',
    text: '山脚的干粮一袋接一袋地瘪了下去。',
    label: '守在粮袋旁',
  },
  {
    region: 'psychic',
    species: ['pet_mika'],
    kind: 'duel',
    location: '时空裂隙',
    title: '穿越时空',
    text: '米咔从裂隙跌进了过去的训练场，想借一场切磋校准时间。',
    label: '陪米咔切磋',
  },
  {
    region: 'fire',
    species: ['pet_kaise'],
    kind: 'duel',
    location: '火焰山',
    title: '火焰山激斗',
    text: '熔岩把山道分成两半，凯瑟在对岸向你招手。',
    label: '接受挑战',
  },
  {
    region: 'water',
    species: ['pet_moumou'],
    kind: 'catch',
    location: '漩涡谷地',
    title: '钓鱼大赛',
    text: '浮标绕着漩涡转了三圈。',
    label: '拉起鱼线',
  },
  {
    region: 'grass',
    species: ['pet_weiwei'],
    kind: 'gift',
    location: '农场',
    title: '神猪降临',
    text: '维维拱开菜园的门，鼻尖还顶着一只空碗。',
    label: '分给维维一份晚饭',
  },
  {
    region: 'ice',
    species: ['pet_zhanmu'],
    kind: 'gift',
    location: '冰脊山脉',
    title: '坚强的真正含义',
    text: '冰沁酋长醒了。战后的山谷里，詹姆还在一遍遍呼唤失散的伙伴。',
    label: '陪詹姆搜寻幸存者',
  },
  {
    region: 'fly',
    species: ['pet_kala', 'pet_pala'],
    kind: 'duel',
    location: '争霸赛会场',
    title: '精灵王争霸赛',
    text: '闭幕钟已经敲响，两名选手还想再打一场。',
    label: '邀请加赛',
  },
  {
    region: 'psychic',
    species: ['pet_yingfei'],
    kind: 'gift',
    location: '开学典礼',
    title: '新学期礼物',
    text: '英菲叼着新生名册，正等着有人领它去报到。',
    label: '带英菲报到',
  },
  {
    region: 'bug',
    species: ['pet_bogu', 'pet_lanji'],
    kind: 'gift',
    location: '普兰特山麓',
    title: '山脚的果园',
    text: '果实熟了，卜古和兰吉在树下等人帮忙。',
    label: '和它一起收果子',
  },
  {
    region: 'fire',
    species: ['pet_masha', 'pet_lanbo', 'pet_shajie', 'pet_lafa'],
    kind: 'duel',
    location: '神龙火圈',
    title: '龙鳞火圈',
    text: '火圈依次燃起。挑一位赛手，在最后一圈决胜。',
    label: '挑战',
  },
  {
    region: 'grass',
    species: ['pet_teluyi'],
    kind: 'duel',
    location: '权力之帐',
    title: '特鲁伊的挑战',
    text: '特鲁伊守在帐前，只肯跟赢过它的人同行。',
    label: '应战',
  },
  {
    region: 'sand',
    species: ['pet_xiongji'],
    kind: 'duel',
    location: '赛场外',
    title: '打爆吉祥物',
    text: '吉祥物从看台上跳下来，把拳套丢给了你。',
    label: '和熊吉对练',
  },
  {
    region: 'sand',
    species: ['pet_biqiu'],
    kind: 'gift',
    location: '新兵营',
    title: '新兵招募令',
    text: '比丘在招募令的末尾按了一枚爪印。',
    label: '签下搭档契约',
  },
  {
    region: 'psychic',
    species: ['pet_xiaoma'],
    kind: 'gift',
    location: '画室',
    title: '我画你猜',
    text: '画布上多出四个蹄印，画笔还在自己跑。',
    label: '猜出画里的小马',
  },
  {
    region: 'psychic',
    species: ['pet_xiaoxiang'],
    kind: 'gift',
    location: '多茨莫商店',
    title: '橡皮神君',
    text: '货架上的价签全被擦空了，小橡悄悄递来一支笔。',
    label: '帮小橡补好价签',
  },
  {
    region: 'bug',
    species: ['pet_xiuxiu_344'],
    kind: 'catch',
    location: '后花园',
    title: '寻找稀有精灵',
    text: '一根彩线穿过露珠，在草叶背面绣出了爪印。',
    label: '沿彩线追踪',
  },
  {
    region: 'shadow',
    species: ['pet_safu'],
    kind: 'duel',
    location: '深渊入口',
    title: '深渊派对',
    text: '萨弗把请柬夹在两指之间，背面写着擂台规则。',
    label: '赢下入场赛',
  },
  {
    region: 'water',
    species: ['pet_nana'],
    kind: 'gift',
    location: '珊瑚路',
    title: '海底庆典',
    text: '娜娜在空荡荡的会场收拾散落的珍珠。',
    label: '帮娜娜串好项链',
  },
  {
    region: 'ice',
    species: ['pet_gulu'],
    kind: 'gift',
    location: '冰脊山脉',
    title: '雪夜来客',
    text: '咕噜躲在营火照不到的地方，冷得直哆嗦。',
    label: '分给咕噜一条围巾',
  },
  {
    region: 'wind',
    species: ['pet_pade'],
    kind: 'duel',
    location: '天空竞技场',
    title: '荣誉之战',
    text: '帕德把荣誉徽章放在擂台中央，等你上场。',
    label: '赢得帕德认可',
  },
  {
    region: 'shadow',
    species: ['pet_yide'],
    kind: 'catch',
    location: '影月林',
    title: '神秘伊特',
    text: '树影里传来伊特的叫声，地上却留着另一种脚印。',
    label: '辨认伊德的脚印',
  },
  {
    region: 'bug',
    species: ['pet_bajiaohou'],
    kind: 'gift',
    location: '精灵训练营',
    title: '愤怒的小猴',
    text: '芭蕉猴挂在单杠上，倒着数完最后十下。',
    label: '收留芭蕉猴',
  },
  {
    region: 'psychic',
    species: ['pet_yuemi', 'pet_semi'],
    kind: 'gift',
    location: '拜访日',
    title: '两封回信',
    text: '约咪和瑟咪各写了一封信，想亲手送到老朋友家。',
    label: '陪它送信',
  },
  {
    region: 'fire',
    species: ['pet_huayan'],
    kind: 'gift',
    location: '庆典会场',
    title: '两周年闭幕式',
    text: '最后一束烟火还没升空，花焰等着你一起倒数。',
    label: '和花焰点亮夜空',
  },
  {
    region: 'water',
    species: ['pet_ailisi'],
    kind: 'duel',
    location: '水系主城',
    title: '爱丽斯的挑战',
    text: '爱丽斯在喷泉边画出一条界线。',
    label: '越线应战',
  },
  {
    region: 'shadow',
    species: ['pet_anyuetu'],
    kind: 'catch',
    location: '暗黑骰子星',
    title: '月下的骰子',
    text: '骰子停在月亮那一面，两只长耳朵从背后冒出来。',
    label: '追赶暗月兔',
  },
  {
    region: 'grass',
    species: ['pet_baoxiaozong'],
    kind: 'gift',
    location: '水仙草界',
    title: '端午包粽子',
    text: '一片粽叶晃了晃，里面传来细小的催促声。',
    label: '系好粽绳',
  },
  {
    region: 'bug',
    species: ['pet_dayanzai', 'pet_maoguai'],
    kind: 'gift',
    location: '农场',
    title: '农场里的怪声',
    text: '谷仓里传来两声喷嚏，长短各一声。',
    label: '邀请同行',
  },
  {
    region: 'wind',
    species: ['pet_leike'],
    kind: 'gift',
    location: '许愿台',
    title: '十万心愿',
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
      (story.dream ? '（需法拉或其进化形态在队）' : ''),
  ].join(' · ')

// A single regional roll keeps large groups from crowding out other road events.
export const guestStories: RoadEvent = {
  id: 'guest-stories',
  contracts: true,
  recruits: stories.flatMap(story => story.species.map(species => ({ species, source: source(story) }))),
  offer(ctx) {
    const { region, camp, world, current, content, rng, openSlots } = ctx
    const at = openSlots[0]
    if (camp || at === undefined) return
    const hasFala = current.run.team.some(m => content.forSpecies(m.species)?.starter === 'pet_fala')
    const local = stories.filter(
      s => s.region === region && (!s.dream || hasFala) && (!s.requiresBait || hasBait(current.profile)),
    )
    const unseen = local.filter(s => s.species.some(id => !current.profile.collection[content.forSpecies(id)!.id]))
    const story = rng.shuffle(unseen.length ? unseen : local)[0]
    if (!story) return
    const { title, text, kind } = story
    const location = story.dream ? title : story.location
    const options = story.species.map(species => {
      const name = world.name(species)
      const label = story.label + (story.species.length > 1 ? ' · ' + name : '')
      if (kind === 'gift') return join(ctx, species, source(story), species, label, location)
      const stage = { at, title, location, roster: [story.foe ?? species], recruit: species }
      if (kind === 'duel') return accept(species, label, { ...stage, detail: '胜利后招募' + name })
      const run = { ...current.run, wins: at }
      const level = schedule(world, run, run.path!)[0].level
      const moves = loadout(content.index, species, level, !!run.slotRules)
      return accept(species, label, {
        ...stage,
        wild: true,
        moves,
        recruitMoves: moves,
        detail: name + ' · 战中或战后可捕捉',
      })
    })
    return { title, text, location: story.location, weight: 6, options: [...options, pass] }
  },
}

const fishingTitle = '钓鱼爱好者'
const fishingPartner = 'pet_huohuazai'
function hasBait(profile: Profile) {
  return profile.discoveries?.some(d => d.species === fishingPartner && d.source === fishingTitle)
}

export const fishingLesson: RoadEvent = {
  id: 'quest-leads',
  offer({ camp, region, current, content }) {
    if (camp || region !== 'grass' || !content.forSpecies(fishingPartner) || hasBait(current.profile)) return
    return {
      title: fishingTitle,
      text: '水仙溪口的钓手把鱼竿递给你。赤色小鱼爱往浅滩里钻。',
      weight: 8,
      options: [
        {
          key: 'complete',
          label: '钓起赤色小鱼留作鱼饵',
          detail: '解锁后续 · 火幻 · 赤链山脉垂钓',
          apply: c => remember(c, fishingPartner, fishingTitle),
        },
        pass,
      ],
    }
  },
}
