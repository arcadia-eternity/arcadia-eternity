import {
  AttackTargetOpinion,
  Category,
  EffectTrigger as At,
  effectAuthoring as sdk,
  defineEffectState,
  UseSkillContext,
  sha256Hex,
} from '@arcadia-eternity/battle/engine'
import { hasEffectTrait, operationsFor } from './semantics'
import type { Move, SkillGem } from '../gems'
import { gemEffect, type GemBinding } from '../gemEffects'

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
const unsafeFollowUp = new Set(['executeKill', 'setSkill', 'surviveDamage', 'win', 'deferSkillDamage'])
export function canAmplify(s: Entry) {
  return (
    attack(s) &&
    !hasEffectTrait(s.effect, 'fixed-damage') &&
    !operationsFor(s).some(op => op.operation === 'surviveDamage' || op.operation === 'reflectDamage')
  )
}
function repeatable(s: Entry) {
  return canAmplify(s) && !operationsFor(s).some(op => unsafeFollowUp.has(op.operation))
}
function noBurst(s: Entry) {
  return repeatable(s) && !operationsFor(s).some(op => op.operation === 'amplifyPower')
}
export const bound = ({ matches }: GemBinding) =>
  contexts.skillUse.condition(
    (ctx, uses) => conditions.selfUsesSkill(ctx) && uses.some(c => matches(ctx, c.skill.baseId)),
  )
const spent = (key: string, id: string) =>
  defineEffectState({ id: 'expedition:' + key + '/' + sha256Hex(id), type: 'boolean', default: false })
const stages = ['atk', 'spa', 'spe', 'def', 'spd'] as const
const burn = 'mark_shaoshang'
export const burned = targets.skillTargetMarks.byMarkId(burn).condition((_, list) => list.some(m => m.isActive))

export const advancedGems: readonly SkillGem[] = [
  {
    id: 'breakthrough',
    name: '破势',
    detail: '本回合最先出招时，首次命中先削减目标最高的一项强化 1 级，再造成伤害',
    rarity: 'rare',
    accepts: attack,
    socketWhen: s => (s.priority ?? 0) > 0,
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
    id: 'spark',
    name: '火种',
    detail: '每段命中有 15% 概率使目标烧伤。火系免疫，已有烧伤不刷新',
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
    detail: '威力 +100%。本招每战限用一次，落空也计次',
    rarity: 'legendary',
    accepts: s => attack(s) && !multi(s),
    socketWhen: s => !s.priority,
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
    detail: '主动命中后，若双方仍在场且本招未触发追击，对原目标免怒再用一次。每战限一次',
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
            hasEffectTrait(ctx.mark(r.markId).effect, 'action-restriction'),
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
