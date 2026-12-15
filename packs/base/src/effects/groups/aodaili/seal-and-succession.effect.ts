import {
  actions,
  BaseStatLevelMark,
  conditions,
  contexts,
  defineEffects,
  numberParam,
  EffectTrigger,
  ops,
  selectFrom,
  stageLevel,
  targets,
  type Action,
  type Condition,
  type Pet,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark, targetMarksById } from '../../shared/marks/mark-queries'
import { afterSkillCheck, beforeSkillHit } from '../../shared/skills/skill-events'

const doublePowerChance = numberParam({ default: 5, tags: ['skill_effect_probability'] })

const combatStats = ['atk', 'def', 'spa', 'spd', 'spe'] as const

function stageLevels(pet: Pet, stat?: string) {
  return pet.marks.flatMap(mark =>
    mark.isActive &&
    !mark.isSuppressed &&
    'level' in mark &&
    typeof mark.level === 'number' &&
    mark.base instanceof BaseStatLevelMark &&
    (!stat || stat === mark.base.statType)
      ? [mark.level]
      : [],
  )
}

function extraHit(requirement: Condition) {
  return {
    triggers: [EffectTrigger.BeforeMultiHit] as const,
    when: conditions.all(conditions.selfUsesSkill, requirement),
    apply: contexts.skillUse.apply(ops.addMultihitResult(1)),
  }
}

const owner = targets.ownerPet
const target = targets.skillTarget
const targetHasDuoHun = targetMarksById('mark_duohun').condition((_, marks) => marks.some(mark => mark.isActive))
const ownerBoosted = owner.condition((_, pets) => pets.some(pet => stageLevels(pet).some(level => level > 0)))
const ownerWeakened = owner.condition((_, pets) => pets.some(pet => stageLevels(pet).some(level => level < 0)))
const targetBoosted = target.condition((_, pets) => pets.some(pet => stageLevels(pet).some(level => level > 0)))
const incoming = contexts.switchPet.select(event => event.switchInPet)
const incomingIsSatan = incoming.condition((_, pets) =>
  pets.some(pet => pet.base.id === 'pet_sadan' || pet.base.id === 'pet_baozousadan'),
)
const opposingEntry: Condition<EffectTrigger.OnSwitchIn> = ctx =>
  ctx.parent.origin === ctx.read(targets.opponentPlayer.first())
const ownerDefeatsOpponent: Condition<EffectTrigger.OnDefeat> = ctx => {
  const killer = ctx.parent.killer
  return !!killer && killer === ctx.read(owner.first()) && killer.owner !== ctx.parent.target.owner
}

