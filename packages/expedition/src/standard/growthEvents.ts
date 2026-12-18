import { collect } from '../profile/profile'
import type { EventContext, EventOption, RoadEvent } from '../world/events'
import type { Journey } from '../run/state'
import { encounterFor } from '../world/roster'

export const guardianSpecies = 'northern-spirit-beasts-community:pet_mulingshou'
export const revivalEmblem = 'northern-spirit-beasts-community:mark_emblem_fusu'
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
    return {
      title: '捣蛋鬼奇遇记',
      text: '几只伊特抱着研究所的芯片从门后钻出来。',
      weight: 8,
      options: [join(ctx, 'pet_yite', '实验禁地 · 捣蛋鬼奇遇记', 'adopt', '领养伊特')],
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
    return {
      title: '减肥大计',
      text: '朽木桥上，卡顿啾啾把最后一块蛋糕推到了一边。',
      weight: 4,
      options: [{ ...guest, apply: c => remember(guest.apply(c), species, bridge) }],
    }
  },
}
const mirage: RoadEvent = {
  id: 'sand-shock',
  rare: true,
  contracts: true,
  recruits: [{ species: 'pet_shayite', source: oasis }],
  offer({ camp, content, region, openSlots }) {
    if (camp || region !== 'sand' || !openSlots.length || !content.forSpecies('pet_shayite')) return
    return {
      title: '沙海涟漪',
      text: '黄金之路上，沙伊特的脚下涌出一道水脉。',
      weight: 6,
      options: [
        {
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
        },
      ],
    }
  },
  reward: c => remember(c, 'pet_shayite', oasis),
}
export const growthEvents: RoadEvent[] = [laboratory, diet, mirage]
