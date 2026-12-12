import {
  actions,
  conditions,
  contexts,
  damageFraction,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, physicalDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { reflectedHalfHpLoss } from '../../shared/damage/damage-result'
import { defenseHitCount, defensePowerBonus } from '../../shared/damage/defense-scaling'
import { activeOwnerMarks, requireMark, ruleConsumedSourceMark } from '../../shared/marks/mark-queries'
import { legacyMultihit } from '../../shared/skills/legacy-multihit'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, onSkillHit } from '../../shared/skills/skill-events'
import { nonStatusSkillUse } from '../../shared/skills/skill-queries'

const SPIKE_SHELL = 'mark_jiancijiaqiao'
const BARB_SHELL = 'mark_daocijiaqiao'
const RAGE_SHELL = 'mark_baonujiaqiao'
const COUNTER_WILL = 'mark_fanjiyizhi'
const SPIKE_BURST = 'mark_jiancibaofa'
const SAND_SEVERITY = 'mark_shazhili'
const BLEED = 'mark_liuxie'

const defenseBoostChance = numberParam({ default: 10, tags: ['skill_effect_probability'] })

const desertDamage = contexts.damage.condition((_, events) => events.some(event => event.element === 'Desert'))

const incomingAttack = conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage)
const targetsMarkedPet = conditions.all(conditions.ownerIsHitTarget, nonStatusSkillUse)

@effectGroup({ id: 'qiuding' })
export class QiudingEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const spikeShell = requireMark(marks, SPIKE_SHELL)
    const barbShell = requireMark(marks, BARB_SHELL)
    const rageShell = requireMark(marks, RAGE_SHELL)
    const counterWill = requireMark(marks, COUNTER_WILL)
    const spikeBurst = requireMark(marks, SPIKE_BURST)
    const sandSeverity = requireMark(marks, SAND_SEVERITY)
    const bleed = requireMark(marks, BLEED)

    const defValue = ownerPetValues.statWithoutStages('def')

    const spikeShellActive = activeOwnerMarks(SPIKE_SHELL)
    const barbShellActive = activeOwnerMarks(BARB_SHELL)
    const rageShellActive = activeOwnerMarks(RAGE_SHELL)

    const defBonusDamage = defValue.map(def => defensePowerBonus(def, 5))
    const defBonusPower = defValue.map(def => defensePowerBonus(def, 10))
    const defHits = defValue.map(defenseHitCount)

    const addSpikeShell = targets.ownerPet.apply(ops.addMark(spikeShell, { stack: 1 }))
    const addBarbShell = targets.ownerPet.apply(ops.addMark(barbShell, { stack: 1 }))
    const addRageShell = targets.ownerPet.apply(ops.addMark(rageShell, { stack: 1 }))
    const addCounterWill = targets.ownerPet.apply(ops.addMark(counterWill, { stack: 1 }))
    const addSpikeBurst = targets.opponentActive.apply(ops.addMark(spikeBurst, { stack: 1 }))
    const addSandSeverity = targets.opponentActive.apply(ops.addMark(sandSeverity, { stack: 1 }))

    const defUp = targets.ownerPet.apply(ops.changeStatStage('def', 1))

    return defineEffects({
      effect_ability_reduce_incoming_physical_damage_10_percent_if_def_above_500: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, physicalDamage, ctx => (ctx.read(defValue) ?? 0) > 500),
        apply: changeDamagePercent(-10),
      },
      effect_emblem_reduce_incoming_damage_5_percent_if_shell_mark: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(
          conditions.selfBeDamaged,
          ctx =>
            ctx.read(spikeShellActive.first().attribute('stack')) !== undefined ||
            ctx.read(barbShellActive.first().attribute('stack')) !== undefined ||
            ctx.read(rageShellActive.first().attribute('stack')) !== undefined,
        ),
        apply: changeDamagePercent(-5),
      },
      effect_skill_add_mark_self_jiancijiaqiao_after_check: afterSkillCheck(addSpikeShell),
      effect_skill_add_damage_1_per_5_def_max_100: skillDamageBonus(defBonusDamage),
      effect_skill_add_mark_opponent_jiancibaofa_on_hit: onSkillHit(addSpikeBurst),
      effect_skill_set_hits_by_def_div_100_min_1_max_6: afterSkillCheck(
        contexts.skillUse.apply(legacyMultihit.setMultihit(defHits)),
      ),
      effect_skill_raise_def_1_stage_10_percent: {
        triggers: [EffectTrigger.BeforeHit],
        priority: 0,
        parameters: { chance: defenseBoostChance },
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(defenseBoostChance)),
        apply: defUp,
      },
      effect_skill_add_mark_self_daocijiaqiao_after_check: afterSkillCheck(addBarbShell),
      effect_skill_add_mark_opponent_shazhili_on_hit: onSkillHit(addSandSeverity),
      effect_skill_add_power_1_per_10_def_max_100: addSkillPower(defBonusPower),
      effect_skill_add_mark_self_fanjiyizhi_after_check: afterSkillCheck(addCounterWill),
      effect_skill_add_mark_self_baonujiaqiao_after_check: afterSkillCheck(addRageShell),
      effect_mark_reflect_half_attack_hp_loss_max_284_add_15_rage_and_remove_self: {
        triggers: [EffectTrigger.OnDamage],
        priority: 0,
        when: incomingAttack,
        apply: actions.sequence(
          targets.damageOriginPet.apply(ops.dealDamage(reflectedHalfHpLoss(284))),
          targets.ownerPet.apply(ops.addRage(15)),
          targets.sourceMark.apply(ops.removeMark()),
        ),
      },
      effect_mark_add_attacker_liuxie_30_on_rule_stack_consumption: {
        triggers: [EffectTrigger.OnConsumeStack],
        when: ruleConsumedSourceMark,
        apply: targets.damageOriginPet.apply(ops.addMark(bleed, { stack: 30 })),
      },
      effect_mark_prevent_attack_damage_percent_equal_to_rage_consume_1_stack: {
        triggers: [EffectTrigger.OnDamageReplacement],
        when: incomingAttack,
        apply: contexts.damage.apply(
          ops.preventDamageFraction(
            targets.ownerPet.first().map(pet => damageFraction(Math.min(1, pet.currentRage / 100))),
            1,
          ),
        ),
      },
      effect_mark_add_50_crit_rate_to_attacks_targeting_owner: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: targetsMarkedPet,
        apply: contexts.skillUse.apply(ops.addCritRate(50)),
      },
      effect_mark_amplify_incoming_desert_damage_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, desertDamage),
        apply: changeDamagePercent(50),
      },
    })
  }
}
