import type { NumericBounds } from '../parameters'
import type { EffectParameterRole, MarkParameterRole, SkillParameterRole } from './contracts'

const integer = { integer: true }
const count = { integer: true, minimum: 0 }
const positive = { integer: true, minimum: 1 }
const magnitude = { minimum: 0 }
const fraction = { minimum: 0, maximum: 1 }
const probability = { minimum: 0, maximum: 100 }

export const effectRoles = {
  rageGain: magnitude,
  rageLoss: magnitude,
  rage: magnitude,
  rageDelta: undefined,
  ragePercent: undefined,
  rageFloor: magnitude,
  rageGainLimit: magnitude,
  rageDamageCoefficient: magnitude,
  heal: magnitude,
  lifestealPercent: magnitude,
  healMaxHpPercent: magnitude,
  healLostHpPercent: magnitude,
  reflectDamagePercent: magnitude,
  healDelta: undefined,
  healPercent: undefined,
  damage: magnitude,
  damageDelta: undefined,
  damagePercent: undefined,
  damageMin: magnitude,
  damageMax: magnitude,
  preventionAmount: magnitude,
  preventionPoints: count,
  transferStackBonus: count,
  delayTurns: count,
  delayActions: positive,
  durationDelta: integer,
  preventionFraction: fraction,
  damageHealFraction: magnitude,
  survivalHp: positive,
  minimumTypeMultiplier: magnitude,
  powerDelta: undefined,
  powerMultiplier: magnitude,
  stageDelta: integer,
  stageLevel: integer,
  hitCount: positive,
  hitCountDelta: integer,
  critRateDelta: undefined,
  accuracyDelta: undefined,
  accuracy: magnitude,
  triggerChance: probability,
}

export const bounds = {
  ...effectRoles,
  stack: count,
  stackLimit: count,
  duration: count,
  cost: count,
  probability,
  stackMultiplier: magnitude,
  probabilityMultiplier: magnitude,
} satisfies Record<SkillParameterRole, NumericBounds | undefined>
export type Role = keyof typeof bounds
export function roleBounds(
  roles: ReadonlySet<SkillParameterRole>,
  declared?: NumericBounds,
): NumericBounds | undefined {
  let limits = declared
  for (const role of roles) {
    const next: NumericBounds | undefined = bounds[role]
    if (!next) continue
    if (!limits) limits = next
    else
      limits = {
        integer: limits.integer || next.integer,
        minimum: Math.max(limits.minimum ?? -Infinity, next.minimum ?? -Infinity),
        maximum: Math.min(limits.maximum ?? Infinity, next.maximum ?? Infinity),
      }
  }
  return limits
}

export function isEffectRole(role: EffectParameterRole | MarkParameterRole): role is EffectParameterRole {
  return Object.hasOwn(effectRoles, role)
}
