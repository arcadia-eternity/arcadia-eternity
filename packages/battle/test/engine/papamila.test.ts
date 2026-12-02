import type { Pet } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle, waitTurn } from './original-pet-battle'

function activeMark(pet: Pet, id: string) {
  return pet.marks.find(mark => mark.baseId === id && mark.isActive)
}

it('长发飘逸刷新偷袭印记，突刺命中后将其替换为突刺印记', () => {
  const { battle, opponent, use } = petBattle('pet_papamila', ['skill_touxi', 'skill_changfapiaoyi', 'skill_tuci'])
  const target = opponent.activePet

  use('skill_tuci')
  expect(activeMark(target, 'mark_tuci')).toBeUndefined()
  target.currentHp = target.stat.maxHp
  use('skill_touxi', undefined, false)
  expect(activeMark(target, 'mark_touxi')).toBeUndefined()
  use('skill_touxi')
  const initialDuration = activeMark(target, 'mark_touxi')?.duration
  expect(initialDuration).toBe(3)

  waitTurn(battle)
  waitTurn(battle)
  expect(activeMark(target, 'mark_touxi')?.duration).toBeLessThan(3)
  target.currentHp = target.stat.maxHp
  use('skill_changfapiaoyi')
  expect(activeMark(target, 'mark_touxi')?.duration).toBe(initialDuration)
  target.currentHp = target.stat.maxHp
  use('skill_tuci')
  expect(activeMark(target, 'mark_tuci')?.duration).toBe(3)
  expect(activeMark(target, 'mark_touxi')).toBeUndefined()
})

it('去屑减少头屑去无踪的本次怒气消耗并改变后续必杀的副作用', () => {
  const skills = ['skill_touxiequwuzong', 'skill_xiufagengchuzhong']
  const control = petBattle('pet_papamila', skills)
  control.use('skill_xiufagengchuzhong')
  expect(activeMark(control.opponent.activePet, 'mark_xiufachuzhong')).toBeDefined()

  const { owner, opponent, use } = petBattle('pet_papamila', skills, 'mark_emblem_quxie')
  const pet = owner.activePet
  pet.currentHp = Math.floor(pet.stat.maxHp / 2)
  const before = pet.currentHp
  expect(use('skill_touxiequwuzong').rage).toBe(15)
  expect(pet.currentHp - before).toBe(Math.floor(pet.stat.maxHp / 4))
  expect(activeMark(owner.activePet, 'mark_touxiewuzong')).toBeDefined()
  use('skill_xiufagengchuzhong')
  expect(activeMark(opponent.activePet, 'mark_xiufachuzhong')).toBeUndefined()
})
