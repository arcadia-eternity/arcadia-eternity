import { trainingLimits } from '@arcadia-eternity/const'
import { page, scout } from './series'
import { collect } from '../profile/profile'
import type { EventContext, EventOption, RoadEvent } from '../world/events'
import type { Journey } from '../run/state'
import { encounterFor } from '../world/roster'

export const guardianSpecies = 'northern-spirit-beasts-community:pet_mulingshou'
export const revivalEmblem = 'northern-spirit-beasts-community:mark_emblem_fusu'
export const yiteMemory = '乌黑矿坑 · 伊特记得昨天'
const oasis = '黄金之路 · 沙伊特的水脉波'
const bridge = '朽木桥 · 卡顿啾啾减肥大计'
export const revivalSource = '目灵兽的赠礼 · 复苏纹章'

export function remember(c: Journey, species: string, source: string): Journey {
  const notes = c.profile.discoveries ?? []
  if (notes.some(e => e.species === species && e.source === source)) return c
  return { ...c, profile: { ...c.profile, discoveries: [...notes, { species, source }] } }
}

// The collector retains the earliest origin of the family. These stories can
// happen much later to another member of the same family.
export function join(
  ctx: EventContext,
  species: string,
  origin: string,
  key: string,
  label: string,
  location = origin,
): EventOption {
  const { content, current, world, region } = ctx
  const family = content.forSpecies(species)
  if (!family || family.finale) throw Error('Unavailable expedition guest')
  const [guest] = encounterFor(content, current.run, {
    id: key,
    kind: 'wild',
    location,
    region,
    roster: [species],
    level: Math.min(...current.run.team.map(m => m.level)),
  }).enemies
  return {
    key,
    label,
    detail: world.name(species) + (current.run.team.length < 6 ? ' · 加入队伍' : ' · 送往收藏'),
    apply(c) {
      const profile = collect(
        content,
        c.profile,
        { family: family.id, nature: guest.nature, ivs: guest.ivs },
        'capture',
        origin,
      )
      return {
        ...c,
        profile,
        run: {
          ...c.run,
          recruited: [...new Set([...(c.run.recruited ?? []), family.id])],
          team: c.run.team.length === 6 ? c.run.team : [...c.run.team, guest],
        },
      }
    },
  }
}

export function researchOptions(ctx: EventContext): EventOption[] {
  const {
    content,
    current: { run },
  } = ctx
  const options: EventOption[] = []
  if (
    content.forSpecies('pet_yite') &&
    run.team.length < 6 &&
    run.team.some(m => content.forSpecies(m.species)?.starter === 'pet_yite')
  ) {
    options.push(join(ctx, 'pet_yite', '伊特研究 · 篝火营地', 'assistant', '邀请研究所的伊特'))
  }
  const guardian = run.team.find(m => m.species === guardianSpecies && m.hp > 0)
  if (guardian && !run.spentInvites?.includes('revival-gift')) {
    for (const target of run.team) {
      if (target.species === guardianSpecies || target.emblem === revivalEmblem) continue
      options.push({
        key: 'revive/' + target.id,
        label: target.name + ' · ' + (target.emblem ? '改戴复苏纹章' : '佩戴复苏纹章'),
        emblem: revivalEmblem,
        detail: '目灵兽的赠礼 · 仅本局',
        apply(c) {
          const team = c.run.team.map(m =>
            m.id === target.id ? { ...m, emblem: revivalEmblem, blessing: 'revival' as const } : m,
          )
          return remember(
            { ...c, run: { ...c.run, team, spentInvites: [...(c.run.spentInvites ?? []), 'revival-gift'] } },
            target.species,
            revivalSource,
          )
        },
      })
    }
  }
  return options
}

