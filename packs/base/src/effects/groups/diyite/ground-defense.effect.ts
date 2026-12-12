import { conditions, contexts, defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { above, below } from '../../shared/attributes/number-conditions'
import { ownerPetValues, opponentActiveValues } from '../../shared/attributes/pet-values'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, specialDamage } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'
import { repeatedUse } from '../../shared/skills/consecutive-uses'
import { multiplySkillPower } from '../../shared/skills/power'
import { onSkillHit } from '../../shared/skills/skill-events'
import { stageOf } from '../../shared/stat-stages/positive-stages'

@effectGroup({ id: 'ground-defense' })
export class GroundDefense {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const incoming = conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage)
    return defineEffects({
      effect_ability_reduce_special_damage_taken_15_if_spd_stage_lower: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          incoming,
          specialDamage,
          below(targets.ownerMarks.all().map(stageOf('spd')), targets.opponentMarks.all().map(stageOf('spd'))),
        ),
        apply: changeDamagePercent(-15),
      },
      effect_emblem_increase_special_damage_15_if_spd_higher: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          specialDamage,
          above(ownerPetValues.stat('spd'), opponentActiveValues.stat('spd')),
        ),
        apply: changeDamagePercent(15),
      },
      effect_skill_add_mark_self_dihezhihu: markOnHit(targets.ownerPet, requireMark(marks, 'mark_dihezhihu')),
      effect_skill_add_mark_self_dundi: markOnHit(targets.ownerPet, requireMark(marks, 'mark_dundi')),
      effect_skill_double_power_if_target_def_boosted: multiplySkillPower(
        2,
        above(targets.opponentMarks.all().map(stageOf('def')), 0),
      ),
      effect_skill_gain_damage_cap_unless_repeated: onSkillHit(
        targets.ownerPet.apply(ops.addMark(requireMark(marks, 'mark_podi'))),
        conditions.not(repeatedUse),
      ),
      effect_mark_reduce_attack_damage_65_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: incoming,
        apply: changeDamagePercent(-65),
      },
      effect_mark_cap_next_attack_damage_at_170: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: incoming,
        consumesStacks: 1,
        apply: contexts.damage.apply(ops.setDamageThreshold({ max: 170 })),
      },
    })
  }
}
