import {
  EffectContext,
  EffectTrigger as At,
  Pet,
  StatLevelMarkInstanceImpl,
  UseSkillContext,
  defineEffectState,
  effectAuthoring as sdk,
  sha256Hex,
  type ContentPrototypeData,
} from '@arcadia-eternity/battle/engine'
import { StackStrategy } from '@arcadia-eternity/const'
import type { GemOfferContext, SkillGem } from '../gems'
import { gemEffect, type GemBinding, type GemFrame } from '../gemEffects'
import { attack, bound } from './skillEffects'
import { hasEffectTrait, operationsFor } from './semantics'
import { isBeneficialMark, hasResourceGem } from './resourceMarks'

const { conditions, contexts, targets, ops } = sdk
const barriers = ['ward', 'storage', 'cover', 'overflow', 'blood-armor'] as const
type Barrier = (typeof barriers)[number]
const barrierId = (id: Barrier) => 'expedition/shield/' + id
const wound = 'expedition/wound'
const casterShields = barriers.filter(id => id !== 'cover')
const timed = { persistent: false, duration: 2, keepOnSwitchOut: true, stackable: true }
export function shieldMarks(ids: ReadonlySet<string>): ContentPrototypeData['marks'] {
  return [
    ...barriers.map(key => ({
      id: barrierId(key),
      tags: ['shield'],
      config: { ...timed, isShield: true, stackStrategy: StackStrategy.max, maxStacks: Number.MAX_SAFE_INTEGER },
    })),
    ...(ids.has('cautery')
      ? [
          {
            id: wound,
            config: { ...timed, stackStrategy: StackStrategy.refresh, maxStacks: 1 },
            effect: ['expedition/gem/halve-healing'],
          },
        ]
      : []),
  ]
}

// max refreshes duration without adding points. The engine owns expiry,
// absorption, mark removal and damage attribution, including after restore.
export function grantShield(ctx: GemFrame, binding: GemBinding, pet: Pet, source: Barrier, amount: number) {
  const stack = Math.floor(amount)
  if (stack > 0 && pet.isAlive && pet.isActive()) ops.addMark(binding.mark(barrierId(source)), { stack })(ctx, [pet])
}

const healing = (move: string, ctx: GemOfferContext) =>
  operationsFor(ctx.skill(move)).some(
    op => op.target === 'self' && ['heal', 'healByMaxHp', 'healByLostHp', 'lifesteal'].includes(op.operation),
  )
function stages(pet: Pet) {
  const levels = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  for (const mark of pet.marks)
    if (mark.isActive && !mark.isSuppressed && mark instanceof StatLevelMarkInstanceImpl)
      levels[mark.statType] = mark.level
  return Object.values(levels)
}

// Stat stages can cancel or cross zero without emitting OnStack. Compare
// the actual marks immediately around the responsible effect, not the
// requested delta. Pending state lives only during synchronous resolution.
function observe<T>(
  key: string,
  before: (cast: UseSkillContext) => T,
  after: (ctx: GemFrame, b: GemBinding, cast: UseSkillContext, previous: T) => boolean,
  gemSources: readonly string[] | ((effect: EffectContext<At>) => boolean) = [],
) {
  return gemEffect<At.BeforeEffect | At.AfterEffect>(key, b => {
    const pending = new WeakMap<object, T>()
    const used = new WeakSet<UseSkillContext>()
    return {
      triggers: [At.BeforeEffect, At.AfterEffect],
      when(ctx) {
        const outer = ctx.parent
        if (!(outer instanceof EffectContext)) return false
        if (ctx.trigger === At.AfterEffect) return pending.has(outer)
        const cast = contexts.nearestSkillUse(ctx)
        return (
          cast instanceof UseSkillContext &&
          !used.has(cast) &&
          cast.pet === ctx.read(targets.ownerPet.first()) &&
          (outer.source === cast.skill ||
            (typeof gemSources === 'function'
              ? gemSources(outer)
              : gemSources.some(id => outer.effect?.id === id || outer.effect?.id.startsWith(id + '-')))) &&
          b.matches(ctx, cast.skill.baseId)
        )
      },
      apply(ctx) {
        const cast = contexts.nearestSkillUse(ctx)
        if (!(cast instanceof UseSkillContext) || used.has(cast)) return
        if (ctx.trigger === At.BeforeEffect) pending.set(ctx.parent, before(cast))
        else {
          const previous = pending.get(ctx.parent)!
          pending.delete(ctx.parent)
          if (after(ctx, b, cast, previous)) used.add(cast)
        }
      },
    }
  })
}
const impact = (id: string) =>
  defineEffectState({ id: 'expedition:rebound/' + sha256Hex(id), type: 'number', default: 0 })
const spent = (skill: string) =>
  defineEffectState({ id: 'expedition:siphon/' + sha256Hex(skill), type: 'boolean', default: false })