const laboratory: RoadEvent = {
  id: 'yite-research',
  recruits: [{ species: 'pet_yite', source: '地月 · 实验禁地' }],
  offer(ctx) {
    if (ctx.camp || ctx.region !== 'ground' || !ctx.content.forSpecies('pet_yite')) return
    const { run } = ctx.current
    const freed = ctx.current.profile.discoveries?.some(d => d.species === 'pet_yite' && d.source === yiteMemory)
    const chips: EventOption[] = []
    for (const chip of ctx.rng.shuffle(ctx.content.rewards.items.filter(r => r.category === 'chip'))) {
      for (const key of chip.targets(run)) {
        const owner = run.team.find(m => m.id === key)!
        chips.push({
          key: chip.id + '/' + key,
          label: owner.name + ' · ' + chip.title,
          detail: chip.detail,
          rewardId: chip.id,
          apply: c => chip.apply(c, key, ctx.content.rewards.benefits(c.run)),
        })
        if (chips.length === 2) break
      }
      if (chips.length === 2) break
    }
    if (freed) {
      const form = ctx.content.rewards.items.find(i => i.id === 'chip.pet_yite')
      const owner = form?.targets(run)[0]
      if (form && owner && !chips.some(o => o.key === form.id + '/' + owner))
        chips.unshift({
          key: form.id + '/' + owner,
          label: run.team.find(m => m.id === owner)!.name + ' · ' + form.title,
          detail: form.detail,
          rewardId: form.id,
          apply: c => form.apply(c, owner, ctx.content.rewards.benefits(c.run)),
        })
    }
    chips.push({
      key: 'log',
      label: '读出芯片里的观测记录',
      detail: '侦察本区剩余野生遭遇',
      apply: c => scout(c, ctx.chapter),
    })
    return {
      title: '捣蛋鬼奇遇记',
      speaker: 'pet_yite',
      text: freed
        ? '伊特推来一只断开的项圈。屏幕认出了它的编号，调出最初的模样。它这回还记得你。'
        : '警报一响，伊特撒了一地芯片。它跑出两步又停下，叼起你的鞋带，拼命往门外拽。',
      weight: 8,
      options: [
        join(ctx, 'pet_yite', '实验禁地 · 捣蛋鬼奇遇记', 'adopt', '追上去，领养伊特'),
        page(
          'chips',
          '留下检查芯片',
          '屏幕上亮起一行字：「断电前仅能读取一枚。」门外的脚步声渐渐远了。',
          chips,
          chips.length > 1 ? '使用一枚适配芯片或读取观测记录' : '读取观测记录 · 侦察本区',
        ),
      ],
    }
  },
}
const diet: RoadEvent = {
  id: 'wooden-bridge',
  recruits: [{ species: 'pet_kadunjiujiu_171', source: bridge }],
  offer(ctx) {
    const species = 'pet_kadunjiujiu_171'
    if (ctx.camp || ctx.region !== 'grass' || !ctx.content.forSpecies(species)) return
    const guest = join(ctx, species, bridge, 'jog', '陪它跑完最后一圈')
    const runners: EventOption[] = ctx.current.run.team.flatMap(m => {
      const room = trainingLimits.effortTotal - Object.values(m.evs).reduce((sum, n) => sum + n, 0)
      const gain = Math.min(20, room, trainingLimits.effort - m.evs.spe)
      if (!m.hp || gain <= 0) return []
      return [
        {
          key: 'race-' + m.id,
          label: m.name + ' · 冲过终点',
          detail: '速度学习力 +' + gain + ' · 放弃招募',
          apply: (c: Journey) =>
            remember(
              {
                ...c,
                run: {
                  ...c.run,
                  team: c.run.team.map(t => (t.id === m.id ? { ...t, evs: { ...t.evs, spe: t.evs.spe + gain } } : t)),
                },
              },
              species,
              bridge,
            ),
        },
      ]
    })
    return {
      title: '减肥大计',
      text: '朽木桥的终点线上摆着一块蛋糕。卡顿啾啾把它往后推了一米。「再远一点。你们谁肯陪我跑？」',
      weight: 4,
      options: [
        { ...guest, apply: c => remember(guest.apply(c), species, bridge) },
        ...(runners.length
          ? [
              page(
                'race',
                '让队员领跑',
                '「你们尽管冲！明天我就照这个速度练。」卡顿啾啾举起秒表。',
                runners,
                '选一名队员提升速度学习力，卡顿啾啾留下训练',
              ),
            ]
          : []),
      ],
    }
  },
}
const mirage: RoadEvent = {
  id: 'sand-shock',
  rare: true,
  contracts: true,
  recruits: [{ species: 'pet_shayite', source: oasis }],
  offer({ camp, content, region, openSlots, chapter }) {
    if (camp || region !== 'sand' || !openSlots.length || !content.forSpecies('pet_shayite')) return
    const follow: EventOption = {
      key: 'follow',
      label: '循着水迹追去',
      skill: 'skill_shuimaibo',
      detail: '会水脉波的沙伊特 · 战中或战后可捕捉',
      contract: {
        stages: [
          {
            at: openSlots[0],
            wild: true,
            title: '沙海涟漪',
            detail: oasis,
            location: '黄金之路',
            roster: ['pet_shayite'],
            moves: ['skill_shuimaibo'],
            recruit: 'pet_shayite',
            recruitMoves: ['skill_shuimaibo', 'skill_shabaozhen', 'skill_zhuangji'],
          },
        ],
      },
      apply: c => c,
    }
    return {
      title: '沙海涟漪',
      speaker: 'pet_shayite',
      text: '旅人连滚带爬地冲出沙丘。「财宝我不要了！快跑！」沙伊特从他身后探出头。「你要吗？看，金子在水底发光呢。」',
      weight: 6,
      options: [
        follow,
        page(
          'ripples',
          '看清水里的倒影',
          '水面纹丝不动，那串金环却在响。沙伊特用尾巴挡住了水洼。「谁说那是响尾蛇了？我可没说！」',
          [
            {
              key: 'warn',
              label: '在岔路立块警示牌',
              detail: '旅人标出本区剩余野生遭遇 · 放弃捕捉',
              apply: c => scout(c, chapter),
            },
            { ...follow, label: '绕开蛇尾，追上沙伊特' },
          ],
          '识破骗局后可换取路标或继续捕捉',
        ),
      ],
    }
  },
  reward: c => remember(c, 'pet_shayite', oasis),
}
export const growthEvents: RoadEvent[] = [laboratory, diet, mirage]
