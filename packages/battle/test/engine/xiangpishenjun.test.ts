import { expect, it } from 'vitest'
import { petBattle, strike } from './original-pet-battle'

it('adds both rubber buffs and changes the next agile attack to five hits at the upper RNG endpoint', () => {
  const setup = 'skill_gaodanxiangjiao'
  const attack = 'skill_lingqiaogongji'
  const { battle, owner, use } = petBattle('pet_xiangpishenjun', [setup, attack])
  const pet = owner.activePet
  const { spa, critRate } = pet.stat
  battle.random = () => 0.99

  expect(use(attack).multihitResult).toBe(1)
  use(setup)
  expect(pet.stat.spa).toBe(spa + 50)
  expect(pet.stat.critRate).toBe(critRate + 15)
  expect(use(attack).multihitResult).toBe(5)
})

it('erases a portion of the incoming strike and reflects the family trait only when HP is lost', () => {
  const erasure = 'skill_cachugongji'
  const { battle, owner, opponent, use } = petBattle('pet_xiangpishenjun', [erasure])
  const attacker = opponent.activePet
  const defender = owner.activePet
  use(erasure)
  const hp = attacker.currentHp
  const prevented = Math.floor(attacker.stat.maxHp / 5)

  expect(strike(battle, attacker, defender, prevented).hpLoss).toBe(0)
  expect(attacker.currentHp).toBe(hp)
  expect(strike(battle, attacker, defender, prevented + 30).hpLoss).toBe(30)
  expect(attacker.currentHp).toBe(hp - 25)
})
