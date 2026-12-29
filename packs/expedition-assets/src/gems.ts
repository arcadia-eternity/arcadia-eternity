import {
  EffectTrigger,
  maxEquippedSkills,
  sha256Hex,
  type effectId,
  type EffectMarkRelation,
  type EffectMarkRelations,
  skillMarkRelationKey,
} from '@arcadia-eternity/const'
import {
  GameRng,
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
import type { Benefits, Rarity, Reward, ValidationMode } from '../../../packages/expedition/src/rewards/catalog'
import type { Run, Member } from '../../../packages/expedition/src/run/state'

import { authoredGems, type GemEffects } from './gemEffects'
import { definePartnerGems, type PartnerGem } from './partnerGems'

export type Move = Pick<
  ReturnType<ContentIndex['getSkill']>,
  'element' | 'category' | 'target' | 'power' | 'accuracy' | 'sureHit' | 'rage' | 'priority' | 'multihit'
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
export interface GemOfferContext {
  index: ContentIndex
  readonly benefits?: Benefits
  skill: ContentIndex['getSkill']
  mark: ContentIndex['getMark']
  member: Member
  moves: readonly string[]
  team: readonly Member[]
  relations: (move: string) => readonly EffectMarkRelation[]
}
export interface SkillGem {
  family?: string
  detailFor?: (member: Member, skillId: string, index: ContentIndex, benefits?: Benefits) => string | undefined
  id: string
  name: string
  detail: string
  rarity: Exclude<Rarity, 'mythic'>
  /** Required for the effect to run, including previously socketed gems. */
  accepts: (skill: Move) => boolean
  /** Balance limits for new sockets. Existing bindings survive stat changes. */
  socketWhen?: (skill: Move) => boolean
  offerWhen?: (skill: ReturnType<ContentIndex['getSkill']>) => boolean
  available?: (move: string, ctx: GemOfferContext) => boolean
  exclusive?: string
  conflicts?: readonly string[]
  effects?: GemEffects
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

const bindingSchema = z.union([
  selection.transform(moves => ({ moves, partners: {} })),
  z.strictObject({ moves: selection.or(z.tuple([])), partners: z.record(z.string(), z.int().positive()) }),
])

export function boundSkillIds(source: MarkInstanceImpl, id: string): string[] {
  if (source.base.id !== gemMark) return []
  const { moves } = bindingSchema.parse(JSON.parse(String(source.instanceParams?.loadout)))
  return moves.filter(m => m.keys.includes(id)).map(m => m.skill)
}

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
  const partners = Object.fromEntries(Object.entries(m.partnerGems ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)))
  const payload = Object.keys(partners).length ? { moves: active, partners } : active.length ? active : null
  return payload ? [{ baseId: gemMark, params: { loadout: JSON.stringify(payload) } }] : []
}

