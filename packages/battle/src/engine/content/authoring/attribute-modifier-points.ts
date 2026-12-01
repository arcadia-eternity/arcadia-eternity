import type { Tagged } from 'type-fest'
import { AttributeModifierInvariantError } from '../../attributeSystem'
import { requireBattleInteger } from '../../numericDomain'

/** Signed whole points for a discrete attribute modifier. */
export type AttributeModifierPoints = Tagged<number, 'AttributeModifierPoints'>

/** Validate a calculated attribute delta or override without rounding it. */
export function attributeModifierPoints(value: number): AttributeModifierPoints {
  try {
    return requireBattleInteger(value, 'Attribute modifier points') as AttributeModifierPoints
  } catch (error) {
    throw new AttributeModifierInvariantError('Attribute modifier points must be a signed safe integer', {
      cause: error,
    })
  }
}
