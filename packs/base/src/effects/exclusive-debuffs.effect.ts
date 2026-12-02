import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type Action,
  type Trigger,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage } from './damage-conditions'
import { requireMark } from './mark-queries'
import { actualSkillTarget } from './skill-queries'

const vulnerabilities = ['mark_fengbaochongji', 'mark_xuanfengchongji', 'mark_fengyanchongji'] as const
const guardedDamage = 'mark_fengbaohuti'
const periodicRage = 'mark_xuanfenghuti'
const periodicAttack = 'mark_wugongleijia'
const activeVulnerabilities = actualSkillTarget
  .flatMap(pet => pet.marks)
  .where(mark => mark.isActive && vulnerabilities.some(id => id === mark.baseId))
const targetHasVulnerability = activeVulnerabilities.condition(checks.exists())
const removeVulnerability = activeVulnerabilities.apply(ops.removeMark())

const skillHasTag = (tag: string) =>
  contexts.skillUse.condition((_, casts) => casts.some(cast => cast.skill.tags.includes(tag)))

function onHit(apply: Action<EffectTrigger.OnHit>) {
  return {
    triggers: [EffectTrigger.OnHit] as const,
    when: conditions.selfUsesSkill,
    apply,
  }
}

function withVulnerability<T extends Trigger>(trigger: T, apply: Action<T>) {
  return {
    triggers: [trigger] as const,
    when: conditions.all(conditions.selfUsesSkill, targetHasVulnerability),
    apply,
  }
}

function damageDelta(delta: number, received: boolean) {
  return {
    triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
    when: conditions.all(received ? conditions.selfBeDamaged : conditions.selfUsesSkill, nonEffectStrikeDamage),
    apply: contexts.damage.apply(ops.modifyDamage({ percent: 0, delta })),
  }
}

function turnRageDelta(delta: number) {
  return {
    triggers: [EffectTrigger.BeforeRageGain] as const,
    when: conditions.all(
      conditions.ownerIsActive,
      conditions.ownerReceivesRage,
      contexts.rage.condition((_, events) => events.some(event => event.reason === 'turn')),
    ),
    apply: contexts.rage.apply(ops.modifyRage({ percent: 0, delta })),
  }
}

@effectGroup({ id: 'exclusive-debuffs' })
export class ExclusiveDebuffEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const debuff = (id: string) => {
      const mark = requireMark(marks, id)
      const removeOtherVulnerability = activeVulnerabilities
        .where(existing => existing.baseId !== mark.id)
        .apply(ops.removeMark())
      return onHit(actions.sequence(removeOtherVulnerability, actualSkillTarget.apply(ops.addMark(mark))))
    }
    const selfBuff = (id: string) => onHit(targets.ownerPet.apply(ops.addMark(requireMark(marks, id))))

    return defineEffects({
      effect_skill_apply_exclusive_damage_taken_plus_35: debuff(vulnerabilities[0]),
      effect_skill_apply_exclusive_rage_loss_5_per_turn: debuff(vulnerabilities[1]),
      effect_skill_apply_exclusive_damage_dealt_minus_35: debuff(vulnerabilities[2]),
      effect_skill_deal_50_additional_damage_against_exclusive_debuff: withVulnerability(
        EffectTrigger.OnHit,
        actualSkillTarget.apply(ops.dealDamage(50)),
      ),
      effect_skill_gain_20_rage_against_exclusive_debuff: withVulnerability(
        EffectTrigger.OnHit,
        targets.ownerPet.apply(ops.addRage(20)),
      ),
      effect_skill_refresh_target_exclusive_debuff: onHit(activeVulnerabilities.apply(ops.refreshMarkDuration())),
      effect_skill_guarantee_crit_against_exclusive_debuff: withVulnerability(
        EffectTrigger.AfterUseSkillCheck,
        contexts.skillUse.apply(ops.setSureCrit()),
      ),
      effect_skill_remove_target_exclusive_debuff_on_hit: withVulnerability(
        EffectTrigger.BeforeHit,
        removeVulnerability,
      ),
      effect_skill_consume_exclusive_debuff_to_double_power: withVulnerability(
        EffectTrigger.BeforeHit,
        actions.sequence(removeVulnerability, contexts.skillUse.apply(ops.amplifyPower(2))),
      ),
      effect_skill_consume_exclusive_debuff_to_lower_def_1_stage: withVulnerability(
        EffectTrigger.BeforeHit,
        actions.sequence(removeVulnerability, actualSkillTarget.apply(ops.changeStatStage('def', -1))),
      ),
      effect_ability_heal_50_when_spending_exclusive_debuff: {
        triggers: [EffectTrigger.BeforeHit],
        priority: 10,
        when: conditions.all(conditions.selfUsesSkill, skillHasTag('spend-exclusive-debuff'), targetHasVulnerability),
        apply: targets.ownerPet.apply(ops.heal(50)),
      },
      effect_emblem_heal_25_on_exclusive_debuff_application_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, skillHasTag('apply-exclusive-debuff')),
        apply: targets.ownerPet.apply(ops.heal(25)),
      },
      effect_mark_increase_incoming_attack_damage_35: damageDelta(35, true),
      effect_mark_reduce_outgoing_attack_damage_35: damageDelta(-35, false),
      effect_mark_reduce_incoming_attack_damage_50: damageDelta(-50, true),
      effect_mark_reduce_turn_rage_gain_5: turnRageDelta(-5),
      effect_mark_increase_turn_rage_gain_10: turnRageDelta(10),
      effect_mark_raise_atk_1_stage_every_third_counting_round: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.all(
          conditions.ownerIsActive,
          conditions.markInCountingRound,
          targets.sourceMark.condition((_, marks) => marks.some(mark => mark.duration % 3 === 1)),
        ),
        apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
      },
      effect_skill_add_mark_damage_taken_minus_50_for_five_turns: selfBuff(guardedDamage),
      effect_skill_add_mark_rage_gain_10_for_five_turns: selfBuff(periodicRage),
      effect_skill_add_mark_attack_stage_every_three_turns_for_nine_turns: selfBuff(periodicAttack),
    })
  }
}
