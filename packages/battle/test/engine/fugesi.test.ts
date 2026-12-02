import { expect, it, vi } from 'vitest'
import { petBattle, waitTurn } from './original-pet-battle'

it('毒素只在对手属性技命中时触发，双重旋转对中毒目标从2击增至4击', () => {
  const { battle, opponent, use } = petBattle('pet_fugesi', ['skill_moguduci', 'skill_shuangchongxuanzhuan'])
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.99)
  const target = opponent.activePet
  const poisoned = () => target.marks.some(mark => mark.baseId === 'mark_zhongdu' && mark.isActive)

  expect(use('skill_shuangchongxuanzhuan').multihitResult).toBe(2)
  use('skill_moguduci')
  expect(poisoned()).toBe(false)

  random.mockReturnValue(0)
  use('skill_moguduci', undefined, false)
  expect(poisoned()).toBe(false)
  use('skill_moguduci')
  expect(poisoned()).toBe(true)
  expect(use('skill_shuangchongxuanzhuan').multihitResult).toBe(4)
})

it('回春由对自身使用的属性技获得，连击追加2次，且回合末回复持续3回合', () => {
  const { battle, owner, use } = petBattle(
    'pet_fugesi',
    ['skill_kuangyepifu', 'skill_shuangchongciji', 'skill_moguduci'],
    'mark_emblem_huichun',
  )
  vi.spyOn(battle, 'random').mockReturnValue(0)
  const pet = owner.activePet
  const renewed = () => pet.marks.some(mark => mark.baseId === 'mark_huichun' && mark.isActive)
  const heal = Math.floor(pet.stat.maxHp / 8)
  pet.currentHp = pet.stat.maxHp - 4 * heal
  const initialHp = pet.currentHp

  use('skill_moguduci')
  expect(renewed()).toBe(false)
  use('skill_kuangyepifu')
  expect(renewed()).toBe(true)
  expect(use('skill_shuangchongciji').multihitResult).toBe(4)

  for (let turn = 1; turn <= 4; turn++) {
    waitTurn(battle)
    expect(pet.currentHp).toBe(initialHp + Math.min(turn, 3) * heal)
  }
  expect(renewed()).toBe(false)
})
