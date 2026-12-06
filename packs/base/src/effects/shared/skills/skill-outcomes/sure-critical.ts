import { checks, contexts, defineEffects, ops, targets, type EffectFrame } from '@arcadia-eternity/battle/authoring'
import { atMost, below } from '../../attributes/number-conditions'
import { ownerPetValues } from '../../attributes/pet-values'
import { fieldHasMark, opponentHasMark, ownerHasMark, targetMarksById } from '../../marks/mark-queries'
import { afterSkillCheck } from '../skill-events'

export function buildSureCritical() {
  return defineEffects({
    effect_skill_sure_crit_if_target_full_hp: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureCrit(1)),
      targets.skillTarget.condition((_, pets) => pets.some(pet => pet.currentHp === pet.stat.maxHp)),
    ),
    effect_skill_set_sure_crit_if_hp_below_half: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureCrit(1)),
      below(ownerPetValues.hp, ownerPetValues.maxHpTimes(0.5)),
    ),
    effect_skill_set_sure_crit_if_hp_below_quarter: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureCrit(1)),
      atMost(ownerPetValues.hp, ownerPetValues.maxHpDividedBy(4)),
    ),
    effect_skill_set_sure_hit_if_field_yemu: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      fieldHasMark('mark_global_yemu'),
    ),
    effect_skill_set_sure_hit_if_has_niliu: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      ownerHasMark('mark_niliu'),
    ),
    effect_skill_setsurehit_opponent_has_mark_kuihuazhongzi: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      opponentHasMark('mark_kuihuazhongzi'),
    ),
    effect_skill_sure_crit_below_1_4: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureCrit(0)),
      atMost(ownerPetValues.hp, ownerPetValues.maxHpDividedBy(4)),
    ),
    effect_skill_sure_crit_if_has_field: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureCrit(1)),
      targets.ownerMarks.where(mark => mark.tags.includes('area')).condition(checks.exists()),
    ),
    effect_skill_sure_crit_if_has_yitelingyu: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureCrit(1)),
      ownerHasMark('mark_yitelingyu'),
    ),
    effect_skill_sure_crit_if_opponent_bingdong: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureCrit(1)),
      opponentHasMark('mark_bingdong'),
    ),
    effect_skill_sure_crit_if_opponent_has_2_kongjuzhinian: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureCrit(1)),
      (ctx: EffectFrame) => {
        const left = ctx.read(
          targetMarksById('mark_kongjuzhinian')
            .select(mark => mark.stack)
            .all(),
        )
        const right = 2
        return right !== undefined && left.some(value => value >= right)
      },
    ),
    effect_skill_sure_crit_shuiwenzhenji: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureCrit(0)),
      ownerHasMark('mark_shuiwenzhenji'),
    ),
  })
}
