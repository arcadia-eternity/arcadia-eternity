import {
  actions,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  numberParam,
  values,
  ops,
  targets,
  type Action,
  type BaseMark,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { changeDamageAmount } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { damageHpLoss } from '../../shared/damage/damage-result'
import { chanceToMarkOnHit, markFactor, markOnHit } from '../../shared/marks/apply-mark'
import { opponentHasMark, requireMark } from '../../shared/marks/mark-queries'
import { consecutiveUses } from '../../shared/skills/consecutive-uses'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { nonStatusSkillUse, skillCategory } from '../../shared/skills/skill-queries'

const uses = defineEffectState({ id: 'base:periodic-skill-hit-count', type: 'number', default: 0 })
const friends = defineEffectState({ id: 'base:friend-switch-count', type: 'number', default: 0 })

function boostPartner(species: string, stat: 'def' | 'spd') {
  const when: Condition<EffectTrigger.OnOwnerSwitchOut> = ctx =>
    ctx.parent.switchInPet.base.id === species && ctx.getEffectState(friends) < 2
  return {
    triggers: [EffectTrigger.OnOwnerSwitchOut] as const,
    when,
    operations: [{ operation: 'changeStatStage', target: 'ally' }] as const,
    apply: (ctx => {
      contexts.switchPet.select(event => event.switchInPet).apply(ops.changeStatStage(stat, 1))(ctx)
      ctx.ops.setEffectState(friends, ctx.getEffectState(friends) + 1)
    }) satisfies Action<EffectTrigger.OnOwnerSwitchOut>,
  }
}

function everyHit(period: number, apply: Action): Action {
  return actions.sequence(
    ctx => ctx.ops.setEffectState(uses, (ctx.getEffectState(uses) + 1) % period),
    actions.choose(ctx => ctx.getEffectState(uses) === 0, apply),
  )
}

@effectGroup({ id: 'relaxed-target-and-periodic-hits' })
export class RelaxedTarget {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const owner = targets.ownerPet
    const relaxed = requireMark(marks, 'mark_fangsongjingti')
    const hasRelaxed = opponentHasMark(relaxed.id)
    const frightened = opponentHasMark('mark_jingxiaguodu')
    const stone = requireMark(marks, 'mark_shihua')
    function statusChance(mark: BaseMark, condition: Condition, percent: number, factor: number) {
      const chance = numberParam({ default: percent, markId: mark.id, tags: ['skill_effect_probability'] })
      const probabilityMultiplier = markFactor(factor, mark.id)
      const roll = conditions.chance(
        values.choose(
          condition,
          values.combine(chance, probabilityMultiplier, (value, multiple) => value * multiple),
          chance,
        ),
      )
      return {
        ...onSkillHit(targets.skillTarget.apply(ops.addMark(mark)), roll),
        parameters: { chance, probabilityMultiplier },
        markRelations: [{ operation: 'add', markId: mark.id, parameters: { probabilityMultiplier } }] as const,
      }
    }
    const sureHit = contexts.skillUse.apply(ops.setSureHit())
    return defineEffects({
      effect_ability_heal_30_on_status_against_relaxed_target: onSkillHit(
        owner.apply(ops.heal(30)),
        skillCategory('Status'),
        hasRelaxed,
      ),
      effect_emblem_raise_next_ally_spd_if_maoguai_twice: boostPartner('pet_maoguai', 'spd'),
      effect_emblem_raise_next_ally_def_if_dayanzai_twice: boostPartner('pet_dayanzai', 'def'),
      effect_skill_reduce_target_attack_power_20: markOnHit(targets.skillTarget, relaxed),
      effect_skill_add_mark_opponent_jingxiaguodu: markOnHit(
        targets.skillTarget,
        requireMark(marks, 'mark_jingxiaguodu'),
      ),
      effect_mark_subtract_20_attack_power_if_at_least_20: addSkillPower(
        -20,
        nonStatusSkillUse,
        contexts.skillUse.condition((_, events) => events.some(event => event.power >= 20)),
      ),
      effect_skill_add_40_power_if_relaxed: addSkillPower(40, hasRelaxed),
      effect_skill_add_40_power_if_frightened: addSkillPower(40, frightened),
      effect_skill_sure_hit_if_frightened: afterSkillCheck(sureHit, frightened),
      effect_skill_petrify_10_or_30_if_relaxed: statusChance(stone, hasRelaxed, 10, 3),
      effect_skill_frighten_5_or_30_if_frightened: statusChance(requireMark(marks, 'mark_haipa'), frightened, 5, 6),
      effect_skill_sure_crit_every_third_consecutive_use: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureCrit()),
        ctx => {
          const count = ctx.getEffectState(consecutiveUses)
          return count > 0 && count % 3 === 0
        },
      ),
      effect_skill_lower_spd_every_third_use: beforeSkillHit(
        everyHit(3, targets.skillTarget.apply(ops.changeStatStage('spd', -1))),
      ),
      effect_skill_lower_def_every_third_use: beforeSkillHit(
        everyHit(3, targets.skillTarget.apply(ops.changeStatStage('def', -1))),
      ),
      effect_skill_add_50_damage_every_second_use: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage, EffectTrigger.OnHit],
        when: ctx =>
          conditions.selfUsesSkill(ctx) && (ctx.trigger === EffectTrigger.OnHit || nonEffectStrikeDamage(ctx)),
        apply: actions.choose<EffectTrigger.OnBeforeCalculateDamage | EffectTrigger.OnHit>(
          ctx => ctx.trigger === EffectTrigger.OnHit,
          ctx => ctx.ops.setEffectState(uses, (ctx.getEffectState(uses) + 1) % 2),
          actions.choose(ctx => ctx.getEffectState(uses) === 1, changeDamageAmount(50)),
        ),
      },
      effect_skill_raise_priority_1_every_third_use: {
        triggers: [EffectTrigger.BeforeSort, EffectTrigger.OnSkillAttempt],
        when: conditions.selfUsesSkill,
        apply: actions.choose<EffectTrigger.BeforeSort | EffectTrigger.OnSkillAttempt>(
          ctx => ctx.trigger === EffectTrigger.OnSkillAttempt,
          ctx => ctx.ops.setEffectState(uses, (ctx.getEffectState(uses) + 1) % 3),
          actions.choose(
            ctx => ctx.getEffectState(uses) === 2,
            contexts.skillUse.property('priority').apply(ops.add(1)),
          ),
        ),
      },
      effect_ability_raise_skill_priority_1_15_percent: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(15)),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_drain_quarter_every_second_use: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: everyHit(2, owner.apply(ops.heal(damageHpLoss.map(loss => Math.floor(loss / 4))))),
      },
      effect_skill_add_40_damage_if_frightened: skillDamageBonus(40, frightened),
      effect_skill_add_40_damage_if_relaxed: skillDamageBonus(40, hasRelaxed),
      effect_skill_gain_15_crit_if_relaxed: afterSkillCheck(contexts.skillUse.apply(ops.addCritRate(15)), hasRelaxed),
      effect_skill_raise_atk_every_second_use: beforeSkillHit(everyHit(2, owner.apply(ops.changeStatStage('atk', 1)))),
      effect_skill_raise_spd_every_second_use: beforeSkillHit(everyHit(2, owner.apply(ops.changeStatStage('spd', 1)))),
      effect_skill_raise_def_every_second_use: beforeSkillHit(everyHit(2, owner.apply(ops.changeStatStage('def', 1)))),
      effect_skill_sure_hit_if_relaxed: afterSkillCheck(sureHit, hasRelaxed),
      effect_skill_add_mark_opponent_shihua_5_percent: chanceToMarkOnHit(targets.skillTarget, stone, 5),
      effect_skill_gain_10_crit_if_frightened: afterSkillCheck(
        contexts.skillUse.apply(ops.addCritRate(10)),
        frightened,
      ),
      effect_skill_raise_spa_every_second_use: beforeSkillHit(everyHit(2, owner.apply(ops.changeStatStage('spa', 1)))),
      effect_skill_heal_34_percent_every_third_use: onSkillHit(
        everyHit(3, owner.apply(ops.heal(ownerPetValues.maxHpTimes(0.34)))),
      ),
    })
  }
}
