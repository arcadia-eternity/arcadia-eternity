import { expect, it } from 'vitest'
import { petBattle, strike } from './original-pet-battle'

it('sizes 脂肪护盾 from current weight after 体重暴涨', () => {
  const { owner, opponent, battle, use } = petBattle('pet_bulutuo', ['skill_tizhongbaozhang', 'skill_zhifanghudun'])
  const pet = owner.activePet
  const weight = pet.stat.weight
  use('skill_tizhongbaozhang')
  expect.soft(pet.marks.find(m => m.baseId === 'mark_zengzhong')?.stack).toBe(2)
  expect.soft(pet.stat.weight).toBe(weight + 100)
  use('skill_zhifanghudun')
  const capacity = Math.floor(weight + 100)
  expect.soft(pet.marks.find(m => m.baseId === 'mark_zhifanghudun')?.stack).toBe(capacity)
  expect(strike(battle, opponent.activePet, pet, capacity + 1)).toMatchObject({ shieldAbsorbed: capacity, hpLoss: 1 })
})

it('keeps an existing shield fixed until recast and includes the weight emblem', () => {
  const { owner, use } = petBattle(
    'pet_bulutuo',
    ['skill_tizhongbaozhang', 'skill_zhifanghudun'],
    'mark_emblem_zhongliang',
  )
  const pet = owner.activePet
  const shield = () => pet.marks.find(m => m.baseId === 'mark_zhifanghudun')?.stack
  expect(pet.stat.weight).toBe(110)
  use('skill_zhifanghudun')
  expect(shield()).toBe(110)
  use('skill_tizhongbaozhang')
  expect(shield()).toBe(110)
  use('skill_zhifanghudun')
  expect(shield()).toBe(210)
})

it('settles fractional weight as whole shield points', () => {
  const { owner, use } = petBattle('pet_kadunqiujiu', ['skill_zhifanghudun'])
  const pet = owner.activePet
  pet.attributeSystem.updateBaseValue('weight', 49.5)
  use('skill_zhifanghudun')
  expect(pet.marks.find(m => m.baseId === 'mark_zhifanghudun')?.stack).toBe(49)
})
