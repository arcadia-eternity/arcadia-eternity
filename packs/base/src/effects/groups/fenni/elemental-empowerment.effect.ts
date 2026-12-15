import {
  actions,
  conditions,
  contexts,
  defineEffects,
  numberParam,
  EffectTrigger,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { canBeBurned } from '../../shared/marks/status-targets'
import { consecutiveUses } from '../../shared/skills/consecutive-uses'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { combatStats as stats, stageOperations } from '../../shared/stat-stages/stage-operations'

const EMPOWERMENT = 'mark_yanhua'
const hasEmpowerment = ownerHasActiveMark(EMPOWERMENT)
const atOneHp = targets.ownerPet.condition((_, pets) => pets.some(pet => pet.currentHp === 1))
const statIndex = values.randomInt(0, stats.length - 1)

@effectGroup({ id: 'elemental-empowerment' })
export class ElementalEmpowermentEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const empowerment = requireMark(marks, EMPOWERMENT)
    const stun = requireMark(marks, 'mark_hunmi')
    const stunChance = numberParam({ default: 30, markId: stun.id, tags: ['skill_effect_probability'] })
    const burn = requireMark(marks, 'mark_shaoshang')
    const empowerOwner = targets.ownerPet.apply(ops.addMark(empowerment))

    function burnWhileEmpowered(percent: number) {
      const chance = numberParam({ default: percent, markId: burn.id, tags: ['skill_effect_probability'] })
      return {
        parameters: { chance },
        triggers: [EffectTrigger.OnHit] as const,
        when: conditions.all(conditions.selfUsesSkill, hasEmpowerment, conditions.chance(chance)),
        apply: targets.opponentActive.where(canBeBurned).apply(ops.addMark(burn)),
      }
    }

    return defineEffects({
      effect_mark_amplify_outgoing_fire_attack_damage_25_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          contexts.damage.condition((_, events) => events.some(event => event.origin.skillElement === 'Fire')),
        ),
        apply: changeDamagePercent(25),
      },
      effect_ability_survive_lethal_strike_below_twice_current_hp_if_fire_empowered: {
        triggers: [EffectTrigger.OnDamageReplacement],
        when: conditions.all(
          conditions.selfBeDamaged,
          hasEmpowerment,
          nonEffectStrikeDamage,
          contexts.damage.condition((_, events) =>
            events.some(
              ({ target, damageResult }) => damageResult >= target.currentHp && damageResult < target.currentHp * 2,
            ),
          ),
        ),
        apply: contexts.damage.apply(ops.surviveDamage(1)),
      },
      effect_emblem_grant_fire_empowerment_on_flying_skill_hit: onSkillHit(
        empowerOwner,
        contexts.skillUse.condition((_, events) => events.some(event => event.element === 'Flying')),
      ),
      effect_skill_grant_fire_empowerment_on_hit: onSkillHit(empowerOwner),
      effect_skill_stun_opponent_30_percent_if_fire_empowered: {
        parameters: { chance: stunChance },
        ...onSkillHit(targets.opponentActive.apply(ops.addMark(stun)), hasEmpowerment, conditions.chance(stunChance)),
      },
      effect_skill_burn_opponent_70_percent_if_fire_empowered: burnWhileEmpowered(70),
      effect_skill_burn_opponent_35_percent_if_fire_empowered: burnWhileEmpowered(35),
      effect_skill_add_15_rage_if_opponent_not_at_full_hp: beforeSkillHit(
        targets.ownerPet.apply(ops.addRage(15)),
        targets.opponentActive.condition((_, pets) => pets.some(pet => pet.currentHp < pet.stat.maxHp)),
      ),
      effect_skill_add_fixed_damage_40_if_first: skillDamageBonus(40, conditions.firstSkillThisTurn),
      effect_skill_raise_random_combat_stat_1_stage: {
        ...beforeSkillHit(ctx => {
          const stat = stats[ctx.read(statIndex)]
          if (stat) targets.ownerPet.apply(ops.changeStatStage(stat, 1))(ctx)
        }),
        operations: stageOperations('self', 'up'),
      },
      effect_skill_heal_25_percent_max_hp_doubled_with_status_or_stage_debuff: {
        markRelations: [{ operation: 'check', target: 'self', mark: { tag: ['status', 'exceptional'] } }],
        ...onSkillHit(
          targets.ownerPet.apply(
            ops.healByMaxHp(
              values.choose(
                targets.ownerPet.condition((_, pets) =>
                  pets.some(pet =>
                    pet.marks.some(
                      mark =>
                        mark.isActive &&
                        (mark.tags.some(tag => tag === 'status' || tag === 'exceptional') ||
                          ('level' in mark && typeof mark.level === 'number' && mark.level < 0)),
                    ),
                  ),
                ),
                50,
                25,
              ),
            ),
          ),
        ),
      },
      effect_skill_raise_atk_spa_1_stage: beforeSkillHit(
        actions.sequence(
          targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
          targets.ownerPet.apply(ops.changeStatStage('spa', 1)),
        ),
      ),
      effect_skill_add_fixed_damage_50_if_fire_empowered: skillDamageBonus(50, hasEmpowerment),
      effect_skill_sure_hit_at_one_hp: afterSkillCheck(contexts.skillUse.apply(ops.setSureHit()), atOneHp),
      effect_skill_add_2_priority_at_one_hp_if_not_consecutive: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, atOneHp, ctx => ctx.getEffectState(consecutiveUses) === 0),
        apply: contexts.skillUse.property('priority').apply(ops.add(2)),
      },
    })
  }
}
