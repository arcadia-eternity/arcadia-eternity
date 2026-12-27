import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
  type EffectFrame,
} from '@arcadia-eternity/battle/authoring'
import { above } from '../../attributes/number-conditions'
import { ownerHasMark, sourceMarkStacks } from '../../marks/mark-queries'
import { changeDamageAmount, changeDamagePercent } from '../damage-actions'
import { damageSkillElement, nonEffectStrikeDamage, physicalDamage, specialDamage } from '../damage-conditions'

function sameElementWeatherBonus(...elements: string[]) {
  return {
    triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
    priority: 0,
    when: conditions.all(
      nonEffectStrikeDamage,
      contexts.damage.condition((ctx, damage) => {
        const element = damage[0]?.origin.skillElement
        return (
          !!element &&
          elements.includes(element) &&
          ctx.read(targets.damageOriginPet.first())?.elements.includes(element) === true
        )
      }),
    ),
    apply: changeDamagePercent(35),
  }
}

export function buildMarkModifiers() {
  return defineEffects({
    effect_mark_increase_ground_pet_same_element_damage_35_percent: sameElementWeatherBonus('Ground'),
    effect_mark_increase_psychic_or_mystery_pet_same_element_damage_35_percent: sameElementWeatherBonus(
      'Psychic',
      'Mystery',
    ),
    effect_mark_buxieanguang_reduce_light_damage_half: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfBeDamaged,
        contexts.damage.condition((_ctx, events) => events[0]?.element === 'Light'),
      ),
      apply: changeDamagePercent(-50),
    },
    effect_mark_double_physical_damage_taken: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfBeDamaged,
        contexts.damageSkill.condition((_ctx, events) => events[0]?.category === 'Physical'),
      ),
      apply: changeDamagePercent(100),
    },
    effect_mark_double_special_damage_taken: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, specialDamage),
      apply: changeDamagePercent(100),
    },
    effect_mark_fixed_damage_20: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill),
      apply: changeDamageAmount(20),
    },
    effect_mark_fixed_damage_40: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill),
      apply: changeDamageAmount(40),
    },
    effect_mark_hongbaoshizhiguang_add_200_fixed_damage: (() => {
      const parameters = {
        delta: numberParam({
          default: 200,
          tags: [],
          legacyAliases: ['effect_mark_hongbaoshizhiguang_add_200_fixed_damage.hongbaoshi_fixed_damage_value'],
        }),
      }
      return {
        triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
        priority: 0,
        consumesStacks: 1,
        parameters,
        when: conditions.all(
          conditions.selfBeDamaged,
          contexts.damageSkill.condition((_ctx, events) => events[0]?.id === 'skill_hongbaoshizhiguang'),
        ),
        apply: changeDamageAmount(parameters.delta),
      }
    })(),
    effect_mark_increase_damage_10_percent_per_stack: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamagePercent(sourceMarkStacks.map(n => Math.floor(n * 10))),
    },
    effect_mark_increase_damage_dealt_10_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamagePercent(10),
    },
    effect_mark_increase_damage_dealt_20_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamagePercent(20),
    },
    effect_mark_increase_damage_dealt_25_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamagePercent(25),
    },
    effect_mark_increase_damage_dealt_35_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamagePercent(35),
    },
    effect_mark_increase_damage_taken: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamagePercent(sourceMarkStacks),
    },
    effect_mark_increase_damage_taken_15_percent_per_stack: (() => {
      const parameters = {
        percent_step1: numberParam({
          default: 15,
          tags: [],
          legacyAliases: [
            'effect_mark_increase_damage_taken_15_percent_per_stack.mark_increase_damage_taken_per_stack',
          ],
        }),
      }
      return {
        triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
        priority: 0,
        parameters,
        when: conditions.selfBeDamaged,
        apply: changeDamagePercent(
          values.combine(sourceMarkStacks, parameters.percent_step1, (n, factor) => Math.floor(n * factor)),
        ),
      }
    })(),
    effect_mark_increase_damage_taken_40: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamageAmount(40),
    },
    effect_mark_increase_damage_taken_50: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamagePercent(50),
    },
    effect_mark_increase_damage_taken_50_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamagePercent(50),
    },
    effect_mark_increase_damage_taken_75_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamagePercent(75),
    },
    effect_mark_increase_multi_hit_damage_35_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        above(contexts.damageSkill.select(event => event.hits).first(), 1),
      ),
      apply: changeDamagePercent(35),
    },
    effect_mark_increase_self_element_damage_10_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, (ctx: EffectFrame) => {
        const element = ctx.read(contexts.damageSkill.select(event => event.element).first())
        const own = ctx.read(targets.ownerPet.first())?.elements
        return element !== undefined && own !== undefined && own.includes(element)
      }),
      apply: changeDamagePercent(10),
    },
    effect_mark_increase_self_element_damage_20_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, (ctx: EffectFrame) => {
        const element = ctx.read(contexts.damageSkill.select(event => event.element).first())
        const own = ctx.read(targets.ownerPet.first())?.elements
        return element !== undefined && own !== undefined && own.includes(element)
      }),
      apply: changeDamagePercent(20),
    },
    effect_mark_jiguang_add_200_damage: (() => {
      const parameters = {
        delta: numberParam({
          default: 200,
          tags: [],
          legacyAliases: ['effect_mark_jiguang_add_200_damage.jiguang_fixed_damage_value'],
        }),
      }
      return {
        triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
        priority: 0,
        consumesStacks: 1,
        parameters,
        when: conditions.all(
          conditions.selfBeDamaged,
          contexts.damageSkill.condition((_ctx, events) => events[0]?.id === 'skill_jiguang'),
        ),
        apply: changeDamageAmount(parameters.delta),
      }
    })(),
    effect_mark_jueying_add_200_damage: (() => {
      const parameters = {
        delta: numberParam({
          default: 200,
          tags: [],
          legacyAliases: ['effect_mark_jueying_add_200_damage.jueying_fixed_damage_value'],
        }),
      }
      return {
        triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
        priority: 0,
        consumesStacks: 1,
        parameters,
        when: conditions.all(
          conditions.selfBeDamaged,
          contexts.damageSkill.condition((_ctx, events) => events[0]?.id === 'skill_jueying'),
        ),
        apply: changeDamageAmount(parameters.delta),
      }
    })(),
    effect_mark_lanbaoshizhiguang_add_200_fixed_damage: (() => {
      const parameters = {
        delta: numberParam({
          default: 200,
          tags: [],
          legacyAliases: ['effect_mark_lanbaoshizhiguang_add_200_fixed_damage.lanbaoshi_fixed_damage_value'],
        }),
      }
      return {
        triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
        priority: 0,
        consumesStacks: 1,
        parameters,
        when: conditions.all(
          conditions.selfBeDamaged,
          contexts.damageSkill.condition((_ctx, events) => events[0]?.id === 'skill_lanbaoshizhili'),
        ),
        apply: changeDamageAmount(parameters.delta),
      }
    })(),
    effect_mark_reduce_atk_damage_25_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, physicalDamage),
      apply: changeDamagePercent(-25),
    },
    effect_mark_reduce_damage_15_percent_per_stack: (() => {
      const parameters = {
        percent_step1: numberParam({
          default: -15,
          tags: [],
          legacyAliases: ['effect_mark_reduce_damage_15_percent_per_stack.mark_reduce_damage_per_stack'],
        }),
      }
      return {
        triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
        priority: 0,
        parameters,
        when: conditions.selfBeDamaged,
        apply: changeDamagePercent(
          values.combine(sourceMarkStacks, parameters.percent_step1, (n, factor) => Math.floor(n * factor)),
        ),
      }
    })(),
    effect_mark_reduce_damage_30_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamagePercent(-30),
    },
    effect_mark_reduce_damage_50_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamagePercent(-50),
    },
    effect_mark_reduce_damage_dealt_40: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: changeDamageAmount(-40),
    },
    effect_mark_reduce_damage_taken_10_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamagePercent(-10),
    },
    effect_mark_reduce_damage_taken_15_percent_per_stack: (() => {
      const parameters = {
        percent_step1: numberParam({
          default: 15,
          tags: [],
          legacyAliases: ['effect_mark_reduce_damage_taken_15_percent_per_stack.mark_reduce_damage_taken_per_stack'],
        }),
      }
      return {
        triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
        priority: 0,
        parameters,
        when: conditions.selfBeDamaged,
        apply: changeDamagePercent(
          values
            .combine(sourceMarkStacks, parameters.percent_step1, (n, factor) => Math.floor(n * factor))
            .map(n => Math.floor(n * -1)),
        ),
      }
    })(),
    effect_mark_reduce_damage_taken_20_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamagePercent(-20),
    },
    effect_mark_reduce_damage_taken_25_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamagePercent(-25),
    },
    effect_mark_reduce_damage_taken_by_25_per_stack: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamageAmount(sourceMarkStacks.map(n => Math.floor(n * -25))),
    },
    effect_mark_reduce_fire_damage_half: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, damageSkillElement('Fire')),
      apply: changeDamagePercent(-50),
    },
    effect_mark_reduce_next_skill_damage_50_percent: {
      triggers: [EffectTrigger.OnDamageReplacement],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage),
      apply: contexts.damage.apply(ops.preventDamageFraction(0.5, 1)),
    },
    effect_mark_reduce_opponent_spa_damage_20_percent: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfUsesSkill, specialDamage),
      apply: changeDamagePercent(-20),
    },
    effect_mark_reduce_physical_damage_with_stack: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, physicalDamage),
      apply: changeDamagePercent(sourceMarkStacks.map(n => Math.floor(n * -1))),
    },
    effect_mark_reduce_special_damage_30: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, specialDamage),
      apply: changeDamageAmount(-30),
    },
    effect_mark_reduce_special_damage_with_stack: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, specialDamage),
      apply: changeDamagePercent(sourceMarkStacks.map(n => Math.floor(n * -1))),
    },
    effect_mark_shijianhudun_reduce_damage_75_if_has_mark_shijianfaze_150: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: changeDamageAmount(values.choose(ownerHasMark('mark_shijianfaze'), -150, -75)),
    },
    effect_mark_xulichongji_add_50_percent_damage: {
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 0,
      consumesStacks: 1,
      when: conditions.selfUsesSkill,
      apply: changeDamagePercent(50),
    },
  })
}
