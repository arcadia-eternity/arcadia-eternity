import { checks, contexts, defineEffects, ops, values } from '@arcadia-eternity/battle/authoring'
import { above, below } from '../../attributes/number-conditions'
import { opponentActiveValues, ownerPetValues } from '../../attributes/pet-values'
import { skillTargetMarks } from '../../marks/mark-queries'
import { afterSkillCheck } from '../../skills/skill-events'

export function buildConditionalMultihit() {
  return defineEffects({
    effect_skill_consume_xinzhiyinji_multihit: afterSkillCheck(
      contexts.skillUse.apply(ops.setMultihit(values.randomInt(5, 8))),
      skillTargetMarks.where(mark => mark.tags.includes('xinzhiyinji_tag')).condition(checks.exists()),
    ),
    effect_skill_multihit_if_height_above_100: afterSkillCheck(
      contexts.skillUse.apply(ops.setMultihit(3)),
      above(ownerPetValues.height, 100),
    ),
    effect_skill_multihit_if_height_gt_opponent: afterSkillCheck(
      contexts.skillUse.apply(ops.setMultihit(3)),
      above(ownerPetValues.height, opponentActiveValues.height),
    ),
    effect_skill_multihit_if_height_lt_opponent: afterSkillCheck(
      contexts.skillUse.apply(ops.setMultihit(3)),
      below(ownerPetValues.height, opponentActiveValues.height),
    ),
  })
}
