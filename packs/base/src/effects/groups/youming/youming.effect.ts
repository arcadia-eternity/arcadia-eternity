import {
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
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark, sourceMarkStacks } from '../../shared/marks/mark-queries'
import { legacyMultihit } from '../../shared/skills/legacy-multihit'
import { afterSkillCheck } from '../../shared/skills/skill-events'
import { skillTargetsOpponent } from '../../shared/skills/skill-queries'

const defeatedOpponents = targets.opponentPlayer
  .select(player => player.team.filter(pet => !pet.isAlive).length)
  .first()
const blockAttack = 'effect_mark_block_next_nonclimax_attack'

@effectGroup({ id: 'youming' })
export class YoumingEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const blade = requireMark(marks, 'mark_yingzhiren')
    const phantom = requireMark(marks, 'mark_huanying')
    const harvest = requireMark(marks, 'mark_huanyingshouge')
    const speedChance = numberParam({ default: 35, tags: ['skill_effect_probability'] })
    const speedRolled = defineEffectState({ id: 'base:speed-boost-rolled', type: 'boolean', default: false })
    const bladeReady = defineEffectState({
      id: 'base:extra-hit-after-voluntary-switch',
      type: 'boolean',
      default: false,
    })

    const creditedOnEntry = defineEffectState({ id: 'base:switch-rage-paid-at-zero', type: 'boolean', default: false })

    return defineEffects({
      effect_skill_add_one_hit_against_full_hp_target: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: ctx => {
          const target = ctx.parent.actualTarget
          return conditions.selfUsesSkill(ctx) && !!target && target.currentHp === target.stat.maxHp
        },
        apply: contexts.skillUse.apply(legacyMultihit.addMultihitResult(1)),
      },
      effect_skill_add_crit_rate_35_percent: afterSkillCheck(contexts.skillUse.apply(ops.addCritRate(35))),
      effect_skill_raise_spe_1_stage_35_percent_otherwise_raise_priority_1: {
        operations: ['add', { operation: 'changeStatStage', target: 'self', stat: 'spe', direction: 'up' }],
        triggers: [EffectTrigger.BeforeSort, EffectTrigger.BeforeHit],
        parameters: { probability: speedChance },
        when: conditions.selfUsesSkill,
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.BeforeSort) {
            const boost = conditions.chance(speedChance)(ctx)
            ctx.ops.setEffectState(speedRolled, boost)
            if (!boost) contexts.skillUse.property('priority').apply(ops.add(1))(ctx)
          } else if (ctx.getEffectState(speedRolled) && ctx.parent.landedHitCount === 1) {
            targets.ownerPet.apply(ops.changeStatStage('spe', 1))(ctx)
          }
        },
      },
      effect_skill_set_self_rage_to_opponent: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.hitResult,
        apply: targets.ownerPet.apply(ops.setRage(targets.skillTarget.select(pet => pet.currentRage).first())),
      },
      effect_skill_add_mark_self_yingzhiren: markOnHit(targets.ownerPet, blade),
      effect_mark_add_one_hit_to_yingzhiren_after_voluntary_switch_out: {
        operations: ['addMultihitResult'],
        triggers: [EffectTrigger.OnSwitchOut, EffectTrigger.BeforeMultiHit],
        when: ctx => {
          if (ctx.trigger === EffectTrigger.OnSwitchOut) {
            return (
              conditions.ownerSwitchesOut(ctx) &&
              ctx.parent.parent.type === 'turn' &&
              !!ctx.parent.switchOutPet?.isAlive
            )
          }
          return (
            conditions.ownerUsesSkill(ctx) &&
            ctx.parent.skill.baseId === 'skill_yingzhiren' &&
            ctx.getEffectState(bladeReady)
          )
        },
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.OnSwitchOut) ctx.ops.setEffectState(bladeReady, true)
          else contexts.skillUse.apply(legacyMultihit.addMultihitResult(1))(ctx)
        },
      },
      effect_skill_add_mark_self_huanying: markOnHit(targets.ownerPet, phantom),
      effect_mark_block_next_nonclimax_attack: {
        triggers: [EffectTrigger.OnDamageReplacement],
        when: conditions.all(
          conditions.selfBeDamaged,
          nonEffectStrikeDamage,
          contexts.damage.condition((_, events) =>
            events.some(event => event.policy.shields && event.origin.skillCategory !== 'Climax'),
          ),
        ),
        apply: contexts.damage.apply(ops.preventDamage()),
      },
      effect_mark_remove_self_after_blocking_nonclimax_attack: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: ctx => {
          const owner = ctx.read(targets.ownerPet.first())
          const ruleId = JSON.stringify([ctx.read(targets.sourceMark.first())?.id, blockAttack])
          return !!ctx.parent.damageSummary?.hits.some(
            hit =>
              hit.targetId === owner?.id && hit.trace.some(entry => entry.kind === 'prevent' && entry.id === ruleId),
          )
        },
        apply: targets.sourceMark.apply(ops.removeMark()),
      },
      effect_skill_add_fixed_damage_30_per_defeated_opponent_max_150: skillDamageBonus(
        defeatedOpponents.map(count => Math.min(150, 30 * count)),
      ),
      effect_skill_add_mark_self_huanyingshouge_on_defeating_opponent: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.defeated && skillTargetsOpponent(ctx),
        apply: targets.ownerPet.apply(ops.addMark(harvest, { stack: 1 })),
      },
      effect_mark_add_huanyingshouge_power_40_per_stack: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: ctx => conditions.ownerUsesSkill(ctx) && ctx.parent.skill.baseId === 'skill_huanyingshouge',
        apply: contexts.skillUse.apply(ops.addPower(sourceMarkStacks.map(stacks => stacks * 40))),
      },
      effect_skill_add_one_hit_per_defeated_opponent: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.selfUsesSkill,
        apply: contexts.skillUse.apply(legacyMultihit.addMultihitResult(defeatedOpponents)),
      },
      effect_ability_gain_20_rage_after_taking_climax_damage: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(
          conditions.selfBeDamaged,
          nonEffectStrikeDamage,
          contexts.damage.condition((_, events) => events.some(event => event.origin.skillCategory === 'Climax')),
        ),
        apply: targets.ownerPet.apply(ops.addRage(20)),
      },
      effect_emblem_gain_10_rage_on_switch_in: {
        operations: [{ operation: 'addRage', target: 'self' }, 'modifyRage'],
        triggers: [EffectTrigger.OnOwnerSwitchIn, EffectTrigger.BeforeRageLoss, EffectTrigger.OnRageLoss],
        when: ctx =>
          ctx.trigger === EffectTrigger.OnOwnerSwitchIn ||
          (ctx.parent.reason === 'switch' && conditions.ownerIsActive(ctx) && conditions.ownerReceivesRage(ctx)),
        apply: ctx => {
          // Switching from zero has no rage-loss event. Credit the entry immediately
          // and exclude that credit from the switch penalty. Otherwise credit after the loss.
          if (ctx.trigger === EffectTrigger.OnOwnerSwitchIn) {
            const atZero = ctx.parent.switchInPet.currentRage === 0
            ctx.ops.setEffectState(creditedOnEntry, atZero)
            if (atZero) targets.ownerPet.apply(ops.addRage(10))(ctx)
          } else if (ctx.getEffectState(creditedOnEntry)) {
            if (ctx.trigger === EffectTrigger.BeforeRageLoss) {
              contexts.rage.apply(ops.modifyRage({ percent: -100, delta: 0 }))(ctx)
            }
          } else if (ctx.trigger === EffectTrigger.OnRageLoss) {
            targets.ownerPet.apply(ops.addRage(10))(ctx)
          }
        },
      },
    })
  }
}
