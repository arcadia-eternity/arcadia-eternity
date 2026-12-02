import { expect, it, vi } from 'vitest'
import { petBattle } from './original-pet-battle'

const evasive = 'skill_liushuiquan'
const critical = 'skill_jiliuquan'

it('exchanges stances and removes the previous attribute modifier', () => {
  const { owner, use } = petBattle('pet_anjilita', [evasive, critical])
  const pet = owner.activePet
  const baselineEvasion = pet.stat.evasion
  const baselineCritRate = pet.stat.critRate
  const has = (id: string) => pet.marks.some(mark => mark.baseId === id && mark.isActive)

  use(evasive)
  use(evasive)
  expect(pet.stat.evasion).toBe(baselineEvasion + 30)
  expect(has('mark_liushuiquan')).toBe(true)
  expect(has('mark_jiliuquan')).toBe(false)

  use(critical)
  expect(has('mark_liushuiquan')).toBe(false)
  expect(has('mark_jiliuquan')).toBe(true)
  expect(pet.stat.evasion).toBe(baselineEvasion)
  expect(pet.stat.critRate).toBe(baselineCritRate + 30)

  use(evasive)
  expect(has('mark_jiliuquan')).toBe(false)
  expect(pet.stat.critRate).toBe(baselineCritRate)
})

it('updates power, hit count and accuracy only while the required stance is active', () => {
  const power = 'skill_liushuijishe'
  const multihit = 'skill_liushuilianji'
  const conditionalAccuracy = 'skill_liushuijupao'
  const { owner, opponent, use } = petBattle('pet_anjilita', [evasive, power, multihit, conditionalAccuracy])
  const conditional = owner.activePet.skills.find(skill => skill.baseId === conditionalAccuracy)
  if (!conditional) throw new Error('Missing conditional accuracy skill')
  conditional.accuracy = 0

  function attack(id: string, willHit: true | null = true) {
    opponent.activePet.currentHp = opponent.activePet.stat.maxHp
    return use(id, owner, willHit)
  }

  expect(attack(power).power).toBe(70)
  expect(attack(multihit).multihitResult).toBe(2)
  expect(attack(conditionalAccuracy, null).hitResult).toBe(false)

  use(evasive)
  expect(attack(power).power).toBe(120)
  expect(attack(multihit).multihitResult).toBe(3)
  expect(attack(conditionalAccuracy, null).hitResult).toBe(true)
})

it.each([
  [0.199, 'pet_kelipute', true, true],
  [0.2, 'pet_kelipute', true, false],
  [0.199, 'pet_kelipute', false, false],
  [0.199, 'pet_dilan', true, false],
] as const)('applies 蓄水炮 drowning at roll %s against %s with hit %s: %s', (roll, species, hit, expected) => {
  const cannon = 'skill_xushuipao_drowning_20_percent'
  const targets = [{ species, skills: ['skill_paida'] }]
  const { battle, owner, opponent, use } = petBattle('pet_anjilita', [cannon], undefined, undefined, [], targets)
  vi.spyOn(battle, 'random').mockReturnValue(roll)

  use(cannon, owner, hit)

  expect(opponent.activePet.marks.some(mark => mark.baseId === 'mark_nishui' && mark.isActive)).toBe(expected)
})
