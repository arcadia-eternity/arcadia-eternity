import { Category, EffectTrigger, maxEquippedSkills, sha256Hex, type effectId } from '@arcadia-eternity/const'
import {
  ConfigDurationType,
  ConfigModifier,
  ConfigModifierType,
  Pet,
  MarkInstanceImpl,
  defineNativeEffect,
  defineMarkInstanceParams,
  type ContentIndex,
  type ContentPrototypeData,
  type TrustedEffectFactory,
  type InitialMark,
} from '@arcadia-eternity/battle/engine'
import { GameRng } from '@arcadia-eternity/battle/engine'
import { z } from 'zod'
import type { Rarity, Reward } from './rewards/catalog'
import type { Member } from './run/state'

type Move = Pick<ReturnType<ContentIndex['getSkill']>, 'category' | 'priority'>
interface Adjustment {
  attribute: 'power' | 'priority' | 'rage' | 'accuracy'
  mode: 'delta' | 'percent'
  value: number
}
export interface SkillGem {
  id: string
  rarity: Rarity
  accepts: (skill: Move) => boolean
  adjustments: readonly Adjustment[]
}
const attack = (s: Move) => s.category === Category.Physical || s.category === Category.Special
export const standardGems: readonly SkillGem[] = [
  { id: 'force', rarity: 'common', accepts: attack, adjustments: [{ attribute: 'power', mode: 'percent', value: 15 }] },
  {
    id: 'heavy',
    rarity: 'rare',
    accepts: s => attack(s) && !s.priority,
    adjustments: [
      { attribute: 'power', mode: 'percent', value: 50 },
      { attribute: 'priority', mode: 'delta', value: -1 },
    ],
  },
]
const mark = 'expedition/skill-gems'
const effectKey = 'expedition/modify-skills' as effectId
const loadout = z.string().max(16384).prefault('[]')
const schema = z.strictObject({ loadout })
const selection = z
  .array(z.strictObject({ skill: z.string().min(1), keys: z.array(z.string().min(1)).min(1) }))
  .min(1)
  .max(maxEquippedSkills)

// Opening mark parameters are scalar. Encode only stable IDs, never calculated stats or functions.
export function gemOpening(m: Member): InitialMark[] {
  const active = m.skills
    .map(skill => ({
      skill,
      keys: Object.keys(m.gems)
        .filter(key => m.gems[key].includes(skill))
        .sort(),
    }))
    .filter(s => s.keys.length)
  return active.length ? [{ baseId: mark, params: { loadout: JSON.stringify(active) } }] : []
}

export function defineSkillGems(input: readonly SkillGem[]) {
  const gems = input.map(g => ({ ...g, adjustments: g.adjustments.map(a => ({ ...a })) }))
  const ids = new Set<string>()
  for (const g of gems) {
    if (
      !/^[a-z][a-z0-9-]*$/.test(g.id) ||
      ids.has(g.id) ||
      !g.adjustments.length ||
      g.adjustments.some(a => !Number.isSafeInteger(a.value))
    )
      throw Error('Invalid skill gem: ' + g.id)
    ids.add(g.id)
  }
  const registry = new Map(gems.map(g => [g.id, g]))
  function extend(data: ContentPrototypeData): ContentPrototypeData {
    return {
      ...data,
      marks: [
        ...data.marks,
        {
          id: mark,
          scope: 'pet',
          config: { persistent: true, destroyable: false, keepOnSwitchOut: true },
          effect: [effectKey],
        },
      ],
    }
  }
  function effects(parent: TrustedEffectFactory): TrustedEffectFactory {
    return marks => {
      const inherited = parent(marks)
      const effects = new Map(inherited.effects),
        parameters = new Map(inherited.parameters)
      const base = marks.get(mark)
      if (!base || effects.has(effectKey) || parameters.has(effectKey)) throw Error('Invalid gem binding')
      const contract = defineMarkInstanceParams(base, schema, { loadout: { effectiveSchema: loadout, operations: [] } })
      const effect = defineNativeEffect({
        id: effectKey,
        triggers: [EffectTrigger.OnMarkCreated],
        apply(ctx) {
          const source = ctx.source
          if (!(source instanceof MarkInstanceImpl) || source.base !== base || !(source.owner instanceof Pet))
            throw Error('Invalid gem owner')
          const owner = source.owner
          const active = selection.parse(JSON.parse(contract.read(ctx.battle.configSystem, source, 'loadout')))
          if (new Set(active.map(s => s.skill)).size !== active.length) throw Error('Repeated skill binding')
          for (const { skill, keys } of active) {
            const move = owner.skills.find(s => s.baseId === skill)
            if (!move || new Set(keys).size !== keys.length) throw Error('Invalid gem slot')
            // Combine like contributions before entering the battle's multiplicative modifier pipeline.
            const totals = new Map<string, Adjustment>()
            for (const key of keys) {
              const g = registry.get(key)
              if (!g?.accepts(move.base)) throw Error('Incompatible skill gem: ' + key)
              for (const a of g.adjustments) {
                const group = a.attribute + '/' + a.mode
                totals.set(group, { ...a, value: a.value + (totals.get(group)?.value ?? 0) })
              }
            }
            for (const [group, a] of totals) {
              const key = sha256Hex(JSON.stringify([owner.id, effectKey, skill, group])).slice(0, 21)
              const modifier = new ConfigModifier(
                ConfigDurationType.binding,
                key,
                a.value,
                ConfigModifierType[a.mode],
                0,
                source,
              )
              modifier.skillFilter = { baseId: skill }
              ctx.battle.configSystem.addScopedConfigModifier('skillAttribute:' + a.attribute, modifier, owner)
            }
          }
        },
      })
      effects.set(effectKey, effect)
      parameters.set(effectKey, contract.parameters)
      return { effects, parameters }
    }
  }
  function rewards(index: ContentIndex): Reward[] {
    return gems.map(g => {
      index.getMark(mark)
      return {
        id: 'gem.' + g.id,
        category: 'gem',
        rarity: g.rarity,
        targets: r =>
          r.team.flatMap(m =>
            m.skills
              .filter(key => g.accepts(index.getSkill(key)) && !m.gems[g.id]?.includes(key))
              .map(key => m.id + '/' + key),
          ),
        bind: (r, seed) => {
          const pool = r.team
            .map(m => ({
              m,
              skills: m.skills.filter(key => g.accepts(index.getSkill(key)) && !m.gems[g.id]?.includes(key)),
            }))
            .filter(v => v.skills.length)
          if (!pool.length) throw Error('No compatible gem skill')
          // Bind the owner before drawing a skill so a large moveset does not increase a member's weight.
          const rng = new GameRng(seed)
          const { m, skills } = pool[rng.nextInt(0, pool.length - 1)]
          return m.id + '/' + skills[rng.nextInt(0, skills.length - 1)]
        },
        apply: (c, target) => {
          const key = target.slice(0, 21),
            skill = target.slice(22)
          const team = c.run.team.map(m =>
            m.id !== key ? m : { ...m, gems: { ...m.gems, [g.id]: [...(m.gems[g.id] ?? []), skill] } },
          )
          return { ...c, run: { ...c.run, team } }
        },
      }
    })
  }
  return { extend, effects, rewards, effectIds: [effectKey] }
}
