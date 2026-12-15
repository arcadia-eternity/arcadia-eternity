import {
  checks,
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
import { markOnHit } from '../../shared/marks/apply-mark'
import { activeOpponentMarks, ownerHasActiveMark, requireMark, targetMarksById } from '../../shared/marks/mark-queries'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { nonStatusSkillUse } from '../../shared/skills/skill-queries'

const fang = 'mark_duya'
const poison = 'mark_zhongdu'
const targetHasFang = targetMarksById(fang)
  .where(mark => mark.isActive)
  .condition(checks.exists())
const targetIsPoisoned = targetMarksById(poison)
  .where(mark => mark.isActive)
  .condition(checks.exists())

@effectGroup({ id: 'kaka' })
export class KakaEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    return defineEffects({
      effect_ability_add_attack_power_5_if_target_has_duya: addSkillPower(5, nonStatusSkillUse, targetHasFang),
      effect_emblem_add_accuracy_10_if_owner_has_positive_spe_stage: afterSkillCheck(
        contexts.skillUse.apply(ops.addAccuracy(10)),
        ownerHasActiveMark('stat_stage_spe_up'),
      ),
      effect_skill_apply_duya_to_target_on_hit: markOnHit(targets.skillTarget, requireMark(marks, fang)),
      effect_skill_poison_target_with_duya_on_hit: onSkillHit(
        targets.skillTarget.apply(ops.addMark(requireMark(marks, poison))),
        targetHasFang,
      ),
      effect_skill_increase_damage_40_percent_if_target_poisoned: {
        markRelations: [{ operation: 'check', markId: poison }],
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          contexts.damage.condition((_, events) =>
            events.some(event => event.target.marks.some(mark => mark.isActive && mark.baseId === poison)),
          ),
        ),
        apply: changeDamagePercent(40),
      },
      effect_skill_add_power_40_if_target_has_duya: addSkillPower(40, targetHasFang),
      effect_skill_raise_spd_1_stage_if_opponent_has_duya: beforeSkillHit(
        targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
        activeOpponentMarks(fang).condition(checks.exists()),
      ),
      effect_skill_reduce_opponent_spd_1_stage_if_poisoned: beforeSkillHit(
        targets.skillTarget.apply(ops.changeStatStage('spd', -1)),
        targetIsPoisoned,
      ),
      effect_skill_add_power_60_if_target_has_duya_and_poison: addSkillPower(60, targetHasFang, targetIsPoisoned),
      effect_skill_add_crit_rate_35_if_hp_below_100: afterSkillCheck(
        contexts.skillUse.apply(ops.addCritRate(35)),
        targets.ownerPet.condition((_, pets) => pets.some(pet => pet.currentHp < 100)),
      ),
    })
  }
}
