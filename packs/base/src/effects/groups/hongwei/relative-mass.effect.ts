import {
  conditions,
  contexts,
  DamageType,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { requireMark } from '../../shared/marks/mark-queries'

const floorOnAdvantageTag = 'raise_damage_floor_on_element_advantage'

@effectGroup({ id: 'relative-mass' })
export class RelativeMassEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const mass = requireMark(marks, 'mark_tizhongzengjia')
    const charge = requireMark(marks, 'mark_tiaoyue')
    const ownWeight = targets.ownerPet.first().attribute('weight')
    const damageTargetWeight = contexts.damage.select(event => event.target.stat.weight).first()
    const ownerHit = { triggers: [EffectTrigger.OnHit] as const, when: conditions.selfUsesSkill }

    return defineEffects({
      effect_skill_add_self_mass_stack_on_hit: {
        ...ownerHit,
        apply: targets.ownerPet.apply(ops.addMark(mass, { stack: 1 })),
      },
      effect_skill_add_self_3_mass_stacks_on_hit: {
        ...ownerHit,
        apply: targets.ownerPet.apply(ops.addMark(mass, { stack: 3 })),
      },
      effect_skill_store_double_next_physical_power_on_hit: {
        ...ownerHit,
        apply: targets.ownerPet.apply(ops.addMark(charge)),
      },
      effect_mark_double_next_physical_skill_power: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        consumesStacks: 1,
        when: conditions.all(
          conditions.ownerUsesSkill,
          contexts.skillUse.condition((_, events) => events.some(event => event.category === 'Physical')),
        ),
        apply: contexts.skillUse.apply(ops.amplifyPower(2)),
      },
      effect_ability_amplify_physical_vs_heavier_else_special_10_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, frame => {
          const attackerWeight = frame.read(ownWeight)
          const defenderWeight = frame.read(damageTargetWeight)
          const damageType = frame.read(contexts.damage.first())?.damageType
          if (attackerWeight === undefined || defenderWeight === undefined) return false
          return damageType === (defenderWeight > attackerWeight ? DamageType.Physical : DamageType.Special)
        }),
        apply: changeDamagePercent(10),
      },
      effect_emblem_set_tagged_skill_damage_floor_150_on_element_advantage: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          contexts.damage.condition((_, events) => events.some(event => event.effectiveness > 1)),
          contexts.damageSkill.condition((_, skills) => skills.some(skill => skill.tags.includes(floorOnAdvantageTag))),
        ),
        apply: contexts.damage.apply(ops.setDamageThreshold({ min: 150 })),
      },
    })
  }
}
