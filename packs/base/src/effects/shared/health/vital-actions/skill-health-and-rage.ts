import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { equalTo } from '../../attributes/number-conditions'
import { ownerPetValues } from '../../attributes/pet-values'
import { damageHpLoss } from '../../damage/damage-result'
import { fieldHasMark, opponentHasMark, ownerHasMark, ownerMarksById, targetHasMark } from '../../marks/mark-queries'
import { beforeSkillHit, onSkillHit, skillDefeatsOpponent } from '../../skills/skill-events'

export function buildSkillHealthAndRage() {
  return defineEffects({
    effect_skill_heal_125_if_aideminyi: onSkillHit(
      actions.sequence(targets.ownerPet.apply(ops.heal(125))),
      ownerHasMark('mark_aideminyi'),
    ),
    effect_skill_heal_25_percent_damage_dealt_if_opponent_jingshencuoluan: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_jingshencuoluan')),
      apply: actions.sequence(targets.ownerPet.apply(ops.lifesteal(25))),
    },
    effect_skill_heal_70_double_if_field_yemu: (() => {
      const parameters = {
        action0_value_true: numberParam({ default: 140, tags: [], legacyAliases: [] }),
        action0_value_false: numberParam({ default: 70, tags: [], legacyAliases: [] }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          targets.ownerPet.apply(
            ops.heal(
              values.choose(
                fieldHasMark('mark_global_yemu'),
                parameters.action0_value_true,
                parameters.action0_value_false,
              ),
            ),
          ),
        ),
      }
    })(),
    effect_skill_heal_by_damage_25_zhongzinengliang: {
      triggers: [EffectTrigger.PostDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: actions.sequence(
        targets.ownerPet.apply(
          ops.heal(
            values.combine(
              damageHpLoss.map(n => Math.floor(n / 4)),
              ownerMarksById('mark_zhongzinengliang')
                .select(mark => mark.stack)
                .all(),
              (n, factors) => Math.floor(n * (factors[0] ?? 0)),
            ),
          ),
        ),
      ),
    },
    effect_skill_heal_half_damage_dealt_if_3_hits: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        equalTo(contexts.damageSkill.select(event => event.hits).first(), 3),
      ),
      apply: actions.sequence(targets.ownerPet.apply(ops.lifesteal(50))),
    },
    effect_skill_heal_eighth_max_hp_plus_air_stacks: onSkillHit(
      targets.ownerPet.apply(
        ops.heal(
          values.combine(
            ownerPetValues.maxHp,
            ownerMarksById('mark_kongqichuliang').all(),
            (maxHp, marks) => Math.floor(maxHp / 8) + (marks.find(mark => mark.isActive)?.stack ?? 0),
          ),
        ),
      ),
    ),
    effect_skill_heal_self_def_quarter_hit_or_miss: {
      triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(
        ops.heal(ownerPetValues.statWithoutStages('def').map(amount => Math.floor(amount / 4))),
      ),
    },
    effect_skill_heal_self_eighth: onSkillHit(actions.sequence(targets.ownerPet.apply(ops.healByMaxHp(12.5)))),
    effect_skill_heal_self_quarter_if_opponent_has_kaowen_on_defeat_opponent: {
      triggers: [EffectTrigger.OnDefeat],
      priority: 0,
      markRelations: [{ operation: 'check', target: 'opponent', markId: 'mark_kaowen' }],
      when: conditions.all(skillDefeatsOpponent, ctx =>
        ctx.parent.target.marks.some(mark => mark.baseId === 'mark_kaowen'),
      ),
      apply: actions.sequence(targets.ownerPet.apply(ops.healByMaxHp(25))),
    },
    effect_skill_reduce_opponent_rage_30_if_opponent_has_tongjiling: onSkillHit(
      actions.sequence(targets.skillTarget.apply(ops.reduceRage(30))),
      targetHasMark('mark_tongjiling'),
    ),
    effect_skill_reduce_self_hp_1_6: {
      tags: ['hp-cost'],
      ...beforeSkillHit(actions.sequence(targets.ownerPet.apply(ops.dealDamage(ownerPetValues.maxHpDividedBy(6))))),
    },
    effect_skill_self_damage_25_percent: {
      triggers: [EffectTrigger.PostDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill),
      apply: actions.sequence(targets.ownerPet.apply(ops.dealDamage(damageHpLoss.map(n => Math.floor(n * 0.25))))),
    },
  })
}
