import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { criticalDamage, nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { opponentHasMark, requireMark, targetHasMark } from '../../shared/marks/mark-queries'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { afterOpponentSkill, skillCategory } from '../../shared/skills/skill-queries'

const fangId = 'mark_cigubingya'
const freezeChance = numberParam({ default: 30, markId: 'mark_bingdong', tags: ['skill_effect_probability'] })
const incomingCritical = conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, criticalDamage)

@effectGroup({ id: 'nana' })
export class IceFangEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const fang = requireMark(marks, fangId)
    const mirror = requireMark(marks, 'mark_binglingjing')
    const frozen = requireMark(marks, 'mark_bingdong')
    const frostbite = requireMark(marks, 'mark_dongshang')
    return defineEffects({
      effect_ability_add_special_skill_crit_rate_25: afterSkillCheck(
        contexts.skillUse.apply(ops.addCritRate(25)),
        skillCategory('Special'),
      ),
      effect_emblem_special_skill_sure_hit: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureHit(2)),
        skillCategory('Special'),
      ),
      effect_skill_add_mark_target_cigubingya: markOnHit(targets.skillTarget, fang),
      effect_mark_increase_incoming_critical_attack_damage_25_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: incomingCritical,
        apply: changeDamagePercent(25),
      },
      effect_skill_add_power_50_if_target_has_cigubingya: addSkillPower(50, targetHasMark(fangId)),
      effect_skill_raise_atk_1_stage_if_opponent_has_cigubingya: beforeSkillHit(
        targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
        opponentHasMark(fangId),
      ),
      effect_skill_sure_hit_if_after_opponent_skill: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureHit(2)),
        afterOpponentSkill,
      ),
      effect_skill_lower_target_spe_1_stage_on_critical_hit: beforeSkillHit(
        targets.skillTarget.apply(ops.changeStatStage('spe', -1)),
        contexts.skillUse.condition((_, casts) => casts.some(cast => cast.crit)),
      ),
      effect_skill_add_mark_self_binglingjing: markOnHit(targets.ownerPet, mirror),
      effect_mark_frostbite_attacker_after_taking_critical_attack_damage: {
        triggers: [EffectTrigger.OnDamage],
        when: incomingCritical,
        apply: targets.damageOriginPet.apply(ops.addMark(frostbite)),
      },
      effect_skill_freeze_target_30_percent_if_has_cigubingya: {
        ...onSkillHit(
          targets.skillTarget.apply(ops.addMark(frozen)),
          targetHasMark(fangId),
          conditions.chance(freezeChance),
        ),
        parameters: { freezeChance },
      },
      effect_skill_add_crit_rate_25_if_target_frostbitten_or_frozen: afterSkillCheck(
        contexts.skillUse.apply(ops.addCritRate(25)),
        conditions.any(targetHasMark('mark_dongshang'), targetHasMark('mark_bingdong')),
      ),
      effect_skill_frostbite_fire_fighting_dragon_or_elfking_target: onSkillHit(
        targets.skillTarget
          .where(pet => pet.elements.some(element => ['Fire', 'Fighting', 'Dragon', 'ElfKing'].includes(element)))
          .apply(ops.addMark(frostbite)),
      ),
      effect_skill_sure_crit_if_target_hp_below_100: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureCrit(1)),
        targets.skillTarget.condition((_, pets) => pets.some(pet => pet.currentHp < 100)),
      ),
    })
  }
}
