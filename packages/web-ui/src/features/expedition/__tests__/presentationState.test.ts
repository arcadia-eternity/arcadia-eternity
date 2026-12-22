// @vitest-environment node
import { expect, it } from 'vitest'
import { newProfile, createHatchery, expeditionBackground, createMember } from '@arcadia-eternity/expedition'
import { individualValueSpread } from '@arcadia-eternity/const'
import { content } from '../../../../../expedition/test/base'
import { newDraws } from '../eggReveals'

it('reveals only draws committed since the previous serial and never repeats them on restore', () => {
  const profile = newProfile('reveals')
  profile.tickets.plus = 2
  const { draw } = createHatchery(content)
  const first = draw.execute(profile, ['moves', 'plus', 20450])
  const next = draw.execute(first, ['moves', 'plus', 20450])
  expect(newDraws(first, profile.serial)).toEqual(first.eggs)
  expect(newDraws(next, first.serial)).toEqual(next.eggs.slice(5))
  expect(newDraws(next, next.serial)).toEqual([])
  expect(newDraws(first, next.serial)).toEqual([])
})

it('restores the previous chapter scene at a boundary and the final story for a settled boss', () => {
  const target = createMember(content, 'pet-target', {
    name: '迪兰',
    species: 'pet_dilan',
    nature: 'Hardy',
    level: 30,
    ivs: individualValueSpread(21),
    skills: ['skill_paida'],
  })
  const phase = { kind: 'capture' as const, target, attempt: 1, baseChance: 0.5 }
  const run = { phase, story: 'joseph', wins: 40, path: ['grass', 'water', 'fire', 'sand'] }
  expect(expeditionBackground(run)).toBe('bg:desert')
  const dream = { source: 'camp' as const, species: 'pet_hema', wins: 30 }
  expect(expeditionBackground({ ...run, dream, wins: 31 })).toBe('bg:water')
  expect(expeditionBackground({ ...run, dream, wins: 32 })).toBe('bg:desert')
  expect(expeditionBackground({ ...run, wins: 60 })).toBe('bg:universe')
  expect(expeditionBackground({ ...run, wins: 60, story: 'satan' })).toBe('bg:ingvar')
})
