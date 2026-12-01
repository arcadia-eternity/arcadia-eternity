import { expect, it } from 'vitest'
import { applyNumericModifier, evaluateEventMagnitude, type NumericModifierTerm } from '../../src/engine/modifierMath'

it('compounds attribute percentages in priority order and pools event percentage points before flat changes', () => {
  expect(applyNumericModifier(applyNumericModifier(100, 'percent', 50), 'percent', -50)).toBe(75)
  expect(
    evaluateEventMagnitude(100, [
      { type: 'percent', value: 50 },
      { type: 'delta', value: 10 },
      { type: 'percent', value: -50 },
    ]),
  ).toBe(110)
})

it('selects the last base override and intersects event bounds with the ceiling winning conflicts', () => {
  expect(
    evaluateEventMagnitude(5, [
      { type: 'percent', value: 50 },
      { type: 'override', value: 10 },
      { type: 'override', value: 20 },
    ]),
  ).toBe(30)
  expect(
    evaluateEventMagnitude(10, [
      { type: 'clampMax', value: 20 },
      { type: 'clampMin', value: 30 },
      { type: 'clampMax', value: 25 },
    ]),
  ).toBe(20)
})

it('rejects invalid inputs and arithmetic overflow before any state is committed', () => {
  expect(() => evaluateEventMagnitude(NaN, [])).toThrow('Non-finite')
  expect(() => evaluateEventMagnitude(100, [{ type: 'clampMax', value: Infinity }])).toThrow('Non-finite')
  expect(() => evaluateEventMagnitude(Number.MAX_VALUE, [{ type: 'percent', value: 100 }])).toThrow('Non-finite')
})

it('rejects an unknown operation and overflowing group totals before applying bounds', () => {
  const malformed = { type: 'replace', value: 0 } as unknown as NumericModifierTerm
  expect(() => evaluateEventMagnitude(10, [malformed])).toThrow('Invalid event modifier operation')
  expect(() =>
    evaluateEventMagnitude(0, [
      { type: 'percent', value: Number.MAX_VALUE },
      { type: 'percent', value: Number.MAX_VALUE },
      { type: 'clampMax', value: 1 },
    ]),
  ).toThrow('Non-finite event percentage total')
})

it('adds decimal percentage and flat terms before flooring and retains exact fractional bounds', () => {
  expect(
    evaluateEventMagnitude(5, [
      { type: 'percent', value: -100 },
      { type: 'percent', value: 0.1 },
      { type: 'percent', value: 0.2 },
      { type: 'percent', value: -0.3 },
      ...Array.from({ length: 10 }, (): NumericModifierTerm => ({ type: 'delta', value: 0.1 })),
    ]),
  ).toBe(1)
  expect(evaluateEventMagnitude(33, [{ type: 'clampMax', value: 33 - 2 ** -47 }])).toBe(32)
  expect(evaluateEventMagnitude(-1, [{ type: 'delta', value: -Number.EPSILON }])).toBe(-2)
})
