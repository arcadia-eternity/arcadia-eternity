import {
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage } from './damage-conditions'
import { requireMark } from './mark-queries'
import { actualSkillTarget, afterOpponentSkill } from './skill-queries'

const firstMove = conditions.all(conditions.selfUsesSkill, conditions.firstSkillThisTurn)
const lateMove = conditions.all(conditions.selfUsesSkill, afterOpponentSkill)
const guardedRound = defineEffectState({ id: 'base:letter-guard-round', type: 'number', default: -1 })
const currentRound = contexts.battle.select(battle => battle.currentTurn).first()
const guardEligible = conditions.all(
  conditions.selfBeDamaged,
  nonEffectStrikeDamage,
  ctx => ctx.getEffectState(guardedRound) === ctx.read(currentRound),
)

@effectGroup({ id: 'tabiqiu' })
export class TabiqiuEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const sprint = requireMark(marks, 'mark_chongci')
    const fatigue = requireMark(marks, 'mark_tuoli')
    const postalCode = requireMark(marks, 'mark_youzhengbianma')
    const tornStamp = requireMark(marks, 'mark_youpiaobeihui')
    const expiredLetter = requireMark(marks, 'mark_guoshixinjian')
    const applySelfOnHit = (mark: typeof sprint) => ({
      triggers: [EffectTrigger.OnHit] as const,
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.addMark(mark)),
    })
    const timedPriority = (delta: number) => ({
      triggers: [EffectTrigger.BeforeSort] as const,
      when: conditions.all(conditions.selfUsesSkill, conditions.markInCountingRound),
      apply: contexts.skillUse.property('priority').apply(ops.add(delta)),
    })

    return defineEffects({
      effect_ability_heal_30_on_first_hit_of_letter_skill: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, casts) =>
            casts.some(cast => cast.currentHitCount === 1 && cast.skill.tags.includes('letter')),
          ),
        ),
        apply: targets.ownerPet.apply(ops.heal(30)),
      },
      effect_emblem_set_youchuo_min_damage_65: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          contexts.skillUse.condition((_, casts) => casts.some(cast => cast.skill.baseId === 'skill_youchuo')),
        ),
        apply: contexts.damage.apply(ops.setDamageThreshold({ min: 65 })),
      },
      effect_skill_add_mark_self_chongci: applySelfOnHit(sprint),
      effect_mark_add_2_priority_during_counting_round: timedPriority(2),
      effect_mark_add_tuoli_when_chongci_expires: {
        triggers: [EffectTrigger.OnMarkDurationEnd],
        apply: targets.ownerPet.apply(ops.addMark(fatigue)),
      },
      effect_mark_reduce_2_priority_during_counting_round: timedPriority(-2),
      effect_skill_add_mark_self_youzhengbianma: applySelfOnHit(postalCode),
      effect_mark_increase_accuracy_50: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: targets.ownerPet.apply(ops.addAttributeModifier('accuracy', 'delta', 50)),
      },
      effect_skill_set_3_hits_if_first: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: firstMove,
        apply: contexts.skillUse.apply(ops.setMultihit(3)),
      },
      effect_skill_add_mark_self_youpiaobeihui: applySelfOnHit(tornStamp),
      effect_skill_reduce_next_attack_damage_25_percent_this_round_if_first: {
        triggers: [
          EffectTrigger.OnHit,
          EffectTrigger.OnBeforeCalculateDamage,
          EffectTrigger.OnDamage,
          EffectTrigger.OnSwitchOut,
        ],
        when: ctx => {
          switch (ctx.trigger) {
            case EffectTrigger.OnHit:
              return firstMove(ctx)
            case EffectTrigger.OnBeforeCalculateDamage:
              return guardEligible(ctx)
            case EffectTrigger.OnDamage:
              return conditions.selfBeDamaged(ctx) && conditions.thisEffectModifiedDamage(ctx)
            case EffectTrigger.OnSwitchOut:
              return conditions.ownerSwitchesOut(ctx)
          }
        },
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.OnBeforeCalculateDamage) {
            contexts.damage.apply(ops.modifyDamage({ percent: -25, delta: 0 }))(ctx)
          } else {
            ctx.ops.setEffectState(
              guardedRound,
              ctx.trigger === EffectTrigger.OnHit ? (ctx.read(currentRound) ?? -1) : -1,
            )
          }
        },
      },
      effect_skill_deal_100_effect_damage_after_opponent_skill_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: lateMove,
        apply: actualSkillTarget.apply(ops.dealDamage(100)),
      },
      effect_skill_add_mark_target_guoshixinjian: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actualSkillTarget.apply(ops.addMark(expiredLetter)),
      },
      effect_mark_reduce_accuracy_25: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: targets.ownerPet.apply(ops.addAttributeModifier('accuracy', 'delta', -25)),
      },
    })
  }
}
