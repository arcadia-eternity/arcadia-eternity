import { z } from 'zod'
import { tailwindMark } from '@arcadia-eternity/expedition-assets/battle/world/objectives'
import { count, id } from '../profile/eggs'
import { standardLength } from '../run/member'
import { treasureEligible } from '../standard/treasure'
import { breaks, chapterFor } from '../world/registry'
import { defineModifier, timedModifier } from './definition'
import type { Benefits } from './benefits'

export const ragePotion = timedModifier('potion.rage', {
  name: '高级怒气药剂',
  detail: '开场怒气 +30',
  duration: 3,
  clock: 'battle',
  contribute: b => {
    b.openingRage += 30
  },
})

export const nectarDurations = { sweet: 3, honey: 5, gardenia: 10 } as const
export type Nectar = keyof typeof nectarDurations
export const nectarNames: Record<Nectar, string> = { sweet: '香甜花蜜', honey: '蜜糖花蜜', gardenia: '栀子花蜜' }
function nectar<K extends Nectar>(key: K) {
  return timedModifier(`nectar.${key}` as const, {
    name: nectarNames[key],
    detail: '普通野战双打概率 ×4',
    duration: nectarDurations[key],
    clock: 'victory',
    contribute: b => {
      b.wildDoubleMultiplier *= 4
    },
    audit: (_, _wins, doubles) => !!doubles,
  })
}
export const nectars = { sweet: nectar('sweet'), honey: nectar('honey'), gardenia: nectar('gardenia') }
export const timedItems = [ragePotion, ...Object.values(nectars)] as const

function nextBattle<K extends string>(
  id: K,
  name: string,
  icon: string,
  detail: string,
  contribute: (b: Benefits) => void,
) {
  return defineModifier(id, z.literal(true), {
    acquire: () => true as const,
    battle: () => undefined,
    contribute,
    view: () => ({ icon, name, detail, remaining: 1 }),
  })
}
export const rally = nextBattle('rally', '鼓舞', 'potion.rage', '开场怒气 +30', b => {
  b.openingRage += 30
})
export const fatigue = nextBattle('fatigue', '初怒消耗', 'potion.rage', '开场怒气 −15', b => {
  b.openingCost += 15
})
export const tailwind = nextBattle('tailwind', '顺风', 'tailwind', '首发速度 +1 级', b => {
  b.leadMarks.push({ baseId: tailwindMark })
})

const lastRegion = breaks[breaks.length - 1]
export const scout = defineModifier('scout', count.max(lastRegion), {
  acquire: (current = 0, until: number) => Math.max(current, until),
  step: (until, wins) => (until !== undefined && wins < until ? until : undefined),
  audit: (until, wins) => until > wins && breaks.some(end => end === until),
  contribute: (b, until, wins) => {
    if (until === breaks[chapterFor(wins) + 1]) b.scoutUntil = until
  },
  view: (until, wins) => ({
    name: '侦察',
    icon: 'radar',
    detail: '显示区域内野生精灵',
    status: until === breaks[chapterFor(wins) + 1] ? '本区' : '下一区域',
  }),
})

// Reward windows belong to the region just completed, including its leader.
const regionOfReward = (wins: number) => chapterFor(wins - 1)
const bottle = z.strictObject({ since: count.max(55), usedAt: count.positive().max(59).optional() })
function freeReroll({ since, usedAt }: z.output<typeof bottle>, wins: number) {
  return wins > since && wins <= lastRegion && (!usedAt || regionOfReward(usedAt) !== regionOfReward(wins))
}
export const hourglass = defineModifier('hourglass', bottle, {
  relic: (current, source, wins) => (source === 'event' ? { since: wins } : current),
  contribute: (b, state, wins) => {
    if (freeReroll(state, wins)) b.freeReroll = true
  },
  market: (state, action, wins) =>
    action === 'freeReroll' && freeReroll(state, wins) ? { ...state, usedAt: wins } : state,
  step: (state, wins) => (wins > lastRegion ? undefined : state),
  audit: ({ since, usedAt }, wins) =>
    wins <= lastRegion && since <= wins && (usedAt === undefined || (usedAt > since && usedAt <= wins)),
  status: (state, wins) =>
    wins <= state.since ? '每区首次普通重抽免费' : freeReroll(state, wins) ? '本区免费重抽 1 次' : '本区免费重抽已用',
})

// Even declining the offered pick uses up this chapter's opportunity.
const preserve = defineModifier('preserve', z.strictObject({ wins: count.max(59), used: z.boolean() }), {
  step: (prior, wins, victory) => {
    if (prior && regionOfReward(prior.wins) === regionOfReward(wins)) return prior
    if (wins < standardLength && victory?.content.rewards.preservePick?.(victory.facts)) return { wins, used: false }
  },
  contribute: (b, state, wins) => {
    b.preserve = state.wins === wins && !state.used
  },
  market: (state, action, wins) => (action === 'preserve' && state.wins === wins ? { wins, used: true } : state),
  audit: (state, wins) => state.wins <= wins && regionOfReward(state.wins) === regionOfReward(wins),
})

const treasure = defineModifier('treasure', z.literal(true), {
  step: (_, wins, victory) => {
    if (
      victory &&
      !victory.captured &&
      victory.facts.some(row => row.finisher === 'skill_wabao') &&
      treasureEligible(victory.content, victory.encounter, wins)
    )
      return true
  },
  contribute: b => {
    b.treasure = true
  },
  audit: (_, wins) => wins > 0 && breaks.some(end => end === wins),
})

// A clue paid for with a particular stop's free choices in released saves.
const forfeit = defineModifier('forfeit', count.max(55), {
  step: (at, wins) => (at !== undefined && at >= wins ? at : undefined),
  contribute: (b, at, wins) => {
    b.forfeit = at === wins
  },
})

export const definitions = [
  ...timedItems,
  rally,
  fatigue,
  tailwind,
  scout,
  hourglass,
  preserve,
  treasure,
  forfeit,
] as const

// Keep unknown fields on load, emit only known fields on save and reject extras in audits.
// Apply the same policy to the private records inside the registry.
function modifierFields(mode: 'read' | 'write' | 'audit') {
  const fields = Object.fromEntries(
    definitions.map(({ id, schema, read }) => {
      if (mode === 'read' && read) return [id, read.optional()]
      if (schema instanceof z.ZodObject) {
        const field = mode === 'read' ? schema.loose() : mode === 'write' ? schema.strip() : schema.strict()
        return [id, field.optional()]
      }
      return [id, schema.optional()]
    }),
  ) as {
    [D in (typeof definitions)[number] as D['id']]: z.ZodOptional<z.ZodType<z.output<D['schema']>>>
  }
  return { relics: z.record(id, z.int().positive()), ...fields }
}
export const modifierSchemas = {
  read: z.looseObject(modifierFields('read')),
  write: z.object(modifierFields('write')),
  audit: z.strictObject(modifierFields('audit')),
}
export type Modifiers = z.output<typeof modifierSchemas.audit>
