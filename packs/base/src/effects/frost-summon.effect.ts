import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import {
  EffectTrigger,
  actions,
  conditions,
  contexts,
  defineEffectState,
  defineEffects,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { criticalDamage, nonEffectStrikeDamage, physicalDamage } from './damage-conditions'
import { activeOwnerMarks, requireMark } from './mark-queries'

const rankIds = ['mark_yijibingyao', 'mark_erjibingyao', 'mark_sanjibingyao'] as const
const ascensionId = 'mark_bingmo'
const exposureId = 'mark_ningshuang'
const ranks = targets.ownerMarks.where(mark => mark.isActive && rankIds.some(id => id === mark.baseId))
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
const iceSkill = contexts.damageSkill.condition((_, skills) => skills.some(skill => skill.element === 'Ice'))
const chance35 = numberParam({
  default: 35,
  tags: ['skill_effect_probability'],
})

function outgoingPhysicalDamageBonus(percent: number) {
  return {
    triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
    when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, physicalDamage),
    apply: contexts.damage.apply(ops.modifyDamage({ percent, delta: 0 })),
  }
}

@effectGroup({ id: 'frost-summon' })
export class FrostSummonEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const rankMarks = rankIds.map(id => requireMark(marks, id))
    const ascensionMark = requireMark(marks, ascensionId)
    const exposure = requireMark(marks, exposureId)
    const freeze = requireMark(marks, 'mark_bingdong')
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
      effect_skill_gain_frost_summon_rank_one_if_absent: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, conditions.not(hasRank), conditions.not(hasAscension)),
        apply: addFirstRank,
      },
      effect_skill_ignore_shield_if_frost_summon_active: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, hasRank),
        apply: contexts.skillUse.apply(ops.setIgnoreShield()),
      },
      effect_skill_add_power_45_if_frost_summon_rank_at_least_two: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(
          conditions.selfUsesSkill,
          ranks.condition((_, marks) => marks.some(mark => mark.baseId === rankIds[1] || mark.baseId === rankIds[2])),
        ),
        apply: contexts.skillUse.apply(ops.addPower(45)),
      },
      effect_skill_apply_ice_damage_exposure: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.opponentActive.apply(ops.addMark(exposure)),
      },
      effect_mark_increase_next_incoming_ice_attack_damage_80_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, iceSkill),
        consumesStacks: 'all',
        apply: contexts.damage.apply(ops.modifyDamage({ percent: 80, delta: 0 })),
      },
      effect_skill_reduce_opponent_def_1_stage_35_percent_if_frost_summon_active: {
        triggers: [EffectTrigger.BeforeHit],
        parameters: { probability: chance35 },
        when: conditions.all(conditions.selfUsesSkill, hasRank, conditions.chance(chance35)),
        apply: targets.opponentActive.apply(ops.changeStatStage('def', -1)),
      },
      effect_skill_reduce_frost_summon_rank_one_and_heal_self_quarter_hp: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, hasRank),
        apply: ctx => {
          const level = ctx.read(rank)
          if (level === undefined) return
          ranks.apply(ops.removeMark())(ctx)
          if (level > 1) targets.ownerPet.apply(ops.addMark(rankMarks[level - 2]))(ctx)
          healQuarter(ctx)
        },
      },
      effect_skill_reduce_opponent_spe_1_stage_if_frost_summon_rank_three: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(
          conditions.selfUsesSkill,
          activeOwnerMarks(rankIds[2]).condition((_, marks) => marks.length > 0),
        ),
        apply: targets.opponentActive.apply(ops.changeStatStage('spe', -1)),
      },
      effect_skill_add_mark_opponent_bingdong_35_percent: {
        triggers: [EffectTrigger.OnHit],
        parameters: { probability: chance35 },
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(chance35)),
        apply: targets.opponentActive.apply(ops.addMark(freeze)),
      },
      effect_skill_set_frost_summon_rank_three: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actions.sequence(ascension.apply(ops.removeMark()), replaceRank),
      },
      effect_skill_replace_frost_summon_with_frost_ascension: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, hasRank),
        apply: actions.sequence(ranks.apply(ops.removeMark()), targets.ownerPet.apply(ops.addMark(ascensionMark))),
      },
      effect_mark_increase_outgoing_critical_attack_damage_25_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, criticalDamage),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: 25, delta: 0 })),
      },
      effect_skill_sure_crit_if_frost_ascension_active: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, hasAscension),
        apply: contexts.skillUse.apply(ops.setSureCrit()),
      },
    })
  }
}
