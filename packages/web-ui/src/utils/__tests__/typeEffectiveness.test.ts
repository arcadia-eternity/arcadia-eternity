import { expect, it } from 'vitest'
import type { SkillMessage } from '@arcadia-eternity/const'
import { getPetEffectiveness, getSkillTypeEffectiveness } from '../typeEffectiveness'

it('uses both defenses and the best attacking type for a switch preview, without leaking unknown types', () => {
  const target = { isUnknown: false, element: 'Fire', elements: ['Fire', 'Electric'] }
  const user = { isUnknown: false, element: 'Normal', elements: ['Normal', 'Ground'] }
  expect(getPetEffectiveness(user, target).multiplier).toBe(4)
  expect(getSkillTypeEffectiveness({ element: 'Electric' } as SkillMessage, target).multiplier).toBe(0.5)
  expect(
    getSkillTypeEffectiveness({ element: 'Ground' } as SkillMessage, { ...target, isUnknown: true }).multiplier,
  ).toBe(1)
})
