import {
  actions,
  conditions,
  contexts,
  damagePoints,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type Action,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import {
  damageSkillElement,
  isPhysicalOrSpecial,
  physicalOrSpecialDamage,
  skillDamageBonus,
  specialDamage,
} from '../../shared/damage/damage-conditions'
import { reflectedHalfHpLoss } from '../../shared/damage/damage-result'
import { defenseHitCount, defensePowerBonus } from '../../shared/damage/defense-scaling'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'
import { legacyMultihit } from '../../shared/skills/legacy-multihit'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck } from '../../shared/skills/skill-events'
import { chanceToChangeStage } from '../../shared/stat-stages/chance-on-hit'

const LINGGUI = 'mark_badu_shihunlinggui'
const YOULINGGUI = 'mark_badu_youhunlinggui'
const LIHUNLINGGUI = 'mark_badu_lihunlinggui'
const FANKANG = 'mark_badu_fankangyishi'
const SUIJI = 'mark_badu_linghunsuiji'
const DIZHISHANG = 'mark_badu_dizhishang'

const specialDefense = ownerPetValues.statWithoutStages('spd')

const physicalSpecialOrEffectDamage = contexts.damage.condition((_, events) =>
  events.some(event => isPhysicalOrSpecial(event.damageType) || event.damageType === 'Effect'),
)

const opponentActive = targets.opponentActive

const spdBoostChance = numberParam({ default: 10, tags: ['skill_effect_probability'] })

const reflectedDamage = reflectedHalfHpLoss(284)

@effectGroup({ id: 'badu' })
export class BaduEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const linggui = requireMark(marks, LINGGUI)
    const youlinggui = requireMark(marks, YOULINGGUI)
    const lihunlinggui = requireMark(marks, LIHUNLINGGUI)
    const fankang = requireMark(marks, FANKANG)
    const suiji = requireMark(marks, SUIJI)
    const dizhishang = requireMark(marks, DIZHISHANG)

    const hasLinggui = targets.ownerMarks.where(
      mark => mark.isActive && (mark.baseId === LINGGUI || mark.baseId === YOULINGGUI || mark.baseId === LIHUNLINGGUI),
    )

    return defineEffects({
      effect_ability_reduce_special_damage_10_percent_if_spd_over_500: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, specialDamage, ctx => (ctx.read(specialDefense) ?? 0) > 500),
        apply: changeDamagePercent(-10),
      },
      effect_emblem_reduce_damage_5_percent_if_any_linggui: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(
          conditions.selfBeDamaged,
          physicalSpecialOrEffectDamage,
          hasLinggui.condition((_, found) => found.length > 0),
        ),
        apply: changeDamagePercent(-5),
      },
      effect_skill_add_mark_self_shihunlinggui_after_check: afterSkillCheck(
        targets.ownerPet.apply(ops.addMark(linggui, { stack: 1 })),
      ),
      effect_skill_add_damage_1_per_5_spd_max_100: skillDamageBonus(
        specialDefense.map(spd => defensePowerBonus(spd, 5)),
      ),
      effect_skill_add_mark_opponent_linghunsuiji_on_hit: markOnHit(opponentActive, suiji, { stack: 1 }),
      effect_skill_multihit_1_per_100_spd_max_6: afterSkillCheck(
        contexts.skillUse.apply(legacyMultihit.setMultihit(specialDefense.map(defenseHitCount))),
      ),
      effect_skill_raise_spd_1_stage_10_percent: chanceToChangeStage(targets.ownerPet, 'spd', 1, spdBoostChance),
      effect_skill_heal_self_13_percent_max_hp_add_youhunlinggui_after_check: afterSkillCheck(
        actions.sequence(
          targets.ownerPet.apply(
            ops.heal(
              targets.ownerPet
                .first()
                .attribute('maxHp')
                .map(max => Math.floor(max * 0.13)),
            ),
          ),
          targets.ownerPet.apply(ops.addMark(youlinggui, { stack: 1 })),
        ),
      ),
      effect_skill_add_mark_opponent_dizhishang_on_hit: markOnHit(opponentActive, dizhishang, { stack: 1 }),
      effect_skill_add_power_1_per_10_spd_max_100: addSkillPower(specialDefense.map(spd => defensePowerBonus(spd, 10))),
      effect_skill_add_mark_self_fankangyishi_after_check: afterSkillCheck(
        targets.ownerPet.apply(ops.addMark(fankang, { stack: 1 })),
      ),
      effect_skill_add_mark_self_lihunlinggui_after_check: afterSkillCheck(
        targets.ownerPet.apply(ops.addMark(lihunlinggui, { stack: 1 })),
      ),
      effect_mark_reflect_half_attack_hp_loss_max_284_drain_opponent_rage_10_and_consume: {
        operations: ['dealDamage', { operation: 'reduceRage', target: 'opponentPlayer' }, 'removeMark'],
        triggers: [EffectTrigger.OnDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, physicalOrSpecialDamage),
        apply: (ctx => {
          const reflected = ctx.read(reflectedDamage) ?? 0
          if (reflected > 0) {
            targets.damageOriginPet.apply(ops.dealDamage(reflected))(ctx)
            targets.opponentPlayer.apply(ops.reduceRage(10))(ctx)
          }
          targets.sourceMark.apply(ops.removeMark())(ctx)
        }) satisfies Action<EffectTrigger.OnDamage>,
      },
      effect_mark_prevent_attack_damage_twice_current_rage_consume_1_stack: {
        triggers: [EffectTrigger.OnDamageReplacement],
        when: conditions.all(conditions.selfBeDamaged, physicalOrSpecialDamage),
        apply: contexts.damage.apply(
          // Rage can be fractional. Floor the damage amount as the legacy resolver did.
          ops.preventDamagePoints(
            targets.ownerPet.first().map(pet => damagePoints(Math.floor(pet.currentRage * 2))),
            1,
          ),
        ),
      },
      effect_mark_add_rage_10_on_hit_while_active: {
        triggers: [EffectTrigger.OnHit],
        priority: 0,
        when: conditions.all(conditions.ownerUsesSkill, conditions.ownerIsActive),
        apply: targets.ownerPet.apply(ops.addRage(10)),
      },
      effect_mark_remove_self_on_owner_skill_damage: {
        triggers: [EffectTrigger.OnDamage],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: targets.sourceMark.apply(ops.removeMark()),
      },
      effect_mark_increase_ground_attack_damage_taken_50_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, physicalOrSpecialDamage, damageSkillElement('Ground')),
        apply: changeDamagePercent(50),
      },
    })
  }
}
