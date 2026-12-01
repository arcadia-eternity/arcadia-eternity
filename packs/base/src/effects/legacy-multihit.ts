import { ops } from '@arcadia-eternity/battle/authoring'

type MultihitOperator = typeof ops.addPower

// Historical effect formulas consume raw stack, duration, and computed values.
// Keep their original SDK operators, including evaluation order and fractional behavior.
export const legacyMultihit = ops as {
  readonly addMultihitResult: MultihitOperator
  readonly setMultihit: MultihitOperator
}
