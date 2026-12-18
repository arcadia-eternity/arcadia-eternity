import {
  AttackTargetOpinion,
  Category,
  EffectTrigger as At,
  effectAuthoring as sdk,
  defineEffectState,
  UseSkillContext,
  EffectContext,
  sha256Hex,
} from '@arcadia-eternity/battle/engine'
import { operationsFor } from './semantics'
import type { Move, SkillGem } from '../gems'
import { gemEffect, type GemBinding, type GemFrame } from '../gemEffects'

const { conditions, contexts, targets, ops } = sdk
export const attack = (s: Pick<Move, 'power' | 'category' | 'target'>) =>
  s.power > 0 &&
  s.target !== AttackTargetOpinion.self &&
  (s.category === Category.Physical || s.category === Category.Special)
type Entry = Parameters<NonNullable<SkillGem['offerWhen']>>[0]
// Both the reward DTO and the compiled skill expose the same behavior,
// although only the latter has executable Effect objects.
export function multi(s: Move & Parameters<typeof operationsFor>[0]) {
  if (!attack(s)) return false
  if ((Array.isArray(s.multihit) ? s.multihit[1] : (s.multihit ?? 1)) > 1) return true
  return operationsFor(s).some(op => op.operation === 'setMultihit' || op.operation === 'addMultihitResult')
}
const disableActions = new Set([
  'effect_mark_stun',
  'effect_mark_physical_stun',
  'effect_mark_40probability_stun',
  'effect_mark_random_use_skill',
  'effect_mark_random_use_skill_except_jingshenshikong',
])
const unsafeFollowUp = new Set(['executeKill', 'setSkill', 'surviveDamage', 'win', 'deferSkillDamage'])
export function canAmplify(s: Entry) {
  return (
    attack(s) &&
    !s.effect?.some(id => id.startsWith('effect_skill_fixed_damage_')) &&
    !operationsFor(s).some(op => op.operation === 'surviveDamage' || op.operation === 'reflectDamage')
  )
}
function repeatable(s: Entry) {
  return canAmplify(s) && !operationsFor(s).some(op => unsafeFollowUp.has(op.operation))
}
function noBurst(s: Entry) {
  return (
    repeatable(s) &&
    !operationsFor(s).some(op => op.operation === 'amplifyPower') &&
    !s.effect?.some(id => /(?:double_(?:damage|power)|power_[2-9]x)/.test(id))
  )
}
export const bound = ({ matches }: GemBinding) =>
  contexts.skillUse.condition(
    (ctx, uses) => conditions.selfUsesSkill(ctx) && uses.some(c => matches(ctx, c.skill.baseId)),
  )
const spent = (key: string, id: string) =>
  defineEffectState({ id: 'expedition:' + key + '/' + sha256Hex(id), type: 'boolean', default: false })
const stages = ['atk', 'spa', 'spe', 'def', 'spd'] as const
const defenses = ['def', 'spd'] as const
const burn = 'mark_shaoshang'
export const burned = targets.skillTargetMarks.byMarkId(burn).condition((_, list) => list.some(m => m.isActive))

