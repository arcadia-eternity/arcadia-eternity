import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  numberParam,
  EffectTrigger,
  ops,
  targets,
  type Action,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { criticalDamage } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { activeOpponentMarks, requireMark } from '../../shared/marks/mark-queries'
import { addSkillPower } from '../../shared/skills/power'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const CONTRACT = 'mark_emoqiyue'
const FEAR = 'mark_kongju'
const fearChance = numberParam({ default: 20, markId: FEAR, tags: ['skill_effect_probability'] })

const opponentHasContract = activeOpponentMarks(CONTRACT).condition(checks.exists())

const ownerHpBelowOpponent: Condition = ctx => {
  const owner = ctx.read(targets.ownerPet.first())
  const opponent = ctx.read(targets.opponentActive.first())
  return !!owner && !!opponent && owner.currentHp < opponent.currentHp
}

const ownerHpBelowFraction = (fraction: number) =>
  targets.ownerPet.condition((_, pets) => {
    const owner = pets[0]
    return owner ? owner.currentHp < owner.stat.maxHp * fraction : false
  })

const opponentActive = targets.opponentActive
const ownerActive = targets.ownerPet

function contractConditional(action: Action) {
  return actions.choose(opponentHasContract, action)
}

@effectGroup({ id: 'xiaoxiaoemo' })
export class XiaoxiaoemoEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const contract = requireMark(marks, CONTRACT)
    const fear = requireMark(marks, FEAR)

    return defineEffects({
      effect_mark_heal_self_30_on_non_crit_damage_taken: {
        triggers: [EffectTrigger.OnDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, conditions.not(criticalDamage)),
        apply: ownerActive.apply(ops.heal(30)),
      },
      effect_ability_heal_self_60_on_crit_damage_if_opponent_has_mark_emoqiyue: {
        triggers: [EffectTrigger.OnDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, criticalDamage, opponentHasContract),
        apply: ownerActive.apply(ops.heal(60)),
      },
      effect_emblem_reduce_incoming_crit_damage_20_percent_if_last_ally_alive: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(
          conditions.selfBeDamaged,
          criticalDamage,
          targets.ownerPet.condition((_, pets) =>
            pets.some(pet => pet.owner?.team.every(ally => ally === pet || !ally.isAlive)),
          ),
        ),
        apply: changeDamagePercent(-20),
      },
      effect_skill_reduce_opponent_atk_1_stage_and_spa_1_stage_if_opponent_has_mark_emoqiyue: beforeSkillHit(
        actions.sequence(
          opponentActive.apply(ops.changeStatStage('atk', -1)),
          contractConditional(opponentActive.apply(ops.changeStatStage('spa', -1))),
        ),
      ),
      effect_skill_add_mark_opponent_emoqiyue: markOnHit(opponentActive, contract),
      effect_skill_sure_hit_if_opponent_has_mark_emoqiyue_before_check: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, opponentHasContract),
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_skill_raise_spa_1_stage_on_miss: {
        triggers: [EffectTrigger.OnMiss],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: ownerActive.apply(ops.changeStatStage('spa', 1)),
      },
      effect_skill_add_multihit_2_if_opponent_has_mark_emoqiyue: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.all(conditions.selfUsesSkill, opponentHasContract),
        apply: contexts.skillUse.apply(ops.addMultihitResult(2)),
      },
      effect_skill_add_opponent_rage_10_on_hit: onSkillHit(targets.skillTarget.apply(ops.addRage(10))),
      effect_skill_heal_self_60_if_hp_lt_opponent_on_hit: onSkillHit(
        ownerActive.apply(ops.heal(60)),
        ownerHpBelowOpponent,
      ),
      effect_skill_add_mark_opponent_kongju_20_percent_if_opponent_has_mark_emoqiyue: {
        parameters: { chance: fearChance },
        ...onSkillHit(opponentActive.apply(ops.addMark(fear)), opponentHasContract, conditions.chance(fearChance)),
      },
      effect_skill_add_crit_rate_30_percent_if_hp_lt_opponent: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, ownerHpBelowOpponent),
        apply: contexts.skillUse.apply(ops.addCritRate(30)),
      },
      effect_skill_add_power_30_if_opponent_has_mark_emoqiyue: addSkillPower(30, opponentHasContract),
      effect_skill_heal_self_25_percent_max_hp_if_hp_below_12_5_percent_on_hit: onSkillHit(
        ownerActive.apply(ops.heal(targets.ownerPet.select(pet => pet.stat.maxHp * 0.25).first())),
        ownerHpBelowFraction(0.125),
      ),
      effect_skill_deal_self_25_percent_max_hp_damage_and_add_rage_35: onSkillHit(
        actions.sequence(
          ownerActive.apply(ops.dealDamage(targets.ownerPet.select(pet => pet.stat.maxHp * 0.25).first())),
          ownerActive.apply(ops.addRage(35)),
        ),
      ),
      effect_skill_add_priority_1_if_opponent_has_mark_emoqiyue: {
        triggers: [EffectTrigger.BeforeSort],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, opponentHasContract),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_increase_damage_50_percent_if_opponent_has_mark_emoqiyue: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, opponentHasContract),
        apply: changeDamagePercent(50),
      },
    })
  }
}
