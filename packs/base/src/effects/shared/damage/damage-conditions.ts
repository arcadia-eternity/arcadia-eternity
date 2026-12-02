import {
  conditions,
  contexts,
  DamageType,
  EffectTrigger,
  ops,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import type { Element } from '@arcadia-eternity/const'
import { changeDamageAmount } from './damage-actions'

export function isPhysicalOrSpecial(type: DamageType) {
  return type === DamageType.Physical || type === DamageType.Special
}

export const physicalOrSpecialDamage = contexts.damage.condition((_, events) =>
  events.some(event => isPhysicalOrSpecial(event.damageType)),
)
export const nonEffectStrikeDamage = contexts.damage.condition((_, events) =>
  events.some(event => event.origin.trigger !== 'effect' && isPhysicalOrSpecial(event.damageType)),
)
export const physicalDamage = contexts.damage.condition((_, events) =>
  events.some(event => event.damageType === DamageType.Physical),
)
export const specialDamage = contexts.damage.condition((_, events) =>
  events.some(event => event.damageType === DamageType.Special),
)
export const criticalDamage = contexts.damage.condition((_, events) => events.some(event => event.crit))

export function damageSkillElement(element: Element) {
  return contexts.damageSkill.condition((_, skills) => skills.some(skill => skill.element === element))
}

export function skillDamageBonus(delta: Parameters<typeof ops.modifyDamage>[0]['delta'], ...requirements: Condition[]) {
  return {
    triggers: [EffectTrigger.OnBeforeCalculateDamage] as const,
    when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, ...requirements),
    apply: changeDamageAmount(delta),
  }
}
