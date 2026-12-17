import { EffectTrigger, maxEquippedSkills, sha256Hex, type effectId } from '@arcadia-eternity/const'
import {
  Modifier,
  DurationType,
  type EffectContext,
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
import { z } from 'zod'
import type { Rarity, Reward } from './rewards/catalog'
import type { Member } from './run/state'

type Move = Pick<
  ReturnType<ContentIndex['getSkill']>,
  'category' | 'target' | 'power' | 'accuracy' | 'sureHit' | 'rage' | 'priority' | 'multihit'
>
export interface GemPreview {
  power: number
  accuracy: number
  priority: number
  rage: number
}
interface Adjustment {
  attribute: 'power' | 'priority' | 'rage' | 'accuracy'
  mode: 'delta' | 'percent'
  value: number
  ceiling?: number
}
export interface SkillGem {
  id: string
  name: string
  detail: string
  rarity: Exclude<Rarity, 'mythic'>
  accepts: (skill: Move) => boolean
  offerWhen?: (skill: ReturnType<ContentIndex['getSkill']>) => boolean
  exclusive?: string
  adjustments?: readonly Adjustment[]
  order?: number
  beforeMultiHit?: (ctx: EffectContext<EffectTrigger.BeforeMultiHit>) => void
  afterHits?: (ctx: EffectContext<EffectTrigger.AfterSkillHits>) => void
}

const aimed = { common: 'rare', rare: 'epic', epic: 'legendary', legendary: 'mythic' } as const
export const gemMark = 'expedition/skill-gems'
const effectKey = 'expedition/modify-skills' as effectId
const loadout = z.string().max(16384).prefault('[]')
const schema = z.strictObject({ loadout })
const selection = z
  .array(z.strictObject({ skill: z.string().min(1), keys: z.array(z.string().min(1)).min(1) }))
  .min(1)
  .max(maxEquippedSkills)

function keysFor(m: Member, skill: string) {
  return Object.keys(m.gems)
    .filter(key => m.gems[key].includes(skill))
    .sort()
}

// Opening mark parameters are scalar. Encode only stable IDs, never calculated stats or functions.
export function gemOpening(m: Member): InitialMark[] {
  const active = m.skills
    .map(skill => ({
      skill,
      keys: keysFor(m, skill),
    }))
    .filter(s => s.keys.length)
  return active.length ? [{ baseId: gemMark, params: { loadout: JSON.stringify(active) } }] : []
}

export function defineSkillGems(input: readonly SkillGem[]) {
  const gems = input.map(g => ({ ...g, adjustments: (g.adjustments ?? []).map(a => ({ ...a })) }))
  const ids = new Set<string>()
  for (const g of gems) {
    if (
      !/^[a-z][a-z0-9-]*$/.test(g.id) ||
      ids.has(g.id) ||
      !g.name.trim() ||
      !g.detail.trim() ||
      !Object.hasOwn(aimed, g.rarity) ||
      Object.hasOwn(Object.prototype, g.id) ||
      (!g.adjustments.length && !g.afterHits && !g.beforeMultiHit) ||
      !Number.isSafeInteger(g.order ?? 0) ||
      g.adjustments.some(
        a => !Number.isSafeInteger(a.value) || (a.ceiling !== undefined && !Number.isSafeInteger(a.ceiling)),
      )
    )
      throw Error('Invalid skill gem: ' + g.id)
    ids.add(g.id)
  }
  const registry = new Map(gems.map(g => [g.id, g]))
  function resolve(keys: readonly string[], move: Move) {
    const seen = new Set<string>()
    return keys
      .map(key => {
        const g = registry.get(key)
        if (!g?.accepts(move) || seen.has(g.exclusive ?? g.id)) throw Error('Incompatible skill gem: ' + key)
        seen.add(g.exclusive ?? g.id)
        return g
      })
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  }

  // The UI and host consume the same grouped modifiers, including the accuracy cap.
  function modifiers(keys: readonly string[], move: Move) {
    const totals = new Map<string, Adjustment>()
    for (const g of resolve(keys, move)) {
      for (const a of g.adjustments) {
        const group = a.attribute + '/' + a.mode
        totals.set(group, { ...a, value: a.value + (totals.get(group)?.value ?? 0) })
      }
    }
    for (const a of totals.values())
      if (a.ceiling !== undefined) a.value = Math.min(a.value, a.ceiling - (move[a.attribute] ?? 0))
    return totals
  }
  function project(keys: string[], move: Move): GemPreview {
    const result = { power: move.power, accuracy: move.accuracy, priority: move.priority ?? 0, rage: move.rage }
    for (const [group, a] of modifiers(keys.sort(), move)) {
      const modifier = new Modifier(DurationType.binding, group, a.value, a.mode, 0)
      result[a.attribute] = modifier.apply(result[a.attribute], a.attribute)
    }
    return result
  }

  function extend(data: ContentPrototypeData): ContentPrototypeData {
    return {
      ...data,
      marks: [
        ...data.marks,
        {
          id: gemMark,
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
      const base = marks.get(gemMark)
      if (!base || effects.has(effectKey) || parameters.has(effectKey)) throw Error('Invalid gem binding')
      const contract = defineMarkInstanceParams(base, schema, { loadout: { effectiveSchema: loadout, operations: [] } })
      // Parameters are immutable. Restored marks have a new identity and rebuild on first use.
      const bindings = new WeakMap<MarkInstanceImpl, z.infer<typeof selection>>()
      const effect = defineNativeEffect({
        id: effectKey,
        triggers: [EffectTrigger.OnMarkCreated, EffectTrigger.BeforeMultiHit, EffectTrigger.AfterSkillHits],
        when: ctx => ctx.trigger === EffectTrigger.OnMarkCreated || ctx.parent.pet === ctx.source.owner,
        apply(ctx) {
          const source = ctx.source
          if (!(source instanceof MarkInstanceImpl) || source.base !== base || !(source.owner instanceof Pet))
            throw Error('Invalid gem owner')
          const owner = source.owner
          let active = bindings.get(source)
          if (!active) {
            active = selection.parse(JSON.parse(contract.read(ctx.battle.configSystem, source, 'loadout')))
            bindings.set(source, active)
          }
          if (ctx.trigger !== EffectTrigger.OnMarkCreated) {
            const binding = active.find(entry => entry.skill === ctx.parent.skill.baseId)
            if (!binding) return
            for (const g of resolve(binding.keys, ctx.parent.skill.base)) {
              if (ctx.trigger === EffectTrigger.BeforeMultiHit) g.beforeMultiHit?.(ctx)
              else g.afterHits?.(ctx)
            }
            return
          }
          if (new Set(active.map(s => s.skill)).size !== active.length) throw Error('Repeated skill binding')
          for (const { skill, keys } of active) {
            const move = owner.skills.find(s => s.baseId === skill)
            if (!move || new Set(keys).size !== keys.length) throw Error('Invalid gem slot')
            for (const [group, a] of modifiers(keys, move.base)) {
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
    index.getMark(gemMark)
    return gems.flatMap(g => {
      function compatible(skill: string) {
        return g.accepts(index.getSkill(skill))
      }
      function eligible(m: Member, skill: string) {
        if (!compatible(skill) || m.gems[g.id]?.includes(skill)) return false
        return (
          !g.exclusive ||
          !Object.entries(m.gems).some(
            ([key, skills]) => registry.get(key)?.exclusive === g.exclusive && skills.includes(skill),
          )
        )
      }
      function reward(choice: boolean): Reward {
        return {
          id: (choice ? 'aim.' : 'gem.') + g.id,
          title: (choice ? '定向' : '') + g.name + '宝石',
          detail: g.detail,
          category: 'gem',
          gem: {
            id: g.id,
            validate(m, skill) {
              if (!compatible(skill)) throw Error('Incompatible skill gem: ' + g.id)
              resolve(keysFor(m, skill), index.getSkill(skill))
            },
            preview(m, skill, add = false) {
              const keys = keysFor(m, skill)
              if (add) keys.push(g.id)
              return project(keys, index.getSkill(skill))
            },
          },
          rarity: choice ? aimed[g.rarity] : g.rarity,
          offerWhen: g.offerWhen ? t => g.offerWhen!(index.getSkill(t.slice(t.indexOf('/') + 1))) : undefined,
          targets: r =>
            r.team.flatMap(m => {
              const moves = m.skills.filter(key => eligible(m, key))
              return moves.map(key => m.id + '/' + key)
            }),
          bind: {
            mode: choice ? 'choice' : 'single',
            group: t => g.id + '/' + t.split('/', 1)[0],
            accepts: (r, t) =>
              r.team.some(
                m => t.startsWith(m.id + '/') && m.skills.some(skill => t === m.id + '/' + skill && compatible(skill)),
              ),
          },
          apply: (c, target) => {
            const [key, ...parts] = target.split('/')
            const skill = parts.join('/')
            const team = c.run.team.map(m =>
              m.id !== key ? m : { ...m, gems: { ...m.gems, [g.id]: [...(m.gems[g.id] ?? []), skill] } },
            )
            return { ...c, run: { ...c.run, team } }
          },
        }
      }
      return [reward(false), reward(true)]
    })
  }
  return { extend, effects, rewards, effectIds: [effectKey] }
}
