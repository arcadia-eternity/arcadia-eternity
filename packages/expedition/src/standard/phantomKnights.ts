import { formation } from './challengePolicies'
import { encounter, escortLineup, type Run } from '../run/state'
import type { RoadEvent } from '../world/events'
import { breaks } from '../world/registry'
import { encounterFor } from '../world/roster'
import { schedule } from '../world/schedule'
import { join } from './growthEvents'
import { knows, note } from './series'
import { standardRoster } from './roster'

const id = 'phantom-knights'
const title = '第四张骑士牌'
const location = '时镜之岛'
const ally = 'pet_yiluda'
const origin = title + ' · 与伊鲁达击败幻灵骑士团'
const ownYiluda = (run: Run) => run.team.find(m => m.species === ally && m.hp > 0)
const lines = [
  ...['jufeng', 'zhouyu', 'leidian'].map(key => standardRoster['phantom-knights-community:' + key]),
  standardRoster.youming,
]
const riders = lines.map(line => line.at(-1)!)
const captain = standardRoster.youming.at(-1)!

const tunnel = '幻空通道'
const firstMeeting = '时空之客伊鲁达'
const yida = 'pet_yida'
const source = '火幻氏族 · ' + tunnel + ' · ' + firstMeeting
const foughtTogether = 'yiluda/tunnel'
const hasYida = (run: Run) => run.team.some(m => m.species === yida && m.hp > 0)

function needsPartner(run: Run) {
  return !!ownYiluda(run) && run.team.filter(m => m.hp > 0).length === 1
}

function doubleBattle(
  choice: string,
  name: string,
  place: string,
  roster: string[],
  role: 'partner' | 'support',
): RoadEvent['friendly'] {
  return {
    choice,
    policy: formation.policy,
    lineup(run) {
      const member = ownYiluda(run)
      if (!member) return role === 'support' ? escortLineup : undefined
      if (needsPartner(run)) return
      return { fixedLead: member.id, limit: role === 'partner' ? 2 : 6, starters: 2 }
    },
    build(content, run) {
      const { region, level } = schedule(content.world!, run, run.path!)[0]
      const stop = { id: name, region, location: place, level }
      const fight = encounterFor(content, run, { ...stop, kind: 'trainer', roster })
      const member = ownYiluda(run)
      if (member && !needsPartner(run)) return fight
      const [guest] = encounterFor(content, run, { ...stop, kind: 'wild', roster: [member ? yida : ally] }).enemies
      return encounter.parse({ ...fight, ally: guest, allyRole: member ? 'partner' : role })
    },
  }
}

export const timeTraveler: RoadEvent = {
  id: 'time-traveler-yiluda',
  group: 'guest',
  timing: 'challenge',
  recruits: [{ species: yida, source }],
  friendly: doubleBattle('fight', '幻翼幽冥和它的影子', tunnel, [captain, 'pet_chiyiyouming'], 'partner'),
  offer(ctx) {
    const { run } = ctx.current
    if (ctx.camp || ctx.region !== 'fire' || !ctx.openSlots.includes(run.wins)) return
    const scene = { title: firstMeeting, location: tunnel }
    if (run.visit?.id === timeTraveler.id && run.visit.wins === run.wins && run.visit.result === 'won') {
      return {
        ...scene,
        speaker: yida,
        cast: hasYida(run) && !needsPartner(run) ? [yida, yida] : [yida, ally],
        text: needsPartner(run)
          ? '幽冥的影子缩回了裂缝。小伊达还站在伊鲁达身旁，轻轻碰了碰它的爪子。「下回还让我守这边，好吗？」'
          : hasYida(run)
            ? '两只伊达碰了碰爪子。你这边的先转身，另一只也跟着跑了过来。'
            : '幽冥和影子一同消失在裂缝里。伊鲁达松开爪子，小伊达跑到你身旁，也学着它的样子，往旁边让了半步。',
        options: [
          join(ctx, yida, source, 'join', '带小伊达同行', tunnel),
          { key: 'leave', label: ownYiluda(run) ? '向小伊达道别' : '向它们道别', apply: c => c },
        ],
      }
    }
    const lead = ownYiluda(run)
    if (!lead && run.team.some(m => m.species === ally)) return
    const greeting = lead
      ? '一只小伊达从裂缝里跌了出来。你的伊鲁达抢先一步，把它护在身后。'
      : hasYida(run)
        ? '你的伊达抬起爪子。裂缝那头，一只小伊达也抬起了爪子。可你的伊达放下爪子，它还在拼命招手。'
        : '克拉克教官的声音从通讯器里传来。「当心脚下！」裂缝那头，伊鲁达正把小伊达护在身后。'
    return {
      ...scene,
      speaker: ally,
      cast: !lead && hasYida(run) ? [yida, yida, ally, captain] : [yida, ally, captain],
      text:
        greeting +
        '\n幻翼幽冥迎面扑来，脚下的影子却绕向了小伊达。' +
        (needsPartner(run)
          ? '伊鲁达往旁边让了半步，小伊达钻出来和它并肩站好。「影子交给我！」'
          : '伊鲁达往旁边让了半步，给你留出一个位置。'),
      options: [
        {
          key: 'fight',
          label: '和伊鲁达并肩作战',
          detail: lead
            ? needsPartner(run)
              ? '伊鲁达与小伊达双打'
              : '伊鲁达首发 · 另选一名搭档'
            : '仅首发参战 · 由你指挥两只精灵',
          apply: c => note(c, foughtTogether),
        },
        { key: 'pass', label: '绕过裂缝', apply: c => c },
      ],
    }
  },
}

