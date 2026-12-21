import { knows, scout } from './series'
import type { EventContext, EventOption, RoadEvent, Stage } from '../world/events'
import { breaks } from '../world/registry'
import { firstTrialChapter, schedule } from '../world/schedule'
import { guardianWarning } from './guardians'
import { getRecallChoices } from './memory'

function healing(label: string) {
  return ({ current }: EventContext): EventOption[] =>
    current.run.team
      .filter(m => m.hp < 1)
      .map(m => ({
        key: m.id,
        label: label + ' · ' + m.name,
        detail: m.hp === 0 ? '复活至 50% 体力' : '恢复一半最大体力',
        apply: c => ({
          ...c,
          run: { ...c.run, team: c.run.team.map(t => (t.id === m.id ? { ...t, hp: Math.min(1, t.hp + 0.5) } : t)) },
        }),
      }))
}
function upgrade({ content, current, rng }: EventContext): EventOption[] {
  const { run } = current
  if (run.wins <= breaks[2]) return []
  for (const item of rng.shuffle(content.rewards.items.filter(i => i.gem && i.bind?.mode === 'choice'))) {
    const targets = item.targets(run).filter(t => !item.offerWhen || item.offerWhen(t))
    if (!targets.length) continue
    const owner = targets[rng.nextInt(0, targets.length - 1)].split('/')[0]
    const name = run.team.find(m => m.id === owner)!.name
    return targets
      .filter(t => t.startsWith(owner + '/'))
      .map((target, i) => ({
        key: 'upgrade-' + i,
        label: name + ' · ' + item.title,
        rewardId: item.id,
        skill: target.slice(owner.length + 1),
        detail: item.detail,
        apply: c => item.apply(c, target, content.rewards.benefits(c.run)),
      }))
  }
  return []
}
const clues: Record<
  string,
  {
    title: string
    track: string
    alternative: (ctx: EventContext) => EventOption[]
    wait?: number
    price?: 15
  }
> = {
  grass: { title: '草目幻境 · 半册日志', track: '换回预言残页', alternative: () => [] },
  water: { title: '洛水的净化果实', track: '将净化果实投入泉眼', alternative: healing('分食果实') },
  fire: { title: '占卜婆婆 · 麦铁的神壶', track: '循火追踪 · 下一战初怒 −15', alternative: upgrade, price: 15 },
  sand: { title: '商队 · 汪总管的日记', track: '取走日记', alternative: upgrade },
  ground: { title: '两张残图', track: '循月纹开启迷穴', alternative: healing('沿车辙去补给站') },
  ice: { title: '冰封的神殿', track: '融化冰雕', alternative: healing('用热源疗伤') },
  fly: {
    title: '来自空岛的羽毛',
    track: '借风登岛',
    alternative: () => [
      {
        key: 'tailwind',
        label: '留下顺风',
        detail: '下一战首发速度 +1 级',
        apply: c => ({ ...c, run: { ...c.run, tailwind: true } }),
      },
    ],
  },
  wind: {
    title: '流离街雷达',
    track: '锁定钥匙，开启瞳之门',
    alternative: ({ chapter }) => [
      {
        key: 'radar',
        label: '扫描前路',
        detail: '查看本区余下野生遭遇',
        apply: c => ({ ...c, run: { ...c.run, scoutedUntil: breaks[chapter + 1] } }),
      },
    ],
  },
  bug: { title: '树洞魔镜', track: '留下魔镜 · 两战后复原蚀之珠', alternative: healing('碎镜疗伤'), wait: 2 },
  psychic: {
    title: '超能广场 · 梵拉的请求',
    track: '进入内心世界',
    alternative: ({ current, content }) =>
      current.run.team
        .filter(m => getRecallChoices(content, current, m.id).length > 0)
        .map(m => ({
          key: m.id,
          label: '回忆蘑菇 · ' + m.name,
          rewardId: 'memory-mushroom',
          apply: c =>
            content.rewards
              .item('memory-mushroom')
              .apply(c, m.id, { ...content.rewards.benefits(c.run), extraRecall: 0 }, content),
        })),
  },
}
function clue(region: string, def: (typeof clues)[string]): RoadEvent {
  return {
    id: 'trace-' + region,
    once: 'trace-' + region,
    contracts: true,
    rare: true,
    replacePick: region === 'grass',
    chance: 10,
    offer(ctx) {
      if (ctx.chapter < firstTrialChapter || ctx.camp || !ctx.current.run.contracts || ctx.region !== region) return
      const site = ctx.world.region(region).trial
      if (!site) return
      const { run } = ctx.current
      const at = ctx.openSlots.find(n => n >= run.wins + (def.wait ?? 1))
      if (at === undefined || (def.wait && at !== run.wins + def.wait)) return
      const choices = def.alternative(ctx)
      const name = ctx.world.name(site.species)
      const warning = guardianWarning(site.species)
      const detail = [site.location, warning, '全队倒下则结束远征', '胜利后全队复活并回满体力，可招募' + name]
        .filter(Boolean)
        .join(' · ')
      const stage: Stage = {
        at,
        title: name + '的试炼',
        detail,
        location: site.location,
        roster: [site.species],
        optional: true,
        challenge: true,
        recruit: site.species,
      }
      const track: EventOption = {
        key: 'track',
        label: def.track,
        detail: '第 ' + (at + 1) + ' 战前可谢绝 · ' + detail,
        contract: { stages: [stage] },
        apply: c => (def.price ? { ...c, run: { ...c.run, nextRageCost: def.price } } : c),
      }
      if (region === 'ground' && knows(run, 'guide-favor')) {
        track.detail += ' · 吉吉侦察本区'
        track.apply = c => scout(c, ctx.chapter)
      }
      return {
        speaker: region === 'ground' ? undefined : site.species,
        title: def.title,
        text:
          region === 'ground'
            ? '吉吉导游：「先说好，别告诉别人是我先踢了人家，才弄丢了地图。」他拼上最后两张残图。「一人一半，你先挑！」' +
              (knows(run, 'guide-favor') ? '吉吉在地图上标好了前路。' : '')
            : detail,
        options: region === 'grass' ? [track] : [track, ...choices, { key: 'decline', label: '谢绝', apply: c => c }],
      }
    },
  }
}

