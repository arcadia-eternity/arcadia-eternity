import { checks, conditions, contexts, defineEffects, EffectTrigger, targets } from '@arcadia-eternity/battle/authoring'
import { hasAir } from '../../../groups/anke/air'
import { above, below, equalTo } from '../../attributes/number-conditions'
import { ownerPetValues } from '../../attributes/pet-values'
import { opponentHasMark, ownerHasMark } from '../../marks/mark-queries'
import { changeDamageAmount, changeDamagePercent } from '../damage-actions'
import { damageSkillElement, physicalDamage, specialDamage } from '../damage-conditions'

export function buildAbilityAndEmblemModifiers() {
  const twinBonus = contexts.battle.first().map(battle => (battle.format === 'doubles' ? 20 : 10))
  return defineEffects({
    effect_ability_add_damage_40_if_using_yutu_skill: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        contexts.damageSkill.condition((_ctx, events) => events.some(event => event.tags.includes('yutu'))),
      ),
      apply: changeDamageAmount(40),
    },
    effect_ability_damage_add_10: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamageAmount(twinBonus),
    },
    effect_ability_damage_amplify_10_percent_has_aideminyi: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_aideminyi')),
      apply: changeDamagePercent(10),
    },
    effect_ability_damage_amplify_10_percent_has_kongqichuliang: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, hasAir),
      apply: changeDamagePercent(10),
    },
    effect_ability_damage_amplify_10_percent_opponent_has_manxingduyao: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, opponentHasMark('mark_manxingduyao')),
      apply: changeDamagePercent(10),
    },
    effect_ability_damage_amplify_10_percent_opponent_has_pofang: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_pofang')),
      apply: changeDamagePercent(10),
    },
    effect_ability_damage_amplify_15_percent_opponent_has_shaoshang: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, opponentHasMark('mark_shaoshang')),
      apply: changeDamagePercent(15),
    },
    effect_ability_damage_amplify_15_percent_opponent_has_xuanyun: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, opponentHasMark('mark_xuanyun')),
      apply: changeDamagePercent(15),
    },
    effect_ability_damage_boost_10_percent_when_first: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, conditions.firstSkillThisTurn),
      apply: changeDamagePercent(10),
    },
    effect_ability_damage_reduction_10: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamageAmount(twinBonus.map(amount => -amount)),
    },
    effect_ability_damage_reduction_10_percent_when_last: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, conditions.not(conditions.lastSkillThisTurn)),
      apply: changeDamagePercent(-10),
    },
    effect_ability_damage_reduction_50_percent_at_full_hp: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, equalTo(ownerPetValues.hp, ownerPetValues.maxHp)),
      apply: changeDamagePercent(-50),
    },
    effect_ability_damage_reduction_below_25_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, below(ownerPetValues.hp, ownerPetValues.maxHpDividedBy(4))),
      apply: changeDamagePercent(-25),
    },
    effect_ability_fixed_damage_15_when_has_penti: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfBeDamaged,
        targets.ownerMarks.where(mark => mark.tags.includes('penti')).condition(checks.exists()),
      ),
      apply: changeDamageAmount(15),
    },
    effect_ability_ice_damage_boost_15_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, damageSkillElement('Ice')),
      apply: changeDamagePercent(15),
    },
    effect_ability_increase_special_damage_taken_15_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, specialDamage),
      apply: changeDamagePercent(15),
    },
    effect_ability_physical_damage_reduction_below_25_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfBeDamaged,
        below(ownerPetValues.hp, ownerPetValues.maxHpDividedBy(4)),
        physicalDamage,
      ),
      apply: changeDamagePercent(-30),
    },
    effect_ability_reduce_damage_10_if_has_mark_huanxiang: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, ownerHasMark('mark_huanxiang')),
      apply: changeDamagePercent(-10),
    },
    effect_ability_reduce_damage_10_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamagePercent(-10),
    },
    effect_ability_reduce_damage_10_percent_has_shazhidanke: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, ownerHasMark('mark_shazhidanke')),
      apply: changeDamagePercent(-10),
    },
    effect_ability_reduce_damage_10_percent_when_opponent_has_cuimian: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      markRelations: [{ operation: 'check', target: 'opponent', markId: 'mark_cuimian' }],
      when: conditions.all(conditions.ownerIsActive, conditions.skillActorDiffersFromOwner, ctx => {
        const attacker = ctx.read(targets.damageOriginPet.first())
        return (
          !!attacker &&
          attacker.owner === ctx.read(targets.opponentPlayer.first()) &&
          attacker.marks.some(mark => mark.baseId === 'mark_cuimian')
        )
      }),
      apply: changeDamagePercent(-10),
    },
    effect_ability_reduce_damage_when_max_hp_over_500: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, above(ownerPetValues.maxHp, 500)),
      apply: changeDamagePercent(-10),
    },
    effect_ability_reduce_physical_damage_30_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, physicalDamage),
      apply: changeDamagePercent(-30),
    },
    effect_ability_reduce_special_damage_10_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, specialDamage),
      apply: changeDamagePercent(-10),
    },
    effect_ability_shuiliangbaohe_increase_damage_10_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shuiliangbaohe')),
      apply: changeDamagePercent(10),
    },
    effect_ability_shuiliangchongzu_increase_damage_5_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_shuiliangchongzu')),
      apply: changeDamagePercent(5),
    },
    effect_emblem_add_damage_if_has_niliu: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_niliu')),
      apply: changeDamagePercent(10),
    },
    effect_emblem_climax_damage_boost_10_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        contexts.damageSkill.condition((_ctx, events) => events[0]?.category === 'Climax'),
      ),
      apply: changeDamagePercent(10),
    },
    effect_emblem_increase_quan_skill_damage_5_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfBeDamaged,
        contexts.damageSkill.condition((_ctx, events) => events.some(event => event.tags.includes('quan'))),
      ),
      apply: changeDamagePercent(5),
    },
    effect_emblem_zhongji_damage_boost_35_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfBeDamaged,
        contexts.damageSkill.condition((_ctx, events) => events[0]?.id === 'skill_zhongji'),
      ),
      apply: changeDamagePercent(35),
    },
  })
}
