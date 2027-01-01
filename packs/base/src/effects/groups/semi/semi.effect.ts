import {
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
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { changeDamageAmount } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { multiplySkillPower } from '../../shared/skills/power'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { skillCategory } from '../../shared/skills/skill-queries'
import { combatStats as stats, stageOperations } from '../../shared/stat-stages/stage-operations'

const damageBelow100 = contexts.damageResult.condition((_, hits) =>
  hits.some(hit => hit.origin.trigger === 'skill' && hit.dealtDamage > 0 && hit.dealtDamage < 100),
)
const damageOver100 = contexts.damageResult.condition((_, hits) =>
  hits.some(hit => hit.origin.trigger === 'skill' && hit.dealtDamage > 100),
)
const projectedDamage = contexts.damage.select(hit => hit.damageResult).first()
const projectedOver100 = conditions.all(
  conditions.selfUsesSkill,
  nonEffectStrikeDamage,
  contexts.damage.condition((_, hits) => hits.some(hit => hit.damageResult > 100)),
)
const damagedTarget = contexts.damage.select(hit => hit.target)
const chance50 = numberParam({ default: 50, tags: ['skill_effect_probability'] })
const chance40 = numberParam({ default: 40, tags: ['ability_effect_probability'] })
const refreshMagicRound = defineEffectState({ id: 'base:mohuan-refresh-round', type: 'number', default: -1 })
const currentRound = contexts.battle.select(battle => battle.currentTurn).first()
const hasMagic = ownerHasActiveMark('mark_mohuan')

function afterDamage(apply: Action<EffectTrigger.OnDamage>, ...when: Condition<EffectTrigger.OnDamage>[]) {
  return {
    triggers: [EffectTrigger.OnDamage] as const,
    when: conditions.all(conditions.selfUsesSkill, ...when),
    apply,
  }
}

function healMaxHp(percent: number) {
  return targets.ownerPet.apply(ops.healByMaxHp(percent))
}

@effectGroup({ id: 'semi' })
export class SemiEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const blind = requireMark(marks, 'mark_shiming')
    const bleed = requireMark(marks, 'mark_liuxie')
    const blindChance = numberParam({ default: 50, markId: blind.id, tags: ['skill_effect_probability'] })
    const bleedAmount = numberParam({ default: 30, markId: bleed.id, tags: ['skill_effect_stack', 'bleed_stack'] })
    const distortion = requireMark(marks, 'mark_niuqu')
    const stars = requireMark(marks, 'mark_fanxingliaoluan')
    const space = requireMark(marks, 'mark_mohuankongjian')
    const magic = requireMark(marks, 'mark_mohuan')
    const grantMagic = targets.ownerPet.apply(ops.addMark(magic, { stack: 25, start: 'nextRound' }))
    const shields = targets.skillTargetMarks.byMark({ isShield: true }).where(mark => mark.isActive)
    return defineEffects({
      effect_skill_heal_self_25_percent_max_hp_if_damage_below_100: afterDamage(healMaxHp(25), damageBelow100),
      effect_skill_add_mark_target_shiming_50_percent_if_damage_below_100: {
        ...afterDamage(
          targets.opponentActive.apply(ops.addMark(blind)),
          damageBelow100,
          conditions.chance(blindChance),
        ),
        parameters: { chance: blindChance },
      },
      effect_skill_add_mark_target_liuxie_30_if_damage_below_100: {
        ...afterDamage(targets.opponentActive.apply(ops.addMark(bleed, { stack: bleedAmount })), damageBelow100),
        parameters: { stack: bleedAmount },
      },
      effect_skill_reduce_target_def_1_stage_if_damage_below_100: afterDamage(
        damagedTarget.apply(ops.changeStatStage('def', -1)),
        damageBelow100,
      ),
      // Include earlier strike adjustments in both the strict threshold and the extra copy of the damage.
      effect_skill_double_strike_damage_if_over_100: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: -100,
        when: projectedOver100,
        apply: changeDamageAmount(projectedDamage),
      },
      effect_skill_add_150_fixed_damage_if_strike_over_100: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: -100,
        when: projectedOver100,
        apply: changeDamageAmount(150),
      },
      effect_skill_add_mark_target_niuqu_next_round_if_damage_over_100: afterDamage(
        targets.opponentActive.apply(ops.addMark(distortion, { start: 'nextRound' })),
        damageOver100,
      ),
      effect_mark_disable_next_status_skill: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        consumesStacks: 1,
        when: conditions.all(conditions.sourceOwnsEvent, conditions.markInCountingRound, skillCategory('Status')),
        apply: contexts.skillUse.apply(ops.disableContext()),
      },
      effect_skill_remove_target_shields_and_fill_rage_on_removal: {
        operations: [
          { operation: 'removeMark', target: 'skillTarget' },
          { operation: 'setRage', target: 'self' },
        ],
        markRelations: [{ operation: 'remove', target: 'skillTarget', mark: { isShield: true } }],
        ...beforeSkillHit(ctx => {
          const before = ctx.read(shields.all())
          if (!before.length) return
          shields.apply(ops.removeMark())(ctx)
          if (before.some(mark => !mark.isActive)) targets.ownerPet.apply(ops.setRage(ownerPetValues.maxRage))(ctx)
        }),
      },
      effect_skill_add_mark_self_fanxingliaoluan: markOnHit(targets.ownerPet, stars),
      effect_mark_reduce_next_incoming_attack_damage_35_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage),
        apply: targets.sourceMark.apply(ops.payDamageStacks(1, undefined, { percent: -35, delta: 0 })),
      },
      effect_skill_heal_self_13_percent_max_hp_50_percent: {
        ...onSkillHit(healMaxHp(13), conditions.chance(chance50)),
        parameters: { chance: chance50 },
      },
      effect_skill_reduce_two_random_target_stats_if_damage_over_100: {
        ...afterDamage(ctx => {
          const first = ctx.read(values.randomInt(0, stats.length - 1))
          const remaining = stats.filter((_, index) => index !== first)
          const second = ctx.read(values.randomInt(0, remaining.length - 1))
          damagedTarget.apply(ops.changeStatStage(stats[first]!, -1))(ctx)
          damagedTarget.apply(ops.changeStatStage(remaining[second]!, -1))(ctx)
        }, damageOver100),
        operations: stageOperations(undefined, 'down'),
      },
      effect_skill_add_mark_self_mohuankongjian: markOnHit(targets.ownerPet, space),
      effect_mark_double_non_climax_attack_power: multiplySkillPower(
        2,
        conditions.any(skillCategory('Physical'), skillCategory('Special')),
      ),
      effect_ability_raise_def_1_stage_40_percent_if_damage_below_100: {
        ...afterDamage(
          targets.ownerPet.apply(ops.changeStatStage('def', 1)),
          damageBelow100,
          conditions.chance(chance40),
        ),
        parameters: { chance: chance40 },
      },
      // The original item grants 25 points next round. The repair-server item also documents a zero-point bug.
      effect_emblem_add_mark_self_mohuan_next_round_if_damage_over_100: {
        operations: [{ operation: 'addMark', target: 'self' }],
        triggers: [EffectTrigger.OnDamage, EffectTrigger.TurnEnd],
        when: ctx =>
          ctx.trigger === EffectTrigger.OnDamage
            ? conditions.selfUsesSkill(ctx) && damageOver100(ctx)
            : conditions.ownerIsActive(ctx) &&
              hasMagic(ctx) &&
              ctx.getEffectState(refreshMagicRound) === ctx.read(currentRound),
        apply: ctx => {
          // Refresh after the current round's last attack so a multi-hit attack keeps its active bonus.
          if (ctx.trigger === EffectTrigger.OnDamage && hasMagic(ctx)) {
            ctx.ops.setEffectState(refreshMagicRound, ctx.read(currentRound)!)
          } else {
            grantMagic(ctx)
          }
        },
      },
      effect_mark_amplify_outgoing_attack_by_stack_percent_in_counting_round: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, conditions.markInCountingRound),
        apply: contexts.damage.apply(
          ops.modifyDamage({ percent: targets.sourceMark.first().attribute('stack'), delta: 0 }),
        ),
      },
    })
  }
}