// Strike bonuses use the unmodified base, just like cast-wide upgrades. Track
// only a native multiplier that actually executed, never unrelated +power.
// These cursors end with the synchronous SkillPhase and are not battle state.
export function strikeBonus(id: string, fraction: (ctx: GemFrame, cast: UseSkillContext) => number) {
  return gemEffect<At.BeforeHit | At.OnHit | At.BeforeEffect | At.AfterEffect>(id, binding => {
    const pending = new WeakMap<object, number>()
    const scale = new WeakMap<UseSkillContext, number>()
    const bonus = new WeakMap<UseSkillContext, number>()
    const matches = bound(binding)
    return {
      triggers: [At.BeforeHit, At.OnHit, At.BeforeEffect, At.AfterEffect],
      priority: 100,
      when(ctx) {
        const outer = ctx.parent
        if (outer instanceof UseSkillContext) return matches(ctx)
        if (!(outer instanceof EffectContext)) return false
        if (ctx.trigger === At.AfterEffect) return pending.has(outer)
        const cast = outer.parent
        return (
          cast instanceof UseSkillContext &&
          outer.source === cast.skill &&
          cast.pet === ctx.read(targets.ownerPet.first()) &&
          binding.matches(ctx, cast.skill.baseId) &&
          operationsFor(cast.skill.base).some(op => op.effectId === outer.effect?.id && op.operation === 'amplifyPower')
        )
      },
      apply(ctx) {
        const outer = ctx.parent
        if (outer instanceof EffectContext && outer.parent instanceof UseSkillContext) {
          const cast = outer.parent
          if (ctx.trigger === At.BeforeEffect) pending.set(outer, cast.power)
          else {
            const previous = pending.get(outer)
            pending.delete(outer)
            if (previous) {
              const ratio = cast.power / previous
              scale.set(cast, (scale.get(cast) ?? 1) * ratio)
              if (bonus.has(cast)) bonus.set(cast, bonus.get(cast)! * ratio)
            }
          }
          return
        }
        if (!(outer instanceof UseSkillContext)) return
        const amount =
          ctx.trigger === At.BeforeHit
            ? outer.skill.base.power * fraction(ctx, outer) * (scale.get(outer) ?? 1)
            : -(bonus.get(outer) ?? 0)
        if (ctx.trigger === At.BeforeHit) bonus.set(outer, amount)
        else bonus.delete(outer)
        if (amount) contexts.skillUse.apply(ops.addPower(amount))(ctx)
      },
    }
  })
}