const sinWarnings: Record<string, string> = {
  欲望回廊: '影魔 · 获得影子时回血',
  暴食回廊: '暴食 · 造成不足 100 点伤害时回血',
  贪婪回廊: '虚无 · 降低普通系命中',
  虚弱大厅: '堕落 · 我方有弱化时攻击回血',
  狂暴回廊: '怒视 · 我方使用属性技能后回 10 怒',
  妒忌回廊: '嫉妒 · 强化落后时减伤',
  傲慢大厅: '傲气 · 强化领先时减伤',
}
const purgatory: RoadEvent = {
  id: 'purgatory-invitation',
  contracts: true,
  once: 'seven-sins',
  reward(c, _index, stage) {
    if (stage.title !== '暗黑魔盒') return c
    return {
      ...c,
      profile: { ...c.profile, tickets: { ...c.profile.tickets, regular: c.profile.tickets.regular + 1 } },
    }
  },
  rare: true,
  offer({ world, camp, current, region, openSlots, rng }) {
    const { run } = current
    if (!run.contracts || camp || openSlots[0] !== run.wins) return
    const sins = world.spec.invitations.filter(s => Object.hasOwn(sinWarnings, s.location))
    if (!sins.length) return
    const site = sins[rng.nextInt(0, sins.length - 1)]
    const stop = schedule(world, run, run.path!)[0]
    const recruit = world.form(site.species, stop.level)
    const title = world.name(site.species)
    const detail =
      site.location + ' · ' + sinWarnings[site.location] + ' · 胜利招募 ' + world.name(recruit) + ' Lv.' + stop.level
    const stage: Stage = {
      at: run.wins,
      title,
      detail,
      location: site.location,
      roster: [site.species],
      recruit,
      challenge: true,
    }
    const dark = region === 'ground' ? world.spec.stories.find(story => story.id === 'satan')?.rare[0] : undefined
    const box: EventOption[] = dark
      ? [
          {
            key: 'box',
            label: '打开暗黑魔盒',
            detail: '本战迎战' + world.name(dark.species) + ' · 胜利获得普通扭蛋券',
            apply: c => c,
            contract: {
              stages: [
                {
                  at: run.wins,
                  title: '暗黑魔盒',
                  location: '地下黑市',
                  detail: '胜利获得普通扭蛋券',
                  roster: [dark.species],
                },
              ],
            },
          },
        ]
      : []
    return {
      speaker: site.species,
      title: region === 'ground' ? '地月 · 炼狱入口' : '约瑟之钥',
      text: detail,
      weight: region === 'ground' ? 6 : 1,
      options: [
        { key: 'accept', label: '使用约瑟之钥 · 挑战' + title, contract: { stages: [stage] }, apply: c => c },
        ...box,
        { key: 'decline', label: '谢绝', apply: c => c },
      ],
    }
  },
}
// An optional encounter with one Energy Tree keeper. It never removes that
// guardian from the scripted four-member gate on the Joseph route.
const keeper: RoadEvent = {
  id: 'tree-keeper',
  once: 'tree-keeper',
  rare: true,
  offer({ world, camp, current, openSlots, rng }) {
    if (!current.run.contracts || camp || !openSlots.length) return
    const sites = world.spec.invitations.filter(s => !Object.hasOwn(sinWarnings, s.location))
    if (!sites.length) return
    const site = sites[rng.nextInt(0, sites.length - 1)]
    const name = world.name(site.species)
    const detail = site.location + ' · 胜利招募' + name
    return {
      title: '能源之树的邀约',
      speaker: site.species,
      text: detail,
      weight: 2,
      options: [
        {
          key: 'accept',
          label: '挑战' + name,
          apply: c => c,
          contract: {
            stages: [
              {
                at: openSlots[0],
                title: name,
                detail,
                location: site.location,
                challenge: true,
                roster: [site.species],
                recruit: site.species,
              },
            ],
          },
        },
        { key: 'decline', label: '谢绝', apply: c => c },
      ],
    }
  },
}
export const challengeEvents: RoadEvent[] = [
  ...Object.entries(clues).map(([region, def]) => clue(region, def)),
  purgatory,
  keeper,
]
