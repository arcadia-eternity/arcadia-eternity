import { DamageType } from '@arcadia-eternity/const'
import { expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

it('魔石使魔像形态触发石像技能，双形态叠加威力且连击仍为4次', () => {
  const { battle, opponent, use } = petBattle('pet_shixiangmo', [
    'skill_moxiangzhongji',
    'skill_moxiangxingtai',
    'skill_shixiangxingtai',
    'skill_moxiangtuji',
  ])
  vi.spyOn(battle, 'random').mockReturnValue(0.99)
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 3000)
  target.currentHp = target.stat.maxHp

  expect(use('skill_moxiangzhongji').power).toBe(95)
  target.currentHp = target.stat.maxHp
  expect(use('skill_moxiangtuji').multihitResult).toBe(2)
  target.currentHp = target.stat.maxHp

  use('skill_moxiangxingtai')
  expect(use('skill_moxiangzhongji').power).toBe(145)
  target.currentHp = target.stat.maxHp

  use('skill_shixiangxingtai')
  expect(use('skill_moxiangzhongji').power).toBe(195)
  target.currentHp = target.stat.maxHp
  const combo = use('skill_moxiangtuji')
  expect(combo.multihitResult).toBe(4)
  expect(combo.damageSummary?.hits).toHaveLength(4)
})

it('两种形态叠加攻击减伤，石像形态每回合回复，魔像形态结束时双方回复', () => {
  const { battle, owner, opponent, use } = petBattle('pet_shixiangmo', [
    'skill_shixiangxingtai',
    'skill_moxiangxingtai',
  ])
  const pet = owner.activePet
  const target = opponent.activePet
  pet.currentHp = Math.floor(pet.stat.maxHp * 0.2) + 80
  target.currentHp = Math.floor(target.stat.maxHp / 2)
  const targetBefore = target.currentHp

  use('skill_shixiangxingtai')
  use('skill_moxiangxingtai')
  expect(strike(battle, target, pet, 100).hpLoss).toBe(40)

  const before = pet.currentHp
  const stoneHeal = Math.floor(pet.stat.maxHp / 10)
  waitTurn(battle)
  waitTurn(battle)
  expect(pet.currentHp).toBe(before + 2 * stoneHeal)
  expect(target.currentHp).toBe(targetBefore)
  waitTurn(battle)
  expect(pet.currentHp).toBe(before + 3 * stoneHeal + Math.floor(pet.stat.maxHp / 4))
  expect(target.currentHp).toBe(targetBefore + Math.floor(target.stat.maxHp / 4))
})

it('魔化皮肤在本回合抵挡并反弹一半特攻伤害', () => {
  const { battle, owner, opponent, use } = petBattle('pet_shixiangmo', ['skill_mohuapifu'])
  const pet = owner.activePet
  const target = opponent.activePet
  const before = target.currentHp

  use('skill_mohuapifu')
  expect(strike(battle, target, pet, 40).hpLoss).toBe(40)
  expect(target.currentHp).toBe(before)
  expect(strike(battle, target, pet, 100, DamageType.Special).hpLoss).toBe(50)
  expect(target.currentHp).toBe(before - 50)
  waitTurn(battle)
  expect(strike(battle, target, pet, 100, DamageType.Special).hpLoss).toBe(100)
  expect(target.currentHp).toBe(before - 50)
})