export const advancedGems: readonly SkillGem[] = [
  {
    id: 'breakthrough',
    name: '破势',
    detail: '抢先命中时削弱目标最高的正能力等级 1 级',
    rarity: 'rare',
    accepts: s => attack(s) && (s.priority ?? 0) > 0,
    effects: gemEffect<At.BeforeHit>('breakthrough', binding => ({
      triggers: [At.BeforeHit],
      when: conditions.all(bound(binding), conditions.firstSkillThisTurn),
      apply(ctx) {
        if (ctx.parent.landedHitCount !== 1) return
        let high = 0,
          stat: (typeof stages)[number] | undefined
        const marks = ctx.read(targets.skillTargetMarks.all())
        for (const key of stages) {
          const mark = marks.find(m => m.isActive && m.baseId === 'stat_stage_' + key + '_up')
          if (mark && 'level' in mark && typeof mark.level === 'number' && mark.level > high) {
            high = mark.level
            stat = key
          }
        }
        if (stat) targets.skillTarget.apply(ops.changeStatStage(stat, -1))(ctx)
      },
    })),
  },
  {
    id: 'pressure',
    name: '步步紧逼',
    detail: '第二段起每段威力递增 10%，最高 +40%',
    rarity: 'rare',
    accepts: multi,
    offerWhen: canAmplify,
    effects: strikeBonus('pressure', (_, cast) => Math.min(4, cast.currentHitCount - 1) / 10),
  },
  {
    id: 'all-in',
    name: '孤注一掷',
    detail: '必杀威力 +35%，使用后双防各降 1 级',
    rarity: 'epic',
    accepts: s => s.category === Category.Climax && s.power > 0,
    adjustments: [{ attribute: 'power', mode: 'percent', value: 35 }],
    effects: gemEffect<At.SkillUseEnd>('all-in', binding => ({
      triggers: [At.SkillUseEnd],
      when: bound(binding),
      apply(ctx) {
        for (const stat of defenses) targets.ownerPet.apply(ops.changeStatStage(stat, -1))(ctx)
      },
    })),
  },
  {
    id: 'spark',
    name: '火种',
    detail: '每段命中有 15% 概率烧伤，已有烧伤不刷新',
    rarity: 'rare',
    accepts: multi,
    offerWhen: canAmplify,
    available: (move, ctx) => !ctx.relations(move).some(r => r.relationType === 'adds' && r.markId === burn),
    effects: gemEffect<At.OnHit>('spark', binding => ({
      triggers: [At.OnHit],
      when: bound(binding),
      apply(ctx) {
        const target = ctx.parent.actualTarget
        if (!target?.isAlive || target.element === 'Fire' || burned(ctx) || !conditions.chance(15)(ctx)) return
        targets.skillTarget.apply(ops.addMark(binding.mark(burn)))(ctx)
      },
    })),
  },
  {
    id: 'overload',
    name: '过载',
    detail: '威力翻倍，每战只能出招一次',
    rarity: 'legendary',
    accepts: s => attack(s) && !s.priority && !multi(s),
    offerWhen: noBurst,
    exclusive: 'initiative',
    adjustments: [{ attribute: 'power', mode: 'percent', value: 100 }],
    effects: {
      ...gemEffect<At.AfterUseSkillCheck>('overload', binding => ({
        triggers: [At.AfterUseSkillCheck],
        when: bound(binding),
        apply(ctx) {
          ctx.ops.setEffectState(spent('overload', ctx.parent.skill.baseId), true)
        },
      })),
      ...gemEffect<At.OnDetermineSelections>('overload-lock', binding => ({
        triggers: [At.OnDetermineSelections],
        apply(ctx) {
          const pet = ctx.read(targets.ownerPet.first())
          if (!pet || ctx.parent.player.activePet !== pet) return
          const used = binding.skills(ctx).filter(id => ctx.getEffectState(spent('overload', id)))
          ctx.ops.disableSelections(
            o => o.type === 'use-skill' && pet.skills.some(m => m.id === o.skill && used.includes(m.baseId)),
          )
        },
      })),
    },
  },
  {
    id: 'echo',
    name: '回响',
    detail: '每战首次主动命中且双方仍在场时，免怒再用一次',
    rarity: 'legendary',
    accepts: attack,
    offerWhen: repeatable,
    conflicts: ['overload'],
    available: (move, ctx) =>
      !ctx
        .relations(move)
        .some(
          r =>
            r.relationType === 'adds' &&
            r.target !== 'self' &&
            ctx.mark(r.markId).effect?.some(id => disableActions.has(id)),
        ),
    effects: gemEffect<At.SkillUseEnd | At.AfterUseSkillCheck>('echo', binding => {
      // Follow-ups run synchronously within a single action. Only a cast that
      // actually passed the engine's checks spends the persisted allowance.
      const pending = new WeakMap<UseSkillContext, UseSkillContext['triggered']>()
      return {
        triggers: [At.SkillUseEnd, At.AfterUseSkillCheck],
        priority: -1000,
        when: bound(binding),
        apply(ctx) {
          const cast = ctx.parent
          if (!(cast instanceof UseSkillContext)) return
          const flag = spent('echo', cast.skill.baseId)
          if (ctx.trigger === At.AfterUseSkillCheck) {
            if (cast.triggeredBy && cast.triggered && pending.get(cast.triggeredBy) === cast.triggered) {
              pending.delete(cast.triggeredBy)
              ctx.ops.setEffectState(flag, true)
            }
            return
          }
          if (
            cast.triggered ||
            cast.followUpCasts.length ||
            !cast.landedHitCount ||
            !cast.pet.isAlive ||
            !cast.pet.isActive() ||
            !cast.actualTarget?.isAlive ||
            !cast.actualTarget.isActive() ||
            ctx.getEffectState(flag)
          )
            return
          contexts.skillUse.apply(
            ops.castSkill(contexts.skillUse.select(use => use.skill).first(), { target: 'same', rageCost: 'free' }),
          )(ctx)
          pending.set(cast, cast.followUpCasts[0])
        },
      }
    }),
  },
]
