import type { Condition, Presence, Value } from '@arcadia-eternity/battle/authoring'

type Operand = number | Value<number | undefined, Presence>

// Read both operands in order. An absent selection never satisfies a comparison.
function comparison(test: (left: number, right: number) => boolean) {
  return (left: Operand, right: Operand): Condition =>
    ctx => {
      const a = typeof left === 'number' ? left : ctx.read(left)
      const b = typeof right === 'number' ? right : ctx.read(right)
      return a !== undefined && b !== undefined && test(a, b)
    }
}

export const above = comparison((a, b) => a > b)
export const below = comparison((a, b) => a < b)
export const atLeast = comparison((a, b) => a >= b)
export const atMost = comparison((a, b) => a <= b)
export const equalTo = comparison((a, b) => a === b)
