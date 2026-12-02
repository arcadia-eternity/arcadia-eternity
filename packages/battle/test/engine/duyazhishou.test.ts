import type { Pet } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle, waitTurn } from './original-pet-battle'

function activeMark(pet: Pet, id: string) {
  return pet.marks.find(mark => mark.isActive && mark.baseId === id)
}

it('slows an illusion target by 35 until the mark expires and applies sleep', () => {
  const skill = 'skill_wanxianhuanshu'
  const { battle, opponent, use } = petBattle('pet_duyazhishou', [skill])
  const target = opponent.activePet
  const speed = target.actualStat.spe
  use(skill)
  expect(activeMark(target, 'mark_huanshu')).toBeDefined()
  expect(target.actualStat.spe).toBe(speed - 35)
  for (let round = 0; round < 3; round++) waitTurn(battle)
  expect(activeMark(target, 'mark_huanshu')).toBeUndefined()
  expect(activeMark(target, 'mark_shuimian')).toBeDefined()
  expect(target.actualStat.spe).toBe(speed)
})

it('detonates exactly three clones for 100 HP apiece', () => {
  const skill = 'skill_duyafenshen'
  const { battle, opponent, use } = petBattle('pet_duyazhishou', [skill])
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 1000)
  target.currentHp = target.stat.maxHp
  const hp = target.currentHp
  use(skill)
  for (let round = 1; round <= 4; round++) {
    waitTurn(battle)
    expect(target.currentHp).toBe(hp - 100 * Math.min(round, 3))
    expect(activeMark(target, 'mark_duyafenshen')?.stack ?? 0).toBe(Math.max(0, 3 - round))
  }
})