export const phantomKnights: RoadEvent = {
  id,
  group: 'challenge',
  timing: 'adventure',
  milestone: run => run.wins > breaks[2] && !!ownYiluda(run),
  recruits: lines.map(([species]) => ({ species, source: origin })),
  friendly: doubleBattle('guard', '幻灵骑士团', location, riders, 'support'),
  offer(ctx) {
    const { run } = ctx.current
    if (ctx.camp || ctx.chapter < 2 || !ctx.openSlots.includes(run.wins)) return
    if (run.visit?.id === id && run.visit.wins === run.wins && run.visit.result === 'won') {
      return {
        title,
        location,
        speaker: captain,
        cast: [ally, captain],
        text: '幻翼幽冥把第四张牌翻过来。背面一排排都是伊鲁达的签名，旁边总空着一格。\n「每次输给我们，它都说下回带个搭档来。」\n幽冥把笔递给你。「这格总算能填上了。我们四个，你想带谁同行？」它用爪尖点了点自己的名字。「我也算。」',
        options: [
          ...lines.map(([starter], i) =>
            join(ctx, starter, origin, starter, '邀请' + ctx.world.name(riders[i]) + '同行', location),
          ),
          { key: 'leave', label: '签下名字，向四骑道别', apply: c => c },
        ],
      }
    }
    const reunion = knows(run, foughtTogether)
    const lead = ownYiluda(run)
    if (!lead && run.team.some(m => m.species === ally)) return
    const greeting = lead
      ? '你的伊鲁达刚走到时镜前，就拽了拽你的袖口。'
      : hasYida(run)
        ? '你的伊达踮起脚，镜里却探出一张伊鲁达的脸。'
        : '伊鲁达在时镜前来回踱步，一见你就压低了声音。'
    return {
      title,
      location,
      speaker: ally,
      cast: needsPartner(run) || (!lead && hasYida(run)) ? [yida, ally, captain] : [ally, captain],
      text:
        greeting +
        (reunion
          ? '「先说好，不许看背面。」\n第四张骑士牌落在你脚边。幻翼幽冥从镜里探出头来。「又是你？上次在幻空通道，站在它旁边的就是你吧？」\n伊鲁达像那天一样，往旁边让了半步。「这次，我可没说要一个人来。」'
          : '「先说好，不许看背面。」\n镜面上依次亮起风、雨、雷三张骑士牌。第四张落在你脚边，幻翼幽冥的爪印下写着一行字。\n『伊鲁达，老地方。我们四个都到齐了。你的搭档呢？』') +
        (needsPartner(run) ? '\n一只小伊达从时镜后面探出头来。「还有我！」' : ''),
      options: [
        {
          key: 'guard',
          label: reunion ? '再一次站到它身边' : '「在这儿。」站到伊鲁达身边',
          detail: '双打 · 击败四骑后可任选一位同行',
          apply: c => c,
        },
        { key: 'pass', label: '绕过时镜', apply: c => c },
      ],
    }
  },
}
