import { ops, targets, values, type Presence, type Value } from '@arcadia-eternity/battle/authoring'
import { repeatedUse } from '../skills/consecutive-uses'
import { onSkillHit } from '../skills/skill-events'

export function healingOnHit(amount: number | Value<number, Presence>) {
  return onSkillHit(targets.ownerPet.apply(ops.heal(amount)))
}

export function consecutiveHealingAmount(normal: number | Value<number>, repeated: number | Value<number>) {
  return values.choose(repeatedUse, repeated, normal)
}
