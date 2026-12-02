import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type Action,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage, physicalDamage } from './damage-conditions'
import { activeOwnerMarks, requireMark } from './mark-queries'
import { actualSkillTarget } from './skill-queries'

const WINDOW = 'mark_linghunchuqiao'
const WARD = 'mark_xukongdun'
const EVASION = 'mark_guibu'
const GUARD = 'mark_xuwu'
const ENTRY_DAMAGE = 'mark_guhuo'
const owner = targets.ownerPet

@effectGroup({ id: 'initiative-window' })
export class InitiativeWindowEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const window = requireMark(marks, WINDOW)
    const ward = requireMark(marks, WARD)
    const evasion = requireMark(marks, EVASION)
    const guard = requireMark(marks, GUARD)
    const entryDamage = requireMark(marks, ENTRY_DAMAGE)
    const confusion = requireMark(marks, 'mark_hunluan')
    const inWindow = activeOwnerMarks(WINDOW).condition(checks.exists())
    const confusionChance = numberParam({
      default: 50,
      tags: ['skill_effect_probability'],
    })
    const drain = actualSkillTarget.apply(ops.dealDamage(50))
    const restore = owner.apply(ops.heal(contexts.damageResult.select(event => event.hpLoss).first()))

    return defineEffects({
      effect_skill_add_mark_self_initiative_window: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.selfUsesSkill,
        apply: owner.apply(ops.addMark(window)),
      },
      effect_ability_heal_quarter_or_lower_spa_and_spe_on_initiative_window_expiry: {
        triggers: [EffectTrigger.OnRemoveMark],
        when: ctx =>
          conditions.ownerIsActive(ctx) &&
          ctx.parent.mark.duration === 0 &&
          ctx.parent.mark.baseId === WINDOW &&
          ctx.parent.mark.owner === ctx.read(owner.first()),
        apply: actions.choose(
          targets.opponentActive.condition((_, pets) => pets.some(pet => pet.currentHp * 100 < pet.stat.maxHp * 17)),
          owner.apply(ops.heal(owner.select(pet => Math.floor(pet.stat.maxHp / 4)).first())),
          actions.sequence(owner.apply(ops.changeStatStage('spa', -1)), owner.apply(ops.changeStatStage('spe', -1))),
        ),
      },
      effect_emblem_amplify_physical_damage_25_percent_with_spa_and_spe_debuffs: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          physicalDamage,
          activeOwnerMarks('stat_stage_spa_down').condition(checks.exists()),
          activeOwnerMarks('stat_stage_spe_down').condition(checks.exists()),
        ),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: 25, delta: 0 })),
      },
      effect_skill_reduce_opponent_atk_1_stage_during_initiative_window: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, inWindow),
        apply: actualSkillTarget.apply(ops.changeStatStage('atk', -1)),
      },
      effect_skill_restore_20_rage_on_hit_during_initiative_window: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, inWindow),
        apply: owner.apply(ops.addRage(20)),
      },
      effect_skill_raise_self_def_1_stage_during_initiative_window: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, inWindow),
        apply: owner.apply(ops.changeStatStage('def', 1)),
      },
      effect_skill_add_power_50_during_initiative_window: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, inWindow),
        apply: contexts.skillUse.apply(ops.addPower(50)),
      },
      effect_skill_drain_actual_target_hp_50: {
        triggers: [EffectTrigger.OnHit, EffectTrigger.OnDamage],
        when: (ctx =>
          ctx.trigger === EffectTrigger.OnHit
            ? conditions.selfUsesSkill(ctx)
            : conditions.thisEffectCausedDamage(ctx)) satisfies Condition<EffectTrigger.OnHit | EffectTrigger.OnDamage>,
        apply: (ctx => (ctx.trigger === EffectTrigger.OnHit ? drain(ctx) : restore(ctx))) satisfies Action<
          EffectTrigger.OnHit | EffectTrigger.OnDamage
        >,
      },
      effect_skill_ignore_shield_during_initiative_window: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, inWindow),
        apply: contexts.skillUse.apply(ops.setIgnoreShield()),
      },
      effect_skill_add_mark_self_initiative_window_status_ward: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.selfUsesSkill,
        apply: owner.apply(ops.addMark(ward)),
      },
      effect_mark_block_status_during_initiative_window: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        when: conditions.all(
          inWindow,
          conditions.ownerReceivesMark,
          contexts.addMark.condition((_, events) => events.some(event => event.baseMark.tags[0] === 'status')),
        ),
        apply: contexts.addMark.apply(ops.disableContext()),
      },
      effect_skill_add_mark_self_next_round_evasion_30: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: owner.apply(ops.addMark(evasion)),
      },
      effect_mark_raise_evasion_30_during_counting_round: {
        triggers: [EffectTrigger.TurnStart],
        when: conditions.markInCountingRound,
        apply: owner.apply(ops.addAttributeModifier('evasion', 'delta', 30)),
      },
      effect_skill_add_mark_self_initiative_window_physical_guard: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.selfUsesSkill,
        apply: owner.apply(ops.addMark(guard)),
      },
      effect_mark_halve_physical_damage_during_initiative_window: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, physicalDamage, nonEffectStrikeDamage, inWindow),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: -50, delta: 0 })),
      },
      effect_skill_add_mark_target_next_entry_damage_100: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actualSkillTarget.apply(ops.addMark(entryDamage)),
      },
      effect_mark_deal_100_damage_on_owner_switch_in_and_consume: {
        triggers: [EffectTrigger.OnOwnerSwitchIn],
        apply: actions.sequence(owner.apply(ops.dealDamage(100)), targets.sourceMark.apply(ops.removeMark())),
      },
      effect_skill_confuse_actual_target_50_percent_during_initiative_window: {
        triggers: [EffectTrigger.OnHit],
        parameters: { confusionChance },
        when: conditions.all(conditions.selfUsesSkill, inWindow, conditions.chance(confusionChance)),
        apply: actualSkillTarget.apply(ops.addMark(confusion)),
      },
      effect_skill_double_damage_during_initiative_window: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, inWindow),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: 100, delta: 0 })),
      },
    })
  }
}
