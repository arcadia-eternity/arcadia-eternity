import { conditions, contexts, defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { criticalDamage, nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { targetHasMark, requireMark } from '../../shared/marks/mark-queries'
import { canBeDrowned } from '../../shared/marks/status-targets'
import { afterSkillCheck, beforeSkillHit } from '../../shared/skills/skill-events'
import { stageLevel } from '../../shared/stat-stages/positive-stages'

@effectGroup({ id: 'critical-waves' })
export class CriticalWaves {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const incomingCrit = conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, criticalDamage)
    const bonus = targets.skillTarget
      .flatMap(pet => pet.marks)
      .all()
      .map(entries => entries.reduce((total, mark) => total + Math.max(0, stageLevel(mark)) * 20, 0))
    return defineEffects({
      effect_ability_drown_attacker_on_critical_hit: {
        triggers: [EffectTrigger.OnDamage],
        when: incomingCrit,
        apply: targets.damageOriginPet.where(canBeDrowned).apply(ops.addMark(requireMark(marks, 'mark_nishui'))),
      },
      effect_emblem_clear_negative_stages_when_critically_hit: {
        triggers: [EffectTrigger.OnDamage],
        when: incomingCrit,
        apply: targets.ownerPet.apply(ops.clearStatStages({ stats: [], strategy: 'negative' })),
      },
      effect_skill_increase_target_critical_damage_taken: markOnHit(
        targets.skillTarget,
        requireMark(marks, 'mark_shuizhichengchi'),
      ),
      effect_mark_increase_critical_damage_taken_50: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: incomingCrit,
        apply: changeDamagePercent(50),
      },
      effect_skill_sure_crit_if_target_drowning: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureCrit()),
        targetHasMark('mark_nishui'),
      ),
      effect_skill_ignore_positive_defense_stages: beforeSkillHit(
        contexts.skillUse.apply(ops.setIgnoreStageStrategy('positive')),
      ),
      effect_skill_gain_20_crit_per_target_boost: afterSkillCheck(contexts.skillUse.apply(ops.addCritRate(bonus))),
    })
  }
}