export function defineSkillGems(input: readonly SkillGem[], partnerInput: readonly PartnerGem[] = []) {
  const partners = definePartnerGems(partnerInput)
  type Stacks = ReturnType<typeof partners.resolve>
  function bonusPower(stacks: Stacks, move: Move, skills: Move[]) {
    return stacks.reduce(
      (sum, { gem, n }) => sum + (gem.powerPercent && gem.accepts(skills) ? gem.powerPercent(move, skills) * n : 0),
      0,
    )
  }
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
      (!g.adjustments.length && !g.afterHits && !g.beforeMultiHit && !Object.keys(g.effects ?? {}).length) ||
      !Number.isSafeInteger(g.order ?? 0) ||
      g.adjustments.some(
        a => !Number.isSafeInteger(a.value) || (a.ceiling !== undefined && !Number.isSafeInteger(a.ceiling)),
      )
    )
      throw Error('Invalid skill gem: ' + g.id)
    ids.add(g.id)
  }
  const authored = authoredGems(gems, partnerInput, source =>
    bindingSchema.parse(JSON.parse(String(source.instanceParams?.loadout))),
  )
  const registry = new Map(gems.map(g => [g.id, g]))
  function resolve(keys: readonly string[], move: Move) {
    const seen = new Set<string>()
    return keys
      .map(key => {
        const g = registry.get(key)
        if (!g?.accepts(move) || seen.has(g.exclusive ?? g.id)) throw Error('Incompatible skill gem: ' + key)
        for (const previous of keys) {
          if (previous === key) continue
          const other = registry.get(previous)
          if (
            g.conflicts?.includes(previous) ||
            other?.conflicts?.includes(key) ||
            (g.family && other?.family === g.family)
          )
            throw Error('Incompatible skill gem: ' + key)
        }
        seen.add(g.exclusive ?? g.id)
        return g
      })
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  }

  // The UI and host consume the same grouped modifiers, including the accuracy cap.
  function modifiers(keys: readonly string[], move: Move, power: number) {
    const totals = new Map<string, Adjustment>()
    if (power) totals.set('power/percent', { attribute: 'power', mode: 'percent', value: power })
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
  function project(keys: string[], move: Move, power: number): GemPreview {
    const result = { power: move.power, accuracy: move.accuracy, priority: move.priority ?? 0, rage: move.rage }
    for (const [group, a] of modifiers(keys.sort(), move, power)) {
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
          // One non-spendable stack anchors the binding. Authored survival effects pay only the additional stacks.
          config: {
            persistent: true,
            destroyable: false,
            keepOnSwitchOut: true,
            defaultStacks: 1,
            maxStacks: Number.MAX_SAFE_INTEGER,
          },
          effect: [effectKey, ...authored.ids],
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
      const bindings = new WeakMap<MarkInstanceImpl, { moves: z.infer<typeof selection>; stacks: Stacks }>()
      const effect = defineNativeEffect({
        id: effectKey,
        priority: -100,
        triggers: [
          EffectTrigger.OnMarkCreated,
          EffectTrigger.BeforeMultiHit,
          EffectTrigger.AfterSkillHits,
          EffectTrigger.SkillUseEnd,
          EffectTrigger.TurnEnd,
        ],
        when: ctx =>
          ctx.trigger === EffectTrigger.OnMarkCreated ||
          ctx.trigger === EffectTrigger.TurnEnd ||
          ctx.parent.pet === ctx.source.owner,
        apply(ctx) {
          const source = ctx.source
          if (!(source instanceof MarkInstanceImpl) || source.base !== base || !(source.owner instanceof Pet))
            throw Error('Invalid gem owner')
          const owner = source.owner
          let active = bindings.get(source)
          if (!active) {
            const payload = bindingSchema.parse(JSON.parse(contract.read(ctx.battle.configSystem, source, 'loadout')))
            active = { moves: payload.moves, stacks: partners.resolve(payload.partners) }
            bindings.set(source, active)
          }
          const { moves, stacks } = active
          if (ctx.trigger === EffectTrigger.TurnEnd) {
            if (owner.isActive() && owner.isAlive) for (const { gem, n } of stacks) gem.turnEnd?.(ctx, owner, n)
            return
          }
          if (ctx.trigger === EffectTrigger.SkillUseEnd) {
            if (owner.isActive() && owner.isAlive) for (const { gem, n } of stacks) gem.afterCast?.(ctx, n)
            return
          }
          if (ctx.trigger !== EffectTrigger.OnMarkCreated) {
            const binding = moves.find(entry => entry.skill === ctx.parent.skill.baseId)
            if (binding)
              for (const g of resolve(binding.keys, ctx.parent.skill.base)) {
                if (ctx.trigger === EffectTrigger.BeforeMultiHit) g.beforeMultiHit?.(ctx)
                else g.afterHits?.(ctx)
              }
            if (ctx.trigger === EffectTrigger.BeforeMultiHit)
              for (const { gem, n } of stacks) gem.beforeMultiHit?.(ctx, n)
            return
          }
          const equipped = new Map(moves.map(s => [s.skill, s.keys]))
          if (equipped.size !== moves.length) throw Error('Repeated skill binding')
          if (moves.some(s => !owner.skills.some(m => m.baseId === s.skill) || new Set(s.keys).size !== s.keys.length))
            throw Error('Invalid gem slot')
          const skills = owner.skills.map(s => s.base)
          for (const move of owner.skills) {
            const skill = move.baseId
            const keys = equipped.get(skill) ?? []
            for (const [group, a] of modifiers(keys, move.base, bonusPower(stacks, move.base, skills))) {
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
      authored.install(marks, effects)
      parameters.set(effectKey, contract.parameters)
      return { effects, parameters }
    }
  }
  function preview(index: ContentIndex, m: Member, skill: string, add?: string) {
    const keys = keysFor(m, skill)
    if (add) keys.push(add)
    const move = index.getSkill(skill)
    const power = bonusPower(
      partners.resolve(m.partnerGems),
      move,
      m.skills.map(k => index.getSkill(k)),
    )
    const result = project(keys, move, power)
    result.rage += partners.previewRage(
      partners.resolve(m.partnerGems),
      move,
      m.skills.map(k => index.getSkill(k)),
    )
    return result
  }
  function rewards(
    index: ContentIndex,
    metadata: EffectMarkRelations = {},
    benefits?: (run: Run) => Benefits,
  ): Reward[] {
    const cache = new Map<string, readonly EffectMarkRelation[]>()
    function relations(move: string) {
      let rows = cache.get(move)
      if (!rows) {
        const skill = index.getSkill(move)
        rows = [...(skill.effect ?? []), skillMarkRelationKey(move)].flatMap(k =>
          Object.hasOwn(metadata, k) ? metadata[k] : [],
        )
        cache.set(move, rows)
      }
      return rows
    }
    index.getMark(gemMark)
    const skillRewards = gems.map((g): Reward => {
      function canSocket(move: Move) {
        return g.accepts(move) && (g.socketWhen?.(move) ?? true)
      }
      function acceptsBinding(skill: string, mode: ValidationMode = 'play') {
        const move = index.getSkill(skill)
        return (mode === 'audit' ? canSocket(move) : g.accepts(move)) && (g.offerWhen?.(move) ?? true)
      }
      function offerable(skill: string) {
        return !g.offerWhen || g.offerWhen(index.getSkill(skill))
      }
      function eligible(m: Member, skill: string) {
        if (!canSocket(index.getSkill(skill)) || !partners.allows(m, g.id) || m.gems[g.id]?.includes(skill))
          return false
        if (
          keysFor(m, skill).some(key => {
            const other = registry.get(key)
            return (
              (g.family && other?.family === g.family) || g.conflicts?.includes(key) || other?.conflicts?.includes(g.id)
            )
          })
        )
          return false
        return (
          !g.exclusive ||
          !Object.entries(m.gems).some(
            ([key, skills]) => registry.get(key)?.exclusive === g.exclusive && skills.includes(skill),
          )
        )
      }
      const targets = (r: Run) =>
        r.team.flatMap(m => {
          const moves = m.skills.filter(
            key =>
              eligible(m, key) &&
              (!g.available ||
                g.available(key, {
                  member: m,
                  moves: m.skills,
                  team: r.team,
                  relations,
                  index,
                  get benefits() {
                    return benefits?.(r)
                  },
                  skill: k => index.getSkill(k),
                  mark: k => index.getMark(k),
                })),
          )
          return moves.map(key => m.id + '/' + key)
        })
      function socket(team: Member[], target: string) {
        const [key, ...parts] = target.split('/')
        const skill = parts.join('/')
        return team.map(m =>
          m.id !== key ? m : { ...m, gems: { ...m.gems, [g.id]: [...(m.gems[g.id] ?? []), skill] } },
        )
      }
      return {
        id: 'aim.' + g.id,
        title: '定向' + g.name + '宝石',
        detail: g.detail,
        category: 'gem',
        gem: {
          id: g.id,
          family: g.family ?? g.id,
          detailFor: (m, k, r) => g.detailFor?.(m, k, index, benefits?.(r)),
          validate(m, skill, mode) {
            if (!acceptsBinding(skill, mode)) throw Error('Incompatible skill gem: ' + g.id)
            resolve(keysFor(m, skill), index.getSkill(skill))
          },
          preview(m, skill, add = false) {
            return preview(index, m, skill, add ? g.id : undefined)
          },
        },
        rarity: aimed[g.rarity],
        offerWhen: g.offerWhen ? t => offerable(t.slice(t.indexOf('/') + 1)) : undefined,
        targets,
        bind: {
          mode: 'choice',
          group: t => (g.family ?? g.id) + '/' + t.split('/', 1)[0],
          accepts: (r, t, mode) =>
            r.team.some(
              m =>
                t.startsWith(m.id + '/') &&
                m.skills.some(skill => t === m.id + '/' + skill && acceptsBinding(skill, mode)),
            ),
        },
        apply: (c, target, benefits) => {
          const r = c.run
          if (!targets(r).includes(target) || !offerable(target.slice(target.indexOf('/') + 1)))
            throw Error('Ineligible skill gem: ' + g.id)
          let team = socket(r.team, target)
          if (benefits.prismChance) {
            // The raw socket operation cannot trigger a second copy. Sample owners before moves.
            const rng = new GameRng(
              JSON.stringify([
                r.seed,
                r.wins,
                r.serial,
                r.phase.kind === 'reward' ? r.phase.sequence : 0,
                'prism',
                g.id,
              ]),
            )
            if (rng.nextInt(1, 100) <= benefits.prismChance) {
              const original = target.split('/')[0]
              const others = new Map<string, string[]>()
              for (const t of targets({ ...r, team })) {
                const owner = t.split('/')[0]
                if (owner === original || !offerable(t.slice(owner.length + 1))) continue
                others.set(owner, [...(others.get(owner) ?? []), t])
              }
              if (others.size) {
                const moves = [...others.values()][rng.nextInt(0, others.size - 1)]
                team = socket(team, moves[rng.nextInt(0, moves.length - 1)])
              }
            }
          }
          return { ...c, run: { ...c.run, team } }
        },
      }
    })
    return [...skillRewards, ...partners.rewards(index, benefits)]
  }
  return { extend, effects, rewards, preview, effectIds: [effectKey, ...authored.ids] }
}
