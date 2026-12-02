import {
  actions,
  attributeModifierPoints,
  checks,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
  type Action,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage } from './damage-conditions'
import { activeOwnerMarks, requireMark } from './mark-queries'
import { actualSkillTarget } from './skill-queries'

const low = 'mark_ldang'
const drive = 'mark_ddang'
const sport = 'mark_sdang'
const recovery = 'mark_qianglihuifu'
const smile = 'mark_weixiao'
const anger = 'mark_fennu'
const gearIds = [low, drive, sport]
const smileDamage = defineEffectState({
  id: 'base:nana-smile-damage-this-round',
  type: 'number',
  default: 0,
})
const angerDamageRound = defineEffectState({
  id: 'base:nana-anger-last-damage-round',
  type: 'number',
  default: -1,
})
const forceSportQueued = defineEffectState({
  id: 'base:gear-force-sport-at-round-end',
  type: 'boolean',
  default: false,
})
const equipmentInitialized = defineEffectState({
  id: 'base:gear-equipment-initialized',
  type: 'boolean',
  default: false,
})
const selfDamageTag = 'steam_explosion_self_damage'
const gearAttackTag = 'gear_flat_dual_attack_bonus'

function onHit(apply: Action, ...requirements: Condition[]) {
  return {
    triggers: [EffectTrigger.OnHit] as const,
    when: conditions.all(conditions.selfUsesSkill, ...requirements),
    apply,
  }
}

