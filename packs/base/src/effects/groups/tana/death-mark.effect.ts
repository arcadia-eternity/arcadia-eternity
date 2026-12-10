import {
  actions,
  attributeModifierPoints,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { damageSkillElement, nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { applyingMark, requireMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const deathMark = 'mark_sishenbiaoji'
const quickStep = 'mark_shunbu'
const target = targets.skillTarget
const owner = targets.ownerPet
const marked = target
  .flatMap(pet => pet.marks)
  .where(mark => mark.isActive && mark.baseId === deathMark)
  .condition(checks.exists())

@effectGroup({ id: 'death-mark-and-quick-step' })
export class DeathMarkEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const mark = (id: string) => requireMark(marks, id)
    return defineEffects({
      effect_skill_apply_death_mark_to_target: onSkillHit(target.apply(ops.addMark(mark(deathMark)))),
      effect_mark_increase_shadow_strike_damage_taken_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, damageSkillElement('Shadow')),
        apply: changeDamagePercent(50),
      },
      effect_emblem_extend_death_mark_until_battle_end: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        when: conditions.all(conditions.ownerAddsMark, applyingMark(deathMark)),
        apply: contexts.addMark.apply(ops.setMarkDuration(-1)),
      },
      effect_skill_add_35_strike_damage_against_death_mark: skillDamageBonus(35, marked),
      effect_skill_add_target_current_rage_to_strike_damage_against_death_mark: skillDamageBonus(
        target.first().map(pet => pet.owner?.currentRage ?? 0),
        marked,
      ),
      effect_skill_add_self_current_rage_to_strike_damage_against_death_mark: skillDamageBonus(
        targets.selfPlayer.first().map(player => player.currentRage),
        marked,
      ),
      effect_skill_guarantee_hit_against_death_mark: afterSkillCheck(contexts.skillUse.apply(ops.setSureHit()), marked),
      effect_skill_grant_15_accuracy_for_five_rounds: onSkillHit(
        owner.apply(ops.addMark(mark('mark_mingzhongtisheng_5_rounds'), { stack: 15, duration: 5 })),
      ),
      effect_skill_grant_priority_to_next_skill: onSkillHit(owner.apply(ops.addMark(mark(quickStep)))),
      effect_mark_add_two_priority_to_next_skill: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.selfUsesSkill,
        apply: contexts.skillUse.property('priority').apply(ops.add(2)),
      },
      effect_mark_spend_next_skill_priority_after_use: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: ctx =>
          conditions.selfUsesSkill(ctx) && !(ctx.parent.skill.baseId === 'skill_shunbu' && ctx.parent.hitResult),
        apply: targets.sourceMark.apply(ops.consumeStacks(1)),
      },
      effect_ability_preserve_next_skill_priority_on_defeat: {
        triggers: [EffectTrigger.OnBeforeConsumeStack],
        when: ctx =>
          ctx.parent.mark.owner === ctx.read(owner.first()) &&
          ctx.parent.mark.baseId === quickStep &&
          contexts.nearestSkillUse(ctx)?.defeated === true,
        apply: contexts.consumeStack.apply(ops.disableContext()),
      },
      effect_skill_deal_50_extra_damage_to_target_above_half_hp: beforeSkillHit(
        target.apply(ops.dealDamage(50)),
        target.condition((_, pets) => pets.some(pet => pet.currentHp * 2 > pet.stat.maxHp)),
      ),
      effect_skill_grant_35_speed_for_one_round: onSkillHit(
        owner.apply(ops.addMark(mark('mark_tisu'), { stack: 35, start: 'nextRound' })),
      ),
      effect_mark_increase_speed_by_stack: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: owner.apply(
          ops.bindAttribute({
            key: 'speed-from-stacks',
            attribute: 'spe',
            operation: 'delta',
            value: targets.sourceMark
              .all()
              .map(marks => marks[0]!)
              .capture({ key: 'source', scope: 'binding' })
              .attribute('stack')
              .follow({ key: 'stack' })
              .map(attributeModifierPoints),
            stacking: 'append',
            lifetime: 'sourceMark',
            missing: 'detach',
          }),
        ),
      },
      effect_skill_heal_34_percent_max_hp: onSkillHit(
        owner.apply(ops.heal(owner.first().map(pet => Math.floor((pet.stat.maxHp * 34) / 100)))),
      ),
      effect_skill_grant_35_to_five_stats: onSkillHit(owner.apply(ops.addMark(mark('mark_tiansuozhanyue')))),
      effect_mark_increase_five_stats_by_35: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: actions.sequence(
          ...(['atk', 'def', 'spa', 'spd', 'spe'] as const).map(stat =>
            owner.apply(ops.addAttributeModifier(stat, 'delta', 35)),
          ),
        ),
      },
    })
  }
}
