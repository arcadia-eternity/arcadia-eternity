import { floorNonnegativeBattleInteger } from '@arcadia-eternity/const'

/** The arithmetic operand has already been read in the caller's evaluation context. */
export type NumericModifierOperation = 'percent' | 'delta' | 'override' | 'clampMin' | 'clampMax'

export interface NumericModifierTerm {
  readonly type: NumericModifierOperation
  readonly value: number
}

export function finiteMagnitude(value: number, label: string): number {
  if (!Number.isFinite(value)) throw new Error(`Non-finite ${label}`)
  return value
}

export function settleMagnitude(value: number, label: string): number {
  return floorNonnegativeBattleInteger(finiteMagnitude(value, label))
}

export function applyNumericModifier(base: number, type: NumericModifierOperation, value: number): number {
  switch (type) {
    case 'percent': {
      if (value === 0) return base
      // Multiply by the remaining percentage points before dividing to preserve whole-point boundaries.
      const points = 100 + value
      const numerator = base * points
      return Number.isFinite(numerator) ? numerator / 100 : base * (points / 100)
    }
    case 'delta':
      return base + value
    case 'override':
      return value
    case 'clampMin':
      return Math.max(base, value)
    case 'clampMax':
      return Math.min(base, value)
  }
}

/**
 * Event percentage points share one layer, followed by flat adjustments and bounds.
 * Terms arrive in declaration order. The last override supplies the base. All
 * bounds constrain the result, with the upper bound winning a conflicting floor.
 */
export function evaluateEventMagnitude(base: number, modifiers: readonly NumericModifierTerm[]): number {
  finiteMagnitude(base, 'event magnitude')
  let percent = 0
  let delta = 0
  let lower = -Infinity
  let upper = Infinity
  for (const { type, value } of modifiers) {
    finiteMagnitude(value, 'event modifier')
    switch (type) {
      case 'percent':
        percent = finiteMagnitude(percent + value, 'event percentage total')
        break
      case 'delta':
        delta = finiteMagnitude(delta + value, 'event flat adjustment total')
        break
      case 'override':
        base = value
        break
      case 'clampMin':
        lower = Math.max(lower, value)
        break
      case 'clampMax':
        upper = Math.min(upper, value)
        break
      default:
        throw new Error(`Invalid event modifier operation: ${type}`)
    }
  }
  const scaled = finiteMagnitude(applyNumericModifier(base, 'percent', percent), 'scaled event magnitude')
  const adjusted = finiteMagnitude(applyNumericModifier(scaled, 'delta', delta), 'adjusted event magnitude')
  return Math.min(upper, Math.max(lower, adjusted))
}
