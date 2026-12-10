import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { damageSkillElement, nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { activeOpponentMarks, activeOwnerMarks, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { canBeBurned } from '../../shared/marks/status-targets'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const servant = 'mark_huoyanpucong'
const flameChild = 'mark_lieyanzhizi'
const reflect = 'mark_shitilieyan'
const hasServant = ownerHasActiveMark(servant)
const opponentBurned = activeOpponentMarks('mark_shaoshang').condition(checks.exists())

@effectGroup({ id: 'molten-servants' })
export class MoltenServantEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const grantServant = targets.ownerPet.apply(ops.addMark(requireMark(marks, servant)))
    const grantChild = targets.ownerPet.apply(ops.addMark(requireMark(marks, flameChild)))
    return defineEffects({
      effect_ability_burn_opponent_50_percent_on_status_skill_use: afterSkillCheck(
        targets.opponentActive.where(canBeBurned).apply(ops.addMark(requireMark(marks, 'mark_shaoshang'))),
        ctx => ctx.parent.category === 'Status',
        conditions.chance(50),
      ),
      effect_emblem_add_fire_crit_rate_5_percent_if_opponent_burned: afterSkillCheck(
        contexts.skillUse.apply(ops.addCritRate(5)),
        ctx => ctx.parent.element === 'Fire',
        opponentBurned,
      ),
      effect_mark_amplify_outgoing_fire_attack_damage_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, damageSkillElement('Fire')),
        apply: changeDamagePercent(50),
      },
      effect_mark_add_100_damage_to_next_attack_hit: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: targets.sourceMark.apply(ops.payDamageStacks('all', undefined, { percent: 0, delta: 100 })),
      },
      effect_mark_reflect_35_damage_to_attacker_on_strike: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(
          conditions.selfBeDamaged,
          nonEffectStrikeDamage,
          contexts.damage.condition((_, events) => events.some(event => event.policy.shields)),
        ),
        apply: targets.damageOriginPet.apply(ops.dealDamage(35)),
      },
      effect_skill_grant_fire_servant_on_hit: onSkillHit(grantServant),
      effect_skill_add_one_hit_with_fire_servant: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.all(conditions.selfUsesSkill, hasServant),
        apply: contexts.skillUse.apply(ops.addMultihitResult(1)),
      },
      effect_skill_add_50_power_if_opponent_burned: beforeSkillHit(
        contexts.skillUse.apply(ops.addPower(50)),
        opponentBurned,
      ),
      effect_skill_lower_spa_one_stage_if_opponent_burned: beforeSkillHit(
        targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
        opponentBurned,
      ),
      effect_skill_heal_13_percent_max_hp_with_fire_servant: onSkillHit(
        targets.ownerPet.apply(ops.heal(targets.ownerPet.select(pet => Math.floor(pet.stat.maxHp * 0.13)).first())),
        hasServant,
      ),
      effect_skill_grant_35_damage_reflection_on_hit: onSkillHit(
        targets.ownerPet.apply(ops.addMark(requireMark(marks, reflect))),
      ),
      effect_skill_replace_fire_servant_with_flame_child_on_hit: onSkillHit(
        actions.sequence(activeOwnerMarks(servant).apply(ops.removeMark()), grantChild),
        hasServant,
      ),
      effect_skill_add_crit_rate_25_percent: afterSkillCheck(contexts.skillUse.apply(ops.addCritRate(25))),
      effect_skill_grant_fire_servant_on_critical_hit: onSkillHit(grantServant, ctx => ctx.parent.crit),
      effect_skill_grant_flame_child_after_rolling_three_hits: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, events) => events.some(event => event.multihitResult === 3)),
        ),
        apply: grantChild,
      },
    })
  }
}