@effectGroup({ id: 'seal-and-succession' })
export class SealAndSuccessionEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const markTarget = (id: string) => markOnHit(target, requireMark(marks, id))
    const grantToVictor = (id: string) => {
      const mark = requireMark(marks, id)
      return {
        triggers: [EffectTrigger.OnDefeat] as const,
        when: conditions.ownerIsDefeated,
        operations: [{ operation: 'addMark', target: 'opponent' }] as const,
        apply: (ctx => {
          const killer = ctx.parent.killer
          if (killer && killer.owner !== ctx.parent.target.owner) selectFrom([killer]).apply(ops.addMark(mark))(ctx)
        }) satisfies Action<EffectTrigger.OnDefeat>,
      }
    }
    return defineEffects({
      effect_skill_add_hit_if_opponent_has_no_positive_stage: extraHit(conditions.not(targetBoosted)),
      effect_skill_add_hit_if_owner_has_negative_stage: extraHit(ownerWeakened),
      effect_skill_add_hit_if_opponent_has_positive_stage: extraHit(targetBoosted),
      effect_skill_add_hit_if_owner_has_no_positive_stage: extraHit(conditions.not(ownerBoosted)),
      effect_skill_add_mark_target_fengyin: markTarget('mark_fengyin'),
      effect_skill_add_mark_target_qiangliliuxie: markTarget('mark_qiangliliuxie'),
      effect_skill_add_mark_target_shengguangzuzhou: markTarget('mark_shengguangzuzhou'),
      effect_skill_add_mark_target_duohun: markTarget('mark_duohun'),
      effect_skill_add_fixed_damage_65_if_target_has_duohun: skillDamageBonus(65, targetHasDuoHun),
      effect_skill_set_field_yikongjian: afterSkillCheck(
        contexts.battle.apply(ops.addMark(requireMark(marks, 'mark_global_yikongjian'))),
      ),
      effect_skill_add_power_20_per_negative_stage_max_60: afterSkillCheck(
        contexts.skillUse.apply(
          ops.addPower(
            owner
              .select(pet =>
                Math.min(
                  60,
                  stageLevels(pet)
                    .filter(level => level < 0)
                    .reduce((total, level) => total + Math.abs(level) * 20, 0),
                ),
              )
              .first(),
          ),
        ),
      ),
      effect_skill_clear_highest_boosted_stat_or_weaken_highest_stat: {
        ...beforeSkillHit(ctx => {
          const pet = ctx.read(targets.skillTarget.first())
          if (!pet) return
          const byValue = [...combatStats].sort((left, right) => pet.stat[right] - pet.stat[left])
          const highestBoosted = byValue.find(stat => stageLevels(pet, stat).some(level => level > 0))
          if (highestBoosted) {
            targets.skillTarget.apply(ops.clearStatStages({ stats: [highestBoosted], strategy: 'positive' }))(ctx)
          } else {
            targets.skillTarget.apply(ops.changeStatStage(byValue[0]!, -1))(ctx)
          }
        }),
        operations: [
          { operation: 'clearStatStages', target: 'skillTarget' },
          { operation: 'changeStatStage', target: 'skillTarget' },
        ],
      },
      effect_skill_double_power_5_percent: {
        parameters: { chance: doublePowerChance },
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(doublePowerChance)),
        apply: contexts.skillUse.apply(ops.addPower(contexts.skillUse.select(event => event.power).first())),
      },
      effect_mark_cap_positive_stat_stage_at_3: {
        operations: ['disableContext', 'setStatLevelMarkLevel'],
        triggers: [EffectTrigger.OnBeforeAddMark],
        priority: -100,
        when: conditions.all(conditions.ownerReceivesMark, conditions.statStageChange(undefined, 'up')),
        apply: ctx => {
          const base = ctx.parent.baseMark
          const pet = ctx.read(owner.first())
          if (!pet || !(base instanceof BaseStatLevelMark)) return
          const current = stageLevels(pet, base.statType)[0] ?? 0
          const allowed = 3 - current
          if (allowed <= 0) contexts.addMark.apply(ops.disableContext())(ctx)
          else if (base.initialLevel > allowed)
            contexts.addMark.apply(ops.setStatLevelMarkLevel(stageLevel(allowed)))(ctx)
        },
      },
      effect_mark_halve_outgoing_skill_damage_per_charge: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage, EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: actions.choose<EffectTrigger.OnBeforeCalculateDamage | EffectTrigger.OnDamage>(
          ctx => ctx.trigger === EffectTrigger.OnBeforeCalculateDamage,
          changeDamagePercent(-50),
          actions.choose<EffectTrigger.OnDamage | EffectTrigger.OnBeforeCalculateDamage>(
            ctx => ctx.parent.damageResult > 0,
            targets.sourceMark.apply(ops.consumeStacks(1)),
          ),
        ),
      },
      effect_ability_heal_17_percent_max_hp_after_defeating_opponent: {
        triggers: [EffectTrigger.OnDefeat],
        when: ownerDefeatsOpponent,
        apply: owner.apply(ops.heal(owner.select(pet => Math.floor(pet.stat.maxHp * 0.17)).first())),
      },
      effect_ability_gain_30_rage_after_defeating_opponent: {
        triggers: [EffectTrigger.OnDefeat],
        when: ownerDefeatsOpponent,
        apply: owner.apply(ops.addRage(30)),
      },
      effect_emblem_grant_hebenzhiling_to_defeating_opponent: grantToVictor('mark_hebenzhiling'),
      effect_emblem_grant_dailizhiying_to_defeating_opponent: grantToVictor('mark_dailizhiying'),
      effect_mark_raise_random_defense_on_next_opponent_entry_and_refill_satan_rage: {
        operations: [
          { operation: 'changeStatStage', target: 'opponent' },
          { operation: 'setRage', target: 'opponent' },
          'setMinimumRageBalance',
          'removeMark',
        ],
        triggers: [EffectTrigger.OnSwitchIn, EffectTrigger.BeforeRageLoss],
        when: ctx =>
          ctx.trigger === EffectTrigger.OnSwitchIn
            ? opposingEntry(ctx)
            : ctx.parent.reason === 'switch' &&
              ctx.parent.target === ctx.read(targets.opponentPlayer.first()) &&
              incomingIsSatan(ctx),
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.OnSwitchIn) {
            actions.choose(
              conditions.chance(50),
              incoming.apply(ops.changeStatStage('def', 1)),
              incoming.apply(ops.changeStatStage('spd', 1)),
            )(ctx)
            if (incomingIsSatan(ctx)) {
              incoming.apply(ops.setRage(incoming.select(pet => pet.owner!.maxRage).first()))(ctx)
              // The switch phase charges its normal rage loss after OnSwitchIn.
              if (ctx.parent.origin.currentRage > 0) return
            }
          } else {
            contexts.rage.apply(ops.setMinimumRageBalance(ctx.parent.target.maxRage))(ctx)
          }
          targets.sourceMark.apply(ops.removeMark())(ctx)
        },
      },
      effect_mark_raise_random_attack_on_next_opponent_entry_and_heal_satan_half_max_hp: {
        triggers: [EffectTrigger.OnSwitchIn],
        when: opposingEntry,
        apply: actions.sequence(
          actions.choose(
            conditions.chance(50),
            incoming.apply(ops.changeStatStage('atk', 1)),
            incoming.apply(ops.changeStatStage('spa', 1)),
          ),
          actions.choose(
            incomingIsSatan,
            incoming.apply(ops.heal(incoming.select(pet => Math.floor(pet.stat.maxHp / 2)).first())),
          ),
          targets.sourceMark.apply(ops.removeMark()),
        ),
      },
      effect_mark_clear_owner_positive_stages_on_voluntary_switch_out: {
        triggers: [EffectTrigger.OnSwitchOut],
        when: conditions.ownerSwitchesOut,
        apply: targets.ownerMarks
          .where(mark => mark.base instanceof BaseStatLevelMark && mark.base.initialLevel > 0)
          .apply(ops.removeMark()),
      },
    })
  }
}
