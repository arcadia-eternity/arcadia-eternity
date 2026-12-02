import { type Pet } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle, waitTurn } from './original-pet-battle'

const grant = 'skill_wanshengqianzou'
const spend = 'skill_wanshengkuanghuanyan'
const emblem = 'mark_emblem_zhaohuan'

function activeMark(pet: Pet, id: string) {
  return pet.marks.find(mark => mark.baseId === id && mark.isActive)
}

it('pays eleven reserve, temporarily modifies eligible skills and blocks new grants during surge', () => {
  const { battle, owner, opponent, use } = petBattle('pet_nanguaguai', [grant, spend], emblem)
  const pet = owner.activePet
  const target = opponent.activePet
  const normal = pet.skills.find(skill => skill.baseId === grant)!
  const climax = pet.skills.find(skill => skill.baseId === spend)!
  const rage = normal.rage
  const priority = normal.priority
  const evasion = pet.stat.evasion

  use(grant, owner, false)
  expect(activeMark(pet, 'mark_youling')).toBeUndefined()
  for (let i = 1; i <= 3; i++) {
    target.currentHp = target.stat.maxHp
    use(grant)
    expect(activeMark(pet, 'mark_youling')?.stack).toBe(i < 3 ? i * 4 : 1)
  }

  expect(activeMark(pet, 'mark_kuanghuanshike')).toBeDefined()
  expect(pet.stat.evasion).toBe(evasion + 100)
  expect(normal.rage).toBe(0)
  expect(climax.rage).toBe(100)
  expect(normal.priority).toBe(priority + 1)

  target.currentHp = target.stat.maxHp
  expect(use(grant).minimumTypeMultiplier).toBe(1)
  expect(activeMark(pet, 'mark_youling')?.stack).toBe(1)

  waitTurn(battle)
  waitTurn(battle)
  expect(activeMark(pet, 'mark_kuanghuanshike')).toBeUndefined()
  expect(pet.stat.evasion).toBe(evasion)
  expect(normal.rage).toBe(rage)
  expect(normal.priority).toBe(priority)
})

it('clears the remaining reserve after the finishing attack', () => {
  const { owner, opponent, use } = petBattle('pet_nanguaguai', [grant, spend])
  use(grant)
  expect(activeMark(owner.activePet, 'mark_youling')?.stack).toBe(3)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  expect(use(spend).hitResult).toBe(true)
  expect(activeMark(owner.activePet, 'mark_youling')).toBeUndefined()
})
