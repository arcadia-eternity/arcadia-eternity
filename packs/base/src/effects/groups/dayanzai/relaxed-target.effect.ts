import {
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type Action,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { damageHpLoss } from '../../shared/damage/damage-result'
import { chanceToMarkOnHit, markOnHit } from '../../shared/marks/apply-mark'
import { opponentHasMark, requireMark } from '../../shared/marks/mark-queries'
import { consecutiveUses } from '../../shared/skills/consecutive-uses'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { nonStatusSkillUse, skillCategory } from '../../shared/skills/skill-queries'

const uses = defineEffectState({ id: 'base:periodic-skill-hit-count', type: 'number', default: 0 })
const friends = defineEffectState({ id: 'base:friend-switch-count', type: 'number', default: 0 })

function everyHit(period: number, apply: Action): Action {
  return ctx => {
    const count = (ctx.getEffectState(uses) + 1) % period
    ctx.ops.setEffectState(uses, count)
    if (count === 0) apply(ctx)
  }
}

@effectGroup({ id: 'relaxed-target-and-periodic-hits' })
export class RelaxedTarget {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const owner = targets.ownerPet
    const relaxed = requireMark(marks, 'mark_fangsongjingti')
    const hasRelaxed = opponentHasMark(relaxed.id)
    const frightened = opponentHasMark('mark_jingxiaguodu')
    const stone = requireMark(marks, 'mark_shihua')
    const chance = numberParam({ default: 10, tags: ['skill_effect_probability'] })
    const normalRoll = conditions.chance(chance)
    const relaxedRoll = conditions.chance(chance.map(value => value * 3))
    const sureHit = contexts.skillUse.apply(ops.setSureHit())
    return defineEffects({
      effect_ability_heal_30_on_status_against_relaxed_target: onSkillHit(
        owner.apply(ops.heal(30)),
        skillCategory('Status'),
        hasRelaxed,
      ),
      effect_emblem_raise_next_ally_spd_if_maoguai_twice: {
        triggers: [EffectTrigger.OnOwnerSwitchOut],
        when: ctx => ctx.parent.switchInPet?.base.id === 'pet_maoguai' && ctx.getEffectState(friends) < 2,
        apply: ctx => {
          contexts.switchPet.select(event => event.switchInPet).apply(ops.changeStatStage('spd', 1))(ctx)
          ctx.ops.setEffectState(friends, ctx.getEffectState(friends) + 1)
        },
      },
      effect_skill_reduce_target_attack_power_20: markOnHit(targets.skillTarget, relaxed),
      effect_mark_subtract_20_attack_power_if_at_least_20: addSkillPower(
        -20,
        nonStatusSkillUse,
        contexts.skillUse.condition((_, events) => events.some(event => event.power >= 20)),
      ),
      effect_skill_add_40_power_if_relaxed: addSkillPower(40, hasRelaxed),
      effect_skill_sure_hit_if_frightened: afterSkillCheck(sureHit, frightened),
      effect_skill_petrify_10_or_30_if_relaxed: {
        ...onSkillHit(targets.skillTarget.apply(ops.addMark(stone)), ctx =>
          hasRelaxed(ctx) ? relaxedRoll(ctx) : normalRoll(ctx),
        ),
        parameters: { chance },
      },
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
      effect_skill_drain_quarter_every_second_use: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: everyHit(2, owner.apply(ops.heal(damageHpLoss.map(loss => Math.floor(loss / 4))))),
      },
      effect_skill_add_40_damage_if_frightened: skillDamageBonus(40, frightened),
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
