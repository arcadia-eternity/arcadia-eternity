import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import {
  activeOwnerMarks,
  ownerHasActiveMark,
  requireMark,
  sourceMarkOnNextRound,
} from '../../shared/marks/mark-queries'
import { spendStacksThen } from '../../shared/marks/spend-stacks'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { nonStatusSkillUse } from '../../shared/skills/skill-queries'

@effectGroup({ id: 'pade-pursuit' })
export class PursuitEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const pursuit = requireMark(marks, 'mark_zhuiji')
    const killingAura = requireMark(marks, 'mark_shaqi')
    const nextRoundPriority = requireMark(marks, 'mark_xunji')
    const evasion = requireMark(marks, 'mark_shanbitisheng')
    const damageGuard = requireMark(marks, 'mark_jianshang')
    const bleeding = requireMark(marks, 'mark_qiangliliuxie')
    const hasPursuit = ownerHasActiveMark('mark_zhuiji')
    const auraStacks = activeOwnerMarks('mark_shaqi')
    const owner = targets.ownerPet
    const gainPursuit = owner.apply(ops.addMark(pursuit))
    const raisePriority = contexts.skillUse.property('priority').apply(ops.add(1))
    const opponentDealtStrike = contexts.damage.condition((ctx, hits) => {
      const opponent = ctx.read(targets.opponentActive.first())
      return !!opponent && hits.some(hit => hit.origin.petId === opponent.id)
    })

    return defineEffects({
      effect_ability_gain_shaqi_on_attack_hit_if_zhuiji: {
        ...onSkillHit(owner.apply(ops.addMark(killingAura, { stack: 1 })), nonStatusSkillUse, hasPursuit),
        // Check existing pursuit before the hit's own mark grants resolve.
        priority: 1,
      },
      effect_emblem_add_zhuiji_on_battle_start_if_active: {
        triggers: [EffectTrigger.OnBattleStart],
        when: conditions.ownerIsActive,
        apply: gainPursuit,
      },
      effect_mark_increase_attack_damage_15_percent_if_first: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, conditions.firstSkillThisTurn),
        apply: changeDamagePercent(15),
      },
      effect_mark_raise_skill_priority_1_next_round: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, sourceMarkOnNextRound),
        apply: raisePriority,
      },
      effect_mark_reduce_next_incoming_attack_damage_35_percent_if_opponent_dealt_strike: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, opponentDealtStrike),
        apply: targets.sourceMark.apply(ops.payDamageStacks(1, undefined, { percent: -35, delta: 0 })),
      },
      effect_skill_add_mark_self_zhuiji: onSkillHit(gainPursuit),
      effect_skill_add_mark_opponent_qiangliliuxie_if_zhuiji: onSkillHit(
        targets.hitTarget.apply(ops.addMark(bleeding)),
        hasPursuit,
      ),
      effect_skill_add_mark_self_shanbitisheng_and_xunji: onSkillHit(
        actions.sequence(owner.apply(ops.addMark(evasion)), owner.apply(ops.addMark(nextRoundPriority))),
      ),
      effect_skill_spend_1_shaqi_for_50_power: beforeSkillHit(
        spendStacksThen(auraStacks, 1, contexts.skillUse.apply(ops.addPower(50))),
      ),
      effect_skill_lower_first_positive_def_or_spd_1_stage_if_first: {
        ...beforeSkillHit(ctx => {
          const target = ctx.read(targets.hitTarget.first())
          if (!target) return
          for (const stat of ['def', 'spd'] as const) {
            if (target.marks.some(mark => mark.isActive && mark.baseId === `stat_stage_${stat}_up`)) {
              targets.hitTarget.apply(ops.changeStatStage(stat, -1))(ctx)
              return
            }
          }
        }, conditions.firstSkillThisTurn),
        operations: [
          { operation: 'changeStatStage', target: 'hitTarget', stat: 'def', direction: 'down' },
          { operation: 'changeStatStage', target: 'hitTarget', stat: 'spd', direction: 'down' },
        ],
      },
      effect_skill_spend_2_shaqi_for_jianshang: beforeSkillHit(
        spendStacksThen(auraStacks, 2, owner.apply(ops.addMark(damageGuard))),
      ),
      effect_skill_add_priority_1_if_zhuiji: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, hasPursuit),
        apply: raisePriority,
      },
      effect_skill_heal_self_25_percent_max_hp_on_defeat_opponent: {
        triggers: [EffectTrigger.OnDefeat],
        when: conditions.all(conditions.selfUsesSkill, conditions.damageTargetBelongsToOtherPlayer),
        apply: owner.apply(ops.healByMaxHp(25)),
      },
      effect_skill_add_2_shaqi_to_self: onSkillHit(owner.apply(ops.addMark(killingAura, { stack: 2 }))),
      effect_skill_spend_2_shaqi_for_def_1_stage: beforeSkillHit(
        spendStacksThen(auraStacks, 2, owner.apply(ops.changeStatStage('def', 1))),
      ),
      effect_skill_spend_2_shaqi_for_spd_1_stage: beforeSkillHit(
        spendStacksThen(auraStacks, 2, owner.apply(ops.changeStatStage('spd', 1))),
      ),
      effect_skill_spend_2_shaqi_for_30_rage_after_check: afterSkillCheck(
        spendStacksThen(auraStacks, 2, owner.apply(ops.addRage(30))),
      ),
      effect_skill_spend_3_shaqi_for_sure_crit: afterSkillCheck(
        spendStacksThen(auraStacks, 3, contexts.skillUse.apply(ops.setSureCrit())),
      ),
    })
  }
}