export const shieldGems: readonly SkillGem[] = [
  {
    id: 'cautery',
    name: '止疗',
    rarity: 'rare',
    detail: '成功弱化后，对手下一次治疗减半，至下回合结束',
    accepts: () => true,
    available: (move, ctx) =>
      operationsFor(ctx.skill(move)).some(
        op =>
          op.operation === 'changeStatStage' &&
          op.direction === 'down' &&
          ['opponent', 'skillTarget', 'hitTarget'].includes(op.target ?? ''),
      ) || !!ctx.member.gems.breakthrough?.includes(move),
    effects: {
      ...observe(
        'cautery',
        cast => (cast.actualTarget ? stages(cast.actualTarget) : []),
        (ctx, b, cast, start) => {
          const target = cast.actualTarget
          if (
            !target ||
            target.owner === cast.pet.owner ||
            !target.isActive() ||
            !target.isAlive ||
            !stages(target).some((level, i) => level < start[i])
          )
            return false
          ops.addMark(b.mark(wound), { stack: 1 })(ctx, [target])
          return true
        },
        ['expedition/gem/breakthrough'],
      ),
      ...gemEffect<At.OnBeforeHeal | At.OnHeal>('halve-healing', () => ({
        triggers: [At.OnBeforeHeal, At.OnHeal],
        priority: -1000,
        when: ctx => ctx.read(targets.sourceMark.first())?.baseId === wound && conditions.selfBeHealed(ctx),
        apply(ctx) {
          if (ctx.trigger === At.OnBeforeHeal) {
            // Heal modifiers share a percentage layer. Halve the modified
            // amount, including medical amplification and flat bonuses.
            const [percent, delta] = ctx.parent.modified
            contexts.heal.apply(ops.modifyHeal({ percent: -(100 + percent) / 2, delta: -delta / 2 }))(ctx)
          } else if (ctx.parent.result?.amount) targets.sourceMark.apply(ops.removeMark())(ctx)
        },
      })),
    },
  },
  {
    id: 'ward',
    name: '护身',
    rarity: 'common',
    exclusive: 'shield',
    detail: '成功强化或获得新增益后生成最大体力 8% 的护盾',
    accepts: () => true,
    available: (move, ctx) =>
      operationsFor(ctx.skill(move)).some(
        op => op.operation === 'changeStatStage' && op.direction === 'up' && op.target === 'self',
      ) ||
      ctx
        .relations(move)
        .some(
          row =>
            row.relationType === 'adds' &&
            row.target === 'self' &&
            !row.isShield &&
            !!row.markId &&
            isBeneficialMark(ctx.mark(row.markId)),
        ) ||
      hasResourceGem(ctx, move, true),
    effects: observe(
      'ward',
      ({ pet }) => ({ levels: stages(pet), marks: new Set(pet.marks.map(m => m.id)) }),
      (ctx, b, { pet }, start) => {
        if (
          !stages(pet).some((level, i) => level > start.levels[i]) &&
          !pet.marks.some(
            m =>
              m.isActive && !m.isSuppressed && !start.marks.has(m.id) && !m.config.isShield && isBeneficialMark(m.base),
          )
        )
          return false
        grantShield(ctx, b, pet, 'ward', pet.stat.maxHp * 0.08)
        return true
      },
      outer => {
        // The generated resource effect already verifies its native owner.
        const effect = outer.effect?.id
        return !!effect?.startsWith('expedition/gem/resource-')
      },
    ),
  },
  {
    id: 'overflow',
    name: '溢流',
    rarity: 'rare',
    exclusive: 'shield',
    detail: '溢出治疗转为护盾，最多为最大体力的 15%',
    accepts: () => true,
    available: healing,
    effects: gemEffect<At.OnHeal | At.SkillUseEnd>('overflow', b => {
      const surplus = new WeakMap<UseSkillContext, number>()
      return {
        triggers: [At.OnHeal, At.SkillUseEnd],
        when: bound(b),
        apply(ctx) {
          const cast = contexts.nearestSkillUse(ctx)
          if (!(cast instanceof UseSkillContext)) return
          if (ctx.trigger === At.OnHeal) {
            const { source, target, result } = ctx.parent
            if (source === cast.skill && target === cast.pet && result?.status === 'committed')
              surplus.set(cast, (surplus.get(cast) ?? 0) + Math.max(0, result.requested - result.amount))
            return
          }
          grantShield(ctx, b, cast.pet, 'overflow', Math.min(surplus.get(cast) ?? 0, cast.pet.stat.maxHp * 0.15))
        },
      }
    }),
  },
  {
    id: 'rebound',
    name: '反震',
    rarity: 'rare',
    detail: '本招的盾被攻击击破时，反弹初始盾值一半的固定伤害',
    accepts: () => true,
    available: (move, ctx) =>
      ctx.relations(move).some(r => r.relationType === 'adds' && r.target === 'self' && r.isShield) ||
      Object.keys(ctx.member.gems).some(
        key => casterShields.some(id => key === id || key.startsWith(id + '-')) && ctx.member.gems[key].includes(move),
      ),
    effects: {
      ...observe(
        'record-shield',
        ({ pet }) => new Map(pet.marks.filter(m => m.config.isShield).map(m => [m.id, m.stack])),
        (ctx, _, { pet }, start) => {
          for (const mark of pet.marks)
            if (mark.config.isShield && mark.isActive && mark.stack > (start.get(mark.id) ?? 0))
              ctx.ops.setEffectState(impact(mark.id), mark.stack)
          return false
        },
        casterShields.map(id => 'expedition/gem/' + id),
      ),
      // When a different skill replenishes the same shield, the previous
      // rebound no longer owns it. AfterEffect re-arms eligible replenishments.
      ...gemEffect<At.OnStack>('reset-rebound', () => ({
        triggers: [At.OnStack],
        when: ctx =>
          !!ctx.parent.existingMark.config.isShield &&
          ctx.parent.existingMark.owner === ctx.read(targets.ownerPet.first()) &&
          (ctx.parent.stackChange > 0 || ctx.parent.existingMark.config.stackStrategy === StackStrategy.replace),
        apply(ctx) {
          const key = impact(ctx.parent.existingMark.id)
          if (ctx.getEffectState(key)) ctx.ops.setEffectState(key, 0)
        },
      })),
      ...gemEffect<At.OnConsumeStack>('rebound', () => ({
        triggers: [At.OnConsumeStack],
        when: ctx =>
          ctx.parent.reason === 'shield' &&
          ctx.parent.mark.owner === ctx.read(targets.ownerPet.first()) &&
          ctx.parent.actualAmount > 0 &&
          ctx.parent.mark.stack === 0,
        apply(ctx) {
          const amount = Math.floor(ctx.getEffectState(impact(ctx.parent.mark.id)) / 2)
          const origin = ctx.read(contexts.damageResult.first())?.origin
          const attacker = contexts.nearestSkillUse(ctx)?.pet
          if (
            amount &&
            origin?.trigger === 'skill' &&
            origin.petId === attacker?.id &&
            attacker?.isAlive &&
            attacker !== ctx.parent.mark.owner
          )
            ops.dealDamage(amount)(ctx, [attacker])
        },
      })),
    },
  },
  {
    id: 'blood-armor',
    name: '血铠',
    rarity: 'rare',
    exclusive: 'shield',
    detail: '实际支付的体力转为护盾，最多为最大体力的 20%',
    accepts: () => true,
    available: (move, ctx) => hasEffectTrait(ctx.skill(move).effect, 'hp-cost'),
    effects: observe(
      'blood-armor',
      ({ pet }) => pet.currentHp,
      (ctx, b, { pet }, hp) => {
        if (
          !(ctx.parent instanceof EffectContext) ||
          !ctx.parent.effect?.tags.includes('hp-cost') ||
          hp <= pet.currentHp
        )
          return false
        grantShield(ctx, b, pet, 'blood-armor', Math.min(pet.stat.maxHp / 5, hp - pet.currentHp))
        return true
      },
    ),
  },
  {
    id: 'siphon',
    name: '汲取',
    rarity: 'epic',
    detail: '扣怒前怒气较低，回复实际伤害的 25%，最多为最大体力的 10%，每战一次',
    accepts: move => attack(move) && move.power >= 70,
    available: (move, ctx) => !healing(move, ctx),
    effects: gemEffect<At.BeforeUseSkillCheck | At.SkillUseEnd>('siphon', b => {
      const eligible = new WeakSet<UseSkillContext>()
      return {
        triggers: [At.BeforeUseSkillCheck, At.SkillUseEnd],
        when: bound(b),
        apply(ctx) {
          const cast = ctx.parent
          if (!(cast instanceof UseSkillContext)) return
          if (ctx.trigger === At.BeforeUseSkillCheck) {
            const enemy = ctx.read(targets.opponentPlayer.first())
            if (enemy && cast.origin.currentRage < enemy.currentRage) eligible.add(cast)
            return
          }
          const { pet, skill, damageSummary } = cast
          if (
            !eligible.has(cast) ||
            !pet.isAlive ||
            !pet.isActive() ||
            pet.currentHp >= pet.stat.maxHp ||
            !damageSummary?.totalHpLoss
          )
            return
          const key = spent(skill.baseId)
          if (ctx.getEffectState(key)) return
          const before = pet.currentHp
          targets.ownerPet.apply(ops.heal(Math.min(damageSummary.totalHpLoss / 4, pet.stat.maxHp / 10)))(ctx)
          if (pet.currentHp > before) ctx.ops.setEffectState(key, true)
        },
      }
    }),
  },
]
