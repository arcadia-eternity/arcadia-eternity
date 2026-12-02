import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { physicalOrSpecialDamage } from './damage-conditions'
import { activeOwnerMarks, requireMark } from './mark-queries'
import { nonStatusSkillUse } from './skill-queries'

const BRACED = 'mark_zhanli'
const POISED = 'mark_duli'
const ACCURACY = 'mark_lieyanpifeng'

@effectGroup({ id: 'alternating-stance' })
export class AlternatingStanceEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const braced = activeOwnerMarks(BRACED)
    const poised = activeOwnerMarks(POISED)
    const isBraced = braced.condition(checks.exists())
    const isPoised = poised.condition(checks.exists())
    const enterBraced = targets.ownerPet.apply(ops.addMark(requireMark(marks, BRACED)))
    const enterPoised = targets.ownerPet.apply(ops.addMark(requireMark(marks, POISED)))
    const removeMark = targets.sourceMark.apply(ops.removeMark())
    const ownerUsesWithAccuracy = conditions.all(conditions.ownerUsesSkill, conditions.ownerIsActive)
    const weakenIncomingAttack = conditions.all(
      conditions.ownerIsActive,
      conditions.skillActorDiffersFromOwner,
      conditions.ownerIsSkillTarget,
      nonStatusSkillUse,
    )

    return defineEffects({
      effect_skill_alternate_braced_and_poised_stances_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, casts) => casts.some(cast => cast.currentHitCount === 1)),
        ),
        apply(ctx) {
          if (isBraced(ctx)) {
            braced.apply(ops.removeMark())(ctx)
            enterPoised(ctx)
          } else {
            poised.apply(ops.removeMark())(ctx)
            enterBraced(ctx)
          }
        },
      },
      effect_ability_gain_5_rage_at_turn_end_while_braced: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.all(conditions.ownerIsActive, isBraced),
        apply: targets.ownerPet.apply(ops.addRage(5)),
      },
      effect_ability_increase_damage_10_percent_while_poised: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, physicalOrSpecialDamage, isPoised),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: 10, delta: 0 })),
      },
      effect_skill_heal_quarter_hp_loss_dealt_while_braced: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, isBraced),
        apply: targets.ownerPet.apply(
          ops.heal(contexts.damageResult.select(result => Math.floor(result.hpLoss / 4)).first()),
        ),
      },
      effect_skill_add_next_incoming_attack_power_reduction: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(requireMark(marks, 'mark_huoyuzhiwang'))),
      },
      effect_mark_reduce_next_incoming_attack_power_40: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: weakenIncomingAttack,
        apply: actions.sequence(contexts.skillUse.apply(ops.addPower(-40)), removeMark),
      },
      effect_skill_set_two_hits_while_poised: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, isPoised),
        apply: contexts.skillUse.apply(ops.setMultihit(2)),
      },
      effect_skill_add_priority_1_while_poised: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, isPoised),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_add_absorption_shield_70_or_130_while_braced: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(
          ops.addMark(requireMark(marks, 'mark_huoyanpingzhang'), {
            stack: values.choose(isBraced, 130, 70),
          }),
        ),
      },
      effect_skill_ignore_shield_while_braced: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, isBraced),
        apply: contexts.skillUse.apply(ops.setIgnoreShield()),
      },
      effect_skill_set_two_to_four_hits_while_poised: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, isPoised),
        apply: contexts.skillUse.apply(ops.setMultihit(values.randomInt(2, 4))),
      },
      effect_skill_raise_def_1_stage_in_either_stance: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, conditions.any(isBraced, isPoised)),
        apply: targets.ownerPet.apply(ops.changeStatStage('def', 1)),
      },
      effect_skill_add_power_40_while_poised: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, isPoised),
        apply: contexts.skillUse.apply(ops.addPower(40)),
      },
      effect_skill_add_next_use_guaranteed_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(requireMark(marks, ACCURACY))),
      },
      effect_mark_make_next_successfully_started_skill_sure_hit: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: ownerUsesWithAccuracy,
        apply: actions.sequence(contexts.skillUse.apply(ops.setSureHit()), removeMark),
      },
      effect_emblem_gain_15_rage_when_own_skill_grants_next_use_guaranteed_hit: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        when: conditions.all(
          conditions.ownerReceivesMark,
          conditions.selfUsesSkill,
          contexts.addMark.condition((_, events) => events.some(event => event.baseMark.id === ACCURACY)),
        ),
        apply: targets.ownerPet.apply(ops.addRage(15)),
      },
    })
  }
}
