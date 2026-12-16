import {
  checks,
  conditions,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { markOnHit } from '../../shared/marks/apply-mark'
import { ownerMarksById } from '../../shared/marks/mark-queries'
import { stackCost } from '../../shared/marks/spend-stacks'
import { onSkillHit } from '../../shared/skills/skill-events'

const airMarkId = 'mark_kongqichuliang'
export const airReserves = ownerMarksById(airMarkId)
export const hasAir = airReserves.condition(checks.exists())
export const airStacks = airReserves.select(mark => mark.stack).first()

export function buildAirReserves(marks: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_kongqichuliang_100: markOnHit(targets.ownerPet, marks.get(airMarkId)!, { stack: 100 }),
    effect_skill_add_mark_kongqihudun_stack_with_kongqichuliang_stack: onSkillHit(
      targets.ownerPet.apply(ops.addMark(marks.get('mark_kongqihudun')!, { stack: airStacks })),
      hasAir,
    ),
  })
}

function attackWithAirCost(amount: number) {
  const cost = stackCost(amount, airMarkId)
  return {
    parameters: { cost },
    triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
    when: conditions.selfUsesSkill,
    apply: airReserves.apply(ops.payDamageStacks(cost, { percent: -25, delta: 0 })),
  }
}

export function buildAirConsumption() {
  return defineEffects({
    effect_skill_consume_mark_kongqichuliang_10_if_fail_reduce_damage_25_percent: attackWithAirCost(10),
    effect_skill_consume_mark_kongqichuliang_15_if_fail_effect_skill_reduce_damage_25_percent: attackWithAirCost(15),
    effect_skill_consume_mark_kongqichuliang_20_if_fail_effect_skill_reduce_damage_25_percent: attackWithAirCost(20),
    effect_skill_consume_mark_kongqichuliang_25_if_fail_effect_skill_reduce_damage_25_percent: attackWithAirCost(25),
  })
}
