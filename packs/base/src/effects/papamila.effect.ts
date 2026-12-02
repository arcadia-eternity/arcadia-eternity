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
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { activeOwnerMarks, requireMark } from './mark-queries'
import { actualSkillTarget } from './skill-queries'

const exposedRear = 'mark_touxi'
const flanked = 'mark_tuci'
const dandruff = 'mark_xiufachuzhong'
const shampooed = 'mark_touxiewuzong'

function onHit(apply: Action) {
  return {
    triggers: [EffectTrigger.OnHit] as const,
    priority: 0,
    when: conditions.selfUsesSkill,
    apply,
  }
}

function damageCategory(category: 'Physical' | 'Special' | 'Climax') {
  return contexts.damageSkill.condition((_, skills) => skills.some(skill => skill.category === category))
}

@effectGroup({ id: 'papamila' })
export class PapamilaEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const rearMark = requireMark(marks, exposedRear)
    const flankedMark = requireMark(marks, flanked)
    const dandruffMark = requireMark(marks, dandruff)
    const shampooedMark = requireMark(marks, shampooed)
    const actualTargetRearMarks = actualSkillTarget
      .flatMap(pet => pet.marks)
      .where(mark => mark.baseId === exposedRear && mark.isActive)
    const actualTargetExposed = actualTargetRearMarks.condition(checks.exists())
    const ownerShampooed = activeOwnerMarks(shampooed).condition(checks.exists())
    const boostDamage = contexts.damage.apply(ops.modifyDamage({ percent: 50, delta: 0 }))

    return defineEffects({
      effect_skill_add_mark_target_touxi: onHit(actualSkillTarget.apply(ops.addMark(rearMark))),
      effect_skill_refresh_mark_target_touxi: {
        ...onHit(actualSkillTarget.apply(ops.addMark(rearMark))),
        when: conditions.all(conditions.selfUsesSkill, actualTargetExposed),
      },
      effect_skill_replace_target_touxi_with_tuci: {
        ...onHit(
          actions.sequence(
            actualTargetRearMarks.apply(ops.removeMark()),
            actualSkillTarget.apply(ops.addMark(flankedMark)),
          ),
        ),
        when: conditions.all(conditions.selfUsesSkill, actualTargetExposed),
      },
      effect_skill_add_mark_target_xiufagengchuzhong_unless_touxiequwuzong: {
        ...onHit(actualSkillTarget.apply(ops.addMark(dandruffMark))),
        when: conditions.all(conditions.selfUsesSkill, conditions.not(ownerShampooed)),
      },
      effect_skill_add_mark_self_touxiequwuzong: onHit(targets.ownerPet.apply(ops.addMark(shampooedMark))),
      effect_mark_increase_special_skill_damage_taken_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, damageCategory('Special')),
        apply: boostDamage,
      },
      effect_mark_increase_physical_skill_damage_taken_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, damageCategory('Physical')),
        apply: boostDamage,
      },
      effect_mark_increase_skill_damage_dealt_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: boostDamage,
      },
      effect_mark_increase_climax_damage_dealt_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, damageCategory('Climax')),
        apply: boostDamage,
      },
      effect_emblem_reduce_touxiequwuzong_rage_cost_5: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, uses) => uses.some(use => use.skill.baseId === 'skill_touxiequwuzong')),
        ),
        apply: contexts.skillUse
          .property('rage')
          .apply(ops.assign(contexts.skillUse.select(use => Math.max(0, use.rage - 5)).first())),
      },
    })
  }
}
