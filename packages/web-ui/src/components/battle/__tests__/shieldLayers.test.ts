import { expect, it } from 'vitest'
import type { MarkMessage } from '@arcadia-eternity/const'
import { PresentationBindingSchema } from '@arcadia-eternity/schema'
import { shieldAmount, shieldLayers } from '../shieldLayers'

it('only accepts six-digit mark presentation colors', () => {
  const binding = { id: 'shield', target: { kind: 'marks', id: 'guard' }, shieldColor: '#F5B942' }
  expect(PresentationBindingSchema.parse(binding)).toEqual(binding)
  expect(PresentationBindingSchema.safeParse({ ...binding, shieldColor: 'url(#fake)' }).success).toBe(false)
  expect(PresentationBindingSchema.safeParse({ ...binding, target: { kind: 'skills', id: 'guard' } }).success).toBe(
    false,
  )
})

it('merges adjacent equal colors only and excludes inactive, depleted and non-shield marks', () => {
  const mark = (baseId: string, stack: number, isActive = true, isShield = true) =>
    ({ baseId, stack, isActive, config: { isShield } }) as MarkMessage
  const marks = [
    mark('a', 5),
    mark('b', 2, false),
    mark('a2', 4),
    mark('b', 1, true, false),
    mark('b', 0),
    mark('default', 8),
    mark('a', 3),
  ]
  const colors: Record<string, string> = { a: '#FFcc00', a2: '#ffcc00', b: '#cc0000' }
  const read = () => shieldLayers(marks, id => colors[id])
  expect(read()).toEqual([{ amount: 9, color: '#ffcc00' }, { amount: 8 }, { amount: 3, color: '#ffcc00' }])
  expect(shieldAmount(marks)).toBe(20)
  marks[5].stack = 0
  expect(shieldAmount(marks)).toBe(12)
  expect(read()).toEqual([{ amount: 12, color: '#ffcc00' }])
})
