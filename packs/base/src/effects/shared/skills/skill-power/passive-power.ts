import { conditions, contexts, defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'
import { atLeast, below, equalTo } from '../../attributes/number-conditions'
import { ownerPetValues } from '../../attributes/pet-values'
import { addSkillPower } from '../power'
import { skillCategory, skillElement, skillHasTag } from '../skill-queries'

export function buildPassivePower() {
  return defineEffects({
    effect_ability_add_power_50_percent_normal: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(conditions.ownerUsesSkill, skillElement('Normal')),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.5)),
    },
    effect_ability_amplify_power_consume_ruodian: {
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      priority: 0,
      when: conditions.all(
        conditions.ownerUsesSkill,
        below(ownerPetValues.hp, ownerPetValues.maxHpDividedBy(4)),
        skillHasTag('consume_ruodian'),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.25)),
    },
    effect_ability_damage_amplify_10_percent_weight_100kg: {
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      priority: 0,
      when: conditions.all(conditions.ownerUsesSkill, atLeast(ownerPetValues.weight, 100)),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.1)),
    },
    effect_ability_fennu_power_boost_10_percent_when_rage_between_50_and_70: {
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      priority: 0,
      when: conditions.all(
        conditions.ownerUsesSkill,
        atLeast(targets.selfPlayer.select(player => player.currentRage).first(), 50),
        below(targets.selfPlayer.select(player => player.currentRage).first(), 70),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.1)),
    },
    effect_ability_fennu_power_boost_15_percent_when_rage_gt_70: {
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      priority: 0,
      when: conditions.all(
        conditions.ownerUsesSkill,
        atLeast(targets.selfPlayer.select(player => player.currentRage).first(), 70),
        below(
          targets.selfPlayer.select(player => player.currentRage).first(),
          targets.selfPlayer.select(player => player.maxRage).first(),
        ),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.15)),
    },
    effect_ability_fennu_power_boost_25_percent_when_full_rage: {
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      priority: 0,
      when: conditions.all(
        conditions.ownerUsesSkill,
        equalTo(
          targets.selfPlayer.select(player => player.currentRage).first(),
          targets.selfPlayer.select(player => player.maxRage).first(),
        ),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.25)),
    },
    effect_ability_fire_power_boost_below_25_percent: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(
        conditions.ownerUsesSkill,
        below(ownerPetValues.hp, ownerPetValues.maxHpDividedBy(4)),
        skillElement('Fire'),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.25)),
    },
    effect_ability_water_power_boost_below_25_percent: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(
        conditions.ownerUsesSkill,
        below(ownerPetValues.hp, ownerPetValues.maxHpDividedBy(4)),
        skillElement('Water'),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.25)),
    },
    effect_global_power_35_percent_bug: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.any(
        contexts.skillUse.condition((_ctx, events) =>
          events.some(event => (['Bug'] as string[]).includes(event.element)),
        ),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.35)),
    },
    effect_global_power_35_percent_electric: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.any(
        contexts.skillUse.condition((_ctx, events) =>
          events.some(event => (['Electric'] as string[]).includes(event.element)),
        ),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.35)),
    },
    effect_global_power_35_percent_fighting_dragon_ancient: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.any(
        contexts.skillUse.condition((_ctx, events) =>
          events.some(event => (['Fighting', 'Dragon', 'Ancient'] as string[]).includes(event.element)),
        ),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.35)),
    },
    effect_global_power_35_percent_fire: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.any(skillElement('Fire')),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.35)),
    },
    effect_global_power_35_percent_grass_light: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.any(
        contexts.skillUse.condition((_ctx, events) =>
          events.some(event => (['Grass', 'Light'] as string[]).includes(event.element)),
        ),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.35)),
    },
    effect_global_power_35_percent_shadow_trait: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.any(
        contexts.skillUse.condition((_ctx, events) =>
          events.some(event => (['Shadow', 'Trait'] as string[]).includes(event.element)),
        ),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.35)),
    },
    effect_global_power_35_percent_water: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.any(skillElement('Water')),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.35)),
    },
    effect_mark_add_power_stack: addSkillPower(targets.sourceMark.select(mark => mark.stack).all()),
    effect_mark_amplify_fire_skill_70: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(conditions.ownerUsesSkill, skillElement('Fire')),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.7)),
    },
    effect_mark_amplify_next_damage_skill_power: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      consumesStacks: 1,
      when: conditions.all(
        conditions.ownerUsesSkill,
        contexts.skillUse.condition((_ctx, events) => events[0]?.category !== 'Status'),
      ),
      apply: contexts.skillUse.apply(ops.amplifyPower(2)),
    },
    effect_mark_amplify_non_yanggong: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      consumesStacks: 1,
      when: conditions.all(
        conditions.ownerUsesSkill,
        contexts.skillUse.condition((_ctx, events) => events[0]?.category !== 'Status'),
        contexts.skillUse.condition((_ctx, events) => events[0]?.skill.baseId !== 'skill_yanggong'),
      ),
      apply: contexts.skillUse.apply(ops.addPower(50)),
    },
    effect_mark_amplify_skill_10: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(conditions.ownerUsesSkill),
      apply: contexts.skillUse.apply(ops.amplifyPower(1.1)),
    },
    effect_mark_reduce_power_special: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(conditions.ownerUsesSkill, skillCategory('Special')),
      apply: contexts.skillUse.apply(ops.amplifyPower(0.5)),
    },
  })
}
