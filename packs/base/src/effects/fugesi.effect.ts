import {
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { activeOwnerMarks, requireMark } from './mark-queries'
import { actualSkillTarget } from './skill-queries'

const poison = 'mark_zhongdu'
const renewal = 'mark_huichun'
const additionalStageChance = numberParam({ default: 50, tags: ['skill_effect_probability'] })

@effectGroup({ id: 'fugesi' })
export class FugesiEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const poisonMark = requireMark(marks, poison)
    const renewalMark = requireMark(marks, renewal)
    const statusSkill = contexts.skillUse.condition((_, uses) => uses.some(use => use.category === 'Status'))
    const selfUsesSkill = conditions.selfUsesSkill
    const usingStatusSkill = conditions.all(selfUsesSkill, statusSkill)
    const hitsPoisonedTarget = conditions.all(
      selfUsesSkill,
      actualSkillTarget
        .flatMap(pet => pet.marks)
        .where(mark => mark.baseId === poison && mark.isActive)
        .condition(checks.exists()),
    )
    const hasRenewal = conditions.all(selfUsesSkill, activeOwnerMarks(renewal).condition(checks.exists()))
    const restoreRage = targets.ownerPet.apply(ops.addRage(25))
    const addPower = contexts.skillUse.apply(ops.addPower(30))
    const doublePower = contexts.skillUse.apply(ops.amplifyPower(2))

    return defineEffects({
      effect_ability_add_zhongdu_50_percent_on_opponent_status_skill_hit: {
        triggers: [EffectTrigger.OnHit],
        priority: 0,
        when: conditions.all(usingStatusSkill, conditions.not(conditions.ownerIsSkillTarget), conditions.chance(50)),
        apply: actualSkillTarget.apply(ops.addMark(poisonMark)),
      },
      effect_emblem_add_self_huichun_50_percent_on_self_status_skill_hit: {
        triggers: [EffectTrigger.OnHit],
        priority: 0,
        when: conditions.all(usingStatusSkill, conditions.ownerIsSkillTarget, conditions.chance(50)),
        apply: targets.ownerPet.apply(ops.addMark(renewalMark)),
      },
      effect_skill_add_power_30_if_opponent_has_zhongdu: {
        triggers: [EffectTrigger.BeforeHit],
        priority: 0,
        when: hitsPoisonedTarget,
        apply: addPower,
      },
      effect_skill_add_power_30_if_has_huichun: {
        triggers: [EffectTrigger.BeforeHit],
        priority: 0,
        when: hasRenewal,
        apply: addPower,
      },
      effect_skill_add_2_hits_if_has_huichun: {
        triggers: [EffectTrigger.BeforeMultiHit],
        priority: 0,
        when: hasRenewal,
        apply: contexts.skillUse.apply(ops.addMultihitResult(2)),
      },
      effect_skill_add_rage_25_if_has_huichun: {
        triggers: [EffectTrigger.OnHit],
        priority: 0,
        when: hasRenewal,
        apply: restoreRage,
      },
      effect_skill_add_rage_25_if_opponent_has_zhongdu: {
        triggers: [EffectTrigger.OnHit],
        priority: 0,
        when: hitsPoisonedTarget,
        apply: restoreRage,
      },
      effect_skill_power_2x_if_opponent_has_zhongdu: {
        triggers: [EffectTrigger.BeforeHit],
        priority: 0,
        when: hitsPoisonedTarget,
        apply: doublePower,
      },
      effect_skill_power_2x_if_has_huichun: {
        triggers: [EffectTrigger.BeforeHit],
        priority: 0,
        when: hasRenewal,
        apply: doublePower,
      },
      effect_skill_reduce_opponent_spa_1_stage_50_percent: {
        triggers: [EffectTrigger.BeforeHit],
        priority: 0,
        parameters: { chance: additionalStageChance },
        when: conditions.all(selfUsesSkill, conditions.chance(additionalStageChance)),
        apply: actualSkillTarget.apply(ops.changeStatStage('spa', -1)),
      },
      effect_skill_raise_spd_1_stage_50_percent: {
        triggers: [EffectTrigger.BeforeHit],
        priority: 0,
        parameters: { chance: additionalStageChance },
        when: conditions.all(selfUsesSkill, conditions.chance(additionalStageChance)),
        apply: targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
      },
    })
  }
}
