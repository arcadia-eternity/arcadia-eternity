import {
  actions,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import {
  criticalDamage,
  damageSkillElement,
  nonEffectStrikeDamage,
  physicalDamage,
} from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { activeOwnerMarks, requireMark } from '../../shared/marks/mark-queries'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const rankIds = ['mark_yijibingyao', 'mark_erjibingyao', 'mark_sanjibingyao'] as const
const ascensionId = 'mark_bingmo'
const exposureId = 'mark_ningshuang'
const ranks = targets.ownerMarks.byMarkId(rankIds).where(mark => mark.isActive)
const rank = ranks.select(mark => rankIds.findIndex(id => id === mark.baseId) + 1).first()
const ascension = activeOwnerMarks(ascensionId)
const hasRank = ranks.condition((_, marks) => marks.length > 0)
const hasAscension = ascension.condition((_, marks) => marks.length > 0)
const rankAppliedRound = defineEffectState({
  id: 'base:frost-summon-applied-round',
  type: 'number',
  default: -1,
})
const currentTurn = contexts.battle.select(battle => battle.currentTurn).first()
const iceSkill = damageSkillElement('Ice')
const chance35 = numberParam({
  default: 35,
  tags: ['skill_effect_probability'],
})

function outgoingPhysicalDamageBonus(percent: number) {
  return {
    triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
    when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, physicalDamage),
    apply: changeDamagePercent(percent),
  }
}

@effectGroup({ id: 'frost-summon' })
export class FrostSummonEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const rankMarks = rankIds.map(id => requireMark(marks, id))
    const ascensionMark = requireMark(marks, ascensionId)
    const exposure = requireMark(marks, exposureId)
    const freeze = requireMark(marks, 'mark_bingdong')
    const freezeChance = numberParam({ default: 35, markId: freeze.id, tags: ['skill_effect_probability'] })
    const addFirstRank = targets.ownerPet.apply(ops.addMark(rankMarks[0]))
    const replaceRank = actions.sequence(
      ranks.apply(ops.removeMark()),
      targets.ownerPet.apply(ops.addMark(rankMarks[2])),
    )
    const healQuarter = targets.ownerPet.apply(
      ops.heal(targets.ownerPet.select(pet => Math.floor(pet.stat.maxHp / 4)).first()),
    )
    return defineEffects({
      effect_mark_increase_outgoing_physical_damage_10_percent: outgoingPhysicalDamageBonus(10),
      effect_mark_increase_outgoing_physical_damage_15_percent: outgoingPhysicalDamageBonus(15),
      effect_mark_increase_outgoing_physical_damage_20_percent: outgoingPhysicalDamageBonus(20),
      effect_ability_upgrade_frost_summon_every_two_rounds: {
        operations: [
          { operation: 'removeMark', target: 'self' },
          { operation: 'addMark', target: 'self' },
        ],
        triggers: [EffectTrigger.OnAnyMarkAdded, EffectTrigger.TurnEnd],
        when: ctx =>
          ctx.trigger === EffectTrigger.TurnEnd
            ? conditions.ownerIsActive(ctx)
            : conditions.ownerReceivesMark(ctx) && rankIds.some(id => id === ctx.parent.baseMark.id),
        apply: ctx => {
          const turn = ctx.read(currentTurn)
          if (turn === undefined) return
          if (ctx.trigger === EffectTrigger.OnAnyMarkAdded) {
            ctx.ops.setEffectState(rankAppliedRound, turn)
            return
          }
          const level = ctx.read(rank)
          const applied = ctx.getEffectState(rankAppliedRound)
          if (level === undefined || level >= rankMarks.length || applied < 0 || turn < applied + 2) return
          ranks.apply(ops.removeMark())(ctx)
          targets.ownerPet.apply(ops.addMark(rankMarks[level]))(ctx)
        },
      },
      effect_emblem_restore_frost_summon_rank_one_when_frost_ascension_ends: {
        triggers: [EffectTrigger.OnRemoveMark],
        when: ctx =>
          ctx.parent.mark.baseId === ascensionId && ctx.parent.mark.owner === ctx.read(targets.ownerPet.first()),
        apply: addFirstRank,
      },
      effect_skill_gain_frost_summon_rank_one_if_absent: onSkillHit(
        addFirstRank,
        conditions.not(hasRank),
        conditions.not(hasAscension),
      ),
      effect_skill_ignore_shield_if_frost_summon_active: afterSkillCheck(
        contexts.skillUse.apply(ops.setIgnoreShield()),
        hasRank,
      ),
      effect_skill_add_power_45_if_frost_summon_rank_at_least_two: addSkillPower(
        45,
        ranks.byMarkId(rankIds.slice(1)).condition((_, marks) => marks.length > 0),
      ),
      effect_skill_apply_ice_damage_exposure: markOnHit(targets.opponentActive, exposure),
      effect_mark_increase_next_incoming_ice_attack_damage_80_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, iceSkill),
        consumesStacks: 'all',
        apply: changeDamagePercent(80),
      },
      effect_skill_reduce_opponent_def_1_stage_35_percent_if_frost_summon_active: {
        triggers: [EffectTrigger.BeforeHit],
        parameters: { probability: chance35 },
        when: conditions.all(conditions.selfUsesSkill, hasRank, conditions.chance(chance35)),
        apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
      },
      effect_skill_reduce_frost_summon_rank_one_and_heal_self_quarter_hp: {
        operations: [
          { operation: 'removeMark', target: 'self' },
          { operation: 'addMark', target: 'self' },
          { operation: 'heal', target: 'self' },
        ],
        markRelations: [
          { operation: 'check', target: 'self', markId: rankIds },
          { operation: 'remove', target: 'self', markId: rankIds },
          { operation: 'add', target: 'self', markId: rankIds.slice(0, 2) },
        ],
        ...onSkillHit(ctx => {
          const level = ctx.read(rank)
          if (level === undefined) return
          ranks.apply(ops.removeMark())(ctx)
          if (level > 1) targets.ownerPet.apply(ops.addMark(rankMarks[level - 2]))(ctx)
          healQuarter(ctx)
        }, hasRank),
      },
      effect_skill_reduce_opponent_spe_1_stage_if_frost_summon_rank_three: beforeSkillHit(
        targets.opponentActive.apply(ops.changeStatStage('spe', -1)),
        activeOwnerMarks(rankIds[2]).condition((_, marks) => marks.length > 0),
      ),
      effect_skill_add_mark_opponent_bingdong_35_percent: {
        triggers: [EffectTrigger.OnHit],
        parameters: { probability: freezeChance },
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(freezeChance)),
        apply: targets.opponentActive.apply(ops.addMark(freeze)),
      },
      effect_skill_set_frost_summon_rank_three: onSkillHit(
        actions.sequence(ascension.apply(ops.removeMark()), replaceRank),
      ),
      effect_skill_replace_frost_summon_with_frost_ascension: onSkillHit(
        actions.sequence(ranks.apply(ops.removeMark()), targets.ownerPet.apply(ops.addMark(ascensionMark))),
        hasRank,
      ),
      effect_mark_increase_outgoing_critical_attack_damage_25_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, criticalDamage),
        apply: changeDamagePercent(25),
      },
      effect_skill_sure_crit_if_frost_ascension_active: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureCrit()),
        hasAscension,
      ),
    })
  }
}
