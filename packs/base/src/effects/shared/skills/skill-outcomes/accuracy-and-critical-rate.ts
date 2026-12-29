import {
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  values,
} from '@arcadia-eternity/battle/authoring'
import { above, below } from '../../attributes/number-conditions'
import { opponentActiveValues, ownerPetValues } from '../../attributes/pet-values'
import {
  opponentHasMark,
  ownerHasMark,
  ownerMarksById,
  targetMarksById,
  skillTargetMarks,
} from '../../marks/mark-queries'
import { repeatBonus, repeatedUse } from '../consecutive-uses'
import { afterSkillCheck } from '../skill-events'

export function buildAccuracyAndCriticalRate() {
  return defineEffects({
    effect_skill_add_accuracy_20_if_opponent_has_mark_cuimian: afterSkillCheck(
      contexts.skillUse.apply(ops.addAccuracy(20)),
      opponentHasMark('mark_cuimian'),
    ),
    effect_skill_add_accuracy_25_per_shahezhili_turn: (() => {
      const parameters = { amount_step2: numberParam({ default: 25, tags: [], legacyAliases: [] }) }
      return {
        triggers: [EffectTrigger.AfterUseSkillCheck] as const,
        priority: 0,
        parameters,
        when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shahezhili')),
        apply: contexts.skillUse.apply(
          ops.addAccuracy(
            values.combine(
              ownerMarksById('mark_shahezhili')
                .select(mark => mark.duration)
                .all(),
              parameters.amount_step2,
              (items, factor) => items.map((n, index) => Math.floor(n * (index === 0 ? factor : 0))),
            ),
          ),
        ),
      }
    })(),
    effect_skill_add_accuracy_when_reused: afterSkillCheck(
      contexts.skillUse.apply(ops.addAccuracy(25)),
      conditions.all(conditions.ownerUsesSkill, repeatedUse),
    ),
    effect_skill_add_crit_rate_15_percent: afterSkillCheck(contexts.skillUse.apply(ops.addCritRate(15))),
    effect_skill_add_crit_rate_15_percent_if_hp_lt_half: afterSkillCheck(
      contexts.skillUse.apply(ops.addCritRate(15)),
      below(ownerPetValues.hp, ownerPetValues.maxHpTimes(0.5)),
    ),
    effect_skill_add_crit_rate_20_percent_if_hp_lt_half: afterSkillCheck(
      contexts.skillUse.apply(ops.addCritRate(20)),
      below(ownerPetValues.hp, ownerPetValues.maxHpTimes(0.5)),
    ),
    effect_skill_add_crit_rate_25_per_shahezhili_turn: (() => {
      const parameters = { amount_step2: numberParam({ default: 25, tags: [], legacyAliases: [] }) }
      return {
        triggers: [EffectTrigger.AfterUseSkillCheck] as const,
        priority: 0,
        parameters,
        when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shahezhili')),
        apply: contexts.skillUse.apply(
          ops.addCritRate(
            values.combine(
              ownerMarksById('mark_shahezhili')
                .select(mark => mark.duration)
                .all(),
              parameters.amount_step2,
              (items, factor) => items.map((n, index) => Math.floor(n * (index === 0 ? factor : 0))),
            ),
          ),
        ),
      }
    })(),
    effect_skill_add_crit_rate_30_per_usetime: afterSkillCheck(
      contexts.skillUse.apply(ops.addCritRate(repeatBonus(30, 3))),
    ),
    effect_skill_add_crit_rate_30_percent: afterSkillCheck(contexts.skillUse.apply(ops.addCritRate(30))),
    effect_skill_add_crit_rate_50_if_first: afterSkillCheck(
      contexts.skillUse.apply(ops.addCritRate(50)),
      conditions.firstSkillThisTurn,
    ),
    effect_skill_add_crit_rate_50_shuiwenzhenji: afterSkillCheck(
      contexts.skillUse.apply(ops.addCritRate(50)),
      ownerHasMark('mark_shuiwenzhenji'),
    ),
    effect_skill_add_crit_rate_65_if_first: afterSkillCheck(
      contexts.skillUse.apply(ops.addCritRate(65)),
      conditions.firstSkillThisTurn,
    ),
    effect_skill_add_crit_rate_70_shuiwenzhenji: afterSkillCheck(
      contexts.skillUse.apply(ops.addCritRate(70)),
      ownerHasMark('mark_shuiwenzhenji'),
    ),
    effect_skill_add_crit_rate_85_if_opponent_has_mark_shihua: afterSkillCheck(
      contexts.skillUse.apply(ops.addCritRate(85)),
      opponentHasMark('mark_shihua'),
    ),
    effect_skill_add_crit_rate_85_if_opponent_has_mark_zhongdu_and_shihua: afterSkillCheck(
      contexts.skillUse.apply(ops.addCritRate(85)),
      opponentHasMark('mark_zhongdu'),
      opponentHasMark('mark_shihua'),
    ),
    effect_skill_add_crit_rate_95_if_has_jinbao: afterSkillCheck(
      contexts.skillUse.apply(ops.addCritRate(95)),
      ownerHasMark('mark_jinbao'),
    ),
    effect_skill_add_crit_rate_ruodian: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 1,
      when: conditions.selfUsesSkill,
      apply: contexts.skillUse.apply(
        ops.addCritRate(
          targetMarksById('mark_ruodianjihao')
            .select(mark => mark.stack)
            .all()
            .map(items => items.map((n, index) => Math.floor(n * (index === 0 ? 45 : 0)))),
        ),
      ),
    },
    effect_skill_consume_xinzhiyinji_sure_hit: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      skillTargetMarks
        .byMark({ tag: 'xinzhiyinji_tag' })
        .where(mark => mark.isActive)
        .condition(checks.exists()),
    ),
    effect_skill_crit_if_first: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureCrit(1)),
      conditions.firstSkillThisTurn,
    ),
    effect_skill_increase_accuracy_50_if_higher_level: afterSkillCheck(
      contexts.skillUse.apply(ops.addAccuracy(50)),
      above(ownerPetValues.level, opponentActiveValues.level),
    ),
    effect_skill_increase_crit_rate_95_if_max_hp_gt_opponent: afterSkillCheck(
      contexts.skillUse.apply(ops.addCritRate(95)),
      above(ownerPetValues.maxHp, opponentActiveValues.maxHp),
    ),
  })
}