@effectGroup({ id: 'sitimu' })
export class SitimuEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const owner = targets.ownerPet
    const has = (id: string) => activeOwnerMarks(id).condition(checks.exists())
    const add = (id: string) => owner.apply(ops.addMark(requireMark(marks, id)))
    const hasLow = has(low)
    const hasDrive = has(drive)
    const hasSport = has(sport)
    const hasGear = conditions.any(hasLow, hasDrive, hasSport)
    const clearGears = actions.sequence(...gearIds.map(id => activeOwnerMarks(id).apply(ops.removeMark())))
    const incomingAttack = conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage)
    const selfDamage = numberParam({ default: 75, tags: [selfDamageTag] })
    const gearAttack = numberParam({ default: 0, tags: [gearAttackTag] })

    return defineEffects({
      effect_skill_reset_gear_cycle_to_ldang: onHit(actions.sequence(clearGears, add(low))),
      effect_mark_start_ddang_on_ldang_expiry: {
        triggers: [EffectTrigger.OnMarkDurationEnd],
        when: conditions.ownerIsActive,
        apply: add(drive),
      },
      effect_mark_start_sdang_on_ddang_expiry: {
        triggers: [EffectTrigger.OnMarkDurationEnd],
        when: conditions.ownerIsActive,
        apply: add(sport),
      },
      effect_mark_force_sdang_next_round_on_steam_turbine_hit: {
        triggers: [EffectTrigger.OnHit, EffectTrigger.TurnEnd],
        when: ctx => {
          if (ctx.trigger === EffectTrigger.OnHit) {
            return conditions.selfUsesSkill(ctx) && ctx.parent.skill.baseId === 'skill_zhengqifengwolun'
          }
          return conditions.ownerIsActive(ctx) && ctx.getEffectState(forceSportQueued)
        },
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.OnHit) {
            ctx.ops.setEffectState(forceSportQueued, true)
            return
          }
          ctx.ops.setEffectState(forceSportQueued, false)
          owner.apply(ops.addMark(requireMark(marks, sport), { duration: 2 }))(ctx)
          activeOwnerMarks(low).apply(ops.removeMark())(ctx)
          activeOwnerMarks(drive).apply(ops.removeMark())(ctx)
        },
      },
      effect_mark_raise_physical_skill_priority_1_in_sdang: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, skills) => skills.some(skill => skill.category === 'Physical')),
        ),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_mark_apply_gear_atk_and_spa_bonus: {
        triggers: [EffectTrigger.OnMarkCreated],
        parameters: { gearAttack },
        apply: actions.sequence(
          owner.apply(ops.addAttributeModifier('atk', 'delta', gearAttack.map(attributeModifierPoints))),
          owner.apply(ops.addAttributeModifier('spa', 'delta', gearAttack.map(attributeModifierPoints))),
        ),
      },
      effect_ability_add_atk_and_spa_35_when_gear_present: {
        triggers: [EffectTrigger.OnBattleStart, EffectTrigger.OnOwnerSwitchIn],
        when: ctx => !ctx.getEffectState(equipmentInitialized),
        apply: ctx => {
          owner.apply(ops.addTaggedParameterModifier(gearAttackTag, 'delta', 35))(ctx)
          ctx.ops.setEffectState(equipmentInitialized, true)
        },
      },
      effect_skill_add_owner_20_rage_if_ldang: onHit(owner.apply(ops.addRage(20)), hasLow),
      effect_skill_reduce_target_rage_10_if_ldang: onHit(actualSkillTarget.apply(ops.reduceRage(10)), hasLow),
      effect_skill_reduce_target_def_1_stage_if_ddang: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, hasDrive),
        apply: actualSkillTarget.apply(ops.changeStatStage('def', -1)),
      },
      effect_skill_reduce_target_atk_1_stage_if_ddang: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, hasDrive),
        apply: actualSkillTarget.apply(ops.changeStatStage('atk', -1)),
      },
      effect_skill_add_2_multihit_if_sdang: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.all(conditions.selfUsesSkill, hasSport),
        apply: contexts.skillUse.apply(ops.addMultihitResult(2)),
      },
      effect_skill_sure_crit_if_sdang: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, hasSport),
        apply: contexts.skillUse.apply(ops.setSureCrit()),
      },
      effect_skill_heal_owner_50_if_in_gear: onHit(owner.apply(ops.heal(50)), hasGear),
      effect_skill_deal_target_fixed_damage_144_in_ldang_or_ddang_60_in_sdang: onHit(
        actualSkillTarget.apply(ops.dealDamage(values.choose(hasSport, 60, 144))),
        hasGear,
      ),
      effect_skill_deal_75_fixed_damage_to_both_if_in_gear: {
        ...onHit(
          actions.sequence(
            actualSkillTarget.apply(ops.dealDamage(75)),
            actions.choose(ctx => (ctx.read(selfDamage) ?? 0) > 0, owner.apply(ops.dealDamage(selfDamage))),
          ),
          hasGear,
        ),
        parameters: { selfDamage },
      },
      effect_emblem_prevent_steam_explosion_self_damage: {
        triggers: [EffectTrigger.OnBattleStart, EffectTrigger.OnOwnerSwitchIn],
        when: ctx => !ctx.getEffectState(equipmentInitialized),
        apply: ctx => {
          owner.apply(ops.addTaggedParameterModifier(selfDamageTag, 'override', 0))(ctx)
          ctx.ops.setEffectState(equipmentInitialized, true)
        },
      },
      effect_skill_add_mark_owner_qianglihuifu: onHit(add(recovery)),
      effect_mark_heal_owner_50_60_70_on_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: owner.apply(ops.heal(targets.sourceMark.first().map(mark => 80 - 10 * mark.duration))),
      },
      effect_skill_add_mark_owner_nana_weixiao: onHit(add(smile)),
      effect_mark_reset_round_damage_cap_100: {
        triggers: [EffectTrigger.TurnStart],
        when: conditions.ownerIsActive,
        apply: ctx => ctx.ops.setEffectState(smileDamage, 0),
      },
      effect_mark_cap_total_incoming_attack_damage_100_per_round: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: incomingAttack,
        apply: contexts.damage.apply(
          ops.setDamageThreshold({
            max: values.effectState(smileDamage).map(spent => Math.max(0, 100 - spent)),
          }),
        ),
      },
      effect_mark_track_incoming_attack_damage_for_round_cap: {
        triggers: [EffectTrigger.OnDamage],
        when: incomingAttack,
        apply: ctx => {
          const loss = ctx.read(contexts.damageResult.select(result => result.hpLoss).first()) ?? 0
          ctx.ops.setEffectState(smileDamage, ctx.getEffectState(smileDamage) + loss)
        },
      },
      effect_skill_add_mark_owner_nana_fennu: onHit(add(anger)),
      effect_mark_deal_opponent_50_fixed_damage_once_per_round_after_skill: {
        triggers: [EffectTrigger.AfterSkillHits],
        when: ctx =>
          conditions.selfUsesSkill(ctx) && ctx.getEffectState(angerDamageRound) !== ctx.parent.battle.currentTurn,
        apply: ctx => {
          ctx.ops.setEffectState(angerDamageRound, ctx.parent.battle.currentTurn)
          targets.opponentActive.apply(ops.dealDamage(50))(ctx)
        },
      },
    })
  }
}
