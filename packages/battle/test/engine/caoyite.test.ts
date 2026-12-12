import { BattleMessageType } from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

it.each([
  [undefined, 0.349, 1],
  [undefined, 0.35, 0],
  ['mark_emblem_mangci', 0.99, 1],
] as const)('芒刺袭命中后在伤害前降特防 纹章=%s 随机值=%s', (emblem, roll, stages) => {
  const { battle, opponent, use } = petBattle('pet_caoyite', ['skill_mangcixi'], emblem)
  vi.spyOn(battle, 'random').mockReturnValue(roll)
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 5000)
  target.currentHp = target.stat.maxHp
  const drops = () => target.marks.find(mark => mark.isActive && mark.baseId === 'stat_stage_spd_down')?.stack ?? 0
  const duringDamage: number[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Damage) duringDamage.push(drops())
  })
  use('skill_mangcixi', undefined, false)
  expect(drops()).toBe(0)
  use('skill_mangcixi')
  use('skill_mangcixi')
  expect(duringDamage).toEqual([stages, stages * 2])
})

it('茂盛之环减伤和受击回复独立于每三回合的回复', () => {
  const { owner, opponent, battle, use } = petBattle('pet_caoyite', ['skill_shengmaozhihuan'])
  const pet = owner.activePet
  use('skill_shengmaozhihuan')
  pet.currentHp = 220
  expect(strike(battle, opponent.activePet, pet, 100).hpLoss).toBe(70)
  expect(pet.currentHp).toBe(200)
  waitTurn(battle)
  waitTurn(battle)
  expect(pet.currentHp).toBe(200)
  waitTurn(battle)
  expect(pet.currentHp).toBe(250)
})

it('根木截击仅在体力严格较低时威力翻倍 寸草春晖按当前体力附伤', () => {
  const { battle, owner, opponent, use } = petBattle('pet_caoyite', ['skill_cuncaochunhui', 'skill_genmujieji'])
  const pet = owner.activePet
  const foe = opponent.activePet
  pet.currentHp = foe.currentHp = 201
  expect(strike(battle, pet, foe, 100).hpLoss).toBe(132)
  foe.currentHp = 201
  expect(use('skill_genmujieji').power).toBe(70)
  foe.currentHp = 202
  expect(use('skill_genmujieji').power).toBe(140)
})
