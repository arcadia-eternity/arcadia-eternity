import {
  checks,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  ops,
  targets,
  values,
  type BaseMark,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { multiplySkillPower } from '../../shared/skills/power'

const healingWardId = 'mark_senlinzhufu'
const recoveryThroughRound = defineEffectState({
  id: 'base:healing-ward-recovery-through-round',
  type: 'number',
  default: -1,
})
const currentRound = contexts.battle.select(battle => battle.currentTurn).first()
const hasHealingWard = ownerHasActiveMark(healingWardId)
const wardedSkill = conditions.all(conditions.selfUsesSkill, hasHealingWard)
const currentHp = ownerPetValues.hp
const maxHp = ownerPetValues.maxHp
const sunny = targets.fieldMarks
  .byMarkId('mark_global_qingtian')
  .where(mark => mark.isActive)
  .condition(checks.exists())

function applySelfMark(mark: BaseMark, when: Condition = conditions.selfUsesSkill) {
  return {
    triggers: [EffectTrigger.OnHit] as const,
    when,
    apply: targets.ownerPet.apply(ops.addMark(mark)),
  }
}

function incomingHealBonus(percent: number, when: Condition = conditions.selfBeHealed) {
  return {
    triggers: [EffectTrigger.OnBeforeHeal] as const,
    when,
    apply: contexts.heal.apply(ops.modifyHeal({ percent, delta: 0 })),
  }
}

@effectGroup({ id: 'healing-ward' })
export class HealingWardEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const healingWard = requireMark(marks, healingWardId)
    const nextHitCap = requireMark(marks, 'mark_senlinhuhuan')
    const incomingAttack = conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage)

    return defineEffects({
      effect_skill_apply_healing_ward: applySelfMark(healingWard),
      effect_skill_start_6_percent_recovery_for_five_rounds_if_healing_ward: {
        operations: [{ operation: 'heal', target: 'self' }],
        markRelations: [{ operation: 'check', target: 'self', markId: healingWardId }],
        triggers: [EffectTrigger.OnHit, EffectTrigger.TurnEnd],
        when: ctx => (ctx.trigger === EffectTrigger.OnHit ? wardedSkill(ctx) : conditions.ownerIsActive(ctx)),
        apply: ctx => {
          const round = ctx.read(currentRound)
          if (round === undefined) return
          if (ctx.trigger === EffectTrigger.OnHit) {
            ctx.ops.setEffectState(recoveryThroughRound, round + 4)
          } else if (round <= ctx.getEffectState(recoveryThroughRound)) {
            targets.ownerPet.apply(ops.heal(maxHp.map(hp => Math.floor(hp * 0.06))))(ctx)
          }
        },
      },
      effect_skill_apply_next_attack_damage_cap_100: applySelfMark(nextHitCap),
      effect_mark_increase_healing_received_25_percent: incomingHealBonus(25),
      effect_emblem_increase_healing_received_5_percent_if_healing_ward: incomingHealBonus(
        5,
        conditions.all(conditions.selfBeHealed, hasHealingWard),
      ),
      effect_ability_reduce_attack_damage_taken_10_percent_if_healing_ward: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(incomingAttack, hasHealingWard),
        apply: changeDamagePercent(-10),
      },
      effect_mark_cap_attack_damage_at_100: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: incomingAttack,
        apply: contexts.damage.apply(ops.setDamageThreshold({ max: 100 })),
      },
      effect_mark_remove_self_after_taking_attack_damage: {
        triggers: [EffectTrigger.OnDamage],
        when: incomingAttack,
        apply: targets.sourceMark.apply(ops.removeMark()),
      },
      effect_skill_add_fixed_damage_40_60_if_healing_ward: skillDamageBonus(values.randomInt(40, 60), wardedSkill),
      effect_skill_add_self_current_hp_fifth_damage_up_to_190: skillDamageBonus(
        currentHp.map(n => Math.min(190, Math.floor(n / 5))),
      ),
      effect_skill_add_self_max_hp_fifth_damage_up_to_115_if_healing_ward: skillDamageBonus(
        maxHp.map(n => Math.min(115, Math.floor(n / 5))),
        wardedSkill,
      ),
      effect_skill_heal_self_30_if_healing_ward: {
        triggers: [EffectTrigger.OnHit],
        when: wardedSkill,
        apply: targets.ownerPet.apply(ops.heal(30)),
      },
      effect_skill_heal_self_quarter_damage_dealt_if_healing_ward: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(wardedSkill, nonEffectStrikeDamage),
        apply: targets.ownerPet.apply(
          ops.heal(contexts.damageResult.select(result => Math.floor(result.hpLoss / 4)).first()),
        ),
      },
      effect_skill_double_power_in_sunlight: multiplySkillPower(2, sunny),
    })
  }
}
