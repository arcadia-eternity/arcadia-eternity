import { BattleDecimal, floorBattleInteger, floorNonnegativeBattleInteger } from '@arcadia-eternity/const'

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

const zero = BattleDecimal.fromNumber(0)
const hundred = BattleDecimal.fromNumber(100)
const hundredth = BattleDecimal.fromNumber(0.01)

function applyPercentage(base: BattleDecimal, points: BattleDecimal): BattleDecimal {
  if (points === zero) return base
  return base.multiply(hundred.add(points)).multiply(hundredth)
}

export function settlePercentage(base: number, points: number): number {
  if (points === 0) return floorBattleInteger(base)
  const numerator = base * (100 + points)
  if (
    Number.isSafeInteger(base) &&
    Number.isSafeInteger(points) &&
    Number.isSafeInteger(100 + points) &&
    Number.isSafeInteger(numerator)
  ) {
    const remainder = numerator % 100
    return (numerator - remainder) / 100 - (remainder < 0 ? 1 : 0)
  }
  return applyPercentage(BattleDecimal.fromNumber(base), BattleDecimal.fromNumber(points)).floorToSafeInteger()
}

/**
 * By default all percentages share one layer. Damage may multiply positive bonuses separately.
 * Flat adjustments and bounds follow the percentage calculation.
 * Terms arrive in declaration order. The last override supplies the base. All
 * bounds constrain the result, with the upper bound winning a conflicting floor.
 * Floor the exact decimal result after all terms. Keep finite out-of-range values
 * out of range so callers can still apply an external cap before settlement.
 */
export function evaluateEventMagnitude(
  base: number,
  modifiers: readonly NumericModifierTerm[],
  multiplicativeBonuses = false,
): number {
  finiteMagnitude(base, 'event magnitude')
  if (!modifiers.length) return Math.floor(base)
  let bonusFactor: BattleDecimal | undefined
  let percent = zero
  let delta = zero
  let lower = -Infinity
  let upper = Infinity
  for (const { type, value } of modifiers) {
    finiteMagnitude(value, 'event modifier')
    switch (type) {
      case 'percent':
        if (multiplicativeBonuses && value > 0) {
          bonusFactor = applyPercentage(bonusFactor ?? BattleDecimal.fromNumber(1), BattleDecimal.fromNumber(value))
          break
        }
        percent = percent.add(BattleDecimal.fromNumber(value))
        finiteMagnitude(percent.toNumber(), 'event percentage total')
        break
      case 'delta':
        delta = delta.add(BattleDecimal.fromNumber(value))
        finiteMagnitude(delta.toNumber(), 'event flat adjustment total')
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
  // Only damage can opt into separate bonus factors. Reductions still share a layer.
  const amount = BattleDecimal.fromNumber(base)
  const scaled = applyPercentage(bonusFactor ? amount.multiply(bonusFactor) : amount, percent)
  finiteMagnitude(scaled.toNumber(), 'scaled event magnitude')
  let bounded = scaled.add(delta)
  finiteMagnitude(bounded.toNumber(), 'adjusted event magnitude')
  if (lower !== -Infinity) {
    const floor = BattleDecimal.fromNumber(lower)
    if (bounded.compare(floor) < 0) bounded = floor
  }
  if (upper !== Infinity) {
    const ceiling = BattleDecimal.fromNumber(upper)
    if (bounded.compare(ceiling) > 0) bounded = ceiling
  }
  if (bounded.isInSafeIntegerRange()) return Number(bounded.floor())
  const outOfRange = bounded.toNumber()
  return Math.sign(outOfRange) * Math.max(Math.abs(outOfRange), Number.MAX_SAFE_INTEGER + 1)
}
