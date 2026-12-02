import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  values,
} from '@arcadia-eternity/battle/authoring'
import { airStacks } from '../../../groups/anke/air'
import { above, below, equalTo } from '../../attributes/number-conditions'
import { opponentActiveValues, ownerPetValues } from '../../attributes/pet-values'
import { opponentHasMark, ownerHasMark, ownerMarksById } from '../../marks/mark-queries'
import { repeatBonus, repeatedUse } from '../../skills/consecutive-uses'
import { afterOpponentSkill } from '../../skills/skill-queries'
import { changeDamageAmount, changeDamagePercent } from '../damage-actions'

export function buildSkillModifiers() {
  return defineEffects({
    effect_skill_add_damage_40_or_80_if_has_xukongganying: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamageAmount(values.choose(ownerHasMark('mark_xukongganying'), 80, 40)),
    },
    effect_skill_add_damage_50_or_100_if_has_xukongganying: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamageAmount(values.choose(ownerHasMark('mark_xukongganying'), 100, 50)),
    },
    effect_skill_add_damage_50_per_usetime: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill),
      apply: changeDamagePercent(repeatBonus(50, 3)),
    },
    effect_skill_add_damage_50_percent_if_last: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, afterOpponentSkill),
      apply: changeDamagePercent(50),
    },
    effect_skill_add_damage_80_if_opponent_has_mark_zhongdu: (() => {
      const parameters = { delta: numberParam({ default: 80, tags: [], legacyAliases: [] }) }
      return {
        triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
        priority: 0,
        parameters,
        when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_zhongdu')),
        apply: changeDamageAmount(parameters.delta),
      }
    })(),
    effect_skill_add_damage_by_kongqichuliang: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamageAmount(airStacks),
    },
    effect_skill_add_damage_maxhp_1_4_maxhp_max_180: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, equalTo(opponentActiveValues.hp, opponentActiveValues.maxHp)),
      apply: changeDamageAmount(opponentActiveValues.maxHpDividedBy(4).map(n => Math.min(n, 180))),
    },
    effect_skill_add_damage_spa_sixth: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamageAmount(ownerPetValues.stat('spa').map(n => Math.floor(n / 6))),
    },
    effect_skill_add_fixed_damage_100_if_has_jinbao: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_jinbao')),
      apply: changeDamageAmount(100),
    },
    effect_skill_add_fixed_damage_25_if_3_hits: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        equalTo(contexts.damageSkill.select(event => event.hits).first(), 3),
      ),
      apply: changeDamageAmount(25),
    },
    effect_skill_add_fixed_damage_50: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamageAmount(50),
    },
    effect_skill_add_fixed_damage_50_if_first: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, conditions.firstSkillThisTurn),
      apply: changeDamageAmount(50),
    },
    effect_skill_add_fixed_damage_50_if_last: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, afterOpponentSkill),
      apply: changeDamageAmount(50),
    },
    effect_skill_add_fixed_damage_55: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamageAmount(55),
    },
    effect_skill_add_fixed_damage_6_percent_max_hp: (() => {
      const parameters = {
        delta_step1: numberParam({
          default: 0.06,
          tags: [],
          legacyAliases: ['effect_skill_add_fixed_damage_6_percent_max_hp.fixed_damage_percent'],
        }),
      }
      return {
        triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
        priority: 0,
        parameters,
        when: conditions.selfUsesSkill,
        apply: changeDamageAmount(
          values.combine(opponentActiveValues.maxHp, parameters.delta_step1, (n, factor) => Math.floor(n * factor)),
        ),
      }
    })(),
    effect_skill_damage_increase_30_percent_if_first: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, conditions.firstSkillThisTurn),
      apply: changeDamagePercent(30),
    },
    effect_skill_damage_increase_30_percent_if_last: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, afterOpponentSkill),
      apply: changeDamagePercent(30),
    },
    effect_skill_damage_increase_50_if_has_jinbao: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_jinbao')),
      apply: changeDamagePercent(50),
    },
    effect_skill_damage_increase_50_if_has_zhaocai: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_zhaocai')),
      apply: changeDamagePercent(50),
    },
    effect_skill_damage_reduce_50_if_has_jinbao: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_jinbao')),
      apply: changeDamagePercent(-50),
    },
    effect_skill_damage_reduce_50_if_has_zhaocai: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_zhaocai')),
      apply: changeDamagePercent(-50),
    },
    effect_skill_fixed_damage_30_70: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamageAmount(values.randomInt(30, 70)),
    },
    effect_skill_fixed_damage_30_70_if_opponent_has_cuimian: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_cuimian')),
      apply: changeDamageAmount(values.randomInt(30, 70)),
    },
    effect_skill_fixed_damage_40: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamageAmount(40),
    },
    effect_skill_fixed_damage_50: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill),
      apply: changeDamageAmount(50),
    },
    effect_skill_fixed_damage_50_if_hp_lt_half: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, below(ownerPetValues.hp, ownerPetValues.maxHpTimes(0.5))),
      apply: changeDamageAmount(50),
    },
    effect_skill_fixed_damage_7_percent_max_hp: (() => {
      const parameters = { delta_step1: numberParam({ default: 0.07, tags: [], legacyAliases: [] }) }
      return {
        triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
        priority: 0,
        parameters,
        when: conditions.selfUsesSkill,
        apply: changeDamageAmount(
          values.combine(opponentActiveValues.maxHp, parameters.delta_step1, (n, factor) => Math.floor(n * factor)),
        ),
      }
    })(),
    effect_skill_fixed_damage_max_hp_1_8: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamageAmount(opponentActiveValues.maxHpDividedBy(8)),
    },
    effect_skill_fixed_damage_with_qianggong_stack_if_atk_over_500: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        above(ownerPetValues.stat('atk'), 500),
        ownerHasMark('mark_qianggong'),
      ),
      apply: changeDamageAmount(
        ownerMarksById('mark_qianggong')
          .select(mark => mark.stack)
          .first()
          .map(n => Math.floor(n * 35)),
      ),
    },
    effect_skill_reduce_damage_on_consecutive_hits_10_percent_max_2: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      tags: ['xingzhili'],
      when: conditions.all(conditions.selfUsesSkill, repeatedUse),
      apply: changeDamagePercent(repeatBonus(-10, 2)),
    },
    effect_zhongzinengliang_damage_reduction: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      consumesStacks: 1,
      when: conditions.all(conditions.selfBeDamaged),
      apply: changeDamagePercent(-20),
    },
  })
}
