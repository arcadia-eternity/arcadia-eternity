import { conditions, defineEffects, ops, targets } from '@arcadia-eternity/battle/authoring'
import { EffectTrigger } from '@arcadia-eternity/const'
import { below } from '../attributes/number-conditions'
import { opponentActiveValues, ownerPetValues } from '../attributes/pet-values'
import { ownerHasMark } from '../marks/mark-queries'
import { evenUse } from '../skills/consecutive-uses'
import { beforeSkillHit, skillDefeatsOpponent } from '../skills/skill-events'
import { chanceToChangeStage } from './chance-on-hit'
import { directSkillUse, stageProbabilities } from './probabilities'

export function buildRaiseSpeed() {
  return defineEffects({
    effect_skill_raise_spe_1_stage: {
      priority: 0,
      triggers: [EffectTrigger.BeforeHit],
      when: directSkillUse,
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_1_stage_10_percent: chanceToChangeStage(
      targets.ownerPet,
      'spe',
      1,
      stageProbabilities.raiseSpeStage10Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_spe_1_stage_20_percent: chanceToChangeStage(
      targets.ownerPet,
      'spe',
      1,
      stageProbabilities.raiseSpeStage20Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_spe_1_stage_5_percent: chanceToChangeStage(
      targets.ownerPet,
      'spe',
      1,
      stageProbabilities.raiseSpeStage5Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_spe_1_stage_50_percent: chanceToChangeStage(
      targets.ownerPet,
      'spe',
      1,
      stageProbabilities.raiseSpeStage50Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_spe_1_stage_after_2_uses: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
      evenUse,
    ),
    effect_skill_raise_spe_1_stage_if_hp_below_75_percent: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
      below(ownerPetValues.hp, ownerPetValues.maxHpTimes(0.75)),
    ),
    effect_skill_raise_spe_1_stage_if_opponent_female: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
      opponentActiveValues.hasGender('Female'),
    ),
    effect_skill_raise_spe_1_stage_if_opponent_has_tongjiling_on_defeated: {
      triggers: [EffectTrigger.OnDefeat],
      priority: 0,
      markRelations: [{ operation: 'check', target: 'opponent', markId: 'mark_tongjiling' }],
      when: conditions.all(skillDefeatsOpponent, ctx =>
        ctx.parent.target.marks.some(mark => mark.baseId === 'mark_tongjiling'),
      ),
      apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
    },
    effect_skill_raise_spe_1_stage_if_zhandoulingyu: beforeSkillHit(
      targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
      ownerHasMark('mark_zhandoulingyu'),
    ),
    effect_skill_raise_spe_20_percent: chanceToChangeStage(
      targets.ownerPet,
      'spe',
      1,
      stageProbabilities.raiseSpe20Percent.chance,
      directSkillUse,
    ),
    effect_skill_raise_spe_70_percent: chanceToChangeStage(
      targets.ownerPet,
      'spe',
      1,
      stageProbabilities.raiseSpe70Percent.chance,
      directSkillUse,
    ),
  })
}
