import {
  actions,
  checks,
  conditions,
  contexts,
  damagePoints,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage } from './damage-conditions'
import { activeOwnerMarks, requireMark } from './mark-queries'
import { actualSkillTarget, afterOpponentSkill } from './skill-queries'

const rubber = activeOwnerMarks('mark_xiangjiao').condition(checks.exists())
const elastic = activeOwnerMarks('mark_gaotan').condition(checks.exists())
const elasticRubber = conditions.all(rubber, elastic)
const receivedAttackDamage = conditions.all(
  conditions.selfBeDamaged,
  contexts.damageResult.condition((_, results) =>
    results.some(result => result.origin.trigger === 'skill' && result.hpLoss > 0),
  ),
)
const skillHpLoss = contexts.skillUse.select(cast => cast.damageSummary?.totalHpLoss ?? 0).first()
const primalHealing = contexts.skillUse.condition((_, casts) =>
  casts.some(cast => {
    const loss = cast.damageSummary?.totalHpLoss ?? 0
    return loss > 0 && loss < 100
  }),
)
const restorativeHealing = contexts.skillUse.condition((_, casts) =>
  casts.some(cast => (cast.damageSummary?.totalHpLoss ?? 0) > 100),
)
const isNegativeStatus = (mark: { readonly tags: readonly string[] }) =>
  mark.tags.includes('status') || mark.tags.includes('exceptional')

@effectGroup({ id: 'xiangpishenjun' })
export class XiangpishenjunEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const rubberMark = requireMark(marks, 'mark_xiangjiao')
    const elasticMark = requireMark(marks, 'mark_gaotan')
    const barrierMark = requireMark(marks, 'mark_jiejie')
    const reflectionMark = requireMark(marks, 'mark_qianglifantan')
    const erasureMark = requireMark(marks, 'mark_cachu')
    const addRubber = targets.ownerPet.apply(ops.addMark(rubberMark))
    const addElastic = targets.ownerPet.apply(ops.addMark(elasticMark))
    const effectiveHpLoss = contexts.damageResult.select(result => result.hpLoss).first()

    return defineEffects({
      effect_ability_reflect_25_on_attack_hp_loss: {
        triggers: [EffectTrigger.OnDamage],
        when: receivedAttackDamage,
        apply: targets.damageOriginPet.apply(ops.dealDamage(25)),
      },
      effect_emblem_heal_self_20_after_opponent_skill: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: conditions.all(conditions.selfUsesSkill, afterOpponentSkill),
        apply: targets.ownerPet.apply(ops.heal(20)),
      },
      effect_skill_add_mark_self_xiangjiao: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: addRubber,
      },
      effect_mark_add_spa_50: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: targets.ownerPet.apply(ops.addAttributeModifier('spa', 'delta', 50)),
      },
      effect_skill_clear_self_status_and_negative_stages_if_has_xiangjiao: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, rubber),
        apply: actions.sequence(
          targets.ownerMarks.where(isNegativeStatus).apply(ops.removeMark()),
          targets.ownerPet.apply(ops.clearStatStages({ stats: [], strategy: 'negative' })),
        ),
      },
      effect_skill_set_multihit_4_to_5_if_has_xiangjiao: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, rubber),
        apply: contexts.skillUse.apply(ops.setMultihit(values.randomInt(4, 5))),
      },
      effect_skill_add_mark_self_xiangjiaojiejie: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(barrierMark)),
      },
      effect_mark_immune_status_if_has_xiangjiao: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        when: conditions.all(
          conditions.ownerReceivesMark,
          rubber,
          contexts.addMark.condition((_, events) => events.some(event => isNegativeStatus(event.baseMark))),
        ),
        apply: contexts.addMark.apply(ops.disableContext()),
      },
      effect_skill_add_mark_self_gaodan: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: addElastic,
      },
      effect_mark_add_crit_rate_15_percent: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: targets.ownerPet.apply(ops.addAttributeModifier('critRate', 'delta', 15)),
      },
      effect_skill_heal_self_100_minus_skill_hp_loss: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: conditions.all(conditions.selfUsesSkill, primalHealing),
        apply: targets.ownerPet.apply(ops.heal(skillHpLoss.map(loss => Math.max(0, 100 - loss)))),
      },
      effect_skill_clear_opponent_positive_stages_if_has_gaodan: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, elastic),
        apply: actualSkillTarget.apply(ops.clearStatStages({ stats: [], strategy: 'positive' })),
      },
      effect_skill_remove_opponent_shields: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.selfUsesSkill,
        apply: actualSkillTarget
          .flatMap(pet => pet.marks)
          .where(mark => mark.config.isShield === true)
          .apply(ops.removeMark()),
      },
      effect_skill_add_mark_self_qianglifantan: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(reflectionMark)),
      },
      effect_mark_reflect_next_attack_hp_loss_double_if_has_gaodan: {
        triggers: [EffectTrigger.OnDamage],
        consumesStacks: 1,
        when: receivedAttackDamage,
        apply: actions.choose(
          elastic,
          targets.damageOriginPet.apply(ops.dealDamage(effectiveHpLoss.map(loss => loss * 2))),
          targets.damageOriginPet.apply(ops.dealDamage(effectiveHpLoss)),
        ),
      },
      effect_skill_clear_field_and_remove_opponent_ranliao: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          contexts.battle
            .flatMap(battle => battle.marks)
            .where(mark => mark.baseId.startsWith('mark_global_'))
            .apply(ops.removeMark()),
          actualSkillTarget
            .flatMap(pet => pet.marks)
            .where(mark => mark.baseId === 'mark_ranliao')
            .apply(ops.removeMark()),
        ),
      },
      effect_skill_add_mark_self_xiangjiao_and_gaodan: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actions.sequence(addRubber, addElastic),
      },
      effect_skill_add_mark_self_cachu: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(erasureMark)),
      },
      effect_mark_prevent_damage_20_percent_of_attacker_max_hp: {
        triggers: [EffectTrigger.Shield],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage),
        apply: contexts.damage.apply(
          ops.preventDamagePoints(
            targets.damageOriginPet.select(pet => damagePoints(Math.floor(pet.stat.maxHp / 5))).first(),
          ),
        ),
      },
      effect_skill_heal_self_skill_hp_loss_minus_100_if_has_xiangjiao_and_gaodan: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: conditions.all(conditions.selfUsesSkill, elasticRubber, restorativeHealing),
        apply: targets.ownerPet.apply(ops.heal(skillHpLoss.map(loss => Math.max(0, loss - 100)))),
      },
      effect_skill_raise_priority_1_if_has_xiangjiao_and_gaodan: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, elasticRubber),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
    })
  }
}
